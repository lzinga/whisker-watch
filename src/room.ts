import { Peer, type DataConnection, type PeerOptions } from 'peerjs'
import {
  pressed,
  retain,
  consumed,
  pendingInput,
  joinHunt,
  createRound,
  chooseCat,
  command,
  tick,
  view,
} from './game.ts'
import type { Input, Player, Round, SoundEvent } from './game.ts'
import { Greetings } from './greetings.ts'
import { RoundReplay } from './replay.ts'

import type { Venue } from './layout.ts'
import { Link, Motion, pack, applyChanges, type Receipt } from './link.ts'
export type State = {
  venue: Venue
  stage: 'lobby' | 'draw' | 'hunt' | 'paused' | 'end'
  players: Player[]
  round?: Round
  serial: number
  delay: number
  reason: string
}
type Message =
  | { type: 'cat'; cat: number }
  | { type: 'volunteer'; yes: boolean }
  | { type: 'leave' | 'start' | 'refresh' }
  | { type: 'pong'; sent: number }
  | { type: 'input'; input: Input; seq: number; play: number }
type Response =
  | { type: 'sync'; id: number; state: State; seq: number; play: number; ack: Receipt }
  | { type: 'patch'; seq: number; data: number[]; ack: Receipt }
  | { type: 'ping'; sent: number; rtt: number; route: string }
  | { type: 'fx'; event: SoundEvent }
  | { type: 'error'; message: string }
function fresh(): State {
  return { venue: 'museum', players: [], stage: 'lobby', serial: 0, delay: 0, reason: '' }
}
export const leader = (state: State) => state.players.find((p) => p.online)?.id
export const ready = (state: State) => state.players.filter((p) => p.online).length >= 2
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const randomId = (length: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), (n) => alphabet[n % alphabet.length]).join('')
export const prefix = 'whisker-watch-v7-'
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
const send = (c: DataConnection, payload: Message | Response) => {
  if (!c.open || c.dataChannel.bufferedAmount >= 64000) return false
  try {
    c.send(payload)
    return true
  } catch {
    return false
  }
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
  private greetings = new Greetings()
  private play = 0
  inputs = new Map<number, Input>()
  changed: () => void
  effect: (e: SoundEvent) => void
  lastSync = 0
  lastContact = 0
  closed = false
  token = ''
  attempts = 0
  retryAt = 0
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
        this.token = sessionStorage.getItem(prefix + code) || this.token
        sessionStorage.setItem(prefix + code, this.token)
      } catch {}
    }
    setTimeout(() => {
      if (!this.closed && !this.stopped && !this.peer.open)
        this.fail('Room service unavailable. Check your network and try again.')
    }, 15000)
    this.peer.on('open', () => {
      if (this.host) {
        this.status = ''
        this.changed()
      } else if (!this.link) this.connect()
    })
    this.peer.on('disconnected', () => {
      if (this.closed) return
      if (this.host && this.state.stage === 'lobby') this.status = 'Reconnecting to the room service…'
      this.changed()
      setTimeout(() => {
        if (!this.closed && !this.peer.destroyed && this.peer.disconnected) this.peer.reconnect()
      }, 1800)
    })
    this.peer.on('error', (err) => {
      if (this.closed) return
      if (!this.host && err.type === 'peer-unavailable') {
        this.fail('Room not found. Check the code on the TV.')
        return
      }
      if (this.host && err.type === 'peer-unavailable') return
      if (this.peer.destroyed || err.type === 'unavailable-id' || err.type === 'server-error') {
        this.fail('Room service unavailable. Go back and try again.')
      } else if (!this.host && !this.link?.open) this.retry()
    })
    this.peer.on('connection', (c) => {
      if (!this.host) {
        c.close()
        return
      }
      c.on('open', () => this.accept(c))
    })
  }
  fail(message: string) {
    this.status = message
    this.stopped = true
    this.changed()
  }
  connect() {
    if (this.stopped || this.closed) return
    this.retryAt = 0
    const c = this.peer.connect(prefix + this.code, {
      metadata: { token: this.token },
      reliable: true,
      serialization: 'json',
    })
    this.link = c
    this.net = new Link()
    this.motion.reset()
    this.lastContact = performance.now()
    c.on('data', (data) => {
      if (this.link !== c || this.closed || this.stopped) return
      const msg = data as Response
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
          this.do({ type: 'refresh' })
          return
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
      this.play = msg.play
      this.motion.confirm(msg.ack)
      this.me = msg.id
      this.state = msg.state
      this.lastContact = performance.now()
      if (this.state.stage === 'hunt' && this.state.round)
        this.motion.remote.capture(this.state.round, this.me, this.lastContact)
      this.attempts = 0
      this.changed()
    })
    const lost = () => {
      if (this.link === c) this.retry()
    }
    c.on('close', lost)
    c.on('error', lost)
  }
  retry() {
    if (this.closed || this.retryAt || this.stopped) return
    if (++this.attempts > 6) {
      this.fail('Lost the TV. Rejoin with the room code.')
      return
    }
    this.retryAt = performance.now() + Math.min(4500, 600 * this.attempts)
    this.status = 'Reconnecting to the TV…'
    const old = this.link
    this.link = undefined
    old?.close()
    this.changed()
  }
  accept(c: DataConnection) {
    const token = c.metadata?.token
    if (typeof token !== 'string' || !/^[A-Z2-9]{24}$/.test(token)) {
      c.close()
      return
    }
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
    c.on('data', (data) => {
      if (this.clients.get(id) !== client) return
      const msg = data as Message
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'pong') {
        if (msg.sent === client.net.pingId && msg.sent > 0) {
          client.net.sample(performance.now() - msg.sent)
          client.net.pingId = 0
        }
        return
      }
      if (msg.type === 'refresh') {
        client.net.fullAt = 0
        client.net.next = 0
        return
      }
      client.last = performance.now()
      if (msg.type === 'leave') {
        this.drop(id, true)
        return
      }
      if (msg.type === 'input' && msg.input) {
        if (this.state.stage === 'hunt' && this.play === msg.play && client.net.receive(msg.seq)) {
          // Retain short taps until the next simulation step.
          const next = retain(command(msg.input), this.inputs.get(id))
          this.inputs.set(id, next)
        }
        if (!p.online) {
          p.online = true
          this.sync()
        }
      }
      if (msg.type === 'start' && leader(this.state) === id) this.start()
      if (this.state.stage !== 'lobby' && this.state.stage !== 'end') return
      if (msg.type === 'cat') {
        chooseCat(this.state.players, id, msg.cat)
        this.sync()
      }
      if (msg.type === 'volunteer') {
        p.volunteer = msg.yes === true
        this.sync()
      }
    })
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
    // A disconnected lobby seat cannot reappear halfway through a new hunt.
    for (const p of this.state.players) if (!p.online) this.drop(p.id, true)
    this.state.round = createRound(this.state.players, Math.random, this.state.venue)
    this.greetings = new Greetings()
    this.replay.clear()
    this.replay.record(this.state.round)
    this.state.serial++
    this.state.delay = 3.6
    this.state.stage = 'draw'
    this.state.reason = ''
    this.inputs.clear()
    this.sync()
  }
  lobby() {
    if (!this.host) return
    this.state.stage = 'lobby'
    this.replay.clear()
    this.state.reason = ''
    delete this.state.round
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
  sendInput(now: number, input: Input) {
    if (!this.link?.open || this.closed || this.stopped) return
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
    for (const [id, c] of this.clients)
      if (!e.only || e.only.includes(id)) send(c.connection, { type: 'fx', event: e })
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
        this.sync()
      }
    }
    // Each phone has its own deadline. A second TV-wide throttle here
    // rounds the 40 ms send interval up to four simulation ticks.
    if (state.stage === 'hunt' || now - this.lastSync > (state.stage === 'draw' ? 85 : 800))
      this.sync(false)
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
