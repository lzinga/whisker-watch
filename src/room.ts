import { Peer, type DataConnection, type PeerOptions } from 'peerjs'
import {
  pressed,
  DRAW_SECONDS,
  INTRO_SECONDS,
  retain,
  consumed,
  pendingInput,
  joinHunt,
  createRound,
  chooseCat,
  tick,
  view,
} from './game.ts'
import type { Input, Player, Round, SoundEvent } from './game.ts'
import { LOCATE_COOLDOWN } from './tracking.ts'
import { Greetings } from './greetings.ts'
import { RoundReplay } from './replay.ts'

import type { Venue } from './layout.ts'
import { Link, Motion, pack, applyChanges } from './link.ts'
import {
  Budget,
  CALL_COOLDOWN,
  type LobbyCall,
  readJoin,
  readMessage,
  readResponse,
  roleInput,
  validToken,
  type Join,
  type Message,
  type Response,
} from './protocol.ts'
export type State = {
  venue: Venue
  stage: 'lobby' | 'draw' | 'hunt' | 'paused' | 'end'
  players: Player[]
  round?: Round
  serial: number
  delay: number
  reason: string
}
function fresh(): State {
  return { venue: 'museum', players: [], stage: 'lobby', serial: 0, delay: 0, reason: '' }
}
export const leader = (state: State) => state.players.find((p) => p.online)?.id
export const ready = (state: State) => state.players.filter((p) => p.online).length >= 2
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const randomId = (length: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), (n) => alphabet[n % alphabet.length]).join('')
// A seat carries a numeric cat index. Keep older rosters out of these rooms.
export const prefix = 'whisker-watch-v13-'
export const RETRY_LIMIT = 6
const port = document.querySelector<HTMLMetaElement>('meta[name="local-signal"]')?.content
const options: PeerOptions = port
  ? {
      host: location.hostname,
      port: +port,
      path: '/signal',
      secure: location.protocol === 'https:',
      config: { iceServers: [] },
    }
  : {}
const send = (c: DataConnection, payload: Join | Message | Response) => {
  if (!c.open || c.dataChannel.bufferedAmount >= 64000) return false
  try {
    c.send(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

function receive<T>(
  c: DataConnection,
  decode: (data: unknown) => T | undefined,
  handle: (msg: T, now: number) => void | false,
  blocked: () => void,
) {
  const traffic = new Budget(90, 120)
  const violations = new Budget(2, 16)
  let stopped = false
  c.on('data', (data) => {
    if (stopped || !c.open) return
    const now = performance.now()
    const msg = traffic.take(now) ? decode(data) : undefined
    if (msg && handle(msg, now) !== false) return
    if (violations.take(now)) return
    stopped = true
    blocked()
  })
}

export class Room {
  peer: Peer
  state = fresh()
  code: string
  me = -1
  host: boolean
  status = 'Connecting…'
  link?: DataConnection
  clients = new Map<number, { connection: DataConnection; token: string; last: number; net: Link }>()
  net = new Link()
  motion = new Motion()
  readonly replay = new RoundReplay()
  private replaying = false
  private greetings = new Greetings()
  onLobbyCall?: (id: number, voice: LobbyCall) => void
  private callAfter = new Map<number, number>()
  // Local display only. Never include these pulses in the round or the ghost's snapshots.
  readonly locators = new Map<number, number>()
  private play = 0
  private pending = new Set<DataConnection>()
  inputs = new Map<number, Input>()
  changed: () => void
  effect: (e: SoundEvent) => void
  lastSync = 0
  lastContact = 0
  closed = false
  token = ''
  attempts = 0
  retryAt = 0
  private manualAfter = 0
  stopped = false
  constructor(code: string, changed: () => void, effect: (e: SoundEvent) => void) {
    this.host = !code
    this.changed = changed
    this.effect = effect
    this.code = code || randomId(6)
    this.peer = this.host ? new Peer(prefix + this.code, options) : new Peer(options)
    if (!this.host) {
      this.token = randomId(24)
      try {
        const saved = sessionStorage.getItem(prefix + code)
        if (validToken(saved)) this.token = saved
        sessionStorage.setItem(prefix + code, this.token)
      } catch {}
    }
    this.listen()
  }
  private listen() {
    const peer = this.peer
    // A forced retry may have replaced a stalled signaling connection.
    const active = () => peer === this.peer && !this.closed && !this.stopped
    setTimeout(() => {
      if (active() && !peer.open && !this.link?.open)
        this.fail(
          this.host
            ? 'Room service unavailable. Check your network and try again.'
            : 'Room service unavailable',
          true,
        )
    }, 15000)
    peer.on('open', () => {
      if (!active()) return
      if (this.host) {
        this.status = ''
        this.changed()
      } else if (!this.link) this.connect()
    })
    peer.on('disconnected', () => {
      if (!active()) return
      if (this.host && this.state.stage === 'lobby') this.status = 'Reconnecting to the room service…'
      this.changed()
      setTimeout(() => {
        if (active() && !peer.destroyed && peer.disconnected) peer.reconnect()
      }, 1800)
    })
    peer.on('error', (err) => {
      if (!active()) return
      if (!this.host && err.type === 'peer-unavailable') {
        this.fail('Room not found', true)
        return
      }
      if (this.host && err.type === 'peer-unavailable') return
      if (this.peer.destroyed || err.type === 'unavailable-id' || err.type === 'server-error') {
        this.fail(
          this.host ? 'Room service unavailable. Go back and try again.' : 'Room service unavailable',
          true,
        )
      } else if (!this.host && !this.link?.open) this.retry()
    })
    peer.on('connection', (c) => {
      if (!this.host || this.closed || c.serialization !== 'raw' || this.pending.size >= 16) {
        c.close()
        return
      }
      // No player slot or game state until a valid first message arrives.
      this.pending.add(c)
      const timeout = setTimeout(() => {
        this.pending.delete(c)
        c.close()
      }, 12000)
      const cleanup = () => {
        clearTimeout(timeout)
        this.pending.delete(c)
      }
      c.once('close', cleanup)
      c.once('error', cleanup)
      c.once('data', (data) => {
        if (!this.pending.has(c)) return
        cleanup()
        const join = readJoin(data)
        if (this.closed || !c.open || !join) return c.close()
        this.accept(c, join.token)
      })
    })
  }
  fail(message: string, retryable = false) {
    this.status = message
    this.stopped = true
    this.retryAt = 0
    this.attempts = !this.host && retryable ? Math.max(1, this.attempts) : 0
    this.changed()
  }
  get reconnecting() {
    return !this.host && !this.closed && this.attempts > 0
  }
  reconnectDetail(now: number) {
    if (this.stopped) return 'Automatic retries stopped'
    if (!navigator.onLine) return 'Automatic retries paused'
    const wait = Math.ceil((this.retryAt - now) / 1000)
    const step = !this.peer.open
      ? 'Finding the room service…'
      : wait > 0
        ? 'Next try in ' + wait + 's'
        : this.link?.open
          ? 'Restoring your seat…'
          : 'Waiting for the TV…'
    return 'Attempt ' + this.attempts + ' of ' + RETRY_LIMIT + ' · ' + step
  }
  canRetryNow(now: number) {
    return this.reconnecting && now >= this.manualAfter
  }
  private clearLink() {
    // Unhook first so the old channel's close event cannot schedule another try.
    const old = this.link
    this.link = undefined
    old?.close()
  }
  retryNow() {
    const now = performance.now()
    if (!this.canRetryNow(now)) return
    this.manualAfter = now + 1000
    if (this.stopped) this.attempts = 1
    else if (!this.retryAt) this.attempts = Math.min(this.attempts + 1, RETRY_LIMIT)
    this.stopped = false
    this.retryAt = 0
    this.status = 'Reconnecting to the TV…'
    this.clearLink()
    // Keep the seat token even when the phone has lost the room service.
    if (this.peer.open && !this.peer.disconnected && !this.peer.destroyed) this.connect()
    else {
      const old = this.peer
      this.peer = new Peer(options)
      this.listen()
      old.destroy()
    }
    this.changed()
  }
  connect() {
    if (this.stopped || this.closed) return
    this.retryAt = 0
    const c = this.peer.connect(prefix + this.code, {
      reliable: true,
      serialization: 'raw',
    })
    this.link = c
    this.net = new Link()
    this.motion.reset()
    this.lastContact = performance.now()
    c.once('open', () => {
      if (this.link !== c || this.closed || this.stopped) return c.close()
      if (!send(c, { type: 'join', token: this.token })) this.retry()
    })
    let refreshAt = 0
    receive(
      c,
      readResponse,
      (msg, now) => {
        if (this.link !== c || this.closed || this.stopped) return
        if (msg.type === 'error') {
          this.fail(msg.message)
          return
        }
        if (msg.type === 'fx') {
          this.effect(msg.event)
          return
        }
        if (msg.type === 'ping') {
          if (msg.rtt > 0) this.net.sample(msg.rtt)
          this.net.route = msg.route
          this.do({ type: 'pong', sent: msg.sent })
          return
        }
        if (msg.type === 'patch') {
          if (
            this.state.stage !== 'hunt' ||
            !this.state.round ||
            this.net.seq + 1 !== msg.seq ||
            !applyChanges(this.state.round, msg.data)
          ) {
            if (now >= refreshAt) {
              this.do({ type: 'refresh' })
              refreshAt = now + 500
            }
            return false
          }
          this.net.seq = msg.seq
          this.motion.confirm(msg.ack)
          this.lastContact = performance.now()
          this.motion.remote.capture(this.state.round, this.me, this.lastContact)
          return
        }
        if (msg.type !== 'sync') return
        this.net.seq = msg.seq
        this.status = ''
        if (this.play !== msg.play || msg.state.stage !== 'hunt' || this.me !== msg.id) this.motion.reset()
        if (this.play !== msg.play || this.me !== msg.id) this.locators.clear()
        this.play = msg.play
        this.motion.confirm(msg.ack)
        this.me = msg.id
        this.state = msg.state
        this.lastContact = performance.now()
        if (this.state.stage === 'hunt' && this.state.round)
          this.motion.remote.capture(this.state.round, this.me, this.lastContact)
        this.attempts = 0
        this.manualAfter = 0
        this.changed()
      },
      () => {
        if (this.link === c) this.fail('Unexpected data from the TV. Check the room code and rejoin.')
        c.close()
      },
    )
    const lost = () => {
      if (this.link === c) this.retry()
    }
    c.on('close', lost)
    c.on('error', lost)
  }
  retry() {
    if (this.closed || this.retryAt || this.stopped) return
    if (this.attempts >= RETRY_LIMIT) {
      this.fail('Couldn’t reach the TV', true)
      return
    }
    this.attempts++
    this.retryAt = performance.now() + Math.min(4500, 600 * this.attempts)
    this.status = 'Reconnecting to the TV…'
    this.clearLink()
    this.changed()
  }
  private accept(c: DataConnection, token: string) {
    const reject = (message: string) => {
      send(c, { type: 'error', message })
      setTimeout(() => c.close(), 350)
    }
    let p = this.state.players.find((s) => this.clients.get(s.id)?.token === token)
    if (!p) {
      if (this.state.stage === 'draw')
        return reject('The ghost is being drawn. Join again in a few seconds.')
      if (this.state.players.length === 8) return reject('All eight places are taken.')
      const slots = Array.from({ length: 8 }, (_, i) => i)
      const free = (key: 'id' | 'cat') => slots.find((n) => !this.state.players.some((s) => s[key] === n))!
      p = { id: free('id'), cat: free('cat'), online: true, volunteer: false }
      this.state.players.push(p)
      // A new seat gets one TV welcome. Reconnecting reuses an existing seat.
      if (this.state.stage === 'lobby') this.effect({ kind: 'join' })
      if (this.state.round && ['hunt', 'paused'].includes(this.state.stage)) joinHunt(this.state.round, p)
    }
    const id = p.id,
      previous = this.clients.get(id)
    const client = { connection: c, token, last: performance.now(), net: new Link() }
    this.clients.set(id, client)
    previous?.connection.close()
    p.online = true
    this.inputs.delete(id)
    const lobby = new Budget(5, 12)
    const refresh = new Budget(2, 3)
    receive(
      c,
      readMessage,
      (msg, now) => {
        if (this.clients.get(id) !== client) return
        if (msg.type === 'pong') {
          if (msg.sent === client.net.pingId && msg.sent > 0) {
            client.net.sample(now - msg.sent)
            client.net.pingId = 0
          }
          return
        }
        if (msg.type === 'refresh') {
          if (!refresh.take(now)) return false
          client.net.fullAt = 0
          client.net.next = 0
          return
        }
        if (msg.type === 'leave') {
          this.drop(id, true)
          return
        }
        if (msg.type === 'locate') {
          if (this.play === msg.play && p.online && this.canLocate(id, now)) this.locators.set(id, now)
          return
        }
        if (msg.type === 'input') {
          if (this.state.stage === 'hunt') {
            if (this.play !== msg.play || !client.net.receive(msg.seq)) return
            // Retain short taps until the next simulation step.
            const next = retain(roleInput(msg.input, this.state.round!.ghostId === id), this.inputs.get(id))
            this.inputs.set(id, next)
          }
          client.last = now
          if (!p.online) {
            p.online = true
            this.sync()
          }
          return
        }
        if (!lobby.take(now)) return false
        if (msg.type === 'call') {
          // Keep the cooldown on the TV seat across cat swaps and reconnects.
          if (this.state.stage === 'lobby' && p.online && now >= (this.callAfter.get(id) ?? 0)) {
            this.callAfter.set(id, now + CALL_COOLDOWN)
            this.onLobbyCall?.(id, msg.voice)
          }
          return
        }
        if (msg.type === 'skipIntro' && leader(this.state) === id) this.skipIntro()
        if (this.state.stage !== 'lobby' && this.state.stage !== 'end') return
        if (this.state.stage === 'end' && this.state.delay > 0) return
        if (msg.type === 'start' && leader(this.state) === id) this.start()
        if (msg.type === 'cat') {
          if (chooseCat(this.state.players, id, msg.cat)) this.sync()
        }
        if (msg.type === 'volunteer' && p.volunteer !== msg.yes) {
          p.volunteer = msg.yes
          this.sync()
        }
      },
      () => reject('Too many invalid or rapid messages. Rejoin the room to try again.'),
    )
    const lost = () => {
      if (this.clients.get(id) === client) this.drop(id, false)
    }
    c.on('close', lost)
    c.on('error', lost)
    this.sync()
  }
  drop(id: number, released: boolean) {
    if (this.closed) return
    const p = this.state.players.find((p) => p.id === id)
    if (!p) return
    const c = this.clients.get(id)!
    p.online = false
    this.locators.delete(id)
    this.inputs.delete(id)
    if (released) {
      this.clients.delete(id)
      c.connection.close()
      this.state.players = this.state.players.filter((p) => p.id !== id)
      const r = this.state.round
      if (r && this.state.stage !== 'end') r.keepers = r.keepers.filter((k) => k.id !== id)
      if (this.state.stage !== 'end' && (this.state.round?.ghostId === id || !ready(this.state)))
        this.lobby()
    } else c.last = performance.now() - 4000
    this.sync()
  }
  do(msg: Message) {
    if (this.link) send(this.link, msg)
  }
  sync(force = true) {
    const now = (this.lastSync = performance.now()),
      { round, stage } = this.state
    for (const [id, { connection: c, net }] of this.clients) {
      if (!c.open) continue
      if (now >= net.pingAt) {
        if (net.pingId) net.sample(380)
        net.pingAt = now + 1500
        net.pingId = now
        if (now >= net.statsAt) {
          void net.check(c.peerConnection)
          net.statsAt = now + 15000
        }
        send(c, { type: 'ping', sent: now, rtt: net.rtt, route: net.route })
      }
      // Leave room in the reliable channel for events. Skip a congested
      // tick before filtering or packing it, keeping the last sent baseline.
      if (!force && stage === 'hunt' && (now < net.next || c.dataChannel.bufferedAmount >= 4096)) continue
      const filtered = round ? view(round, id) : undefined
      const values = filtered && stage === 'hunt' ? pack(filtered) : []
      const seq = net.seq + 1
      const ack = net.receipt()
      const delta = !force && stage === 'hunt' && now < net.fullAt && values.length === net.base.length
      if (
        send(
          c,
          delta
            ? { type: 'patch', seq, ack, data: net.diff(values) }
            : { type: 'sync', seq, ack, play: this.play, id, state: { ...this.state, round: filtered } },
        )
      ) {
        net.seq = seq
        net.base = values
        if (!delta) net.fullAt = now + 2000
        net.schedule(now, force)
      } else if (!delta) net.fullAt = 0
    }
    if (force || stage !== 'hunt') this.changed()
  }
  get quality() {
    if (!this.host) return this.net
    return [...this.clients.values()]
      .filter((c) => c.connection.open)
      .map((c) => c.net)
      .sort((a, b) => b.rtt + b.jitter - a.rtt - a.jitter)[0]
  }
  chooseVenue(venue: Venue) {
    if (!this.host || this.state.stage !== 'lobby') return
    this.state.venue = venue
    this.sync()
  }
  start() {
    if (!this.host || !ready(this.state) || !['lobby', 'end'].includes(this.state.stage)) return
    this.replaying = false
    // A disconnected lobby seat cannot reappear halfway through a new hunt.
    for (const p of this.state.players) if (!p.online) this.drop(p.id, true)
    this.state.round = createRound(this.state.players, Math.random, this.state.venue)
    this.greetings = new Greetings()
    this.replay.clear()
    this.replay.record(this.state.round)
    this.state.serial++
    this.state.delay = DRAW_SECONDS + (this.state.serial === 1 ? INTRO_SECONDS : 0)
    this.state.stage = 'draw'
    this.state.reason = ''
    this.inputs.clear()
    this.sync()
  }
  skipIntro() {
    if (!this.host || this.state.stage !== 'draw' || this.state.delay <= DRAW_SECONDS) return
    this.state.delay = DRAW_SECONDS
    this.sync()
  }
  lobby() {
    if (!this.host) return
    this.replaying = false
    this.state.delay = 0
    this.state.stage = 'lobby'
    this.replay.clear()
    this.state.reason = ''
    delete this.state.round
    this.sync()
  }
  setReplay(active: boolean) {
    if (!this.host || this.state.stage !== 'end') return
    this.replaying = active
    this.state.delay = active ? 4 : 0
    this.sync()
  }
  pause() {
    if (!this.host) return
    if (this.state.stage === 'hunt') {
      this.state.stage = 'paused'
      this.state.reason = 'Paused by the TV'
    } else if (this.state.stage === 'paused' && !this.missing()) {
      this.resume()
    }
    this.sync()
  }
  private resume() {
    // An input queued before a pause cannot start a walk or use a power on resume.
    this.play++
    this.locators.clear()
    this.inputs.clear()
    this.state.stage = 'hunt'
    this.state.reason = ''
    for (const { net } of this.clients.values()) net.fullAt = net.next = 0
  }
  missing() {
    const r = this.state.round
    if (!r) return ''
    const online = (id: number) => this.state.players.some((p) => p.id === id && p.online)
    for (const k of r.keepers) k.online = online(k.id)
    if (!online(r.ghostId)) return 'Waiting for the ghost to reconnect'
    return r.keepers.some((k) => k.online) ? '' : 'Waiting for a keeper to reconnect'
  }
  private canLocate(id: number, now: number) {
    return (
      this.state.stage === 'hunt' &&
      now - (this.locators.get(id) ?? -Infinity) >= LOCATE_COOLDOWN &&
      this.state.round?.keepers.some((k) => k.id === id && k.online)
    )
  }
  findMe(now: number) {
    if (
      !this.host &&
      this.link?.open &&
      this.canLocate(this.me, now) &&
      send(this.link, { type: 'locate', play: this.play })
    )
      this.locators.set(this.me, now)
  }
  sendInput(now: number, input: Input) {
    if (!this.link?.open || !this.net.seq || this.closed || this.stopped) return
    const playing = this.state.stage === 'hunt'
    if (
      !pressed(input) &&
      !(playing && this.motion.urgent(input)) &&
      now - this.lastSync < (playing ? this.motion.interval(input, this.net.quality) : 500)
    )
      return
    if (!send(this.link, { type: 'input', seq: this.motion.next, play: this.play, input })) return
    if (playing) this.motion.sent(now, input)
    this.lastSync = now
    consumed(input)
  }
  private emit = (e: SoundEvent) => {
    this.effect(e)
    for (const [id, c] of this.clients) {
      if (e.only && !e.only.includes(id)) continue
      // Send the ghost's takeoff this frame, even on a slower update schedule.
      if (e.kind === 'dash') c.net.next = 0
      send(c.connection, { type: 'fx', event: e })
    }
  }
  update(now: number, dt: number, input: Input) {
    if (this.closed || this.stopped) return
    if (!this.host) {
      if (this.retryAt && now > this.retryAt && navigator.onLine && this.peer.open) this.connect()
      if (this.link && now - this.lastContact > 8000) this.retry()
      this.sendInput(now, input)
      return
    }
    const state = this.state
    for (const p of state.players) {
      const age = now - this.clients.get(p.id)!.last
      const input = this.inputs.get(p.id)
      if (age > 400 && input) {
        const pending = pendingInput(input, age)
        if (pending) this.inputs.set(p.id, pending)
        else this.inputs.delete(p.id)
      }
      if (age > 3500 && p.online) {
        p.online = false
        this.sync()
      }
      if (age > 45000 && state.stage === 'lobby') this.drop(p.id, true)
    }
    const missing = this.missing()
    // Hold the phones dark for the winner, then offer rematch controls.
    // The same host clock keeps late arrivals and reconnects in sync.
    if (state.stage === 'end' && !this.replaying && state.delay > 0) {
      state.delay = Math.max(0, state.delay - dt)
      if (!state.delay) this.sync()
    }
    if (state.stage === 'draw') {
      state.delay = Math.max(0, state.delay - dt)
      if (!state.delay) {
        this.resume()
        this.sync()
      }
    }
    if (state.stage === 'hunt' && missing) {
      state.stage = 'paused'
      state.reason = missing
      this.sync()
    }
    if (state.stage === 'paused' && state.reason.startsWith('Waiting') && !missing) {
      this.resume()
      this.sync()
    }
    if (state.stage === 'hunt' && state.round) {
      while (dt > 0) {
        const slice = Math.min(dt, 1 / 60)
        tick(state.round, this.inputs, slice, this.emit)
        for (const [id, cmd] of this.inputs) {
          this.clients.get(id)!.net.stepped(slice * 1000)
          consumed(cmd)
        }
        dt -= slice
      }
      const pair = this.greetings.update(state.round)
      if (pair) this.emit({ kind: 'greet', only: pair })
      this.replay.record(state.round)
      if (state.round.result) {
        state.stage = 'end'
        state.delay = 4
        this.sync()
      }
    }
    // Each phone has its own deadline. A second TV-wide throttle here
    // rounds the 40 ms send interval up to four simulation ticks.
    const interval = state.stage !== 'draw' ? 800 : state.delay > DRAW_SECONDS ? 300 : 85
    if (state.stage === 'hunt' || now - this.lastSync > interval) this.sync(false)
  }
  close() {
    this.closed = true
    if (!this.host) {
      this.do({ type: 'leave' })
      try {
        sessionStorage.removeItem(prefix + this.code)
      } catch {}
    }
    setTimeout(() => this.peer.destroy(), 180)
  }
}
