import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import { Vector4 } from '@babylonjs/core/Maths/math.vector'
import type { Round, Point } from './game.ts'
import { arc, tower, shining, pad, bearing, reach, cooldown, rotating, cottage } from './beacon.ts'
import { glow } from './lighting.ts'

import plan from './bay.json' with { type: 'json' }
const { boats } = plan
export class LanternBay {
  private meshes: Mesh[]
  private boats: Mesh[]
  private lens: Mesh
  private beam = new Vector4()
  constructor(models: Map<string, Mesh>) {
    this.meshes = Array.from(models.values()).filter((m) => m.name.startsWith('bay'))
    for (const m of this.meshes) m.position.set(plan.width / 2, 0, -plan.height / 2)
    this.boats = boats.map((_, i) => models.get('bayBoat' + i)!)
    this.lens = models.get('bayLens')!
    this.lens.position.set(tower.x, 3.76, -tower.y)
  }
  enable(active: boolean) {
    for (const m of this.meshes) m.setEnabled(active)
  }
  update(r: Round, t: number) {
    if (r.variant !== 'bay') return this.beam.set(0, 0, 0, 0)
    const a = bearing(r)
    this.lens.rotation.y = a
    this.boats.forEach((m, i) => {
      const [x, y, angle] = boats[i],
        phase = 1.24 * t + i * 1.84
      m.position.set(
        x + 0.13 * Math.cos(phase * 0.63),
        -1.48 + 0.073 * Math.sin(phase),
        -y + 0.086 * Math.sin(phase * 0.66),
      )
      m.rotation.set(
        0.087 * Math.sin(phase),
        angle + 0.049 * Math.sin(phase * 0.56),
        0.044 * Math.cos(phase),
      )
    })
    return this.beam.set(Math.cos(a), Math.sin(a), +shining(r), 1)
  }
}

// A short shaft hangs in the sea mist above the lit surfaces. The shader
// handles the distant end at ground level, so it follows the gameplay cone.
export function drawLight(
  c: CanvasRenderingContext2D,
  r: Round,
  px: (p: Point) => number,
  py: (p: Point, z?: number) => number,
  scale: number,
  label: (p: Point, text: string, color: string, z: number, size?: number) => void,
) {
  const a = bearing(r),
    on = shining(r),
    x = tower.x,
    y = tower.y
  const lens = { x: x + 1.48 * Math.cos(a), y: y + 1.48 * Math.sin(a) }
  const u = px(lens),
    v = py(lens, 3.76)
  const gold = '#ffdc88'
  c.save()
  c.globalCompositeOperation = 'lighter'
  if (!r.dark) {
    glow(c, u, v, (on ? 2.84 : 1.55) * scale, on ? '#ffcd60c5' : '#ffad4258')
    if (Math.sin(a) > -0.4) glow(c, u, v, 0.61 * scale, '#fff5b5c4')
  }
  if (on) {
    const [l, t, right, b] = cottage
    c.beginPath()
    c.rect(0, 0, c.canvas.width, c.canvas.height)
    c.rect(
      px({ x: l, y: t }),
      py({ x: l, y: t }),
      scale * (right - l),
      py({ x: l, y: b }) - py({ x: l, y: t }),
    )
    c.clip('evenodd')
    const end = (angle: number) => ({ x: x + reach * Math.cos(angle), y: y + reach * Math.sin(angle) })
    const wash = c.createLinearGradient(u, v, px(end(a)), py(end(a)))
    wash.addColorStop(0, '#ffdc895b')
    wash.addColorStop(0.24, '#ffdb7336')
    wash.addColorStop(0.52, '#f5d38900')
    c.fillStyle = wash
    for (const width of [arc, arc * 0.71]) {
      c.beginPath()
      c.arc(u, v, 0.31 * scale, a + Math.PI / 2, a + (3 * Math.PI) / 2)
      for (const side of [-1, 1]) {
        const p = end(a + side * width)
        c.lineTo(px(p), py(p))
      }
      c.closePath()
      c.fill()
    }
  }
  if (!r.beacon && !r.dark) glow(c, px(pad), py(pad), 1.66 * scale, '#ffc13d72')
  c.restore()
  const status = r.dark
    ? 'Lights out'
    : rotating(r)
      ? 'Sweep ' + Math.ceil(r.beacon - cooldown) + 's'
      : r.beacon
        ? 'Ready in ' + Math.ceil(r.beacon) + 's'
        : 'Light beacon'
  label(pad, status, gold, -1.64, 0.42)
}

export function chartLight(c: CanvasRenderingContext2D, r: Round) {
  if (!shining(r)) return
  const a = bearing(r),
    [l, t, right, b] = cottage
  c.save()
  c.beginPath()
  c.rect(0, 0, plan.width, plan.height)
  c.rect(l, t, right - l, b - t)
  c.clip('evenodd')
  c.beginPath()
  c.moveTo(tower.x, tower.y)
  c.arc(tower.x, tower.y, reach, a - arc, a + arc)
  c.fillStyle = '#ffdf785c'
  c.fill()
  c.restore()
}
