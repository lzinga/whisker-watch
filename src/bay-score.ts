import { bearing, cycle, shining } from './beacon.ts'
import type { Round } from './game.ts'
import type { State } from './room.ts'

export const bayTheme = 'bay/the-bell-at-lantern-bay'
export const bayBell = 'bay/lens'

// These are edits of the same 80 BPM recording. The first attack is about
// 60 ms in. Every section has the same underlying two-bar rocking rhythm.
const bar = 3
const passages = {
  search: { start: 0, length: 24, level: 0.82 },
  stalk: { start: 24, length: 24, level: 0.94 },
  chase: { start: 48, length: 24, level: 0.43 },
  finale: { start: 72, length: 12, level: 0.34 },
  retreat: { start: 84, length: 12, level: 0.64 },
}
type Passage = keyof typeof passages

export class BayDirector {
  private pursuit = -Infinity
  private alert = -Infinity
  private close = false
  select(r: Round, nearest: number, now: number): Passage {
    if (r.time <= 12 || r.lastStand || r.keepers.some((k) => k.online && k.gold > 0)) return 'finale'
    if (r.lit || r.victim >= 0) this.pursuit = now + 5.8
    if (now < this.pursuit || r.time <= 30) return 'chase'
    if (nearest < (this.close ? 5.3 : 4.2) || r.dark || r.trick > 5 || r.dash > 4.5) this.alert = now + 2.4
    this.close = now < this.alert
    if (this.close) return 'stalk'
    return now < this.pursuit + 6 ? 'retreat' : 'search'
  }
}

// Keep the accent on the same beat of the phrase, even mid-pursuit.
export function bayJoin(origin: number, now: number, next: Passage) {
  const grid = next === 'chase' || next === 'finale' ? bar / 2 : bar
  const elapsed = Math.ceil((now + 0.065 - origin) / grid) * grid
  return { at: origin + elapsed, offset: passages[next].start + (elapsed % (2 * bar)) }
}
type Voice = { source: AudioBufferSourceNode; gain: GainNode; started: number }
function release(voice: Voice, at: number, tail: number) {
  if (voice.started >= at) {
    voice.source.stop(at)
    return
  }
  voice.gain.gain.setTargetAtTime(0, at, tail / 5)
  voice.source.stop(at + tail)
}

export class BayScore {
  private director = new BayDirector()
  private serial = -1
  private theme?: Voice & { name: Passage; origin: number }
  private bell?: Voice & { pan: StereoPannerNode; origin: number }
  private bus: GainNode
  private tone: BiquadFilterNode
  private ac: AudioContext
  private files: Map<string, AudioBuffer>

  constructor(ac: AudioContext, output: GainNode, files: Map<string, AudioBuffer>) {
    this.ac = ac
    this.files = files
    this.bus = ac.createGain()
    this.tone = ac.createBiquadFilter()
    this.tone.frequency.value = 17500
    this.tone.Q.value = -4
    this.bus.connect(this.tone).connect(output)
  }

  get playing() {
    return !!this.theme
  }

  private start(buffer: AudioBuffer, name: Passage, at: number, offset: number) {
    const source = this.ac.createBufferSource(),
      gain = this.ac.createGain()
    const part = passages[name]
    source.buffer = buffer
    // Loop on the audio thread as a fallback if the render loop stalls.
    source.loop = true
    // Leave the recorded decay intact under the handoff, before looping.
    source.loopEnd = Math.min(buffer.duration, part.start + part.length + 0.12)
    source.loopStart = source.loopEnd - part.length
    source.connect(gain).connect(this.bus)
    const previous = this.theme
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(
      part.level,
      at + (previous?.name === name ? 0.038 : previous ? 0.052 : 0.55),
    )
    // Let the old room sound decay across the cut. A direct transition
    // between adjacent passages uses the recording's natural pickup.
    if (previous) release(previous, at, 0.12)
    source.start(at, offset)
    this.theme = { source, gain, name, started: at, origin: at - (offset - part.start) }
  }

  private sweep(r: Round | undefined, now: number) {
    const buffer = this.files.get(bayBell)
    if (!buffer || !r || !shining(r)) {
      if (this.bell) release(this.bell, now, 0.115)
      this.bell = undefined
      return
    }
    const elapsed = cycle - r.beacon
    // Rejoin a sweep at its real position on resume or after a Blackout.
    if (!this.bell || Math.abs(now - this.bell.origin - elapsed) > 0.38) {
      if (this.bell) release(this.bell, now, 0.08)
      const source = this.ac.createBufferSource(),
        gain = this.ac.createGain(),
        pan = this.ac.createStereoPanner()
      source.buffer = buffer
      source.connect(gain).connect(pan).connect(this.bus)
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(0.36, now + 0.045)
      source.start(now, elapsed)
      this.bell = { source, gain, pan, started: now, origin: now - elapsed }
    }
    // Pan only the publicly visible lens. The hidden ghost never steers it.
    this.bell.pan.pan.setTargetAtTime(0.62 * Math.cos(bearing(r)), now, 0.11)
  }

  mix(state: State, nearest: number, volume: number) {
    const song = this.files.get(bayTheme)
    if (!song) return false
    const now = this.ac.currentTime
    if (state.serial !== this.serial) {
      this.serial = state.serial
      this.director = new BayDirector()
    }
    const r = state.stage === 'hunt' ? state.round : undefined
    const wanted = r ? this.director.select(r, nearest, now) : state.stage === 'end' ? 'retreat' : 'search'
    const level = state.stage === 'paused' ? 0.19 : state.stage === 'draw' ? 0.55 : r?.dark ? 0.5 : 1
    this.bus.gain.setTargetAtTime(level * volume, now, volume < 1 ? 0.045 : 0.22)
    this.tone.frequency.setTargetAtTime(r?.dark ? 760 : 17500, now, 0.22)
    this.sweep(r, now)
    const current = this.theme
    if (!current) this.start(song, wanted, now + 0.025, passages[wanted].start)
    else if (now >= current.started) {
      const length = passages[current.name].length
      const boundary = current.origin + length
      if (wanted !== current.name) {
        const { at, offset } = bayJoin(current.origin, now, wanted)
        if (at - now < 0.38) this.start(song, wanted, at, offset)
      } else if (boundary - now < 0.38) {
        if (boundary > now + 0.015) this.start(song, wanted, boundary, passages[wanted].start)
        else if (now >= boundary) current.origin += length
      }
    }
    return true
  }

  stop() {
    if (this.theme) release(this.theme, this.ac.currentTime, 0.35)
    if (this.bell) release(this.bell, this.ac.currentTime, 0.12)
    this.theme = this.bell = undefined
    this.director = new BayDirector()
  }
}
