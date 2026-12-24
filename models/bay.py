"""Blender source for Lantern Bay. The coast, buildings and pier export their actual footprints."""
from geometry import *
from mathutils.geometry import tessellate_polygon
from math import atan2,hypot,ceil
from random import seed, uniform as u, choice
from pathlib import Path
import json

bpy.ops.wm.read_factory_settings(use_empty=True)
seed(1948)
root=Path(__file__).resolve().parents[1]
stone=['667891','8493a6','586781','96a6ad','758497']
wood=['bd845d','a97254','986048','c79169','b37a51']
iron,oak,rope,brass,bulb='343343','643e34','e1bc8a','d5994c','ffcb77ff'
walls,islands,lamps=[],[],[]
def group(name):
    verts[:]=[(x-21,y-13,z) for x,y,z in verts]
    finish('bay'+name,(21,13,0))
def ring(x,y,r,n=24):
    return [(x+r*cos(tau*i/n),y+r*sin(tau*i/n)) for i in range(n)]
def rect(x,y,w,d):
    return [(x+w*i/2,y+d*j/2) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
def block(x,y,w,d,outline=None):
    walls.append([x,y,w,d])
    islands.append(outline or rect(x,y,w,d))
def surface(poly,z,c):
    points=[Vector((x,y,z)) for x,y in poly]
    tris=tessellate_polygon([points])
    add(points,[t if (points[t[1]]-points[t[0]]).cross(points[t[2]]-points[t[0]]).z>0 else t[::-1] for t in tris],c)
def edges(path):
    return zip(path,path[1:])
def loop(path):
    return edges(path+path[:1])
def mix(a,b,t):
    return tuple(x+(y-x)*t for x,y in zip(a,b))
def rubble(x,y,z,r,h):
    a=u(-pi,pi)
    lathe(x,y,z,[(r*.97,r*.74,-h),(r,r*.8,h*.25),(.66*r,.58*r,h*.89),(.01,.01,h)],choice(stone),6,(u(-.35,.35),u(-.32,.32),a),False)
def shoreRocks(poly):
    surface(poly,0,'63928b')
    for p,q in loop(poly):
        add([(*p,-2),(*q,-2),(*q,0),(*p,0)],[(0,1,2,3)],'424964')
        n=ceil(hypot(q[0]-p[0],q[1]-p[1])/.79)
        for i in range(n):
            x,y=mix(p,q,i/n)
            rubble(x,y,-1.04,u(.62,1.16),u(.8,1.26))
            rubble(x,y,-.15,u(.26,.47),u(.19,.44))
            for _ in range(2):
                r=u(.07,.25)
                rubble(x+u(-.65,.65),y+u(-.65,.65),-.04,r,.69*r)
# Three walks around the inlet. The south pier curves back to shore at both ends.
north=[(1.1,11.2),(1.7,9.7),(3.5,8.35),(6.4,8.6),(8,7.75),(8.7,5.65),(10,4.55),(13.3,3.58),(16,3.23),(19,4.82),(21.8,4.6),(23,3),(27,2.4),(29.2,1),(33,1.65),(36.4,.7),(39.5,1.55),(40.6,4.3),(39.95,7.2),(41.56,10.75),(41,15.12),(39.8,17.1),(38,17.5)]
pier=[(38,19.5),(37.1,21),(39.4,23.5),(37.58,25.1),(35,22.58),(32.8,23.7),(29,24),(25,23.6),(25,20)]
beach=[(35.5,17.5),(34.6,18.6),(31,19.9),(27.5,20),(25,20)]
inside=[(27.5,21.4),(31.8,21.15),(34.7,19.6),(35.5,17.5)]
south=[(23,19.5),(21.4,18.3)]
bridge=[(18.2,20.6),(16.5,22.55),(14.55,22.77),(11,21.22),(8.8,21.45),(6.2,23.4),(3.66,23.8),(2.4,22.2),(3.1,19.5),(4.5,17),(4.55,15),(1.7,13)]
bluff=[(19.95,16.25),(17,17.73),(13,17.55),(10,16.5),(9,17.1),(8.8,18.6),(11.5,19),(15.4,20),(16.75,18.55)]
# The inner cliff is a cutout below the short rope bridge.
shore=north+pier+south+bridge
inlets=[beach[1:4]+inside,bluff]
# Construct main land as one continuous polygon around the inlet and the headland.
land=north+beach+south+bluff+bridge
shoreRocks(land)
reefs=[(5,6,1.18),(3.8,6.75,.48),(18.9,1.7,.87),(23.8,22.9,1.13),(1.28,16.54,.81),(9,23.75,.68),(40.5,20,1.42),(21,23,.65),(7,3.5,.54),(12,1.45,.34)]
for x,y,r in reefs:
    rubble(x,y,-1.35,r,r*.81)
group('Cliffs')
# Foam falls off from the shore. The high bit keeps this surface level, while
# the low seven bits fade the moving breakers into the surrounding water.
surface(rect(21,13,64,60),-1.56,'12457080')
def surf(x,y,r,z):
    start=len(verts)
    pts=[(x,y,z)]+[(a,b,z) for a,b in ring(x,y,r,12)]
    add(pts,[(0,i+1,(i+1)%12+1) for i in range(12)],'efffffff')
    for j in range(1,13): vertex_tags[start+j]=128
for x,y,r in reefs: surf(x,y,r+1.6,-1.54)
for a,b in loop(land):
    dx,dy=b[0]-a[0],b[1]-a[1]
    k=2.04/hypot(dx,dy)
    start=len(verts)
    add([(*a,-1.55),(a[0]+dy*k,a[1]-dx*k,-1.55),(b[0]+dy*k,b[1]-dx*k,-1.55),(*b,-1.55)],[(0,1,2,3)],'efffffff')
    vertex_tags[start+1]=vertex_tags[start+2]=128
    surf(*a,2.04,-1.549)
group('Ocean')
def footpath(path,wide=1.65):
    last=None
    for i,(x,y) in enumerate(path):
        p,q=path[max(i-1,0)],path[min(i+1,len(path)-1)]
        a=atan2(q[1]-p[1],q[0]-p[0])
        dx,dy=-sin(a)*wide*.5,cos(a)*wide*.5
        pair=[(x-dx,y-dy),(x+dx,y+dy)]
        if last: surface(last+pair[::-1],.009,'aa9f83')
        last=pair
    for a,b in edges(path):
        n=ceil(hypot(b[0]-a[0],b[1]-a[1])/.48)
        for i in range(n):
            x,y=mix(a,b,i/n)
            for _ in range(3):
                s=u(.11,.32)
                cyl(x+u(-.6,.6),y+u(-.6,.6),.016,s,.016,choice(['d1bf9f','c3af92','dbceb3','9a9283']),n=6,rot=(0,0,u(0,2)))
footpath([(3.4,21.7),(5,20),(6.3,16),(5.5,12),(9.35,11.5),(10.6,8.7),(12,6.8),(15.3,6),(19,7.25),(23,6.4),(26,5),(30,4.8),(34.9,5.8),(37.7,8.2),(37,12),(36.54,16.7),(35,17.6),(30,18.24),(27,18),(23,16),(21,13),(19,11.7),(16.6,14),(14.6,15.5),(11,14.9),(9.35,11.5)])
footpath([(5.3,20.45),(8.7,19.95),(12.5,20.6),(15.35,21.33),(20,17.7),(23,16)])
footpath([(19,11.7),(22,11),(25.3,11.6)])
footpath([(30,5),(30,7.3)])
footpath([(21.5,6.8),(22,11)])
for _ in range(410):
    x,y= u(1,41),u(1,24)
    if sum((a[1]>y)!=(b[1]>y) and x<a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]) for a,b in loop(land))%2 and not (24.8<x<35.2 and 6.9<y<16.5):
        for j in range(3):
            dx=u(-.16,.16)
            add([(x+dx-.065,y,0),(x+dx+.06,y,.001),(x+dx*2,y+.11,u(.08,.25))],[(0,1,2)],choice(['519879','7aba94','3f8075','add9ba']))
group('Path')

def light(x,y,z=1.47):
    lamps.append([x,y])
    cyl(x,y,z/2,.091,z,oak)
    cyl(x,y,.16,.2,.32,iron,.14)
    cyl(x,y,z-.21,.21,.09,brass)
    cyl(x,y,z,.14,.37,bulb,.18,6)
    cyl(x,y,z+.26,.27,.19,iron,.06,6)
    cyl(x,y,z+.38,.051,.09,brass)
def railing(path,z=.54):
    for p,q in edges(path):
        n=ceil(hypot(q[0]-p[0],q[1]-p[1])/1.62)
        for i in range(n):
            a,b=mix(p,q,i/n),mix(p,q,(i+1)/n)
            cyl(*a,(z-1.55)/2,.105,z+1.55,oak,n=7)
            cyl(*a,z,.121,.105,rope,n=7)
            m=(*mix(a,b,.5),z-.23)
            rod((*a,z-.07),m,.028,rope,n=4)
            rod(m,(*b,z-.07),.028,rope,n=4)
def boards(left,right):
    for (a,b),(p,q) in zip(edges(left),edges(right)):
        n=ceil(max(hypot(e[0]-f[0],e[1]-f[1]) for e,f in [(a,b),(p,q)])/.39)
        for i in range(n):
            s,t=i/n,(i+.965)/n
            poly=[mix(a,b,s),mix(a,b,t),mix(p,q,t),mix(p,q,s)]
            surface(poly,.032,choice(wood))
            for f,g in loop(poly):
                add([(*f,-.13),(*g,-.13),(*g,.032),(*f,.032)],[(0,1,2,3)],oak)
    railing(left)
outer=[north[-1],pier[0],pier[1],pier[4],pier[5],pier[6],pier[7],pier[8]]
inner=[inside[-1],(35.2,18.65),inside[2],(33.6,20.18),inside[1],(29.25,21.33),inside[0],beach[3]]
boards(outer,inner)
railing(inner[:-1])
boards([pier[1],pier[2]],[pier[4],pier[3]])
railing([pier[4],pier[3]])
boards([south[-1],bridge[0]],[bluff[0],bluff[-1]])
railing([bluff[0],bluff[-1]])
railing([(21.4,18.25),(23.3,19.2),(25.1,19.64)])
railing([(13,17.38),(16.8,17.53),(19.4,16.26)])
for x,y in [(38,17.5),(32.8,23.7),(25,23.6),(37.58,25.1),(16.75,18.55),(21.4,18.3),(4.18,18.26),(7.5,12.75),(10.5,5.3),(20,5.35),(28.4,4.25),(36.75,6),(39,13.6),(24.45,11),(30.75,16.74)]:
    light(x,y)
# Stone sea wall and coping.
for a,b in edges(north[:13]):
    n=ceil(hypot(a[0]-b[0],a[1]-b[1])/.62)
    for i in range(n):
        x,y=mix(a,b,(i+.5)/n)
        angle=atan2(b[1]-a[1],b[0]-a[0])
        w=hypot(a[0]-b[0],a[1]-b[1])/n
        box(x,y,.19,w,.33,.55,choice(stone),angle)
        box(x,y,.51,w-.018,.41,.12,'b4c0c4',angle)
group('Pier')
# Lantern room, gallery walk and whitewashed masonry on a circular base.
tx,ty=14.6,10.9
block(tx,ty,6.1,6.1,ring(tx,ty,3.05,36))
def disc(z,r,h,c,rt=None):
    cyl(tx,ty,z,r,h,c,rt,36)
disc(.22,3.12,.47,'53607a',3)
disc(.44,3,.14,'bab5ad')
disc(1.47,2.72,2.05,'ddd4bd',2.35)
disc(1.73,2.54,.56,'b7463a',2.44)
disc(2.53,2.4,.19,iron,2.69)
disc(2.72,2.84,.19,'9eaeb3')
disc(2.82,2.65,.09,'69697b')
for i in range(28):
    a=tau*i/28
    x,y=cos(a),sin(a)
    cyl(tx+2.72*x,ty+2.72*y,3.12,.05,.62,iron,n=6)
    box(tx+2.96*x,ty+2.96*y,.29,.27,.652,.29,choice(stone),a)
    if i%4==1:
        box(tx+2.58*x,ty+2.58*y,1.25,.17,.53,.89,iron,a)
        box(tx+2.68*x,ty+2.68*y,1.25,.06,.34,.62,bulb,a)
        box(tx+2.73*x,ty+2.73*y,1.25,.03,.39,.069,oak,a)
hoop(tx,ty,3.43,2.72,.06,brass)
for i in range(21):
    a=tau*i/21
    box(tx+2.08*cos(a),ty+2.08*sin(a),2.88,.88,.055,.02,'bdc7c8',a)
disc(3,1.48,.31,oak)
disc(3.16,1.38,.09,brass)
disc(3.73,1.16,1.08,'ffbc50ff')
for i in range(9):
    a=tau*i/9
    cyl(tx+1.25*cos(a),ty+1.25*sin(a),3.76,.083,1.25,iron,n=6)
for i in range(3): disc(3.45+i*.29,1.18,.054,brass)
disc(4.41,1.64,.15,iron)
disc(4.91,1.74,.91,'c05243',.18)
for i in range(12):
    a=tau*i/12
    rod((tx+1.74*cos(a),ty+1.74*sin(a),4.46),(tx,ty,5.5),.035,'ec9466',n=5)
disc(5.57,.084,.6,brass)
oval(tx,ty,5.87,.16,.16,.15,'ffe295ff',n=7)
box(tx,ty+2.73,1.1,1.16,.32,1.85,oak)
box(tx,ty+2.92,1.1,.91,.12,1.68,'73392f')
cyl(tx,ty+3.01,1.49,.24,.08,brass,n=12,rot=(pi/2,0,0))
cyl(tx,ty+3.066,1.49,.16,.04,bulb,n=12,rot=(pi/2,0,0))
for i in range(3): box(tx,ty+3+i*.25,.3-i*.11,1.54+.26*i,.32,.17,choice(stone))
pad=[tx,15.6]
cyl(*pad,.036,1.02,.04,iron,n=32)
inlay(*pad,.062,.88,.04,brass)
for i in range(8):
    a=i*pi/4
    box(tx+.46*cos(a),pad[1]+.46*sin(a),.064,.41,.113,.023,'ffe5a5ff',a)
group('Tower')
# A rotating, brass-rimmed bullseye lens. Local +X points along the beam.
for x,r,c in [(1.28,.61,iron),(1.39,.54,brass),(1.48,.45,'ffecafff')]:
    cyl(x,0,0,r,.15,c,n=20,rot=(0,pi/2,0))
finish('bayLens',(tx,ty,3.76))

# The cottage has four exits. The ghost can close either side door.
house=[25,7,35,16.25]
block(32,3.2,3.84,2.36)
block(28,13.23,2.12,1.12)
block(38.85,10.1,2.12,3.56)
surface(rect(30,11.625,10,9.25),.024,oak)
for j in range(22):
    for i in range(3): box(26.66+i*3.33,7.21+j*.42,.034,3.31,.401,.018,choice(wood))
def wall(a,b):
    x,y=mix(a,b,.5)
    w,d=abs(a[0]-b[0]) or .26,abs(a[1]-b[1]) or .26
    block(x,y,w,d)
    box(x,y,.53,w,d,1.06,'885344')
    box(x,y,1.09,w+.08,d+.08,.14,oak)
    box(x,y,.22,w+.045,d+.045,.12,'cf9362')
    for i,j in [a,b]:
        box(i,j,.59,.34,.34,1.2,oak)
        box(i,j,1.23,.37,.37,.08,brass)
for x in [25,35]:
    wall((x,7.13),(x,10.75))
    wall((x,12.85),(x,16.12))
for y in [7,16.25]:
    wall((24.87,y),(28.95,y))
    wall((31.05,y),(35.13,y))
wall((30.9,13.44),(30.9,16.12))
wall((31.7,10.6),(34.87,10.6))
wall((25.13,10.15),(27.8,10.15))
for x,y,w,d in [(28.1,13.4,4.24,3.58),(33.45,9,2.22,2.91),(32.8,14.01,2.83,3)]:
    for i,c in enumerate(['82343e','ecb45b','ac4852']):
        box(x,y,.05+.006*i,w-i*.17,d-i*.17,.008,c)
box(28,13.23,.4,2.12,1.12,.68,oak)
box(28,13.23,.77,2.28,1.21,.14,'db9361')
for x,y in [(27.6,13.2),(33.91,12.83),(25.6,8.1),(33.9,7.77),(28,15.95)]:
    lamps.append([x,y])
    cyl(x,y,.5,.09,1,brass)
    cyl(x,y,1.18,.21,.4,bulb,.14)
    cyl(x,y,1.45,.24,.13,brass,.08)
for x,y in [(28.6,13.5),(27.93,12.94)]:
    cyl(x,y,.86,.19,.04,'fff6d5')
    oval(x,y,.95,.12,.12,.12,'cb4c30',n=6)
for y in [8.8,14.48]:
    block(33.54,y,1.53,2.21)
    box(33.54,y,.32,1.53,2.21,.55,oak)
    box(33.54,y,.7,1.44,2,.35,'f0deab')
    box(33.54,y+.39,.88,1.48,1.29,.22,'ae4545' if y>10 else '469d9c')
    box(33.54,y-.62,.97,1.07,.47,.22,'fff0df')
block(26.54,7.74,2.64,1.15)
box(26.54,7.74,.65,2.64,1.15,1.3,'4e4148')
for i in range(7):
    box(25.39+.38*i,7.76,1.38,.35,1.23,.16,choice(stone))
    if i in [0,1,5,6]: box(25.39+.38*i,8.26,.65,.37,.42,1.34,choice(stone))
    else: cyl(25.39+.38*i,8.39,.49,.24,u(.55,.94),'ff9630ff',.025,6)
group('House')
def hut(x,y,w,d):
    box(x,y,.98,w,d,1.96,'9c664d')
    across=w>d
    def part(dx,dy,z,b,h,l,c):
        if across: box(x+dx,y+dy,z,b,h,l,c)
        else: box(x+dy,y+dx,z,h,b,l,c)
    for s in [-1,1]:
        for t in [-1,1]: part(1.88*s,1.11*t,1,.16,.16,2.2,oak)
        part(s*1.27,1.15,1.18,.69,.17,.84,oak)
        part(s*1.27,1.26,1.18,.53,.095,.64,bulb)
        for i in range(5):
            for j in range(7):
                a=(j-3)*.57
                part(a,s*(1.24-.274*i),2.05+.186*i,.561,.34,.16,choice(['425780','6075a0','556895','415474']))
    part(0,0,2.95,4.18,.17,.19,iron)
    part(0,1.17,.86,.92,.15,1.72,oak)
    part(0,1.27,1.26,.43,.07,.42,bulb)
hut(32,3.2,3.84,2.36)
hut(38.85,10.1,2.12,3.56)
def crate(x,y,s):
    block(x,y,s,s)
    box(x,y,s/2,s,s,s,oak)
    box(x,y,s,s*.9,s*.9,.03,choice(wood))
    for a in [-pi/4,pi/4]: box(x,y,s+.035,s*1.19,.092,.049,rope,a)
def barrel(x,y):
    block(x,y,.91,.91,ring(x,y,.455,10))
    cyl(x,y,.54,.44,1.08,choice(wood),n=10)
    for z in [.18,.9,1.08]: cyl(x,y,z,.456,.097,iron,n=10)
    cyl(x,y,1.144,.39,.05,'d19c6c',n=10)
for x,y in [(3.25,10),(4.3,9.74),(19.5,9.4),(21.98,14.16),(34.62,3.4),(37,8.85),(24.4,6.1),(9.04,14.6),(31.85,18.98),(23.77,12.97),(13.5,21.25),(29.45,3.25)]: barrel(x,y)
for x,y in [(3,11.13),(20.43,9.25),(23,14.3),(23.35,5.7),(36.37,9.93),(35.6,3.46),(8.1,14.38),(27,18.9),(7,21.45),(12.6,5),(4.6,22.71)]: crate(x,y,.91)
for x,y in [(25.9,3.81),(4.43,13.01)]:
    block(x,y,2.72,1.6)
    for s in [-1,1]:
        cyl(x+s*1.34,y,1.11,.074,2.22,oak)
        for j in range(8):
            a=x-1.52+j*.38
            add([(a,y,2.17),(a+.38,y,2.17),(a+.38,y+s*.96,1.51),(a,y+s*.96,1.51)],[(0,1,2,3) if s==1 else (3,2,1,0)],'f8dfab' if j%2 else 'd59861')
    box(x,y,.39,2.62,1.46,.78,oak)
for x,y,h in [(38.3,3.4,3.8),(39.45,4.7,2.65),(37.1,2.16,2.55),(40.08,14.6,2.57),(27.83,3.3,2.4),(10.26,7.4,2.59),(9.5,8.42,1.72),(16.74,4.8,2.24),(6.68,10,1.87),(22.34,8.72,1.9),(18.25,15.59,2.14),(4.71,19.74,1.88),(24.07,17.92,2.16)]:
    block(x,y,1.06,1.06,ring(x,y,.53,9))
    cyl(x,y,.44,.16,.88,oak)
    for i,c in enumerate(['1c535b','2c7371','459385','6aaaa0']):
        cyl(x,y,h*(.36+.166*i),h*(.32-.043*i),.42*h,c,.01,8,rot=(0,0,i))
group('Props')
# Rocking clinker-built rowboats, with separate gunwales, thwarts and oars.
boats=[(28.7,25.18,-.14),(35.07,24.54,.9),(39.48,21.74,.78)]
for i,(x,y,angle) in enumerate(boats):
    hull=[(-1.37,-.34),(-.36,-.56),(.68,-.42),(1.52,0),(.68,.42),(-.36,.56),(-1.37,.34)]
    surface(hull,.04,oak)
    for a,b in loop(hull):
        add([(*a,0),(*b,0),(*b,.38),(*a,.38)],[(0,1,2,3),(3,2,1,0)],wood[2+i])
        rod((*a,.38),(*b,.38),.055,rope,n=5)
    for t in [-.97,-.22,.56]:
        box(t,0,.28,.21,.89,.075,wood[0])
    rod((-.6,-.69,.44),(.74,.98,.44),.042,rope,n=5)
    box(.7,.94,.44,.5,.18,.075,wood[1],.9)
    finish('bayBoat'+str(i),(x,y,-1.49))
    bpy.data.objects['bayBoat'+str(i)].rotation_euler.z=angle
plan=dict(width=42,height=26,shore=shore,islands=islands+inlets,walls=walls,lamps=lamps,rails=[],
          ghost=[36.56,13.45],spawns=[[6.5,12.1],[9.2,11.15],[12.38,15.6],[15,6.29],[6.9,17.4],[18.64,13],[19.42,7],[7.8,20.04]],
          gates=[[x,11.8,.26,2.1] for x in [25,35]],stations=[[5.3,11],[4.77,21.65],[14.9,21.46],[12,6.54],[20.74,14.52],[21.99,5.85],[30,9.67],[29,18.08],[37.54,6.55],[36.63,17.35],],
          switchPad=pad,cottage=house,boats=boats)
def rounded(obj):
    if isinstance(obj,(list,tuple)): return [rounded(a) for a in obj]
    if isinstance(obj,float): return round(obj,4)
    return obj
(root/'src/bay.json').write_text(json.dumps({k:rounded(v) for k,v in plan.items()},separators=(',',':'))+'\n')
(root/'public/bay.mesh').write_bytes(stream)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'models/bay.blend'))
print('Bay mesh',len(stream))
