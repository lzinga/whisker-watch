import cats from './cats.json'
import { alertBadge } from './lantern.ts'
import {
  DRAW_SECONDS,
  INTRO_SECONDS,
  LESSON_COUNT,
  LESSON_SECONDS,
  REVIVE,
  REFILL,
  REVEAL_SECONDS,
  type Player,
} from './game.ts'
import type { State } from './room.ts'
import type { Museum } from './scene.ts'
import type { TvMap } from './tv-map.ts'
import type { Sound } from './sound.ts'

const lessons = [
  ['Cats, watch the TV', 'Drag Move to walk. Drag Aim to sweep your lantern.'],
  ['Catch the ghost in your light', 'Cats win if the ghost runs out of health or the sun comes up.'],
  ['Ghost, watch your phone', 'Light speeds you up but drains your health. Steer into the dark!'],
  ['Sneak up and pounce', 'Get close in the dark. Tap Pounce to steal a bell.'],
  ['Wake a sleepy friend', 'Keep your light on a sleeping cat for ' + REVIVE + ' seconds.'],
  ['Running low on oil?', 'Stand inside the green ring to fill your lantern.'],
] as const satisfies readonly [string, string][] & { length: typeof LESSON_COUNT }
const runTime = DRAW_SECONDS - REVEAL_SECONDS
const rescueStart = 1.65
const refillStart = 0.6
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))
const arc = (n: number) => 4 * clamp(n) * (1 - clamp(n))
const gold = '#ffce70',
  mint = '#7bffe1',
  cream = '#fff2d1'
const unit = 180,
  tilt = 0.15,
  vertical = Math.sqrt(1 - tilt * tilt)
const height = (y: number) => (500 - y) / (unit * vertical)
const element = (id: string) => document.getElementById(id)!

// The TV clock drives the show. Selection happened once on the TV at start,
// so skipped frames, reconnects and the animation can never reroll a player.
export class Opening {
  private stage?: Stage
  private cue = ''
  private sounded = -1
  private tick = -1
  close(museum?: Museum) {
    if (this.stage) museum?.setStage(false)
    this.stage = undefined
    this.cue = ''
    this.sounded = -1
    this.tick = -1
    element('skipIntro').hidden = true
  }
  frame(m: Museum | TvMap, state: State, me: number, captain: boolean, sound: Sound) {
    const r = state.round!
    const tv = me === -1
    const intro = state.delay > DRAW_SECONDS
    const elapsed = DRAW_SECONDS - state.delay
    const chapter = Math.max(
      0,
      Math.min(lessons.length - 1, Math.floor((INTRO_SECONDS + elapsed) / LESSON_SECONDS)),
    )
    const part = (INTRO_SECONDS + elapsed) / LESSON_SECONDS - chapter
    const reveal = state.delay <= REVEAL_SECONDS
    const volunteers = state.players.filter((p) => p.volunteer)
    const group = volunteers.length ? volunteers : state.players
    const winner = r.ghostId
    const index = Math.max(
      0,
      group.findIndex((p) => p.id === winner),
    )
    const runner = Math.round(pickAt(group.length, index, elapsed))
    const selected = group[runner]
    const hero = state.players.find((p) => p.id === me)?.cat ?? r.ghost.cat
    element('skipIntro').hidden = !intro || !(tv || captain)
    const cue = intro ? 'tip' + chapter : reveal ? 'winner' + r.ghost.cat : 'race'
    if (cue !== this.cue) {
      this.cue = cue
      let topic: string, title: string, advice: string
      if (intro) {
        topic =
          (tv ? (chapter === 2 || chapter === 3 ? 'Ghost’s view' : 'Cats’ view') : 'Watch the TV') +
          '  ·  ' +
          (chapter + 1) +
          ' / ' +
          lessons.length
        ;[title, advice] = lessons[chapter]
        if (chapter === 3)
          advice =
            'Pounce up close in the dark. Steal ' +
            r.goal +
            ' bells' +
            (r.goal === 2 ? '' : ' or put every cat to sleep') +
            ' to win.'
        if (chapter === 4 && r.goal === 2) {
          title = 'Wake up and try again!'
          advice = 'You wake up in 3 seconds. Stop the next pounce with your light!'
        }
        if (tv) sound.note([523, 659, 784, 880, 988, 1046][chapter], undefined, 0.52, 0, 0.056)
      } else if (!reveal) {
        topic = 'The ghost draw'
        title = 'Who will be the ghost?'
        advice =
          group.length === 1
            ? cats[group[0].cat].name + ' volunteered!'
            : volunteers.length
              ? 'The volunteers are on the run!'
              : 'Everyone’s in the draw!'
      } else {
        topic = 'The ghost draw'
        title = tv
          ? cats[r.ghost.cat].name + ' is the ghost!'
          : me === winner
            ? 'You’re the ghost!'
            : 'You’re a keeper!'
        advice =
          tv || me === winner
            ? 'Steal ' + r.goal + ' bells to win. Stay out of the light to pounce!'
            : 'Find ' + cats[hero].name + ' on the TV. Move and aim with your thumbs!'
        sound.cue({ kind: me === winner || tv ? 'bell' : 'revive' }, false)
        if (tv) [523, 659, 784, 1046].forEach((hz, i) => sound.note(hz, hz, 0.62, 0.15 + 0.09 * i, 0.085))
      }
      element('drawTopic').textContent = topic
      element('role').textContent = title
      element('advice').textContent = advice
      const banner = element('playbill')
      banner.classList.remove('showCue')
      void banner.offsetWidth
      banner.classList.add('showCue')
    }
    // Cue from the TV clock, so Skip and reconnects leave no queued sounds.
    if (tv && intro && this.sounded !== chapter) {
      const contact = [
        0.67,
        0.79,
        0.44,
        0.68,
        ((r.goal === 2 ? 0 : rescueStart) + REVIVE) / LESSON_SECONDS,
        refillStart + REFILL / LESSON_SECONDS,
      ]
      if (part >= contact[chapter]) {
        this.sounded = chapter
        const sounds = ['beam', 'milestone', 'dash', 'bell', 'revive', 'charge'] as const
        sound.cue({ kind: sounds[chapter] }, false)
      }
    }
    if (!intro && !reveal && this.tick !== runner) {
      this.tick = runner
      if (tv) sound.note(550 + runner * 55, 440, 0.13, 0, 0.065, 'triangle')
    }
    if (!tv || !('setStage' in m)) {
      const img = element('drawFace') as HTMLImageElement
      const cat = intro || reveal ? hero : selected.cat
      if (img.src !== m.photos[cat]) img.src = m.photos[cat]
      return
    }
    this.stage ??= new Stage(m)
    this.stage.paint(state.players, group, chapter, part, elapsed, index, runner)
  }
}

// Slow the last few hops, arriving at the actual winner exactly on the reveal.
function pickAt(count: number, winner: number, time: number) {
  if (count < 2) return 0
  const span = count - 1
  const hops = Math.max(5, 1.55 * span) * (1 - clamp((time - 1) / (runTime - 1))) ** 1.35
  const path = (winner + hops) % (2 * span)
  return span - Math.abs(span - path)
}

class Stage {
  private m: Museum
  private c: CanvasRenderingContext2D
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches
  private time = 0
  private actors: number[] = []
  constructor(m: Museum) {
    this.m = m
    this.c = m.ctx
    m.setStage(true)
    m.coats.setFloat('kind', -2)
  }
  paint(
    players: Player[],
    group: Player[],
    chapter: number,
    part: number,
    elapsed: number,
    winner: number,
    runner: number,
  ) {
    const { m, c } = this
    const width = Math.max(innerWidth, innerHeight),
      height = Math.min(innerWidth, innerHeight)
    const pixel = Math.min(devicePixelRatio, 1800 / width, 1080 / height)
    const w = Math.round(width * pixel),
      h = Math.round(height * pixel)
    const scale = Math.min(w / 1550, h / 1000)
    if (
      c.canvas.width !== w ||
      c.canvas.height !== h ||
      m.engine.getRenderWidth() !== w ||
      m.engine.getRenderHeight() !== h
    ) {
      c.canvas.width = w
      c.canvas.height = h
      m.engine.setSize(w, h)
    }
    m.frame(0, 0, w / (scale * unit), tilt)
    this.time = this.still ? 0 : INTRO_SECONDS + elapsed
    m.coats.setFloat('time', this.time)
    for (const cat of this.actors) {
      m.puppets[cat].setEnabled(false)
      m.get('sleep' + cat).setEnabled(false)
    }
    this.actors.length = 0
    m.get('ghost').setEnabled(false)
    m.get('cell0').setEnabled(false)
    c.save()
    c.setTransform(scale, 0, 0, scale, w / 2, h / 2 - 500 * scale)
    this.scenery(w / scale, h / scale)
    if (elapsed < 0)
      this.teach(
        players[0].cat,
        players[1].cat,
        chapter,
        this.still ? [0.84, 0.56, 0.68, 0.52, 0.47, 0.8][chapter] : part,
        players.length === 2,
      )
    else this.race(group, elapsed, winner, runner)
    c.restore()
    m.scene.render()
  }
  private oval(x: number, y: number, w: number, h: number, color: string) {
    const c = this.c
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }
  private glow(x: number, y: number, r: number, color: string) {
    const c = this.c
    const gradient = c.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = gradient
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  private text(x: number, y: number, s: string, size: number, color = cream) {
    const c = this.c
    c.font = '900 ' + size + 'px Nunito, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = 7
    c.strokeStyle = '#101333'
    c.strokeText(s, x, y)
    c.fillStyle = color
    c.fillText(s, x, y)
  }
  private scenery(w: number, h: number) {
    const c = this.c,
      t = this.time
    const sky = c.createLinearGradient(0, 0, 0, 1000)
    sky.addColorStop(0, '#0a0d28')
    sky.addColorStop(0.5, '#293464')
    sky.addColorStop(0.61, '#5d497c')
    sky.addColorStop(0.62, '#302644')
    sky.addColorStop(0.72, '#333358')
    sky.addColorStop(0.88, '#10152f')
    sky.addColorStop(1, '#090d24')
    c.fillStyle = sky
    c.fillRect(-w / 2, 500 - h / 2, w, h)
    this.glow(0, 496, 530, '#38568eaa')
    for (let i = -2; i <= 2; i++) {
      const x = i * 355
      c.beginPath()
      c.arc(x, 376, 129, Math.PI, 2 * Math.PI)
      c.lineTo(x + 129, 610)
      c.lineTo(x - 129, 610)
      c.closePath()
      c.fillStyle = '#141f4b88'
      c.fill()
      c.strokeStyle = '#0c163877'
      c.lineWidth = 21
      c.stroke()
      c.lineWidth = 3
      c.strokeStyle = '#bfb0cf42'
      c.stroke()
      c.fillStyle = '#0b173b66'
      c.fillRect(x - 6, 251, 12, 359)
      c.fillRect(x - 129, 373, 258, 10)
      c.fillRect(x - 129, 498, 258, 9)
    }
    c.fillStyle = '#ddb47a66'
    c.fillRect(-w / 2, 612, w, 3)
    c.strokeStyle = '#868ccb30'
    c.lineWidth = 2
    for (let i = -12; i <= 12; i++) {
      c.beginPath()
      c.moveTo(i * 110, 628)
      c.lineTo(i * 290, 850)
      c.stroke()
    }
    for (const y of [650, 697, 764, 845]) c.fillRect(-w / 2, y, w, 1)
    for (let i = 0; i < 105; i++) {
      const x = Math.sin(i * 223.19) * w * 0.49,
        y = 205 + ((i * 197) % 408) + 8 * Math.sin(t + i)
      const r = (1.9 + 1.15 * Math.sin(i + t * 1.8)) * (i % 7 ? 1 : 1.9)
      this.oval(x, y, r, r * 0.82, i % 3 ? '#ffe0aa99' : '#b0daff88')
      if (i % 7 === 0) this.oval(x, y, 0.8, r * 2, gold)
    }
    // Gold ropes, scalloped velvet and a pair of hanging lanterns.
    for (const sign of [-1, 1]) {
      c.save()
      c.scale(sign, 1)
      const x = w / 2
      c.beginPath()
      c.moveTo(x, 500 - h / 2)
      c.lineTo(x - 275, 500 - h / 2)
      c.bezierCurveTo(x - 267, 160, x - 158, 411, x - 64, 538)
      c.quadraticCurveTo(x - 138, 656, x - 146, 809)
      c.lineTo(x, 806)
      c.fillStyle = '#371e42'
      c.fill()
      c.strokeStyle = '#c69769'
      c.lineWidth = 6
      c.stroke()
      c.fillStyle = '#160f30'
      c.fillRect(x - 42, 500 - h / 2, 42, h / 2 + 306)
      const lx = x - 184,
        ly = 340 + 7 * Math.cos(t * 1.7 + sign)
      c.fillStyle = '#d19b61'
      c.fillRect(lx - 1, 500 - h / 2, 2, h / 2 + ly - 500)
      this.glow(lx, ly, 108, '#ff9d5185')
      c.fillRect(lx - 23, ly - 37, 46, 74)
      c.fillStyle = '#ffe2a1'
      c.fillRect(lx - 17, ly - 29, 34, 58)
      this.oval(lx, ly - 37, 27, 8, gold)
      this.oval(lx, ly + 40, 10, 11, gold)
      c.restore()
    }
    const shade = c.createLinearGradient(0, 741, 0, 899)
    shade.addColorStop(0, '#080b2200')
    shade.addColorStop(1, '#080b22')
    c.fillStyle = shade
    c.fillRect(-w / 2, 741, w, h)
  }
  private cat(id: number, x: number, y: number, size: number, angle: number, run = 0, jump = 0, fear = 0) {
    const { m, time: t } = this
    this.actors.push(id)
    const root = m.puppets[id]
    const stride = Math.sin(t * 10 + id) * run
    this.oval(x, y, 109 * size, 22 * size, '#080c29a6')
    root.setEnabled(true)
    root.position.set(x / unit, height(y - jump - 8 * size * stride ** 2), 0)
    root.rotation.set(0.07 * run, angle, -0.03 * stride)
    root.scaling.setAll(size)
    const head = m.get('head' + id)
    head.rotation.set(0.045 * Math.cos(t * 3 + id), -angle * 0.25, 0.055 * Math.sin(t * 3 + id))
    const beat = t + id * 0.53
    const twitch = Math.max(0, Math.cos(beat * 2.24)) ** 12 * Math.cos(beat * 1.12)
    m.stageFace(
      id,
      this.still ? 0 : clamp(1 - Math.abs(((t + id * 0.29) % 3.2) - 0.9) * 10),
      -0.38 * angle,
      this.still ? 0 : 0.86 * twitch + 0.22 * stride,
      fear,
    )
    for (const side of [-1, 1]) {
      const paw = m.get('paw' + id + '_' + side)
      paw.rotation.set((side < 0 ? 0.16 : 0.58) * stride * side, 0, 0.08 * side * Math.sin(3 * t))
      const foot = m.get('foot' + id + '_' + side)
      foot.position.set(0, Math.max(0, side * Math.cos(t * 10 + id)) * run * 0.115, side * stride * 0.18)
      foot.rotation.x = 0.23 * side * stride
    }
  }
  private ghost(x: number, y: number, size: number, fear = 0, opacity = 1, attack = 0, turn = 0) {
    if (opacity <= 0) return
    const { m, time: t } = this
    const g = m.get('ghost')
    y += 11 * Math.sin(t * 2.6)
    g.setEnabled(true)
    g.position.set(x / unit, height(y) - 0.78, 0)
    g.scaling.setAll(size)
    g.rotation.set(0.12, turn - 0.1 * Math.sin(t * 2), 0.045 * Math.sin(t * 3))
    m.stageGhost(t, fear, opacity, attack)
    this.c.save()
    this.c.globalAlpha = opacity
    this.glow(x, y, 245 * size, '#5fffe853')
    this.c.restore()
  }
  private beam(cat: number, x: number, y: number, spread: number, power = 1) {
    const { m, c } = this
    const glass = m.lantern(cat)
    const sx = unit * glass.x,
      sy = 500 - unit * (glass.y * vertical + glass.z * tilt)
    c.save()
    c.translate(sx, sy)
    c.rotate(Math.atan2(y - sy, x - sx))
    const length = Math.hypot(x - sx, y - sy)
    const color = c.createLinearGradient(0, 0, length, 0)
    color.addColorStop(0, '#fffada')
    color.addColorStop(0.68, '#ffd6769a')
    color.addColorStop(1, '#ffca5f00')
    c.fillStyle = color
    // Feather the edges while keeping the bright core attached to the moving glass.
    c.globalAlpha = power * 0.16
    for (let i = 0; i < 9; i++) {
      const radius = spread * (0.6 + 0.08 * i)
      c.beginPath()
      c.moveTo(0, -9)
      c.lineTo(length, -radius)
      c.lineTo(length, radius)
      c.lineTo(0, 9)
      c.fill()
    }
    c.globalAlpha = power
    this.glow(0, 0, 100, '#ffd372a9')
    c.restore()
  }
  private stars(x: number, y: number, size: number) {
    const t = this.time
    for (let i = 0; i < 16; i++) {
      const age = (i * 0.17 + t * 0.72) % 1,
        a = i * 2.4
      const d = size * (0.7 + 0.7 * age)
      this.text(
        x + Math.cos(a) * d,
        y + Math.sin(a) * d * 0.86,
        '✦',
        8 + Math.sin(age * Math.PI) * 21,
        i % 3 ? gold : mint,
      )
    }
  }
  private sleeper(id: number, x: number) {
    this.actors.push(id)
    const bed = this.m.get('sleep' + id)
    bed.setEnabled(true)
    bed.position.set(x / unit, height(616), 0)
    bed.rotation.set(-0.6, 0.16, 0)
    bed.scaling.setAll(1.16)
    bed.scaling.y *= 1 + 0.026 * Math.sin(this.time * 3)
    this.text(x, 406 + Math.cos(this.time * 3) * 9, 'Z z z', 46, '#ffc6e3')
  }
  private teach(a: number, b: number, chapter: number, f: number, duel: boolean) {
    const { m, c, time: t } = this
    const x = -353
    let mark = 307
    const seconds = f * LESSON_SECONDS
    if (chapter === 0) {
      const walk = ease((f - 0.09) / 0.36)
      const aim = ease((f - 0.46) / 0.31)
      const pos = x - 225 * (1 - walk)
      const seen = ease((aim - 0.61) / 0.31)
      this.cat(a, pos, 735, 1.12, -1.02 + 0.26 * walk, this.still ? 0 : 0.72 * arc(walk))
      this.beam(a, 575, 750 - 325 * aim, 188)
      this.ghost(mark, 498, 1.07, seen * 0.6, seen)
      // Match the two thumb pads on the phone. Move first, then aim.
      const moving = f < 0.45
      const drag = moving ? arc(walk) : aim
      const cx = -54
      this.oval(cx, 334, 63, 63, '#10152fd9')
      c.strokeStyle = moving ? mint : gold
      c.lineWidth = 4
      c.beginPath()
      c.arc(cx, 334, 63, 0, Math.PI * 2)
      c.stroke()
      this.oval(cx + 34 * drag, 334 - (moving ? 0 : 15 * drag), 26, 26, moving ? mint : gold)
      this.text(cx, 241, moving ? 'Move' : 'Aim', 43, moving ? mint : gold)
    } else if (chapter === 1) {
      const gx = mark + 75 * Math.sin(f * Math.PI * 2)
      const gy = 498 - 33 * Math.sin(f * Math.PI * 3)
      const health = 1 - clamp((f - 0.12) / 0.67)
      const gone = ease((f - 0.79) / 0.12)
      this.cat(a, x, 735, 1.12, -0.76, 0, 38 * arc((f - 0.8) / 0.15))
      this.beam(a, gx + 267, gy - 60, 188)
      this.ghost(gx, gy, 1.07, 0.95, 1 - gone)
      this.stars(gx, gy, 151 - 32 * gone)
      const color = health < 0.25 ? '#ff8499' : mint
      this.text(
        mark,
        249,
        health ? Math.ceil(100 * health) + ' HP' : 'Cats win!',
        53,
        health ? color : gold,
      )
      c.fillStyle = '#0c112b'
      c.fillRect(mark - 113, 288, 226, 24)
      c.fillStyle = color
      c.fillRect(mark - 108, 293, 216 * health, 14)
    } else if (chapter === 2) {
      // Switch to the ghost player's view. The private map always shows the ghost.
      const dodge = ease((f - 0.32) / 0.28)
      const glide = ease((f - 0.6) / 0.34)
      const gx = mark + 82 * dodge - 320 * glide
      const gy = 480 + 188 * dodge
      this.cat(a, x, 735, 1.12, -0.76)
      this.beam(a, 601, 390 - 140 * dodge, 157)
      this.ghost(gx, gy, 1, 1 - dodge, 1, 0, -0.43 * arc(dodge) + 0.43 * arc(glide))
      this.text(
        212,
        270,
        dodge < 0.55 ? 'In the light!' : 'Safe in the dark',
        49,
        dodge < 0.55 ? gold : mint,
      )
    } else if (chapter === 3) {
      const sneak = ease((f - 0.04) / 0.25)
      const grab = ease((f - 0.45) / 0.095)
      const leap = arc((f - 0.45) / 0.095)
      const drop = ease((f - 0.63) / 0.085)
      const retreat = ease((f - 0.68) / 0.19)
      const gx = -440 + 477 * sneak + 56 * grab - 333 * retreat
      if (drop < 1) {
        this.cat(
          b,
          mark,
          735,
          1.06,
          -0.89 + 0.64 * grab,
          0,
          34 * arc((f - 0.51) / 0.11),
          sneak * (1 - drop),
        )
        m.puppets[b].scaling.y *= 1 - 0.4 * drop
        m.get('head' + b).rotation.x -= 0.37 * drop
        this.beam(b, 778, 545, 74, 1 - grab)
      } else this.sleeper(b, mark)
      this.ghost(gx, 494 - 94 * leap, 1.04, 0, 1, grab * (1 - drop), -0.49 * (1 - retreat))
      if (drop > 0) {
        this.text(gx, 289, '+1 bell', 53, gold)
        this.stars(mark, 570, 132 + 48 * retreat)
      } else {
        alertBadge(c, sneak < 0.45 ? 1 : sneak < 0.87 ? 3 : 5, mark, 279, 38)
        if (!grab) this.text(gx - 30, 290, sneak < 0.87 ? 'Get closer…' : 'Tap Pounce!', 45, mint)
      }
    } else if (chapter === 4) {
      if (duel) mark = 0
      const elapsed = seconds - (duel ? 0 : rescueStart)
      const progress = clamp(elapsed / REVIVE)
      const rise = ease((elapsed - REVIVE) / 0.33)
      if (!duel) {
        const turn = ease((seconds - 0.6) / 1.05)
        this.cat(a, x, 735, 1.1, -0.39 - turn * 0.37)
        this.beam(a, 536, 818 - 250 * turn - 70 * rise, 128)
      }
      this.oval(mark, 731, 162, 34, '#ff8fcd64')
      if (progress < 1) {
        this.sleeper(b, mark)
        this.text(mark, 262, elapsed < 0 ? 'Aim here' : Math.ceil(REVIVE - elapsed) + 's', 54, mint)
        c.fillStyle = '#101333'
        c.fillRect(mark - 117, 307, 234, 26)
        c.fillStyle = mint
        c.fillRect(mark - 111, 313, 222 * progress, 14)
      } else {
        this.cat(b, mark, 735, 1.04, 0.58, 0, 45 * arc((elapsed - REVIVE) / 0.68))
        m.puppets[b].scaling.y *= 0.6 + 0.4 * rise
        this.stars(mark, 552, 165)
        this.text(mark, 273, duel ? 'Awake!' : 'Thank you! ♥', 48, '#ffafce')
      }
    } else {
      const walk = ease((f - 0.09) / 0.56)
      const charge = ease(((f - refillStart) * LESSON_SECONDS) / REFILL)
      const pos = x + (mark - x) * walk
      this.glow(mark, 682, 235, '#50ffd382')
      c.strokeStyle = mint
      c.lineWidth = 10
      c.beginPath()
      c.ellipse(mark, 730, 189, 48, 0, 0, 2 * Math.PI)
      c.stroke()
      const pump = m.get('cell0')
      pump.setEnabled(true)
      pump.position.set((mark + 225) / unit, height(705), 0.6)
      pump.rotation.y = -0.18
      pump.scaling.setAll(1.15)
      if (charge === 1) this.stars(mark, 516, 154)
      this.text(mark + 225, 395, 'Oil pump', 42, mint)
      this.cat(a, pos, 735, 1.06, -1 + 0.78 * charge, this.still ? 0 : Math.sqrt(arc(walk)))
      this.beam(a, pos + 220 + 340 * charge, 598 - 100 * charge, 56 + 68 * charge, 0.38 + 0.62 * charge)
      this.oval(pos, 274, 142, 54, '#0b102bed')
      this.text(pos, 253, charge === 1 ? 'Full!' : charge ? 'Refilling' : 'Low oil', 32, cream)
      c.fillStyle = '#59415a'
      c.fillRect(pos - 90, 284, 180, 19)
      c.fillStyle = charge > 0.5 ? gold : '#ff8d78'
      c.fillRect(pos - 90, 284, 14 + 166 * charge, 19)
    }
    for (let i = 0; i < lessons.length; i++) {
      const left = (i - lessons.length / 2) * 113
      c.fillStyle = '#3b4267'
      c.fillRect(left, 960, 100, 6)
      c.fillStyle = gold
      c.fillRect(left, 960, i === chapter ? 100 * f : i < chapter ? 100 : 0, 6)
    }
  }
  private race(group: Player[], elapsed: number, winner: number, runner: number) {
    const n = group.length,
      t = this.time
    const finish = elapsed - runTime,
      win = ease(finish / 0.56)
    const spacing = Math.min(344, 1340 / n)
    const size = Math.min(0.84, spacing / 239)
    const xAt = (i: number) => {
      const arrive = this.still ? 1 : ease((elapsed - 0.085 * (n - 1 - i)) / 1.68)
      return (i - (n - 1) / 2) * spacing - (1 - arrive) * 1490
    }
    const chosen = xAt(winner)
    if (win > 0) {
      this.glow(chosen, 540, 340, '#ffe19c77')
      this.stars(chosen, 544, 202)
    }
    for (const [i, p] of group.entries()) {
      const selected = i === winner
      const x = xAt(i),
        hop = selected && !this.still ? arc(finish / 0.58) : 0
      const run = this.still ? 0 : 1 - ease((elapsed - 0.085 * (n - 1 - i) - 1.03) / 0.65)
      const s = size * (1 - (selected ? 0 : 0.23 * win))
      if (i === runner) this.oval(x, 696, s * 155, 32, gold)
      const look = this.still ? 0 : Math.tanh((i - pickAt(n, winner, elapsed)) * 0.6)
      this.cat(p.cat, x, 692, s, -1.17 * run + 0.32 * look * (1 - run), run, 48 * hop)
      this.m.get('head' + p.cat).rotation.x += (1 - run) * 0.15
      this.text(x, 757, cats[p.cat].name, Math.min(36, spacing * 0.176), i === runner ? gold : cream)
    }
    const track = (pickAt(n, winner, elapsed) - (n - 1) / 2) * spacing
    const gx = this.still
      ? finish < 0
        ? 0
        : chosen
      : n === 1
        ? 290 * Math.sin(t * 1.75) * (1 - ease((elapsed - 3.3) / 1.8))
        : track * ease(elapsed / 1.4)
    this.ghost(gx, 301 + 10 * Math.cos(t * 3) - 9 * arc(finish / 0.55), 0.55 + 0.055 * win)
  }
}
