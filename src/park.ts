import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { Round } from './game.ts'
import track from './coaster.json' with { type: 'json' }
import { layouts } from './layout.ts'

// The frames are exported by Blender together with the two rails. Transform the
// forward, up and lateral axes into the same coordinates as the rendered mesh.
const axis = (row: number[], i: number) => new Vector3(row[i], row[i + 2], -row[i + 1])
let duration = 0
const frames = track.map((row, i) => {
  const p = axis(row, 1),
    direction = axis(row, 4)
  const rotation = Quaternion.RotationQuaternionFromAxis(direction, axis(row, 7), axis(row, 10).scale(-1))
  const lift = p.z > -5.4 && direction.x < 0
  const speed = lift ? 3.4 : Math.sqrt(2 * 8.2 * (6.85 - p.y))
  if (i) duration += (row[0] - track[i - 1][0]) / speed
  return { distance: row[0], time: duration, p, rotation }
})
const length = frames.at(-1)!.distance
function interval(key: 'distance' | 'time', value: number) {
  let a = 0,
    b = frames.length - 1
  while (b - a > 1) {
    const mid = (a + b) >> 1
    if (frames[mid][key] <= value) a = mid
    else b = mid
  }
  const left = frames[a],
    right = frames[b]
  return { left, right, mix: (value - left[key]) / (right[key] - left[key]) }
}

export class NightPark {
  pieces: Mesh[]
  train: Mesh[]
  cabins: Mesh[]
  floats: Mesh[]
  private get: (name: string) => Mesh
  constructor(models: Map<string, Mesh>) {
    const get = (name: string) => models.get(name)!
    this.get = get
    const centered = ['waves', 'wildThing', 'poolDeck', 'slides', 'wheelStand', 'surf', 'lake'].map(get)
    for (const mesh of centered) mesh.position.set(layouts.waves.width / 2, 0, -layouts.waves.height / 2)
    const [cx, cy] = layouts.waves.walls[6]
    get('carousel').position.set(cx, 0, -cy)
    this.cabins = Array.from({ length: 12 }, (_, i) => get('cabin' + i))
    this.floats = Array.from({ length: 3 }, (_, i) => get('float' + i))
    this.train = Array.from({ length: 7 }, (_, i) => {
      const mesh = i === 0 ? get('train') : get('train').clone('car' + i, null)
      mesh.rotationQuaternion = Quaternion.Identity()
      return mesh
    })
    this.pieces = [
      ...centered,
      get('ferris'),
      get('carousel'),
      ...this.cabins,
      ...this.floats,
      ...this.train,
    ]
    this.enable(false)
  }
  enable(on: boolean) {
    for (const m of this.pieces) m.setEnabled(on)
  }
  update(r: Round, time: number, gentle: boolean) {
    // A haunting briefly rocks just the targeted attraction. End poses rejoin
    // the regular cycle without accumulating any drift between clients.
    const twitch = gentle ? 0 : Math.sin(12 * r.effectTime) * Math.sin((Math.PI * r.effectTime) / 2.6)
    const a = time * 0.28 + (r.effect === 2 ? twitch * 0.117 : 0)
    const { x, y } = layouts.waves.exhibits[2]
    const wheel = this.get('ferris')
    wheel.position.set(x, 3.28, -y - 0.8)
    wheel.rotation.z = a
    this.cabins.forEach((m, i) => {
      const angle = a + (i * Math.PI) / 6
      m.position.set(x + 2.61 * Math.cos(angle), 3.28 + 2.61 * Math.sin(angle), -y - 0.8)
      m.rotation.z = 0.056 * Math.sin(angle) + (r.effect === 2 ? twitch * 0.3 : 0)
    })
    this.get('carousel').rotation.y = time * 0.46
    this.get('slides').position.x = 24 + (r.effect === 3 ? twitch * 0.115 : 0)
    this.get('wildThing').position.y = r.effect === 0 ? Math.abs(twitch) * 0.12 : 0
    const { left, right, mix } = interval('time', (time + 1.03) % duration)
    const head = left.distance + (right.distance - left.distance) * mix
    this.train.forEach((m, i) => {
      const { left: l, right: h, mix: k } = interval('distance', (head - 0.73 * i + length) % length)
      Vector3.LerpToRef(l.p, h.p, k, m.position)
      m.position.y += this.get('wildThing').position.y
      Quaternion.SlerpToRef(l.rotation, h.rotation, k, m.rotationQuaternion!)
    })
    this.floats.forEach((m, i) => {
      const x = [34, 37.92, 36.47][i],
        y = [8.2, 7.4, 9.62][i]
      const phase = y * 3.5 - time * 3.8 + 0.33 * Math.sin(x * 2 + time)
      const swell = Math.sin(phase)
      m.position.set(
        x + 0.16 * Math.sin(time * 0.8 + i),
        0.496 + 0.077 * swell + (r.effect === 1 ? 0.1 * Math.abs(twitch) : 0),
        -y - 0.076 * Math.cos(phase),
      )
      m.rotation.x = 0.16 * Math.cos(phase)
      m.rotation.z = 0.09 * Math.sin(time + i)
      m.rotation.y = time * 0.27
    })
  }
}
