import cats from './cats.json' with { type: 'json' }
import {
  actions,
  DASH_RANGE,
  GOLD_TIME,
  command,
  idle,
  targets,
  type Actor,
  type Input,
  type Round,
  type SoundEvent,
} from './game.ts'
import { cycle } from './beacon.ts'
import { layouts } from './layout.ts'
import { yowls } from './yowls.ts'
import type { Receipt } from './link.ts'
import type { State } from './room.ts'

export const CALL_COOLDOWN = 2200
export type LobbyCall = 'meow' | 'boo' | 'ding'
export type Message =
  | { type: 'call'; voice: LobbyCall }
  | { type: 'cat'; cat: number }
  | { type: 'volunteer'; yes: boolean }
  | { type: 'leave' | 'start' | 'skipIntro' | 'refresh' }
  | { type: 'locate'; play: number }
  | { type: 'pong'; sent: number }
  | { type: 'input'; input: Input; seq: number; play: number }
export type Join = { type: 'join'; token: string }
export type Response =
  | { type: 'sync'; id: number; state: State; seq: number; play: number; ack: Receipt }
  | { type: 'patch'; seq: number; data: number[]; ack: Receipt }
  | { type: 'ping'; sent: number; rtt: number; route: string }
  | { type: 'fx'; event: SoundEvent }
  | { type: 'error'; message: string }

// PeerJS raw mode lets us bound the text before parsing it and discard
// invalid JSON without throwing from a data-channel callback.
function parse(data: unknown, limit: number) {
  if (typeof data !== 'string' || !data.length || data.length > limit) return
  try {
    const value = JSON.parse(data)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
}
const integer = (n: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= min && n <= max
const seat = (n: number) => integer(n, 0, 7)
const cat = (n: number) => integer(n, 0, cats.length - 1)
const bool = (b: boolean) => typeof b === 'boolean'
const axis = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1
const inputKeys = Object.keys(idle).length
const tokenPattern = /^[A-HJ-NP-Z2-9]{24}$/
export const validToken = (v: unknown): v is string => typeof v === 'string' && tokenPattern.test(v)
export function readJoin(data: unknown): Join | undefined {
  const msg = parse(data, 96)
  if (msg?.type === 'join' && Object.keys(msg).length === 2 && validToken(msg.token)) return msg
}

export function readMessage(data: unknown): Message | undefined {
  const msg = parse(data, 768)
  if (!msg) return
  const count = Object.keys(msg).length
  switch (msg.type) {
    case 'input': {
      const c = msg.input
      if (
        count === 4 &&
        integer(msg.seq, 1) &&
        integer(msg.play) &&
        c &&
        Object.keys(c).length === inputKeys &&
        axis(c.x) &&
        axis(c.y) &&
        axis(c.u) &&
        axis(c.v) &&
        bool(c.focus) &&
        bool(c.lock) &&
        actions.every((key) => bool(c[key])) &&
        integer(c.trick, -1, targets.length - 1)
      )
        return msg
      break
    }
    case 'locate':
      if (count === 2 && integer(msg.play)) return msg
      break
    case 'leave':
    case 'start':
    case 'skipIntro':
    case 'refresh':
      if (count === 1) return msg
      break
    case 'call':
      if (count === 2 && (msg.voice === 'meow' || msg.voice === 'boo' || msg.voice === 'ding')) return msg
      break
    case 'volunteer':
      if (count === 2 && bool(msg.yes)) return msg
      break
    case 'cat':
      if (count === 2 && cat(msg.cat)) return msg
      break
    case 'pong':
      if (count === 2 && Number.isFinite(msg.sent) && msg.sent > 0) return msg
  }
}

// The seat assigned by the TV determines the available controls. Keep
// movement even when a phone still has an old button held after a redraw.
export function roleInput(c: Input, ghost: boolean) {
  const { x, y } = c
  return ghost
    ? command({ x, y, dash: c.dash, pounce: c.pounce, blackout: c.blackout, trick: c.trick })
    : command({ x, y, u: c.u, v: c.v, focus: c.focus, lock: c.lock, meow: c.meow })
}

const sounds = new Set([
  'greet',
  'rattle',
  'slam',
  'storm',
  'outage',
  'blackout',
  'revive',
  'meow',
  'low',
  'charge',
  'pounce',
  'scare',
  'bell',
  'keepersWin',
  'ghostWins',
  'finale',
  'dash',
  'beam',
  'beacon',
  'save',
  'milestone',
  'gold',
  'lastStand',
])
function sound(e: SoundEvent) {
  return (
    e &&
    sounds.has(e.kind) &&
    (e.voice === undefined || integer(e.voice, 0, yowls.length - 1)) &&
    (e.ride === undefined || integer(e.ride, 0, 3)) &&
    (e.only === undefined || (Array.isArray(e.only) && e.only.length <= 8 && e.only.every(seat)))
  )
}
const finite = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1000
function actor(p: Actor) {
  return (
    p &&
    seat(p.id) &&
    cat(p.cat) &&
    integer(p.fear, 0, 5) &&
    bool(p.lock) &&
    finite(p.gold) &&
    p.gold >= 0 &&
    p.gold <= GOLD_TIME &&
    [
      p.x,
      p.y,
      p.a,
      p.battery,
      p.refill,
      p.safe,
      p.sprint,
      p.out,
      p.revive,
      p.spiritX,
      p.spiritY,
      p.meow,
      p.wake,
    ].every(finite) &&
    [p.online, p.focus, p.walking, p.dim, p.caught, p.down].every(bool)
  )
}
function round(r: Round) {
  if (!r || !['gallery', 'grand', 'waves', 'bay'].includes(r.variant)) return false
  const board = layouts[r.variant]
  return (
    actor(r.ghost) &&
    r.ghostId === r.ghost.id &&
    Array.isArray(r.keepers) &&
    r.keepers.length <= 7 &&
    r.keepers.every(actor) &&
    new Set([r.ghostId, ...r.keepers.map((k) => k.id)]).size === r.keepers.length + 1 &&
    Array.isArray(r.active) &&
    r.active.length === 2 &&
    r.active.every((i) => integer(i, 0, board.cells.length - 1)) &&
    integer(r.effect, -1, board.targets.length - 1) &&
    integer(r.victim, -1, 7) &&
    integer(r.goal, 2, 8) &&
    finite(r.beacon) &&
    r.beacon >= 0 &&
    r.beacon <= cycle &&
    finite(r.hp) &&
    r.hp >= 0 &&
    r.hp <= 100 &&
    bool(r.goldOffered) &&
    (r.drop === null ||
      (r.goldOffered &&
        r.drop &&
        finite(r.drop.x) &&
        finite(r.drop.y) &&
        r.drop.x > 0 &&
        r.drop.y > 0 &&
        r.drop.x <= board.width &&
        r.drop.y <= board.height)) &&
    integer(r.bells, 0, r.goal) &&
    finite(r.dashLeft) &&
    r.dashLeft >= 0 &&
    r.dashLeft <= DASH_RANGE &&
    finite(r.hold) &&
    r.hold > 0 &&
    [
      r.time,
      r.duration,
      r.flash,
      r.nextFlash,
      r.grab,
      r.pounce,
      r.dash,
      r.blackout,
      r.trick,
      r.dark,
      r.effectTime,
      r.nextEvent,
      r.opacity ?? 1,
    ].every(finite) &&
    bool(r.lit) &&
    bool(r.lastStand) &&
    bool(r.win) &&
    typeof r.result === 'string'
  )
}
function state(s: State, id: number) {
  return (
    s &&
    (s.venue === 'museum' || s.venue === 'waves' || s.venue === 'bay') &&
    integer(s.serial) &&
    finite(s.delay) &&
    typeof s.reason === 'string' &&
    Array.isArray(s.players) &&
    s.players.length <= 8 &&
    s.players.every((p) => p && seat(p.id) && cat(p.cat) && bool(p.online) && bool(p.volunteer)) &&
    new Set(s.players.map((p) => p.id)).size === s.players.length &&
    s.players.some((p) => p.id === id) &&
    (s.stage === 'lobby'
      ? !s.round
      : ['draw', 'hunt', 'paused', 'end'].includes(s.stage) && !!s.round && round(s.round))
  )
}
function receipt(a: Receipt) {
  return Array.isArray(a) && a.length === 2 && integer(a[0]) && integer(a[1])
}
export function readResponse(data: unknown): Response | undefined {
  const msg = parse(data, 16384)
  if (!msg) return
  switch (msg.type) {
    case 'sync':
      if (
        seat(msg.id) &&
        integer(msg.seq, 1) &&
        integer(msg.play) &&
        receipt(msg.ack) &&
        state(msg.state, msg.id)
      )
        return msg
      break
    case 'patch':
      if (integer(msg.seq, 1) && receipt(msg.ack) && Array.isArray(msg.data) && msg.data.length <= 256)
        return msg
      break
    case 'ping':
      if (
        Number.isFinite(msg.sent) &&
        Number.isFinite(msg.rtt) &&
        ['', 'Direct', 'Relay'].includes(msg.route)
      )
        return msg
      break
    case 'fx':
      if (sound(msg.event)) return msg
      break
    case 'error':
      if (typeof msg.message === 'string' && msg.message.length <= 160) return msg
  }
}

// Independent budgets prevent one phone from using another's allowance.
// Bursts cover queued packets released together after a short Wi-Fi stall.
export class Budget {
  private tokens: number
  private previous = 0
  private rate: number
  private capacity: number
  constructor(rate: number, capacity: number) {
    this.rate = rate
    this.tokens = this.capacity = capacity
  }
  take(now: number) {
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.previous) * this.rate) / 1000)
    this.previous = now
    if (this.tokens < 1) return false
    this.tokens--
    return true
  }
}
