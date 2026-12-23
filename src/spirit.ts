import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector'
import { distance, ray, sees, type Point, type Round } from './game.ts'
import { terrain } from './layout.ts'

// All reactions are cosmetic. Work only with the round the viewer can see.
export class SpiritMotion {
  private last = new Map<number, Point>()
  private alarm = 0
  private glance = 0
  private flinch = 0
  private readonly beams = new Map<number, number>()
  private lit = false
  private expression = new Vector4()
  private heading?: number
  private glide = 0
  private tail = new Vector3()

  reset() {
    this.last.clear()
    this.beams.clear()
    this.glance = this.alarm = this.flinch = 0
    this.heading = undefined
    this.glide = 0
    this.lit = false
  }

  pose(
    r: Round,
    ghost: Mesh,
    hands: Mesh[],
    material: ShaderMaterial,
    tilt: number,
    t: number,
    dt: number,
    still: boolean,
    victim?: TransformNode,
  ) {
    const g = r.ghost
    const board = terrain(r)
    let danger = 0,
      toward = 0
    for (const cat of r.keepers) {
      const beam = r.lit && sees(cat, g, board)
      if (!beam) this.beams.delete(cat.cat)
      else if (!this.beams.has(cat.cat)) this.beams.set(cat.cat, t)
      if (!cat.online || cat.down || cat.caught) continue
      const prev = this.last.get(cat.id)
      this.last.set(cat.id, { x: cat.x, y: cat.y })
      const d = distance(g, cat)
      if (d > 5.6 || d < 0.01) continue
      const x = (g.x - cat.x) / d,
        y = (g.y - cat.y) / d
      const movingIn = prev && (cat.x - prev.x) * x + (cat.y - prev.y) * y > 0.001
      const behind = g.walking && x * Math.cos(g.a) + y * Math.sin(g.a) > 0.32
      if (!beam && !(cat.walking && (movingIn || behind))) continue
      if (!beam && ray(cat, Math.atan2(y, x), d, board) < d) continue
      const threat = beam ? 1 : Math.min(0.88, (5.6 - d) * 0.26)
      if (threat > danger) {
        danger = threat
        toward = -x
      }
    }
    if (r.lit && !this.lit) this.flinch = 1
    this.lit = r.lit
    if (r.victim >= 0) danger = 0
    else if (r.lit) danger = 1
    else if (r.escape) danger = Math.max(danger, 0.7)
    const blend = (speed: number) => (still ? 1 : 1 - Math.exp(-dt * speed))
    const moving = g.walking && r.victim < 0
    const peek = moving ? (still ? 0 : Math.max(0, Math.cos(t * 2.42)) ** 9) : 1
    if (this.heading === undefined) this.glide = Number(moving)
    else this.glide += (Number(moving) - this.glide) * blend(10)
    this.alarm += (danger - this.alarm) * blend(danger > this.alarm ? 13 : 3.3)
    this.glance += (toward * danger * peek - this.glance) * blend(14)
    // The grab clock is shared across clients. Only the model lunges, so a
    // keeper aiming a rescue beam can still hit the real ghost.
    const lunge = victim ? (still ? 1 : Math.min(1, r.grab / 0.34)) : 0
    const reach = lunge * lunge * (3 - 2 * lunge)
    const spring = Math.sin(Math.PI * lunge)
    const grip = victim ? (still ? 1 : Math.min(1, Math.max(0, (r.grab - 0.16) / 0.26))) : 0
    const attack = victim ? Math.min(1, 0.6 + lunge * 1.5) : 0
    if (victim) this.alarm = this.glance = this.flinch = this.glide = 0
    this.flinch = Math.max(0, this.flinch - dt * 2.8)
    const fear = this.alarm
    const jump = still ? 0 : Math.sin(this.flinch * Math.PI)
    const beat = still ? 0 : Math.sin(3 * t)
    const flutter = still ? 0 : Math.sin(15 * t) * fear
    const blink = Math.max(0, 1 - Math.abs((t % 4.65) - 2.78) / 0.105) * (1 - fear)
    const gaze = this.glance + 0.18 * (1 - fear) * Math.cos(g.a)
    this.expression.set(blink * (1 - attack), fear, +r.lit, gaze * (1 - attack))
    // Favor a three-quarter profile on sideways runs. Follow the shortest
    // turn across the angle seam, even when a keeper is directly behind.
    const face = g.a - Math.PI / 2
    const target = moving
      ? face - 0.46 * Math.sin(face) - 0.21 * this.glance
      : -0.32 * Math.cos(g.a) * (1 - fear) - 0.38 * this.glance
    this.heading ??= target
    const turn = target - this.heading
    this.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend(15)
    const pitch = Math.asin(tilt) - 0.09
    const flightPitch = 0.4 + 0.34 * Math.min(0, Math.cos(this.heading))
    ghost.rotation.x = pitch + (flightPitch - pitch) * this.glide + 0.08 * jump - 0.12 * spring
    if (victim) this.heading = Math.atan2(Math.sin(this.heading), Math.cos(this.heading))
    ghost.rotation.y = this.heading * (1 - reach)
    ghost.rotation.z = 0.052 * beat + 0.056 * flutter + 0.11 * jump
    const lift = 0.78 * (ghost.scaling.y - 1) + 0.12 * this.glide
    ghost.position.set(g.x + 0.021 * flutter, 0.22 + lift + 0.085 * beat + 0.14 * jump + 0.04 * fear, -g.y)

    const squeeze = still ? 0 : Math.sin(t * 11) * grip
    if (victim) {
      // Rise above the head, then pull both hands in as the cat struggles.
      const size = ghost.scaling.x
      const chest = victim.position.y + 1.52 * victim.scaling.y
      ghost.position.x += (victim.position.x - ghost.position.x) * reach + 0.036 * squeeze * size
      ghost.position.y +=
        (chest + 0.38 * size - 0.78 - ghost.position.y) * reach + size * (0.54 * spring + 0.03 * squeeze)
      ghost.position.z += (victim.position.z + 0.81 * size - ghost.position.z) * reach
      ghost.rotation.z += 0.18 * spring * Math.cos(g.a) + 0.04 * squeeze
    }

    // Sweep the curl behind the body, leaving a little side curl on runs
    // toward the camera. The sparkles track the same moving tip.
    const tailTurn = (-Math.PI / 2) * this.glide * (1 - 0.78 * Math.max(0, Math.cos(this.heading)) ** 3)
    material
      .setFloat('surge', tilt)
      .setFloat('attack', attack)
      .setFloat('tailTurn', tailTurn)
      .setVector4('expression', this.expression)
    this.tail.set(0.94 * Math.cos(tailTurn), -0.53 + 0.16 * fear, -0.94 * Math.sin(tailTurn))
    for (const [i, hand] of hands.entries()) {
      const s = i ? 1 : -1
      const wave = still ? 0 : Math.sin(t * 3.7 + s * 0.8)
      hand.position.set(
        s * (0.398 + 0.09 * spring + 0.008 * squeeze),
        0.72 + 0.025 * wave + 0.11 * spring - 0.095 * grip,
        -0.022 - 0.18 * grip,
      )
      hand.scaling.x = 1 + 0.34 * spring + 1.38 * grip
      hand.scaling.y = hand.scaling.z = 1 + 0.32 * grip
      hand.rotation.z =
        s *
        (0.15 * wave * (1 - grip) +
          0.97 * fear +
          0.24 * flutter +
          0.24 * jump +
          0.78 * spring -
          1.53 * grip -
          0.035 * squeeze)
      hand.rotation.y = s * (0.12 + 0.25 * fear + 0.66 * grip)
    }
  }

  // Work in projected ghost radii. Both the initial shower and the steady
  // stream curl into the glass, even as the keeper turns or walks.
  private collect(
    c: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    age: number,
    seed: number,
    size: number,
  ) {
    const opacity = c.globalAlpha
    const distance = Math.hypot(dx, dy)
    const travel = 0.38 + Math.min(0.25, 0.07 * distance)
    c.save()
    c.globalCompositeOperation = 'lighter'
    c.lineCap = 'round'
    for (let i = 0; i < (age < travel + 0.12 ? 20 : 11); i++) {
      const burst = i >= 11
      const phase = (age - (burst ? (i - 11) * 0.012 : i * 0.055)) / travel
      if (phase < 0 || (burst && phase >= 1)) continue
      const f = phase % 1
      const angle = i * 2.4 + seed * 1.8 + Math.floor(phase) * 1.2
      const x0 = 0.4 * Math.cos(angle),
        y0 = 0.39 * Math.sin(angle)
      const bow = (burst ? 1.3 : 0.57) * Math.sin(angle * 3.17)
      const x1 = 0.4 * dx + x0 * 1.35 - (bow * dy) / (distance + 0.1)
      const y1 = 0.4 * dy + y0 * 1.35 + (bow * dx) / (distance + 0.1) - 0.22
      const u = f * (0.44 + 0.56 * f),
        v = 1 - u
      const x = v * v * x0 + 2 * v * u * x1 + u * u * dx
      const y = v * v * y0 + 2 * v * u * y1 + u * u * dy
      const tail = (burst ? 0.058 : 0.035) * (0.5 + f)
      const radius = Math.max(1.6 / size, i % 3 ? 0.038 : 0.07) * (1 - 0.47 * u)
      c.globalAlpha = opacity * Math.min(1, f * 7, (1 - f) * 13)
      c.strokeStyle = i % 3 ? '#ffbf4e' : '#67eaff'
      c.lineWidth = radius * 0.46
      c.beginPath()
      c.moveTo(x - tail * (v * (x1 - x0) + u * (dx - x1)), y - tail * (v * (y1 - y0) + u * (dy - y1)))
      c.lineTo(x, y)
      c.stroke()
      c.fillStyle = '#fffbd3'
      c.beginPath()
      c.moveTo(x, y - 1.6 * radius)
      c.quadraticCurveTo(x, y, x + radius, y)
      c.quadraticCurveTo(x, y, x, y + 1.6 * radius)
      c.quadraticCurveTo(x, y, x - radius, y)
      c.quadraticCurveTo(x, y, x, y - 1.6 * radius)
      c.fill()
    }
    if (age >= travel) {
      c.globalAlpha = opacity * (0.44 + 0.14 * Math.sin(27 * age))
      const glow = c.createRadialGradient(dx, dy, 0, dx, dy, 0.22)
      glow.addColorStop(0, '#fffed1')
      glow.addColorStop(1, '#ffc74d00')
      c.fillStyle = glow
      c.fillRect(dx - 0.22, dy - 0.22, 0.44, 0.44)
    }
    c.restore()
  }

  // Called inside the reveal mask so sparkles cannot give away a hidden ghost.
  shimmer(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    t: number,
    ghost: Mesh,
    tilt: number,
    emitters: Point[],
    px: (p: Point) => number,
    py: (p: Point) => number,
  ) {
    c.save()
    c.translate(x, y)
    c.scale(size, size)
    const opacity = c.globalAlpha
    if (this.lit) {
      for (const [cat, start] of this.beams) {
        const glass = emitters[cat]
        this.collect(c, (px(glass) - x) / size, (py(glass) - y) / size, t - start, cat, size)
      }
    } else {
      const tip = Vector3.TransformNormal(this.tail, ghost.computeWorldMatrix()).scaleInPlace(
        1 / ghost.scaling.x,
      )
      const tipY = -tip.y * Math.sqrt(1 - tilt * tilt) - tip.z * tilt
      for (let i = 0; i < 10; i++) {
        const f = (t * 0.81 + i * 0.357) % 1
        const a = t + i * 2.4
        const u = tip.x * (0.86 + f * 0.6)
        const v = tipY - 0.33 * f + 0.105 * Math.sin(a * 3)
        const r = (i % 3 ? 0.024 : 0.056) * (0.6 + 0.4 * Math.sin(a * 5))
        c.globalAlpha = opacity * Math.sin(Math.PI * f)
        c.fillStyle = i % 2 ? '#fff3a3' : '#abfff8'
        c.beginPath()
        c.moveTo(u, v - r * 1.5)
        c.quadraticCurveTo(u, v, u + r, v)
        c.quadraticCurveTo(u, v, u, v + r * 1.5)
        c.quadraticCurveTo(u, v, u - r, v)
        c.quadraticCurveTo(u, v, u, v - r * 1.5)
        c.fill()
      }
    }
    // A bead of sweat arcs off the side opposite the pursuing keeper.
    if (this.alarm > 0.42) {
      const f = (t * 1.65) % 1
      const side = this.glance > 0 ? -1 : 1
      c.globalAlpha = opacity * this.alarm * Math.sin(Math.PI * f)
      c.translate(side * (0.38 + 0.41 * f), -0.42 - 0.23 * Math.sin(f * Math.PI) + 0.16 * f)
      c.rotate(side * (1 - f * 1.5))
      c.beginPath()
      c.moveTo(0, -0.117)
      c.bezierCurveTo(-0.03, -0.048, -0.125, 0.08, 0, 0.086)
      c.bezierCurveTo(0.125, 0.08, 0.03, -0.048, 0, -0.117)
      c.fillStyle = '#67beff'
      c.fill()
      c.strokeStyle = '#e3ffff'
      c.lineWidth = 0.015
      c.stroke()
    }
    c.restore()
  }
}

// The extra vertex byte from models/spirit.py identifies the eyes, mouth,
// fins and the continuous bend weight along the curled tail.
export const spiritVertex = `
precision highp float;
attribute vec3 position,normal;
attribute vec4 color;
uniform mat4 world,viewProjection;
uniform float time,tailTurn,attack;
uniform vec4 expression;
varying vec3 n,local;
varying vec4 tint;
void main(){
  vec3 v=position;
  vec3 norm=normal;
  float tag=color.a*255.;
  float blink=expression.x, fear=expression.y;
  if(tag>=159.5){
    float bend=(tag-160.)/95.;
    float wave=sin(4.5*time-3.4*bend)+.38*fear*sin(14.*time-4.*bend);
    v.y+=bend*(.118*wave+.16*fear);
    v.z+=bend*.112*cos(4.5*time-3.*bend);
    v.x+=bend*.055*wave;
    float turn=tailTurn*smoothstep(0.,.43,bend);
    mat2 twist=mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
    v.xz=twist*v.xz;
    norm.xz=twist*norm.xz;
  }else if(tag>120.){
    float curl=attack*smoothstep(.23,.49,abs(v.x));
    v.y+=smoothstep(.12,.50,abs(v.x))*.055*sin(time*4.2-abs(v.x)*5.)-.082*curl;
    v.z-=.175*curl;
  }else if(tag>72.){
    v.z+=.16*(1.-smoothstep(.12,.5,fear))-.012*fear;
    v.x+=.022*expression.w;
  }else if(tag>40.){
    float side=sign(v.x);
    float shift=.029*expression.w;
    v.x+=shift+(v.x-side*.177)*.22*fear;
    v.z+=side*shift*.39-.009*fear;
    v.y=.941+(v.y-.941)*(1.+.19*fear)*(1.-.94*blink)+.022*fear;
  }else if(tag<24.){
    v.y=.773+(v.y-.773-4.2*v.x*v.x*fear)*(1.+.12*fear);
    v.x*=1.-.40*fear;
  }
  if (attack>0. && tag<120.) {
    if(tag>72.){
      v.z-=.202*attack;
      v.y+=attack*(.93*(abs(v.x)-.177)-.074);
    }else if (tag>40.){
      v.y+=attack*((abs(v.x)-.177)*.67-(v.y-.941)*.46+.01);
      v.x+=attack*(v.x-sign(v.x)*.177)*.3;
      v.z-=.024*attack;
    }else if(tag<24.){
      v.y+=attack*((v.y-.773)*.35-.049);
      v.x*=1.+.82*attack;
      v.z-=.044*attack;
    }
  }
  local=v;
  n=mat3(world)*norm;
  tint=color;
  gl_Position=viewProjection*world*vec4(v,1.);
}`

export const spiritFragment = `
precision highp float;
varying vec3 n,local;
varying vec4 tint;
uniform float opacity,surge,time,attack;
uniform vec4 expression;
void main(){
  vec3 N=normalize(n);
  vec3 eye=vec3(0.,surge,-sqrt(1.-surge*surge));
  float facing=clamp(dot(eye,N),0.,1.);
  float edge=1.-facing;
  float tag=tint.a*255.;
  vec3 col=tint.rgb;
  if(tag>120.){
    float fin=1.-step(150.,tag);
    float lower=mix(1.-smoothstep(.18,1.12,local.y),.42,fin);
    float key=max(0.,dot(N,normalize(vec3(-.58,.78,-.28))));
    vec3 sea=mix(vec3(.13,.71,.78),vec3(.42,.91,.74),lower);
    sea=mix(sea,vec3(.30,.53,.98),expression.y*.42);
    sea+=vec3(.23,.04,-.03)*expression.z*(.5+.5*lower);
    col=sea*(.75+.22*key)+vec3(.21,.20,.21)*pow(facing,3.);
    col+=vec3(.19,.16,.15)*pow(key,6.);
    vec3 rim=mix(vec3(.84,1.,1.),vec3(.91,1.,.69),lower);
    rim=mix(rim,vec3(1.,.91,.53),expression.z*.81);
    vec3 dusk=mix(vec3(.39,.16,.71),vec3(.15,.85,.94),lower);
    col=mix(col,dusk*(.67+.27*key)+vec3(.17,.1,.26)*facing,attack*.93);
    rim=mix(rim,vec3(.83,.9,1.),attack);
    col=mix(col,rim,smoothstep(.30,.91,edge));
    col+=.07*vec3(.33,1.,.9)*sin(10.*local.y+3.*local.x-time*2.)*lower;
  }else if(tag>40. && tag<55.){
    col=mix(vec3(.036,.27,.35),vec3(.025,.038,.105),smoothstep(.78,.95,local.y));
    col+=vec3(.08,.14,.18)*pow(edge,3.);
  }else if(tag>24. && tag<40.){
    col=mix(vec3(.99,.77,.67),col,facing);
  }
  if(attack>0. && tag<120.){
    float x=abs(local.x);
    if(tag>72.) col=mix(col,vec3(.11,.03,.22),attack);
    else if(tag>40. && tag<55.){
      float slit=smoothstep(.013,.024,abs(x-.168));
      vec3 ember=mix(vec3(1.,.24,.08),vec3(1.,.97,.37),facing);
      col=mix(col,mix(vec3(.17,.02,.18),ember,slit),attack);
    }else if(tag<24.){
      float fang=smoothstep(.70,.711,local.y-abs(x-.104)*2.9);
      vec3 grin=tag>8.?vec3(.99,.32,.49):vec3(.09,.015,.17);
      col=mix(col,mix(grin,vec3(1.,.97,.88),fang),attack);
    }
  }
  gl_FragColor=vec4(col,opacity);
}`
