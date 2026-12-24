import { nextYowl } from './yowls.ts'
import { blocker, glide, nearby, onLand, sight } from './contours.ts'
import cats from './cats.json' with { type: 'json' }
import { layouts, terrain, sizeFor, type Terrain, type Venue, type Variant } from './layout.ts'
import { beaconStrength, stepBeacon } from './beacon.ts'
export const hall = layouts.gallery
export type Point = { x: number; y: number }
export const actions = ['pounce', 'dash', 'blackout', 'lamp', 'meow'] as const
export type Input = Point & { u: number; v: number; focus: boolean; lock: boolean; trick: number } & Record<
    (typeof actions)[number],
    boolean
  >
export type Player = { id: number; cat: number; volunteer: boolean; online: boolean }
export type Actor = Point & {
  id: number
  cat: number
  online: boolean
  a: number
  fear: number
  focus: boolean
  lock: boolean
  gold: number
  walking: boolean
  battery: number
  dim: boolean
  out: number
  refill: number
  safe: number
  sprint: number
  caught: boolean
  down: boolean
  revive: number
  spiritX: number
  spiritY: number
  meow: number
  wake: number
}
export type Round = {
  variant: Variant
  ghostId: number
  ghost: Actor
  keepers: Actor[]
  time: number
  duration: number
  flash: number
  nextFlash: number
  hp: number
  drop: Point | null
  goldOffered: boolean
  lit: boolean
  opacity?: number
  bells: number
  goal: number
  hold: number
  victim: number
  grab: number
  pounce: number
  dash: number
  dashLeft: number
  blackout: number
  active: number[]
  trick: number
  effect: number
  effectTime: number
  beacon: number
  dark: number
  nextEvent: number
  lastStand: boolean
  result: string
  win: boolean
}
export type SoundEvent = { kind: string; only?: number[]; ride?: number; voice?: number }
type Emit = (e: SoundEvent) => void
export const idle: Input = {
  x: 0,
  y: 0,
  u: 0,
  v: 0,
  focus: false,
  lock: false,
  pounce: false,
  dash: false,
  blackout: false,
  lamp: false,
  meow: false,
  trick: -1,
}
// The TV owns the opening clock. The hunt timer starts after the reveal.
export const LESSON_SECONDS = 7.5,
  LESSON_COUNT = 6,
  INTRO_SECONDS = LESSON_COUNT * LESSON_SECONDS,
  DRAW_SECONDS = 7.6,
  REVEAL_SECONDS = 2.5
export const CAPACITY = 30,
  GOLD_TIME = 8,
  GOLD_RADIUS = 0.86,
  REVIVE = 3,
  MAX_NAP = 18,
  POUNCE = 1.52,
  DASH_RANGE = 2.75,
  REFILL = 0.65
export const { cells: stations, targets } = hall
export function command(v: Partial<Input>): Input {
  const axis = (n = 0) => (Number.isFinite(n) ? Math.min(1, Math.max(-1, n)) : 0)
  const c = {
    ...idle,
    x: axis(v.x),
    y: axis(v.y),
    u: axis(v.u),
    v: axis(v.v),
    focus: v.focus === true,
    lock: v.lock === true,
  }
  for (const action of actions) c[action] = v[action] === true
  const target = v.trick ?? -1
  if (Number.isInteger(target) && target >= 0 && target < targets.length) c.trick = target
  return c
}
export const pressed = (c: Input) => c.trick >= 0 || actions.some((key) => c[key])
export function retain(next: Input, old?: Input) {
  if (old) {
    // Two rapid lamp toggles before the same tick cancel each other.
    for (const key of actions) next[key] = key === 'lamp' ? next[key] !== old[key] : next[key] || old[key]
    if (next.trick < 0) next.trick = old.trick
  }
  return next
}
export function consumed(c: Input) {
  for (const key of actions) c[key] = false
  c.trick = -1
}
export function pendingInput(input: Input, age: number) {
  if (age <= 400) return input
  if (age > 1600 || !pressed(input)) return undefined
  return retain({ ...idle }, input)
}
export function pickGhost(seats: Player[], random = Math.random) {
  const online = seats.filter((p) => p.online)
  if (online.length < 2) throw Error('Two phones are required')
  const volunteers = online.filter((p) => p.volunteer)
  const pool = volunteers.length ? volunteers : online
  return pool[Math.floor(random() * pool.length)].id
}
export function chooseCat(seats: Player[], id: number, cat: number) {
  const player = seats.find((p) => p.id === id)
  if (
    !player ||
    !Number.isInteger(cat) ||
    cat < 0 ||
    cat >= cats.length ||
    seats.some((p) => p.cat === cat)
  )
    return false
  player.cat = cat
  return true
}

function newActor({ id, cat, online }: Player): Actor {
  return {
    id,
    cat,
    online,
    x: 0,
    y: 0,
    a: Math.PI,
    focus: false,
    lock: false,
    walking: false,
    fear: 0,
    gold: 0,
    battery: CAPACITY,
    dim: false,
    out: 0,
    refill: 0,
    safe: 0,
    sprint: 0,
    caught: false,
    down: false,
    revive: 0,
    spiritX: 0,
    spiritY: 0,
    meow: 0,
    wake: 0,
  }
}
export function balance(n: number) {
  // n counts everyone, including the ghost. Bell progress survives rescues.
  return {
    hold: n === 2 ? 2.5 : n === 3 ? 2 : n === 4 ? 1.8 : n === 5 ? 1.6 : 1.4,
    goal: n,
    duration: n === 2 ? 120 : n <= 5 ? 180 : 240,
  }
}
export function joinHunt(r: Round, player: Player) {
  if (r.ghostId === player.id || r.keepers.some((k) => k.id === player.id)) return false
  const k = newActor(player)
  k.a = 0
  const spots = layouts[r.variant].spawns
  // Pick a free entry well away from the ghost if a player joins mid-hunt.
  const entries = spots.map(([x, y]) => ({ x, y }))
  const free = entries.filter((p) => r.keepers.every((other) => distance(other, p) > 1))
  // If every entry is crowded, still place the new keeper on the floor.
  const candidates = free.length ? free : entries
  const score = (p: Point) =>
    free.length
      ? distance(p, r.ghost)
      : Math.min(...[r.ghost, ...r.keepers].map((other) => distance(p, other)))
  Object.assign(k, candidates.sort((a, b) => score(b) - score(a))[0])
  r.keepers.push(k)
  return true
}
export function createRound(seats: Player[], random = Math.random, venue: Venue = 'museum'): Round {
  const ghostId = pickGhost(seats, random)
  const actors = seats.filter((p) => p.online).map(newActor)
  const keepers = actors.filter((k) => k.id !== ghostId)
  const variant = sizeFor(actors.length, venue)
  const {
    spawns: spots,
    ghost: [x, y],
    cells: stations,
  } = layouts[variant]
  const ghost = actors.find((p) => p.id === ghostId)!
  Object.assign(ghost, { x, y })
  keepers.forEach((k, i) => Object.assign(k, { x: spots[i][0], y: spots[i][1], a: 0 }))
  const settings = balance(keepers.length + 1)
  // The bay has long, open approaches and the sweep can interrupt a grab.
  // Shorten the hold needed to steal a bell against a team.
  if (variant === 'bay' && keepers.length > 1) settings.hold *= 0.9
  const start = Math.floor(random() * stations.length)
  return {
    ...settings,
    ghostId,
    variant,
    ghost,
    keepers,
    time: settings.duration,
    hp: 100,
    drop: null,
    goldOffered: false,
    lit: false,
    flash: 0,
    nextFlash: settings.duration - 9 - random() * 7,
    bells: 0,
    victim: -1,
    grab: 0,
    pounce: 0,
    dash: 0,
    dashLeft: 0,
    blackout: 0,
    active: [start, (start + Math.floor(stations.length / 2)) % stations.length],
    trick: 0,
    effect: -1,
    effectTime: 0,
    beacon: 0,
    dark: 0,
    nextEvent: settings.duration - 18,
    lastStand: false,
    result: '',
    win: false,
  }
}
export const gate = (r: Round) =>
  r.effectTime > 0 ? layouts[r.variant].gates[r.effect - layouts[r.variant].exhibits.length] : undefined
export const lampOn = (k: Actor) => k.online && !k.down && !k.caught && !k.dim && !k.out
// The last few seconds fade to a usable reserve, even on an empty battery.
export const lampPower = (k: Actor) =>
  !lampOn(k) ? 0 : k.gold ? 1 : 0.42 + 0.58 * Math.min(1, k.battery / 4)
// Use the starting lineup for damage rules so a disconnect can't change them.
export const crowded = (r: Round) => r.goal >= 6
export const isDuel = (r: Round) => r.keepers.filter((k) => k.online).length === 1
export const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)
// Guidance uses visible teammates only. Never point a keeper toward a hidden ghost.
export function rescueTarget(r: Round, self: Actor) {
  let nearest: Actor | undefined
  for (const other of r.keepers) {
    if (!other.online || other.id === self.id) continue
    if (other.caught && distance(self, other) <= 7) return other
    if (other.down && (!nearest || distance(self, other) < distance(self, nearest))) nearest = other
  }
  // A reserve beam can still wake a nearby friend. Last keepers need a rescue most.
  if (nearest && (self.battery >= 7 || r.lastStand || distance(self, nearest) <= 6)) return nearest
}
export const fearAt = (d: number) =>
  d <= POUNCE ? 5 : d < 1.8 ? 4 : d < 2.75 ? 3 : d < 3.8 ? 2 : d < 5 ? 1 : 0
export const goldAngle = 0.78
export const goldFocusAngle = 0.42
export const focusAngle = 0.34
export const lens = (p: Actor) =>
  p.gold
    ? p.focus
      ? [5.45, goldFocusAngle]
      : [4.25, goldAngle]
    : p.focus && p.battery
      ? [4.95, focusAngle]
      : [2.1 + 1.3 * Math.min(1, p.battery / 4), 0.54]
export function clear(x: number, y: number, r = 0.2, board: Terrain = hall) {
  if (board.ground) return !blocker(board.ground, x, y, r)
  if (x < 0.22 + r || x > board.width - 0.22 - r || y < 0.22 + r || y > board.height - 0.22 - r)
    return false
  return !board.walls.some(([a, b, w, h]) => Math.abs(x - a) < w / 2 + r && Math.abs(y - b) < h / 2 + r)
}
// Segment vs. axis-aligned display cases. Both light cones and Pounce stop at the first hit.
export function ray(p: Point, a: number, range: number, board: Terrain = hall) {
  const dx = Math.cos(a) || 1e-9,
    dy = Math.sin(a) || 1e-9
  if (board.ground) return sight(board.ground, p.x, p.y, dx, dy, range)
  let hit = Math.min(
    range,
    ((dx > 0 ? board.width - 0.2 : 0.2) - p.x) / dx,
    ((dy > 0 ? board.height - 0.2 : 0.2) - p.y) / dy,
  )
  for (const [x, y, w, h] of board.walls) {
    const u = (x - p.x) / dx,
      v = (y - p.y) / dy,
      du = Math.abs((0.5 * w) / dx),
      dv = Math.abs((0.5 * h) / dy)
    const start = Math.max(u - du, v - dv),
      end = Math.min(u + du, v + dv)
    if (start >= 0 && start <= end) hit = Math.min(start, hit)
  }
  return hit
}
export function beamStrength(p: Actor, g: Point, board: Terrain = hall) {
  const power = lampPower(p)
  if (!power) return 0
  const [range, half] = lens(p)
  const d = distance(p, g)
  if (d >= range) return 0
  if (d === 0) return power
  const a = Math.atan2(g.y - p.y, g.x - p.x)
  const across = (1 - Math.cos(a - p.a)) / (1 - Math.cos(half))
  if (across >= 1 || ray(p, a, d, board) < d) return 0
  // Feather both the sides and the length of the cone, including Focus.
  // The light around a cat's feet is decorative and never reveals a pursuer.
  return power * (1 - (d / range) ** 2) ** 1.2 * (1 - across ** 2)
}
export function sees(p: Actor, g: Point, board: Terrain = hall) {
  return beamStrength(p, g, board) > 0
}
export function lightning(remaining: number) {
  if (remaining <= 0) return 0
  const t = 0.82 - remaining
  const pulse = (center: number, width: number) => Math.max(0, 1 - ((t - center) / width) ** 2) ** 2
  return pulse(0.13, 0.16) + 0.54 * pulse(0.395, 0.18)
}
export function reveal(r: Round, id: number) {
  const tv = id === -1
  if (!tv && (id === r.ghostId || r.result)) return 1
  const storm = 0.32 * lightning(r.flash)
  const board = terrain(r)
  let glimpse = 0
  let intensity = 0
  for (const k of r.keepers) {
    if (!k.online || k.down || (!tv && k.id !== id)) continue
    // Only the keeper actually in the ghost's grasp gets a private view.
    if (!tv && k.caught && k.id === r.victim) return 1
    // A flash on the TV needs a keeper with the same clear sightline as on a phone.
    if (storm && !glimpse) {
      const d = distance(k, r.ghost)
      const a = Math.atan2(r.ghost.y - k.y, r.ghost.x - k.x)
      if (d <= 9 && ray(k, a, d, board) >= d) glimpse = storm
    }
    const light = beamStrength(k, r.ghost, board)
    intensity += (1 - intensity) * light
  }
  // Keep distant hits readable while still fading to zero at the edge.
  return Math.max(glimpse, intensity ** 0.72, beaconStrength(r))
}
export function view(r: Round, id: number): Round {
  if (id === r.ghostId) return r
  const opacity = reveal(r, id)
  return {
    ...r,
    opacity,
    keepers: id === -1 ? r.keepers : r.keepers.map((k) => (k.id === id ? k : { ...k, fear: 0 })),
    ghost: opacity ? r.ghost : { ...r.ghost, x: -100, y: -100, a: 0, walking: false },
    dash: 0,
    dashLeft: 0,
    trick: 0,
    pounce: 0,
    blackout: 0,
    nextEvent: 0,
    nextFlash: 0,
  }
}
function move(p: Point, x: number, y: number, board: Terrain = hall) {
  if (!x && !y) return
  if (board.ground) return glide(board.ground, p, x, y)
  if (x && clear(p.x + x, p.y, 0.2, board)) p.x += x
  if (y && clear(p.x, p.y + y, 0.2, board)) p.y += y
}
export function ghostHealth(r: Round) {
  return Math.ceil(r.hp)
}
// Full-strength seconds for one ordinary beam, indexed by starting party
// size. Six players introduces reduced edge damage, hence the small dip.
// Joins and disconnects never change the damage rate mid-round.
export const lightSeconds = [0, 0, 2.2, 4.9, 11.5, 16.5, 15.5, 20.5, 28] as const
// Long open sightlines on the pier make sustained hits easier. Keep duels
// unchanged and allow longer exposure for the ghost against a full team.
const bayLightSeconds = [0, 0, 2.2, 7.5, 13, 22.5, 19, 25, 34] as const
// A short head start for a fleeing cat. The cooldown outlasts the burst,
// so running straight away forever won't outrun a determined ghost.
const sprintCooldown = 4.5
export const sprinting = (k: Actor) => k.sprint > sprintCooldown - 0.7 && !k.focus
export function walk(p: Actor, c: Input, ghost: boolean, dt: number, board: Terrain = hall, lit = false) {
  if (p.caught || p.down) return
  p.focus = !ghost && c.focus && (p.gold > 0 || p.battery > 0) && lampOn(p)
  p.lock = !ghost && c.lock
  const pace = ghost ? (lit ? 4.45 : 3.27) : p.focus ? 2.9 : sprinting(p) ? 4.25 : 3.22
  const speed = (pace * dt) / Math.max(1, Math.hypot(c.x, c.y))
  if (!ghost && (c.u || c.v)) p.a = Math.atan2(c.v, c.u)
  else if (!p.lock && (c.x || c.y)) p.a = Math.atan2(c.y, c.x)
  p.walking = !!(c.x || c.y)
  move(p, c.x * speed, c.y * speed, board)
}
export const SHUTTLE_SPEED = 0.9
export function shuttle(index: number, remaining: number, duration = 180, hall = layouts.gallery) {
  if (hall.tracks) {
    const { length, segments } = hall.tracks[index],
      t = (((duration - remaining) * SHUTTLE_SPEED) / length) % 2
    const travel = (1 - Math.abs(1 - t)) * length
    const s = segments.find((seg) => seg.end >= travel) ?? segments[segments.length - 1]
    const f = 1 + (travel - s.end) / s.len
    return { x: s.x + f * s.dx, y: s.y + f * s.dy, a: Math.atan2(s.dy, s.dx) + (t >= 1 ? Math.PI : 0) }
  }
  const [x, y, u, v] = hall.rails[index],
    length = Math.hypot(x - u, y - v),
    t = (((duration - remaining) * SHUTTLE_SPEED) / length) % 2
  const k = 1 - Math.abs(t - 1)
  return { x: x + (u - x) * k, y: y + (v - y) * k, a: Math.atan2(v - y, u - x) + (t >= 1 ? Math.PI : 0) }
}
// Keep the rim of the brass disk walkable without pulling passersby along.
export const onShuttle = (p: Point, deck: Point) => distance(p, deck) <= 0.43

export function carryKeepers(
  r: Round,
  before: number,
  after: number,
  board: Terrain,
  riders: Actor[] = r.keepers,
) {
  const hall = layouts[r.variant]
  for (const i of hall.rails.keys()) {
    const a = shuttle(i, before, r.duration, hall)
    let b: Point | undefined
    for (const k of riders) {
      if (k.id === r.ghostId || !k.online || k.down || k.caught || !onShuttle(k, a)) continue
      b ??= shuttle(i, after, r.duration, hall)
      move(k, b.x - a.x, b.y - a.y, board)
    }
  }
}

export function release(r: Round) {
  const victim = r.keepers.find((k) => k.id === r.victim)
  if (victim) victim.caught = false
  r.grab = 0
  r.victim = -1
  r.pounce = 3
}
export function pounceTarget(r: Round) {
  if (r.lit || r.pounce || r.dashLeft || r.victim !== -1) return
  return r.keepers
    .filter(
      (k) =>
        k.online &&
        !k.down &&
        !k.safe &&
        !k.caught &&
        distance(k, r.ghost) <= POUNCE &&
        ray(r.ghost, Math.atan2(k.y - r.ghost.y, k.x - r.ghost.x), distance(k, r.ghost), terrain(r)) >=
          distance(k, r.ghost),
    )
    .sort((a, b) => distance(a, r.ghost) - distance(b, r.ghost))[0]
}
function clearGate(p: Point, [x, y, w, d]: number[]) {
  if (Math.abs(p.x - x) < w / 2 + 0.2 && Math.abs(p.y - y) < d / 2 + 0.2)
    p.x = x + (p.x < x ? -1 : 1) * (w / 2 + 0.21)
}
function disturb(r: Round, index: number, emit: Emit) {
  r.effect = index
  const { gates, exhibits } = layouts[r.variant]
  const door = gates[index - exhibits.length]
  r.effectTime = door ? 4 : 2.6
  // Close the bars without trapping a cat inside the collider.
  if (door) {
    for (const p of r.keepers) clearGate(p, door)
    if (!r.dashLeft) clearGate(r.ghost, door)
  }
  emit(
    r.variant === 'waves' && !door ? { kind: 'rattle', ride: index } : { kind: door ? 'slam' : 'rattle' },
  )
}
const cool = (v: number, dt: number) => (v <= dt + 1e-8 ? 0 : v - dt)
function environment(r: Round, cmd: Input, dt: number, emit: Emit) {
  const { exhibits, targets } = layouts[r.variant]
  for (const key of ['flash', 'dark', 'effectTime', 'trick', 'blackout', 'pounce', 'dash'] as const)
    r[key] = cool(r[key], dt)
  if (!r.effectTime) r.effect = -1
  if (r.time <= r.nextFlash) {
    r.nextFlash -= r.time <= 30 ? 5 + Math.random() * 4 : 12 + Math.random() * 12
    r.flash = 0.82
    emit({ kind: 'storm' })
  }
  if (r.time <= r.nextEvent) {
    r.nextEvent -= 17 + Math.random() * 15
    if (!r.effectTime && !r.dark) {
      if (Math.random() < 0.4) {
        r.dark = 3
        emit({ kind: 'outage' })
      } else disturb(r, Math.floor(Math.random() * exhibits.length), emit)
    }
  }
  if (cmd.trick >= 0 && cmd.trick < targets.length && !r.trick && r.victim < 0 && !r.effectTime) {
    r.trick = 7
    disturb(r, cmd.trick, emit)
  }
  if (cmd.blackout && !r.blackout && r.victim < 0) {
    r.blackout = 20
    r.dark = 3
    for (const k of r.keepers) if (k.online && !k.down && distance(k, r.ghost) <= 5) k.out = 3
    emit({ kind: 'blackout' })
  }
}
function rise(k: Actor, emit: Emit) {
  k.down = false
  k.revive = k.wake = k.meow = 0
  k.safe = 5
  k.dim = false
  k.out = 0
  k.battery = Math.max(k.battery, 10)
  emit({ kind: 'revive' })
}
function spirit(k: Actor, c: Input, dt: number, emit: Emit, board: Terrain) {
  const speed = (3.45 * dt) / Math.max(1, Math.hypot(c.x, c.y))
  const x = k.spiritX + c.x * speed,
    y = k.spiritY + c.y * speed
  const scale = Math.max(1, Math.hypot(x, y) / 3)
  if (board.ground) {
    if (!onLand(board.ground, k.x + k.spiritX, k.y + k.spiritY, 0.08)) k.spiritX = k.spiritY = 0
    if (onLand(board.ground, k.x + x / scale, k.y + y / scale, 0.08)) {
      k.spiritX = x / scale
      k.spiritY = y / scale
    }
  } else {
    k.spiritX = Math.max(0.35 - k.x, Math.min(board.width - 0.35 - k.x, x / scale))
    k.spiritY = Math.max(0.35 - k.y, Math.min(board.height - 0.35 - k.y, y / scale))
  }
  k.meow = cool(k.meow, dt)
  if (c.meow && !k.meow) {
    k.meow = 4
    emit({ kind: 'meow' })
  }
}
export function sleepStep(k: Actor, c: Input, dt: number, emit: Emit, board: Terrain) {
  spirit(k, c, dt, emit, board)
  if (k.wake) {
    k.wake = cool(k.wake, dt)
    if (!k.wake) rise(k, emit)
  }
}

export const lampRate = (k: Actor) => (k.focus ? 2 : 1)
export function drainLamp(k: Actor, dt: number, emit: Emit) {
  if (!lampOn(k) || !k.battery || k.gold) return
  const old = k.battery
  k.battery = cool(old, dt * lampRate(k))
  if (old > 6 && k.battery <= 6) emit({ kind: 'low', only: [k.id] })
  if (!k.battery) k.focus = false
}

const canRefill = (k: Actor) => k.online && !k.down && !k.caught && k.battery <= CAPACITY - 4
export function refill(r: Round, k: Actor, dt: number, emit: Emit) {
  const stations = layouts[r.variant].cells
  const slot = r.active.findIndex((i) => distance(k, stations[i]) < 1.05)
  if (slot < 0 || !canRefill(k)) {
    k.refill = 0
    return
  }
  k.refill += dt
  if (k.refill < REFILL) return
  // One pulse for everyone sharing the pad before it moves to its next location.
  const pad = stations[r.active[slot]]
  const charged = r.keepers.filter((p) => canRefill(p) && distance(p, pad) < 1.05)
  for (const p of charged) {
    p.battery = CAPACITY
    p.refill = 0
    p.dim = false
  }
  // On the large floor, each wing always has a working charger.
  const wing = stations[r.active[slot]].x < layouts[r.variant].width / 2
  const free = stations.flatMap((p, i) =>
    !r.active.includes(i) && (r.variant === 'gallery' || p.x < layouts[r.variant].width / 2 === wing)
      ? [i]
      : [],
  )
  r.active[slot] = free[Math.floor(Math.random() * free.length)]
  emit({ kind: 'charge', only: charged.map((p) => p.id) })
}
export function tryPounce(r: Round, emit: Emit) {
  const k = pounceTarget(r)
  if (!k) return false
  const g = r.ghost
  r.victim = k.id
  k.caught = true
  k.lock = false
  k.walking = g.walking = false
  k.focus = false
  k.refill = 0
  g.a = Math.atan2(k.y - g.y, k.x - g.x)
  emit({ kind: 'pounce', only: [g.id] })
  emit({ kind: 'scare', only: [k.id], voice: nextYowl() })
  return true
}

export function grasp(r: Round, k: Actor, dt: number, emit: Emit) {
  if (!k.online || k.down) {
    release(r)
    return
  }
  r.grab += dt
  if (r.grab + 1e-7 < r.hold) return
  release(r)
  k.down = true
  k.gold = 0
  k.fear = 0
  k.focus = false
  k.refill = 0
  k.spiritX = 0
  k.spiritY = -0.72
  k.wake = isDuel(r) ? 3 : MAX_NAP
  r.bells++
  emit({ kind: 'bell' })
}
// Travel quickly at first, easing into the landing over ~0.32 s at full
// range. Integrate the same speed curve on the TV and between phone updates.
export function advanceDash(g: Actor, left: number, dt: number) {
  const step = Math.min(left, (left + 1.5) * (1 - Math.exp(-3.3 * dt)))
  g.x += step * Math.cos(g.a)
  g.y += step * Math.sin(g.a)
  g.walking = true
  return left - step
}

function moveGhost(r: Round, cmd: Input, dt: number, board: Terrain, emit: Emit) {
  const g = r.ghost
  if (cmd.dash && !r.dash && !r.dashLeft) {
    const heading = cmd.x || cmd.y ? Math.atan2(cmd.y, cmd.x) : g.a
    const dx = Math.cos(heading),
      dy = Math.sin(heading)
    // Lock the direction and find a safe landing before entering a barrier.
    for (let d = DASH_RANGE; d >= 0.18; d -= 0.04) {
      if (!clear(g.x + d * dx, g.y + d * dy, 0.2, board)) continue
      if (r.victim !== -1) release(r)
      g.a = heading
      r.dashLeft = d
      r.dash = 5
      emit({ kind: 'dash', only: [g.id] })
      break
    }
  }
  if (r.dashLeft) {
    r.dashLeft = advanceDash(g, r.dashLeft, dt)
    // A gate can close after takeoff. Resolve it on landing, never mid-flight.
    const door = gate(r)
    if (!r.dashLeft && door) clearGate(g, door)
  } else if (r.victim === -1) walk(g, cmd, true, dt, board, r.lit)
}

// Look for a short walk from the survivor toward a rescue. Check the whole
// path with a cat's collision radius, including park fences and closed gates.
function goldenSpot(r: Round, survivor: Actor, team: Actor[], board: Terrain): Point {
  const pumps = r.active.map((i) => layouts[r.variant].cells[i])
  let fallback: Point | undefined
  const friend = team.filter((k) => k.down).sort((a, b) => distance(a, survivor) - distance(b, survivor))[0]
  const heading = Math.atan2(friend.y - survivor.y, friend.x - survivor.x)
  for (const steps of [16, 10]) {
    for (let i = 0; i < 16; i++) {
      const a = heading + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8
      const dx = Math.cos(a) * 0.15,
        dy = Math.sin(a) * 0.15
      let j = 1
      while (j <= steps && clear(survivor.x + dx * j, survivor.y + dy * j, 0.21, board)) j++
      if (j <= steps) continue
      const point = { x: survivor.x + dx * steps, y: survivor.y + dy * steps }
      // Keep the gold pickup separate from ordinary oil rings and sleeping cats.
      fallback ??= point
      if (
        pumps.every((p) => distance(point, p) > 2) &&
        team.every((p) => !p.down || distance(point, p) > 1.35)
      )
        return point
    }
  }
  return fallback ?? { x: survivor.x, y: survivor.y }
}

function finish(r: Round, win: boolean, why: string, emit: Emit) {
  r.drop = null
  r.win = win
  r.result = why
  emit({ kind: win ? 'keepersWin' : 'ghostWins' })
}
export function tick(r: Round, inputs: Map<number, Input>, dt: number, emit: Emit) {
  if (r.result) return
  const g = r.ghost,
    team = r.keepers.filter((k) => k.online)
  const cmd = inputs.get(g.id) ?? idle
  const before = r.time
  r.time = cool(r.time, dt)
  if (before > 30 && r.time <= 30) {
    r.nextFlash = Math.min(r.time, Math.max(r.nextFlash, 24))
    emit({ kind: 'finale' })
  }
  for (const k of r.keepers) k.gold = cool(k.gold, dt)
  for (const k of team) {
    k.safe = cool(k.safe, dt)
    k.sprint = cool(k.sprint, dt)
    k.out = cool(k.out, dt)
  }
  environment(r, cmd, dt, emit)
  const board = terrain(r),
    hall = layouts[r.variant],
    { exhibits } = hall
  if (r.victim !== -1 && !team.some((k) => k.id === r.victim)) release(r)
  carryKeepers(r, before, r.time, board)
  moveGhost(r, cmd, dt, board, emit)
  const awake = r.drop && team.filter((k) => !k.down)
  if (awake && awake.length !== 1) r.drop = null
  for (const k of team) {
    const c = inputs.get(k.id) ?? idle
    if (k.down) {
      if (team.length === 1 && (!k.wake || k.wake > 3)) k.wake = 3
      sleepStep(k, c, dt, emit, board)
      continue
    }
    if (!k.caught) {
      const d = distance(k, g)
      // Only actual pursuit triggers a sprint. Rattles and a ghost behind
      // a wall must not turn the controller into a direction finder.
      if (
        !k.sprint &&
        !c.focus &&
        d < 3.5 &&
        (k.x - g.x) * c.x + (k.y - g.y) * c.y > 0.42 * d &&
        ray(k, Math.atan2(g.y - k.y, g.x - k.x), d, board) >= d
      )
        k.sprint = sprintCooldown
      walk(k, c, false, dt, board)
      if (r.drop) {
        const gap = distance(k, r.drop)
        if (gap <= GOLD_RADIUS && ray(k, Math.atan2(r.drop.y - k.y, r.drop.x - k.x), gap, board) >= gap) {
          k.gold = GOLD_TIME
          r.drop = null
          emit({ kind: 'gold' })
        }
      }
      drainLamp(k, dt, emit)
    }
    const d = distance(k, g)
    // Large rides extend beyond the original exhibit's warning radius. Use
    // distance from the ride fence, so tricks work on every approach.
    let fake = false
    if (r.effect >= 0 && r.effect < exhibits.length) {
      fake = hall.ground
        ? nearby(hall.ground.islands[r.effect], k.x, k.y, 2.7)
        : distance(k, exhibits[r.effect]) < 4.5
    }
    const near = fearAt(d)
    const blocked = near === 5 && ray(k, Math.atan2(g.y - k.y, g.x - k.x), d, board) < d
    k.fear = Math.max(fake ? 3 : 0, blocked ? 4 : near)
  }
  // Sample the whole party after movement so seat order cannot change who gets the pulse.
  for (const k of team) if (!k.down) refill(r, k, dt, emit)
  stepBeacon(r, dt, emit)
  let beams = 0,
    focusedHit = false,
    golden = false,
    strongest = 0
  for (const k of team) {
    const strength = beamStrength(k, g, board)
    if (strength > 0) {
      beams++
      if (k.focus) focusedHit = true
      if (k.gold) golden = true
      strongest = Math.max(strongest, strength)
    }
  }
  if (beams && !r.lit) emit({ kind: 'beam' })
  r.lit = beams > 0 || beaconStrength(r) > 0
  if (r.lit && r.victim !== -1) {
    release(r)
    emit({ kind: 'save' })
  }
  if (beams) {
    // Even a brush with the edge breaks a grab. In a crowd, reward keeping the
    // ghost in the bright part of a beam while preserving the teamwork bonus.
    const power = crowded(r) ? 0.4 + 0.6 * strongest : 1
    // Two keepers have fewer chances to cross beams. Reward a focused hit
    // once per tick, without stacking the bonus on a Golden Lantern.
    const bonus = golden ? 1.5 : r.goal === 3 && focusedHit ? 1.25 : 1
    const damage =
      (100 * dt * power * (1 + Math.min(2, beams - 1) * 0.2) * bonus) /
      (r.variant === 'bay' ? bayLightSeconds : lightSeconds)[r.goal]
    const previous = r.hp
    r.hp = Math.max(0, previous - damage)
    if (r.hp < 1e-7) {
      r.hp = 0
      finish(r, true, 'The ghost ran out of health', emit)
      return
    }
    if (Math.ceil(previous / 25) > Math.ceil(r.hp / 25)) emit({ kind: 'milestone' })
  }
  if (cmd.pounce) tryPounce(r, emit)
  for (const k of team)
    if (k.down && team.length > 1) {
      // Recovery decays slowly in the dark so another keeper can take over.
      let rate = 0
      for (const p of team) if (sees(p, k, board)) rate = Math.max(rate, p.gold ? 2 : 1)
      if (rate) k.revive += dt * rate
      else k.revive = cool(k.revive, dt * 0.5)
      if (k.revive >= REVIVE - 1e-7) rise(k, emit)
    }
  const victim = team.find((k) => k.id === r.victim)
  if (victim) grasp(r, victim, dt, emit)
  const living = team.filter((k) => !k.down).length
  if (r.bells >= r.goal) finish(r, false, 'All ' + r.goal + ' collar bells stolen', emit)
  else if (team.length > 1 && !living) finish(r, false, 'Every keeper fell asleep', emit)
  else if (!r.time) finish(r, true, 'The keepers survived until sunrise', emit)
  else {
    const last = team.length > 1 && living === 1
    if (last && !r.lastStand) emit({ kind: 'lastStand' })
    if (last && !r.goldOffered) {
      r.goldOffered = true
      r.drop = goldenSpot(
        r,
        team.find((k) => !k.down)!,
        team,
        board,
      )
    }
    if (!last) r.drop = null
    r.lastStand = last
  }
}
