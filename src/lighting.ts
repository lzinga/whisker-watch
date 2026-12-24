import { tower, cottage, reach, arc } from './beacon.ts'
import { castShadows } from './shadows.ts'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import { groundPath } from './contours.ts'
import { layouts, terrain, type Layout, type Terrain } from './layout.ts'
import {
  ray,
  lens,
  goldAngle,
  goldFocusAngle,
  focusAngle,
  lampOn,
  lampPower,
  type Actor,
  type Round,
  type Point,
} from './game.ts'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import type { Scene } from '@babylonjs/core/scene'

const clamp = (n: number) => Math.max(0, Math.min(1, n))
function lampsFor(hall: Layout) {
  return [
    ...hall.lamps.map(([x, y]) => ({
      x: hall.ground ? x : x === 1 ? 0.14 : x === hall.width - 1 ? hall.width - 0.14 : x,
      y: hall.ground ? y : y === 1 ? 0.14 : y === hall.height - 1 ? hall.height - 0.14 : y,
      z: 1.49,
    })),
    ...(hall === layouts.bay
      ? []
      : hall === layouts.waves
        ? [
            [8.6, 9.2, 5.61],
            [11.4, 10.25, 0.92],
            [10.5, 22.55, 3.28],
            [24, 15, 3.64],
            [7.25, 16.04, 1.53],
            [40.65, 16.09, 1.53],
            [24, 28.52, 1.45],
            [37.2, 19.94, 5.41],
            [32, 9, 0.82],
            [40, 9, 0.82],
          ].map(([x, y, z]) => ({ x, y, z }))
        : hall.walls
            .slice(0, 4)
            .flatMap(([x, y]) => [-1, 1].map((s) => ({ x: x + s * 2.52, y: y + 1.07, z: 1.08 })))),
  ]
}
function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}
export function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}

// Generate the penumbra once per lens. The center is warm and bright,
// with no solid boundary at maximum range. Wall clipping happens per frame.
function falloff(half: number) {
  const edge = 256,
    ctx = canvas(edge, edge * 2)
  const pixels = ctx.createImageData(edge, edge * 2)
  for (let x = 0; x < edge; x++)
    for (let y = 0; y < edge * 2; y++) {
      const a = Math.abs(Math.atan2(y - edge, x)) / half,
        d = Math.hypot(x, y - edge) / edge
      if (a >= 1 || d >= 1) continue
      const side = 1 - a * a
      const radial = (1 - d * d) ** 2
      const i = (y * edge + x) * 4
      pixels.data[i] = 255 * clamp(radial * (1 - 0.24 * d) * side * (1.65 - 0.65 * side))
      pixels.data[i + 3] = 255
    }
  ctx.putImageData(pixels, 0, 0)
  return ctx.canvas
}
function clip(c: CanvasRenderingContext2D, k: Actor, d: number, half: number, board: Terrain) {
  c.beginPath()
  c.moveTo(k.x, k.y)
  const count = half > 1 ? 80 : 56
  for (let i = 0; i <= count; i++) {
    const angle = k.a + half * ((i * 2) / count - 1),
      r = ray(k, angle, d, board)
    c.lineTo(k.x + r * Math.cos(angle), k.y + r * Math.sin(angle))
  }
  c.closePath()
  c.clip()
}

export function beamEnd(k: Actor) {
  const [length] = lens(k)
  return { x: k.x + Math.cos(k.a) * length, y: k.y + Math.sin(k.a) * length }
}

export class Lighting {
  emitters: Point[] = []
  surface: DynamicTexture
  light: DynamicTexture
  wide = falloff(0.54)
  focused = falloff(focusAngle)
  private golden?: HTMLCanvasElement
  private goldenFocus?: HTMLCanvasElement
  last = -100
  private lensMode = 0
  private localAim = 0
  private tvAim = new Map<number, { angle: number; focus: boolean; gold: boolean }>()
  private fullSight = false
  plan?: Layout
  lanterns: ReturnType<typeof lampsFor> = []
  models: Map<string, Mesh>
  constructor(scene: Scene, models: Map<string, Mesh>) {
    this.models = models
    this.surface = new DynamicTexture('skylights', { width: 900, height: 600 }, scene, false)
    this.light = new DynamicTexture('lanterns', { width: 600, height: 400 }, scene, false)
    this.surface.wrapU = this.surface.wrapV = this.light.wrapU = this.light.wrapV = 0
    this.surface.update(false)
    this.light.update(false)
  }
  // Static skylight, candle pools and soft occlusion are evaluated once
  // in world coordinates. No per-lamp draw calls or shadow maps on phones.
  bake(hall: Layout) {
    this.plan = hall
    this.lanterns = lampsFor(hall)
    this.reset()
    const ctx = this.surface.getContext() as unknown as CanvasRenderingContext2D
    const w = 900,
      h = 600
    // Bake soft shadows from the actual island outlines once, outside the
    // per-frame flashlight pass. No rectangular shadows around curved rides.
    let mask: Uint8ClampedArray | undefined
    if (hall.ground) {
      const path = groundPath(hall.ground),
        shade = canvas(w, h)
      shade.setTransform(w / hall.width, 0, 0, h / hall.height, 0, 0)
      path.rect(-5, -5, hall.width + 10, hall.height + 10)
      shade.fillStyle = '#fff'
      shade.shadowColor = '#fff'
      shade.shadowBlur = 16
      shade.shadowOffsetX = 5
      shade.shadowOffsetY = 8
      shade.fill(path, 'evenodd')
      mask = shade.getImageData(0, 0, w, h).data
    }
    const projected = castShadows(hall, this.models, w, h)
    const field = ctx.createImageData(w, h)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = (i * hall.width) / w,
          y = (j * hall.height) / h,
          index = 4 * (j * w + i)
        let nearest = Math.min(x, y, hall.width - x, hall.height - y),
          shadow = 0
        if (mask) {
          shadow = mask[index + 3] / 255
          nearest = (1 - shadow) * 1.4
        } else
          for (const [cx, cy, dx, dy] of hall.walls) {
            const u = x - cx,
              v = y - cy,
              a = dx * 0.5,
              b = dy * 0.5
            nearest = Math.min(nearest, Math.max(Math.abs(u) - a, Math.abs(v) - b))
            shadow = Math.max(
              shadow,
              clamp(1 - Math.max(Math.abs(u - 0.28) - a, Math.abs(v - 0.5) - b) * 1.75),
            )
          }
        const ao = 0.35 + 0.65 * (1 - Math.exp(-Math.max(0, nearest) * 3.7))
        const cast = projected[index + 3] / 255
        // Back wall windows have three narrow panes, a cross rail and deep
        // jambs. Their shadows diverge and soften across the polished floor.
        const u = x + 0.45 * y,
          pane = Math.abs((u % 2) - 1),
          blur = 0.035 + y * 0.024
        const lead = Math.min(Math.abs(pane - 0.196), Math.abs(pane - 0.59))
        const window =
          clamp(0.5 + (0.61 - pane) / (blur * 2)) *
          (0.36 + 0.64 * clamp(lead / blur)) *
          (0.33 + 0.67 * clamp(Math.abs(y - 2.36) / 0.16)) *
          (0.21 + 0.79 * clamp((5.9 - y) / 1.45)) *
          (0.48 + 0.52 * (0.5 + 0.5 * Math.cos(u * 1.047 - 3)))
        const moon = mask
          ? (0.19 + 0.15 * Math.cos(x * 0.68 + y * 0.46) + 0.07 * Math.sin(1.31 * x - 0.4 * y)) *
            (1 - 0.73 * shadow)
          : window *
            Math.exp(-0.128 * y) *
            (0.79 + 0.15 * Math.cos(0.86 * x + y) + 0.06 * Math.cos(0.28 * x + 2.37 * y)) *
            (1 - shadow * 0.68)
        field.data[index] = 255 * (0.22 + 0.78 * ao) * (1 - 0.27 * shadow) * (1 - 0.47 * cast)
        field.data[index + 1] = 255 * moon * (1 - 0.81 * cast)
        field.data[index + 3] = 255
      }
    ctx.putImageData(field, 0, 0)
    ctx.setTransform(w / hall.width, 0, 0, h / hall.height, 0, 0)
    ctx.globalCompositeOperation = 'lighter'
    for (const lamp of this.lanterns) {
      const radius = lamp.z > 1.3 ? 3.95 : 2.5
      glow(ctx, lamp.x, lamp.y, radius, '#0000cf')
      glow(ctx, lamp.x, lamp.y, radius * 0.44, '#00009b')
    }
    if (hall === layouts.waves) {
      for (const [x, y, w, d] of hall.walls.slice(0, 4)) {
        glow(ctx, x, y, 0.84 * Math.max(w, d), '#00c300')
        glow(ctx, x + w * 0.46, y, 3.45, '#009700')
        glow(ctx, x - w * 0.46, y, 3.45, '#009700')
      }
      for (const [x, y] of hall.walls.slice(4, 7)) glow(ctx, x, y, 4.68, '#0000bc')
    }
    if (!hall.ground) {
      for (const [i, { x, y }] of hall.exhibits.entries()) {
        // Separate pin spots keep the brass and bones readable in silhouette.
        glow(ctx, x, y, 3.65, i === 2 ? '#0000dd' : '#00da00')
        glow(ctx, x - 1.35, y - 0.25, 1.94, '#005e00')
        glow(ctx, x + 1.48, y + 0.12, 1.76, '#000066')
      }
      glow(ctx, hall.width / 2, hall.height / 2, hall.width * 0.21, '#006e00')
    }
    if (hall === layouts.grand) {
      // Cool case lights and a warm pool around the armillary mark the long routes.
      for (const [x, y] of hall.walls.slice(18, 24)) glow(ctx, x, y, 3.4, '#00ae00')
      const [x, y] = hall.walls[24]
      glow(ctx, x, y, 4.2, '#0000b5')
    }
    this.surface.update(false)
  }
  reset() {
    this.last = -100
  }
  update(r: Round, me: number, now: number) {
    const hall = layouts[r.variant]
    if (this.plan !== hall) this.bake(hall)
    // Refresh immediately on a lens switch or a quick local sweep, even
    // between regular texture updates on a high refresh rate phone.
    const self = r.keepers.find((k) => k.id === me)
    const mode = self && lampOn(self) ? (self.focus ? 2 : 1) : 0
    const aim = mode ? self!.a : 0
    const fullSight = me === r.ghostId || !!r.result
    const elapsed = now - this.last
    // The TV has no local actor. Track every keeper's direction and lens,
    // so an aim change is painted with the same frame as the hit.
    let changed = false
    if (me === -1) {
      for (const k of r.keepers) {
        if (!lampOn(k)) {
          if (this.tvAim.delete(k.id)) changed = true
          continue
        }
        const previous = this.tvAim.get(k.id)
        if (previous?.angle === k.a && previous.focus === k.focus && previous.gold === !!k.gold) continue
        this.tvAim.set(k.id, { angle: k.a, focus: k.focus, gold: !!k.gold })
        changed = true
      }
    }
    if (
      !changed &&
      elapsed < 32 &&
      fullSight === this.fullSight &&
      mode === this.lensMode &&
      Math.abs(aim - this.localAim) < 0.12
    )
      return
    this.lensMode = mode
    this.localAim = aim
    const c = this.light.getContext() as unknown as CanvasRenderingContext2D
    c.setTransform(600 / hall.width, 0, 0, 400 / hall.height, 0, 0)
    // Only the green channel remembers where the team walked. Erase beam
    // light and contact shadows every frame, even when changing roles.
    const remember = !fullSight && !this.fullSight && this.last >= 0 && elapsed < 1500
    const fade = Math.round(255 * Math.exp(-elapsed / (r.dark ? 150 : 410)))
    c.globalCompositeOperation = remember ? 'multiply' : 'source-over'
    c.fillStyle = fullSight ? '#00c600' : remember ? `rgb(0,${fade},0)` : '#000'
    c.fillRect(0, 0, hall.width, hall.height)
    this.last = now
    this.fullSight = fullSight
    c.globalCompositeOperation = 'lighter'
    const board = terrain(r)
    for (const k of r.keepers) {
      if (!k.online || k.down) continue
      const power = lampPower(k)
      const [range] = lens(k)
      c.save()
      // Cone, spill and personal light share the keeper's visible floor.
      // The hand can reach into scenery, but never shine through a gate.
      const radius = r.dark ? 1.65 : 2.12 + 1.03 * power
      clip(c, k, power ? Math.max(radius, range) : radius, Math.PI, board)
      if (!fullSight) {
        // Take the union of sightlines without accumulating extra brightness
        // when two keepers pass or one stands still.
        const sight = c.createRadialGradient(k.x, k.y, 0, k.x, k.y, radius)
        sight.addColorStop(0, '#00e000')
        sight.addColorStop(0.32, '#00c000')
        sight.addColorStop(1, '#000')
        c.globalCompositeOperation = 'lighten'
        c.fillStyle = sight
        c.fillRect(k.x - radius, k.y - radius, 2 * radius, 2 * radius)
        c.globalCompositeOperation = 'lighter'
      }
      if (power) {
        c.globalAlpha = power
        const source = this.emitters[k.cat]
        const end = beamEnd(k)
        const x = k.x + (source.x - k.x) * 0.19
        const y = k.y + (source.y - k.y) * 0.19
        // The map uses additive compositing. Fade RGB to black without
        // simultaneously fading alpha and squaring the light falloff.
        const pool = c.createRadialGradient(x, y, 0, x, y, 1.17)
        pool.addColorStop(0, '#780000')
        pool.addColorStop(0.45, '#4b0000')
        pool.addColorStop(0.8, '#1b0000')
        pool.addColorStop(1, '#000000')
        c.fillStyle = pool
        c.fillRect(x - 1.17, y - 1.17, 2.34, 2.34)
        glow(c, source.x, source.y, 0.58, '#960000')
        // Shear the falloff from the moving glass to the fixed aim point.
        // The far end stays on the stick axis, at the original range.
        c.transform(
          (end.x - source.x) / range,
          (end.y - source.y) / range,
          -Math.sin(k.a),
          Math.cos(k.a),
          source.x,
          source.y,
        )
        const cone = k.gold
          ? k.focus
            ? (this.goldenFocus ??= falloff(goldFocusAngle))
            : (this.golden ??= falloff(goldAngle))
          : k.focus
            ? this.focused
            : this.wide
        c.drawImage(cone, 0, -range, range, 2 * range)
        if (k.gold) {
          c.globalAlpha = 0.68
          c.drawImage(cone, 0, -range, range, 2 * range)
        }
      }
      c.restore()
    }
    for (const k of r.keepers) if (k.online) glow(c, k.x, k.y, 0.57, '#0000ff')
    this.light.update(false)
  }
}

export const vertexSource = `
precision highp float;
attribute vec3 position,normal;
attribute vec4 color;
uniform mat4 world,viewProjection;
uniform float time,kind,surge;
varying vec3 p,n;
varying vec4 tint;
void main(){
 vec3 v=position;
 if(kind>2.5&&color.a<.5){
   float wave=(15.-v.z)*3.5-time*3.8+.33*sin((24.+v.x)*2.+time);
   v.y+=(.074+.128*surge)*sin(wave)+.022*sin(wave*2.14);
 }
 vec4 pos=world*vec4(v,1.);
 p=pos.xyz;
 n=normalize(mat3(world)*normal);
 tint=color;
 gl_Position=viewProjection*pos;
}`
export const fragmentSource = `
precision highp float;
varying vec3 p,n;
varying vec4 tint;
uniform float kind,flash,time,opacity,power,park,surge,dawn;
uniform vec4 beacon;
uniform sampler2D light,surface;
uniform vec2 dimensions;
void main(){
 vec3 N=normalize(n);
 float key=max(0.,dot(N,normalize(vec3(-.55,.83,-.52))));
 float rim=max(0.,dot(N,normalize(vec3(.38,.48,.8))));
 vec3 col=tint.rgb*(vec3(.61,.60,.72)+vec3(.53,.51,.42)*key)+vec3(.1,.21,.25)*pow(rim,3.);
 vec2 uv=vec2(p.x,-p.z)/dimensions;
 vec3 l=texture2D(light,uv).rgb;
 vec3 b=texture2D(surface,uv).rgb;
 float alpha=1.;
 if(kind>.5 && kind<1.5){
   float h=smoothstep(.04,1.33,p.y);
   float shade=mix(b.r,1.,smoothstep(.05,.52,p.y));
   float candle=power*b.b*(.955+.045*sin(time*4.3+p.x*7.)+.018*sin(time*9.3-p.z));
   float sky=b.g*(.91+.09*sin(time*.7+p.z*.81));
   // The lantern can light a floor in a display's shadow. Its mask still stops at walls.
   float beam=l.r*(1.+.31*(1.-l.r));
   float reveal=smoothstep(.0,.52,beam);
   shade=mix(shade,1.,.8*reveal);
   float shadow=(1.-smoothstep(.02,.73,l.g))*(1.-reveal)*(1.-.76*clamp(candle+sky,0.,1.));
   vec3 ambient=vec3(.29,.34,.56)+vec3(.19,.21,.29)*l.g+vec3(.27,.24,.25)*h;
   vec3 lamp=vec3(1.34,.68,.18)*candle;
   vec3 blue=mix(vec3(.36,.70,1.05),vec3(.16,.46,.65),park)*sky;
   vec3 raw=col;
   float lit=min(1.,l.g+.7*beam);
   float visibleArea=.17+.62*lit+power*(.245+.19*h+.17*park+.24*sky+.15*candle);
   col=raw*(ambient+lamp+blue)*shade*min(1.,visibleArea);
   col+=vec3(.24,.095,.018)*candle*candle*shade+vec3(.043,.102,.164)*sky*(.3+.7*power);
   if(beacon.w>.5){
     col+=power*raw*vec3(.17,.25,.25)*(.45+.55*shade);
     col+=power*vec3(.022,.06,.074)*(.4+.6*shade);
   }
   // Keep self-lit porcelain bulbs, window glass and bulbs on the moving
   // rides luminous against the deeper shadows, even far from the cats.
   float chase=park*(.96+.12*sin(p.x*3.+p.z*1.35+p.y*2.-time*3.1))+(1.-park);
   col=mix(col,tint.rgb*vec3(.99,1.,1.07)*(.12+.89*power*chase),tint.a);
   // A cool edge catches the upper profile of leaves, rails and skeletons.
   col+=h*power*vec3(.052,.106,.146)*pow(rim,3.);
   vec2 q=vec2(p.x,-p.z);
   if(p.y<.12){
     float grain=sin(q.x*4.7+cos(q.y*3.4))+.6*sin(q.x*11.2+q.y*4.8);
     col*=1.+.026*grain;
     // Reflections stretch towards the camera and break at the tile bevels.
     vec2 drift=vec2(.025*grain,1.05+.056*grain);
     float shine=texture2D(surface,uv-drift/dimensions).b;
     vec2 tile=abs(fract(q)-.5);
     float seam=smoothstep(.455,.499,max(tile.x,tile.y));
     float polished=(1.-beacon.w)*(1.-.62*park)*(1.-.68*seam)*shade*(1.-smoothstep(.001,.016,p.y));
     col+=power*polished*(vec3(.41,.185,.032)*pow(shine,4.)*(.92+.08*grain)+
       vec3(.095,.17,.215)*sky*sky);
     col+=power*vec3(.026,.038,.068)*seam*sky*(1.-park-beacon.w);
     if(park>.5){
       // Rose and turquoise bulbs from the wheel and carousel spill on the midway.
       float phase=sin(2.7*q.x+q.y+time*.72);
       vec2 wheel=q-vec2(10.5,22.55), tent=q-vec2(24.,15.);
       float wash=exp(-dot(wheel,wheel)*.04)+.85*exp(-dot(tent,tent)*.053);
       col+=power*wash*mix(vec3(.025,.096,.162),vec3(.22,.029,.091),.5+.4*phase);
     }
   }
   col*=mix(vec3(1.),vec3(.69,.73,.80),shadow*(1.-.36*h)*(1.-tint.a));
   float amber=min(l.g,beam*1.8)*(1.-smoothstep(.4,.84,beam));
   col+=beam*(vec3(.55,.36,.12)+tint.rgb*vec3(.82,.76,.41))
       +vec3(.17,.045,-.046)*amber;
   col+=vec3(.24,.32,.49)*flash*(.4+.6*shade);
   col*=1.-(.78-.25*reveal)*l.b;
   col+=vec3(.012,.019,.052)*(1.-.28*shadow);
 }else if(kind>2.5){
   vec2 q=vec2(p.x,-p.z);
   if(beacon.w>.5){
     // A second surface follows the rocks. Breakers travel across it in bands.
     float swell=sin(.88*q.x+1.63*q.y-time*1.2)+.56*cos(2.6*q.y+.51*q.x+time*.51);
     float bend=sin(q.x*1.91+time*.7+1.8*swell)+sin(6.4*q.y-time*.95);
     float wave=sin(11.2*q.y+1.17*bend+time*1.2+.93*sin(1.61*q.x-q.y*.58))+.51*cos(q.x*6.6+q.y*13.+time+swell);
     float foam=smoothstep(.72,1.51,wave)*(.3+.7*smoothstep(-.5,1.4,swell));
     float edge=smoothstep(0.,6.,length(max(max(-q,q-dimensions),vec2(0.))));
     col=vec3(.043,.19,.272)+vec3(.019,.054,.062)*(swell*.49+wave*.23)+foam*vec3(.032,.088,.108);
     float froth=clamp(2.*tint.a-1.,0.,1.);
     float curl=sin(q.x*5.52+q.y*4.1+1.86*bend-time)+sin(q.y*9.1+swell*2.42-time*.84);
     float breaker=smoothstep(.43,.77,froth+.10*curl+.075*wave+.07*swell);
     col+=vec3(.45,.69,.67)*(.38*froth+.66*breaker+foam*.095);
     float reflection=texture2D(surface,clamp(uv+vec2(bend*.26,-1.56+.36*swell)/dimensions,vec2(0.),vec2(1.))).b;
     col+=power*vec3(.77,.33,.072)*reflection*reflection*smoothstep(-.12,1.65,wave);
     col=mix(col*(.43+.57*power)+flash*vec3(.2,.32,.39),vec3(.027,.055,.136),edge);
   }else if(tint.a>.5){
     // The lake ripples more gently than the surf pool. Fade into night
     // beyond the playable island, including on wide landscape displays.
     vec2 outside=max(max(-q,q-dimensions),vec2(0.));
     float edge=smoothstep(.0,6.8,length(outside));
     float swirl=sin(q.y*3.8+time*.64)+cos(q.x*1.3-time*.55);
     float glint=sin(q.y*15.1+swirl*2.+time*1.3)+.8*cos(q.x*3.1+time*.9+3.*sin(q.y*8.));
     float shimmer=smoothstep(1.25,1.8,glint)*smoothstep(-.32,1.83,swirl);
     col=tint.rgb*(.44+.06*swirl+.045*glint)+vec3(.11,.27,.32)*shimmer;
     // Sample the warm shoreline light map up-wave. The changing water
     // normal displaces and breaks each reflection into fine streaks.
     vec2 reflectUV=clamp(uv,vec2(0.),vec2(1.));
     vec2 refraction=vec2(.28*glint+.09*swirl,-1.2+.4*swirl)/dimensions;
     float reflection=texture2D(surface,reflectUV+refraction).b;
     float glints=smoothstep(.16,1.63,glint);
     col+=power*vec3(.84,.39,.094)*reflection*reflection*(.06+.9*glints);
     col+=vec3(.049,.19,.28)*smoothstep(.34,1.8,glint)*(.5+.5*sin(time*.39+q.x*.4));
     col+=vec3(.12,.22,.33)*flash;
     col=mix(col,vec3(.035,.05,.14),edge);
   }else{
   float phase=q.y*3.5-time*3.8+.33*sin(q.x*2.+time);
   vec2 drift=q+vec2(.17*time,-.48*time);
   float crossWave=sin(2.6*drift.x+1.2*cos(drift.y*3.17)+time*.67);
   float curl=sin(6.15*q.x-1.96*time+.82*sin(4.13*q.y+time))+.6*cos(q.y*5.16-q.x*3.34-time);
   float ripples=sin(9.8*drift.y+crossWave+curl*.43)+.52*sin(12.6*drift.x+2.22*crossWave+q.y*18.);
   float whitecap=smoothstep(.85,1.16,sin(phase+.18*curl)+.106*ripples+.068*crossWave);
   float shore=smoothstep(5.,10.75,q.y);
   float glitter=smoothstep(1.12,1.45,ripples)*smoothstep(-.76,1.,curl);
   col=mix(vec3(.012,.13,.36),vec3(.034,.71,.76),shore*.84+.11*sin(phase)+.043*curl+.031*ripples);
   col+=vec3(.43,.56,.51)*(whitecap*(.69+surge)+.75*glitter);
   float edgeLights=pow(max(0.,1.-abs(abs(q.x-36.)-4.)*.94),3.);
   col+=vec3(.77,.38,.06)*edgeLights*(.18+.66*smoothstep(.1,1.5,ripples))*shore;
   col*=.27+power*.67;
   col+=vec3(.3,.32,.28)*(flash+l.r);
   }
 }else{
   col=mix(col,tint.rgb,tint.a);
   if(kind>-.5) {
     col+=vec3(.104,.057,.006)*l.r+.06*flash;
     col+=vec3(.14,.185,.21)*pow(rim,4.)+vec3(.15,.066,.012)*b.b*key*power;
   }
 }
 // The ground, exhibits and water share one moving layer of night mist.
 // Keep characters, recharge markers and other rescue cues above it.
 if((kind>.5 && kind<1.5) || kind>2.5){
   vec2 q=vec2(p.x,-p.z);
   float drift=sin(q.x*.37-q.y*.58-time*.21)+.6*sin(q.y*.84+q.x*.23+time*.15);
   float clouds=sin(q.x*.81+q.y*.57+time*.24+1.4*drift)
               +.65*sin(q.y*1.96-time*.34-.83*drift+.48*sin(q.x*1.39+q.y*.58));
   float veil=smoothstep(-1.65,1.65,clouds);
   float seen=max(smoothstep(.026,.65,l.g+.06*clouds*l.g),smoothstep(.006,.135,l.r));
   float fog=(1.-seen)*(1.-.85*clamp(flash,0.,1.))*(1.-.44*dawn);
   float height=smoothstep(.08,2.45,p.y);
   float density=fog*(.86+.14*veil-.24*height);
   if(beacon.w>.5) {
     // Moonlit cliffs and brass details stay legible through the mist.
     density*=kind>2.5?.36:mix(.53,.18,max(height,tint.a));
     if(kind<1.5){
       vec2 room=abs(q-vec2(30.,11.625));
       float indoor=1.-smoothstep(.0,.75,max(room.x-5.,room.y-4.625));
       float stove=exp(-.39*dot(q-vec2(26.5,8.5),q-vec2(26.5,8.5)));
       float flicker=.9+.09*sin(6.9*time)+.07*cos(15.6*time);
       col+=power*(tint.rgb*vec3(.32,.188,.054)+vec3(.047,.017,.0))*indoor;
       col+=power*vec3(.46,.17,.037)*stove*flicker;
       col+=power*vec3(.055,.054,.022)*tint.rgb*(.6+.4*key);
       if(p.y<-.3)col+=tint.rgb*vec3(.25,.28,.21)*(.2+.8*key);
     }
   }
   vec3 mist=mix(vec3(.026,.041,.106),vec3(.049,.122,.195),veil*veil);
   mist*=.43+.57*power;
   vec3 distant=col*vec3(.31,.41,.55)+mist;
   col=mix(col,distant,density);
   if(beacon.z>.5){
     vec2 v=q-vec2(${tower.x},${tower.y});
     float d=length(v);
     vec4 house=vec4(${cottage.map((x) => x.toFixed(2)).join(',')});
     bool inside=all(greaterThanEqual(q,house.xy))&&all(lessThanEqual(q,house.zw));
     float cone=smoothstep(${Math.cos(arc)},.996,dot(v,beacon.xy)/max(.01,d));
     float lightLevel=cone*(1.-smoothstep(${reach - 3}.,${reach}.,d))*smoothstep(2.4,7.,d);
     if(!inside)col+=lightLevel*(vec3(.38,.29,.092)+.23*col)*(.94+.06*clouds);
   }
   // First light reaches the back wall and the far shore before the floor.
   float sunrise=dawn*power*(1.-smoothstep(-.1,.66,uv.y));
   col+=sunrise*(vec3(.21,.085,.035)+.28*col)*(.52+.48*veil);
 }
 gl_FragColor=vec4(col,alpha);
}`
