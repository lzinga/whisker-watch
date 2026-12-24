import type { Round } from './game.ts'
import type { Venue as MapVenue } from './layout.ts'
import type { Score } from './score.ts'

export const hallClips = ['hall/sneak', 'hall/chase', 'hall/drift', 'hall/finale'] as const
type Venue = Exclude<MapVenue, 'bay'>
type Section = (typeof hallClips)[number] | 'quiet'

// The recordings are about 109 bpm. Keep a brief flash from toggling two
// pieces back and forth. A retreat gets a short answer before the room settles.
export class HallDirector {
  private chaseUntil = -Infinity
  private nearUntil = -Infinity
  private close = false
  section(r: Round, nearest: number, time: number): Section {
    if (r.time <= 30 || r.lastStand || r.keepers.some((k) => k.online && k.gold > 0)) return 'hall/finale'
    if (r.lit || r.victim >= 0) this.chaseUntil = time + 4.4
    if (time < this.chaseUntil) return 'hall/chase'
    if (nearest < 4 || (this.close && nearest < 5.2) || r.dark || r.trick > 5) {
      this.nearUntil = time + 2.2
    }
    this.close = time < this.nearUntil
    if (this.close) return 'hall/sneak'
    if (time < this.chaseUntil + 8.8) return 'hall/drift'
    return 'quiet'
  }
}

// Written in A minor. Each row is a bar of eighth notes, with rests for
// footsteps and lantern sounds. The high part trades phrases with the bells.
const tunes = {
  museum: {
    bpm: 78,
    bass: [45, 41, 38, 40, 45, 48, 41, 40],
    lead: [
      [0, 0, 76, 0, 0, 72, 0, 71],
      [69, 0, 0, 0, 0, 0, 65, 69],
      [74, 0, 0, 72, 0, 69, 0, 0],
      [68, 0, 71, 0, 0, 0, 0, 0],
      [0, 0, 72, 76, 0, 81, 0, 0],
      [79, 0, 0, 76, 0, 0, 72, 0],
      [69, 0, 0, 0, 72, 0, 69, 0],
      [71, 0, 68, 0, 0, 0, 0, 0],
    ],
  },
  waves: {
    bpm: 72,
    bass: [41, 45, 43, 48, 41, 38, 40, 45],
    lead: [
      [72, 0, 0, 69, 0, 0, 76, 0],
      [0, 0, 72, 0, 0, 0, 0, 0],
      [71, 0, 0, 74, 0, 0, 79, 0],
      [76, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 81, 0, 79, 0, 76, 77],
      [74, 0, 0, 0, 0, 0, 69, 0],
      [68, 0, 0, 71, 0, 0, 76, 0],
      [69, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
}

// All four edits have 40 ms of lead-in before the first downbeat.
// Fit each edit to whole bars once so even the loop points stay in time.
const beat = 60 / 109
const barLength = 4 * beat
const leadIn = 0.04
const levels = { 'hall/sneak': 0.177, 'hall/chase': 0.205, 'hall/drift': 0.188, 'hall/finale': 0.201 }
type Clip = (typeof hallClips)[number]
type Phrase = { section: Section; venue: Venue; downbeat: number; bar: number }

// Leave space for a two-beat pickup at tempo changes. Within the recording,
// use the last beat of a bar for a fill and keep the shared harmonic rhythm.
export function handoff(from: Phrase, section: Section, venue: Venue, now: number) {
  const live = from.section === 'quiet'
  const outgoing = live ? 60 / tunes[from.venue].bpm : beat
  const incoming = section === 'quiet' ? 60 / tunes[venue].bpm : beat
  const grid = live ? outgoing : barLength
  const fill = live ? 0 : beat
  const n = Math.max(1, Math.ceil((now + 0.18 + fill - from.downbeat) / grid))
  const at = from.downbeat + n * grid - fill
  const sameTempo = !live && section !== 'quiet'
  const downbeat = at + (sameTempo ? beat : outgoing + incoming)
  const keepBar = sameTempo && from.section !== 'hall/drift' && section !== 'hall/drift'
  const bar = keepBar ? (from.bar + n) % 8 : 0
  return { at, outgoing, incoming, next: { section, venue, downbeat, bar } }
}

export class HallScore {
  private ac: AudioContext
  private score: Score
  private files: Map<string, AudioBuffer>
  private bus: GainNode
  private band: GainNode
  private voice?: { source: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode }
  private director = new HallDirector()
  private phrase?: Phrase
  private next = 0

  constructor(ac: AudioContext, output: GainNode, score: Score, files: Map<string, AudioBuffer>) {
    this.ac = ac
    this.score = score
    this.files = files
    this.bus = ac.createGain()
    this.bus.connect(output)
    // One small shared reflection carries the upper notes across edits.
    // Keep it on the music bus so the effects switch never changes the score.
    const high = ac.createBiquadFilter()
    high.type = 'highpass'
    high.frequency.value = 360
    const echo = ac.createDelay()
    echo.delayTime.value = beat / 4
    const send = ac.createGain()
    send.gain.value = 0.135
    this.bus.connect(high).connect(echo).connect(send).connect(output)
    this.band = ac.createGain()
    this.band.connect(this.bus)
  }
  get playing() {
    return !!this.phrase
  }
  stop() {
    if (!this.phrase) return
    const now = this.ac.currentTime
    this.voice?.source.stop(now + 0.28)
    this.voice = undefined
    // Isolate scheduled pickup notes from a new game or Sound Room selection.
    this.band.gain.setTargetAtTime(0, now, 0.036)
    this.band = this.ac.createGain()
    this.band.connect(this.bus)
    this.phrase = undefined
    this.director = new HallDirector()
  }
  private playClip(name: Clip, buffer: AudioBuffer, phrase: Phrase) {
    const source = this.ac.createBufferSource()
    const gain = this.ac.createGain()
    const filter = this.ac.createBiquadFilter()
    const bars = name === 'hall/finale' ? 16 : 8
    source.buffer = buffer
    source.loop = true
    const rate = buffer.duration / (bars * barLength)
    source.playbackRate.value = rate
    const at = phrase.downbeat
    // An edit can begin in the middle of a held note. Let the downbeat
    // come through, then open up the upper strings over the next two beats.
    const start = at - leadIn / rate
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(levels[name] * 0.72, at)
    gain.gain.linearRampToValueAtTime(levels[name], at + 2 * beat)
    filter.Q.value = -4
    filter.frequency.setValueAtTime(2200, start)
    filter.frequency.exponentialRampToValueAtTime(17000, at + 2 * beat)
    source.connect(filter).connect(gain).connect(this.band)
    source.start(start, (phrase.bar * buffer.duration) / bars)
    this.voice = { source, gain, filter }
  }
  private bridge(plan: ReturnType<typeof handoff>) {
    const { at, incoming, outgoing, next } = plan
    const towardQuiet = next.section === 'quiet'
    const landing = next.downbeat
    if (this.voice) {
      const { source, gain, filter } = this.voice
      const end = at + beat
      filter.frequency.setValueAtTime(17000, at)
      filter.frequency.exponentialRampToValueAtTime(850, end - 0.045)
      gain.gain.setTargetAtTime(0, end - 0.14, 0.037)
      source.stop(end - 0.01)
      this.voice = undefined
      if (!towardQuiet) {
        // A two-note answer links adjacent passages without doubling the drums.
        this.score.hit('pluck', 64, 0.067, at + beat / 2, this.band)
        this.score.hit('glass', next.section === 'hall/drift' ? 69 : 71, 0.036, at + beat * 0.75, this.band)
        this.score.hit('swell', 57, 0.072, at + beat / 2, this.band)
        return
      }
    }
    // A little E-to-A turnaround, with the same whistle, bells and bass
    // on both sides. Interpolate the eighth-note spacing, never the pitch.
    const notes = towardQuiet ? [76, 72, 71, 69] : [64, 69, 71, 72]
    this.score.hit('swell', 64, 0.085, at, this.band)
    this.score.hit('pluck', towardQuiet ? 45 : 40, towardQuiet ? 0.075 : 0.12, at, this.band)
    let t = at
    for (const [i, note] of notes.entries()) {
      this.score.hit(i === 0 ? 'whistle' : 'glass', note, 0.052 - 0.004 * i, t, this.band)
      if (i === 2) this.score.hit('pluck', 52, 0.088, t, this.band)
      t += (outgoing + ((incoming - outgoing) * i) / 3) / 2
    }
    this.score.hit('swell', 57, 0.074, landing - 0.21, this.band)
    if (towardQuiet) this.score.hit('swell', 64, 0.058, landing, this.band)
    else this.score.hit('glass', 76, 0.034, landing, this.band)
  }
  mix(r: Round, venue: Venue, nearest: number, volume: number, pickup = 0) {
    const now = this.ac.currentTime
    const desired = this.director.section(r, nearest, now)
    const buffer = desired === 'quiet' ? undefined : this.files.get(desired)
    // If a clip hasn't arrived yet, the live instruments can play indefinitely.
    const section = buffer ? desired : 'quiet'
    this.bus.gain.setTargetAtTime(volume * (r.dark ? 0.46 : 1), now, volume < 1 ? 0.075 : 0.22)
    const current = this.phrase
    if (!current) {
      const intro = now + pickup
      const pulse = section === 'quiet' ? 60 / tunes[venue].bpm : beat
      if (pickup) {
        this.score.hit('glass', 72, 0.047, intro, this.band)
        this.score.hit('swell', 64, 0.08, intro, this.band)
        this.score.hit('pluck', 52, 0.08, intro + pulse / 2, this.band)
      }
      this.phrase = { section, venue, downbeat: pickup ? intro + pulse : now + 0.05, bar: 0 }
      this.next = 0
      if (section !== 'quiet' && buffer) this.playClip(section, buffer, this.phrase)
    } else {
      const changed = current.section !== section || (section === 'quiet' && current.venue !== venue)
      const plan = changed && now >= current.downbeat ? handoff(current, section, venue, now) : undefined
      // Keep following the hunt until the pickup is close. A momentary
      // switch in priority shouldn't queue a trail of stale transitions.
      const commit = plan && plan.at <= now + 0.55
      if (current.section === 'quiet') this.quiet(current, now, commit ? plan.at : now + 0.18)
      if (!commit) return
      this.bridge(plan)
      this.phrase = plan.next
      this.next = 0
      if (section !== 'quiet' && buffer) this.playClip(section, buffer, plan.next)
    }
    if (this.phrase.section === 'quiet') this.quiet(this.phrase, now, now + 0.18)
  }
  private quiet({ venue, downbeat }: Phrase, now: number, until: number) {
    const tune = tunes[venue]
    const eighth = 30 / tune.bpm
    this.next = Math.max(this.next, Math.ceil((now - downbeat - 0.045) / eighth))
    while (downbeat + this.next * eighth < until - 0.001) {
      const i = this.next++
      const bar = Math.floor(i / 8) % 8
      const beat = i % 8
      const at = Math.max(now, downbeat + i * eighth)
      const root = tune.bass[bar]
      const note = tune.lead[bar][beat]
      const reply = i % 128 >= 32 && i % 128 < 96
      const third = root === 45 || root === 38 ? 3 : 4
      if (!beat || beat === 4) {
        this.score.hit('pluck', root + (beat ? 7 : 0), beat ? 0.11 : 0.16, at, this.band)
        if (!beat) this.score.hit('swell', root + 12, 0.067, at, this.band)
      }
      if (beat === 2 || beat === (venue !== 'museum' ? 5 : 6)) {
        this.score.hit('pluck', root + 12 + third, 0.067, at, this.band)
        this.score.hit('pluck', root + 19, 0.049, at + 0.024, this.band)
      }
      if (note) {
        this.score.hit(reply ? 'glass' : 'whistle', note, reply ? 0.064 : 0.054, at, this.band)
        if (beat < 5) this.score.hit('glass', note, 0.012, at + 1.5 * eighth, this.band)
      }
    }
  }
}
