import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import { layouts, type Layout } from './layout.ts'

// Project the actual Blender silhouettes onto the paving once when a hall
// is selected. This keeps the rails, treetops and pillars in the light map
// without rendering another camera on every phone frame.
export function castShadows(hall: Layout, models: Map<string, Mesh>, w: number, h: number) {
  const mask = document.createElement('canvas')
  mask.width = w
  mask.height = h
  const c = mask.getContext('2d')!
  c.setTransform(w / hall.width, 0, 0, h / hall.height, 0, 0)
  c.fillStyle = 'white'
  const structures =
    hall === layouts.bay
      ? ['bayTower', 'bayHouse', 'bayProps']
      : hall.ground
        ? ['waves', 'wildThing', 'poolDeck', 'slides', 'wheelStand', 'carousel']
        : [hall.width === 30 ? 'gallery' : 'grand']
  for (const key of structures) {
    const m = models.get(key)!
    const xyz = m.getVerticesData('position')!,
      indices = m.getIndices()!
    const points = new Float32Array(xyz.length)
    for (let i = 0; i < xyz.length; i += 3) {
      const z = xyz[i + 1]
      points[i] = xyz[i] + m.position.x - z * 0.45
      points[i + 1] = -xyz[i + 2] - m.position.z + z * 0.61
      points[i + 2] = z
    }
    c.beginPath()
    let triangles = 0
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3,
        b = indices[i + 1] * 3,
        d = indices[i + 2] * 3
      if (Math.max(points[a + 2], points[b + 2], points[d + 2]) < 0.31) continue
      // Use a consistent winding, so the two sides of a closed mesh add.
      const area =
        (points[b] - points[a]) * (points[d + 1] - points[a + 1]) -
        (points[d] - points[a]) * (points[b + 1] - points[a + 1])
      if (area < 0.0006) continue
      c.moveTo(points[a], points[a + 1])
      c.lineTo(points[b], points[b + 1])
      c.lineTo(points[d], points[d + 1])
      c.closePath()
      if (++triangles % 600 === 0) {
        c.fill()
        c.beginPath()
      }
    }
    c.fill()
  }
  const softened = document.createElement('canvas')
  softened.width = w
  softened.height = h
  const ctx = softened.getContext('2d')!
  ctx.filter = 'blur(2px)'
  ctx.drawImage(mask, 0, 0)
  return ctx.getImageData(0, 0, w, h).data
}
