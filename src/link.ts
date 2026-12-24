import { cycle, beaconStrength } from './beacon.ts'
import { layouts, terrain } from './layout.ts'
import {
  advanceDash,
  DASH_RANGE,
  GOLD_TIME,
  carryKeepers,
  walk,
  clear,
  ray,
  distance,
  reveal,
  sees,
  type Input,
  type Round,
  type Actor,
} from './game.ts'

// Encode only the changing fields of an already filtered player view. A
// dropped patch cannot be applied to the wrong baseline, even on a rejoin.
const roundFields = [
  'time',
  'hp',
  'flash',
  'dash',
  'dashLeft',
  'blackout',
  'pounce',
  'bells',
  'victim',
  'grab',
  'dark',
  'beacon',
  'effect',
  'effectTime',
  'trick',
] as const
const actorFields = [
  'x',
  'y',
  'a',
  'battery',
  'refill',
  'safe',
  'sprint',
  'gold',
  'out',
  'revive',
  'meow',
  'spiritX',
  'spiritY',
  'wake',
] as const
const q = (value: number) => Math.round(value * 1000)
export function pack(r: Round) {
  const values = roundFields.map((k) => q(r[k]))
  values.push(
    q(r.opacity ?? 1),
    +r.lit,
    +r.lastStand,
    ...r.active,
    +r.goldOffered,
    q(r.drop?.x ?? 0),
    q(r.drop?.y ?? 0),
  )
  for (const k of [r.ghost, ...r.keepers]) {
    for (const field of actorFields) values.push(q(k[field]))
    values.push(
      (k.fear << 7) |
        (+k.lock << 6) |
        (+k.down << 5) |
        (+k.caught << 4) |
        (+k.dim << 3) |
        (+k.walking << 2) |
        (+k.focus << 1) |
        +k.online,
    )
  }
  return values
}
export function applyChanges(r: Round, changes: number[]) {
  const v = pack(r)
  if (!Array.isArray(changes) || changes.length % 2 || changes.length > 2 * v.length) return false
  // Validate the whole patch before touching the last confirmed round.
  const board = layouts[r.variant]
  const start = roundFields.length
  const bounds = [
    1000,
    1,
    1,
    board.cells.length - 1,
    board.cells.length - 1,
    1,
    q(board.width),
    q(board.height),
  ]
  const actors = start + bounds.length
  for (let i = 0; i < changes.length; i += 2) {
    const field = changes[i],
      value = changes[i + 1]
    if (
      !Number.isInteger(field) ||
      field < 0 ||
      field >= v.length ||
      (i && field <= changes[i - 2]) ||
      !Number.isSafeInteger(value) ||
      Math.abs(value) > 1000000
    )
      return false
    if (field < start) {
      const key = roundFields[field]
      if (key === 'victim' || key === 'effect') {
        const limit = key === 'effect' ? board.targets.length : 8
        if (value % 1000 || value < -1000 || value >= limit * 1000) return false
      } else if (
        value < 0 ||
        (key === 'beacon' && value > q(cycle)) ||
        (key === 'dashLeft' && value > q(DASH_RANGE)) ||
        (key === 'hp' && value > q(100)) ||
        (key === 'bells' && (value % 1000 || value > q(r.goal)))
      )
        return false
    } else if (field < actors) {
      if (value < 0 || value > bounds[field - start]) return false
    } else {
      const pos = (field - actors) % (actorFields.length + 1)
      if (pos === actorFields.length && (value < 0 || value >= 6 << 7)) return false
      if (actorFields[pos] === 'gold' && (value < 0 || value > q(GOLD_TIME))) return false
    }
    v[field] = value
  }
  if (!!v[actors - 2] !== !!v[actors - 1] || (v[actors - 2] && !v[actors - 3])) return false
  let i = 0
  const read = () => v[i++]
  for (const field of roundFields) r[field] = read() / 1000
  r.opacity = read() / 1000
  r.lit = !!read()
  r.lastStand = !!read()
  r.active = [read(), read()]
  r.goldOffered = !!read()
  const x = read() / 1000,
    y = read() / 1000
  r.drop = x ? { x, y } : null
  for (const k of [r.ghost, ...r.keepers]) {
    for (const field of actorFields) k[field] = read() / 1000
    const bits = read()
    k.online = !!(bits & 1)
    k.focus = !!(bits & 2)
    k.walking = !!(bits & 4)
    k.dim = !!(bits & 8)
    k.caught = !!(bits & 16)
    k.down = !!(bits & 32)
    k.lock = !!(bits & 64)
    k.fear = bits >> 7
  }
  return true
}
// Each receipt describes the last command actually used by the simulation
// and how many milliseconds of that command are already in the snapshot.
// No clock sync or client-provided simulation times are needed.
export type Receipt = [seq: number, elapsed: number]
export class Link {
  private received = 0
  private applied = 0
  private elapsed = 0
  receive(seq: number) {
    if (!Number.isSafeInteger(seq) || seq <= this.received) return false
    this.received = seq
    return true
  }
  stepped(ms: number) {
    if (this.applied !== this.received) {
      this.applied = this.received
      this.elapsed = 0
    }
    this.elapsed += ms
  }
  receipt(): Receipt {
    return [this.applied, Math.round(this.elapsed)]
  }
  seq = 0
  next = 0
  fullAt = 0
  base: number[] = []
  pingAt = 0
  pingId = 0
  rtt = 0
  jitter = 0
  route = ''
  statsAt = 0
  sample(ms: number) {
    if (this.rtt) this.jitter = this.jitter * 0.72 + Math.abs(this.rtt - ms) * 0.28
    this.rtt = this.rtt ? this.rtt * 0.68 + ms * 0.32 : ms
  }
  get quality() {
    const latency = this.rtt + this.jitter
    return latency > 210 ? 2 : latency > 100 ? 1 : 0
  }
  schedule(now: number, force: boolean) {
    const interval = [40, 65, 90][this.quality]
    // Carry ordinary timer rounding forward. After a stall, skip missed
    // slots so a recovering phone never gets a burst of old snapshots.
    this.next = (force || now - this.next >= interval / 2 ? now : this.next) + interval
  }
  label() {
    return this.rtt
      ? [this.route, ['Good', 'Fair', 'Slow'][this.quality], Math.round(this.rtt) + ' ms']
          .filter(Boolean)
          .join(' · ')
      : 'Connecting…'
  }
  async check(pc?: RTCPeerConnection) {
    if (!pc) {
      this.route = 'Relay'
      return
    }
    try {
      const stats = await pc.getStats()
      stats.forEach((s) => {
        if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated) {
          this.route = [s.localCandidateId, s.remoteCandidateId].some(
            (id) => stats.get(id)?.candidateType === 'relay',
          )
            ? 'Relay'
            : 'Direct'
        }
      })
    } catch {}
  }
  diff(next: number[]) {
    const out: number[] = []
    for (let i = 0; i < next.length; i++) if (next[i] !== this.base[i]) out.push(i, next[i])
    return out
  }
}
type Sample = { seq: number; at: number; input: Input }
const maxLead = 200
const staleAfter = 350

type Pose = Pick<Actor, 'x' | 'y' | 'a' | 'cat'> & { time: number }

// Use the TV's round clock for spacing, even if PeerJS delivers two
// updates in a single frame. Only poses from this phone's view enter here.
class RemoteMotion {
  private tracks = new Map<number, Pose[]>()
  private latest = -Infinity
  private received = 0
  private offset = 0
  private period = 40
  private jitter = 0
  private cursor = -Infinity
  reset() {
    this.tracks.clear()
    this.latest = this.cursor = -Infinity
    this.period = 40
    this.jitter = 0
  }
  capture(r: Round, id: number, now: number) {
    const time = Math.round((r.duration - r.time) * 1000)
    const step = time - this.latest
    if (step < 0 || step > 200 || now - this.received > 250) {
      this.reset()
      this.offset = time - now
    } else if (step > 0) {
      this.period += (step - this.period) * 0.2
      this.jitter += (Math.abs(now - this.received - step) - this.jitter) * 0.2
      this.offset += (time - now - this.offset) * 0.12
    }
    for (const p of [r.ghost, ...r.keepers]) {
      if (p.id === id) continue
      if (!p.online || p.x < 0 || p.down || p.caught || (p === r.ghost && r.victim >= 0)) {
        this.tracks.delete(p.id)
        continue
      }
      let track = this.tracks.get(p.id)
      if (!track) {
        track = []
        this.tracks.set(p.id, track)
      }
      const last = track.at(-1)
      // A visible ghost can dash at up to 14.025 units/s. Keep interpolating
      // only uninterrupted sightings. Hidden ghosts lose their tracks above.
      const speed = p === r.ghost ? 0.0141 : 0.0045
      if (
        last &&
        (last.time !== this.latest || last.cat !== p.cat || distance(last, p) > 0.03 + step * speed)
      )
        track.length = 0
      else if (last && !step) track.pop()
      track.push({ time, x: p.x, y: p.y, a: p.a, cat: p.cat })
      if (track.length > 7) track.shift()
    }
    this.received = now
    this.latest = time
  }
  advance(now: number) {
    // Hold roughly one update plus a small allowance for uneven delivery.
    const delay = Math.min(108, Math.max(38, this.period + 8 + this.jitter * 0.75))
    // Never rewind or extrapolate beyond the last confirmed pose.
    this.cursor = Math.max(this.cursor, Math.min(this.latest, now + this.offset - delay))
  }
  pose(p: Actor, board: ReturnType<typeof terrain>) {
    const track = this.tracks.get(p.id)
    if (!track || track.length < 2 || this.cursor >= this.latest) return p
    let i = track.length - 2
    while (i > 0 && track[i].time > this.cursor) i--
    const a = track[i],
      b = track[i + 1]
    const f = Math.max(0, (this.cursor - a.time) / (b.time - a.time))
    const x = a.x + (b.x - a.x) * f,
      y = a.y + (b.y - a.y) * f
    if (x === p.x && y === p.y && a.a === p.a && b.a === p.a) return p
    if (!reachable(p, x, y, board)) return p
    const turn = b.a - a.a
    return { ...p, x, y, a: a.a + Math.atan2(Math.sin(turn), Math.cos(turn)) * f }
  }
}

function reachable(p: Actor, x: number, y: number, board: ReturnType<typeof terrain>) {
  if (x === p.x && y === p.y) return true
  const d = Math.hypot(x - p.x, y - p.y)
  return clear(x, y, 0.2, board) && ray(p, Math.atan2(y - p.y, x - p.x), d, board) >= d
}

export class Motion {
  readonly remote = new RemoteMotion()
  private local?: Actor
  private samples: Sample[] = []
  private last = 0
  private lastDash = 0
  private flight?: { x: number; y: number; left: number; at: number }
  private applied = 0
  private through = 0
  private sequence = 0
  get next() {
    return this.sequence + 1
  }
  reset() {
    this.remote.reset()
    this.flight = undefined
    this.local = undefined
    this.samples.length = 0
    this.last = this.lastDash = this.through = this.applied = 0
    // Keep sequence monotonic. A delayed receipt must never match a new input.
  }
  urgent(c: Input) {
    const old = this.samples.at(-1)?.input
    if (!old || c.lock !== old.lock || c.focus !== old.focus) return true
    // Send stick starts, releases and sharp turns on the next input tick.
    const changed = (x: number, y: number, a: number, b: number) =>
      !!(x || y) !== !!(a || b) || Math.hypot(x - a, y - b) >= 0.32
    return changed(c.x, c.y, old.x, old.y) || changed(c.u, c.v, old.u, old.v)
  }
  interval(c: Input, quality: number) {
    const old = this.samples.at(-1)?.input
    // The TV continues applying a held command. Refresh it well before
    // the stale-input timeout, while still sending every change promptly.
    if (old && c.x === old.x && c.y === old.y && c.u === old.u && c.v === old.v) return 120
    return [27, 40, 58][quality]
  }
  sent(at: number, input: Input) {
    this.samples.push({ seq: ++this.sequence, at, input: { ...input } })
    if (this.samples.length > 32) this.samples.shift()
  }
  confirm([seq, elapsed]: Receipt) {
    if (seq < this.applied || seq > this.sequence || !Number.isFinite(elapsed) || elapsed < 0) return
    const i = this.samples.findIndex((s) => s.seq === seq)
    if (i < 0) return
    this.applied = seq
    this.through = this.samples[i].at + elapsed
    // Also keep the command that was active at the previous render. A
    // receipt may have overtaken that frame on a very fast connection.
    let discard = i
    while (discard > 0 && this.samples[discard].at > this.last) discard--
    this.samples.splice(0, discard)
  }
  lampOff(actor: Actor, input: Input) {
    // A tap is consumed once by the TV. Keep displaying it while in flight.
    let off = actor.dim
    for (const s of this.samples) if (s.seq > this.applied && s.input.lamp) off = !off
    return input.lamp ? !off : off
  }
  private replay(
    target: Actor,
    ghost: boolean,
    from: number,
    now: number,
    board: ReturnType<typeof terrain>,
    r: Round,
    leadStart: number,
  ) {
    // Keep the confirmed command until the next stick sample supersedes it.
    // Replay floor motion before walking, just as on the TV. The snapshot
    // clock corresponds to leadStart, even when replaying a partial frame.
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i]
      if (s.at > now) break
      const end = Math.min(now, this.samples[i + 1]?.at ?? now, s.at + staleAfter)
      if (!ghost && s.input.lamp && s.seq > this.applied && s.at >= from) target.dim = !target.dim
      let ms = end - Math.max(from, s.at)
      while (ms > 0) {
        const step = Math.min(ms, 1000 / 60)
        if (!ghost) {
          const before = r.time - (end - ms - leadStart) / 1000
          carryKeepers(r, before, before - step / 1000, board, [target])
        }
        walk(target, s.input, ghost, step / 1000, board, r.lit)
        ms -= step
      }
    }
  }
  project(r: Round, id: number, input: Input, now: number, age: number) {
    const last = this.last
    const dt = Math.max(0, (now - last) / 1000)
    const board = terrain(r)
    const leadStart = Math.max(now - maxLead, this.through)
    const dashed = r.dash > this.lastDash
    if (!r.dashLeft || dashed || age > staleAfter) this.flight = undefined
    this.lastDash = r.dash
    this.last = now
    this.remote.advance(now)
    let dashLeft = r.dashLeft
    const pose = (p: Actor) => {
      const ghost = p === r.ghost
      if (!p.online || p.x < 0 || age > staleAfter || p.caught || p.down || (ghost && r.victim >= 0)) {
        if (p.id === id) this.local = undefined
        return p
      }
      if (p.id !== id) return this.remote.pose(p, board)
      const target = { ...p }
      if (ghost && r.dashLeft) {
        // Run a confirmed dash on one clock. Re-starting from each packet
        // would move the ghost backwards when two updates arrive together.
        const flight = (this.flight ??= { x: p.x, y: p.y, left: r.dashLeft, at: now - age })
        target.x = flight.x
        target.y = flight.y
        const elapsed = now - flight.at - Math.max(0, age - maxLead)
        dashLeft = advanceDash(target, flight.left, elapsed / 1000)
        this.local = target
        return target
      }
      if (ghost && dashed) {
        // A very short dash may already have landed on the first update.
        this.local = undefined
        return p
      }
      this.replay(target, ghost, leadStart, now, board, r, leadStart)
      if (!ghost) target.dim = this.lampOff(p, input)
      // Local aim and lens changes don't wait for a network tick.
      walk(target, input, ghost, 0, board)
      const prev = this.local
      if (prev?.id === id && dt < 0.12 && distance(prev, target) < 0.65) {
        // Advance local motion before smoothing the residual correction.
        const continued = { ...prev }
        if (age < maxLead) this.replay(continued, ghost, last, now, board, r, leadStart)
        const f = 1 - Math.exp(-dt * 22)
        const x = continued.x + (target.x - continued.x) * f
        const y = continued.y + (target.y - continued.y) * f
        if (reachable(target, x, y, board)) {
          target.x = x
          target.y = y
        }
      }
      this.local = target
      return target
    }
    const prediction = { ...r, ghost: pose(r.ghost), keepers: r.keepers.map(pose), dashLeft }
    if (id === r.ghostId) prediction.dash = Math.max(0, r.dash - age / 1000)
    if (id !== r.ghostId && prediction.ghost.x >= 0) {
      // Turning or switching off the lamp hides the ghost immediately. Local
      // prediction can only reduce the visibility granted by the TV.
      prediction.opacity = Math.min(r.opacity ?? 1, reveal(prediction, id))
      const self = prediction.keepers.find((k) => k.id === id)
      prediction.lit =
        !!self && r.lit && (sees(self, prediction.ghost, board) || beaconStrength(prediction) > 0)
    }
    return prediction
  }
}
