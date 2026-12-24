import { nextYowl, yowls } from './yowls.ts'
import { Ambience, atmosphere, places } from './ambience.ts'
import { Feedback, tension, easePressure } from './feedback.ts'
import { nearby } from './contours.ts'
import { layouts } from './layout.ts'
import { REVIVE, type Round, type SoundEvent } from './game.ts'
import { Score } from './score.ts'
import { BayScore, bayTheme, bayBell } from './bay-score.ts'
import { HallScore, hallClips } from './hall-score.ts'
import type { State } from './room.ts'
import type { LobbyCall } from './protocol.ts'

const music = ['ghouls', 'mansion', 'manor']
const foghorn = 'bay/foghorn'
const thunder = ['clap', 'strike', 'rumble', 'crack', 'dry']
const common = [
  'boo',
  'silas',
  ...yowls,
  'sting',
  'sting2',
  'foley/lantern-hit',
  'foley/ghost',
  'foley/cry',
]
const house = [
  foghorn,
  ...hallClips,
  ...places,
  'rain',
  ...thunder,
  ...'arc bell frame glass switch tick tock voices voices2 wood1 wood2'.split(' ').map((s) => 'foley/' + s),
]
export type Setting = 'music' | 'effects' | 'buzz'
export class Sound {
  context?: AudioContext
  fx?: GainNode
  settings = { music: true, effects: true, buzz: true }
  host = false
  private menu = false
  get menuPlaying() {
    const song = this.decks[0]?.audio
    return this.menu && this.context?.state === 'running' && !!song && !song.paused && song.readyState >= 2
  }
  files = new Map<string, AudioBuffer>()
  loaded = new Set<string>()
  decks: { audio: HTMLAudioElement; gain: GainNode }[] = []
  feedback = new Feedback()
  filter?: BiquadFilterNode
  master?: GainNode
  out?: DynamicsCompressorNode
  space?: Ambience
  venue: State['venue'] = 'museum'
  wasDark = false
  trainAt = 0
  passing?: AudioBufferSourceNode
  fade?: { old: number; elapsed: number }
  pressure = 0
  private welcomeAt = 0
  private melody?: GainNode
  private score?: Score
  private hall?: HallScore
  private bay?: BayScore
  private retryBayAt = 0
  private beamAt = -Infinity
  private answerAt = Infinity
  private held = 0
  private lostAt = 0
  private slipAt = 0
  private recovery = 0
  private display = 0
  beatAt = 0
  whisperAt = 0
  rattleAt = 0
  nearDisplay = false
  pending = 0
  weather: string[] = []
  lastThunder = ''
  noise?: AudioBuffer
  track = -1
  serial = 0
  lastTime = 180
  lastStep = 0
  private dangerAt = 0
  lastCreak = 0
  visited = new Set<number>()
  stinger = 0
  duck = 0
  constructor() {
    for (const key of Object.keys(this.settings) as Setting[]) {
      try {
        this.settings[key] = localStorage.getItem('watch-' + key) !== 'off'
      } catch {}
    }
    this.feedback.enabled = this.settings.buzz
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.feedback.cancel()
        this.context?.suspend()
        for (const d of this.decks) d.audio.pause()
      } else {
        this.context?.resume().catch(() => {})
        if ((this.host || this.menu) && this.track >= 0 && this.settings.music && !this.bay?.playing)
          this.play(this.track)
      }
    })
  }
  toggle(key: Setting) {
    this.settings[key] = !this.settings[key]
    try {
      localStorage.setItem('watch-' + key, this.settings[key] ? 'on' : 'off')
    } catch {}
    this.feedback.enabled = this.settings.buzz
    if (!this.settings.buzz) this.feedback.cancel()
    if (this.fx) this.fx.gain.value = this.settings.effects ? 1 : 0
    if (this.melody) this.melody.gain.value = +this.settings.music
    if (!this.settings.music) {
      this.hall?.stop()
      this.bay?.stop()
      this.decks.forEach((d) => d.audio.pause())
    } else if (
      (this.host || this.menu) &&
      this.track >= 0 &&
      (this.venue !== 'bay' || !this.files.has(bayTheme))
    )
      this.play(this.track)
  }
  unlock(role: boolean | 'menu', firstTrack = 0, bayPreview = false) {
    const host = role === true
    this.host = host
    this.menu = role === 'menu'
    if (!window.AudioContext) return
    if (!this.context) {
      this.context = new AudioContext()
      this.out = this.context.createDynamicsCompressor()
      this.out.threshold.value = -12
      this.out.ratio.value = 4
      this.out.knee.value = 9
      this.out.attack.value = 0.004
      this.out.release.value = 0.19
      this.out.connect(this.context.destination)
    }
    const ac = this.context
    if (!this.fx) {
      this.fx = ac.createGain()
      this.fx.gain.value = +this.settings.effects
      this.fx.connect(this.out!)
    }
    if (host && !this.space) this.space = new Ambience(ac, this.fx, this.files)
    if (host && !this.melody) {
      this.melody = ac.createGain()
      this.melody.gain.value = +this.settings.music
      this.melody.connect(this.out!)
      this.score = new Score(ac, this.melody)
      this.hall = new HallScore(ac, this.melody, this.score, this.files)
      this.bay = new BayScore(ac, this.melody, this.files)
    }
    if (ac.state !== 'running') ac.resume().catch(() => {})
    if ((host || this.menu) && !this.decks.length) {
      this.filter = ac.createBiquadFilter()
      this.filter.type = 'lowpass'
      this.filter.frequency.value = 17500
      this.filter.Q.value = -4
      this.master = ac.createGain()
      this.master.gain.value = 0.3
      this.filter.connect(this.master).connect(this.out!)
      for (const id of music) {
        const audio = new Audio(),
          gain = ac.createGain()
        audio.preload = 'none'
        audio.src = './audio/' + id + '.mp3'
        audio.preservesPitch = true
        ac.createMediaElementSource(audio).connect(gain).connect(this.filter)
        this.decks.push({ audio, gain })
      }
    }
    // The title shares the museum deck with the TV. Hosting continues the
    // same song. Only the live mixer rotates tracks and loads the room sounds.
    if (host || this.menu) {
      this.decks[0].audio.loop = this.menu
      if (bayPreview) {
        this.track = firstTrack
        this.master!.gain.value = 0
        this.loadClips([bayTheme, bayBell])
      } else if (this.track < 0) this.play(firstTrack)
      else if (this.settings.music && this.decks[this.track].audio.paused) this.play(this.track)
    }
    if (this.menu) return
    this.loadClips(host ? [...common, ...house] : common)
  }
  private loadClips(ids: string[]) {
    const ac = this.context!
    for (const id of ids) {
      if (this.loaded.has(id)) continue
      this.loaded.add(id)
      fetch('./audio/' + id + '.mp3')
        .then((r) => r.arrayBuffer())
        .then((b) => ac.decodeAudioData(b))
        .then((clip) => {
          this.files.set(id, clip)
        })
        .catch(() => this.loaded.delete(id))
    }
  }
  play(i: number) {
    const { audio, gain } = this.decks[i]
    if (i === this.fade?.old && this.settings.music) {
      // Reversing the map picker should unwind the current crossfade.
      this.fade = { old: this.track, elapsed: 3.5 - this.fade.elapsed }
      this.track = i
    }
    if (i !== this.track) {
      // Do not silence the outgoing song until the incoming stream starts.
      if (this.fade) this.decks[this.fade.old].audio.pause()
      this.fade = this.track >= 0 ? { old: this.track, elapsed: 0 } : undefined
      gain.gain.cancelScheduledValues(this.context!.currentTime)
      gain.gain.value = this.fade ? 0 : 1
      audio.currentTime = 0
      this.track = i
    }
    if (this.settings.music && !document.hidden) {
      audio.play().catch(() => {})
      if (this.fade) this.decks[this.fade.old].audio.play().catch(() => {})
    }
  }
  private get lead() {
    return this.fade && this.fade.elapsed < 1.75 ? this.fade.old : this.track
  }
  private moments(r: Round | undefined, dt: number, now: number) {
    // Let a brief wobble of the lantern pass. Only play the retreat after
    // sustained contact.
    if (!r || r.victim >= 0 || r.dark) {
      this.held = this.lostAt = 0
    } else if (r.lit) {
      this.held += dt
      this.lostAt = 0
    } else if (this.held) {
      if (!this.lostAt) this.lostAt = now
      if (now - this.lostAt >= 170) {
        if (this.held >= 0.42 && now >= this.slipAt) {
          this.slipAt = now + 2400
          this.sweep(2600, 480, 0.48, 0.13)
          const wisp = this.sample('foley/ghost', 0.092)
          if (wisp) wisp.playbackRate.value = 1.54
        }
        this.held = this.lostAt = 0
      }
    }
    // Follow the furthest rescue. A slipping beam can't repeatedly ring
    // the same note, and two simultaneous revivals don't double the volume.
    let progress = 0
    if (r)
      for (const k of r.keepers) if (k.online && k.down) progress = Math.max(progress, k.revive / REVIVE)
    if (!progress) this.recovery = 0
    const step = Math.floor(progress * 3)
    if (step > this.recovery && step < 3) {
      this.recovery = step
      const hz = step === 1 ? 392 : 523
      this.note(hz, hz, 0.78, 0, 0.083)
      this.note(hz * 2, hz * 2, 0.4, 0, 0.029)
      this.note(hz * 3, hz * 3, 0.19, 0, 0.018)
    }
  }
  mix(state: State, dt: number, now: number, hallRound = state.serial % 2 === 1) {
    const ac = this.context!,
      active = state.stage === 'hunt',
      r = state.round
    const { nearest, target } = active && r ? tension(r) : { nearest: Infinity, target: 0 }
    this.pressure = easePressure(this.pressure, target, dt)
    if (state.venue && this.venue !== state.venue) {
      this.venue = state.venue
      if (state.venue !== 'bay') {
        this.bay?.stop()
        const theme = state.venue === 'waves' ? 1 : 0
        if (this.track !== theme || this.decks[theme].audio.paused) this.play(theme)
      }
    }
    if (state.venue === 'bay' && this.settings.music && now >= this.retryBayAt) {
      this.loadClips([bayTheme, bayBell])
      this.retryBayAt = now + 10000
    }
    const place = atmosphere(state)
    this.space?.update(place, this.pressure)
    if (this.wasDark && active && !place.dark) this.sample('places/chimes', 0.103)
    if (active) this.wasDark = place.dark
    if (place.dark || !place.park || !active) this.stopTrain()
    else if (place.train > 0.33 && now > this.trainAt) this.train(0.08 + 0.118 * place.train, now)
    const lighting = active && !!r?.lit
    this.moments(active ? r : undefined, dt, now)
    if (!lighting) this.answerAt = Infinity
    if (nearest < 1.85 && !lighting && now > this.beatAt) {
      const danger = 1 - nearest / 1.85
      this.note(91, 46, 0.2, 0, 0.062 + 0.06 * danger)
      this.note(68, 40, 0.22, 0.143, 0.053)
      // Upper partials keep the pulse audible on small TV speakers.
      this.note(181, 104, 0.158, 0, 0.036 + 0.029 * danger, 'triangle')
      this.note(154, 91, 0.17, 0.143, 0.034, 'triangle')
      this.beatAt = now + 710 - 330 * danger
    }
    if (!this.settings.music || this.track < 0) return
    const duck = now < this.duck
    const reward = lighting || ac.currentTime - this.beamAt < 0.62
    const roomForEffects = duck ? 0.32 : reward ? 0.57 : 1
    if (state.venue === 'bay' && this.bay?.mix(state, nearest, roomForEffects)) {
      this.hall?.stop()
      this.score?.mix(this.lead, this.decks[this.lead].audio, undefined, 0, false)
      // Silence the previous map only once the island recording has decoded.
      this.master!.gain.setTargetAtTime(0, ac.currentTime, 0.14)
      if (this.master!.gain.value < 0.0005) for (const d of this.decks) if (!d.audio.paused) d.audio.pause()
      return
    }
    // Answer the opening bells with a quieter phrase while the team holds aim.
    if (lighting && ac.currentTime >= this.answerAt) {
      this.score?.answer(this.lead, true, this.hall?.playing)
      this.answerAt = ac.currentTime + 1.4
    }
    // Slow the lobby record under the role draw. Stay hushed until the
    // ghost stirs, then let the same eased pressure drive tempo and volume.
    const calm = Math.max(0, 1 - this.pressure / 0.42)
    const rate = active
      ? 0.96 - 0.18 * calm + 0.24 * this.pressure
      : state.stage === 'draw'
        ? 0.78 + 0.22 * Math.min(1, state.delay / 3)
        : 1
    const lead = this.lead
    const hall = hallRound && active && state.venue !== 'bay' && r
    if (hall && state.venue !== 'bay') {
      const pickup = this.hall?.playing ? 0 : this.score?.pickup(lead, this.decks[lead].audio)
      this.hall?.mix(hall, state.venue, nearest, roomForEffects, pickup)
    } else if (this.hall?.playing) {
      this.hall.stop()
      this.play(this.track)
    }
    // Once the old record has faded out, save its place and stop decoding it.
    if (hall && this.master!.gain.value < 0.0005) {
      for (const { audio } of this.decks) if (!audio.paused) audio.pause()
      return
    }
    for (const { audio } of this.decks)
      if (Math.abs(audio.playbackRate - rate) > 0.003) audio.playbackRate = rate
    const drive =
      this.score?.mix(lead, this.decks[lead].audio, active && !hall ? r : undefined, this.pressure, duck) ??
      0
    const level = active
      ? place.dark
        ? 0.132
        : 0.29 - 0.08 * calm + 0.095 * this.pressure - 0.145 * drive
      : state.stage === 'draw'
        ? 0.16
        : state.stage === 'paused'
          ? 0.09
          : 0.3
    this.master!.gain.setTargetAtTime(
      hall ? 0 : level * roomForEffects,
      ac.currentTime,
      duck ? 0.028 : reward ? 0.06 : 0.26,
    )
    this.filter!.frequency.setTargetAtTime(
      place.dark ? 720 : active ? 4700 + 13200 * this.pressure : 15000,
      ac.currentTime,
      0.25,
    )
    const { audio, gain } = this.decks[this.track]
    if (this.fade) {
      if (audio.readyState < 3 || audio.paused) return
      const old = this.decks[this.fade.old]
      const f = Math.min(1, (this.fade.elapsed += dt) / 3.5)
      old.gain.gain.setTargetAtTime(Math.cos((f * Math.PI) / 2), ac.currentTime, 0.055)
      gain.gain.setTargetAtTime(Math.sin((f * Math.PI) / 2), ac.currentTime, 0.055)
      if (f >= 1) {
        old.audio.pause()
        this.fade = undefined
      }
    } else {
      const remaining = (audio.duration - audio.currentTime) / rate
      const next = (this.track + 1) % music.length
      if (remaining < 14) this.decks[next].audio.preload = 'auto'
      if (remaining <= 4.4 || audio.ended) this.play(next)
    }
  }
  stop() {
    this.decks.forEach((d) => d.audio.pause())
    this.feedback.cancel()
    this.fade = undefined
    this.pressure = this.duck = 0
    this.track = -1
    this.host = this.menu = false
    this.stopTrain()
    this.space?.stop()
    this.space = undefined
    // Sever old one-shots too, including notes scheduled to start after closing a preview.
    this.fx?.disconnect()
    this.fx = undefined
    this.melody?.disconnect()
    this.melody = undefined
    this.hall?.stop()
    this.hall = undefined
    this.bay?.stop()
    this.bay = undefined
    this.retryBayAt = 0
    this.score = undefined
    this.held = this.lostAt = this.slipAt = this.recovery = 0
    this.beamAt = -Infinity
    this.answerAt = Infinity
    this.wasDark = false
    this.venue = 'museum'
    this.trainAt = this.beatAt = 0
    if (this.context && this.master && this.filter) {
      this.master.gain.cancelScheduledValues(this.context.currentTime)
      this.master.gain.value = 0.3
      this.filter.frequency.cancelScheduledValues(this.context.currentTime)
      this.filter.frequency.value = 15000
      this.decks.forEach((d) => (d.audio.playbackRate = 1))
    }
    this.serial = 0
    this.lastTime = 180
    this.lastStep = 0
  }
  stopTrain() {
    this.passing?.stop()
    this.passing = undefined
  }
  train(volume: number, now: number) {
    if (this.passing || !this.files.has('places/coaster')) return
    const src = this.sample('places/coaster', volume, 0, -0.85, 0.12)
    if (!src) return
    this.passing = src
    src.onended = () => {
      if (this.passing === src) this.passing = undefined
    }
    this.trainAt = now + 26500
  }
  lobbyCall(voice: LobbyCall, seat: number) {
    if (!this.host || !this.context || !this.settings.effects) return
    const now = this.context.currentTime
    const delay = Math.min(0.85, Math.max(0, this.welcomeAt - now))
    this.welcomeAt = now + delay + 0.16
    const pan = ((seat % 4) - 1.5) * 0.27
    const clip = voice === 'meow' ? 'silas' : voice === 'ding' ? 'foley/bell' : 'boo'
    const source = this.sample(
      clip,
      voice === 'meow' ? 0.35 : 0.2,
      delay,
      pan,
      pan,
      voice === 'ding' ? 1.85 : 0,
    )
    if (source) source.playbackRate.value = 0.92 + (seat % 5) * 0.055
    else this.note(voice === 'boo' ? 440 : 660, voice === 'boo' ? 220 : 988, 0.33, delay)
  }
  sample(name: string, volume: number, delay = 0, pan = 0, to = pan, limit = 0) {
    const ac = this.context,
      b = this.files.get(name)
    if (!ac || !this.fx || !b || !this.settings.effects) return
    const sound = ac.createBufferSource(),
      gain = ac.createGain()
    sound.buffer = b
    gain.gain.value = volume
    const start = ac.currentTime + delay
    if (limit) {
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(volume, start + 0.12)
      gain.gain.setValueAtTime(volume, start + limit - 0.72)
      gain.gain.linearRampToValueAtTime(0, start + limit)
    }
    if (pan || to) {
      const p = ac.createStereoPanner()
      p.pan.setValueAtTime(pan, start)
      p.pan.linearRampToValueAtTime(to, start + b.duration * 0.78)
      sound.connect(p).connect(gain)
    } else sound.connect(gain)
    gain.connect(this.fx)
    if (this.space) gain.connect(this.space.wet)
    sound.start(start)
    if (limit) sound.stop(start + limit)
    return sound
  }
  note(
    hz: number,
    end = hz,
    length = 0.12,
    delay = 0,
    volume = 0.06,
    type: OscillatorType = 'sine',
    bus = this.fx,
  ) {
    const ac = this.context
    if (!ac || !bus || (bus === this.fx && !this.settings.effects)) return
    const sound = ac.createOscillator(),
      gain = ac.createGain(),
      start = ac.currentTime + delay
    sound.type = type
    sound.frequency.setValueAtTime(hz, start)
    sound.frequency.exponentialRampToValueAtTime(end, start + length)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    sound.connect(gain).connect(bus)
    sound.start(start)
    sound.stop(start + length + 0.02)
  }
  sweep(from: number, to: number, duration: number, volume: number) {
    const ac = this.context
    if (!ac || !this.fx || !this.settings.effects) return
    if (!this.noise) {
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
      const channel = this.noise.getChannelData(0)
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1
    }
    const src = ac.createBufferSource(),
      band = ac.createBiquadFilter(),
      vol = ac.createGain(),
      t = ac.currentTime
    src.buffer = this.noise
    band.type = 'bandpass'
    band.Q.value = 1.25
    band.frequency.setValueAtTime(from, t)
    band.frequency.exponentialRampToValueAtTime(to, t + duration)
    vol.gain.setValueAtTime(0, t)
    vol.gain.linearRampToValueAtTime(volume, t + 0.028)
    vol.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    src.connect(band).connect(vol).connect(this.fx!)
    src.start()
    src.stop(t + duration)
  }
  cue({ kind, ride, voice, only }: SoundEvent, vibrate = true) {
    if (document.hidden) return
    if (kind === 'greet') {
      // One soft call and reply on the shared speakers, without a phone alert.
      if (this.host) {
        const first = this.sample('silas', 0.125)
        const reply = this.sample('silas', 0.092, 0.3)
        const high = (only?.[0] ?? 0) % 2 === 0
        if (first) first.playbackRate.value = high ? 1.82 : 1.49
        if (reply) reply.playbackRate.value = high ? 1.49 : 1.82
      }
      return
    }
    if (!this.host && vibrate) this.feedback.play(kind, performance.now())
    if (kind === 'join') {
      if (!this.host || !this.context || !this.settings.effects) return
      // Stagger the little bell runs when several phones scan at once.
      const now = this.context.currentTime
      const delay = Math.min(0.72, Math.max(0, this.welcomeAt - now))
      this.welcomeAt = now + delay + 0.22
      for (const [i, hz] of [659, 880, 1318].entries()) {
        this.note(hz * 0.94, hz, 0.41, delay + 0.078 * i, 0.093 - i * 0.012)
        this.note(hz * 2, hz * 2, 0.19, delay + 0.078 * i, 0.022)
      }
      if (delay < 0.2) {
        const meow = this.sample('silas', 0.3, delay + 0.135)
        if (meow) meow.playbackRate.value = 1.24
      }
    } else if (kind === 'beacon') {
      // Only the initial switch press sounds the horn. The rotating bell
      // can come and go independently when the ghost cuts the power.
      if (!this.host) return
      if (this.files.has(foghorn)) this.sample(foghorn, 0.24, 0, -0.18)
      else this.sample('places/chimes', 0.24)
    } else if (kind === 'storm') {
      if (!this.host) return
      this.sample('foley/switch', 0.125, 0.045)
      this.sample('foley/arc', 0.093, 0.109)
      this.sample('foley/switch', 0.088, 0.385)
      if (!this.weather.length) this.weather = [...thunder]
      const candidates = this.weather.filter((f) => f !== this.lastThunder)
      this.lastThunder = candidates[Math.floor(Math.random() * candidates.length)] || this.weather[0]
      this.weather.splice(this.weather.indexOf(this.lastThunder), 1)
      this.sample(this.lastThunder, 0.38, 0.075)
    } else if (kind === 'pounce' || kind === 'scare') {
      this.duck = performance.now() + (kind === 'scare' ? 1550 : 480)
      if (this.host && this.master) {
        const g = this.master.gain
        g.setTargetAtTime(g.value * 0.32, this.context!.currentTime, 0.028)
      }
      if (kind === 'pounce' || !this.host) this.sample('foley/cry', 0.12)
      if (kind === 'pounce') this.sample('boo', 0.23)
      else {
        const alternate = this.stinger++ % 2
        this.sample(yowls[voice ?? nextYowl()], 0.68, 0.055)
        this.sample('foley/ghost', 0.21, 0.16)
        this.sample(alternate ? 'sting2' : 'sting', 0.13, 0.06)
      }
    } else if (kind === 'revive') {
      if (this.host) this.sample('places/chimes', 0.16, 0.08)
      ;[523, 659, 784, 1047].forEach((v, i) => this.note(v, v, 1, i * 0.11, 0.07))
    } else if (kind === 'save') {
      // A save also fires a beam. Leave space for the impact first.
      this.sweep(530, 2900, 0.56, 0.095)
      this.note(523, 784, 0.46, 0.42, 0.064)
      this.note(1047, 1047, 0.8, 0.6, 0.065)
      this.answerAt = Infinity
    } else if (kind === 'gold') {
      this.sample('places/chimes', 0.21)
      ;[392, 587, 784, 988, 1175].forEach((v, i) => this.note(v, v, 0.75, 0.094 * i, 0.062))
    } else if (kind === 'milestone') {
      if (this.host) this.sample('foley/glass', 0.205)
      this.note(156, 52, 0.46, 0, 0.14, 'triangle')
      ;[784, 1175, 1568].forEach((v, i) => this.note(v, v, 0.68, 0.12 + i * 0.068, 0.055))
      this.answerAt = Infinity
    } else if (kind === 'bell') {
      this.sample('foley/bell', 0.22)
      this.sweep(480, 1800, 0.85, 0.13)
      ;[587, 440, 349, 147].forEach((v, i) => this.note(v, v * 0.88, 1, i * 0.11, 0.07, 'triangle'))
    } else if (kind === 'meow') {
      this.sample('silas', this.host ? 0.33 : 0.49)
    } else if (kind === 'charge' || kind === 'low') {
      this.note(kind === 'charge' ? 440 : 293, kind === 'charge' ? 880 : 147, 0.35)
    } else if (kind === 'slam') {
      this.sample('foley/wood2', 0.31)
      this.sample('foley/frame', 0.25, 0.1)
      this.note(140, 39, 0.34, 0, 0.15)
    } else if (kind === 'rattle' && ride !== undefined) {
      if (!this.host) return
      if (ride === 0) this.train(0.32, performance.now())
      else if (ride === 2) this.sample('places/chimes', 0.225, 0, -0.55)
      else {
        const water = this.sample('places/lake', 0.32, 0, 0.64, 0.64, 3.1)
        if (water) water.playbackRate.value = ride === 1 ? 0.82 : 1.35
      }
    } else if (kind === 'rattle') {
      // Alternate the gallery hauntings without giving away direction.
      if (!this.host) return
      if (this.display === 0) {
        this.sample('foley/glass', 0.155)
        this.sample('foley/frame', 0.17, 0.1)
        this.sample('foley/voices', 0.07, 0.19)
      } else if (this.display === 1) {
        this.sample('foley/wood1', 0.11)
        this.sample('foley/wood2', 0.14, 0.37)
        this.sample('foley/voices2', 0.092, 0.68)
      } else {
        this.sample('foley/frame', 0.115)
        this.sample('foley/glass', 0.16, 0.29)
        const echo = this.sample('foley/glass', 0.084, 0.63)
        if (echo) echo.playbackRate.value = 0.69
      }
      this.display = (this.display + 1 + Math.floor(Math.random() * 2)) % 3
    } else if (kind === 'blackout' || kind === 'outage') {
      this.sample('foley/switch', 0.24)
      this.sample('foley/arc', 0.15, 0.13)
      this.sweep(1930, 125, 0.69, 0.19)
    } else if (kind === 'beam') {
      const now = this.context?.currentTime
      if (now === undefined || now - this.beamAt < 0.65) return
      this.beamAt = now
      this.sample('foley/lantern-hit', this.host ? 0.415 : 0.31)
      if (this.host && this.track >= 0 && this.settings.music && this.venue !== 'bay') {
        // Let the impact land before the music answers.
        this.score?.answer(this.lead, false, this.hall?.playing)
        this.answerAt = now + 0.83
      }
    } else if (kind === 'dash') {
      this.note(810, 99, 0.3, 0, 0.08, 'triangle')
      this.sweep(2900, 210, 0.52, 0.24)
    } else if (kind === 'lastStand') {
      this.sample('foley/bell', 0.145)
      ;[392, 294, 196].forEach((f, i) => this.note(f, f, 1.22, i * 0.29, 0.073, 'triangle'))
    } else if (kind === 'finale') {
      this.sample('foley/bell', 0.145)
      ;[196, 294, 392, 587, 784].forEach((f, i) => this.note(f, f, 0.94, i * 0.118, 0.065, 'triangle'))
    } else if (kind === 'keepersWin' || kind === 'ghostWins') {
      const won = kind === 'keepersWin'
      this.duck = performance.now() + 1600
      if (won && this.host) this.sample('places/chimes', 0.16, 0.2)
      const melody = won ? [392, 523, 659, 784, 1047] : [392, 311, 294, 196, 147]
      melody.forEach((f, i) =>
        this.note(f, won ? f : f * 0.95, i === 4 ? 1.6 : 0.64, i * 0.145, 0.06, won ? 'sine' : 'triangle'),
      )
    }
  }
  clock(time: number) {
    const sec = Math.ceil(time)
    if (sec === this.lastTime) return
    // The finale cue already rings the bell at 30 seconds.
    if ([120, 60, 0].includes(sec)) this.sample('foley/bell', 0.13)
    else if (sec <= 12) this.sample(sec % 2 ? 'foley/tick' : 'foley/tock', 0.08)
    this.lastTime = sec
  }
  update(state: State, id: number, now: number, age = 0) {
    const r = state.round
    const own = r?.keepers.find((k) => k.id === id && k.online)
    if (!this.host && state.stage !== 'end')
      this.feedback.update(own?.fear || 0, now, state.stage === 'hunt' && age < 650)
    if (!this.context || document.hidden || now - this.lastStep < 75) return
    const dt = Math.min(0.25, (now - this.lastStep) / 1000)
    this.lastStep = now
    if (this.serial !== state.serial) {
      this.lastTime = r?.duration ?? 180
      this.wasDark = false
      this.trainAt = now + 4700
      this.lastCreak = now + 1200
      this.dangerAt = 0
      this.whisperAt = 5
      this.rattleAt = 4
      this.nearDisplay = false
      this.pending = 0
      this.visited.clear()
      this.serial = state.serial
      this.pressure = 0
      if (this.host && this.serial > 1 && state.venue !== 'bay') this.play((this.track + 1) % 3)
    }
    if (this.host) this.mix(state, dt, now)
    if (!r || state.stage !== 'hunt') {
      if (this.host && r?.time === 0 && this.lastTime > 0) {
        this.sample('foley/bell', 0.16)
        this.lastTime = 0
      }
      return
    }
    // Practice combines the TV mix and the keeper's proximity cues.
    const audioWarning = !this.host && !navigator.vibrate && this.feedback.enabled
    if (
      own &&
      !own.down &&
      !own.caught &&
      own.fear >= (audioWarning ? 2 : 3) &&
      age < 650 &&
      now >= this.dangerAt
    ) {
      // Two distinct falling notes on the threatened phone. Leave room
      // between pairs and let the successful lantern hit play on its own.
      if (!r.lit || r.ghost.x < 0) {
        this.note(740, 520, 0.13, 0, audioWarning ? 0.155 : 0.095, 'triangle')
        this.note(622, 370, 0.18, 0.16, audioWarning ? 0.16 : 0.1, 'triangle')
        this.dangerAt = now + (own.fear >= 4 ? 1650 : audioWarning ? 2000 : 3000)
      }
    }
    if (!this.host) return
    this.clock(r.time)
    const elapsed = r.duration - r.time
    // No glass display rattles, whispered galleries or floorboards beside the lake.
    if (r.variant === 'waves' || r.variant === 'bay') return
    const hall = layouts[r.variant]
    const near = hall.ground
      ? hall.ground.islands.some((s) => nearby(s, r.ghost.x, r.ghost.y, 1.2))
      : hall.walls.some(
          ([x, y, w, h]) =>
            Math.hypot(
              Math.max(0, Math.abs(r.ghost.x - x) - w / 2),
              Math.max(0, Math.abs(r.ghost.y - y) - h / 2),
            ) < 1.2,
        )
    if (near && !this.nearDisplay && elapsed >= this.rattleAt && Math.random() < 0.68) {
      this.pending = elapsed + 0.75 + Math.random() * 1.65
      this.rattleAt = elapsed + 12 + Math.random() * 9
    }
    this.nearDisplay = near
    if (this.pending && elapsed >= this.pending) {
      this.pending = 0
      this.sample('foley/frame', 0.051)
      this.sample('foley/glass', 0.032, 0.074)
    }
    for (const k of r.keepers) {
      if (!k.online || k.down) continue
      if (k.walking && !k.down && now >= this.lastCreak) {
        this.lastCreak = now + 3500 + Math.random() * 5000
        this.sample(Math.random() < 0.5 ? 'foley/wood1' : 'foley/wood2', 0.046)
      }
      const area = Math.floor(k.x / 10) + Math.ceil(hall.width / 10) * Math.floor(k.y / 6.67)
      if (this.visited.has(area)) continue
      this.visited.add(area)
      if (elapsed >= this.whisperAt) {
        this.whisperAt = elapsed + 13 + Math.random() * 6
        this.sample(Math.random() < 0.5 ? 'foley/voices' : 'foley/voices2', 0.057)
      }
    }
  }
}
