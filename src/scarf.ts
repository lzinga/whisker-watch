import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'

// A rolled neck band and two folded scarf ends, in the Blender rig's local
// coordinates. Leave the front open for each cat's own bell and embroidery.
export function scarf(hex: string, drop = 0, spread = 0) {
  const positions: number[] = [],
    indices: number[] = [],
    normals: number[] = [],
    colors: number[] = []
  const rgb = parseInt(hex, 16)
  const vertex = (x: number, y: number, z: number, tag: number) => {
    positions.push(x, y - drop * 0.6, z)
    colors.push((rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, tag / 255)
  }
  const stitch = (cols: number) => {
    const a = positions.length / 3 - 1
    indices.push(a - cols - 1, a - cols, a, a - cols - 1, a, a - 1)
  }
  const tau = Math.PI * 2
  const width = 0.385 + spread * 0.46
  for (let i = 0; i <= 32; i++) {
    const a = tau * ((i / 32) * 0.78 - 0.39)
    for (let j = 0; j <= 8; j++) {
      const b = (tau * j) / 8
      const roll = 0.083 * Math.cos(b)
      vertex(
        Math.sin(a) * (width + roll),
        0.684 + 0.092 * Math.sin(b) + 0.021 * Math.cos(a * 3),
        Math.cos(a) * (0.334 + roll),
        2,
      )
      if (i && j) stitch(9)
    }
  }
  // The ends turn away from the tail and the lantern. The shallow center
  // fold and notches at the tips stay legible in the overhead camera.
  for (const long of [true, false]) {
    const angle = long ? 0.46 : 1.09
    const dx = -Math.sin(angle),
      dz = Math.cos(angle)
    for (let i = 0; i <= 14; i++) {
      const t = i / 14
      for (let j = 0; j <= 6; j++) {
        const u = j / 3 - 1
        const length = t * (long ? 0.89 : 0.72) - (i === 14 ? 0.084 * (1 - Math.abs(u)) : 0)
        const cross = u * (long ? 0.164 : 0.132) * (0.7 + 0.3 * t)
        const x = -0.264 - spread * 0.4 + dx * length + dz * cross
        const z = 0.244 + dz * length - dx * cross
        const y =
          0.69 -
          0.19 * t +
          0.085 * Math.sin(t * tau + 0.3) -
          0.043 * u * u +
          (long ? 0.035 : -0.044) +
          u * t * 0.07
        vertex(x, y, z, 226)
        if (i && j) stitch(7)
      }
    }
  }
  VertexData.ComputeNormals(positions, indices, normals)
  const data = new VertexData()
  data.positions = positions
  data.normals = normals
  data.indices = indices
  data.colors = colors
  return data
}
