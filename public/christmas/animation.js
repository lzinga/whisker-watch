// Fireside | painting coordinates. A 32-second clock drives every layer.
// Breathing, blinks, gazes and ear flicks are independent of frame rate.
const W=1672,H=941,loop=32,TAU=2*Math.PI
const sin=Math.sin,cos=Math.cos,clamp=x=>Math.max(0,Math.min(1,x))
function ease(x){x=clamp(x);return x*x*(3-2*x)}
const wrap=t=>((t%loop)+loop)%loop
function beat(t,phase,length){
  const f=wrap(t-phase)/length
  return f>=1?0:sin(f*Math.PI)**2
}
// head, collar, ear pivots, eye ellipses, local fur colors, first blink.
const cats=[
 ['Marley',[151,307,86,79],[147,382,76],[160,258,151,225],[153,293,18,14,-.43,193,280,10,13,-.49],['#ab511d','#eda052'],2.7],
 ['Bramble',[322,284,78,72],[327,363,74],[279,260,258,232],[324,267,15,12,-.35,363,254,8,10,-.38],['#181326','#413143'],5.5],
 ['Butternut',[525,317,96,81],[511,402,92],[569,301,600,269],[505,295,11,11,-.29,547,308,15,12,.31],['#925329','#e2a665'],1.35],
 ['Frisky',[354,469,86,62],[380,526,100],[369,417,382,390],null,null,0],
 ['Snickers',[1185,284,75,76],[1189,365,74],[1228,270,1249,239],[1157,259,11,11,-.35,1197,275,14,11,.39],['#130f20','#343041'],4.15],
 ['Oregano',[1337,289,74,66],[1340,357,77],[1380,276,1393,249],[1302,266,11,10,-.27,1344,279,14,11,.32],['#78646a','#b79a92'],7.5],
 ['Lucky',[1513,272,86,72],[1506,353,84],[1558,263,1593,238],null,null,0],
 ['Pippin',[1262,437,79,71],[1243,510,73],[1246,380,1253,349],[1224,403,11,10,-.52,1266,424,16,13,.45],['#161325','#433548'],3.25],
 ['Mittens',[1438,458,93,69],[1445,536,107],[1487,445,1510,417],null,null,0],
 ['Plum',[514,614,125,108],[467,744,142],[538,541,532,496],[498,610,24,18,-.33,565,582,15,17,-.54],['#493340','#816268'],.72],
 ['Bluebell',[687,639,118,90],[666,748,112],[709,574,737,540],[645,621,15,14,-.37,702,611,18,14,-.36],['#624339','#92675a'],2.07],
 ['Mochi',[1171,624,126,101],[1175,749,126],[1255,600,1286,561],[1141,584,14,13,-.52,1203,605,21,15,.49],['#9c6648','#d5a47a'],4.87],
 ['Sushi',[1353,688,88,78],[1387,758,98],[1383,644,1401,611],[1306,684,12,13,-.35,1365,675,19,14,-.41],['#946047','#d19269'],6.25]
]
// Tail joints follow the base with a delay, with different stiffness at each tip.
const tails=[
 [[54,382],[37,336],[25,307],14,0.3],
 [[230,404],[234,373],[250,356],9,4.7],
 [[238,780],[255,688],[302,631],21,2.2],
 [[353,813],[322,772],[280,747],9,6.1],
 [[1557,551],[1583,516],[1556,483],13,1.52],
 [[1498,752],[1491,684],[1437,654],12,5.6],
 [[1412,357],[1438,321],[1421,306],7,3.22],
 [[1119,532],[1130,501],[1146,493],8,6.42],
 [[1221,354],[1244,332],[1254,326],7,1.06]
]
const art=new Image(),canvas=document.querySelector('#cottage'),over=document.querySelector('#atmosphere')
const ctx=over.getContext('2d')
const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true})
const rig=[],eyes=[]
let xy,base,indexCount,vertices
function addMotion(cx,cy,rx,ry,vector,curve){
  const members=[]
  for(let i=0;i<base.length;i+=2){
    const x=base[i],y=base[i+1],d=((x-cx)/rx)**2+((y-cy)/ry)**2
    if(d>=1)continue
    const [a,b]=vector(x,y),w=ease((1-d)*1.18)
    members.push(i,w*a,w*b)
  }
  rig.push({members:new Float32Array(members),curve})
}
function mesh(){
  const nx=335,ny=189,points=[],indices=[]
  for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){
    points.push(x/nx*W,y/ny*H)
    if(x<nx&&y<ny){const i=y*(nx+1)+x;indices.push(i,i+1,i+nx+1,i+1,i+nx+2,i+nx+1)}
  }
  base=new Float32Array(points);xy=new Float32Array(points)
  for(const [i,cat] of cats.entries()){
    const [name,[hx,hy,rx,ry],[bx,by,s],[ex,ey,tx,ty],lids]=cat
    const f=7+(i*3%5),phase=i*2.39
    const air=t=>sin(t*f+phase)*.81+.19*sin(t*2*f+phase+.6)
    // Chest expands from the paws. A smaller delayed lift reaches the muzzle.
    addMotion(bx,by,s*1.08,s*.71,(x,y)=>[(x-bx)*.052,((y-by)/s-.37)*5],air)
    addMotion(hx,hy,rx*1.26,ry*1.22,(x,y)=>[(y-hy)*.013,-(lids?1.45:2.1)],t=>air(t-.035))
    const flick=t=>{
      let s=t*loop/TAU, start=(i*3.69+.37)%14
      return beat(s,start,.47)-.34*beat(s,start+.28,.41)+.63*beat(s,start+16.6,.615)+.48*beat(s,start+17.3,.41)
    }
    addMotion(tx,ty,45,47,(x,y)=>[(ey-y)*.21,(x-ex)*.21],flick)
    if(lids)eyes.push({cat,i})
  }
  for(const [[ax,ay],[mx,my],[tx,ty],amp,start] of tails){
    const n=Math.hypot(tx-ax,ty-ay)
    for(let j=0;j<2;j++){
      const sign=tx<ax?-1:1
      addMotion(j?tx:mx,j?ty:my,amp>15?84:52,amp>15?82:54,
        (x,y)=>[sign*amp*(j?.83:.34)*(ay-y)/n,sign*amp*(j?.83:.34)*(x-ax)/n],
        a=>{let t=a*loop/TAU-.23*j
          return .08*sin(a*4+start)+beat(t,start,2.55)-.59*beat(t,start+1.74,2.15)+
            .82*beat(t,start+10.43,3.2)-.55*beat(t,start+12.6,1.85)+.75*beat(t,start+21.6,2.42)}
      )
    }
  }
  // Bramble's paw gives a sleepy wave towards the sparkling tree.
  addMotion(414,237,49,77,(x,y)=>[(y-319)*.105,-(x-389)*.105],a=>{
    const t=a*loop/TAU;return beat(t,5.6,1.75)-.54*beat(t,6.7,1.42)+.89*beat(t,23,2.6)
  })
  // Curl rising tongues of fire along a horizontal row of burning logs.
  for(let j=0;j<7;j++){
    const x=727+j*21,y=j===1?346:j===2?354:380
    addMotion(x,y,38,Math.min(58,408-y+3),(px,py)=>[6,(py-y)*.08-10],
      a=>.48*sin(a*(12+j*2)+j*3.3)+.14*sin(a*(30-j)+j))
  }
  // Coils of steam move in opposite directions.
  for(const [x,j] of [[847,0],[969,1]])addMotion(x,684,52,45,(px,py)=>[.15*(725-py),-3],a=>sin(7*a+3*j))
  indexCount=indices.length
  if(!gl)return
  const prog=gl.createProgram()
  function shader(type,src){
    const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(prog,s)
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec2 xy,base;varying vec2 uv;
    void main(){vec2 size=vec2(1672.,941.);uv=base/size;gl_Position=vec4((xy/size-.5)*vec2(2.,-2.),0.,1.);}`)
  shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    varying vec2 uv;uniform sampler2D art;uniform float t;
    void main(){
      vec2 p=uv*vec2(1672.,941.);
      vec2 coord=uv;
      if(p.x>690.&&p.x<907.&&p.y>300.&&p.y<414.){
        float heat=smoothstep(300.,345.,p.y)*(1.-smoothstep(385.,414.,p.y))*smoothstep(690.,733.,p.x)*(1.-smoothstep(861.,907.,p.x));
        float swirl=sin(.088*p.y+23.*t+.048*p.x)+.43*sin(.18*p.y+42.*t-.1*p.x);
        coord+=heat*vec2(swirl*.0013,.003*sin(.14*p.x+swirl+18.*t+.065*p.y));
      }
      vec3 rgb=texture2D(art,coord).rgb;
      float pulse=.11*sin(7.*t)+.045*sin(13.*t+.8)+.02*sin(19.*t);
      vec2 q=(p-vec2(801.,407.))/vec2(300.,220.);
      float warm=exp(-dot(q,q));
      rgb*=1.+warm*vec3(.125,.17,.22)*pulse;
      float v=dot(uv-.5,uv-.5);
      rgb*=1.-.36*v*v;
      gl_FragColor=vec4(rgb,1.);
    }`)
  gl.linkProgram(prog)
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog))
  gl.useProgram(prog)
  function buffer(key,data){
    const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b)
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW)
    const attr=gl.getAttribLocation(prog,key);gl.enableVertexAttribArray(attr)
    gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0)
    return b
  }
  buffer('base',base);vertices=buffer('xy',xy)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW)
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,art)
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.time=gl.getUniformLocation(prog,'t')
}
function paint(a){
  if(!gl)return
  xy.set(base)
  for(const {members:m,curve} of rig){
    const f=curve(a)
    if(Math.abs(f)<.0001)continue
    for(let i=0;i<m.length;i+=3){xy[m[i]]+=m[i+1]*f;xy[m[i]+1]+=m[i+2]*f}
  }
  gl.bufferSubData(gl.ARRAY_BUFFER,0,xy);gl.uniform1f(gl.time,a)
  gl.drawElements(gl.TRIANGLES,indexCount,gl.UNSIGNED_SHORT,0)
}
function anchor(x,y){
  if(!gl)return [x,y]
  const u=x/W*335,v=y/H*189,i=Math.floor(u),j=Math.floor(v),p=(i+j*336)*2
  const interp=k=>xy[k]+(u-i)*(xy[k+2]-xy[k])+(v-j)*(xy[k+672]-xy[k])
  return [interp(p),interp(p+1)]
}
