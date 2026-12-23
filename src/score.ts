import type { Round } from './game.ts'

// In deck order. Offsets follow the pickups and the small tempo changes in
// the original recordings. The media clock already includes playbackRate.
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const themes = [
  {
    name: 'Clockwork',
    root: 48,
    bpm: 131.75 * 2,
    start: (t: number) => 0.344 + 0.14 * clamp(t / 17),
    bass: [0, null, null, null, 7, null, null, 12],
    high: [null, null, 19, 24, null, 19, null, null, null, null, 19, 27, null, 24, null, null],
  },
  {
    name: 'Undertow',
    root: 43,
    bpm: 166.1,
    start: (t: number) => 0.31 - 0.09 * clamp((t - 16) / 43) - 0.22 * clamp((t - 59) / 6),
    bass: [0, null, null, 7, null, null],
    high: [19, null, null, null, null, 24, 26, null, null, 19, null, null],
  },
  {
    name: 'Tiptoe',
    root: 43,
    bpm: 204,
    start: () => 0.244,
    bass: [0, null, 12, 7, 0, null, 7, 12],
    high: [null, 19, null, null, null, 24, null, null, null, 27, null, null, null, 26, null, null],
  },
]
export const mixes = themes.map((theme) => theme.name)

// A small bank of reusable one-shots. Each partial decays independently,
// leaving a softer tail after the hammer, string or drumhead attack.
const voices = {
  pluck: {
    midi: 48,
    length: 0.68,
    attack: 0.004,
    partials: [
      [1, 0.77, 9],
      [2, 0.52, 14],
      [3.006, 0.31, 21],
      [5, 0.24, 34],
      [8, 0.16, 67],
    ],
  },
  glass: {
    midi: 72,
    length: 1.15,
    attack: 0.003,
    partials: [
      [1, 0.86, 5],
      [2.003, 0.22, 8],
      [3.98, 0.31, 14],
      [5.41, 0.16, 32],
    ],
  },
  swell: {
    midi: 67,
    length: 1.7,
    attack: 0.26,
    partials: [
      [0.996, 0.53, 3],
      [1.004, 0.48, 3.2],
      [2, 0.17, 4],
      [3, 0.1, 5],
    ],
  },
  drum: {
    midi: 43,
    length: 0.59,
    attack: 0.003,
    partials: [
      [1, 0.9, 9],
      [1.58, 0.46, 14],
      [2.04, 0.42, 17],
      [3.2, 0.25, 47],
    ],
  },
}
type Voice = keyof typeof voices

function instrument(ac: AudioContext, voice: Voice) {
  const { length, attack, midi, partials } = voices[voice]
  const audio = ac.createBuffer(1, Math.ceil(24000 * length), 24000)
  const data = audio.getChannelData(0)
  const frequency = 440 * 2 ** ((midi - 69) / 12)
  for (let i = 0; i < data.length; i++) {
    const t = i / audio.sampleRate
    const bend = voice === 'drum' ? 0.009 * (1 - Math.exp(-64 * t)) : 0
    const phase = 2 * Math.PI * frequency * (t + bend)
    let sample = 0
    for (const [ratio, level, decay] of partials)
      sample += Math.sin(phase * ratio) * level * Math.exp(-decay * t)
    data[i] = sample * Math.min(t / attack, 1, (length - t) * 30)
  }
  return audio
}

export class Score {
  private ac: AudioContext
  private output: GainNode
  private layer: GainNode
  private buffers = new Map<Voice, AudioBuffer>()
  private track = -1
  private next = 0
  private variation = 0
  constructor(ac: AudioContext, output: GainNode) {
    this.ac = ac
    this.output = output
    this.layer = ac.createGain()
    this.layer.gain.value = 0
    this.layer.connect(output)
  }
  private hit(voice: Voice, midi: number, volume: number, when: number, bus = this.layer) {
    if (!this.buffers.has(voice)) this.buffers.set(voice, instrument(this.ac, voice))
    const src = this.ac.createBufferSource(),
      gain = this.ac.createGain()
    src.buffer = this.buffers.get(voice)!
    src.playbackRate.value = 2 ** ((midi - voices[voice].midi) / 12)
    gain.gain.value = volume
    src.connect(gain).connect(bus)
    src.start(when)
  }
  // Vary the answer on successive catches, always in the current song's key.
  answer(track: number, held: boolean) {
    const theme = themes[track]
    const notes = held
      ? [31, 26, 24]
      : [
          [19, 24, 27, 31],
          [24, 26, 31, 36],
          [19, 26, 24, 31],
        ][this.variation++ % 3]
    const start = this.ac.currentTime + (held ? 0 : 0.14)
    notes.forEach((n, i) =>
      this.hit(
        'glass',
        theme.root + n,
        held ? 0.042 : 0.068,
        start + i * (held ? 0.14 : 0.09),
        this.output,
      ),
    )
  }
  mix(track: number, audio: HTMLAudioElement, r: Round | undefined, pressure: number, duck: boolean) {
    const now = this.ac.currentTime
    if (!r || audio.paused || audio.readyState < 2) {
      if (this.track >= 0) this.layer.gain.setTargetAtTime(0, now, 0.045)
      this.track = -1
      return 0
    }
    const finale = r.time <= 30 || r.lastStand
    const drive = Math.max(clamp((pressure - 0.31) / 0.56), finale ? 0.78 : 0)
    const level = drive * (duck ? 0.22 : r.lit ? 0.42 : r.dark ? 0.65 : 1)
    this.layer.gain.setTargetAtTime(level, now, duck ? 0.025 : 0.11)
    const theme = themes[track]
    const step = 60 / theme.bpm
    const position = (audio.currentTime - theme.start(audio.currentTime)) / step
    const seconds = step / audio.playbackRate
    // Schedule just beyond a mixer tick. Skip missed notes after a stall.
    const first = Math.max(0, Math.ceil(position - 0.035 / seconds))
    if (this.track !== track) this.next = first
    this.track = track
    this.next = Math.max(this.next, first)
    while ((this.next - position) * seconds <= 0.15) {
      const i = this.next++
      if (!drive) continue
      const at = now + Math.max(0, (i - position) * seconds)
      const bass = theme.bass[i % theme.bass.length]
      const high = theme.high[i % theme.high.length]
      const downbeat = i % theme.bass.length === 0
      if (bass !== null)
        this.hit(track === 1 ? 'drum' : 'pluck', theme.root + bass, downbeat ? 0.146 : 0.095, at)
      if (high !== null && !r.dark && r.victim < 0 && !r.lit && drive > 0.35)
        this.hit(
          track === 1 ? 'swell' : track === 2 ? 'pluck' : 'glass',
          theme.root + high,
          track === 0 ? 0.047 : track === 1 ? 0.123 : 0.089,
          at,
        )
      if ((finale || r.victim >= 0) && i % (r.time <= 12 || r.victim >= 0 ? 2 : 4) === 0)
        this.hit('drum', theme.root - 5, 0.104, at)
    }
    return drive
  }
}
