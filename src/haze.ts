import { glow } from './lighting.ts'
import type { NightPark } from './park.ts'
import { layouts, type Layout } from './layout.ts'
import type { Point } from './game.ts'

// Atmospheric detail lives in world coordinates, projected by the same camera
// as the 3D geometry. The overlay is drawn before player names and objectives.
export function atmospherePass(
  c: CanvasRenderingContext2D,
  hall: Layout,
  rides: NightPark,
  px: (p: Point) => number,
  py: (p: Point, z?: number) => number,
  scale: number,
  t: number,
  power: number,
  economy: boolean,
) {
  if (hall === layouts.bay) return
  const { width: w, height: h } = c.canvas
  const halo = (x: number, y: number, z: number, r: number, color: string) => {
    const u = px({ x, y }),
      v = py({ x, y }, z),
      size = r * scale
    if (u < -size || v < -size || u > w + size || v > h + size) return
    glow(c, u, v, size, color)
  }
  c.save()
  c.globalAlpha = power
  if (!hall.ground) {
    c.beginPath()
    c.rect(px({ x: 0.14, y: 0 }), 0, (hall.width - 0.28) * scale, h)
    c.clip()
    for (let x = 1; x < hall.width; x += 2) {
      const start = { x, y: 0.22 },
        u = px(start),
        v = py(start, 1.3)
      if (u < -scale || u > w + scale * 7 || v > h || v < -scale * 11) continue
      const fade = 0.52 + 0.43 * Math.cos(x * 1.047 - 3 + 0.16 * Math.sin(0.42 * t))
      c.globalAlpha = fade * power
      halo(x, 0.2, 1.25, 1.72, '#64c6ff74')
      if (economy) continue
      if (x <= 1) continue
      for (const m of [-0.392, 0, 0.392]) {
        const end = { x: x - 4.55 + m * 1.6, y: 10.1 }
        const y = py(end)
        const ray = c.createLinearGradient(u, v, u, y)
        ray.addColorStop(0, '#97edff43')
        ray.addColorStop(0.27, '#78bbff1b')
        ray.addColorStop(1, '#6bbaff00')
        c.fillStyle = ray
        c.beginPath()
        c.moveTo(u + (m - 0.16) * scale, v)
        c.lineTo(u + (m + 0.16) * scale, v)
        c.lineTo(px(end) + scale * 0.36, y)
        c.lineTo(px(end) - scale * 0.36, y)
        c.fill()
      }
    }
    c.globalAlpha = power
    for (const [i, p] of hall.exhibits.entries()) {
      if (i === 2) halo(p.x, p.y, 1.88, 1.1, '#ffbe5785')
      else if (i === 1) {
        halo(p.x - 1.68, p.y, 1.55, 0.94, '#b782ff86')
        halo(p.x + 1.68, p.y, 1.55, 0.94, '#ffc3538c')
      } else halo(p.x, p.y, 1.54, 2.54, '#6bcbff24')
    }
  } else {
    for (const [i, m] of rides.cabins.entries()) {
      const { x, y, z } = m.position
      const f = 0.65 + 0.32 * Math.sin(i * 0.524 - t * 1.27)
      c.globalAlpha = power * f
      halo(x, -z, y, 0.95, i % 2 ? '#ff5eae92' : '#40efff98')
      halo(x, -z, y, 0.19, '#fffbdacc')
    }
    const head = rides.train[0].position
    c.globalAlpha = power
    halo(head.x, -head.z, head.y + 0.17, 0.94, '#ffb03197')
    halo(12.26, 10.56, 0.72, 1.62, '#ffb9313a')
    for (let j = 0; j < 5; j++) halo(33.49 + j * 1.5, 4.94, 0.47, 1.24, '#36faff59')
    if (!economy) {
      // Small banks of cool mist over open water. Keep the paths clear.
      c.save()
      c.scale(1, 0.3)
      for (let i = 0; i < 16; i++) {
        const p = {
          x: (i % 8) * 7 + 1.8 * Math.sin(0.15 * t + i),
          y: (i < 8 ? -0.82 : 31.3) + 0.56 * Math.sin(i + t * 0.31),
        }
        const u = px(p),
          v = py(p)
        if (u < -8 * scale || u > w + 8 * scale || v < -2.4 * scale || v > h + 2.4 * scale) continue
        glow(c, u, v / 0.3, scale * 7.7, '#74abd625')
      }
      c.restore()
      // The colored bulbs sit along the sag of each existing catenary.
      hall.lamps.forEach(([x, y], j) => {
        const [a, b] = hall.lamps[(j + 1) % hall.lamps.length]
        if (Math.hypot(a - x, b - y) >= 6.33 || [6, 12, 14].includes(j)) return
        for (let k = 1; k <= 6; k++) {
          const f = k / 7
          c.globalAlpha = power * (0.71 + 0.26 * Math.cos(t * 2 - k * 0.62))
          halo(
            x + (a - x) * f,
            y + (b - y) * f,
            1.5 - 0.26 * Math.sin(Math.PI * f),
            0.41,
            ['#ffe08295', '#ff5c93a6', '#54f8f7ac'][k % 3],
          )
        }
      })
    }
  }
  if (!economy && power > 0) {
    const count = hall.ground ? 52 : 31
    for (let i = 0; i < count; i++) {
      const home = hall.ground ? hall.walls[7 + ((i * 7) % (hall.walls.length - 7))] : hall.walls[i % 4]
      const x = home[0] + 1.58 * Math.cos(i * 8.21 + t * 0.32),
        y = home[1] + 1.3 * Math.sin(i * 6.66 + t * 0.24)
      const z = 0.88 + 0.38 * Math.sin(i + t * 0.65),
        f = 0.5 + 0.5 * Math.cos(1.24 * t + 3.7 * i)
      c.globalAlpha = f * power
      halo(x, y, z, 0.27, hall.ground ? '#a8ff7f89' : '#ffc1545b')
      halo(x, y, z, Math.max(0.058, 2.2 / scale), '#fffbbad6')
    }
  }
  c.restore()
}
