import { type Actor, type Point, type Round } from './game.ts'
import { layouts } from './layout.ts'

const clamp = (v: number) => Math.min(1, Math.max(0, v))
function pulse(age: number, span: number) {
  if (age < 0 || age >= span) return 0
  const f = clamp((span - age) / (span * 0.8))
  return f * f * (3 - 2 * f)
}
const follow = (value: number, goal: number, dt: number, rate: number) =>
  value + (goal - value) * (1 - Math.exp(-dt * rate))

// Only the keeper's existing warning level and public events can affect a
// face. In particular a hidden ghost has no bearing for the eyes to follow.
type Cues = Pick<Round, 'variant' | 'keepers' | 'flash' | 'dark' | 'effect' | 'effectTime'>

export class Expression {
  fear = 0
  gaze = 0
  turn = 0
  blink = 0
  twitch = 0
  surprise = 0
  puff = 0
  nod = 0
  private hello?: { other: number; age: number }
  greet(other: number, reply: boolean) {
    this.hello = { other, age: reply ? -0.26 : 0 }
  }
  private active = false
  private elapsed = 1
  private alarm = false
  private grabbed = false
  leap = 0
  squash = 0
  startle() {
    this.elapsed = 0
    this.alarm = true
  }
  reset() {
    this.hello = undefined
    this.nod = 0
    this.active = this.alarm = this.grabbed = false
    this.elapsed = 1
    this.leap = this.squash = 0
    this.fear = this.gaze = this.turn = this.blink = this.twitch = this.surprise = this.puff = 0
  }
  update(k: Actor, r: Cues, movers: Point[], yaw: number, t: number, dt: number, gentle: boolean) {
    if (k.down || !k.online) return this.reset()
    const tension = k.caught ? 1 : clamp(k.fear / 5)
    if (gentle) {
      this.reset()
      this.fear = tension
      this.puff = clamp((tension - 0.28) / 0.72)
      return
    }
    const phase = k.cat * 2.39996
    const clock = t + phase
    const storm = r.flash > 0 ? pulse(0.82 - r.flash, 0.82) : 0
    const outage = r.dark > 0 ? pulse(3 - r.dark, 1.24) : 0
    let shock = Math.max(storm, outage * 0.84)
    let attention = 0,
      bearing = 0
    const rightX = Math.cos(yaw),
      rightY = Math.sin(yaw)
    const notice = (p: Point, radius: number, interest: number, noise = 0) => {
      const dx = p.x - k.x,
        dy = p.y - k.y
      const d = Math.hypot(dx, dy)
      if (d >= radius) return
      const near = clamp((1 - d / radius) * 1.55)
      shock = Math.max(shock, near * noise)
      const strength = near * interest
      if (strength <= attention || d < 0.22) return
      attention = strength
      bearing = (rightX * dx + rightY * dy) / d
    }
    if (r.effect >= 0 && r.effectTime > 0) {
      const hall = layouts[r.variant]
      const gate = r.effect >= hall.exhibits.length
      const source = hall.targets[r.effect]
      const age = (gate ? 4 : 2.6) - r.effectTime
      const span = gate ? 1.15 : 1.82
      const radius = gate ? 6 : r.variant === 'waves' ? 12 : 7
      notice(source, radius, pulse(age, span), pulse(age, 0.95) * (gate ? 0.95 : 0.75))
    }
    for (const other of r.keepers) {
      if (other.id === k.id || !other.online) continue
      if (other.down && other.meow > 0) {
        const call = pulse(4 - other.meow, 1.35)
        notice({ x: other.x + other.spiritX, y: other.y + other.spiritY }, 8, call, call * 0.33)
      } else if (other.caught) notice(other, 6, 0.92, 0.4)
      else if (!other.down && other.walking) notice(other, 3.4, 0.52)
    }
    for (const p of movers) notice(p, 3.8, 0.72)

    // Meet the other cat's eyes, dip the head and return a slow blink.
    // A warning, focused beam or grab immediately takes priority.
    this.nod = 0
    let friendlyBlink = 0
    if (this.hello) {
      this.hello.age += dt
      const { other, age } = this.hello
      const friend = r.keepers.find((p) => p.id === other)
      if (
        !friend?.online ||
        friend.down ||
        friend.caught ||
        k.caught ||
        k.focus ||
        tension >= 0.4 ||
        shock > 0.25 ||
        age >= 0.86
      )
        this.hello = undefined
      else if (age >= 0) {
        notice(friend, 4, 1.4 * pulse(age, 0.86))
        this.nod = Math.sin(Math.PI * clamp(age / 0.68)) ** 2
        friendlyBlink = pulse(Math.abs(age - 0.36), 0.19) * 0.88
      }
    }

    // Let the pupils dart first and the head follow. A cat looking down a
    // focused lantern is less easily distracted. Only the head turns.
    const search = Math.sin(clock * 2.11) * Math.max(0, Math.sin(clock * 1.47)) ** 4
    const glance =
      attention > 0.12
        ? bearing * Math.sqrt(attention)
        : search * ((k.walking ? 0.48 : 0.28) + 0.48 * tension)
    // One hop on entering danger, with a separate flinch for a grab.
    // Require a retreat before a fluctuating warning can trigger it again.
    const alarm = Math.max(tension, shock)
    if ((alarm >= 0.78 && !this.alarm) || (k.caught && !this.grabbed)) this.startle()
    if (alarm < 0.43) this.alarm = false
    this.grabbed = k.caught
    const age = this.elapsed
    this.elapsed = Math.min(1, age + dt)
    const flight = clamp((age - 0.055) / 0.43)
    this.leap = 4 * flight * (1 - flight)
    this.squash = 0.65 * pulse(age, 0.075) + pulse(Math.abs(age - 0.52), 0.095)
    const target = k.caught ? 0 : glance * (k.focus ? 0.34 : 1)
    this.gaze = follow(this.gaze, target, dt, 25)
    this.turn = follow(this.turn, this.gaze, dt, 8)
    this.fear = this.active ? follow(this.fear, tension, dt, tension > this.fear ? 9 : 2.3) : tension
    this.surprise = follow(this.surprise, shock, dt, shock > this.surprise ? 32 : 6)
    // Let the eyes react first. The tail bristles on stronger warnings
    // and takes a little longer to settle than the ears and eyes.
    const bristle = clamp((Math.max(this.fear, this.surprise, this.leap) - 0.24) / 0.66)
    this.puff = follow(this.puff, bristle, dt, bristle > this.puff ? 21 : 1.95)
    this.active = true
    const cycle = 4.3 + 0.55 * Math.sin(phase)
    const blink = pulse(Math.abs((clock % cycle) - 2), 0.116)
    const squint = r.flash > 0 ? pulse(0.82 - r.flash, 0.17) : 0
    this.blink = Math.max(friendlyBlink, squint, blink * (1 - 0.84 * Math.max(this.surprise, this.fear)))
    const flick = Math.max(0, Math.sin(clock * 1.87)) ** 26 * Math.sin(clock * 2.8)
    this.twitch = 0.55 * this.gaze + 0.43 * flick + 0.45 * Math.sin(this.nod * Math.PI)
  }
}
