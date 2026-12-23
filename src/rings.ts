import type { Scene } from '@babylonjs/core/scene'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import type { Point } from './game.ts'

// One ground-plane quad per indicator. Depth testing lets the actual paws,
// lantern, sweater and nearby scenery hide the parts of a ring behind them.
const capacity = 48
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
]
export class FloorRings {
  private mesh: Mesh
  private pos = new Float32Array(capacity * 12)
  private colors = new Float32Array(capacity * 16)
  private arcs = new Float32Array(capacity * 8)
  private count = 0

  constructor(scene: Scene) {
    const mesh = (this.mesh = new Mesh('floor indicators', scene))
    mesh.alwaysSelectAsActiveMesh = true
    mesh.isPickable = false
    mesh.setVerticesData('position', this.pos, true)
    mesh.setVerticesData('color', this.colors, true)
    mesh.setVerticesData('uv2', this.arcs, true)
    mesh.setVerticesData('uv', Array.from({ length: capacity }, () => corners).flat(2))
    mesh.setIndices(
      Array.from({ length: capacity }, (_, i) => [0, 1, 2, 0, 2, 3].map((j) => 4 * i + j)).flat(),
    )
    const material = new ShaderMaterial(
      'rings',
      scene,
      {
        vertexSource: `
        precision highp float;
        attribute vec3 position;
        attribute vec4 color;
        attribute vec2 uv,uv2;
        uniform mat4 viewProjection;
        varying vec4 tint,arc;
        void main(){
          gl_Position=viewProjection*vec4(position,1.);
          arc=vec4(uv,uv2);
          tint=color;
        }`,
        fragmentSource: `
        precision highp float;
        varying vec4 tint,arc;
        void main(){
          float edge=abs(length(arc.xy)-(1.-arc.z));
          if(edge>arc.z) discard;
          if(arc.w<1. && fract(atan(arc.x,-arc.y)/6.2831853+1.)>arc.w) discard;
          gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.45*arc.z,arc.z,edge)));
        }`,
      },
      {
        attributes: ['position', 'uv', 'uv2', 'color'],
        uniforms: ['viewProjection'],
        needAlphaBlending: true,
      },
    )
    material.backFaceCulling = false
    mesh.material = material
    mesh.setEnabled(false)
  }

  add(
    p: Point,
    y: number,
    radius: number,
    thickness: number,
    hex: string,
    alpha: number,
    fraction: number,
  ) {
    if (fraction <= 0 || alpha <= 0 || this.count >= capacity) return
    const rgb = Number.parseInt(hex.slice(1, 7), 16)
    if (hex.length === 9) alpha *= Number.parseInt(hex.slice(7), 16) / 255
    const half = thickness * 0.67,
      outer = radius + half
    for (let i = 0; i < 4; i++) {
      const [u, v] = corners[i],
        j = this.count * 4 + i
      this.pos[3 * j] = p.x + u * outer
      this.pos[3 * j + 1] = y
      this.pos[3 * j + 2] = -p.y - v * outer
      this.colors[4 * j] = (rgb >> 16) / 255
      this.colors[4 * j + 1] = ((rgb >> 8) & 255) / 255
      this.colors[4 * j + 2] = (rgb & 255) / 255
      this.colors[4 * j + 3] = alpha
      this.arcs[2 * j] = half / outer
      this.arcs[2 * j + 1] = fraction
    }
    this.count++
  }
  flush() {
    this.mesh.setEnabled(this.count > 0)
    if (!this.count) return
    this.pos.fill(0, this.count * 12)
    this.mesh.updateVerticesData('position', this.pos)
    this.mesh.updateVerticesData('color', this.colors)
    this.mesh.updateVerticesData('uv2', this.arcs)
    this.count = 0
  }
}
