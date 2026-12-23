import cats from './cats.json'

// Cat material IDs share the spare fourth byte of the original mesh format.
// 10 is tail fur, 14 is a lifting tuft tip. 15 is unlit glass. Tags 16..31 are reserved for individual lanterns.
// 32..224 form the continuous face paint mask. Blend in the editor's palette
// once, before uploading, so changing a swatch preserves the painted edges.
// Tag 225 stores layered marking, peach and cream weights in the RGB bytes.
// The studio supplies the untouched weights when repainting a portrait.
type Coat = { fur: string; point: string; sweater: string; peach?: string; cream?: string }
export function paintCoat(colors: Float32Array, cat: Coat, source = colors) {
  const fur = parseInt(cat.fur, 16),
    mark = parseInt(cat.point, 16),
    peach = parseInt(cat.peach ?? '0', 16),
    cream = parseInt(cat.cream ?? '0', 16),
    yarn = parseInt(cat.sweater, 16)
  for (let i = 0; i < colors.length; i += 4) {
    const tag = Math.round(colors[i + 3] * 255)
    // Re-dye the Blender knit without changing fur, eyes or the stitched patches.
    if (tag === 1 || tag === 2 || tag === 226) {
      colors[i] = (yarn >> 16) / 255
      colors[i + 1] = ((yarn >> 8) & 255) / 255
      colors[i + 2] = (yarn & 255) / 255
      continue
    }
    if (tag < 32 || tag > 225) continue
    const layered = tag === 225
    const f = layered ? source[i] : (tag - 32) / 192,
      p = layered ? source[i + 1] : 0,
      c = layered ? source[i + 2] : 0
    for (let j = 0; j < 3; j++) {
      const shift = 16 - j * 8
      const a = (fur >> shift) & 255,
        b = (mark >> shift) & 255
      let channel = a * (1 - f) + b * f
      if (layered) {
        channel = channel * (1 - p) + ((peach >> shift) & 255) * p
        channel = channel * (1 - c) + ((cream >> shift) & 255) * c
      }
      colors[i + j] = channel / 255
    }
  }
}

export const coatVertex = `
precision highp float;
attribute vec3 position,normal;
attribute vec4 color;
uniform mat4 world,viewProjection;
uniform float kind,time;
uniform vec4 expression;
uniform vec3 pupil;
uniform float burning[${cats.length}];
varying vec3 p,n,local;
varying vec4 tint;
void main(){
  vec3 v=position;
  vec3 localNormal=normal;
  float tag=floor(color.a*255.+.5);
  float phase=world[3].x*.108+world[3].z*.081;
  bool tail=tag==10. || tag==14.;
  // -1 is a still portrait. The TV stage (-2) uses the same lighting with a live pose.
  bool animated=kind!=-1.;
  if(animated && expression.x>=0. && !tail){
    float fear=expression.x, gaze=expression.y, blink=expression.z;
    float side=sign(v.x), u=abs(v.x);
    if(tag>=4. && tag<=7. && v.y>1. && u>.045){
      // Stretch each eyelid, iris, pupil and glint together, preserving
      // the different eye silhouettes sculpted for Oregano and Mittens.
      float dx=v.x-side*.209;
      float lid=(1.+.39*fear)*(1.-.95*blink);
      v.y=1.194+(v.y-1.194)*lid;
      v.x+=dx*.065*fear;
      if(tag==5. || tag==6.){
        float dilate=smoothstep(0.,.77,fear);
        float shift=.022*gaze*(1.-.77*dilate);
        if(tag==5.){
          float wide=side*(pupil.y+(u-pupil.x)*pupil.z);
          shift+=(wide-v.x)*dilate;
          v.y+=((v.y-1.194)*.15-.018*lid)*dilate;
        } else v.z+=.081*blink-.006*dilate;
        v.x+=shift;
        v.z+=shift*side*.275;
      }
    }else if(tag<32. && v.y>1.34 && u>.18 && v.z>-.23 &&
             (tag!=12. || (u>.35 && (v.y>1.55 || v.z<-.09)))){
      // Splay and fold the ear shell and its inner fur about the base.
      float w=smoothstep(1.34,1.54,v.y)*smoothstep(.18,.32,u);
      float a=w*(.87*fear+max(0.,side*expression.w)*.48);
      vec2 ear=vec2(u-.365,v.y-1.385);
      vec2 rotated=mat2(cos(a),-sin(a),sin(a),cos(a))*ear;
      v.x=side*(.365+rotated.x);
      v.y=1.385+rotated.y;
      v.z+=.14*a;
    }else if(tag==0. && v.y>1.33 && v.y<1.44 && u<.33 && v.z<-.29){
      v.y+=fear*(.10-.24*u);
      v.z+=fear*.027;
    }else if(tag==9. && v.y<1.25){
      v.y-=smoothstep(.17,.68,u)*.08*fear;
      v.z+=smoothstep(.17,.68,u)*.068*fear;
    }else if(v.y<1.045 && v.z<-.45 && u<.19){
      // Lower the corners of the inked mouth, keeping each chin and
      // whisker pad in place. Only some cats have a separate tongue.
      if(tag==0. && max(max(color.r,color.g),color.b)<.26){
        v.y-=fear*(.037*smoothstep(.035,.121,u)+.023*smoothstep(.03,.12,1.045-v.y));
        v.z-=fear*.007;
      }else if(tag==13. && v.y<1.) v.y-=fear*.022;
    }
  }
  if(tag==226. && animated && time>0.){
    float loose=smoothstep(.42,1.12,length(v.xz));
    float wave=4.4*time+phase-6.*length(v.xz);
    v.y+=loose*.085*sin(wave);
    v.x+=loose*.066*cos(wave);
  }
  if(animated && tail){
    float puff=max(0.,expression.x);
    float curl=smoothstep(.34,1.35,v.y);
    // Sweep the tail behind the hips in profile, keeping its tip clear of the sweater.
    float a=(kind< -1.5?1.54:1.16)*smoothstep(.04,.65,-normalize(world[2].xyz).x);
    vec2 hip=vec2(.08,.19);
    mat2 bend=mat2(cos(a),sin(a),-sin(a),cos(a));
    v.xz=hip+bend*(v.xz-hip);
    localNormal.xz=bend*localNormal.xz;
    // The fan tips lift along their radial normals. Use the original
    // height for the sway so they move with their roots.
    if(tag==14.) v+=localNormal*(.235+.038*sin(42.*v.y+17.*v.x))*puff;
    v.y+=.195*curl*puff;
    v.x+=.11*curl*puff;
    if(time>0.){
      v.x+=curl*(.155*sin(2.78*time+position.y*2.4+phase)+.041*puff*sin(26.*time+phase));
      v.z+=.193*curl*sin(2.78*time+position.y*1.85+phase);
      v.y+=.064*curl*sin(3.3*time+phase);
    }
  }
  vec4 point=world*vec4(v,1.);
  p=point.xyz;
  n=normalize(mat3(world)*localNormal);
  local=vec3(position.x,-position.z,position.y);
  tint=color;
  if(tag==14.) tint.a=10./255.;
  if(tag>=16. && tag<${16 + cats.length}. && kind>-.5){
    tint.r=burning[int(tag)-16];
    if(tint.r<=0.) tint.a=15./255.;
  }
  gl_Position=viewProjection*point;
}`

export const coatFragment = `
precision highp float;
varying vec3 p,n,local;
varying vec4 tint;
uniform float kind,flash,power,surge,park;
uniform sampler2D light,surface;
uniform vec2 dimensions;
void main(){
  float role=floor(255.*tint.a+.5);
  bool studio=kind<-.5;
  vec2 uv=vec2(p.x,-p.z)/dimensions;
  vec3 field=studio?vec3(.14,0.,0.):texture2D(light,uv).rgb;
  vec3 baked=studio?vec3(1.,.65,.5):texture2D(surface,uv).rgb;
  float candle=studio?.65:power*baked.b;
  float night=studio?1.:power;
  vec3 N=normalize(n);
  float tilt=studio?.19:surge;
  vec3 V=vec3(0.,tilt,-sqrt(max(.0,1.-tilt*tilt)));
  vec3 L=normalize(vec3(-.82,.69,-.52));
  float ndv=clamp(dot(N,V),0.,1.);
  float key=smoothstep(-.46,1.,dot(N,L));
  float lower=max(0.,dot(N,normalize(vec3(-.47,-.64,-.68))));
  float rim=pow(1.-ndv,2.);
  float moon=smoothstep(-.16,1.,dot(N,normalize(vec3(.65,.73,.55))));
  vec3 base=tint.rgb;
  float warm=.14+.73*field.r+.65*candle;
  float cool=.52+.31*baked.g+.15*park;
  vec3 edge=mix(vec3(.16,.58,.85),vec3(.11,.84,.79),park);
  vec3 glow=edge*moon*cool+vec3(1.,.53,.18)*warm*lower;
  vec3 wash=vec3(.335,.29,.43)+key*vec3(.57,.53,.45)
            +vec3(.074,.185,.24)*cool*moon+vec3(.41,.19,.049)*warm*lower;
  vec3 col=base*wash;
  if(role==4.){
    // The upper lid shades the iris. Flecks radiate from the pupil.
    vec2 iris=vec2(abs(local.x)-.209,local.z-1.188)/vec2(.136,.146);
    float fleck=studio?sin(atan(iris.y,iris.x)*33.+length(iris)*6.)*.045:0.;
    col=base*(.46+.54*smoothstep(-.4,.98,-iris.y)+fleck)
        +vec3(.15,.19,.065)*smoothstep(.28,1.,-iris.y);
    col*=1.-.54*smoothstep(.82,1.08,length(iris));
  }else if(role==5. || role==7.){
    col=base*(.56+.5*key);
    col+=vec3(.053,.107,.164)*smoothstep(1.217,1.307,local.z);
  }else if(role==6.){
    col=base;
  }else if(role>=16. && role<32.){
    float lightSpot=1.-smoothstep(.025,.159,length(vec2(local.x+.534,local.z-.231)));
    col=mix(vec3(1.,.395,.032),vec3(1.,1.,.68),lightSpot)+vec3(.15,.097,.024);
    if(!studio) col*=.2+.8*tint.r;
  }else if(role==15.){
    col=vec3(.076,.135,.22)+moon*vec3(.16,.29,.34)+.19*rim;
  }else if(role==3.){
    // Warm brass with a dark horizon and two softbox highlights.
    float band=smoothstep(-.06,.21,N.y);
    float gleam=pow(max(0.,dot(N,normalize(L+V))),33.);
    col=base*(vec3(.33,.21,.12)+vec3(.53,.56,.36)*band+.32*lower)
           +vec3(1.,.95,.72)*gleam+glow*.43+vec3(.23,.103,.025)*rim;
  }else if(role==1. || role==2. || role==226.){
    // Rolled ribbing and staggered chevron stitches. Fade the tiny stitches
    // on the map so they don't shimmer as the camera follows the player.
    float u=atan(local.x,local.y);
    float z=local.z;
    float rib=cos(28.*u+5.*z);
    float stitches=cos(150.*z+3.4*abs(fract(8.*u)-.5));
    float weave=role==1.?stitches*.088+.079*cos(50.*u):rib*.18;
    float collar=1.-.35*exp(-225.*(z-.603)*(z-.603));
    col=base*(wash+vec3(.016,.005,.024))*(1.+weave*(studio?1.:.19))*collar;
    col+=rim*(.12+glow*.86)+.06*moon*edge;
    if(role==226.){
      float hem=length(local.xy);
      float stripe=1.-smoothstep(.018,.044,abs(hem-(hem>1.04?1.105:.936)));
      col=mix(base,vec3(1.,.97,.85),stripe*.55)*(.79+.16*key+.09*abs(N.y));
    }
  }else if(role==9. || role==11.){
    col=base*(.68+.26*key+.12*warm);
  }else{
    // Soft nap in grazing light outlines dark coats against the night.
    float plush=pow(1.-ndv,1.42);
    float fur=1.;
    if(studio){
      float strand=sin(381.*local.x+39.*local.z+4.*sin(local.z*27.+local.x*21.));
      fur+=.019*strand+.013*sin(local.y*371.+local.z*96.+strand);
    }
    float jaw=role>=32.?(.78+.22*smoothstep(.80,1.17,local.z)):1.;
    col=base*wash*fur*jaw;
    col+=plush*(.043+.046*base+.93*glow)+edge*moon*.105;
    if(role==12.){
      // Long fur catches light along the curved locks.
      // Keep the black underneath, even beside a lit lantern.
      col=base*wash*fur+plush*(.055+.58*glow)+edge*moon*.082;
      col+=vec3(.03,.034,.056)*pow(key,4.)*fur;
    }
    if(role>=32. && local.z>.8){
      float reflected=1.-smoothstep(.09,.63,length(local.xz-vec2(-.355,.82)));
      col+=vec3(.36,.133,.019)*reflected*(studio?1.:field.r);
    }
    if(role==8. || role==13.)col+=vec3(.12,.04,.012)*key;
    if(role==13.)col+=vec3(.22,.15,.1)*pow(max(0.,dot(N,normalize(L+V))),21.);
  }
  if(!studio){
    col*=.74+.16*night+.10*field.g;
    col+=vec3(.059,.038,.015)*field.r+.09*flash;
    // Reflective yarn holds its color during a blackout without lighting the floor.
    if(role==1. || role==2. || role==226.){
      col=mix(col,base*(.84+.17*key),role==226.?.56:.68)+.06*rim;
    }
  }
  // Compress the brightest fur softly so pale ears keep their blue edges.
  if((role>=32. && role<=225.) || role==0. || role==10.) col=min(col,vec3(.76))+.24*(1.-exp(-4.17*max(vec3(0.),col-.76)));
  gl_FragColor=vec4(col,1.);
}`
