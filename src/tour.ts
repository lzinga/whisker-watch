import { createRound, REVIVE, type Round } from './game.ts'
import { mixes } from './score.ts'
import { cycle, sweep } from './beacon.ts'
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
const chases = [
  [
    mixes[0],
    'Plucked strings and tiny bells pick up the chase. Listen for a ghost slipping out of the light.',
    'ghost',
  ],
  [
    mixes[1],
    'Low drums and swelling chords roll in. Listen for the glass chime as the ghost loses health.',
    'waves',
  ],
  [mixes[2], 'Quick strings race the clock. Two climbing notes lead into a last-second rescue.', 'ears'],
  ['Velvet Paws', 'Listen for the soft whistle and plucked strings as the cats search the museum.', 'ears'],
  ['Moonlit Pier', 'A slower, swaying tune for quiet walks through Wild Waves.', 'waves'],
  [
    'Tiptoe Hall',
    'The ghost creeps close, a lantern catches it, then the chase gives way to a quiet reply.',
    'ghost',
  ],
]
const bay = [
  [
    'Lantern Bay',
    'A little accordion and plucked strings rock gently as the cats search the pier.',
    'waves',
  ],
  [
    'Light the tower',
    'A cat steps on the brass sun. The foghorn sounds once and bells follow the beam.',
    'bolt',
  ],
  ['In the fog', 'The ghost creeps closer. Listen for the strings tiptoeing under the bell.', 'ghost'],
  ['Caught in the light', 'A lantern finds the ghost. The same tune takes off at a scamper.', 'bolt'],
  ['Slipping away', 'The ghost ducks into the cottage and the harbor goes quiet again.', 'moon'],
  ['Race to sunrise', 'The last seconds of the hunt bring the whole band together.', 'ears'],
]
const get = (id: string) => document.getElementById(id)!
const seats = [0, 1].map((id) => ({ id, cat: id, online: true, volunteer: id === 0 }))
const clock = (s: number) =>
  Math.floor(s / 60) +
  ':' +
  Math.floor(s % 60)
    .toString()
    .padStart(2, '0')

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
  scenes = chapters
  seconds = 6
  buttons: HTMLButtonElement[] = []
  constructor(private sound: Sound) {
    get('tourPlay').onclick = () => (this.playing ? this.stop() : this.play(0, this.scenes))
    get('tourScenes').onclick = () => this.play()
    get('tourScores').onclick = () => this.play(0, chases)
    get('tourBay').onclick = () => this.play(0, bay)
  }
  private playlist(scenes: string[][]) {
    this.scenes = scenes
    this.seconds = scenes === chases ? 12 : 6
    get('tourScenes').setAttribute('aria-pressed', String(scenes === chapters))
    get('tourScores').setAttribute('aria-pressed', String(scenes === chases))
    get('tourBay').setAttribute('aria-pressed', String(scenes === bay))
    get('chapters').replaceChildren()
    this.buttons = scenes.map(([title, , icon], i) => {
      const b = document.createElement('button')
      b.innerHTML =
        '<svg><use href="#' +
        icon +
        '"/></svg><span>' +
        title +
        '</span><small>' +
        clock(i * this.seconds) +
        '</small>'
      b.onclick = () => this.play(i, scenes)
      get('chapters').append(b)
      return b
    })
  }
  play(i = 0, scenes = chapters) {
    if (this.playing) this.stop()
    if (!this.buttons.length || scenes !== this.scenes) this.playlist(scenes)
    const sound = this.sound
    sound.unlock(true, scenes === chases ? (i < mixes.length ? i : 0) : i > 0 ? 1 : 0, scenes === bay)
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
    this.start = ac.currentTime - i * this.seconds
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
    get('tourPlay').textContent =
      this.scenes === bay ? 'Play Lantern Bay' : this.scenes === chases ? 'Play mixes' : 'Play tour'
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
    const { seconds, scenes } = this
    const duration = seconds * scenes.length
    const elapsed = Math.max(0, t - this.start),
      i = Math.floor(elapsed / seconds),
      s = elapsed % seconds
    if (t - this.previous < 0.048 && this.current >= 0) return
    const dt = t - this.previous
    this.previous = t
    get('tourTime').textContent = clock(Math.min(duration, elapsed)) + ' / ' + clock(duration)
    get('tourBar').style.transform = 'scaleX(' + Math.min(1, elapsed / duration) + ')'
    if (i >= scenes.length) {
      this.stop()
      return
    }
    if (i !== this.current) {
      if (scenes === bay && i === 1) sound.cue({ kind: 'beacon' })
      this.state.venue =
        scenes === bay ? 'bay' : i === 0 || (scenes === chases && i !== 1 && i !== 4) ? 'museum' : 'waves'
      if (scenes === chases) {
        sound.venue = this.state.venue
        if (i < mixes.length && sound.track !== i) sound.play(i)
      }
      this.state.round = createRound(seats, () => 0, this.state.venue)
      sound.trainAt = Infinity
      this.current = i
      this.buttons.forEach((b, n) => b.setAttribute('aria-current', String(i === n)))
      get('tourTitle').textContent = scenes[i][0]
      get('tourLine').textContent = scenes[i][1]
    }
    const r = this.state.round!
    const at = (sec: number) => s >= sec && s - dt < sec
    if (scenes === bay) {
      const cat = r.keepers[0]
      const sinceSwitch = elapsed - seconds
      r.beacon = sinceSwitch >= 0 && sinceSwitch < sweep ? cycle - sinceSwitch : 0
      r.ghost.x = cat.x + (i === 2 ? 3.2 : 10)
      r.ghost.y = cat.y
      r.lit = i === 3 && s < 0.65
      if (i === 3 && at(0)) sound.cue({ kind: 'beam' })
      if (i === 5) r.time = 11 - s
    } else if (scenes === chases) this.chase(r, i, s, at)
    else this.scene(r, i, s, at)
    sound.mix(this.state, dt, performance.now(), scenes === chases && i >= mixes.length)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.paintMeter()
  }
  private scene(r: Round, i: number, s: number, at: (sec: number) => boolean) {
    const sound = this.sound,
      k = r.keepers[0]
    k.x = i === 1 ? 36 : 10
    k.y = i === 1 ? 10 : 5
    r.ghost.y = k.y
    r.ghost.x = k.x + (i === 3 ? Math.max(0.65, 5.7 - s * 1.32) : 9)
    r.dark = i === 4 && s >= 0.1 && s < 3.1 ? 3.1 - s : 0
    if (i === 0 && at(1.2)) sound.sample('foley/wood1', 0.155, 0, -0.36)
    if (i === 0 && at(3.4)) sound.cue({ kind: 'rattle' })
    if (i === 2 && at(0.38)) sound.cue({ kind: 'rattle', ride: 0 })
    r.lit = i === 3 && s >= 4.9
    if (i === 3 && at(4.9)) sound.cue({ kind: 'beam' })
    if (i === 4 && at(0.1)) sound.cue({ kind: 'blackout' })
    if (i === 5 && at(0.6)) sound.cue({ kind: 'meow' })
    if (i === 5) {
      k.down = s < 1 + REVIVE
      k.revive = Math.max(0, s - 1)
      if (at(1 + REVIVE)) sound.cue({ kind: 'revive' })
    }
  }
  private chase(r: Round, i: number, s: number, at: (sec: number) => boolean) {
    const sound = this.sound,
      k = r.keepers[0]
    k.x = i === 1 ? 36 : 10
    k.y = r.ghost.y = 8
    if (i >= mixes.length) {
      r.ghost.x = k.x + (i === 5 && s < 5 ? 3.25 : 10)
      r.lit = i === 5 && s >= 3.6 && s < 4.5
      if (i === 5 && at(3.6)) sound.cue({ kind: 'beam' })
      return
    }
    r.ghost.x = k.x + Math.max(1.2, 5.6 - s * 1.26, (s - 7) * 1.8)
    if (i === 2) {
      r.time = 17 - s
      sound.clock(r.time)
      k.down = s >= 6 && s < 7 + REVIVE
      k.revive = Math.max(0, s - 7)
      if (at(6.2)) sound.cue({ kind: 'meow' })
      if (at(7 + REVIVE)) sound.cue({ kind: 'revive' })
      return
    }
    r.lit = s >= 6 && s < (i === 0 ? 6.8 : 7.5)
    if (at(6)) sound.cue({ kind: 'beam' })
    if (i === 1 && s >= 7.5) {
      r.hp = 75
      if (at(7.5)) sound.cue({ kind: 'milestone' })
    }
  }
}
