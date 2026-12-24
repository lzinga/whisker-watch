// Screen-space details over the animated painting.
let seed=344142
function random(){seed=seed*16807%2147483647;return seed/2147483647}
const glass=new Path2D('M1185 155 Q1180 30 1258 32 Q1309 35 1305 148Z M1185 165 L1306 158 L1306 232 Q1295 233 1286 249 L1253 250 L1247 234 L1213 244 L1190 231 L1185 214Z M1327 148 L1327 105 Q1329 33 1415 13 L1416 141Z M1329 157 L1416 150 L1416 245 L1388 245 L1330 224Z M1425 141 L1426 9 Q1512 12 1514 95 L1514 135Z M1426 152 L1514 144 L1514 203 L1496 195 L1473 237 L1426 243Z M1537 130 L1538 87 Q1544 -12 1608 -12 Q1670 -7 1665 122Z M1539 143 L1666 132 L1666 227 L1602 246 L1599 232 L1564 238 L1539 222Z M1326 27 L1326 0 L1362 0Z M1473 0 L1514 0 L1514 26Z M1231 14 L1241 0 L1304 0 L1304 30 Q1273 3 1231 14Z M1535 0 L1551 0 L1536 21Z M1251 258 L1273 257 L1271 282 L1240 315Z M1402 256 L1416 255 L1416 294 L1401 319Z')
const flakes=Array.from({length:258},(_,i)=>[1180+random()*545,random(),2+i%7,.65+random()*1.8,random()*TAU])
const sparks=Array.from({length:24},(_,i)=>[707+random()*190,random(),5+i%7,42+random()*89,random()*8])
const lights=[[106,135,56],[164,72,35],[304,154,42],[376,66,34],[611,102,44],[958,117,36],[1021,123,34],[137,690,47],[48,607,23],[211,215,17],[42,35,14],[250,185,23],[280,30,25],[291,6,24],[123,44,17],[250,133,15],[437,280,19],[434,363,24],[154,147,21],[95,238,13],[16,134,18],[202,46,18],[267,186,15],[692,143,20],[765,160,18],[868,176,21],[948,160,18],[1054,145,18],[1073,213,24],[552,138,19],[674,25,20],[540,21,18],[873,18,20],[888,858,28],[1572,747,21],[565,743,20],[1417,519,20],[372,355,20]]
function halo(x,y,r,rgb,amp){
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,'rgba('+rgb+','+amp+')')
  g.addColorStop(.42,'rgba('+rgb+','+(amp*.38)+')')
  g.addColorStop(1,'rgba('+rgb+',0)')
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
}
function weather(t,a){
  ctx.save();ctx.clip(glass)
  for(const [x,p,n,r,f] of flakes){
    const u=(p+t*n/loop)%1
    const y=-15+u*348,xx=x-u*49+sin(4*a+f+u*5)*10+sin(7*a+f)*3
    ctx.fillStyle='rgba(227,249,255,'+(.24+.55*(n/8)*(.82+.18*sin(13*a+f)))+')'
    ctx.beginPath();ctx.ellipse(xx,y,r*.76,r*.93,-.25,0,TAU);ctx.fill()
  }
  ctx.restore()
}
function twinkle(t,a){
  ctx.save();ctx.globalCompositeOperation='screen'
  for(const [i,[x,y,r]] of lights.entries()){
    const v=sin(a*(2+i%3)+2.13*i)*.5+.5
    const flash=beat(t,(i*9.63)%loop,2.55)
    halo(x,y,r*1.9,'255,165,47',.18+.075*v+.09*flash)
    if(flash<.02)continue
    ctx.save();ctx.translate(x,y);ctx.rotate(.08*sin(a*3))
    ctx.fillStyle='rgba(255,245,187,'+flash*.34+')'
    for(let j=0;j<4;j++){
      ctx.rotate(Math.PI/2);ctx.beginPath();ctx.moveTo(-2.3,0);ctx.lineTo(0,-r*(j%2?.67:.44)*flash);ctx.lineTo(2.3,0);ctx.fill()
    }
    ctx.restore()
  }
  halo(797,407,206,'255,109,14',.26+.016*sin(8*a)+.009*sin(15*a))
  halo(810,526,81,'255,196,64',.23+.016*sin(8*a))
  for(const [x,p,n,h,f] of sparks){
    const u=(p+n*t/loop)%1,xx=x+sin(u*5+f)*10+7*sin(a*5+f)*u,yy=449-u*h
    const alpha=sin(u*Math.PI)**2
    ctx.fillStyle='rgba(255,229,134,'+alpha+')'
    ctx.beginPath();ctx.ellipse(xx,yy,.6+f*.1,1.3+f*.18,.4*sin(u*7),0,TAU);ctx.fill()
    halo(xx,yy,5,'255,133,17',alpha*.67)
  }
  // Turbulent ribbons born just behind the logs.
  for(let j=0;j<14;j++){
    const r=(j*.618+t*(10+j%6)/loop)%1
    const x=718+j*11,h=34+sin(j*5)*14+47*sin(j/13*Math.PI)**2
    const drift=9*sin(12*a+j*2)+8*sin(6*r+j)
    const y=416-h*r
    const width=(4+6*sin(r*Math.PI))*(1-r*.48)
    const g=ctx.createLinearGradient(x,416,x,y-8)
    g.addColorStop(0,'#ffca1b00');g.addColorStop(.55,'#ffbc20');g.addColorStop(1,'#ff662400')
    ctx.fillStyle=g;ctx.globalAlpha=.44*sin(r*Math.PI)**2
    ctx.beginPath();ctx.moveTo(x-width,416)
    ctx.bezierCurveTo(x-width*2,y+12,x+drift+7,y+20,x+drift,y-8)
    ctx.bezierCurveTo(x+drift-4,y+15,x+width*2,390,x+width,416);ctx.fill()
  }
  ctx.globalAlpha=1
  // A pair of thin translucent plumes. A new wisp trails the leading one.
  for(const [x,j] of [[848,0],[966,1]]){
    for(let q=0;q<5;q++){
      const phase=(q*.2+t*(j?6:7)/loop+.31*j)%1
      for(let i=0;i<11;i++){
        const u=phase-.009*i
        if(u<=0)continue
        const y=722-u*72,xx=x+sin(u*6-3*a+q+j)*12+sin(7*a-u*7+j)*u*13
        halo(xx,y,4+u*11,'255,236,212',.032*sin(u*Math.PI)**2)
      }
    }
  }
  ctx.restore()
}
// The face angles differ, so aim back toward the viewer in screen space.
const gaze={
 Marley:[-.16,.19],Bramble:[-.15,.21],Butternut:[.06,.14],
 Snickers:[.12,.16],Oregano:[.1,.15],Pippin:[.13,.19],
 Plum:[-.14,.19],Bluebell:[.09,.17],Mochi:[.1,.17],Sushi:[.12,.18]
}
function eye(cat,eye,close,look,side){
  const [cx,cy,w,h,angle]=eye
  const [x,y]=anchor(cx,cy)
  const [dark,light]=cat[5]
  const [gx,gy]=gaze[cat[0]]
  const blue=['Bluebell','Sushi','Oregano'].includes(cat[0])
  const gold=cat[0]==='Butternut'
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(w,h)
  ctx.beginPath()
  ctx.moveTo(-1,.1)
  ctx.bezierCurveTo(-1,-1.28,.79,-1.53,1,.06)
  ctx.bezierCurveTo(1,1.19,-1,1.26,-1,.1)
  ctx.closePath()
  ctx.lineWidth=.19;ctx.strokeStyle='#21121cf0';ctx.stroke();ctx.clip()
  const iris=ctx.createRadialGradient(0,.52,.16,0,.39,1.38)
  iris.addColorStop(0,blue?'#bbdef3':gold?'#ffe272':'#eced86')
  iris.addColorStop(.63,blue?'#5089bd':gold?'#cb8321':'#9ea632')
  iris.addColorStop(1,'#231427')
  ctx.fillStyle=iris;ctx.fillRect(-2,-2,4,4)
  ctx.scale(1/w,1/h);ctx.rotate(-angle)
  ctx.translate(w*(gx*.53+look+.086*side),h*gy*.45)
  const r=Math.min(h,w*1.17)
  ctx.scale(r,r)
  function oval(x,y,u,v,c){
    ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,u,v,0,0,TAU);ctx.fill()
  }
  oval(0,0,.71,.86,'#27142577')
  oval(0,0,.63,.78,'#110c19')
  oval(-.24,-.39,.23,.22,'#83b6f333')
  oval(-.24,-.39,.125,.121,'#fff9eb')
  oval(.32,.23,.065,.065,'#ffe2b4ba')
  ctx.restore()
  if(close<.003)return
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(w,h)
  ctx.globalAlpha=ease(close/.47)
  ctx.beginPath();ctx.ellipse(0,0,1.5,1.58,0,0,TAU);ctx.clip()
  const top=-1.53+1.62*close,bottom=1.53-1.47*close
  const end=.32*close
  for(const side of [-1,1]){
    const middle=side<0?top:bottom
    const g=ctx.createRadialGradient(0,.05,0,0,.05,1.51)
    g.addColorStop(0,light);g.addColorStop(.72,side<0?dark:light);g.addColorStop(1,dark+'00')
    ctx.beginPath();ctx.moveTo(-1.36,end);ctx.quadraticCurveTo(0,middle*2-end,1.36,end)
    ctx.lineTo(1.36,side*1.61);ctx.lineTo(-1.36,side*1.61);ctx.fillStyle=g;ctx.fill()
    ctx.save();ctx.clip()
    // Match the lit fur beside each lid with softly tapered hair strokes.
    for(let j=1;j<=118;j++){
      const u=2.4*((j*.618034)%1)-1.2,v=side*((j*.3945)%1)*1.16
      ctx.globalAlpha=.17*ease(close/.47)*clamp(1.35-u*u-v*v)
      ctx.strokeStyle=j%3===0?'#ffe3ba':'#23142a'
      ctx.lineWidth=.044;ctx.beginPath();ctx.moveTo(u,v)
      ctx.quadraticCurveTo(u+.14,v-.08,u+.29,v-.16+sin(j)*.08);ctx.stroke()
    }
    ctx.restore()
  }
  const edge=end+.4*(top-end)+.15*close
  ctx.beginPath();ctx.moveTo(-1.07,edge);ctx.quadraticCurveTo(0,top*2-edge,1.07,edge)
  ctx.quadraticCurveTo(0,top*2-edge-.35,-1.07,edge);ctx.fillStyle='#20111c';ctx.fill()
  ctx.restore()
}
function faces(t,a){
  for(const {i,cat} of eyes){
    const coords=cat[4],start=cat[6]
    const peek=(s,d)=>{const u=wrap(t-s)/d;return ease(u/.33)*(1-ease((u-.51)/.49))}
    const close=Math.max(peek(start,.46),peek(start+7.11+i*.13,.61),peek(start+16.6-i*.32,.5),peek(start+22.23,.42))
    const look=.024*sin(2*a+i)
    for(let k=0;k<10;k+=5){
      const vec=coords.slice(k,k+5)
      eye(cat,vec,close,look,k===0?1:-1)
    }
  }
}
function draw(time){
  const t=wrap(time),a=TAU*t/loop
  paint(a)
  ctx.clearRect(0,0,W,H)
  weather(t,a);faces(t,a);twinkle(t,a)
}
