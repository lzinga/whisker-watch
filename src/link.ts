import { terrain } from './layout.ts'
import {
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
  'exposure',
  'flash',
  'dash',
  'blackout',
  'pounce',
  'hearts',
  'bells',
  'escape',
  'victim',
  'grab',
  'dark',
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
  values.push(q(r.opacity ?? 1), +r.lit, +r.lastStand, ...r.active)
  for (const k of [r.ghost, ...r.keepers]) {
    for (const field of actorFields) values.push(q(k[field]))
    values.push(
      (k.fear << 6) |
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
  if (!Array.isArray(changes) || changes.length % 2) return false
  for (let i = 0; i < changes.length; i += 2) {
    const field = changes[i]
    if (!Number.isInteger(field) || field < 0 || field >= v.length || !Number.isFinite(changes[i + 1]))
      return false
    v[field] = changes[i + 1]
  }
  let i = 0
  const read = () => v[i++]
  for (const field of roundFields) r[field] = read() / 1000
  r.opacity = read() / 1000
  r.lit = !!read()
  r.lastStand = !!read()
  r.active = [read(), read()]
  for (const k of [r.ghost, ...r.keepers]) {
    for (const field of actorFields) k[field] = read() / 1000
    const bits = read()
    k.online = !!(bits & 1)
    k.focus = !!(bits & 2)
    k.walking = !!(bits & 4)
    k.dim = !!(bits & 8)
    k.caught = !!(bits & 16)
    k.down = !!(bits & 32)
    k.fear = bits >> 6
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

export class Motion {
  private poses = new Map<number, Actor>()
  private samples: Sample[] = []
  private last = 0
  private lastDash = 0
  private applied = 0
  private through = 0
  private sequence = 0
  get next() {
    return this.sequence + 1
  }
  reset() {
    this.poses.clear()
    this.samples.length = 0
    this.last = this.lastDash = this.through = this.applied = 0
    // Keep sequence monotonic. A delayed receipt must never match a new input.
  }
  urgent(c: Input) {
    const old = this.samples.at(-1)?.input
    if (!old || c.focus !== old.focus) return true
    // Send stick starts, releases and sharp turns on the next input tick.
    const changed = (x: number, y: number, a: number, b: number) =>
      !!(x || y) !== !!(a || b) || Math.hypot(x - a, y - b) >= 0.32
    return changed(c.x, c.y, old.x, old.y) || changed(c.u, c.v, old.u, old.v)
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
        walk(target, s.input, ghost, step / 1000, board)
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
    this.lastDash = r.dash
    this.last = now
    const pose = (p: Actor) => {
      const ghost = p === r.ghost
      if (
        !p.online ||
        p.x < 0 ||
        age > staleAfter ||
        p.caught ||
        p.down ||
        (ghost && (dashed || r.victim >= 0))
      ) {
        this.poses.delete(p.id)
        return p
      }
      const own = p.id === id
      const target = { ...p }
      if (own) {
        this.replay(target, ghost, leadStart, now, board, r, leadStart)
        if (!ghost) target.dim = this.lampOff(p, input)
        // Local aim and lens changes don't wait for a network tick.
        walk(target, input, ghost, 0, board)
      }
      const prev = this.poses.get(p.id)
      if (prev && dt < 0.12 && distance(prev, target) < (own ? 0.65 : 1.15)) {
        // Advance local motion before smoothing the residual correction so a
        // steady walk doesn't trail the stick. Remote actors interpolate only.
        const continued = { ...prev }
        if (own && age < maxLead) this.replay(continued, ghost, last, now, board, r, leadStart)
        const f = 1 - Math.exp(-dt * (own ? 22 : 19))
        const x = continued.x + (target.x - continued.x) * f
        const y = continued.y + (target.y - continued.y) * f
        const d = Math.hypot(x - target.x, y - target.y)
        if (clear(x, y, 0.2, board) && ray(target, Math.atan2(y - target.y, x - target.x), d, board) >= d) {
          target.x = x
          target.y = y
        }
        if (!own) {
          const angle = target.a - prev.a
          target.a = prev.a + Math.atan2(Math.sin(angle), Math.cos(angle)) * f
        }
      }
      this.poses.set(p.id, target)
      return target
    }
    const prediction = { ...r, ghost: pose(r.ghost), keepers: r.keepers.map(pose) }
    if (id !== r.ghostId && prediction.ghost.x >= 0) {
      // Turning or switching off the lamp hides the ghost immediately. Local
      // prediction can only reduce the visibility granted by the TV.
      prediction.opacity = Math.min(r.opacity ?? 1, reveal(prediction, id))
      const self = prediction.keepers.find((k) => k.id === id)
      prediction.lit = !!self && r.lit && sees(self, prediction.ghost, board)
    }
    return prediction
  }
}
