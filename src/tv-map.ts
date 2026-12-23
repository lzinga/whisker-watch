import cats from './cats.json' with { type: 'json' }
import { groundPath } from './contours.ts'
import { layouts, terrain } from './layout.ts'
import { lampPower, lens, lightning, ray, shuttle, view, type Round } from './game.ts'

// Keep the backup TV view independent of Babylon and the downloaded meshes.
// Reuse the same small badges for the lobby, role reveal, map and recap.
function badge(cat: (typeof cats)[number]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
    <path fill="#${cat.fur}" stroke="${cat.ring}" stroke-width="5" stroke-linejoin="round"
      d="M10 46L9 10L34 24Q48 20 62 24L87 10L86 46C105 102 -9 102 10 46Z"/>
    <path fill="#${cat.point}" d="M16 22L28 30L17 36ZM80 22L68 30L79 36Z"/>
    <g fill="#${cat.eyes}" stroke="#14132b" stroke-width="4">
      <circle cx="30" cy="51" r="10"/><circle cx="66" cy="51" r="10"/>
    </g>
    <path stroke="#14132b" stroke-width="6" stroke-linecap="round" d="M30 47v8M66 47v8"/>
    <path fill="#ffaca3" stroke="#251932" stroke-width="2" d="M42 62h12l-6 7Z"/>
  </svg>`
  const img = new Image()
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  return img
}

export class TvMap {
  private icons = cats.map(badge)
  photos = this.icons.map((img) => img.src)
  private c: CanvasRenderingContext2D
  private still = matchMedia('(prefers-reduced-motion: reduce)')
  constructor(canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!
  }
  draw(raw: Round, replay = false) {
    // Only a finished round's replay may show the ghost's entire path.
    const r = replay ? raw : view(raw, -1)
    const hall = layouts[r.variant],
      board = terrain(r)
    const c = this.c,
      canvas = c.canvas
    const w = Math.min(1600, innerWidth),
      h = Math.round((w * innerHeight) / innerWidth)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const scale = Math.min((w * 0.96) / hall.width, (h * 0.81) / hall.height)
    const unit = Math.max(1, hall.height / 23)
    const mint = '#7bffe1',
      gold = '#ffd284'
    c.save()
    c.fillStyle = '#090d22'
    c.fillRect(0, 0, w, h)
    c.translate((w - hall.width * scale) / 2, (h - hall.height * scale) / 2)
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
      beam.addColorStop(0.55, '#ffd587a8')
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
    for (const k of r.keepers) {
      if (!k.online) continue
      const icon = this.icons[k.cat],
        cat = cats[k.cat]
      const s = 0.65 * unit
      disc(k.x, k.y, s, '#101330')
      if (icon.naturalWidth) c.drawImage(icon, k.x - s, k.y - s, 2 * s, 2 * s)
      const name = k.caught ? 'Help!' : k.down ? 'Zzz' : k.fear >= 4 ? '!' : cat.name
      label(k.x, k.y - 0.84 * unit, name, k.caught ? '#ff9789' : cat.ring)
    }
    if (r.opacity && r.ghost.x >= 0) {
      const { x, y } = r.ghost
      c.globalAlpha = r.opacity
      disc(x, y, 0.9 * unit, '#8bf9ed4a')
      disc(x, y, 0.55 * unit, mint)
      for (const side of [-1, 1]) disc(x + side * 0.2 * unit, y, 0.09 * unit, '#092741')
      label(x, y - 0.88 * unit, r.lit ? 'Lit!' : 'Ghost', mint)
    }
    c.restore()
  }
}
