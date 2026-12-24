import { chartLight } from './bay.ts'
import { pad, tower } from './beacon.ts'
import cats from './cats.json' with { type: 'json' }
import { alertBadge, goldPickup } from './lantern.ts'
import { TvLabels, locatePulse, ringColor } from './tracking.ts'
import { groundPath } from './contours.ts'
import { layouts, terrain } from './layout.ts'
import {
  ghostHealth,
  lampPower,
  lens,
  lightning,
  ray,
  shuttle,
  POUNCE,
  pounceTarget,
  GOLD_RADIUS,
  view,
  type Point,
  type Round,
} from './game.ts'

// Keep the backup TV view independent of Babylon and the downloaded meshes.
// Reuse the same small badges for the lobby, role reveal, map and recap.
function badge(cat: (typeof cats)[number]) {
  const lucky = cat.name === 'Lucky'
  const frisky = cat.name === 'Frisky'
  const pippin = cat.name === 'Pippin'
  const paint = lucky
    ? 'M26 33Q30 25 43 24L34 32ZM10 50L24 59L13 57ZM86 50L72 59L83 57ZM12 62L30 65L18 70ZM84 62L66 65L78 70Z'
    : frisky
      ? 'M50 24L62 24L84 13L84 46Q85 64 65 62Q45 59 50 24Z'
      : pippin
        ? 'M48 23L53 59Q70 62 75 74Q49 92 21 74Q26 62 43 59Z'
        : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <path fill="#${cat.fur}" stroke="${cat.ring}" stroke-width="5" stroke-linejoin="round"
      d="M10 46L9 10L34 24Q48 20 62 24L87 10L86 46C105 102 -9 102 10 46Z"/>
    ${paint ? `<path fill="#${cat.point}" d="${paint}"/>` : ''}
    <path fill="${paint ? '#ff9a9a' : '#' + cat.point}" d="M16 22L28 30L17 36ZM80 22L68 30L79 36Z"/>
    <g fill="#${cat.eyes}" stroke="#14132b" stroke-width="4">
      <circle cx="30" cy="51" r="10"/><circle cx="66" cy="51" r="10"/>
    </g>
    <path stroke="#14132b" stroke-width="6" stroke-linecap="round" d="M30 47v8M66 47v8"/>
    ${lucky ? '<path fill="#79514d" stroke="#251932" stroke-width="2" d="M18 51a12 12 0 0 1 24 0ZM54 51a12 12 0 0 1 24 0Z"/>' : ''}
    ${pippin ? '<path fill="none" stroke="#fff4e8" stroke-width="3" d="M21 36Q29 27 37 35M57 32Q64 38 74 35"/>' : ''}
    ${frisky ? '<path fill="#ff818c" stroke="#251932" stroke-width="2" d="M45 71Q57 65 59 77Q53 85 45 71Z"/>' : ''}
    <path fill="#ffaca3" stroke="#251932" stroke-width="2" d="M42 62h12l-6 7Z"/>
  </svg>`
  const img = new Image()
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  return img
}

export class TvMap {
  private icons = cats.map(badge)
  private labels = new TvLabels()
  hotspots: Point[] = []
  showSymbols = false
  photos = this.icons.map((img) => img.src)
  private c: CanvasRenderingContext2D
  private still = matchMedia('(prefers-reduced-motion: reduce)')
  constructor(canvas: HTMLCanvasElement, phone = false) {
    this.c = canvas.getContext('2d')!
    if (phone) {
      // Vite fingerprints the small renders exported by tests/cats.mjs.
      this.photos = cats.map((cat) => new URL(`./portraits/${cat.name}.webp`, import.meta.url).href)
    }
  }
  draw(
    raw: Round,
    replay = false,
    locators?: ReadonlyMap<number, number>,
    now = performance.now(),
    me = -1,
  ) {
    // The live TV always gets a filtered view. Only the ghost sees its own
    // position continuously during a hunt.
    const ghost = me >= 0 && me === raw.ghostId
    const r = replay ? raw : view(raw, ghost ? me : -1)
    const hall = layouts[r.variant],
      board = terrain(r)
    const c = this.c,
      canvas = c.canvas
    const width = Math.max(innerWidth, innerHeight)
    const w = Math.min(1600, width),
      h = Math.round((w * Math.min(innerWidth, innerHeight)) / width)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const scale = Math.min((w * (ghost ? 0.625 : 0.96)) / hall.width, (h * 0.81) / hall.height)
    const unit = Math.max(1, hall.height / 23)
    const mint = '#7bffe1',
      gold = '#ffd284'
    c.save()
    c.fillStyle = '#090d22'
    c.fillRect(0, 0, w, h)
    const left = (w - hall.width * scale) / 2,
      top = (h - hall.height * scale) / 2 + (ghost ? 0.05 * h : 0)
    if (ghost)
      this.hotspots = hall.targets.map((p) => ({
        x: ((left + p.x * scale) * width) / w,
        y: ((top + p.y * scale) * width) / w,
      }))
    const labels = this.labels
    c.translate(left, top)
    c.scale(scale, scale)
    c.lineJoin = 'round'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    function label(x: number, y: number, s: string, color: string) {
      c.font = '900 ' + 0.48 * unit + 'px Nunito, sans-serif'
      c.lineWidth = 0.12 * unit
      c.strokeStyle = '#060920'
      c.fillStyle = color
      c.strokeText(s, x, y)
      c.fillText(s, x, y)
      if (ghost) return
      const width = c.measureText(s).width * scale + 0.12 * unit * scale
      labels.signs.push({
        x: left + x * scale - width / 2,
        y: top + (y - 0.32 * unit) * scale,
        w: width,
        h: 0.64 * unit * scale,
      })
    }
    function disc(x: number, y: number, radius: number, color: string) {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, radius, 0, Math.PI * 2)
      c.fill()
    }
    const floor = board.ground ? groundPath(board.ground) : new Path2D()
    if (!board.ground) {
      floor.rect(0, 0, hall.width, hall.height)
      for (const [x, y, dx, dy] of board.walls) floor.rect(x - dx / 2, y - dy / 2, dx, dy)
    }
    c.fillStyle = r.dark ? '#111530' : board.ground ? '#244355' : '#292e53'
    c.fill(floor, 'evenodd')
    c.strokeStyle = r.dark ? '#34384e' : board.ground ? '#5bafa9' : '#84648a'
    c.lineWidth = 0.08
    c.stroke(floor)
    if (r.variant === 'bay') {
      chartLight(c, r)
      disc(tower.x, tower.y, 1.35, '#ba6847')
      disc(tower.x, tower.y, 0.79, gold)
      disc(pad.x, pad.y, 1, r.beacon ? '#79614c' : '#ffbe3f')
      label(pad.x, pad.y, r.beacon ? Math.ceil(r.beacon) + 's' : 'Light', '#171628')
    }
    if (!r.dark)
      for (const [x, y] of hall.lamps) {
        disc(x, y, 0.32, '#ffbb4b26')
        disc(x, y, 0.09, gold)
      }
    for (const i of hall.rails.keys()) {
      const p = shuttle(i, r.time, r.duration, hall)
      disc(p.x, p.y, 0.72, '#a37453')
      label(p.x, p.y, 'Ride', gold)
    }
    if (r.effect >= 0) {
      const p = hall.targets[r.effect]
      label(p.x, p.y, r.effect < 4 ? 'Haunted!' : 'Slam!', '#ff987c')
    }
    for (const i of r.active) {
      const p = hall.cells[i]
      disc(p.x, p.y, 1, '#3fc7a646')
      disc(p.x, p.y, 0.76, '#112840')
      label(p.x, p.y, 'Oil', mint)
    }
    if (!this.still.matches && r.flash) {
      c.globalAlpha = lightning(r.flash) * 0.26
      c.fillStyle = '#b2d7ff'
      c.fill(floor, 'evenodd')
      c.globalAlpha = 1
    }
    for (const k of r.keepers) {
      const strength = lampPower(k)
      if (!strength) continue
      const [range, half] = lens(k)
      const beam = c.createRadialGradient(k.x, k.y, 0, k.x, k.y, range)
      beam.addColorStop(0, '#fff5ce')
      beam.addColorStop(0.55, k.gold ? '#ffe94df0' : '#ffd587a8')
      beam.addColorStop(1, '#ffca6200')
      c.fillStyle = beam
      c.globalAlpha = strength
      c.beginPath()
      c.moveTo(k.x, k.y)
      for (let i = -16; i <= 16; i++) {
        const a = k.a + (half * i) / 16,
          d = ray(k, a, range, board)
        c.lineTo(k.x + Math.cos(a) * d, k.y + Math.sin(a) * d)
      }
      c.fill()
      c.globalAlpha = 1
    }
    if (r.drop) {
      disc(r.drop.x, r.drop.y, GOLD_RADIUS, '#ffba4899')
      goldPickup(c, r.drop.x, r.drop.y, 0.62 * unit, this.still.matches ? 0 : performance.now() / 1000)
    }
    for (const k of r.keepers) {
      if (!k.online) continue
      const icon = this.icons[k.cat],
        color = ringColor(k.cat)
      const s = 0.65 * unit
      const pulse = locatePulse(locators?.get(k.id), now, this.still.matches)
      if (pulse) {
        c.beginPath()
        c.arc(k.x, k.y, s + (0.4 + 0.6 * pulse) * unit, 0, Math.PI * 2)
        c.strokeStyle = color
        c.lineWidth = 0.14 * unit
        c.stroke()
      }
      disc(k.x, k.y, s + 0.15 * unit, color)
      disc(k.x, k.y, s, '#101330')
      if (icon.naturalWidth) c.drawImage(icon, k.x - s, k.y - s, 2 * s, 2 * s)
      if (!ghost && !replay && !k.down && !k.caught && k.fear) {
        const x = k.x + 0.84 * unit,
          a = 0.39 * unit
        this.labels.signs.push({
          x: left + (x - a) * scale,
          y: top + (k.y - a) * scale,
          w: 2 * a * scale,
          h: 2 * a * scale,
        })
        alertBadge(c, k.fear, x, k.y, a)
      }
    }
    if ((ghost || r.opacity) && r.ghost.x >= 0) {
      const { x, y } = r.ghost
      c.globalAlpha = ghost ? 1 : (r.opacity ?? 0)
      if (ghost) {
        c.beginPath()
        c.arc(x, y, POUNCE, 0, 2 * Math.PI)
        c.strokeStyle = r.lit ? '#ff9983' : pounceTarget(r) ? gold : '#7bffe179'
        c.lineWidth = 0.13 * unit
        c.stroke()
      }
      disc(x, y, 0.9 * unit, '#8bf9ed4a')
      disc(x, y, 0.55 * unit, mint)
      for (const side of [-1, 1]) disc(x + side * 0.2 * unit, y, 0.09 * unit, '#092741')
      if (!ghost) label(x, y - 0.88 * unit, r.lit ? ghostHealth(r) + ' HP' : 'Ghost', mint)
    }
    c.restore()
    if (ghost) return
    const anchors = r.keepers
      .filter((k) => k.online)
      .map((keeper) => ({ keeper, x: left + keeper.x * scale, y: top + keeper.y * scale }))
    labels.draw(c, anchors, scale * unit * 1.18, false, now, locators, this.showSymbols)
  }
}
