import {
  CAPACITY,
  carryKeepers,
  distance,
  fearAt,
  beamStrength,
  release,
  type Point,
  tryPounce,
  grasp,
  sleepStep,
  ray,
  POUNCE,
  sees,
  clear,
  createRound,
  drainLamp,
  refill,
  walk,
  type Input,
  type Round,
  type SoundEvent,
} from './game.ts'
import { layouts, type Variant } from './layout.ts'
import { stepBeacon, beaconStrength } from './beacon.ts'
import type { State } from './room.ts'

// The renderer and mixer use a round, but free play never starts a room,
// or advances the win conditions.
export class Practice {
  readonly keys = new Set<string>()
  readonly state: State & { round: Round }
  private previous = 0
  private scareTime = 0
  closeUp = false
  unlimited = false
  recharge() {
    this.cat.battery = CAPACITY
    this.cat.dim = false
    this.cat.refill = 0
  }
  private mouseAim = false
  aim(angle: number) {
    if (this.busy) return
    this.cat.a = angle
    this.mouseAim = this.keys.size > 0
  }
  constructor(cat: number, variant: Variant) {
    const players = [{ id: 0, cat, online: true, volunteer: false }]
    const venue = variant === 'waves' || variant === 'bay' ? variant : 'museum'
    const round = createRound(
      [...players, { id: 1, cat: -1, online: true, volunteer: true }],
      () => 0,
      venue,
    )
    Object.assign(round.ghost, { online: false, x: -100, y: -100 })
    // Keep one continuous platform clock throughout practice. Looping
    // the countdown every minute used to teleport the decks mid-ride.
    round.duration = round.time = 24 * 60 * 60
    round.variant = variant
    const plan = layouts[variant]
    const [x, y] = variant === 'gallery' && clear(9, 10, 0.2, plan) ? [9, 10] : plan.spawns[2]
    Object.assign(round.keepers[0], { x, y, a: Math.PI / 2 })
    round.active = [0, Math.floor(plan.cells.length / 2)]
    this.state = { stage: 'hunt', venue, round, players, serial: 1, delay: 0, reason: '' }
  }
  get cat() {
    return this.state.round.keepers[0]
  }
  get busy() {
    return this.cat.caught || this.cat.down
  }
  following = false
  holding = false
  private corners: Point[] = []
  private lastCat: Point = { x: 0, y: 0 }
  get gap() {
    return distance(this.cat, this.state.round.ghost)
  }
  toggleFollow() {
    if (this.busy) return
    const r = this.state.round,
      g = r.ghost,
      k = this.cat
    this.following = !this.following
    this.holding = false
    this.corners = []
    this.scareTime = 0
    k.fear = 0
    r.lit = false
    r.opacity = undefined
    if (!this.following) {
      Object.assign(g, { online: false, walking: false, x: -100, y: -100 })
      return
    }
    this.spawnFollower()
  }
  private spawnFollower() {
    const r = this.state.round,
      g = r.ghost,
      k = this.cat
    r.opacity = 0
    this.corners = []
    // Start outside the warning bands when there is space. Prefer the
    // corridor behind the cat and fan out around obstacles.
    const board = layouts[r.variant]
    let best = 0
    g.x = k.x
    g.y = k.y
    for (let i = 0; i < 24; i++) {
      const a = k.a + Math.PI + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 12
      const d = ray(k, a, 5.85, board) - 0.25
      if (d <= best) continue
      const x = k.x + d * Math.cos(a),
        y = k.y + d * Math.sin(a)
      if (!clear(x, y, 0.2, board)) continue
      best = d
      g.x = x
      g.y = y
      if (best >= 5.5) break
    }
    g.online = true
    this.lastCat = { x: k.x, y: k.y }
  }
  private follow(dt: number, emit: (e: SoundEvent) => void) {
    const r = this.state.round,
      board = layouts[r.variant],
      g = r.ghost,
      k = this.cat
    // Keep just the bends in the cat's trail, even when the ghost is held.
    // Cut back to a direct path as soon as the corridor opens up again.
    const visible = (p: Point) => {
      const d = distance(p, k)
      return ray(p, Math.atan2(k.y - p.y, k.x - p.x), d, board) >= d
    }
    if (visible(g)) this.corners.length = 0
    else if (!this.corners.length || !visible(this.corners[this.corners.length - 1]))
      this.corners.push(this.lastCat)
    this.lastCat = { x: k.x, y: k.y }
    const target = this.corners[0] ?? k
    const d = distance(g, target)
    g.a = Math.atan2(target.y - g.y, target.x - g.x)
    // Slow enough to walk away, then catch up if the player gets far ahead.
    const speed = 1.08 + Math.min(2.35, Math.max(0, this.gap - 5.6))
    const step = this.holding ? 0 : Math.min(dt * speed, Math.max(0, d - (target === k ? 0.82 : 0)))
    g.walking = step > 0
    g.x += step * Math.cos(g.a)
    g.y += step * Math.sin(g.a)
    if (target !== k && step >= d) this.corners.shift()
    k.fear = Math.max(k.fear, fearAt(this.gap))
    r.opacity = Math.max(beamStrength(k, g, board), beaconStrength(r))
    const lit = r.opacity > 0
    if (lit && !r.lit) emit({ kind: 'beam' })
    r.lit = lit
    if (!this.holding) this.grab(emit)
  }
  private grab(emit: (e: SoundEvent) => void) {
    const r = this.state.round
    if (!tryPounce(r, emit)) return false
    this.mouseAim = false
    this.scareTime = 0
    this.cat.fear = 5
    r.opacity = 1
    return true
  }
  pounce(emit: (e: SoundEvent) => void) {
    if (this.busy) return false
    const r = this.state.round,
      k = this.cat,
      g = r.ghost
    const board = layouts[r.variant]
    // A live follower must earn the grab, even for a manual button press.
    if (this.following) return !sees(k, g, board) && this.grab(emit)

    // Standalone preview. Pick a clear approach outside the cone.
    k.a = Math.PI / 2
    let best = 0
    for (const angle of [Math.PI + 0.3, -0.3, Math.PI - 0.3, 0.3, -Math.PI / 2]) {
      const reach = Math.min(POUNCE - 1e-6, ray(k, angle, POUNCE + 0.25, board) - 0.25)
      if (reach <= best) continue
      const point = { x: k.x + reach * Math.cos(angle), y: k.y + reach * Math.sin(angle) }
      if (beaconStrength(r, point) || sees(k, point, board) || !clear(point.x, point.y, 0.2, board))
        continue
      best = reach
      Object.assign(g, point)
      if (best >= POUNCE - 1e-6) break
    }
    if (!best) return false
    g.online = true
    return this.grab(emit)
  }
  scare() {
    if (this.busy) return
    this.mouseAim = false
    this.scareTime = 2.8
    this.cat.a = Math.PI / 2
  }
  resetInput() {
    this.keys.clear()
    this.mouseAim = false
    this.previous = 0
  }
  step(now: number, input: Input, emit: (e: SoundEvent) => void) {
    const elapsed = this.previous ? Math.max(0, (now - this.previous) / 1000) : 0
    let dt = Math.min(0.12, elapsed)
    this.previous = now
    const r = this.state.round
    r.time -= dt
    const startedBusy = this.busy
    if (startedBusy) stepBeacon(r, dt, emit)
    if (this.cat.caught && beaconStrength(r)) {
      release(r)
      emit({ kind: 'save' })
      r.pounce = 0
      if (!this.following) {
        Object.assign(r.ghost, { online: false, x: -100, y: -100 })
        r.opacity = 0
      }
    }
    this.scareTime = Math.max(0, this.scareTime - elapsed)
    const k = this.cat
    if (this.busy) input.lamp = false
    if (k.caught) {
      grasp(r, k, elapsed, emit)
      if (k.down) {
        Object.assign(r.ghost, { online: false, x: -100, y: -100 })
        r.bells = 0
        r.opacity = 0
      }
      return
    }
    k.fear = Math.min(5, Math.ceil(this.scareTime * 5))
    if (input.lamp) {
      k.dim = !k.dim
      input.lamp = false
    }
    const key = (one: string, other: string) => Number(this.keys.has(one) || this.keys.has(other))
    const x = key('d', 'arrowright') - key('a', 'arrowleft')
    const y = key('s', 'arrowdown') - key('w', 'arrowup')
    if (!this.keys.size || input.u || input.v) this.mouseAim = false
    const c = x || y ? { ...input, x, y } : input
    if (this.mouseAim && c !== input) {
      c.u = Math.cos(k.a)
      c.v = Math.sin(k.a)
    }
    if (k.down) {
      sleepStep(k, c, elapsed, emit, layouts[r.variant])
      input.meow = false
      if (!k.down) {
        k.safe = 0
        r.pounce = 0
        if (this.following) this.spawnFollower()
      }
      return
    }
    const frameTime = dt
    while (dt > 0) {
      const slice = Math.min(dt, 1 / 60)
      const before = r.time + dt
      carryKeepers(r, before, before - slice, layouts[r.variant])
      walk(k, c, false, slice, layouts[r.variant])
      dt -= slice
    }
    if (!this.unlimited) {
      drainLamp(k, elapsed, emit)
      refill(r, k, elapsed, emit)
    }
    if (!startedBusy) stepBeacon(r, frameTime, emit)
    if (this.following) this.follow(frameTime, emit)
  }
}
