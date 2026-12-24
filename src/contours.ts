// Both play and rendering consume the curves exported by models/landscape.py.
import source from './landscape.json' with { type: 'json' }

export function compile(points: number[][]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const edges = points.map(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length],
      dx = u - x,
      dy = v - y
    return { x, y, u, v, dx, dy, inv: 1 / (dx * dx + dy * dy) }
  })
  return {
    edges,
    points,
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  }
}
type Loop = ReturnType<typeof compile>
export type Ground = { shore: Loop; islands: Loop[] }
export const coast: Ground = { shore: compile(source.shore), islands: source.islands.map(compile) }
export function withGate(g: Ground, [x, y, w, h]: number[]): Ground {
  const gate = compile([
    [x - w / 2, y - h / 2],
    [x + w / 2, y - h / 2],
    [x + w / 2, y + h / 2],
    [x - w / 2, y + h / 2],
  ])
  return { ...g, islands: [...g.islands, gate] }
}
export const routes = source.tracks.map((points) => {
  let length = 0
  const segments = points.slice(1).map(([u, v], i) => {
    const [x, y] = points[i],
      dx = u - x,
      dy = v - y,
      len = Math.hypot(dx, dy)
    length += len
    return { x, y, dx, dy, len, end: length }
  })
  return { segments, length }
})
function outside(g: Loop, x: number, y: number, r: number) {
  return x < g.x0 - r || x > g.x1 + r || y < g.y0 - r || y > g.y1 + r
}
// Even-odd containment plus distance to the nearest edge. The same radius
// expands an island and shrinks the playable shoreline.
function overlaps(loop: Loop, x: number, y: number, r: number, shore = false) {
  if (outside(loop, x, y, r)) return shore
  let inside = false
  for (const e of loop.edges) {
    if (e.y > y !== e.v > y && x < e.x + ((y - e.y) * e.dx) / e.dy) inside = !inside
    if ((e.y < y - r && e.v < y - r) || (e.y > y + r && e.v > y + r)) continue
    const u = x - e.x,
      v = y - e.y
    const t = Math.min(1, Math.max(0, (u * e.dx + v * e.dy) * e.inv))
    const a = u - t * e.dx,
      b = v - t * e.dy
    if (a * a + b * b < r * r) return true
  }
  return inside !== shore
}
export const nearby = (loop: Loop, x: number, y: number, r: number) => overlaps(loop, x, y, r)
export const onLand = (g: Ground, x: number, y: number, r: number) => !overlaps(g.shore, x, y, r, true)
export function blocker(g: Ground, x: number, y: number, r: number) {
  if (!onLand(g, x, y, r)) return g.shore
  for (const s of g.islands) if (overlaps(s, x, y, r)) return s
}
// Keep the tangential part of a thumbstick movement along the bank. Testing
// the candidate again prevents sliding into a different obstacle at a corner.
export function glide(g: Ground, p: { x: number; y: number }, dx: number, dy: number) {
  if (!dx && !dy) return
  const wall = blocker(g, p.x + dx, p.y + dy, 0.2)
  if (wall) {
    let d = Infinity,
      ax = 0,
      ay = 0
    for (const e of wall.edges) {
      const x = p.x - e.x,
        y = p.y - e.y
      const t = Math.min(1, Math.max(0, (x * e.dx + y * e.dy) * e.inv))
      const u = x - t * e.dx,
        v = y - t * e.dy
      if (u * u + v * v < d) {
        d = u * u + v * v
        ax = u
        ay = v
      }
    }
    if (d < 1e-9) return
    const k = (dx * ax + dy * ay) / d
    dx -= k * ax
    dy -= k * ay
    if (blocker(g, p.x + dx, p.y + dy, 0.2)) return
  }
  p.x += dx
  p.y += dy
}
function clip(loop: Loop, x: number, y: number, dx: number, dy: number, hit: number) {
  const x2 = x + dx * hit,
    y2 = y + dy * hit
  if (
    Math.min(x, x2) > loop.x1 ||
    Math.max(x, x2) < loop.x0 ||
    Math.min(y, y2) > loop.y1 ||
    Math.max(y, y2) < loop.y0
  )
    return hit
  for (const e of loop.edges) {
    const det = dx * e.dy - dy * e.dx
    if (Math.abs(det) < 1e-10) continue
    const a = e.x - x,
      b = e.y - y,
      t = (a * e.dy - b * e.dx) / det
    if (t < 0 || t >= hit) continue
    const u = (a * dy - b * dx) / det
    if (u >= -1e-8 && u <= 1.00000001) hit = t
  }
  return hit
}
export function sight(g: Ground, x: number, y: number, dx: number, dy: number, range: number) {
  let hit = clip(g.shore, x, y, dx, dy, range)
  for (const loop of g.islands) hit = clip(loop, x, y, dx, dy, hit)
  return hit
}
export function groundPath(g: Ground) {
  const mask = new Path2D()
  for (const loop of [g.shore, ...g.islands]) {
    mask.moveTo(...(loop.points[0] as [number, number]))
    for (const [x, y] of loop.points.slice(1)) mask.lineTo(x, y)
    mask.closePath()
  }
  return mask
}
