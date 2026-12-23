"""Run in a clean Blender 4.5 Python environment. All distances are in gallery units."""
import bpy, math, json, random, sys
from math import sin, cos, pi, tau
from mathutils import Vector, Euler
from pathlib import Path

root = Path(__file__).resolve().parents[1]
hall = json.loads((root / "src/hall.json").read_text())
cats = json.loads((root / "src/cats.json").read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(6)
sys.path.insert(0, str(root/'models'))
from geometry import add, box, lathe, oval, cyl, rod, hoop, inlay, finish, verts, faces, surfaces, stream

gold='efa840'
brass='ad6534'
ink='1d1529'
shine='fffceaee'
pink='f99a97'
from felines import make_cats
make_cats(cats)

from spirit import make_spirit
make_spirit()

# The gallery. The collision layout used by the game also places the displays.
def build_hall(hall,expanded=False):
    W,H=hall['width'],hall['height']
    for x in range(W):
        for y in range(H):
            c=('565079','464764')[(x+y)%2]
            if abs(x+.5-W/2)<W/6 and abs(y+.5-H/2)<.15*H: c=('685683','584c71')[(x+y)%2]
            add([(x+u,y+v,-.0035) for u,v in ((.003,.003),(.997,.003),(.997,.997),(.003,.997))],[(0,1,2,3)],c)
    box(W/2,H/2,-.32,W+.6,H+.6,.5,'22203e')
    # Inlaid compass rose, velvet runners and brass diamond motifs.
    for x,y in hall['stations']:
        for radius in (1.22,1.29):
            inlay(x,y,.005,radius,.015,'b28c69')
        for i in range(8):
            a=tau*i/8
            box(x+cos(a)*1.254,y+sin(a)*1.254,.018,.124,.124,.01,'ffc65f',a+pi/4)
    if expanded:
        runners=[(x,y,6.85,1.92) for x in (10,38) for y in (3.5,26.5)]
        runners+=[(x,y,1.9,5.07) for x in (2.65,45.35) for y in (8.1,21.9)]
        runners+=[(24,y,6.22,1.74) for y in (2.35,27.65)]
    else:
        runners=((8.5,2.49,5.25,1.63),(21.5,2.49,5.25,1.63),(8.5,17.51,5.25,1.63),(21.5,17.51,5.25,1.63),(2.04,6.62,1.51,4.19),(27.96,6.62,1.51,4.19),(2.04,13.38,1.51,4.19),(27.96,13.38,1.51,4.19))
    for x,y,w,d in runners:
        box(x,y,.006,w,d,.013,'8d3359')
        for s in (-1,1):
            for pad in (.065,.15):
                box(x+s*(w/2-pad),y,.015,.026,d-.12,.006,'ecad68')
                box(x,y+s*(d/2-pad),.015,w-.12,.026,.006,'ecad68')
        for k in (-1,0,1):
            u=x+k*w*.289 if w>d else x
            v=y+k*d*.289 if d>w else y
            box(u,v,.019,.365,.365,.006,'be725e',pi/4)
            box(u,v,.023,.256,.256,.006,'7c3155',pi/4)
            box(u,v,.028,.124,.124,.006,'e6a565',pi/4)
    for x,y,w,d in [(W/2,0,W,.36),(W/2,H,W,.36),(0,H/2,.36,H),(W,H/2,.36,H)]:
        h=2.12 if y==0 else .56
        box(x,y,h/2,w,d,h,'433963')
        for z in [.084,h-.094]:
            box(x,y,z,w+.08,d+.08,.084,brass)
        box(x,y,h,w+.13,d+.13,.113,'897198')
        for k in (.45,.56):
            box(x if w>1 else (k if x==0 else x-k),y if d>1 else (k if y==0 else y-k),.002,w if w>1 else .034,d if d>1 else .034,.008,gold)
    for x in range(1,W,2):
        box(x,0,1.27,1.31,.398,1.6,'262550')
        for j in (-1,0,1):
            box(x+.392*j,0,1.31,.315,.409,1.31,'688de4aa')
        box(x,0,1.214,1.33,.433,.052,ink)
        for j in (-1,1):
            cyl(x+.811*j,0,1.1,.14,2.2,'786890')
            cyl(x+.811*j,0,2.2,.195,.124,gold)
    for x in range(1,W,2):
        cyl(x,0,2.155,.209,.12,'b46d3b')
        cyl(x,0,2.29,.164,.199,'c38656',.026)
        for j in range(3):
            box(x,H+.02,.661,.248-j*.056,.248-j*.056,.034,'c08462' if j!=1 else '794466',pi/4)
    for y in [i*2.5 for i in range(1,int(H/2.5))]:
        for x in (0,W):
            box(x,y,.478,.59,.65,.965,'615375')
            box(x,y,1,.68,.72,.089,'b88566')
            cyl(x,y,1.137,.244,.211,'bf8654',.068,8)
    for x,y in hall['lamps']:
        x=.14 if x==1 else W-.14 if x==W-1 else x
        y=.14 if y==1 else H-.14 if y==H-1 else y
        cyl(x,y,.723,.081,1.42,brass)
        cyl(x,y,1.27,.145,.09,gold)
        cyl(x,y,1.49,.14,.38,'ffe18bff',.178,6)
        cyl(x,y,1.754,.22,.192,brass,.02,6)

    # Split animated exhibit tops from their plinths, with a local pivot.
    def split_display(idx,x,y,start):
        nv,nf=start
        saved=(verts[:nv],faces[:nf],surfaces[:nf])
        verts[:]=[(a-x,b-y,c-.63) for a,b,c in verts[nv:]]
        faces[:]=[[i-nv for i in face] for face in faces[nf:]]
        surfaces[:]=surfaces[nf:]
        finish('display'+str(idx),(x,y,.63))
        verts[:],faces[:],surfaces[:]=saved

    for idx,(x,y,w,d) in enumerate(hall['walls']):
        h=.58
        for z,t,pad,c in [(.06,.12,0,'2e253f'),(.31,.43,.10,'6e4257'),(.505,.038,.07,gold),(.569,.08,0,'9b6572'),(.614,.02,.15,'442e4c')]:
            box(x,y,z,w-pad,d-pad,t,c)
        if idx<4:
            for s in (-1,1):
                for t in (-1,1):
                    cyl(x+s*2.52,y+t*1.07,.788,.04,.37,gold)
                    oval(x+s*2.52,y+t*1.07,.992,.078,.078,.078,gold,n=8)
                for j in range(4):
                    X=x-2.52+1.26*j
                    rod((X,y+s*1.07,.941-.19*sin(j*pi/4)),(X+1.26,y+s*1.07,.941-.19*sin((j+1)*pi/4)),.035,'b93961')
            box(x,y+1.31,.66,.74,.13,.08,gold)
            for side in (-1,1):
                X,Y=x+side*2.52,y+1.07
                cyl(X,Y,1.082,.106,.135,'ffdb79ff',.088,8)
                cyl(X,Y,1.18,.123,.087,brass,.029,8)
            if expanded: continue  # Shared interactive tops
            start=len(verts),len(faces)
            if idx in (0,3):
                # Articulated dinosaur skeleton and curling tail.
                bone='ffe0ab'
                pts=[(x+u*.27,y+.17*sin(u*.44),1.36+.30*cos(u*.355)+.16*u/8) for u in range(-8,7)]
                for j,(a,b) in enumerate(zip(pts,pts[1:])):
                    rod(a,b,.053+.003*j,bone)
                    oval(*a,.087,.082,.085,bone,n=8)
                    if 5<=j<=10:
                        for s in (-1,1):
                            q=(a[0]-.08,a[1]+s*.356,a[2]-.24)
                            rod(a,q,.036,bone)
                            rod(q,(a[0]-.044,a[1]+s*.25,1.088),.032,bone)
                for s in (-1,1):
                    rod((x-.62,y,1.57),(x-.41,y+s*.384,1.074),.104,bone)
                    rod((x-.41,y+s*.384,1.074),(x-.7,y+s*.46,.69),.086,bone)
                    oval(x-.59,y+s*.46,.704,.227,.11,.07,bone)
                oval(x+1.87,y,1.53,.51,.322,.28,bone)
                oval(x+1.99,y,1.298,.37,.245,.084,bone)
                for s in (-1,1):
                    oval(x+1.77,y+s*.285,1.581,.094,.052,.103,ink)
                for u in (-1,1): cyl(x+u*1.1,y,1,.031,.76,brass)
            elif idx==1:
                for a in (0,.52,1.08):
                    hoop(x,y,1.49,.885,.034,gold,(a,.5,a))
                oval(x,y,1.46,.601,.601,.601,'39828a')
                for s in (-1,1):
                    cyl(x+s*1.68,y,1.005,.254,.801,brass,.147)
                    oval(x+s*1.68,y,1.53,.28,.28,.28,'f2ae48' if s==1 else 'b489ff')
            else:
                for j in range(16):
                    z=.65+j*.078
                    box(x,y,z,2.2-.13*j,1.89-.109*j,.08,'d99954' if j<14 else 'ffdb77aa')
                for s in (-1,1):
                    for j in (-1,1):
                        cyl(x+s*1.87,y+j*.54,1.22,.212,1.2,'bc8254',.13,5)
                        cyl(x+s*1.87,y+j*.54,1.922,.141,.207,gold,.001,5)
            split_display(idx,x,y,start)
        elif idx in (4,5):
            for k in range(5):
                box(x,y-1.67+k*.832,.886,.91,.79,.5,'3e2d46')
                for s in (-1,1):
                    for j in range(6): box(x+s*.436,y-1.976+k*.832+j*.122,.938,.11,.097,random.uniform(.231,.434),random.choice(['ae475d','497581','886085','df9953']))
            box(x,y,1.223,1.15,4.2,.123,'a9654b')
            box(x,y,1.298,1.09,4.14,.041,'57374c')
            for s in (-1,1):
                box(x+s*.472,y,1.33,.029,4.03,.02,'e4aa6a')
                box(x,y+s*2,1.33,.943,.028,.02,'e4aa6a')
            for k in range(-2,3):
                box(x,y+k*.719,1.33,.29,.29,.026,'dfa35c',pi/4)
                box(x,y+k*.719,1.348,.196,.196,.014,'613e52',pi/4)
        elif 10<=idx<18:
            # Freestanding velvet screens with gold trim, blocking side-to-side beams.
            velvet='325d72' if idx%2 else '8d3557'
            box(x,y,1.04,w-.24,d-.2,.88,velvet)
            box(x,y,1.474,w-.12,d-.08,.09,brass)
            box(x,y,1.522,w-.22,d-.21,.02,velvet)
            for s in (-1,1):
                box(x+s*(w/2-.18),y,1.54,.032,d-.24,.03,gold)
                cyl(x,y+s*(d*.5-.24),1.12,.234,1.1,brass,n=8)
                cyl(x,y+s*(d*.5-.24),1.75,.188,.3,gold,.014,8)
            for i in range(-1,2):
                box(x,y+i*d*.235,1.55,.34,.34,.04,gold,pi/4)
                box(x,y+i*d*.235,1.58,.23,.23,.03,'68bbc9' if idx%2 else 'ed8952',pi/4)
        elif 18<=idx<22:
            # Specimen cases.
            box(x,y,.68,w-.25,d-.24,.105,'222843')
            for j in range(-2,3):
                X=x+j*.87
                cyl(X,y,.765,.32,.084,brass,n=8)
                shade=['b67bf4','6fd5db','f9aa55','82d6a0','f47ca0'][j+2]
                cyl(X,y,.959,.16,.34,shade,.255,5)
                cyl(X,y,1.27,.255,.29,shade,.01,5)
        elif idx in (22,23):
            for scale,z in ((.71,.69),(.59,.82)):
                box(x,y,z,scale*1.6,scale*1.6,.14,brass,pi/4)
            cyl(x,y,1.56,.598,1.38,'477b90',.273,4)
            cyl(x,y,2.46,.29,.45,gold,.01,4)
        elif idx==24:
            # The central armillary.
            for z,r,col in ((.67,1.18,brass),(.78,1.02,ink),(.88,.85,gold)):
                cyl(x,y,z,r,.119,col,n=24)
            cyl(x,y,1.38,.322,.98,brass,.15)
            oval(x,y,1.94,.64,.64,.64,'ffb340aa',n=20)
            for i,rot in enumerate(((.37,.31,0),(1.12,-.45,.5),(-.92,.66,1.3))):
                hoop(x,y,1.94,1.02+i*.139,.053,gold,rot)
            for j in range(10):
                a=j*tau/10
                box(x+1.76*cos(a),y+1.76*sin(a),.021,.36,.114,.012,gold,a)
        else:
            for X in ([x-1.3,x,x+1.3] if w>2 else [x]):
                cyl(X,y,.943,.281,.665,'796885',.207)
                cyl(X,y,1.244,.31,.101,gold)
                lathe(X,y,1.31,[(.14,.14,0),(.23,.23,.16),(.235,.235,.32),(.121,.121,.413),(.156,.156,.523),(.001,.001,.521)],'459caa')
                hoop(X,y,1.556,.231,.015,gold)
                hoop(X,y,1.82,.145,.046,'d49b4c')
                cyl(X,y,1.83,.113,.031,'313356')
                for j in range(6):
                    a=tau*j/6
                    oval(X+.134*sin(a),y+.134*cos(a),1.95,.069,.145,.174,'40a386' if j%2 else '67bc84',(-.71,0,-a),n=7)
    for ax,ay,bx,by in hall['rails']:
        for s in [-1,1]:
            box((ax+bx)/2+(s*.235 if ax==bx else 0),(ay+by)/2+(s*.235 if ay==by else 0),.014,abs(ax-bx)+.03,abs(ay-by)+.03,.026,'ad8062')
    for x,y in hall['stations']:
        cyl(x,y,.016,.928,.032,'373359',n=48)
        inlay(x,y,.036,.814,.021,gold)
        for j in range(12):
            a=tau*j/12
            box(x+.708*cos(a),y+.708*sin(a),.043,.119,.032,.016,gold,a)
    if expanded:
        # Local origin keeps the signed, millimetre-resolution vertex format in range.
        verts[:]=[(x-W/2,y-H/2,z) for x,y,z in verts]
        finish('grand',(34+W/2,H/2,0))
        for i,(x,y,*_) in enumerate(hall['walls'][:4]):
            copy=bpy.data.objects['display'+str(i)].copy()
            copy.location=(34+x,y,.63)
            bpy.context.scene.collection.objects.link(copy)
    else:
        finish('gallery')

build_hall(hall)
build_hall(json.loads((root/'src/grand.json').read_text()),True)

for k in range(4):
    cyl(0,0,.059+k*.021,.535-k*.042,.021,[brass,gold,ink,'795448'][k],n=8)
for s in [-1,1]: rod((0,s*.23,.144),(.229,0,.144),.038,'ffdb81aa')
finish('shuttle',(-3,0,0))
# Lantern oil dispenser. The same vessel stands behind every refill ring.
# Enamel barrel, ribbed brass shoulders, glass oil gauge and a hand pump.
enamel='146266'
mint='76ffdcff'
oil='ffad35ff'
lathe(0,0,0,[(0,0,.04),(.36,.3,.04),(.41,.34,.12),(.37,.3,.2),
    (.37,.3,.65),(.32,.27,.74),(.22,.19,.79),(0,0,.79)],enamel,n=24)
for h,r in [(.086,.409),(.194,.389),(.643,.383),(.718,.345)]:
    lathe(0,0,h,[(r-.03,r*.83-.03,-.036),(r,r*.83,-.019),(r,r*.83,.019),
        (r-.03,r*.83-.03,.036)],gold,n=24)
cyl(0,0,.8,.22,.085,brass,.18,n=20)
cyl(0,0,.88,.14,.12,gold,n=16)
cyl(0,0,.987,.06,.16,'fff0aa',n=12)
cyl(0,0,1.069,.182,.065,brass,n=18)
cyl(0,0,1.114,.17,.035,mint,n=18)
# Both the loop and the spout stay readable from the TV's steep angle.
hoop(-.377,0,.51,.236,.048,'f4af50',(pi/2,0,0),n=18)
rod((.28,0,.43),(.586,0,.778),.125,brass,.073,n=12)
rod((.57,0,.76),(.785,0,.783),.082,gold,.066,n=12)
rod((.765,0,.78),(.78,0,.68),.081,'ffe180',.06,n=10)
oval(.78,0,.574,.045,.045,.065,oil,n=8)
# Recessed front badge and luminous teardrop.
for y,r,c in [(.294,.218,gold),(.314,.188,'142539')]:
    cyl(0,y,.42,r,.028,c,n=20,rot=(pi/2,0,0))
lathe(0,.342,.408,[(0,0,-.125),(.09,.03,-.097),(.109,.04,-.02),
    (.039,.02,.106),(0,0,.17)],oil,n=14)
oval(.048,.378,.38,.024,.01,.036,'fff5c0ff',n=8)
for side in [-1,1]:
    rod((.276*side,.213,.246),(.276*side,.213,.58),.028,mint,n=8)
finish('cell',(-4,0,0))
# Sliding iron gates.
for y in [-1,1]:
    cyl(0,y,.72,.117,1.44,brass)
    oval(0,y,1.5,.13,.13,.13,gold,n=10)
for i in range(-4,5):
    cyl(0,i*.20,.58,.052,1.16,'41305f')
    cyl(0,i*.20,1.2,.087,.21,gold,.001,6)
for z in (.18,.85):
    box(0,0,z,.15,2,.098,'d68755')
box(0,0,1.11,.19,2.06,.047,'ff9369de')
finish('gate',(-6,0,0))
# Small floating cat soul, separate from the sleeping 3D body.
aqua='c9edffef'
oval(0,0,.4,.275,.253,.234,aqua)
for s in [-1,1]:
    cyl(.15*s,0,.615,.112,.27,aqua,0,6)
    oval(.096*s,.234,.414,.036,.026,.059,ink,n=9)
    oval(.225*s,.07,.226,.091,.097,.061,aqua,n=9)
oval(0,.25,.338,.029,.025,.023,'df75a1')
lathe(0,0,0,[(.019,.019,.004),(.092,.086,.087),(.168,.16,.246)],aqua,n=12,wave=.018)
hoop(0,0,.83,.21,.024,'ffd66eff')
finish('wisp',(-8,0,0))
(root/'public/gallery.mesh').write_bytes(stream)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'models/gallery.blend'),compress=True)
print('Exported',len(stream),'bytes')

