import { idle, type Input } from './game.ts'
import { floorTilt } from './layout.ts'
type Stick = 'move' | 'aim'
type Thumb = { name: Stick; x: number; y: number; radius: number; stick: HTMLElement; tapUntil: number }
// Touch coordinates stay in browser axes even when the game is rotated.
export function playDelta(x: number, y: number) {
  return document.body.classList.contains('sideways') ? { x: y, y: -x } : { x, y }
}
export function deflection(dx: number, dy: number, radius: number) {
  const n = Math.hypot(dx, dy) / radius
  const dead = 0.11
  const amount = Math.min(1, Math.max(0, (n - dead) / (1 - dead)))
  const scale = n ? amount / (radius * n) : 0
  return { x: dx * scale, y: dy * scale, n }
}
// Relative to the visible radius. A thumb can wander back toward the
// center after engaging the outer ring without flickering between lenses.
const focusEdge = 0.8
const focusRelease = 0.56
const fullStick = 0.62
export function controls(input: Input) {
  const get = (id: string) => document.getElementById(id)!
  const panel = get('controls'),
    aim = get('aim'),
    focus = get('focus') as HTMLButtonElement
  aim.style.setProperty('--edge', focusEdge * 100 + '%')
  const active = new Map<number, Thumb>()
  let locked = false,
    held = false,
    extended = false,
    suppress = false,
    dim = false,
    downAt = 0
  let focusPointer = -1
  function paint() {
    input.focus = !focus.disabled && !dim && (locked || held || (extended && !suppress))
    focus.setAttribute('aria-pressed', String(input.focus))
    aim.classList.toggle('focused', input.focus)
    aim.classList.toggle('fixedAim', input.lock)
    aim.classList.toggle('unlit', dim || focus.disabled)
    aim.querySelector('b')!.textContent = input.lock ? 'Aim fixed' : input.focus ? 'Focused' : 'Aim'
    focus.querySelector('b')!.textContent = locked ? 'Wide' : extended && input.focus ? 'Lock' : 'Focus'
  }
  function light(off: boolean, blocked: boolean) {
    if (dim === off && focus.disabled === blocked) return
    dim = off
    focus.disabled = blocked
    if (dim || blocked) {
      locked = held = false
      focusPointer = -1
      suppress = extended
    }
    paint()
  }
  function move(e: PointerEvent) {
    const t = active.get(e.pointerId)
    if (!t) return
    const delta = playDelta(e.clientX - t.x, e.clientY - t.y)
    // Keeper thumbs can reach full stride without crossing most of the pad.
    // Keep the original travel for ghost movement and the Focus ring.
    const keeperMove = t.name === 'move' && document.body.classList.contains('controller')
    const { x, y, n } = deflection(delta.x, delta.y, t.radius * (keeperMove ? 0.42 : fullStick))
    if (t.name === 'move') {
      input.x = x
      input.y = y
    } else {
      // The camera foreshortens the floor vertically. Scale the other
      // axis before atan2 so the beam points along the on-screen gesture.
      input.u =
        x *
        floorTilt(document.body.classList.contains('controller') || panel.classList.contains('overview'))
      input.v = y
      const travel = n * fullStick
      if (travel > 0.24) t.tapUntil = 0
      const next = travel >= (extended ? focusRelease : focusEdge)
      if (next !== extended) {
        extended = next
        if (!extended) suppress = false
        paint()
      }
    }
    const reach =
      t.radius * (t.name === 'aim' ? Math.min(1, Math.max(fullStick, n * fullStick)) : fullStick)
    t.stick.querySelector('span')!.style.transform = 'translate(' + x * reach + 'px,' + y * reach + 'px)'
  }
  function release(id: number) {
    const t = active.get(id)
    if (!t) return
    active.delete(id)
    t.stick.style.transform = ''
    t.stick.classList.remove('held')
    t.stick.querySelector('span')!.style.transform = ''
    if (t.name === 'move') input.x = input.y = 0
    else {
      input.u = input.v = 0
      extended = suppress = false
      paint()
    }
  }
  function reset() {
    for (const id of active.keys()) release(id)
    get('move').querySelector('b')!.textContent = panel.classList.contains('asleep') ? 'Spirit' : 'Move'
    Object.assign(input, idle)
    locked = held = extended = suppress = false
    focusPointer = -1
    paint()
  }
  panel.onpointerdown = (e) => {
    if (e.button !== 0) return
    const zone = (e.target as HTMLElement).closest<HTMLElement>('[data-stick]')
    if (!zone) return
    const name = zone.dataset.stick as Stick,
      stick = get(name)
    if (stick.hidden || [...active.values()].some((v) => v.name === name)) return
    const bounds = stick.getBoundingClientRect()
    const x = bounds.x + bounds.width / 2,
      y = bounds.y + bounds.height / 2
    // Touch anywhere on the lower side to bring the stick under the thumb.
    // The drawn stick itself also accepts direct presses toward its edge.
    const float = Math.hypot(x - e.clientX, y - e.clientY) > bounds.width / 2
    const ox = float ? e.clientX : x,
      oy = float ? e.clientY : y
    const offset = playDelta(ox - x, oy - y)
    stick.style.transform = 'translate(' + offset.x + 'px,' + offset.y + 'px)'
    stick.classList.add('held')
    active.set(e.pointerId, {
      name,
      x: ox,
      y: oy,
      radius: bounds.width / 2,
      stick,
      tapUntil: e.timeStamp + 340,
    })
    zone.setPointerCapture(e.pointerId)
    move(e)
  }
  panel.onpointermove = move
  panel.addEventListener('lostpointercapture', (e) => release(e.pointerId))
  panel.onpointercancel = (e) => release(e.pointerId)
  panel.onpointerup = (e) => {
    // A tap near the knob sets the facing. A drag can still sweep the beam,
    // and lifting after a sweep keeps the new heading until the next tap.
    const t = active.get(e.pointerId)
    if (
      t?.name === 'aim' &&
      e.timeStamp < t.tapUntil &&
      Math.hypot(e.clientX - t.x, e.clientY - t.y) <= t.radius * 0.24
    )
      input.lock = !input.lock
    release(e.pointerId)
  }
  function focusLamp() {
    // Only an explicit button press can switch a saved lamp back on.
    if (dim) {
      input.lamp = true
      dim = false
    }
  }
  function unlock() {
    locked = false
    suppress = extended
    paint()
  }
  focus.onpointerdown = (e) => {
    if (e.button !== 0 || focus.disabled || focusPointer !== -1) return
    if (locked) {
      unlock()
      return
    }
    focusLamp()
    focusPointer = e.pointerId
    focus.setPointerCapture(e.pointerId)
    held = true
    downAt = e.timeStamp
    paint()
  }
  function releaseFocus(e: PointerEvent) {
    if (e.pointerId !== focusPointer) return
    if (e.type === 'pointerup' && e.timeStamp - downAt < 350) locked = true
    focusPointer = -1
    held = false
    paint()
  }
  focus.onpointerup = focus.onpointercancel = focus.onlostpointercapture = releaseFocus
  focus.onclick = (e) => {
    if (e.detail !== 0 || focus.disabled) return
    if (locked) return unlock()
    focusLamp()
    locked = true
    paint()
  }
  for (const action of ['dash', 'pounce', 'blackout', 'meow', 'lamp'] as const) {
    get(action).onpointerdown = () => {
      input[action] = true
    }
    get(action).onclick = (e) => {
      if (e.detail === 0) input[action] = true
    }
  }
  return { reset, light }
}
