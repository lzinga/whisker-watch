"""Make the Federal Way night park. Run as a standalone Blender Python script."""
import bpy, sys, json, random
from math import pi, tau, sin, cos
from mathutils import Vector
from pathlib import Path

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'models'))
from landscape import outline,walking_paths,mesh,bluff,coords,trace
from shapely import Point,LineString,box as rect,union_all
from geometry import add, box, cyl, oval, rod, hoop, finish, verts, stream

bpy.ops.wm.read_factory_settings(use_empty=True)
rng=random.Random(311)
plan=json.loads((root/'src/waves.json').read_text())
walls=plan['walls']
land,shapes,routes=outline(plan,root)
W,H=plan['width'],plan['height']
gold='ffbd42'
cream='ffe6ac'
blue='2162b2'
steel='7094ac'
aqua='51ebf8de'
bulb='ffe9a4ff'
pink='ff627dce'
neon='99ffbadc'
purple='af8bf9cf'
ruby='db3e5b'
night='193457'
white='e0f3ff'
lamps=[bulb,pink,aqua,neon,purple]

def piece(name,x=24,y=15,z=0):
    # Local pivots also keep millimetre positions inside int16.
    verts[:]=[(u-x,v-y,h-z) for u,v,h in verts]
    finish(name,(x,y,z))

def glow(x,y,z,r,c):
    # Faceted bulbs, visible even in the TV overview.
    cyl(x,y,z,r,r,c,r*.78,6)
    cyl(x,y,z+r*.79,r*.78,r*.58,c,.01,6)

def band(x,y,z,r,c,w=.035,n=32):
    pts=[]
    for i in range(n):
        a=tau*i/n
        for dr in (-w,w): pts.append((x+(r+dr)*cos(a),y+(r+dr)*sin(a),z))
    add(pts,[(2*i,2*i+1,(2*i+3)%(2*n),(2*i+2)%(2*n)) for i in range(n)],c)

def tube(points,r,c,n=7,reference=(0,0,1),closed=False):
    # Parallel sections keep the rails smooth through both inversions.
    pts=list(map(Vector,points))
    section=[]
    for i,p in enumerate(pts):
        before=pts[i-1] if i or closed else p
        after=pts[(i+1)%len(pts)] if closed or i+1<len(pts) else p
        forward=(after-before).normalized()
        ref=Vector(reference[i] if isinstance(reference,list) else reference)
        a=forward.cross(ref).normalized()
        b=forward.cross(a).normalized()
        for j in range(n):
            t=tau*j/n
            section.append(tuple(p+r*(a*cos(t)+b*sin(t))))
    faces=[]
    for i in range(len(pts)-(not closed)):
        for j in range(n):
            u=i*n+j
            v=i*n+(j+1)%n
            faces.append((u,v,(v+n)%len(section),(u+n)%len(section)))
    add(section,faces,c,True)

def sign(text,x,y,z,width,height,face,letters):
    # Extruded Blender lettering, tipped up toward the overhead camera.
    box(x,y,z,width,height,.12,face)
    box(x,y,z+.069,width-.12,height-.10,.028,'163459')
    curve=bpy.data.curves.new('letters','FONT')
    curve.body=text
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.extrude=.022
    curve.resolution_u=3
    obj=bpy.data.objects.new('font',curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh=obj.to_mesh()
    mesh.calc_loop_triangles()
    pts=[(x+p.co.x*(width-.38)/obj.dimensions.x,y-p.co.y*(height-.23)/obj.dimensions.y,z+.11+p.co.z) for p in mesh.vertices]
    add(pts,[tuple(reversed(t.vertices)) for t in mesh.loop_triangles],letters)
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.curves.remove(curve)

def pine(x,y,h):
    cyl(x,y,h*.24,h*.061,h*.43,'5c3b40',n=6)
    for j,c in enumerate(['144450','176155','28846c']):
        cyl(x,y,h*(.42+j*.17),h*(.263-j*.044),h*(.49-j*.025),c,.015,8)

def cable(a,b,n=7):
    pts=[]
    for i in range(n+1):
        k=i/n
        p=Vector(a).lerp(Vector(b),k)
        p.z-=.26*sin(pi*k)
        pts.append(p)
        if i>0: glow(*p,.066,lamps[i%5])
    tube(pts,.013,'324658',4)

def umbrella(x,y,r,c):
    cyl(x,y,.64,.042,1.23,white,n=6)
    for j in range(10):
        a=tau*j/10
        b=a+tau/10
        add([(x,y,1.59),(x+r*cos(a),y+r*sin(a),1.26),(x+r*cos(b),y+r*sin(b),1.26)],[(0,1,2)],c if j%2 else cream)
    glow(x,y,1.59,.075,bulb)

# The loop has a lateral offset so the rails never cross. The two rolls
# continue down the front straight, with the lift and return turn behind.
def wild_thing():
    line=[]
    def sample(x,y,z,bank=None):
        line.append((Vector((x,y,z)),Vector(bank) if bank is not None else None))
    for j in range(8): sample(6.6+j*.25,9.75,.74)
    for j in range(64):
        a=tau*j/64
        sample(8.6+1.9*sin(a),9.75-1.1*(a-sin(a))/tau,.74+2.42*(1-cos(a)),(0,1,0))
    for j in range(8):sample(8.6+j*.25,8.65,.74)
    for j in range(76):
        t=j/76
        a=4*pi*(t-sin(t*tau)*.42/tau)
        sample(10.6+5.35*t,8.65+.978*sin(a),.74+1.19*(1-cos(a)),(0,cos(a),sin(a)))
    for j in range(26):
        a=pi*j/26
        sample(15.95+1.76*sin(a),6.89+1.76*cos(a),.74)
    for j in range(34):
        k=j/34
        sample(15.95-9.35*k,5.13,.74+2.28*(.5-.5*cos(k*pi))**1.75)
    for j in range(34):
        k=j/34
        sample(6.6-1.68*sin(pi*k),7.44-2.31*cos(pi*k),.74+2.28*(.5+.5*cos(pi*k)))
    route=[]
    for i,(p,side) in enumerate(line):
        f=(line[(i+1)%len(line)][0]-line[i-1][0]).normalized()
        if side is None:side=Vector((0,0,1)).cross(f)
        up=f.cross(side).normalized()
        side=up.cross(f)
        route.append((p,f,up,side))
    # Store distance and all three axes sampled directly from the modeled track.
    frames=[]
    run=0
    for i,(p,f,u,s) in enumerate(route):
        if i:run+=(p-route[i-1][0]).length
        frames.append([round(a,5) for a in (run,*p,*f,*u,*s)])
    frames.append([round(run+(route[0][0]-route[-1][0]).length,5),*frames[0][1:]])
    (root/'src/coaster.json').write_text(json.dumps(frames,separators=(',',':'))+'\n')
    for d in (-1,1):
        tube([p+d*s*.24 for p,f,u,s in route],.067,'ffcc29af',7,[s for p,f,u,s in route],True)
    tube([p-u*.21 for p,f,u,s in route],.085,'e58b13a0',6,[s for p,f,u,s in route],True)
    last=-1
    for i,(p,f,u,s) in enumerate(route):
        if frames[i][0]-last>.28:
            rod(p-.28*s,p+.28*s,.044,'ffe05aa0',n=5)
            last=frames[i][0]
        if i%5==0:glow(*(p+.26*s),.066,bulb)
        if i%6==0 and u.z>.6 and (i<8 or i>155 or p.z<1.23):
            x,y,z=p-u*.21
            cyl(x,y,z/2,.097,z,'266bc482',n=6)
            cyl(x,y,.17,.156,.19,steel,n=6)
    for i in [21,54,92,110,131,149]:
        p,f,u,s=route[i]
        for d in (-1,1):
            rod((p.x+.29*d,p.y+.67*d,.19),p-u*.21,.075,'2f7bd888',n=7)
    for i in range(7):
        x=6.6+i*.82
        rod((x,5.14,.2),(x+.82,5.14,2.98-.25*i),.056,blue,n=6)
    # Striped station on the low straight leading to the lift.
    for j in range(11):
        box(13.42+.275*j,5.13,2.19,.276,1.24,.101,'f54961a2' if j%2 else 'fff2cfaf')
    for s in [-1,1]:
        box(14.795,5.13+s*.57,1.95,3.05,.076,.46,blue)
        box(14.795,5.13+s*.62,2.03,3.07,.056,.07,bulb)
        for k in [-1,1]:
            cyl(14.795+1.38*k,5.13+s*.524,1.05,.066,2.1,white,n=6)
    sign('WILD THING',12.26,10.56,.704,4.64,.824,bulb,bulb)
    for x in [5.97,12.1,17.35]:
        pine(x,6.7,1.76)
    piece('wildThing')
    # The train is instanced at runtime, local +X points forward.
    box(0,0,.21,.62,.57,.28,'ff3051bf')
    box(0,0,.345,.63,.58,.07,cream)
    box(-.22,0,.463,.14,.53,.26,ruby)
    for d in [-1,1]:
        box(.12,d*.148,.417,.19,.18,.12,'2c173d')
        glow(.294,.16*d,.254,.06,bulb)
    finish('train',(6.6,9.75,.74))

wild_thing()


def pool_edge(t,side):
    # Narrow wave machine at the back, wide gently curved beach.
    width=3.67+1.22*t+.241*sin(t*pi*2)-.072*sin(4*pi*t)
    return (36.15+side*width+.157*sin(t*tau),4.97+t*5.82-.73*t*side*side+.204*t*sin(side*5))

def wave_pool():
    x,y,w,d=walls[1]
    bluff(shapes[1],-.08,.224,'5b7b98','b49787')
    tube([(a,b,.25) for a,b in coords(shapes[1])],.055,'a5c7cc',6,closed=True)
    for s in [-1,1]:
        edge=[(*pool_edge(t/29,s),.32) for t in range(30)]
        tube(edge,.08,cream)
        for k in range(4):
            u=x+s*(5.48-.14*k)
            v=6.04+k*.88
            box(u,v,.323,1.04,.458,.129,white,s*.15)
            box(u+s*.39,v,.42,.36,.46,.132,'68abcb',s*.15)
        umbrella(x+5.45*s,6.28,.8,ruby if s<0 else gold)
        umbrella(x+5.56*s,8.63,.74,gold if s<0 else ruby)
        # Cross-braced white lifeguard chairs with a rescue float.
        a,b=x+s*5.34,9.837
        for h in [-1,1]:
            for v in [-1,1]:
                rod((a+h*.38,b+v*.36,.21),(a+h*.25,b+v*.2,1.35),.036,white)
            box(a,b+.26,1.5,.59,.083,.42,white)
            box(a,b,1.33,.62,.54,.087,ruby)
        for i in range(4):
            box(a,b+.32, .41+.22*i,.6,.068,.06,white)
        hoop(a,b+.366,.99,.218,.057,'ff472588',(pi/2,0,0),16)
    for j in range(14):
        a=x-4.91+j*.75
        z=rng.uniform(.67,1.44)
        cyl(a,4.56,.18+z/2,.482,z,rng.choice(['456283','667998','516581']),.334,6)
        if j in (0,1,12,13):pine(a,4.44,z+1.77)
        if j in (3,5,7,9,11):
            box(a,4.924,.47,.507,.23,.58,aqua)
    for i in range(-8,9):
        a,b=pool_edge(1,i/8)
        glow(a,b,.32,.058,aqua if i%2 else bulb)
    tube([(*pool_edge(1,s/12),.29) for s in range(-12,13)],.072,cream)
    piece('poolDeck')
    # The grid is deformed by the same swell function that shades the whitecaps.
    nx,ny=42,40
    pts=[(*pool_edge(j/ny,2*i/nx-1),.335) for j in range(ny+1) for i in range(nx+1)]
    faces=[]
    for j in range(ny):
        for i in range(nx):
            k=j*(nx+1)+i
            faces.append((k,k+1,k+nx+2,k+nx+1))
    add(pts,faces,'19b4cc',True)
    piece('surf')
    for i,(u,v) in enumerate([(34,8.2),(37.92,7.4),(36.47,9.62)]):
        hoop(u,v,.452,.345,.105,['ff5a658c','ffda359a','a487fdcc'][i],n=18)
        for j in range(4):
            a=j*pi/2
            box(u+.343*cos(a),v+.343*sin(a),.538,.184,.17,.027,cream,a)
        piece('float'+str(i),u,v,.452)

def slides():
    x,y,w,d=walls[3]
    bluff(shapes[3],-.082,.4,'406681','72a3ab')
    mesh(shapes[3].buffer(-.128),.448,'229fd2ae')
    for s in [-1,1]:
        for v in [-1,1]:
            a,b=x+s*.764,19.89+v*.716
            cyl(a,b,2.17,.1,4.22,blue,n=7)
            rod((a,b,.43),(x-s*.764,b,3.96),.039,steel)
    for i in range(13):
        box(x,22.32-i*.16,.57+i*.288,1.1,.26,.08,cream)
    box(x,19.94,4.06,1.92,1.83,.22,steel)
    cyl(x,19.94,4.89,1.4,.88,'389aa9',.08,4,(0,0,pi/4))
    glow(x,19.94,5.41,.149,bulb)
    for s in (-1,1):
        pts=[]
        for i in range(68):
            k=i/67
            a=tau*1.45*k
            r=1.49+(.41*k)
            pts.append((x+s*(2.61-r*cos(a)),21.63-r*sin(a)-1.39*(1-k)**5,4.17-3.26*k))
        # Continue into the catch basin with a short runout.
        a,b,c=pts[-1]
        pts+=[(a+.041*s,b+.92,c-.06),(a-.13*s,b+1.8,c-.129),(a-.56*s,b+2.47,c-.18),(a-1.2*s,b+2.86,c-.23)]
        band(a-1.48*s,b+3.15,.463,.46,aqua,.037,18)
        band(a-1.48*s,b+3.15,.466,.66,'54c4db94',.023,22)
        for u,v,h in pts[5::9]:
            cyl(u,v,h/2,.08,h,steel,n=6)
        tube(pts,.39,'ffb71cbc' if s==-1 else 'f1506299',10)
        for j in range(2,len(pts)-1,6):
            rod(pts[j],Vector(pts[j]).lerp(Vector(pts[j+1]),.31),.402,cream,n=10)
        for j in range(6):
            a,b,h=pts[-1]
            glow(a-s*rng.random()*.56,b+.48*rng.random(),.53+rng.random()*.21,.068,aqua)
    # A third, open flume with a bright streak of water in the chute.
    line=[Vector((x+.72*sin(2*pi*k/42),20.72+3.25*k/42,4.15-3.49*k/42)) for k in range(43)]
    # Open U-channel. Its water ribbon follows exactly the same cross sections.
    left,right=[],[]
    for j,p in enumerate(line):
        axis=(line[min(j+1,42)]-line[max(0,j-1)]).normalized()
        side=axis.cross(Vector((0,0,1))).normalized()
        up=side.cross(axis)
        left.append(p-.29*side+.14*up)
        right.append(p+.29*side+.14*up)
    for side in (left,right):
        tube(side,.104,'45d4a29a',9)
    add([tuple(p) for pair in zip(left,right) for p in pair],[(2*j,2*j+1,2*j+3,2*j+2) for j in range(42)],'45e2ffc2')
    add([tuple(p) for pair in zip(left,line) for p in pair],[(2*j,2*j+1,2*j+3,2*j+2) for j in range(42)],'379d88')
    add([tuple(p) for pair in zip(line,right) for p in pair],[(2*j,2*j+1,2*j+3,2*j+2) for j in range(42)],'379d88')
    for r in (.29,.54):
        band(x,24.13,.47,r,aqua,.023,22)
    piece('slides')

wave_pool()
slides()


def wheel():
    x,y,_,_=walls[2]
    y+=.8
    z=3.28
    for s in [-1,1]:
        for t in [-1,1]:
            rod((x+t*1.83,y+s*1.04,.23),(x,y+s*.54,z),.133,'5fb5d798')
        box(x,y+s*1.03,.24,4.41,.35,.19,blue)
        for j in range(11):glow(x-1.95+.39*j,y+s*1.03,.42,.074,bulb)
    for i in [-1,1]:
        pine(x+2.41*i,y-2.35,2.74)
        pine(x+1.76*i,y-3.16,1.91)
    piece('wheelStand')
    for side in (-1,1):
        v=y+.37*side
        for r,c in ((2.6,'ff729aac'),(2.24,bulb),(.7,aqua)):
            tube([(x+r*cos(j*tau/48),v,z+r*sin(j*tau/48)) for j in range(48)],.052,c,6,(0,1,0),True)
        for i in range(12):
            a=tau*i/12
            u=x+2.61*cos(a)
            h=z+2.61*sin(a)
            rod((x,v,z),(u,v,h),.04,bulb if i%2 else '7e85ffaa',n=5)
            rod((x+.7*cos(a+pi/3),v,z+.7*sin(a+pi/3)),(u,v,h),.026,'57b1ef94',n=5)
            if side==1:
                for j in range(1,4):
                    k=a+j*tau/48
                    glow(x+2.61*cos(k),v,z+2.61*sin(k),.065,lamps[j%2])
    rod((x,y-.6,z),(x,y+.6,z),.34,gold,n=12)
    glow(x,y+.72,z,.231,bulb)
    piece('ferris',x,y,z)
    for i in range(12):
        a=tau*i/12
        u=x+2.61*cos(a)
        h=z+2.61*sin(a)
        c=['ff4764c8','64e7ffcc','ffd65fca','a78df8dc'][i%4]
        cyl(u,y,h-.269,.344,.32,c,.389,8)
        cyl(u,y,h-.089,.403,.065,cream,n=8)
        for s in [-1,1]:
            cyl(u+s*.257,y,h+.09,.028,.35,steel,n=5)
        cyl(u,y,h+.3,.433,.139,c,.162,8)
        piece('cabin'+str(i),u,y,h)

def carousel():
    x,y,_,_=walls[6]
    for r,h,c in [(2.84,.15,'543957'),(2.72,.28,'fdd27999'),(2.62,.38,'964761')]:
        cyl(x,y,h,r,.17,c,n=32)
    cyl(x,y,1.53,.68,2.3,'c48a5f',n=12)
    for i in range(16):
        a=tau*i/16
        b=tau*(i+1)/16
        c='ef5064b5' if i%2 else 'ffdf9ea0'
        pts=[(x,y,3.56),(x+2.66*cos(a),y+2.66*sin(a),2.22),(x+2.66*cos(b),y+2.66*sin(b),2.22)]
        add(pts,[(0,1,2)],c)
        rod(pts[1],pts[2],.097,bulb,n=6)
        glow(*pts[1],.114,aqua if i%2 else pink)
        if i%2==0:
            u,v=x+2.03*cos(a),y+2.03*sin(a)
            cyl(u,v,1.39,.043,1.92,bulb,n=6)
            oval(u,v,1.067,.18,.366,.19,cream,(0,0,a),8)
            oval(u-.293*sin(a),v+.293*cos(a),1.26,.132,.173,.21,white,(0,0,a),8)
            for s in [-1,1]:
                rod((u-s*.15*sin(a),v+s*.15*cos(a),1),(u-s*.29*sin(a),v+s*.29*cos(a),.69),.063,cream,n=6)
    cyl(x,y,3.68,.073,.58,bulb,n=7)
    add([(x,y,3.98),(x,y,3.65),(x+.86,y,3.785)],[(0,1,2)],pink)
    piece('carousel',x,y,0)

wheel()
carousel()


# Moonlit paths, rides' safety barriers, split-rail fence and evergreens.
def ticket(x,y,w,d,shade):
    box(x,y,.68,w-.16,d-.1,1.28,'20557a')
    box(x,y,.82,w,d,.138,cream)
    for u in [-1,0,1]:
        box(x+u*w*.3,y+d*.5,1.149,w*.23,.07,.52,'193e66')
        for j in [-1,0,1]:
            box(x+u*w*.3+j*.2,y+d*.5+.042,1,.125,.055,.19,lamps[j+1])
    for j in range(13):
        u=x+(j-6)*w/13
        box(u,y,1.55,w/13,d+.21,.163,shade if j%2==0 else cream)
        glow(u,y+d*.5+.143,1.53,.062,bulb)
    sign('POPCORN' if x<24 else 'ICE CREAM',x,y,1.73,w*.72,.86,shade,bulb)


def pebble(x,y,z,r,tint):
    # Slanted low-poly boulders have a different silhouette from the conifers.
    a=rng.uniform(0,tau)
    coords=[]
    for h,scale in [(0,.92),(.41,1),(.94,.61)]:
        for j in range(6):
            v=a+j*pi/3
            rr=r*scale*rng.uniform(.86,1.1)
            coords.append((x+rr*cos(v),y+.77*rr*sin(v),z+h*r*(1+.17*sin(v))))
    add(coords,[(i*6+j,i*6+(j+1)%6,(i+1)*6+(j+1)%6,(i+1)*6+j) for i in range(2) for j in range(6)]+[tuple(range(12,18))],tint)

stones=['546578','617883','737a91','475470','7a8796']
def shore():
    # Shallow turquoise water along the bank deepens to midnight blue offshore.
    mesh(rect(-7.9,-14,55.9,44),-.52,'152b57ff')
    for radius,z,tint in [(1.6,-.475,'11365eff'),(.98,-.439,'144c6aff'),(.57,-.425,'16697cff'),(.28,-.4,'378c99ff')]:
        mesh(land.buffer(radius,quad_segs=4).simplify(.045),z,tint)
    mesh(shapes[11].buffer(-.235),.108,'219fc3ff')
    piece('lake')

def planting(i,p):
    # Stepped earthen mounds, cool rocks, ground cover and flowering shrubs.
    bluff(p,-.07,.108,'344355','4b7962')
    inner=p.buffer(-.121,quad_segs=4).simplify(.04)
    if inner.is_empty:return
    bluff(inner,.109,.206,'396757','398459')
    for j,(u,v) in enumerate(trace(inner.exterior,.69)):
        if rng.random()<.22:
            pebble(u,v,.158,rng.uniform(.16,.27),rng.choice(stones))
        else:
            pebble(u,v,.171,rng.uniform(.194,.31),rng.choice(['298260','469f69','619e5d']))
            if j%2==0:
                for t in range(3):
                    glow(u+rng.uniform(-.14,.14),v+rng.uniform(-.14,.14),.44,.052,[pink,purple,bulb][(i+j)%3])
    # Asymmetric heights leave the camera-facing side open.
    x,y,w,d=walls[i]
    vertical=d>w
    for j in range(3 if max(w,d)>3 else 2):
        u=x if vertical else x+(j-1)*w*.275
        v=y+(j-1)*d*.25 if vertical else y
        if not p.contains(Point(u,v)):
            close=inner.exterior.interpolate(inner.exterior.project(Point(u,v)))
            u,v=close.x,close.y
        if i in (4,5) and j==1:continue
        if i in (13,14,20,21) and j%2:
            pebble(u,v,.22,.433,'345c68')
            continue
        pine(u,v,rng.uniform(1.29,2.29) if i not in (20,21) else rng.uniform(1.16,1.53))
    if i in (4,5):
        v=8.07 if i==4 else 21.76
        cyl(24,v,.934,.118,1.741,night,n=7)
        glow(24,v,1.86,.172,bulb)

def lily(x,y,z,r,bloom):
    cyl(x,y,z,r,.034,'51a37c',n=8)
    if bloom:
        for i in range(5):
            a=tau*i/5
            cyl(x+cos(a)*r*.31,y+sin(a)*r*.31,z+.061,r*.27,.084,'ff89a4ca',r*.19,5)
        glow(x,y,z+.108,r*.193,bulb)

def garden_pool(p):
    bluff(p,-.051,.049,'265459','44816e')
    inner=p.buffer(-.21)
    for i,(x,y) in enumerate(trace(inner.exterior,.332)):
        pebble(x,y,.096,rng.uniform(.154,.276),rng.choice(stones))
        if i%7==0:glow(x,y,.35,.06,aqua)
    for k in range(2):
        band(16.92,20.71,.135,.22+.127*k,'76c8cf9e',.016,18)
    for u,v in [(17,19.61),(17.74,20.18),(16.8,22.27),(16.52,23.52),(17.31,21.1)]:
        lily(u,v,.162,.213,True)
        lily(u+.231,v+.213,.158,.138,False)
    pine(16.51,19.56,1.73)
    pine(17.09,19.27,2.25)
    # A short cascade runs between the rocks.
    for j in range(3):
        pebble(16.37+.45*j,20.16,.13,.431+.158*(j%2),stones[j])
    for j in range(3):
        tube([(16.82+j*.093,20.14,.72),(16.82+j*.093,20.47,.57),(16.82+j*.093,20.66,.165)],.049,'72deedbe',6,(1,0,0))

def landscape():
    # A faceted lake bank with an irregular line of exposed stones.
    bluff(land.buffer(.16).simplify(.036),-.53,-.17,'294262','737b75')
    bluff(land,-.17,-.028,'365664','379752')
    path=walking_paths(land,shapes,routes,plan['stations'])
    for i,(u,v) in enumerate(trace(land.exterior,.59)):
        r=rng.uniform(.16,.432)
        if sin(.29*i)+rng.random()>.11:
            pebble(u,v,-.236,r,rng.choice(stones))
        if i%3 or v>27.65 and 18<u<30:continue
        # Group the tall firs along the distant shore and keep foreground trees short.
        h=rng.uniform(1.53,3.54) if v<4 else rng.uniform(.78,1.64)
        if cos(i*.25)<-.51:continue
        pine(u,v,h)
        if i%2==0:pine(u+.44,v-.186,h*.63)
    # Small tufts and flat stones on the grass only. All verges remain walkable.
    parkland=land.buffer(-.33).difference(union_all([path.buffer(.22),*[p.buffer(.15) for p in shapes]]))
    for j in range(3200):
        x=rng.uniform(.26,W-.26)
        y=rng.uniform(.26,H-.26)
        if not parkland.contains(Point(x,y)):continue
        for s in [-1,0,1]:
            h=rng.uniform(.07,.18)
            u=x+s*.073
            add([(u-.054,y,-.022),(u+.054,y,-.022),(u+.038*s,y+.053,h)],[(0,1,2)],rng.choice(['65b375','83b69b','39966d']))
        if j%5==0:glow(x,y,.074,.038,pink if j%2 else bulb)
    # Mooring lights and draped festoons leave open stretches of lake between them.
    pos=[]
    for x,y in plan['lamps']:
        cyl(x,y,.794,.078,1.53,night,n=7)
        cyl(x,y,.225,.163,.467,'95775e',.118,7)
        glow(x,y,1.49,.167,bulb)
        pos.append((x,y,1.5))
    for j,a in enumerate(pos):
        b=pos[(j+1)%len(pos)]
        if (Vector(b)-Vector(a)).length<6.33 and j not in (6,12,14):cable(a,b)
    for j in range(32):
        a=tau*j/32
        box(24+3.99*cos(a),15+3.99*sin(a),.017,.276,.276,.013,'e8b880' if j%2 else 'ffd27984',a+pi/4)
    for i,p in enumerate(shapes):
        x,y,w,d=walls[i]
        if i in (0,2):
            bluff(p,-.07,.18,'375669','39705d')
            edge=p.buffer(-.085).simplify(.03).exterior
            tube([(u,v,.49) for u,v in list(edge.coords)[:-1]],.033,'83a9b2',5,closed=True)
            for j,(u,v) in enumerate(trace(edge,.89)):
                cyl(u,v,.358,.042,.44,steel,n=5)
                glow(u,v,.61,.064,bulb if j%3 else aqua)
            for u,v in trace(p.buffer(-.421).exterior,1.12):
                if rng.random()<.66:pebble(u,v,.151,rng.uniform(.143,.285),rng.choice(['369463','35674f','467860']))
        elif i in (1,3,6):continue
        elif i in (7,8):
            start=len(verts)
            ticket(x,y,w,d,ruby if i==7 else '28b6b1')
            angle=(9 if i==7 else -11)*pi/180
            for j in range(start,len(verts)):
                u,v,h=verts[j]
                verts[j]=(x+cos(angle)*(u-x)-sin(angle)*(v-y),y+cos(angle)*(v-y)+sin(angle)*(u-x),h)
        elif i==11:garden_pool(p)
        elif i==15:
            box(x,y,.34,w,d,.64,blue)
            for s in [-1,1]:
                a=x+s*(w/2-.43)
                cyl(a,y,.97,.405,1.75,'2a6da9',n=8)
                cyl(a,y,1.93,.525,.68,'f360718a',.014,8)
                glow(a,y,2.31,.097,bulb)
            sign('WILD WAVES',x,y,1.35,6.48,1.07,aqua,bulb)
            for k in range(16):glow(x-3+.4*k,y+.59,.69,.068,lamps[k%5])
        elif i in (18,19):
            bluff(p,-.07,.084,'476975','9c7961')
            for j,(u,v) in enumerate(([(44.59,6.72),(45.26,8.39),(44.91,10.22)] if i==18 else [(44.82,20.57),(45.51,21.97),(44.84,23.55)])):
                umbrella(u,v,.718,[ruby,gold,'3b9ebe'][j])
        else:planting(i,p)
    for x,y in plan['stations']:
        cyl(x,y,.022,.878,.047,night,n=24)
        band(x,y,.052,.776,'70b7c8')
        for j in range(8):
            a=tau*j/8
            box(x+.944*cos(a),y+.944*sin(a),.024,.097,.097,.035,'eaaa60',a+pi/4)
    for route in routes:
        for j,(u,v) in enumerate(trace(LineString(route),.648)):
            if j%3==0:cyl(u,v,.033,.048,.032,bulb,n=5)
        for s in [-1,1]:
            rail=LineString(route).offset_curve(s*.235)
            tube([(x,y,.027) for x,y in rail.coords],.027,'e4a9765f',5)
    piece('waves')
shore()
landscape()
(root/'public/waves.mesh').write_bytes(stream)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'models/waves.blend'),compress=True)
print('Exported park',len(stream),'bytes')
