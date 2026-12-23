import { createRound } from './game.ts'
import type { State } from './room.ts'
import type { Sound } from './sound.ts'

const chapters = [
  [
    'After closing',
    'Rain taps on the windows. Listen for a loose floorboard echoing through the gallery.',
    'moon',
  ],
  [
    'Wild Waves',
    'The music changes as the museum fades away. Crickets sing on the left and waves lap on the right.',
    'waves',
  ],
  ['Wild Thing', 'A coaster train rattles past the keepers. Haunt the ride to call it back.', 'train'],
  [
    'Close behind',
    'Listen for the heartbeat as the ghost closes in. A flash of light hits with a swish, then the bells answer.',
    'ghost',
  ],
  [
    'Lights out',
    'The power cuts out, muffling the music. A soft shimmer marks the lights coming back.',
    'bolt',
  ],
  [
    'Back on paws',
    'A meow calls for help. A rising tune and a little shower of chimes celebrate the rescue.',
    'ears',
  ],
]
const seconds = 6
const get = (id: string) => document.getElementById(id)!
const seats = [0, 1].map((id) => ({ id, cat: id, online: true, volunteer: id === 0 }))
const duration = seconds * chapters.length
const clock = (s: number) => '0:' + Math.floor(s).toString().padStart(2, '0')

// Stage the real TV mixer locally. No PeerJS room, controller messages or
// special demo soundtrack. The transport follows the suspended audio clock.
export class Tour {
  state: State = { venue: 'museum', serial: 1, stage: 'hunt', players: seats, delay: 0, reason: '' }
  start = 0
  previous = 0
  current = -1
  playing = false
  meter?: AnalyserNode
  data = new Uint8Array(128)
  buttons = chapters.map(([title, , icon], i) => {
    const b = document.createElement('button')
    b.innerHTML =
      '<svg><use href="#' +
      icon +
      '"/></svg><span>' +
      title +
      '</span><small>' +
      clock(i * seconds) +
      '</small>'
    b.onclick = () => this.play(i)
    get('chapters').append(b)
    return b
  })
  constructor(private sound: Sound) {
    get('tourPlay').onclick = () => (this.playing ? this.stop() : this.play(0))
  }
  play(i = 0) {
    if (this.playing) this.stop()
    const sound = this.sound
    sound.unlock(true, i > 0 ? 1 : 0)
    const ac = sound.context
    if (!ac || (!sound.settings.music && !sound.settings.effects)) {
      get('tourTitle').textContent = 'Sound is off'
      get('tourLine').textContent = ac
        ? 'Turn on music or effects in Settings to hear the tour.'
        : 'This browser needs Web Audio to play the tour.'
      sound.stop()
      return
    }
    get('tourMix').textContent = !sound.settings.music
      ? 'Effects only'
      : !sound.settings.effects
        ? 'Music only'
        : 'Live mix'
    this.meter = ac.createAnalyser()
    this.meter.fftSize = 256
    sound.out!.connect(this.meter)
    this.playing = true
    get('tourPlay').textContent = 'Stop'
    this.start = ac.currentTime - i * seconds
    this.previous = ac.currentTime
    this.current = -1
    this.frame()
  }
  stop() {
    if (!this.playing) return
    this.playing = false
    if (this.meter) this.sound.out?.disconnect(this.meter)
    this.meter = undefined
    this.sound.stop()
    get('tourPlay').textContent = 'Play tour'
    get('tourMix').textContent = 'Sound room'
    this.buttons.forEach((b) => b.removeAttribute('aria-current'))
    this.paintMeter()
  }
  paintMeter() {
    const c = (get('tourMeter') as HTMLCanvasElement).getContext('2d')!
    c.clearRect(0, 0, 420, 76)
    if (this.meter) this.meter.getByteFrequencyData(this.data)
    const grad = c.createLinearGradient(0, 0, 420, 0)
    grad.addColorStop(0, '#92ffe6')
    grad.addColorStop(0.56, '#fff0b8')
    grad.addColorStop(1, '#ffbf68')
    c.fillStyle = grad
    for (let j = 0; j < 60; j++) {
      const x = Math.abs(j - 29.5) / 30
      const h = this.meter ? 3 + 70 * (this.data[Math.floor(x * x * 85)] / 255) ** 1.6 : 3
      c.fillRect(j * 7 + 1, 38 - h / 2, 4, h)
    }
  }
  frame() {
    if (!this.playing) return
    const sound = this.sound,
      t = sound.context!.currentTime
    const elapsed = Math.max(0, t - this.start),
      i = Math.floor(elapsed / seconds),
      s = elapsed % seconds
    if (t - this.previous < 0.048 && this.current >= 0) return
    const dt = t - this.previous
    this.previous = t
    get('tourTime').textContent = clock(Math.min(duration, elapsed)) + ' / ' + clock(duration)
    get('tourBar').style.transform = 'scaleX(' + Math.min(1, elapsed / duration) + ')'
    if (i >= chapters.length) {
      this.stop()
      return
    }
    if (i !== this.current) {
      this.state.venue = i === 0 ? 'museum' : 'waves'
      this.state.round = createRound(seats, () => 0, this.state.venue)
      sound.trainAt = Infinity
      this.current = i
      this.buttons.forEach((b, n) => b.setAttribute('aria-current', String(i === n)))
      get('tourTitle').textContent = chapters[i][0]
      get('tourLine').textContent = chapters[i][1]
    }
    const r = this.state.round!,
      k = r.keepers[0]
    k.x = i === 1 ? 36 : 10
    k.y = i === 1 ? 10 : 5
    r.ghost.y = k.y
    r.ghost.x = k.x + (i === 3 ? Math.max(0.65, 5.7 - s * 1.32) : 9)
    r.dark = i === 4 && s >= 0.32 && s < 3.32 ? 3.32 - s : 0
    const at = (sec: number) => s >= sec && s - dt < sec
    if (i === 0 && at(1.2)) sound.sample('foley/wood1', 0.155, 0, -0.36)
    if (i === 0 && at(3.4)) sound.cue({ kind: 'rattle' })
    if (i === 2 && at(0.38)) sound.cue({ kind: 'rattle', ride: 0 })
    r.lit = i === 3 && s >= 4.9 && s < 6.9
    if (i === 3 && at(4.9)) sound.cue({ kind: 'beam' })
    if (i === 4 && at(0.32)) sound.cue({ kind: 'blackout' })
    if (i === 5 && at(0.6)) sound.cue({ kind: 'meow' })
    if (i === 5 && at(2.2)) sound.cue({ kind: 'revive' })
    sound.mix(this.state, dt, performance.now())
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.paintMeter()
  }
}
