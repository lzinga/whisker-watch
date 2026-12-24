import type { State } from './room.ts'

export const places = ['places/draft', 'places/crickets', 'places/lake', 'places/coaster', 'places/chimes']
const beds = ['rain', ...places.slice(0, 3)]
type Bed = { source: AudioBufferSourceNode; level: GainNode }

// Only the public keepers shape the stereo field. The private ghost position
// never determines which speaker a sound comes from.
export function atmosphere(state: State) {
  const playing = state.stage === 'hunt'
  const park = state.venue === 'waves'
  const r = playing ? state.round : undefined
  let pool = 0,
    train = 0
  if (park && r)
    for (const k of r.keepers) {
      if (!k.online || k.down) continue
      pool = Math.max(pool, 1 - Math.hypot(k.x - 36, k.y - 8) / 14, 1 - Math.hypot(k.x - 37, k.y - 22) / 11)
      train = Math.max(train, 1 - Math.hypot(k.x - 11, k.y - 8) / 13)
    }
  const level = state.stage === 'paused' ? 0.18 : playing ? 1 : 0.68
  return {
    park,
    train,
    dark: !!r?.dark,
    levels: (state.venue === 'bay'
      ? [0.034, 0.027, 0.022, 0.035]
      : park
        ? [0, 0, 0.051, 0.073 + pool * 0.11]
        : [0.126, 0.108, 0, 0]
    ).map((g) => g * level),
  }
}

export class Ambience {
  loops = new Map<string, Bed>()
  wet: GainNode
  private ac: AudioContext
  private output: GainNode
  private files: Map<string, AudioBuffer>
  constructor(ac: AudioContext, output: GainNode, files: Map<string, AudioBuffer>) {
    this.ac = ac
    this.output = output
    this.files = files
    // A few early wall reflections and a short, diffuse stereo decay. Kept off
    // the score, heartbeat and ambience so speech and the bass stay clear.
    const room = ac.createConvolver(),
      rate = ac.sampleRate
    const ir = ac.createBuffer(2, Math.floor(rate * 0.94), rate)
    for (let side = 0; side < 2; side++) {
      const samples = ir.getChannelData(side)
      for (let i = Math.floor(rate * 0.05); i < samples.length; i++)
        samples[i] = (Math.random() - 0.5) * 0.073 * Math.exp((-6 * i) / rate)
      for (const ms of [29, 47, 71, 92]) samples[Math.round(((ms + side * 3) * rate) / 1000)] = 10 / ms
    }
    room.normalize = false
    room.buffer = ir
    const rolloff = ac.createBiquadFilter()
    rolloff.frequency.value = 4200
    this.wet = ac.createGain()
    this.wet.gain.value = 0
    this.wet.connect(rolloff).connect(room).connect(output)
  }
  update(mix: ReturnType<typeof atmosphere>, pressure: number) {
    const ac = this.ac,
      t = ac.currentTime
    this.wet.gain.setTargetAtTime(mix.park ? 0.065 : 0.285, t, 0.3)
    beds.forEach((key, i) => {
      const clip = this.files.get(key)
      const target = mix.levels[i] * (1 - 0.52 * pressure) * (mix.dark ? 0.5 : 1)
      let bed = this.loops.get(key)
      if (!bed && clip && target > 0) {
        const source = ac.createBufferSource(),
          level = ac.createGain(),
          pan = ac.createStereoPanner()
        source.buffer = clip
        source.loop = true
        level.gain.value = 0
        pan.pan.value = [0, -0.18, -0.26, 0.34][i]
        source.connect(level).connect(pan).connect(this.output)
        source.start()
        this.loops.set(key, (bed = { source, level }))
      }
      if (!bed) return
      if (!target && bed.level.gain.value < 0.0001) {
        bed.source.stop()
        this.loops.delete(key)
      } else bed.level.gain.setTargetAtTime(target, t, mix.dark ? 0.105 : 0.54)
    })
  }
  stop() {
    for (const { source } of this.loops.values()) source.stop()
    this.loops.clear()
    this.wet.disconnect()
  }
}
