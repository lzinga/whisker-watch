import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { Camera } from '@babylonjs/core/Cameras/camera'
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector'
import { Color4 } from '@babylonjs/core/Maths/math.color'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import { atmospherePass } from './haze.ts'
import { coatVertex, coatFragment, paintCoat } from './velvet.ts'
import { Lighting, glow, vertexSource, fragmentSource, beamEnd } from './lighting.ts'
import { Expression } from './expression.ts'
import { SpiritMotion, spiritVertex, spiritFragment } from './spirit.ts'
import { scarf } from './scarf.ts'
import { FloorRings } from './rings.ts'
import { alertBadge, goldPickup, warning } from './lantern.ts'
import { TvLabels, locatePulse, ringColor } from './tracking.ts'
import { intervals } from './feedback.ts'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { groundPath } from './contours.ts'
import { LanternBay, drawLight, chartLight } from './bay.ts'
import { pad } from './beacon.ts'
import { NightPark } from './park.ts'
import { downloadPack } from './packs.ts'
import { floorTilt, layouts } from './layout.ts'
import {
  shuttle,
  onShuttle,
  distance,
  view,
  lightning,
  POUNCE,
  CAPACITY,
  REVIVE,
  REFILL,
  lampOn,
  lampPower,
  ghostHealth,
  GOLD_RADIUS,
  GOLD_TIME,
  rescueTarget,
} from './game.ts'
import type { Actor, Point, Round } from './game.ts'
import type { ReplayFrame } from './replay.ts'
import cats from './cats.json'

const TAU = Math.PI * 2
function ease(v: number) {
  const x = clamp(v, 0, 1)
  return x * x * (3 - 2 * x)
}
const gentle = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (v: number, l: number, h: number) => Math.max(l, Math.min(v, h))

function replayTrails(
  c: CanvasRenderingContext2D,
  { round, history }: ReplayFrame,
  px: (p: Point) => number,
  py: (p: Point) => number,
  pixel: number,
) {
  c.save()
  c.lineWidth = 2.3 * pixel
  c.lineCap = 'round'
  for (const actor of [...round.keepers, round.ghost]) {
    const ghost = actor === round.ghost
    c.strokeStyle = ghost ? '#87fff1' : cats[actor.cat].ring
    let newer = actor
    for (let i = history.length - 1; i >= 0; i--) {
      const frame = history[i]
      const age = frame.time - round.time
      if (age > 3.2) break
      const past = ghost ? frame.ghost : frame.keepers.find((k) => k.id === actor.id)
      if (!past || !past.online || past.cat !== actor.cat || !newer.online) break
      const d = distance(newer, past)
      if (d > 0.005 && d < 0.95 && !past.down && !newer.down) {
        c.globalAlpha = 0.44 * (1 - age / 3.2)
        c.beginPath()
        c.moveTo(px(past), py(past))
        c.lineTo(px(newer), py(newer))
        c.stroke()
      }
      newer = past
    }
  }
  c.restore()
}

export function radar(canvas: HTMLCanvasElement, r: Round, me: number) {
  const hall = layouts[r.variant],
    { cells: stations, targets } = hall
  const sx = 30 / hall.width,
    sy = 20 / hall.height
  const c = canvas.getContext('2d')!
  c.setTransform(8, 0, 0, 8, 0, 0)
  c.clearRect(0, 0, 30, 20)
  c.fillStyle = '#485476'
  if (hall.ground) {
    c.save()
    c.scale(sx, sy)
    c.fillStyle = '#315572'
    c.fillRect(0, 0, hall.width, hall.height)
    c.fillStyle = '#131f37'
    c.fill(groundPath(hall.ground), 'evenodd')
    if (r.variant === 'bay') {
      chartLight(c, r)
      c.fillStyle = '#ffd469'
      c.beginPath()
      c.arc(pad.x, pad.y, 0.93, 0, TAU)
      c.fill()
    }
    c.restore()
  } else
    for (const [x, y, w, d] of hall.walls) c.fillRect((x - w / 2) * sx, (y - d / 2) * sy, w * sx, d * sy)
  for (const i of r.active) {
    const s = stations[i]
    c.fillStyle = '#87ffda'
    c.beginPath()
    const x = s.x * sx,
      y = s.y * sy
    c.moveTo(x, y - 1.36)
    c.bezierCurveTo(x + 0.32, y - 0.7, x + 0.93, y - 0.2, x + 0.93, y + 0.22)
    c.arc(x, y + 0.22, 0.93, 0, Math.PI)
    c.bezierCurveTo(x - 0.93, y - 0.2, x - 0.32, y - 0.7, x, y - 1.36)
    c.fill()
  }
  if (r.effect >= 4) {
    const p = targets[r.effect]
    c.fillStyle = '#ff946c'
    c.fillRect(p.x * sx - 0.3, p.y * sy - 1.1, 0.6, 2.2)
  }
  for (const p of me === r.ghostId ? [...r.keepers, r.ghost] : r.keepers) {
    if (!p.online) continue
    c.save()
    c.translate(clamp(p.x * sx, 1.55, 28.45), clamp(p.y * sy, 1.55, 18.45))
    c.fillStyle = p.down ? '#ffa4bb' : p === r.ghost ? '#74ffe9' : cats[p.cat].ring
    c.beginPath()
    if (p.id === me) {
      c.rotate(p.a)
      c.moveTo(1.7, 0)
      c.lineTo(-1.3, -1.3)
      c.lineTo(-0.81, 0)
      c.lineTo(-1.3, 1.3)
      c.closePath()
      c.strokeStyle = 'white'
      c.lineWidth = 0.44
      c.stroke()
    } else c.arc(0, 0, 0.8, 0, TAU)
    c.fill()
    c.restore()
  }
}
export class Museum {
  engine: Engine
  scene: Scene
  camera: FreeCamera
  art: ShaderMaterial
  coats: ShaderMaterial
  building: ShaderMaterial
  water: ShaderMaterial
  bay!: LanternBay
  park!: NightPark
  models = new Map<string, Mesh>()
  puppets: TransformNode[] = []
  photos: string[] = []
  light: Lighting
  private glass: Vector3[] = []
  private asleepAt = new Map<number, number>()
  private faces = new Map(cats.map((_, i) => ['head' + i, new Expression()] as const))
  private tails = new Map(cats.map((_, i) => ['body' + i, this.faces.get('head' + i)!] as const))
  private pupils = new Map<string, [number, number, number]>()
  spirit: ShaderMaterial
  private spiritMotion = new SpiritMotion()
  private rings: FloorRings
  private labels = new TvLabels()
  private hands: Mesh[] = []
  ctx: CanvasRenderingContext2D
  serial = -1
  previous = 0
  power = 1
  anchor?: { x: number; y: number; width: number; mode: number }
  low = false
  showSymbols = false
  slowFrames = 0
  stalledFrames = 0
  downsample = false
  lastRadar = 0
  lastPulse = 0
  radarCanvas?: HTMLCanvasElement
  constructor(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.engine = new Engine(
      canvas,
      true,
      { alpha: true, stencil: false, preserveDrawingBuffer: false },
      false,
    )
    this.scene = new Scene(this.engine)
    this.rings = new FloorRings(this.scene)
    this.scene.clearColor = new Color4(0, 0, 0, 0)
    this.camera = new FreeCamera('lens', new Vector3(0, 0, -12), this.scene)
    this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA
    this.ctx = overlay.getContext('2d')!
    this.light = new Lighting(this.scene, this.models)
    this.spirit = this.shader('mist', 2)
    // Blender's outward faces have the opposite winding to Babylon's default.
    this.spirit.backFaceCulling = true
    this.spirit.cullBackFaces = false
    this.spirit.needDepthPrePass = true
    this.water = this.shader('waves', 3)
    this.building = this.shader('stone', 1)
    this.art = this.shader('props', 0)
    this.coats = this.shader('kitten', -1)
    // The heads and tails share one material. Bind the pose for this particular
    // mesh on every draw, including when two cats stand side by side.
    this.coats.onBindObservable.add((mesh) => {
      const pose = this.faces.get(mesh.name)
      const effect = mesh.subMeshes[0]?.effect ?? this.coats.getEffect()
      const tail = this.tails.get(mesh.name)
      if (tail) effect.setFloat4('expression', tail.puff, 0, 0, 0)
      else if (pose) {
        effect.setFloat3('pupil', ...this.pupils.get(mesh.name)!)
        effect.setFloat4(
          'expression',
          Math.min(1, Math.max(pose.leap, pose.fear + pose.surprise * 0.88)),
          pose.gaze,
          pose.blink,
          pose.twitch,
        )
      } else effect.setFloat4('expression', -1, 0, 0, 0)
    })
    this.coats.setFloats(
      'burning',
      cats.map(() => 1),
    )
  }
  shader(name: string, hall: number) {
    const m = new ShaderMaterial(
      name,
      this.scene,
      hall === -1
        ? { vertexSource: coatVertex, fragmentSource: coatFragment }
        : hall === 2
          ? { vertexSource: spiritVertex, fragmentSource: spiritFragment }
          : { vertexSource, fragmentSource },
      {
        attributes: ['position', 'normal', 'color'],
        uniforms: [
          'world',
          'viewProjection',
          'kind',
          'flash',
          'dawn',
          'time',
          'opacity',
          'power',
          'dimensions',
          'park',
          'beacon',
          'surge',
          'tailTurn',
          'attack',
          'burning',
          'expression',
          'pupil',
        ],
        samplers: ['light', 'surface'],
        needAlphaBlending: hall === 2,
      },
    )
    m.backFaceCulling = false
    m.setVector2('dimensions', new Vector2(layouts.gallery.width, layouts.gallery.height))
      .setVector4('beacon', new Vector4())
      .setFloat('kind', hall)
      .setFloat('park', 0)
      .setFloat('surge', 0)
      .setFloat('opacity', 1)
      .setFloat('power', 1)
      .setFloat('time', 0)
      .setFloat('flash', 0)
      .setTexture('light', this.light.light)
      .setTexture('surface', this.light.surface)
    return m
  }
  private loadPack(pack: 'gallery' | 'waves' | 'bay', bytes: ArrayBuffer) {
    const v = new DataView(bytes)
    let offset = 0
    while (offset < bytes.byteLength) {
      const name = new TextDecoder().decode(new Uint8Array(bytes, offset, 24)).replace(/\0/g, '')
      const size = v.getUint32(offset + 24, true),
        count = v.getUint32(offset + 28, true)
      offset += 32
      const data = new VertexData()
      const pos = new Float32Array(size * 3),
        norm = new Float32Array(size * 3),
        colors = new Float32Array(size * 4)
      for (let i = 0; i < size; i++, offset += 13) {
        for (let j = 0; j < 3; j++) {
          const sign = j === 2 ? -1 : 1
          pos[3 * i + j] = (sign * v.getInt16(offset + 2 * j, true)) / 1000
          norm[3 * i + j] = (sign * v.getInt8(offset + 6 + j)) / 127
        }
        for (let j = 0; j < 4; j++) colors[4 * i + j] = v.getUint8(offset + 9 + j) / 255
      }
      const indices = new Uint32Array(count)
      for (let i = 0; i < count; i++, offset += 4) indices[i] = v.getUint32(offset, true)
      const kitten = /^(?:body|paw|head|sleep|foot)(\d+)(?:_|$)/.exec(name)
      if (kitten) {
        const slot = Number(kitten[1])
        if (cats[slot].peach && name === 'head' + slot) this.layeredMasks.set(name, colors.slice())
        paintCoat(colors, cats[slot])
        if (name === 'head' + slot) {
          // Fit each dilated pupil inside its own iris, including Mochi's
          // narrow slits and Mittens' wider-set eyes.
          const bounds = (tag: number) => {
            let min = Infinity,
              max = -Infinity
            for (let j = 0; j < size; j++) {
              if (Math.round(255 * colors[j * 4 + 3]) !== tag) continue
              const x = Math.abs(pos[j * 3])
              min = Math.min(min, x)
              max = Math.max(max, x)
            }
            if (!(max > min)) throw Error('Missing eye geometry on ' + name)
            return { center: (max + min) / 2, width: max - min }
          }
          const iris = bounds(4),
            pupil = bounds(5)
          this.pupils.set(name, [pupil.center, iris.center, (0.958 * iris.width) / pupil.width])
        }
        if (name === 'paw' + slot + '_-1') {
          // Locate the actual glowing glass in Blender's exported paw mesh.
          // The handle, metal rails and cuff have separate material IDs.
          const min = new Vector3(Infinity, Infinity, Infinity),
            max = new Vector3(-Infinity, -Infinity, -Infinity)
          for (let j = 0; j < size; j++)
            if (Math.round(255 * colors[j * 4 + 3]) === 16 + slot) {
              const v = Vector3.FromArray(pos, 3 * j)
              min.minimizeInPlace(v)
              max.maximizeInPlace(v)
            }
          if (!Number.isFinite(min.x)) throw Error('Missing lantern glass on ' + name)
          this.glass[slot] = Vector3.Center(min, max)
        }
      }
      data.positions = pos
      data.normals = norm
      data.colors = colors
      data.indices = indices
      const mesh = new Mesh(name, this.scene)
      data.applyToMesh(mesh)
      mesh.material = kitten
        ? this.coats
        : pack !== 'gallery'
          ? name === 'surf' || name === 'lake' || name === 'bayOcean'
            ? this.water
            : this.building
          : name === 'gallery' || name === 'grand' || name.startsWith('display')
            ? this.building
            : name === 'ghost' || name.startsWith('hand')
              ? this.spirit
              : this.art
      this.models.set(name, mesh)
      mesh.setEnabled(false)
    }
  }
  async init() {
    const [gallery, waves, bay] = await Promise.all([
      downloadPack('gallery'),
      downloadPack('waves'),
      downloadPack('bay'),
    ])
    this.loadPack('gallery', gallery)
    this.loadPack('waves', waves)
    this.loadPack('bay', bay)
    this.bay = new LanternBay(this.models)
    this.park = new NightPark(this.models)
    for (const [i, cat] of cats.entries()) {
      const root = new TransformNode(cat.name, this.scene)
      const wrap = new Mesh('scarf' + i, this.scene)
      scarf(cat.sweater, cat.drop, cat.shoulderSpread).applyToMesh(wrap)
      wrap.material = this.coats
      wrap.parent = root
      for (const part of [
        'body' + i,
        'head' + i,
        'paw' + i + '_1',
        'paw' + i + '_-1',
        'foot' + i + '_1',
        'foot' + i + '_-1',
      ]) {
        const mesh = this.get(part)
        mesh.parent = root
        mesh.setEnabled(true)
      }
      this.get('head' + i).setPivotPoint(new Vector3(0, 1.174, 0))
      this.restPose(i)
      for (const s of [-1, 1])
        this.get('paw' + i + '_' + s).setPivotPoint(
          new Vector3(s * 0.307, 0.61 - (cat.drop ?? 0) * 0.7, -0.04),
        )
      this.puppets.push(root)
      root.setEnabled(false)
    }
    this.coats.setFloat('kind', -1).setFloat('park', 0)
    const ghost = this.get('ghost')
    ghost.setPivotPoint(new Vector3(0, 0.78, 0))
    this.hands = [-1, 1].map((sign) => this.get('hand' + sign))
    for (const hand of this.hands) {
      hand.parent = ghost
      hand.setEnabled(true)
    }
    this.get('grand').position.set(layouts.grand.width / 2, 0, -layouts.grand.height / 2)
    this.engine.setSize(200, 200)
    this.frame(0, 0, 2.08, 0.155, 0.925)
    for (const [i, root] of this.puppets.entries()) {
      root.setEnabled(true)
      root.rotation.y = 0.22
      await this.scene.whenReadyAsync()
      this.scene.render()
      this.photos.push(this.engine.getRenderingCanvas()!.toDataURL())
      root.setEnabled(false)
      this.get('shuttle').setEnabled(false)
    }
    this.coats.setFloat('kind', 0)
    this.get('gallery').setEnabled(true)
    for (const [key, n] of [
      ['shuttle', 3],
      ['cell', layouts.grand.cells.length],
      ['wisp', cats.length],
      ['gate', 2],
    ] as const) {
      for (let i = 0; i < n; i++) {
        const m = this.get(key).clone(key + i, null)
        this.models.set(key + i, m)
        m.setEnabled(key === 'shuttle')
      }
    }
  }
  get(name: string) {
    return this.models.get(name)!
  }
  private restPose(index: number) {
    const cat = cats[index]
    this.get('head' + index).position.y = -(cat.drop ?? 0)
    for (const side of [-1, 1])
      this.get('paw' + index + '_' + side).position.x = side * (cat.shoulderSpread ?? 0)
  }
  frame(x: number, y: number, width: number, tilt: number, z = 0) {
    const h = (width * this.engine.getRenderHeight()) / this.engine.getRenderWidth()
    const c = this.camera
    c.orthoLeft = -width / 2
    c.orthoRight = width / 2
    c.orthoBottom = -h / 2
    c.orthoTop = h / 2
    c.position.set(x, z + 40 * tilt, -y - 40 * Math.sqrt(1 - tilt * tilt))
    c.setTarget(new Vector3(x, z, -y))
  }
  // The TV prologue and Cat Studio share the same models and portrait light.
  setStage(active: boolean) {
    this.rings.flush()
    this.park.enable(false)
    this.bay.enable(false)
    this.get('gallery').setEnabled(!active)
    this.get('grand').setEnabled(false)
    for (const [name, mesh] of this.models) {
      if (/^(shuttle|display|wisp|sleep|gate|cell)\d+$/.test(name) || name === 'ghost')
        mesh.setEnabled(!active && name.startsWith('shuttle'))
    }
    this.coats.setFloat('kind', active ? -1 : 0).setFloat('park', 0)
    for (const [i, root] of this.puppets.entries()) {
      root.setEnabled(false)
      root.position.setAll(0)
      root.rotation.setAll(0)
      root.scaling.setAll(1)
      for (const mesh of root.getChildMeshes()) {
        mesh.rotation.setAll(0)
        mesh.position.setAll(0)
      }
      this.restPose(i)
      this.faces.get('head' + i)!.reset()
    }
    this.reset()
  }
  stageFace(index: number, blink: number, gaze: number, twitch: number, fear = 0) {
    const face = this.faces.get('head' + index)!
    face.fear = face.puff = fear
    face.blink = blink
    face.gaze = gaze
    face.twitch = twitch
  }
  private stageExpression = new Vector4()
  stageGhost(t: number, fear: number, opacity: number, attack: number) {
    this.stageExpression.set(Math.max(0, 1 - Math.abs((t % 3.8) - 2.8) * 10), fear, 0, -0.5)
    this.spirit
      .setFloat('time', t)
      .setFloat('opacity', opacity)
      .setFloat('surge', 0.15)
      .setFloat('attack', attack)
      .setFloat('tailTurn', 0)
      .setVector4('expression', this.stageExpression)
    for (const [i, hand] of this.hands.entries()) {
      const side = i ? 1 : -1
      hand.position.set(
        side * 0.43 + 0.27 * attack,
        0.77 + 0.085 * Math.sin(t * 5 + i) + 0.15 * fear,
        -0.12 - 0.24 * attack,
      )
      hand.scaling.setAll(1)
      hand.rotation.set(0, side * 0.08, side * (0.27 * Math.sin(t * 6) + fear))
    }
  }
  lantern(cat: number) {
    const paw = this.get('paw' + cat + '_-1')
    return Vector3.TransformCoordinates(this.glass[cat], paw.computeWorldMatrix(true))
  }
  private layeredMasks = new Map<string, Float32Array>()
  private paletteSource = new Map<Mesh, Float32Array>()
  private shown = -1
  private lastPaint = ''
  portrait(canvas: HTMLCanvasElement, index: number, angle: number, cat: (typeof cats)[number]) {
    const root = this.puppets[index]
    const palette = JSON.stringify(cat)
    if (this.shown !== index) {
      this.closePortrait()
      this.shown = index
      this.setStage(true)
      root.setEnabled(true)
      for (const mesh of root.getChildMeshes() as Mesh[])
        this.paletteSource.set(mesh, Float32Array.from(mesh.getVerticesData('color')!))
      this.engine.setSize(canvas.width, canvas.height)
      this.frame(0, 0, 2.19, 0.155, 0.925)
    }
    if (this.lastPaint !== palette) {
      this.lastPaint = palette
      const lookup = new Map<number, number>()
      for (const key of ['fur', 'eyes', 'point', 'sweater'] as const) {
        lookup.set(parseInt(cats[index][key], 16), parseInt(cat[key], 16))
      }
      for (const [m, base] of this.paletteSource) {
        const vs = base.slice()
        for (let i = 0; i < vs.length; i += 4) {
          const key =
            (Math.round(vs[i] * 255) << 16) |
            (Math.round(vs[i + 1] * 255) << 8) |
            Math.round(vs[i + 2] * 255)
          const rgb = lookup.get(key)
          if (rgb === undefined) continue
          vs[i] = (rgb >> 16) / 255
          vs[i + 1] = ((rgb >> 8) & 255) / 255
          vs[i + 2] = (rgb & 255) / 255
        }
        paintCoat(vs, cat, this.layeredMasks.get(m.name))
        m.setVerticesData('color', vs, false, 4)
      }
    }
    root.rotation.y = angle
    this.scene.render()
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(this.engine.getRenderingCanvas()!, 0, 0)
  }
  closePortrait() {
    if (this.shown === -1) return
    this.puppets[this.shown].setEnabled(false)
    for (const [m, base] of this.paletteSource) m.setVerticesData('color', base, false, 4)
    this.paletteSource.clear()
    this.setStage(false)
    this.ctx.canvas.width = 0
    this.shown = -1
    this.lastPaint = ''
  }
  reset() {
    this.serial = -1
    this.anchor = undefined
  }
  startle(cat: number) {
    this.faces.get('head' + cat)?.startle()
  }
  greet(round: Round, pair: number[]) {
    for (const k of round.keepers) {
      if (k.id === pair[0] || k.id === pair[1]) {
        const reply = k.id === pair[1]
        this.faces.get('head' + k.cat)?.greet(pair[reply ? 0 : 1], reply)
      }
    }
  }
  hotspots: { x: number; y: number }[] = []
  draw(
    raw: Round,
    me: number,
    zoomOut: boolean,
    serial: number,
    now: number,
    {
      closeUp = false,
      following = false,
      replay,
      locators,
    }: {
      closeUp?: boolean
      following?: boolean
      replay?: ReplayFrame
      locators?: ReadonlyMap<number, number>
    } = {},
  ) {
    const r = me === -1 ? (replay?.round ?? view(raw, -1)) : raw
    const c = this.ctx
    if (this.previous && now - this.previous > 71) this.slowFrames = Math.min(45, this.slowFrames + 2)
    else this.slowFrames = Math.max(0, this.slowFrames - 0.12)
    // A second tier for sustained GPU stalls. Keep names, aiming rings, HUD
    // and touch hit regions at their existing resolution. Hysteresis avoids
    // repeated render target allocation near the threshold.
    const gap = now - this.previous
    if (this.previous && gap > 116 && gap < 2500) this.stalledFrames = Math.min(14, this.stalledFrames + 1)
    else if (gap < 52) this.stalledFrames = Math.max(0, this.stalledFrames - 0.09)
    if (this.stalledFrames >= 8) this.downsample = true
    if (this.stalledFrames <= 1) this.downsample = false
    const economy = this.low || this.slowFrames >= 15 || this.downsample
    const sideways = document.body.classList.contains('sideways')
    const screenW = sideways ? innerHeight : innerWidth,
      screenH = sideways ? innerWidth : innerHeight
    const pixel = Math.min(economy ? 0.94 : 1.65, devicePixelRatio, (economy ? 1040 : 1850) / screenW)
    const w = Math.round(screenW * pixel),
      h = Math.round(screenH * pixel)
    if (c.canvas.width !== w || c.canvas.height !== h) {
      c.canvas.width = w
      c.canvas.height = h
      this.anchor = undefined
    }
    const raster = this.downsample ? 0.59 : 1
    const renderW = Math.round(w * raster),
      renderH = Math.round(h * raster)
    if (this.engine.getRenderWidth() !== renderW || this.engine.getRenderHeight() !== renderH)
      this.engine.setSize(renderW, renderH)
    const hall = layouts[r.variant],
      { width: W, height: H, cells: stations, exhibits, targets } = hall
    const big = r.variant !== 'gallery',
      park = r.variant === 'waves',
      bay = r.variant === 'bay'
    if (this.serial !== serial || this.light.plan !== hall) {
      this.get('grand').setEnabled(r.variant === 'grand')
      this.park.enable(park)
      this.bay.enable(bay)
      for (let i = 0; i < 3; i++) this.get('shuttle' + i).setEnabled(i < hall.rails.length)
      this.building.setFloat('park', +park)
      this.get('gallery').setEnabled(!big)
      for (let i = stations.length; i < layouts.grand.cells.length; i++)
        this.get('cell' + i).setEnabled(false)
      const dimensions = new Vector2(W, H)
      for (const m of [this.building, this.spirit, this.art, this.water, this.coats])
        m.setVector2('dimensions', dimensions)
      this.serial = serial
      this.labels.reset()
      for (const face of this.faces.values()) face.reset()
      this.spiritMotion.reset()
      this.asleepAt.clear()
      this.power = r.dark ? 0 : 1
      this.light.reset()
      this.anchor = undefined
    }
    const dt = clamp((now - this.previous) / 1000, 0, 0.12)
    this.previous = now
    const t = gentle.matches ? 0 : now * 0.001
    const dawn = ease(1 - r.time / 30)
    this.building.setFloat('dawn', dawn)
    this.water.setFloat('dawn', dawn)
    const light = this.bay.update(r, t)
    this.building.setVector4('beacon', light)
    this.water.setVector4('beacon', light)
    const team = r.keepers.filter((k) => k.online)
    const hunter = me === r.ghostId
    const self = hunter ? r.ghost : team.find((k) => k.id === me)
    const full = zoomOut || !self || hunter
    const tilt = floorTilt(full)
    const phoneMap = full && !!self
    let width = phoneMap
      ? Math.max(1.6 * W, (1.145 * H * w) / h)
      : full
        ? Math.max(W + 1.9, ((replay ? 1.13 : 1.0725) * H * w) / h)
        : closeUp
          ? Math.max(3.25, ((self?.caught ? 3.68 : 3.1) * w) / h)
          : Math.max(10.5, (6.15 * w) / h)
    let x = W / 2,
      y = H * (phoneMap ? 0.435 : replay ? 0.5 : 0.465)
    if (self?.caught && !full) {
      // Keep the lunging ghost clear of the phone's status bar.
      x = self.x
      y = self.y - (closeUp ? 2.09 : 1.38)
    } else if (self && !full && closeUp) {
      x = self.x
      y = self.y - 0.93
    } else if (self && !full) {
      const ex = width * 0.27,
        ey = ((width * h) / w) * 0.34
      x = clamp(self.x + (self.down ? self.spiritX * 0.55 : Math.cos(self.a) * 0.6), ex, W - ex)
      y = clamp(
        self.y + (self.down ? self.spiritY * 0.55 : Math.sin(self.a) * 0.38) - 0.21,
        ey - 0.5,
        H - ey,
      )
    }
    const mode = full ? -3 : closeUp ? -4 : me
    if (this.anchor?.mode === mode && !gentle.matches) {
      const f = Math.exp(-dt * 16)
      if (closeUp && !full) width += f * (this.anchor.width - width)
      x += f * (this.anchor.x - x)
      y += f * (this.anchor.y - y)
    }
    this.anchor = { x, y, width, mode }
    const scale = w / width,
      vertical = Math.sqrt(1 - tilt * tilt)
    const px = (p: Point) => w / 2 + (p.x - x) * scale
    const py = (p: Point, z = 0) => h / 2 + ((p.y - y) * tilt - z * vertical) * scale
    this.frame(x, y, width, tilt)
    this.power = r.dark ? 0 : gentle.matches ? 1 : Math.min(1, this.power + dt * 1.72)
    this.building.setFloat('power', this.power)
    this.art.setFloat('power', this.power)
    this.coats.setFloat('power', this.power).setFloat('surge', tilt).setFloat('park', +park)
    if (hunter)
      this.hotspots = targets.map((s, i) => ({ x: px(s) / pixel, y: py(s, i < 4 ? 1 : 0.4) / pixel }))
    const flash = gentle.matches ? 0 : lightning(r.flash)
    for (const m of [this.art, this.spirit, this.building, this.coats])
      m.setFloat('time', t).setFloat('flash', flash)
    if (this.radarCanvas && now - this.lastRadar > 80) {
      this.lastRadar = now
      radar(this.radarCanvas, r, me)
    }
    const movement: Point[] = []
    for (const i of hall.rails.keys()) {
      const p = shuttle(i, r.time, r.duration, hall)
      const m = this.get('shuttle' + i)
      m.position.set(p.x, 0, -p.y)
      m.rotation.y = p.a
      movement.push(p)
    }
    if (bay)
      this.water
        .setFloat('time', t)
        .setFloat('power', this.power)
        .setFloat('flash', flash)
        .setFloat('surge', 0)
    if (park) {
      const rideTime = gentle.matches ? 0 : r.duration - r.time
      this.water
        .setFloat('time', rideTime)
        .setFloat('power', this.power)
        .setFloat('flash', flash)
        .setFloat('surge', !gentle.matches && r.effect === 1 ? Math.sin((Math.PI * r.effectTime) / 2.6) : 0)
      this.park.update(r, rideTime, gentle.matches)
      const car = this.park.train[0].position
      movement.push({ x: car.x, y: -car.z })
    }
    const lights = cats.map(() => 0)
    for (const k of r.keepers) lights[k.cat] = lampPower(k)
    this.coats.setFloats('burning', lights)
    for (const [i, cat] of this.puppets.entries()) {
      cat.setEnabled(false)
      this.get('wisp' + i).setEnabled(false)
      this.get('sleep' + i).setEnabled(false)
    }
    for (const k of r.keepers) {
      const pose = this.faces.get('head' + k.cat)!
      if (!k.online || !k.down) this.asleepAt.delete(k.cat)
      if (!k.online || k.down) pose.reset()
      if (!k.online) continue
      const root = this.puppets[k.cat],
        step = k.walking && !k.caught ? Math.sin(t * 16) : 0
      const deck = movement.some((p, i) => i < hall.rails.length && onShuttle(k, p)) ? 0.11 : 0
      if (k.down) {
        const start = this.asleepAt.get(k.cat) ?? now
        this.asleepAt.set(k.cat, start)
        const age = gentle.matches ? 2 : (now - start) / 1000
        // Finish the roll on the curled model. Breathe slowly after the landing.
        const drop = 1 - ease(age / 0.21)
        const cushion = Math.sin(Math.PI * ease((age - 0.12) / 0.29))
        const bed = this.get('sleep' + k.cat)
        bed.setEnabled(true)
        bed.position.set(k.x + 0.05 * drop, deck + 0.062 + 0.16 * drop, -k.y)
        bed.rotation.set(0, 0, 0.14 * drop)
        bed.scaling.set(1 + 0.05 * cushion, 1 + 0.044 * Math.sin(3 * t) + 0.08 * drop - 0.11 * cushion, 1)
        // Let the spirit lift off the shoulders just as the paws touch down.
        const rise = ease((age - 0.15) / 0.65)
        const arc = Math.sin(Math.PI * rise)
        const soul = this.get('wisp' + k.cat)
        soul.setEnabled(true)
        soul.position.set(
          k.x + k.spiritX * rise,
          0.32 + (0.52 + 0.1 * Math.sin(3 * t)) * rise + 0.19 * arc,
          -k.y - k.spiritY * rise,
        )
        soul.rotation.x = 0.42
        soul.rotation.y = 0.37 * Math.sin(t * 2)
        soul.scaling.setAll((full ? 1.5 : 1) * Math.max(0.001, rise + 0.18 * arc))
        continue
      }
      root.setEnabled(true)
      // Follow the shared grab clock so a rescue interrupts the fall immediately.
      const remaining = r.hold - r.grab
      const falling = k.caught && !gentle.matches
      const fold = falling ? ease(1 - remaining / 0.43) : 0
      const flinch = k.caught ? 1 - fold : 0
      const jump = flinch * (0.13 + 0.11 * Math.cos(t * 14))
      root.position.set(k.x + 0.12 * fold, deck + 0.045 + Math.abs(step) * 0.053 + jump, -k.y)
      const face = k.a - Math.PI / 2
      const facing = face - 0.37 * Math.sin(face)
      const recoil = k.caught && k.id === me ? (gentle.matches ? 1 : ease(r.grab / 0.31)) : 0
      root.rotation.y = facing - Math.max(fold, recoil) * Math.atan2(Math.sin(facing), Math.cos(facing))
      pose.update(k, r, movement, root.rotation.y, t, dt, gentle.matches)
      if (falling) {
        pose.blink = Math.max(pose.blink, ease((0.46 - remaining) / 0.24))
        pose.puff *= 1 - fold
      }
      const size = phoneMap ? (big ? 1.46 : 1.16) : me === -1 ? (big ? 1.26 : 1.02) : 0.86
      const { leap, squash } = pose
      const tremble = gentle.matches ? 0 : pose.fear ** 2 * Math.sin(t * 31 + k.cat)
      root.position.y += size * 0.46 * leap
      root.rotation.z =
        0.34 * fold +
        (1 - fold) * 0.058 * tremble +
        flinch * 0.104 * Math.sin(t * 35) +
        0.108 * leap * Math.sin(t * 13)
      root.scaling.set(
        size * (1 + 0.11 * squash - 0.046 * leap),
        size * (1 + 0.112 * leap - 0.163 * squash - 0.22 * fold) + 0.16 * jump,
        size,
      )
      const head = this.get('head' + k.cat)
      const breath = gentle.matches ? 0 : Math.sin(t * 2.57 + k.cat * 2.4)
      const lean = gentle.matches ? 0 : Math.sin(t * 1.58 + k.cat) * 0.038
      head.rotation.x =
        0.46 +
        0.155 * pose.nod +
        flinch * 0.14 +
        breath * 0.021 +
        (k.focus ? 0.05 : 0) +
        pose.fear * 0.1 +
        pose.surprise * 0.16 +
        leap * 0.105 -
        0.18 * fold
      head.rotation.z =
        0.1 * pose.nod * pose.gaze +
        0.033 * tremble +
        flinch * 0.13 * Math.sin(t * 12) +
        step * 0.046 +
        lean -
        pose.turn * 0.095 -
        0.19 * fold
      head.rotation.y = 0.105 * Math.sin(face) + lean - pose.turn * 0.36
      head.position.set(
        0,
        breath * (0.011 + 0.019 * pose.fear) -
          (cats[k.cat].drop ?? 0) -
          pose.fear * 0.075 +
          pose.surprise * 0.047 -
          0.105 * fold,
        0,
      )
      for (const s of [-1, 1]) {
        const paw = this.get('paw' + k.cat + '_' + s)
        paw.rotation.z =
          s * (Math.max(flinch * 1.08, leap * 0.91) + 0.18 * pose.fear + 0.06 * Math.abs(step))
        paw.rotation.x =
          s < 0
            ? 0.086 * step + (k.focus ? 0.235 : 0.03) + breath * 0.022
            : step * 0.42 + (k.focus ? 0.42 : 0.072) + breath * 0.035
        paw.rotation.x += 0.65 * fold
        paw.position.y = flinch * 0.055 + 0.11 * leap + 0.05 * fold
        const foot = this.get('foot' + k.cat + '_' + s)
        foot.position.set(
          s * (leap * 0.095 - 0.054 * fold),
          leap * 0.076 + Math.max(0, s * step * 0.083) + (s < 0 ? 0.12 : 0) * fold,
          s * step * 0.103 - 0.11 * fold,
        )
      }
    }
    // Project the animated glass onto the plane used by the ground light map.
    // Do this after the pose so the light follows the current step and grip.
    for (const k of team) {
      if (k.down) continue
      const v = this.lantern(k.cat)
      this.light.emitters[k.cat] = { x: v.x, y: -v.z - (v.y * vertical) / tilt }
    }
    this.light.update(r, me, now)
    const ghost = this.get('ghost'),
      g = r.ghost,
      showGhost = g.x >= 0 && (hunter || (r.opacity ?? 1) > 0)
    if (!showGhost && ghost.isEnabled()) this.spiritMotion.reset()
    ghost.setEnabled(showGhost)
    if (showGhost) {
      this.spirit.setFloat('opacity', me === r.ghostId ? 0.96 : clamp(r.opacity ?? 1, 0, 1))
      ghost.scaling.setAll(phoneMap ? (big ? 1.86 : 1.47) : big && full ? 1.23 : 1)
      const victim = team.find((k) => k.id === r.victim)
      this.spiritMotion.pose(
        r,
        ghost,
        this.hands,
        this.spirit,
        tilt,
        t,
        dt,
        gentle.matches,
        victim && this.puppets[victim.cat],
      )
    }
    for (const [i, s] of stations.entries()) {
      const m = this.get('cell' + i)
      m.setEnabled(r.active.includes(i))
      m.position.set(s.x, 0.04, -s.y + 0.57)
      m.rotation.y = -0.15
      m.scaling.setAll(full ? 1.16 : 0.96)
    }
    for (const [i, s] of exhibits.entries()) {
      const m = this.get('display' + i)
      m.setEnabled(!hall.ground)
      if (hall.ground) continue
      const active = i === r.effect && !gentle.matches
      m.position.set(s.x, 0.63 + (active ? 0.32 * (1 + Math.sin(t * 6)) : 0), -s.y)
      m.rotation.z = active ? 0.17 * Math.sin(t * 16) : 0
      m.rotation.y = active ? (i === 1 ? t * 5 : 0.26 * Math.sin(t * 8)) : 0
    }
    for (const [i, [x, y]] of hall.gates.entries()) {
      const m = this.get('gate' + i)
      const shut = r.effect === 4 + i
      m.setEnabled(shut)
      m.position.set(x, shut && !gentle.matches ? Math.max(0, r.effectTime - 3.82) * 6 : 0, -y)
    }
    c.clearRect(0, 0, w, h)
    const ring = (p: Point, rad: number, color: string, thickness: number, f = 1) => {
      const deck = movement.some((s, i) => i < hall.rails.length && onShuttle(p, s))
      this.rings.add(p, deck ? 0.16 : 0.04, rad, Math.max(1 / scale, thickness), color, c.globalAlpha, f)
    }
    const label = (p: Point, text: string, color: string, z: number, size = 0.32) => {
      c.font = '1000 ' + Math.max(12 * pixel, size * scale) + 'px Nunito'
      c.textAlign = 'center'
      c.lineWidth = 4 * pixel
      c.lineJoin = 'round'
      c.strokeStyle = '#0b1026'
      c.fillStyle = color
      c.strokeText(text, px(p), py(p, z))
      c.fillText(text, px(p), py(p, z))
      if (me === -1) {
        const width = c.measureText(text).width + 4 * pixel
        const height = Math.max(12 * pixel, size * scale)
        this.labels.signs.push({ x: px(p) - width / 2, y: py(p, z) - height, w: width, h: height * 1.25 })
      }
    }
    const gold = '#ffd163',
      mint = '#74ffe9'
    const vignette = c.createRadialGradient(w / 2, h / 2, h * 0.19, w / 2, h / 2, Math.hypot(w, h) * 0.54)
    vignette.addColorStop(0, '#04081b00')
    vignette.addColorStop(0.76, '#06051c18')
    vignette.addColorStop(1, '#0203159e')
    c.fillStyle = vignette
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'lighter'
    for (const k of team)
      if (lampOn(k)) {
        const source = this.light.emitters[k.cat]
        c.globalAlpha = lampPower(k)
        glow(c, px(source), py(source), scale * (k.gold ? 1.03 : 0.48), k.gold ? '#ffdf5abf' : '#ffad396c')
        glow(c, px(source), py(source), scale * 0.114, '#fff4b3b4')
        c.globalAlpha = 1
      }
    atmospherePass(c, hall, this.park, px, py, scale, t, this.power, economy)
    if (!r.dark) {
      c.globalAlpha = this.power
      for (const lamp of this.light.lanterns) {
        const size = scale * (lamp.z > 1.3 ? 1 : 0.72) * (0.98 + 0.046 * Math.sin(t * 4 + lamp.x * 7))
        const lx = px(lamp),
          ly = py(lamp, lamp.z)
        if (lx < -2 * size || lx > w + 2 * size || ly < -2 * size || ly > h + 2 * size) continue
        glow(c, lx, ly, size * 1.63, '#ff922542')
        glow(c, lx, ly, size * 0.55, '#ffc25fa6')
        glow(c, lx, ly, size * 0.22, '#fff6c5ee')
      }
      c.globalAlpha = 1
    }
    if (!economy) {
      for (let i = 0; i < 165; i++) {
        const dot = {
          x: ((i * 8.712) % W) + 0.13 * Math.sin(t * 0.62 + i),
          y: (i * 3.747 + H - ((t * 0.052) % H)) % H,
        }
        const alpha = (0.46 + 0.35 * Math.sin(t * 1.32 + i)) * this.power
        const u = px(dot),
          v = py(dot, 0.5 + Math.sin(i) * 0.42)
        c.fillStyle = 'rgba(255,213,130,' + alpha + ')'
        c.beginPath()
        c.arc(u, v, Math.max(0.7, 0.019 * scale), 0, TAU)
        c.fill()
      }
    }
    c.globalCompositeOperation = 'source-over'
    if (bay) drawLight(c, r, px, py, scale, label)
    if (replay) replayTrails(c, replay, px, py, pixel)
    if (r.drop) {
      ring(r.drop, GOLD_RADIUS, gold, 0.09)
      goldPickup(c, px(r.drop), py(r.drop, 0.62), Math.max(13 * pixel, 0.62 * scale), t)
    }
    for (const i of r.active) {
      const s = stations[i]
      glow(c, px(s), py(s, 0.45), scale * 1.44, '#33e7cb64')
      ring(s, 1.02 + 0.04 * Math.sin(t * 4), '#6ff5dc', 0.046)
      if ((!self || distance(self, s) > 1.05) && !team.some((k) => distance(k, s) < 1.1)) {
        const height = py(s, 1.92) < 78 * pixel ? -0.93 : 1.92
        label(s, full || closeUp ? 'Oil' : 'Oil pump', mint, height, 0.36)
      }
    }
    if (self && !full && !closeUp && !self.down && !self.caught) {
      for (const i of hall.rails.keys()) {
        const deck = movement[i]
        const d = distance(self, deck)
        if (d > 1.1 && d < 4.5) label(deck, 'Ride', gold, 0.84, 0.28)
      }
    }
    if (r.effect >= 0) {
      const s = targets[r.effect]
      const radius = r.effect < 4 ? 2.3 : 1.12
      glow(c, px(s), py(s, 0.6), scale * radius, '#ff886968')
      if (r.effect < 4) ring(s, 1 + ((t * 2) % 1.8), '#ffae8988', 0.053)
      label(s, r.effect < 4 ? (park ? 'HAUNTED!' : 'RATTLE!') : 'SLAM!', '#ffb09a', 2.29, 0.34)
    }
    if (following && self && !self.down && !self.caught)
      ring(self, POUNCE, r.lit ? '#78ffe8bf' : '#ff946cb3', 0.036)
    for (const k of r.keepers) {
      if (!k.online || (closeUp && !full)) continue
      const color = me === -1 ? ringColor(k.cat) : cats[k.cat].ring
      if (me === -1) {
        ring(k, 0.61, color, 0.115)
        const pulse = locatePulse(locators?.get(k.id), now, gentle.matches)
        if (pulse) ring(k, 0.89 + 0.76 * pulse, color, 0.115 + 0.044 * pulse)
      } else ring(k, 0.51, color, 0.049)
      if (k.down) {
        if (me !== -1) {
          const sleepLabel =
            k.meow > 2.7
              ? 'MEOW!'
              : k.revive
                ? 'Reviving…'
                : k.wake
                  ? 'Wake in ' + Math.ceil(k.wake) + 's'
                  : 'Z z z'
          label(k, sleepLabel, '#fcaed8', 1.65, 0.34)
        }
        ring(k, 0.82, '#fac9e875', 0.052)
        if (k.revive) ring(k, 0.82, mint, 0.105, k.revive / REVIVE)
        const soul = { x: k.x + k.spiritX, y: k.y + k.spiritY }
        glow(c, px(soul), py(soul, 1.2), scale * 0.78, '#a9deff63')
        if (k.meow > 2.7) ring(k, 0.8 + (4 - k.meow) * 1.6, '#ffadce9c', 0.046)
        if (k.id === me) ring(k, 3, '#ffcbea70', 0.023)
        continue
      }
      if (k.caught) {
        if (me !== -1 && k.id !== me && !hunter)
          label(k, cats[k.cat].name + ' · HELP!', '#ff887e', 2.6, 0.45)
        ring(k, 0.82, '#ff5656', 0.117, r.grab / r.hold)
        continue
      }
      if (k.safe) ring(k, 0.76, '#81fedd', 0.05)
      if (k.gold) ring(k, 0.9, gold, 0.11, k.gold / GOLD_TIME)
      if (k.refill) ring(k, 0.89, gold, 0.09, k.refill / REFILL)
      if (k.fear && !hunter && !replay) {
        const phase = gentle.matches
          ? 0.35
          : ((now - (me === k.id ? this.lastPulse : 0)) % intervals[k.fear]) / intervals[k.fear]
        c.globalAlpha = 0.8 * (1 - phase)
        ring(k, 0.56 + 0.39 * phase, warning(k.fear)!.color, 0.05)
        c.globalAlpha = 1
      }
      if (hunter) {
        const width = Math.max(23 * pixel, scale * 1.75),
          left = px(k) - width / 2,
          y = py(k, big ? 3.25 : 2.65)
        c.fillStyle = '#03051e'
        c.fillRect(left - 1, y - 1, width + 2, 5 * pixel + 2)
        c.fillStyle = k.gold ? gold : k.battery < 7 ? '#ff7063' : lampOn(k) ? gold : '#a8c4dc'
        c.fillRect(left, y, width * (k.gold ? k.gold / GOLD_TIME : k.battery / CAPACITY), 5 * pixel)
        if (!lampOn(k)) label(k, 'OFF', '#accce9', 3.85)
        else if (k.gold) label(k, '★ ' + Math.ceil(k.gold) + 's', gold, 3.85)
        else if (!k.battery) label(k, 'DIM', gold, 3.85)
        if (lampOn(k)) {
          c.beginPath()
          const source = this.light.emitters[k.cat]
          c.moveTo(px(source), py(source))
          const end = beamEnd(k)
          const fraction = Math.min(1, 1.35 / Math.hypot(end.x - source.x, end.y - source.y))
          c.lineTo(
            px(source) + (px(end) - px(source)) * fraction,
            py(source) + (py(end) - py(source)) * fraction,
          )
          c.strokeStyle = '#fff5af'
          c.lineWidth = 1.8 * pixel
          c.stroke()
        }
      } else if (me === -1) {
        if (!replay && k.fear) {
          const radius = Math.max(10 * pixel, scale * (big ? 0.42 : 0.33))
          const side = px(k) > w - 4 * radius ? -1 : 1
          const x = px(k) + side * 3 * radius,
            y = py(k, 1.03)
          this.labels.signs.push({ x: x - radius, y: y - radius, w: 2 * radius, h: 2 * radius })
          alertBadge(c, k.fear, x, y, radius)
        }
      } else if (k.id !== me || k.fear) {
        const warning = !replay && k.fear
        label(
          k,
          warning ? (k.fear >= 4 ? '!' : '?') : cats[k.cat].name,
          warning && k.fear >= 4 ? '#ff926c' : color,
          phoneMap && big ? 3.15 : 2.14,
          warning ? 0.48 : 0.31,
        )
      }
    }
    if (showGhost) {
      c.save()
      c.globalAlpha = r.opacity ?? 1
      const radius = scale * ghost.scaling.x
      const center = { x: ghost.position.x, y: -ghost.position.z }
      const gx = px(center),
        gy = py(center, ghost.position.y + 0.78)
      const aura = c.createRadialGradient(gx, gy, 0, gx, gy, radius * 1.24)
      aura.addColorStop(0.24, '#7bffff00')
      aura.addColorStop(0.46, r.lit ? '#ffe39859' : '#4dffe947')
      aura.addColorStop(1, '#60ffe800')
      c.fillStyle = aura
      c.fillRect(gx - radius * 1.25, gy - radius * 1.25, radius * 2.5, radius * 2.5)
      if (!gentle.matches && (hunter || r.lit || replay))
        this.spiritMotion.shimmer(c, gx, gy, radius, t, ghost, tilt, this.light.emitters, px, py)
      if (hunter && r.victim >= 0) ring(g, POUNCE, '#ffcb78', 0.12, r.grab / r.hold)
      if (r.dash > 4.6 && !gentle.matches) {
        const fade = (r.dash - 4.6) / 0.4
        const trail = Math.min(1, (5 - r.dash) / 0.18)
        for (let j = 1; j <= 9; j++) {
          const d = trail * 0.21 * j
          const q = { x: g.x - d * Math.cos(g.a), y: g.y - d * Math.sin(g.a) }
          c.globalAlpha = fade * trail * (1 - j / 10)
          glow(c, px(q), py(q, 0.63), 0.41 * scale, '#8affeaeb')
        }
        c.globalAlpha = 1
      }
      if (r.lit) {
        const hit = me === -1 ? ghostHealth(r) + ' HP' : 'LIT'
        label(g, hit, gold, py(g, 3) < 28 * pixel ? -1.45 : 3, 0.65)
      }
      c.restore()
      if (me === r.ghostId && r.victim < 0) {
        ring(g, POUNCE, '#80fde2bf', 0.06)
        const a = g.a
        const arrow = { x: g.x + 0.95 * Math.cos(a), y: g.y + 0.95 * Math.sin(a) }
        c.save()
        c.translate(px(arrow), py(arrow))
        c.rotate(Math.atan2(tilt * Math.sin(a), Math.cos(a)))
        c.fillStyle = mint
        c.beginPath()
        c.moveTo(0.17 * scale, 0)
        c.lineTo(-0.13 * scale, -0.17 * scale)
        c.lineTo(-0.13 * scale, 0.17 * scale)
        c.fill()
        c.restore()
      }
    }
    if (self && !hunter && !full && !self.down && !self.caught && !closeUp) {
      const rescue = rescueTarget(r, self)
      const goal =
        rescue ??
        (self.battery < 7
          ? r.active.map((i) => stations[i]).sort((a, b) => distance(self, a) - distance(self, b))[0]
          : undefined)
      if (goal && distance(goal, self) > 2.2) {
        const angle = Math.atan2((goal.y - self.y) * tilt, goal.x - self.x)
        c.save()
        c.translate(px(self), py(self))
        c.rotate(angle)
        c.fillStyle = rescue ? '#ff9abc' : mint
        c.beginPath()
        c.moveTo(1.67 * scale, 0)
        c.lineTo(1.5 * scale, -0.085 * scale)
        c.lineTo(1.5 * scale, 0.085 * scale)
        c.fill()
        c.restore()
      }
    }
    if (me === -1)
      this.labels.draw(
        c,
        team.map((keeper) => ({ keeper, x: px(keeper), y: py(keeper, 1.03) })),
        scale,
        big,
        now,
        locators,
        this.showSymbols,
      )
    this.rings.flush()
    this.scene.render()
  }
}
