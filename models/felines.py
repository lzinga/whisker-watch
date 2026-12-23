"""Whisker Watch kittens. Blender coordinates use +Y for the nose and Z up."""
from math import sin, cos, pi, tau, exp, sqrt
from mathutils import Vector, Euler
from geometry import add, lathe, finish, verts, vertex_tags

# Per-part material tags, shared with the BabylonJS coat shader in velvet.ts.
def mat(hex_color, kind=0):
    return hex_color + format(kind, '02x')

gold = mat('efac40',3)
ink = mat('321e38')
nose = mat('f48788', 13)
star = mat('ffde93',11)
eye_level = 1.194
PIPPIN = 3
LUCKY = 4
MOCHI = 5
SNICKERS = 6
FRISKY = 7
SUSHI = 8
BRAMBLE = 9
BUTTERNUT = 10
MITTENS = 11
OREGANO = 12
BLACK_CATS = (BRAMBLE,MITTENS)
COPYCATS = (LUCKY,FRISKY,PIPPIN)
WHITE_PAWS = 'fffaf1'


def gem(x,y,z,rx,ry,rz,c,n=10,rings=6,rot=(0,0,0)):
    lathe(x,y,z,[(rx*max(.001,sin(pi*j/rings)),ry*max(.001,sin(pi*j/rings)),
                 -rz*cos(pi*j/rings)) for j in range(rings+1)],c,n,rot)


def strip(rows, color, smooth=True):
    n=len(rows[0])
    add([p for ring in rows for p in ring],
        [(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
         for j in range(len(rows)-1) for i in range(n)],color,smooth)


def stroke(path, radii, color, sides=6):
    # Transport the frame along the centerline to avoid seams at bends.
    p=[Vector(v) for v in path]
    ref=Vector((0,1,0))
    rows=[]
    for j,(v,r) in enumerate(zip(p,radii)):
        d=(p[min(j+1,len(p)-1)]-p[max(0,j-1)]).normalized()
        u=d.cross(ref).normalized()
        ref=u.cross(d).normalized()
        rows.append([tuple(v+(ref*cos(tau*i/sides)+u*sin(tau*i/sides))*r) for i in range(sides)])
    strip(rows,color)


def ear(s,coat,h,soft,rounded=False,dark=False,clipped=False):
    # Rounded ear shell with a curved outside, rolled lip and inset bowl.
    edge=[(.118,1.442),(.302,1.626),(.458,h),(.503,h+.006),(.529,h-.042),
          (.533,1.531),(.506,1.326),(.433,1.254),(.23,1.334)]
    if clipped:
        # The tips are missing. Hold a broad horizontal edge across the
        # shell and bowl, softening just the two corners of each ear.
        # An upright ear narrows as it rises. Stop both slopes at the cut,
        # keeping the broad root and the straight edge of the missing tip.
        edge=[(.101,1.356),(.181,1.465),(.298,h-.021),(.315,h),(.341,h),
              (.473,h),(.502,h),(.519,h-.012),(.528,h-.053),
              (.559,1.493),(.582,1.352),(.529,1.256),(.25,1.299)]
    outline=[]
    for i,p in enumerate(edge):
        for q in (edge[i-1],edge[(i+1)%len(edge)]):
            outline.append(tuple(.77*a+.23*b for a,b in zip(p,q)))
    if s<0: outline.reverse()
    cx,cz=(.395,1.503) if clipped else (.398,1.512)
    prev=None
    shell=[]
    inside=('572f3b','905255','c18078') if dark else ('b76671','f39289','ffb399')
    if clipped: inside=('68555a','987870','c29d8c')
    for f,y,color in [(.005,-.205,coat),(.65,-.151,coat),(.963,-.048,coat),
                      (1,.039,coat),(.944,.104,coat),(.79,.135,coat),(.68,.128,coat),
                      (.53,.113,mat(inside[0],8)),(.28,.094,mat(inside[1],8)),
                      (.003,.082,mat(inside[2],8))]:
        depth=y+.085 if clipped else y
        ring=[(s*(cx+f*(x-cx)),depth+.12*(z-cz)*f+.041*(x-cx)*f,cz+f*(z-cz)) for x,z in outline]
        # The swept-back ears expose the outer shell in profile. Share
        # vertices across its rings for a continuous surface up to the lip.
        if rounded and color==coat:
            shell.append(ring)
        elif prev:
            if shell:
                strip(shell,coat)
                shell.clear()
            strip([prev,ring],color)
        prev=ring
    if clipped: return
    for j in range(2):
        stroke([(s*(.414+.034*j),.143,1.409),(s*(.411+.04*j),.148,1.487),
                (s*(.391+.072*j),.133,1.527+.028*j)],[.032,.017,.001],soft,7)


def tail_locks(center,tangent,radius,dye,layer):
    # Alternating rings of tapered locks, tucked inside the calm tail.
    # The symmetric fan gives each tip a smooth outward normal. Only the
    # marked vertex lifts, so the roots stay attached even on a bobtail.
    along=tangent.normalized()
    u=along.cross(Vector((0,1,0))).normalized()
    v=along.cross(u)
    for k in range(8):
        a=tau*(k+.45*(layer%2))/8+.08*sin(layer*7+k)
        direction=(u*cos(a)+v*sin(a)+along*(.24+.14*cos(3*a+layer))).normalized()
        side=direction.cross(along).normalized()
        axis=side.cross(direction)
        base=center+direction*radius*.52
        span=min(.123,radius*.91)
        ring=[tuple(base+axis*span*cos(tau*j/8)+side*radius*.63*sin(tau*j/8))
              for j in range(8)]
        vertex_tags[len(verts)+8]=14
        tip=center+direction*radius*.83
        add(ring+[tuple(tip)],[(j,(j+1)%8,8) for j in range(8)],mat(dye,10),True)


def brush_tail(cat,rest,tabby=False):
    # Offset flutes along one plump, curved brush, with a few longer wisps
    # along the silhouette. The tips share the tail's sway in the shader.
    def color(t):
        dye=cat['fur']
        if tabby:
            dye=cat['point'] if t>.858 or .58<t<.697 or .32<t<.413 else '976442'
        return mat(dye,12 if rest else 10)
    def center(t):
        if rest:
            a=-.95+3.08*t
            return Vector((.29+.365*cos(a),.02+.585*sin(a),.199-.058*t))
        return Vector((.098+.665*sin(2.13*t),-.19-.29*sin(1.94*t),
                       .293+.992*t-.069*sin(tau*t)))
    def point(t,a,extra=0):
        d=(center(t+.001)-center(t-.001)).normalized()
        side=d.cross(Vector((0,0,1) if rest else (0,1,0))).normalized()
        up=d.cross(side)
        r=(.082+.113*sin(pi*t)**.86+.027*t)*sqrt(max(.0001,1-max(0,(t-.82)/.18)**2))
        r*=1+.062*sin(7*a+5*t)+.038*cos(11*a-3*t)
        return center(t)+(side*cos(a)+up*sin(a))*(r+extra)
    rows=[[tuple(point(j/30,k*tau/32)) for k in range(32)] for j in range(31)]
    if tabby:
        for j in range(30):
            strip(rows[j:j+2],color((j+.5)/30))
    else: strip(rows,color(0))
    if not rest:
        for layer in range(7):
            t=.229+.114*layer
            r=(point(t,0)-center(t)).length
            tail_locks(center(t),center(t+.002)-center(t-.002),r,color(t)[:6],layer)
    for j in range(12):
        t=.23+j*.046
        a=j*2.4
        stroke([point(t,a,-.072),point(t+.048,a,-.038),
                point(t+.091,a,-.008),point(t+.137,a,.019)],
               [.073,.062,.037,.002],color(t+.085),9)


def tail(cat,i,rest=False):
    if i in BLACK_CATS or i in (MOCHI,BUTTERNUT,LUCKY):
        brush_tail(cat,rest,i==BUTTERNUT)
        return
    # A single continuous tapered plume, with material bands across its curve.
    fluffy=i==1
    p=[]
    for j in range(33):
        t=j/32
        if i==SUSHI:
            # A short, gently lifted bob with a rounded seal-brown tip.
            if rest:
                v=Vector((.46+.24*t,-.245+.40*t,.244-.048*t+.048*sin(pi*t)))
            else:
                v=Vector((.163+.526*t,-.202-.19*sin(t*2.15),.224+.334*t*t))
        elif rest:
            a=-1.70+3.33*t
            v=Vector((.115+.484*cos(a),-.063+.363*sin(a),.276-.085*t))
        else:
            v=Vector((.094+.60*sin(2.09*t),-.196-.194*sin(t*pi*.88)-.104*t,
                      .308+.897*t-.069*sin(t*tau)+.012*sin(3*pi*t+i)))
        p.append(v)
    prev=None
    solid=[]
    for j,center in enumerate(p):
        t=j/32
        d=(p[min(j+1,32)]-p[max(0,j-1)]).normalized()
        u=d.cross(Vector((0,0,1) if rest else (0,1,0))).normalized()
        v=d.cross(u)
        radius=(.102+.026*sin(pi*t))*(1.18 if fluffy else .90)*sqrt(max(.0001,1-max(0,(t-.85)/.15)**2))
        if i==SUSHI:
            radius=(.111-.021*t)*sqrt(max(.0001,1-max(0,(t-.78)/.22)**2))
        ring=[tuple(center+radius*(1+.048*sin(a*5+t*7))*(cos(a)*u+sin(a)*v)) for a in [tau*k/14 for k in range(14)]]
        stripe=i in (1,2) and 0<j<28 and (j//4)%2
        point=j>26 and i in (0,2)
        dye=cat['point' if stripe or point else 'fur']
        if i==FRISKY: dye=cat['point'] if j<27 else cat['fur']
        if i==SUSHI:
            dye=cat['point'] if j>=23 or 11<=j<=15 else '887058'
        if not rest and j in range(7,30,4):
            tail_locks(center,d,radius,dye,(j-7)//4)
        if i in (OREGANO,SNICKERS,PIPPIN):
            # Continuous coat with smooth normals along the whole tail.
            solid.append(ring)
            continue
        if prev: strip([prev,ring],mat(dye,0 if rest else 10))
        prev=ring
    if solid:
        strip(solid,mat(cat['fur'],0 if rest else 10))


def butternut_mask(x,y,z):
    # Preserve signed X. A narrow ginger blaze interrupts the dark tabby M
    # just to the right of the nose, and one cheek is warmer than the other.
    def soft(t): return max(0,min(1,t))
    def line(d,w): return exp(-(d/w)**2)
    u=abs(x)
    front=soft((y+.065)*5.5)
    h=soft((z-1.28)*3.3)
    cap=soft((z-1.23)*4.1)
    eye=((u-.209)/.186)**2+((z-1.193)/.19)**2
    base=.41+.19*cap+.14*soft(-y*6)+.11*x
    mask=.37*soft(1.52-eye)-.39*line(eye-1.02,.39)
    brow=max(line(u-.045-.035*h,.024),
             line(u-.129-.088*h,.036),
             .84*line(u-.275-.09*h,.043))
    m=line(z-1.40+.85*abs(u-.124),.024)*soft((.26-u)*16)
    bars=max(line(z-1.003-.105*j-(.22+j*.21)*(u-.335),.029+.004*j)
             for j in (0,1))*soft((u-.22)*9)
    stripe=max(bars,max(m,brow*soft((z-1.318)*16))*soft((1.64-z)*15))
    blaze=line(x-.057-.035*sin(13*z)-.083*h,.047+.033*h)*soft((z-1.19)*6)
    fleck=.026*sin(82*x+23*z+sin(21*z))+.013*cos(102*z-19*x)
    paint=mask+.74*stripe-.82*blaze-.26*line(z-.956,.157)
    return soft(base+front*paint+fleck)


def oregano_mask(x,y,z):
    # Broken silver tabby markings. Keep the light bridge between the
    # two brow strokes, with pale arcs below the eyes and a pale chin.
    def soft(v): return min(1,max(0,v))
    def line(v,w): return exp(-(v/w)**2)
    u=abs(x)
    h=soft((z-1.29)/.31)
    front=soft((y+.095)*4.3)
    brow=max(.91*line(u-.068-.055*h,.034),.66*line(u-.18-.097*h,.043),
             .39*line(u-.298-.138*h,.035),.36*line(x+.012,.023)*h)
    brow*=soft((z-1.288)*15)*soft((1.66-z)*10)
    sweep=.24*(u-.348)+1.14*(u-.348)**2
    cheek=max(.83*line(z-1.087-sweep,.033),.71*line(z-.984-.72*sweep,.024))
    cheek*=soft((u-.225)*9)*soft((y+.25)*3.3)
    socket=((u-.217)/.192)**2+((z-1.208)/.147)**2
    rim=.42*line(socket-1.02,.47)
    base=.27+.20*soft((z-1.21)*4)+.16*soft(-y*3)
    grain=.032*sin(93*x+18*z+sin(27*z))+.025*cos(82*z-21*x)
    return soft(base+grain+cheek+front*(brow+.27*soft(1-socket)-rim
                -.32*line(x,.095)*line(z-1.2,.19)-.46*line(z-.87,.148)))


def snickers_mask(x,y,z):
    # White tuxedo blaze, slightly off-center and wider below the eyes.
    def soft(v): return max(0,min(1,v))
    low=soft((1.26-z)*5)
    middle=-.022+.037*low+.006*sin(26*z)
    tip=soft((z-1.343)/.114)
    width=.059+.25*low**1.72-.05*tip**1.4
    blaze=soft((width-abs(x-middle))/.039+.5)*soft((1.46-z)*22)
    chin=soft((.945-z)*17)*soft((.36-abs(x))*12)
    # The same offset bean-shaped spot crosses the right whisker pad
    # and underlying face, so it wraps around the muzzle in profile.
    spot=((x-.126)/.094)**2+((z-1.031-.25*(x-.126))/.069)**2
    return soft((y-.075)*5)*max(blaze,chin)*soft((spot-.675)*1.55)


def snickers_face(cat,weights,asleep):
    black,white=cat['fur'],cat['point']
    gem(0,.392,.916,.18,.093,.104,white,22,11)
    for s in (-1,1):
        start=len(verts)
        ear(s,black,1.79,'79696c',rounded=True,dark=True)
        # Short, outward-pointing ears against a smooth black crown.
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            verts[j]=(x+s*.24*(z-1.44),y,1.44+.93*(z-1.44))
        start=len(verts)
        eye(s,cat,asleep,round_pupil=True,black=True)
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            u=(s*x-.209)/.15
            verts[j]=(x+s*.009,y,eye_level+.87*(z-eye_level)*(1-.13*u*u)+.014*u)
        start=len(verts)
        gem(s*.095,.433,1.015,.141,.085,.104,white,40,22)
        for j in range(start,len(verts)):
            weights[j]=snickers_mask(*verts[j])
        curved_stroke([(0,.52,1.059),(0,.519,.995),(s*.044,.513,.971),
                       (s*.098,.51,.966),(s*.136,.499,.986)],
                      [.008,.009,.009,.007,.001],'462c36',7)
        for j in range(3):
            curved_stroke([(s*.169,.499,1+j*.021),(s*.301,.525,.981+j*.044),
                           (s*.514,.47,.962+j*.075),(s*(.688-.023*abs(j-1)),.36,.906+.122*j)],
                          [.003,.006,.004,.0005],mat('fffdf3',9),6)
    lathe(0,.52,1.07,[(.002,.003,-.044),(.029,.025,-.022),(.069,.033,.015),
                       (.05,.026,.029),(.001,.003,.032)],mat('f39189',13),18)
    gem(-.014,.551,1.086,.017,.006,.006,mat('ffd7ba',6),8,5)


def mochi_mask(x,y,z):
    # A broken charcoal M on the crown, extending down the nose. Keep
    # signed X for the apricot patches, which differ on the two sides.
    def soft(v): return max(0,min(1,v))
    def spot(cx,cz,w,h,slope=0):
        return exp(-((x-cx)/w)**2-((z-cz-slope*(x-cx))/h)**2)
    u=abs(x)
    front=soft((y+.065)*6)
    crown=soft((z-1.27)*4.5)
    scallop=.013*sin(51*x+15*z)+.009*cos(39*z-17*x)
    bridge=spot(0,1.23,.102,.217)
    t=soft((z-1.32)*3.9)
    stripes=max(exp(-((u-.046-.084*t)/.029)**2),
                .89*exp(-((u-.175-.097*t)/.032)**2),
                .62*exp(-((u-.303-.064*t)/.041)**2))
    fork=exp(-((z-1.385+.075*abs(u-.109)/.109)/.023)**2)*soft((.223-u)*24)
    brow=max(stripes*soft((z-1.316)*15),fork)
    bars=max(exp(-((z-.987-.09*j-(.31+.18*j)*(u-.335))/.025)**2)
             for j in (0,1))*soft((u-.196)*10)
    rim=exp(-((sqrt(((u-.211)/.161)**2+((z-1.194)/.157)**2)-1.04)/.18)**2)
    gray=soft(.11+.46*crown+.22*soft(-y*3)+.055*sin(19*x+22*z)
              +front*(.68*bridge+.78*brow+.99*bars-.36*rim))
    peach=max(spot(-.447,1.211,.157,.135,-.34),spot(-.215,1.42,.089,.117,.32),
              .73*spot(.419,1.241,.131,.091,.36),.76*spot(.32,1.38,.082,.062,.43),
              .64*spot(.421,1.003,.089,.127,-.11))
    peach=soft((peach+scallop*3-.13)*1.47)*front*(1-.74*bars)
    cream=front*soft(.69*rim+.84*spot(-.069,.915,.287,.149)
                     +.46*spot(-.313,1.064,.136,.098)+.38*spot(.322,1.1,.112,.091))
    return gray,peach,cream


def mask(i,x,y,z):
    # Hand-drawn tabby lines, points, blazes and socks, sampled on the
    # rounded skull so the painted fur follows the face from every angle.
    if i==SNICKERS: return snickers_mask(x,y,z)
    if i==MOCHI: return mochi_mask(x,y,z)
    if i==BUTTERNUT: return butternut_mask(x,y,z)
    if i==OREGANO: return oregano_mask(x,y,z)
    def soft(v): return max(0,min(1,v))
    if i==FRISKY:
        # The patch wraps around just the right eye and joins the dark ear.
        patch=((x-.348-.18*(z-1.26))/.296)**2+((z-1.362)/.318)**2
        return soft((1.05-patch)*8)*soft((y+.25)*6)
    if i==PIPPIN:
        # Narrow white blaze, widening into two rounded white cheeks.
        blaze=soft((.014+.128*(1.52-z)-abs(x-.011))/.021+.5)*soft((1.558-z)*27)
        muzzle=soft((1.095-z-.94*x*x)*32+.5)
        return soft((y-.016)*7)*max(blaze,muzzle)
    if i==LUCKY:
        # Uneven copper streaks curve from the brows toward the crown.
        t=soft((z-1.35)/.24)
        fore=exp(-((x+.073-.109*t*t)/(.014+.032*sin(pi*t)))**2)
        side=exp(-((x+.31-.169*t)/(.026+.037*sin(pi*t)))**2)
        cheeks=max(exp(-((z-1.069-.178*j+.65*(abs(x)-.44))/.033)**2) for j in (0,1))
        return soft((y+.06)*6)*max(soft((z-1.346)*17)*max(fore,.87*side),
                                     .92*cheeks*soft((abs(x)-.33)*9))
    x=abs(x)
    face=soft((y+.07)*6)
    d=((x-.209)/.242)**2+((z-1.197)/.225)**2
    if i==SUSHI:
        # Lynx points. Keep the cream eye rims and chin clear of the
        # smoky mask, then trace the narrow M and the sweeping cheek bars.
        crown=soft((z-1.16)*3.4)
        shade=.26+.34*soft(.6-y*1.9)+.21*crown
        bridge=exp(-(x/.085)**2-((z-1.155)/.15)**2)
        muzzle=exp(-((z-.94)/.147)**2-(x/.31)**2)
        rim=exp(-((sqrt(d)-.75)/.18)**2)
        base=shade+face*(.57*soft(1.55-d)+.54*bridge-.91*rim-.5*muzzle)
        h=soft((z-1.34)*4)
        lines=max(.66*exp(-(x/.024)**2)*soft((z-1.42)*12),
                  exp(-((x-.042-.088*h)/.027)**2),
                  exp(-((x-.158-.092*h)/.029)**2),
                  exp(-((x-.285-.076*h)/.03)**2)*.78)
        fork=exp(-((z-1.387+.079*abs(x-.104)/.104)/.021)**2)*soft((.234-x)*24)
        brow=max(lines*soft((z-1.30)*17),fork)*soft((1.63-z)*18)
        bars=max(exp(-((z-1.006-.105*j-(.34+.16*j)*(x-.33))/.026)**2)
                 for j in (0,1))
        cheek=bars*soft((x-.19)*8)*soft((y+.06)*6)
        return soft(base+.89*max(face,.5*crown)*brow+.78*cheek)
    if i==1:
        bridge=soft((x-.032-max(0,1.17-z)*.82+.7*(z-1.22))/.086)
        value=face*bridge*max(soft(1.47-d*.83),.79*soft((z-.90)*7)*soft((1.47-z)*7))
    else:
        value=face*.35*soft(1.25-d)
    if i in (0,1,2):
        # Three tapered forehead stripes and short curved cheek markings.
        streak=max(exp(-((x-.134*j-.29*j*(z-1.42))/(.032+.012*j))**2)
                   *soft((z-1.343-.059*j)*10) for j in (0,1))
        cheek=max(exp(-((z-1.065-.102*j-.25*(x-.42))/.034)**2) for j in range(2))
        value=max(value,(.27 if i==0 else .94)*face*max(streak,cheek*soft((x-.341)*7)))
    return min(1,value)


def head_surface(i,cat,weights,rest):
    n,levels=(38,22) if rest else (76,40)
    if i in (MOCHI,SUSHI,BUTTERNUT,OREGANO): n,levels=(64,38) if rest else (112,60)
    if i==SNICKERS or i in COPYCATS: n,levels=(92,46) if rest else (148,72)
    base=len(verts)
    rows=[]
    for k in range(levels+1):
        theta=pi*k/levels
        b=-cos(theta)
        r=max(.0001,sin(theta))
        z=1.174+.446*b
        row=[]
        for j in range(n):
            a=j*tau/n
            # Slightly flattened brow, full cheeks and a tucked chin.
            w=.554*(1-.073*b+.043*exp(-((b+.33)/.35)**2))
            if i==MITTENS:
                w*=1+.146*exp(-((b+.28)/.57)**2)*abs(cos(a))**2
            if i==OREGANO:
                w*=1+.086*exp(-((b+.42)/.41)**2)
            x=w*r*cos(a)
            y=.443*r*sin(a)*(1-.06*b)
            y+=.025*exp(-((z-1.019)/.134)**2)*max(0,sin(a))
            if i not in BLACK_CATS: weights[base+k*n+j]=mask(i,x,y,z)
            row.append((x,y,z))
        rows.append(row)
    strip(rows,mat(cat['fur'],12 if i in BLACK_CATS else 32))


def eye(s,cat,asleep,round_pupil=False,black=False,slender=False,playful=False):
    x=s*.209
    if asleep:
        path=[(x+s*.111*k,.428-.034*k-.009*k*k,1.179+.045*k*k) for k in (-1,-.5,0,.5,1)]
        if black:
            # A glint on the lower lid keeps the closed eye readable at night.
            stroke([(a,b,c-.023) for a,b,c in path],[.002,.007,.01,.007,.002],mat('928593',9),7)
        stroke(path,[.004,.016,.017,.016,.004],'06050b' if black else ink,7)
        return
    # Nested convex lenses set into the cheek line instead of protruding beads.
    rot=(0,0,-s*.274)
    gem(x,.398,eye_level,.152,.057,.165,mat('2a1729',7),24,12,rot)
    gem(x,.417,eye_level-.006,.136,.054,.146,mat(cat['eyes'],4),24,12,rot)
    if playful:
        # A sideways glance with more iris showing than the round pupils.
        gem(x+.024,.452-s*.007,eye_level+.014,.064,.034,.079,mat('171521',5),20,10,rot)
        gem(x+.005,.484,eye_level+.052,.021,.01,.024,mat('fffdf2',6),10,6,rot)
        gem(x+.047,.481-s*.012,eye_level-.011,.011,.007,.012,mat('d6fffd',6),8,5)
        return
    if slender:
        # Narrow, high-contrast pupils leave the pale iris visible.
        gem(x-s*.005,.454,eye_level+.008,.055,.035,.117,mat('171521',5),20,10,rot)
        gem(x-.029,.486+s*.008,eye_level+.063,.027,.011,.026,mat('fffdf2',6),10,6,rot)
        gem(x+.019,.486-s*.006,eye_level-.039,.011,.008,.011,mat('d6fffd',6),8,5)
        return
    gem(x-s*.012,.45,eye_level+.016,.106 if round_pupil else .092,.036,.123 if round_pupil else .119,mat('160f23',5),20,10,rot)
    # Seat the reflections directly on the rounder pupils in profile.
    glint=.475+s*.012 if round_pupil else .486+s*.009
    fleck=.474-s*.012 if round_pupil else .484-s*.009
    gem(x-.044,glint,eye_level+.072,.037,.013,.034,mat('fffaf0',6),10,6,rot)
    gem(x+.043,fleck,eye_level-.043,.013,.008,.013,mat('bfffff',6),8,5)
    gem(x+s*.067,.451,eye_level+.066,.012,.008,.012,mat('9fe4ff',6),8,4)
    if round_pupil: return
    stroke([(s*.112,.394,1.381),(s*.158,.389,1.401),(s*.223,.361,1.405),
            (s*.261,.34,1.391)],[.002,.015,.012,.001],cat['point'],7)


def cheek_ruff(s,fur):
    # Broad cheek ruff tapering towards the chin, with shorter flyaways.
    for j,(x,z,lift) in enumerate([(.617,1.226,.062),(.674,1.124,.067),
                                   (.687,1.023,.021),(.614,.933,-.031),(.473,.876,-.06)]):
        y=.046+.026*j
        stroke([(s*.242,y-.093,z+.054),(s*(x-.232),y-.008,z+.035),
                (s*(x-.136),y,z+.009),(s*(x-.076),y-.005,z+.19*lift),
                (s*(x-.022),y-.015,z+.6*lift),(s*x,y-.024,z+lift)],
               [.122,.163,.118,.074,.024,.001],fur,12)
        if j in (1,2,3):
            stroke([(s*(x-.18),y+.053,z),(s*(x-.088),y+.034,z-.02),
                    (s*(x-.019),y+.018,z+lift-.058)],[.076,.055,.001],fur,8)


def bramble_tufts(s,fur):
    for j in range(2):
        x=.445+j*.03
        stroke([(s*x,.002,1.676),(s*(x+.009),.021,1.789),
                (s*(x+.038),.017,1.856+.046*j)],[.048,.032,.001],fur,8)
    # Short, windswept locks along the crown.
    for j in range(3):
        x=s*(.02+j*.083)
        z=1.61-.019*j
        stroke([(x,-.064,z-.10),(x,.022,z-.045),(x+.058,.074,z+.021),
                (x+.122,.085,z+.058+.026*sin(58*x))],[.086,.074,.038,.001],fur,9)


def curved_stroke(path,radii,color,sides):
    # Round each corner together with its radius, preserving tapered tips.
    sections=[Vector((*p,r)) for p,r in zip(path,radii)]
    for _ in range(2):
        sections=[sections[0]]+[a.lerp(b,t) for a,b in zip(sections,sections[1:])
                               for t in (.25,.75)]+[sections[-1]]
    stroke([v.xyz for v in sections],[v.w for v in sections],color,sides)


def mittens_face(cat,asleep):
    fur=mat(cat['fur'],12)
    # A soft, side-swept curl, with a shorter lock underneath it.
    curved_stroke([(-.194,.01,1.487),(-.126,.073,1.571),(-.036,.113,1.631),
            (.056,.154,1.649),(.144,.174,1.624),(.206,.181,1.642)],
           [.09,.108,.085,.057,.023,.001],fur,14)
    curved_stroke([(-.138,.094,1.511),(-.076,.173,1.568),(.018,.217,1.575),
            (.105,.235,1.537),(.149,.253,1.539)],
           [.068,.07,.059,.026,.001],fur,12)
    for s in (-1,1):
        # One ear tilts out a little more than the other.
        start=len(verts)
        ear(s,cat['fur'],1.821,fur,True,True)
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            t=max(0,(z-1.413)/.408)
            verts[j]=(x+s*t*(.129 if s>0 else .052),y,z-t*(.084 if s>0 else .016))
        start=len(verts)
        cheek_ruff(s,fur)
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            verts[j]=(x*(1+.108*exp(-((z-1.05)/.32)**2)),y,z)

        # Shape all the nested lenses and glints together. The shader still
        # blinks around eye_level, and the sleeping lids use the same tilt.
        start=len(verts)
        eye(s,cat,asleep,True,True)
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            u=(s*x-.209)/.15
            verts[j]=(x+s*.023,y-.005,eye_level+(z-eye_level)*(.84-.12*u*u)+.023*u)
        if not asleep:
            curved_stroke([(s*.317,.406,1.303),(s*.356,.389,1.278),
                    (s*.392,.362,1.273),(s*.418,.332,1.298)],
                   [.008,.018,.012,.001],mat('100e19',7),8)

        # Round charcoal whisker pads, a closed smile and curved whiskers.
        gem(s*.088,.439,1.021,.141,.08,.097,mat('403746',12),22,12)
        for x,z in ((.127,1.067),(.161,1.045),(.124,1.028)):
            gem(s*x,.513-.19*(x-.124),z,.009,.007,.009,'130f1a',7,5)
        curved_stroke([(0,.519,1.052),(0,.52,1.013),(s*.035,.52,.985),
                (s*.075,.519,.974),(s*.119,.513,.982),(s*.146,.509,1.008)],
               [.009,.012,.012,.012,.009,.002],'080710',8)
        for k in (-1,0,1):
            curved_stroke([(s*.166,.505,1.03+k*.021),(s*.281,.507,1.04+k*.039),
                    (s*.427,.483,1.039+k*.075),(s*.555,.449,1.019+k*.103),
                    (s*(.698-.052*abs(k)),.41,.966+k*.125)],
                   [.003,.005,.004,.0028,.0006],mat('d9ced0',9),6)
    lathe(0,.523,1.072,[(.003,.003,-.038),(.029,.02,-.026),(.062,.031,.006),
                         (.057,.028,.02),(.039,.021,.027),(0,0,.026)],mat('c06e80',13),18)
    gem(-.018,.551,1.084,.015,.006,.006,mat('ffd1ce',6),9,6)


def mochi_ruff(s,cat):
    # The left cheek in the reference has a broad apricot fan. On the
    # opposite side the warm color breaks up into two smaller tufts.
    warm=cat['peach'] if s<0 else 'cfaa90'
    for x,y,z,fall,dye in [
        (.619,.043,1.269,.026,'817575'),(.691,.074,1.202,.018,warm),
        (.724,.063,1.094,-.003,'cb9f80' if s<0 else '93817c'),
        (.704,.071,.998,-.046,'948684'),(.656,.083,.903,-.073,'776d70'),
        (.573,.107,.836,-.117,'8a7f7c'),(.462,.148,.81,-.158,'a8978a')]:
        curved_stroke([(s*.282,y-.071,z+.11),(s*(x-.26),y-.028,z+.066),
                       (s*(x-.158),y,z+.017),(s*(x-.052),y+.007,z),
                       (s*x,y-.031,z+fall)],
                      [.108,.157,.122,.052,.001],mat(dye,12),10)
    for j,dye in enumerate([warm,'c7b7ad' if s<0 else 'b49883',cat['fur'],'a89689']):
        z=1.183-.097*j
        x=.671-.013*j*j
        curved_stroke([(s*.287,.218,z+.064),(s*.432,.22,z+.008),
                       (s*(x-.072),.212,z-.029),(s*x,.178,z-.041-.021*j)],
                      [.074,.096,.047,.001],mat(dye,12),10)


def mochi_face(cat,asleep):
    cream=cat['cream']
    ink='382633'
    gem(0,.389,.919,.162,.091,.091,cream,20,10)
    for s in (-1,1):
        mochi_ruff(s,cat)
        ear(s,'756b6f',1.866 if s<0 else 1.836,'d4c5bf',rounded=True,dark=True)
        # Fine silver furnishings spill over one ear more than the other.
        for j,(x,z,length) in enumerate([(.397,1.49,.062),(.417,1.521,.099),
                (.436,1.542,.14),(.453,1.566,.116),(.461,1.606,.092),(.47,1.651,.064)]):
            length*=1 if s>0 else .53
            end=x+length
            curved_stroke([(s*.416,.127,1.426),(s*x,.172,z),
                           (s*(x+.035),.167,z+.053),(s*end,.132,z+.057),
                           (s*(end+.029),.11,z+.044-length*.82)],
                          [.014,.012,.007,.003,.0005],mat('e0d5d1' if j%2 else 'b9afac'),5)
        stroke([(s*.456,.04,1.734),(s*.479,.069,1.8),
                (s*.526,.061,1.895)],[.042,.028,.001],mat('827779'),8)
        start=len(verts)
        eye(s,cat,asleep,slender=True)
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            u=(s*x-.209)/.15
            verts[j]=(x,y,eye_level+(z-eye_level)*.938*(1-.12*u*u)+.011*u)
        # Short cream muzzle, charcoal whisker roots and a closed mouth.
        gem(s*.093,.432,1.009,.136,.083,.098,'f1e5dc' if s<0 else 'e2ceba',22,12)
        for a,z in ((.11,1.034),(.153,1.047),(.183,1.022),(.139,1.003)):
            gem(s*a,.516-.227*(a-.109),z,.007,.006,.007,'756268',7,5)
        curved_stroke([(0,.521,1.063),(0,.521,.995),(s*.032,.512,.977),
                       (s*.079,.507,.965),(s*.135,.502,.973)],
                      [.007,.009,.01,.008,.001],ink,7)
        for j in range(3 if asleep else 4):
            curved_stroke([(s*.162,.496,1+j*.016),(s*.32,.521,.984+j*.026),
                           (s*.524,.493,.939+.057*j),(s*(.777-.014*abs(j-1)),.37,.79+.109*j)],
                          [.0034,.0055,.0035,.0004],mat('fffcf4',9),6)
    lathe(0,.514,1.071,[(.002,.003,-.052),(.036,.029,-.025),(.078,.034,.018),
                        (.059,.028,.034),(.002,.004,.038)],ink,18)
    lathe(0,.524,1.074,[(.002,.003,-.045),(.026,.027,-.021),(.067,.032,.016),
                        (.048,.026,.027),(.002,.005,.029)],mat('b96e67',13),18)
    gem(-.012,.555,1.091,.016,.006,.005,mat('ffccbb',6),8,5)


def mochi_bib(cat):
    # Overlapping locks of cream, soft gray and biscuit underneath the chin.
    for s in (-1,1):
        for j,dye in enumerate(['b39988',cat['peach'] if s>0 else 'e3cbb9',cat['cream']]):
            x=.318-.106*j
            y=.205+.067*j
            end=.585-.067*j
            curved_stroke([(s*x,y-.06,.84),(s*x,y,.763),
                           (s*(x-.048),y+.034,.664),(s*(x-.081),y+.03,end+.042),
                           (s*(x-.058),y+.017,end)],
                          [.097,.117,.081,.041,.002],mat(dye,12),10)


def oregano_face(cat,asleep):
    pale='d9dbe2'
    smoke='39353b'
    gem(0,.386,.909,.194,.108,.115,pale,24,12)
    for s in (-1,1):
        # Raise the cropped ears above the crown. Sweep the fine silver fur
        # across the bowl, leaving a broad, uninterrupted flat silhouette.
        ear(s,cat['fur'],1.676,pale,rounded=True,clipped=True)
        for j in range(4):
            curved_stroke([(s*(.401+.016*j),.215,1.368),
                           (s*(.373+.034*j),.224,1.465+.012*j),
                           (s*(.318+.053*j),.222,1.509+.027*j)],
                          [.018,.013,.001],pale,7)
        # Flatten all the lenses together around the blink axis. The outer
        # corners rise slightly and the upper lids sit low on the irises.
        start=len(verts)
        eye(s,cat,asleep,True)
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            u=(s*x-.209)/.15
            dz=z-eye_level
            fraction=.65 if dz>0 else .79
            verts[j]=(x+s*.012,y-.003,eye_level+dz*fraction*(1-.22*u*u)+.009*u)
        if not asleep:
            curved_stroke([(s*.08,.427,1.194),(s*.112,.436,1.25),(s*.194,.436,1.298),
                           (s*.297,.403,1.291),(s*.353,.376,1.241),(s*.387,.328,1.234)],
                          [.003,.012,.016,.015,.009,.001],mat(smoke,7),8)
        curved_stroke([(s*.098,.386,1.356),(s*.165,.372,1.378),
                       (s*.235,.346,1.381),(s*.318,.315,1.351)],
                      [.001,.014,.014,.001],'bdc1ce',9)
        # Full jowls, salt-and-pepper whisker pads and a quiet smile.
        gem(s*.107,.442,1.016,.158,.088,.107,'c4c6cf',22,12,(0,s*.088,0))
        for a,z in ((.114,1.047),(.154,1.062),(.19,1.046),(.139,1.015),(.18,1.006)):
            gem(s*a,.531-.14*(a-.105),z,.009,.006,.008,'807978',7,5)
        curved_stroke([(0,.535,1.061),(0,.533,1.012),(s*.044,.531,.981),
                       (s*.093,.521,.967),(s*.146,.516,.97),(s*.17,.507,.985)],
                      [.009,.011,.012,.011,.006,.001],smoke,8)
        for k in range(4 if not asleep else 3):
            curved_stroke([(s*.182,.514,.998+k*.019),(s*.327,.536,.995+k*.034),
                           (s*.536,.503,.958+.056*k),(s*.709,.402,.872+.086*k),
                           (s*(.779-.027*abs(2-k)),.345,.779+.111*k)],
                          [.004,.0065,.0053,.003,.0004],mat('fffcef',9),6)
    # Brick-pink nose with a dark leather edge.
    lathe(0,.531,1.087,[(.003,.004,-.052),(.039,.032,-.032),(.078,.038,.012),
                         (.063,.032,.032),(.018,.01,.035),(0,0,.034)],'674844',16)
    lathe(0,.546,1.093,[(.003,.002,-.044),(.026,.028,-.022),(.066,.032,.01),
                         (.052,.03,.025),(0,0,.028)],mat('b87561',13),16)
    for s in (-1,1):
        gem(s*.047,.566,1.092,.014,.008,.009,smoke,8,5)
    gem(-.013,.577,1.106,.017,.005,.005,mat('f9c4ac',6),8,5)


def butternut_ruff(s,cat):
    # Several layers of long fur sweep out under the ears, then turn down
    # around the throat. Leave a gap at the front for the round collar tag.
    chestnut='a86b39' if s<0 else '785238'
    honey='cf8541' if s<0 else 'a16e46'
    for j,(x,z,dye) in enumerate([(.618,1.22,'674a38'),(.684,1.12,'80543a'),
            (.725,1.002,chestnut),(.702,.873,honey),(.628,.781,chestnut),
            (.529,.689,honey),(.429,.617,chestnut)]):
        y=.024+j*.034
        sweep=.1-.027*j
        stroke([(s*.265,y-.085,z+.138),(s*(x-.247),y-.018,z+.088),
                (s*(x-.153),y+.008,z+.03),(s*(x-.067),y+.015,z+.014),
                (s*(x-.022),y+.01,z+sweep*.46),(s*x,y,z+sweep)],
               [.111,.172,.129,.076,.032,.002],mat(dye,12),13)
    for j in range(4):
        z=1.084-.105*j
        x=.62-.037*j
        shade=['8c613f','ca9860',chestnut,honey][j]
        stroke([(s*.286,.181,z+.096),(s*.402,.216,z+.049),
                (s*(x-.058),.227,z-.021),(s*x,.203,z-.048-j*.017)],
               [.082,.104,.047,.001],mat(shade,12),10)
    # Pale ear furnishings against the dark ear tips.
    for j in range(3):
        stroke([(s*.441,.134,1.462),(s*(.408+j*.019),.154,1.546),
                (s*(.305+.056*j),.149,1.58+.042*j)],
               [.022,.014,.001],mat('d7af80',12),7)
    stroke([(s*.457,.016,1.708),(s*.489,.039,1.805),
            (s*.533,.027,1.928)],[.047,.029,.001],cat['point'],8)


def lucky_ruff(s,cat):
    # Flared cheek locks with smaller copper tufts sitting on the surface.
    fur,copper=cat['fur'],cat['point']
    for j,(x,z,sweep) in enumerate([(.655,1.286,.064),(.736,1.181,.053),
            (.766,1.074,-.052),(.725,.961,-.084),(.622,.873,-.117),(.491,.815,-.098)]):
        y=.102+.033*j
        curved_stroke([(s*.27,y-.134,z+.079),(s*(x-.23),y-.077,z+.04),
                       (s*(x-.096),y,z-.008),(s*x,y+.027,z+sweep)],
                      [.113,.176,.099,.001],mat(fur,12),11)
        if j in (1,2,4):
            curved_stroke([(s*(x-.357),y+.048,z+.105),(s*(x-.237),y+.106,z+.056),
                           (s*(x-.137),y+.096,z+.02),(s*(x-.056),y+.088,z+sweep*.49)],
                          [.008,.049,.025,.001],mat(copper,12),8)
    # Swept tufts above both ears.
    for j,dye in enumerate([fur,copper]):
        curved_stroke([(s*.438,.048,1.683),(s*.495,.053,1.846-j*.064),
                       (s*.609,.046,1.869-j*.064),(s*.655,.045,1.821-j*.077)],
                      [.057,.051-j*.016,.024,.001],mat(dye,12),9)


def copycats_eye(s,i,cat,asleep):
    # Keep the iris, pupil and glints on the animated eye rig. The upper
    # edge of Lucky's lenses tucks under the heavy, nearly horizontal lid.
    start=len(verts)
    eye(s,cat,asleep,round_pupil=i==PIPPIN,black=i!=FRISKY or s>0,slender=i==LUCKY,playful=i==FRISKY)
    if asleep: return
    for j in range(start,len(verts)):
        x,y,z=verts[j]
        u=(s*x-.209)/.15
        if i==LUCKY:
            dz=z-eye_level
            z=eye_level+.83*min(dz,0)+.16*max(dz,0)-.012*u
        elif i==FRISKY:
            z=eye_level+(.84+.12*s)*(z-eye_level)+.029*u
        else:
            z+=.014*(1-u*u)
        verts[j]=(x,y,z)
    if i==LUCKY:
        gem(s*.207,.396,1.26,.151,.057,.091,mat('714c49',7),24,12,(0,0,-s*.274))
        curved_stroke([(s*.064,.472,1.228),(s*.147,.495,1.218),(s*.252,.476,1.212),
                       (s*.344,.423,1.202),(s*.39,.368,1.236)],
                      [.003,.015,.015,.014,.001],mat('200f1c',7),8)
    if i==PIPPIN:
        # A raised brow and a worried, drooping one distinguish the two tuxedos.
        heights=(1.395,1.476,1.478,1.403) if s<0 else (1.456,1.387,1.376,1.404)
    elif i==FRISKY:
        heights=(1.342,1.392,1.431,1.356) if s<0 else (1.366,1.462,1.482,1.421)
    else:
        heights=(1.369,1.418,1.407,1.354)
    dye=ink if i==FRISKY and s<0 else 'ebbd9b' if i==LUCKY else 'fff2df'
    path=[]
    for x,z in zip((.082,.159,.237,.327),heights):
        b=(z-1.174)/.446
        y=.443*(1-.06*b)*sqrt(max(0,1-b*b-(x/(.554*(1-.073*b)))**2))
        path.append((s*x,y+.015,z))
    curved_stroke(path,[.003,.023,.018,.001],dye,7)


def copycats_face(i,cat,asleep):
    # The same face is used for the sleeping model, with closed eyes and
    # the tongue tucked away. Keep Pippin's white chin clear of any spots.
    fur,mark=cat['fur'],cat['point']
    chin='c9b3ab' if i==LUCKY else mark if i==PIPPIN else fur
    gem(0,.389,.926,.158,.087,.091,chin,20,10)
    if i==LUCKY:
        for j in (-1,0,1):
            stroke([(.046*j,.431,.99),(.052*j,.453,.921),(.067*j,.417,.816+.038*abs(j))],
                   [.051,.072,.001],chin,9)
    for s in (-1,1):
        start=len(verts)
        earcoat=mark if i==FRISKY and s>0 else fur
        ear(s,earcoat,1.795 if i==LUCKY else 1.846,chin,rounded=True)
        if i==LUCKY: lucky_ruff(s,cat)
        if i==FRISKY and s<0:
            for j in range(start,len(verts)):
                x,y,z=verts[j]
                verts[j]=(x-.47*(z-1.44),y,1.44+.67*(z-1.44))
        copycats_eye(s,i,cat,asleep)
        gem(s*.08,.433,1.009,.12,.08,.088,chin,20,10)
        if i==PIPPIN and not asleep:
            smile=[(s*.005,.519,.986),(s*.047,.516,.973),(s*.061,.509,.945)]
        elif i==FRISKY and not asleep:
            smile=[(s*.068,.524,.963),(s*.128,.519,.984),(s*.164,.5,1.034)]
        else:
            smile=[(s*.019,.519,.976),(s*.082,.519,.973),(s*.127,.5,1.004)]
        curved_stroke([(0,.522,1.05),(0,.522,.992),*smile],
                      [.007,.009,.01,.009,.001],ink,7)
        for j in range(3):
            bend=(j-1)*.088
            curved_stroke([(s*.16,.492,1.004+.024*j),(s*.306,.507,1.06+bend*.42),
                           (s*.539,.435,1.067+bend*.85),(s*.668,.37,1.016+bend)],
                          [.002,.007,.006,.001],ink if i==FRISKY else mat('ffedce',9),6)
    if i==FRISKY and not asleep:
        gem(.018,.494,.934,.119,.034,.069,ink,18,10,(0,.18,0))
        gem(.061,.524,.907,.071,.029,.103,mat('ff7786',13),20,12,(0,-.73,0))
        curved_stroke([(.021,.55,.957),(.053,.555,.94),(.08,.554,.895)],
                      [.004,.006,.001],mat('c7385c',13),6)
    lathe(0,.519,1.066,[(.001,.003,-.04),(.031,.025,-.021),(.061,.032,.014),
                        (.042,.024,.028),(.002,.002,.028)],mat('ff848a',13),16)
    gem(-.013,.55,1.081,.016,.005,.006,mat('ffdacc',6),8,5)


def face(i,cat,weights,asleep=False):
    head_surface(i,cat,weights,asleep)
    if i in COPYCATS:
        copycats_face(i,cat,asleep)
        return
    if i==SNICKERS:
        snickers_face(cat,weights,asleep)
        return
    if i==MOCHI:
        mochi_face(cat,asleep)
        return
    if i==OREGANO:
        oregano_face(cat,asleep)
        return
    if i==MITTENS:
        mittens_face(cat,asleep)
        return
    coat,mark=cat['fur'],cat['point']
    black=i in BLACK_CATS
    tabby=i==BUTTERNUT
    bib=mat(coat,12) if black else 'e5c298' if tabby else {0:'b2a2a4',1:'ffefdb',2:'ffdaaa',SUSHI:'f3dfbe'}[i]
    earcoat=mark if i in (1,SUSHI,BUTTERNUT) else coat
    fluffy=i==1
    if tabby:
        gem(0,.386,.923,.176,.09,.096,'ffeece',18,9)
        for j in range(-2,3):
            stroke([(.051*j,.386,.943),(.06*j,.422,.899),
                    (.066*j,.394,.791+.031*abs(j))],[.058,.046,.002],'ffebce',9)
    for s in (-1,1):
        start=len(verts)
        ear(s,earcoat,1.816+(.041 if i in (0,BUTTERNUT) or black else 0),bib,i==SUSHI or black or tabby,black or tabby)
        if black:
            cheek_ruff(s,bib)
            bramble_tufts(s,bib)
        if tabby: butternut_ruff(s,cat)
        if i==SUSHI:
            for j in range(start,len(verts)):
                x,y,z=verts[j]
                verts[j]=(x+s*.33*(z-1.44),y,1.44+.91*(z-1.44))
        # Soft tapered locks define the silhouette at the TV camera distance.
        for j in range(3 if fluffy else 0):
            out=.657-.044*j
            z=1.097-.093*j
            stroke([(s*.31,.031,z),(s*.452,.062,z+.001),(s*(out-.086),.064,z+.009),
                    (s*(out-.023),.072,z+.046-j*.034),(s*out,.073,z+.08-j*.043)],
                   [.092,.124,.069,.026,.001],coat,12)
        eye(s,cat,asleep,i==SUSHI or black or tabby,black)
        gem(s*.076,.436,1.026,.118,.066,.084,bib,16,8)
        for a,b in ((.134,1.05),(.151,1.029),(.108,1.025)):
            gem(s*a,.495-.27*(a-.1),b,.009,.009,.008,mark,6,4)
        for j in range(3 if not asleep else 2):
            z=1.013+.021*j
            stroke([(s*.145,.483,z),(s*.283,.496,z+.027*(j-1)),(s*.472,.46,z+.073*(j-1)),
                    (s*(.674-.046*abs(j-1)),.406,z-.022+.101*(j-1))],
                   [.0048,.0056,.0041,.0007],mat('b0a7a4' if black else 'ffe4bc',9),5)
    for j in range(0 if i==SUSHI or black or tabby else 2):
        stroke([(-.115+j*.069,-.017,1.496),(-.048+j*.094,.013,1.566),
                (.037+j*.071,.023,1.618),(.091+j*.092,.037,1.663-.034*j)],
               [.10,.09,.041,.001],coat,9)
    if not asleep and i not in (SUSHI,BUTTERNUT):
        gem(0,.459,.977,.062,.026,.058,ink,12,7)
        gem(0,.483,.958,.041,.012,.025,mat('ed8089',13),10,6)
    for s in (-1,1):
        stroke([(0,.505,1.041),(0,.503,1.009),(s*.043,.501,.986),
                (s*.081,.497,.991),(s*.105,.49,1.011)],
               [.008,.009,.01,.008,.001],'07060b' if black else ink,6)
    nose_color=mat(mark,13) if black else mat('6b4034',13) if i==SUSHI else mat('b26459',13) if tabby else nose
    lathe(0,.504,1.074,[(.004,.005,-.042),(.035,.026,-.019),(.058,.033,.009),
                         (.052,.025,.022),(.024,.012,.029),(0,0,.027)],nose_color,14)
    gem(-.012,.535,1.086,.016,.005,.006,mat('aa99a8' if black else 'ffc4b4',6),8,5)


def bell():
    # Ribbed brass jingle bell, with a loop, sound slot and clapper.
    lathe(0,.402,.649,[(.002,.002,-.097),(.055,.055,-.087),(.094,.094,-.052),
                        (.102,.102,-.017),(.113,.113,-.007),(.114,.114,.008),
                        (.103,.103,.016),(.092,.092,.058),(.055,.055,.087),(.001,.001,.099)],gold,20)
    stroke([(-.03,.403,.731),(-.036,.403,.783),(0,.403,.804),(.036,.403,.783),
            (.03,.403,.731)],[.012]*5,gold,8)
    gem(0,.505,.626,.019,.007,.018,ink,9,5)
    stroke([(0,.505,.624),(0,.495,.60),(0,.465,.569)],[.006,.007,.007],ink)
    gem(0,.404,.552,.028,.028,.021,mat('864029',3))


def paw(x,y,z,r,coat):
    gem(x,y,z,r,r*1.11,r*.91,coat,14,7)
    for j in (-1,0,1):
        gem(x+r*.47*j,y+r*(.73-.135*abs(j)),z-r*.22,r*.43,r*.45,r*.50,coat,8,5)


def bramble_collar():
    # Espresso ribbon, ivory slider and a little woven strawberry.
    lathe(0,0,.694,[(.325,.292,-.083),(.379,.338,-.082),(.401,.356,-.065),
                    (.403,.36,.053),(.392,.353,.071),(.352,.323,.073)],'432630',48)
    for z in (.625,.75):
        lathe(0,0,z,[(.396,.352,-.008),(.405,.361,0),(.40,.356,.008)],'925251',48)
    def ribbon(a,z,offset=.012):
        return ((.403+offset)*sin(a),(.36+offset)*cos(a),.693+z)
    buckle=[ribbon(.71+a,z) for a,z in [(-.18,-.051),(-.164,-.076),(.164,-.076),
            (.18,-.051),(.18,.053),(.164,.075),(-.164,.075),(-.18,.053),(-.18,-.051)]]
    stroke(buckle,[.013]*len(buckle),mat('f7e9e1',11),8)
    for a in (-.512,.71,-1.56,1.77,2.80):
        fruit=mat('f52f42',11)
        leaf=mat('9acc53',11)
        for s in (-1,1):
            stroke([ribbon(a+.078*s,0),ribbon(a+.05*s,-.019),ribbon(a,-.056)],
                   [.035,.036,.002],fruit,9)
            stroke([ribbon(a,.021,.044),ribbon(a+.064*s,.04,.036),ribbon(a+.123*s,.048,.028)],
                   [.014,.016,.001],leaf,6)
            gem(*ribbon(a+.049*s,-.008,.049),.006,.006,.008,star,6,4)
        gem(*ribbon(a,-.005,.02),.028,.025,.045,fruit)


def butternut_tag():
    # Brushed pewter rim and slate enamel with a raised initial.
    lathe(0,0,.669,[(.326,.293,-.044),(.382,.35,-.036),(.382,.35,.043),
                    (.335,.302,.051)],'402c24',36)
    metal=mat('d9dee3',11)
    stroke([(.028*cos(t*pi/8),.393,.652+.048*sin(t*pi/8))
            for t in range(17)],[.008]*17,metal,7)
    lathe(0,.406,.508,[(.001,.001,-.014),(.111,.111,-.014),(.122,.122,-.006),
                      (.122,.122,.012),(.11,.11,.02),(0,0,.02)],metal,36,(-pi/2,0,0))
    gem(0,.426,.508,.105,.008,.105,'41495a',32,8)
    stroke([(-.033,.441,.449),(-.033,.441,.567)],[.009,.009],metal,8)
    for j in (-1,1):
        stroke([(-.033,.441,.508),(.011,.441,.508),(.037,.441,.508+j*.013),
                (.039,.441,.508+j*.036),(.017,.441,.508+j*.056),
                (-.033,.441,.508+j*.056)],[.009]*6,metal,8)


def mitten_patch():
    # Tiny knitted mittens joined by a cord on the curved front of the jumper.
    ivory=mat(WHITE_PAWS,11)
    stroke([(.098*t,.478-.01*t*t,.406+.043*t*t) for t in (-1,-.75,-.5,0,.5,.75,1)],
           [.006]*7,star)
    for s in (-1,1):
        gem(s*.124,.466,.36,.061,.022,.078,ivory,16,9,(0,-s*.26,0))
        gem(s*.068,.479,.375,.024,.016,.04,ivory,12,7,(0,-s*.52,0))
        stroke([(s*.054,.466,.446),(s*.102,.461,.433),(s*.158,.452,.418)],
               [.015,.019,.015],star,9)
        for x,z,y in [(.265,.354,.421),(.317,.415,.386),(.284,.446,.394)]:
            gem(s*x,y,z,.012,.01,.013,star,7,5)


def oregano_stitches():
    # Paired oval leaves on a curved stem, following the knit surface.
    curved_stroke([(-.057,.31,.272),(-.025,.308,.346),(.02,.306,.416),
                   (.057,.295,.49)],[.007,.009,.008,.005],star,7)
    for j in range(3):
        for s in (-1,1):
            x=-.041+.033*j+.044*s
            z=.337+.068*j
            gem(x,.313-.007*j,z,.048,.009,.024,mat('d4e39d' if s<0 else 'aed27f',11),
                12,6,(0,-s*.56,0))
    gem(.064,.298,.506,.022,.009,.038,mat('e5e99f',11),12,6,(0,.29,0))


def copycats_knit(i):
    # A dark double stripe, polka dots, or a pair of braided cables.
    if i==PIPPIN:
        for z,w,d in [(.32,.381,.306),(.47,.366,.294)]:
            lathe(0,0,z,[(w+.002,d+.001,-.023),(w,d,0),(w-.002,d-.002,.023)],
                  mat('185443',11),48)
    elif i==FRISKY:
        for row,z in enumerate((.313,.425,.537)):
            for j in range(12):
                a=tau*(j+.5*(row%2))/12
                gem((.376-.014*row)*cos(a),(.302-.009*row)*sin(a),z,
                    .013,.039,.039,mat('fff5c4',9),9,6,(0,0,a))
    else:
        for s in (-1,1):
            for strand in (-1,1):
                path=[]
                for j in range(25):
                    t=j/24
                    x=s*(.158+.033*strand*sin(4*pi*t))
                    y=(.302-.023*t)*sqrt(1-(x/.36)**2)+.01+.011*strand*cos(4*pi*t)
                    path.append((x,y,.265+.31*t))
                stroke(path,[.015]*25,mat('871643',11),7)


def sweater(cat,i):
    start=len(verts)
    knit=mat(cat['sweater'],1)
    rib=mat(cat['sweater'],2)
    if i==MITTENS:
        # Round through the middle, tuck in under the belly, and leave the
        # original neck height and limb lengths for the animated pose.
        profile=[(0,0,.121),(.312,.282,.124),(.426,.357,.152),(.506,.421,.21),
                 (.548,.461,.282),(.561,.477,.356),(.554,.471,.416),(.531,.455,.48),
                 (.485,.414,.548),(.416,.359,.61),(.331,.286,.683),(.253,.226,.75),(.001,.001,.788)]
        hems=[(.19,.508,.423,.055),(.698,.441,.377,.091)]
    else:
        profile=[(0,0,.132),(.261,.237,.136),(.345,.276,.203),(.377,.302,.321),
                 (.359,.287,.497),(.315,.276,.631),(.254,.223,.755),(.001,.001,.788)]
        hems=[(.211,.36,.293,.062),(.698,.396,.354,.102)]
    lathe(0,0,0,profile,knit,48 if i==MITTENS else 32)
    for z,w,d,h in hems:
        if i in (BRAMBLE,BUTTERNUT,SNICKERS) and z>.6:
            if i==BRAMBLE: bramble_collar()
            continue
        rows=[]
        for a in [-1.52,-1.07,-.62,.1,.75,1.16,1.57]:
            ring=[]
            for j in range(84):
                t=tau*j/84
                k=.88+.136*cos(a)+.019*cos(28*t+.86*a)
                ring.append((w*cos(t)*k,d*sin(t)*k,z+h*sin(a)+.012*sin(3*t)))
            rows.append(ring)
        strip(rows,rib)
    if i==MITTENS:
        mitten_patch()
        bell()
        return
    if i==OREGANO:
        oregano_stitches()
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            verts[j]=(x*1.106,y*1.074,z)
        bell()
        return
    if i in COPYCATS:
        copycats_knit(i)
        bell()
        return
    for s in (-1,1):
        # Stitched, star-tipped seams on either side of the sweater.
        for j in range(3):
            x=.147+.045*(j%2)
            y=.279-.023*(j%2)
            z=.313+.075*j
            stroke([(s*(x-.019),y+.008,z+.019),(s*x,y,z-.008),(s*(x+.018),y-.013,z+.019)],
                   [.006,.008,.006],star,5)
    drop=cat.get('drop',0)
    if drop:
        # Lower the shoulders and broaden the hem, keeping the bell round.
        for j in range(start,len(verts)):
            x,y,z=verts[j]
            verts[j]=(x*1.062,y*1.055,z-drop*(.30+.70*z/.75))
    if i==SNICKERS:
        # White shirtfront showing through the opening of the blue vest.
        lathe(0,.253,.544,[(.003,.005,-.259),(.063,.057,-.204),(.124,.078,-.082),
                           (.179,.099,.059),(.221,.114,.175),(.207,.101,.259),
                           (.004,.004,.297)],cat['point'],32)
        for s in (-1,1):
            curved_stroke([(s*.27,-.013,.737),(s*.27,.177,.71),(s*.216,.262,.695),
                           (s*.17,.312,.583),(s*.123,.329,.442),(s*.063,.318,.336),
                           (0,.309,.288)],[.058,.054,.047,.035,.028,.021,.014],rib,10)
    if i==MOCHI:
        gem(0,.292,.711,.135,.116,.141,cat['cream'],20,10)
        mochi_bib(cat)
    bell_start=len(verts)
    if i==BUTTERNUT: butternut_tag()
    else: bell()
    if drop:
        for j in range(bell_start,len(verts)):
            x,y,z=verts[j]
            verts[j]=(x,y,z-drop)


def sushi_stitches():
    # A small gold fish embroidered into the teal jumper.
    for s in (-1,1):
        stroke([(-.109,.308,.315),(-.069,.321,.315+s*.034),(-.02,.326,.315+s*.043),
                (.061,.319,.315),(.113,.307,.315-s*.038),(.112,.307,.315)],
               [.008]*6,star)
    gem(-.054,.326,.321,.01,.007,.01,star)


def lantern(i):
    # The carrying paw and lantern travel together. The glass has a per-cat
    # material ID so the game can extinguish each lamp independently.
    x,y,z=-.534,.398,.239
    antique=mat('a25d2e',3)
    light=mat('ffbd52',16+i)
    lathe(x,y,z,[(0,0,-.175),(.116,.116,-.175),(.138,.138,-.159),(.138,.138,-.135),
                 (.118,.118,-.121),(.122,.122,-.099)],antique,12)
    lathe(x,y,z,[(.124,.124,-.137),(.14,.14,-.126),(.141,.141,-.117),(.117,.117,-.107)],gold,12)
    lathe(x,y,z,[(.105,.105,-.11),(.12,.12,.098)],light,8,smooth=False)
    lathe(x,y,z,[(.153,.153,.092),(.152,.152,.117),(.131,.131,.136),(.062,.062,.164),
                 (.055,.055,.19),(0,0,.19)],antique,16)
    lathe(x,y,z,[(.145,.145,.093),(.155,.155,.098),(.156,.156,.11),(.147,.147,.115)],gold,16)
    for j in range(8):
        a=tau*j/8
        stroke([(x+.109*cos(a),y+.109*sin(a),z-.115),(x+.126*cos(a),y+.126*sin(a),z+.105)],
               [.012,.012],antique)
        for turn in (-1,1):
            b=a+turn*pi/4
            stroke([(x+.112*cos(a),y+.112*sin(a),z-.117),(x+.128*cos(b),y+.128*sin(b),z+.101)],
                   [.003,.003],gold,4)
    stroke([(x+.105*cos(k*pi/10),y,z+.138+.186*sin(k*pi/10)) for k in range(11)],[.014]*11,gold,8)


def black_cat_sleep(cat,i):
    # Belly-up nap, hind paws stretched out and forepaws tucked to the chest.
    knit=mat(cat['sweater'],1)
    coat=mat(cat['fur'],12)
    rounder=i==MITTENS
    toes=WHITE_PAWS if rounder else coat
    if rounder:
        gem(.167,.031,.365,.583,.463,.355,knit,32,16,(0,0,.20))
        gem(.507,.102,.297,.323,.378,.285,coat,22,12)
    else:
        gem(.193,.031,.287,.505,.336,.278,knit,28,14,(0,0,.20))
        gem(.477,.106,.26,.294,.327,.249,coat,22,12)
    brush_tail(cat,True)
    for s in (-1,1):
        gem(.602,.107+s*.192,.223,.235,.132,.131,coat,14,8,(0,0,s*.53))
        if rounder:
            paw(.793,.107+s*.322,.208,.147,toes)
            gem(.125,.076+s*.298,.53,.164,.177,.165,knit,14,8)
            paw(.167,.043+s*.209,.675,.141,toes)
        else:
            paw(.765,.107+s*.299,.184,.118,toes)
            gem(.125,.076+s*.231,.441,.13,.151,.14,knit,14,8)
            paw(.146,.077+s*.153,.534,.118,toes)
    gem(.004,.02,.715 if rounder else .56,.072,.072,.071,gold,14,8)
    start=len(verts)
    weights={}
    face(i,cat,weights,True)
    pose=Euler((1.04,.03,-.82)).to_matrix()
    for j in range(start,len(verts)):
        p=pose @ ((Vector(verts[j])-Vector((0,0,1.174)))*.774)
        verts[j]=(p.x-.411,p.y+.081,p.z+(.446 if rounder else .383))
    return weights


def snickers_sleep(cat):
    # Flopped on one side, with a white belly and both forelegs stretched out.
    black,white=cat['fur'],cat['point']
    gem(.199,-.096,.284,.558,.368,.273,black,28,14,(0,0,-.17))
    gem(.338,.084,.268,.342,.252,.198,white,24,12)
    gem(.021,-.05,.287,.307,.376,.293,mat(cat['sweater'],1),24,12)
    tail(cat,SNICKERS,True)
    gem(.558,.124,.244,.181,.259,.202,black,20,10,(0,0,-.38))
    paw(.438,.355,.149,.122,white)
    for s in (-1,1):
        x=-.239+s*.293
        end=.624+.036*s
        curved_stroke([(-.119+s*.174,.035,.247),(x,.217,.207),
                       (x+s*.082,.404,.153),(x+s*.117,end,.132)],
                      [.143,.135,.123,.105],black,14)
        paw(x+s*.117,end,.131,.138,white)
    start=len(verts)
    weights={}
    face(SNICKERS,cat,weights,True)
    pose=Euler((.78,-.17,-.05)).to_matrix()
    for j in range(start,len(verts)):
        p=pose @ ((Vector(verts[j])-Vector((0,0,1.174)))*.773)
        verts[j]=(p.x-.267,p.y+.124,p.z+.399)
    return weights


def make_cats(cats):
    if len(cats)>16:
        raise ValueError('Lantern materials occupy tags 16 through 31')
    for i,cat in enumerate(cats):
        place=(3*i+3,-3,0)
        drop=cat.get('drop',0)
        knit=mat(cat['sweater'],1)
        if i==SNICKERS: knit=cat['fur']  # Bare black forelegs with blue cuffs.
        toe=cat['point'] if i in (1,SUSHI,SNICKERS,PIPPIN) else cat['fur']
        for s in (-1,1):
            if i==MOCHI: toe=cat['point'] if s<0 else cat['peach']
            if i==BUTTERNUT: toe='c68c54' if s<0 else cat['point']
            if i==MITTENS:
                toe=WHITE_PAWS
                paw(.244*s,.154,.139,.158,toe)
            else:
                paw(.176*s,.041+drop*.31,.127-drop*.26,.143-drop*.16,toe)
            if drop:
                for j,(x,y,z) in enumerate(verts):
                    verts[j]=(x*1.09,y,z*.87)
            finish('foot%d_%s'%(i,s),place)
            if s<0:
                gem(-.395,.13,.556-drop*.33,.138,.223,.143,knit,16,9,(drop*.41,0,.56))
                lathe(-.47,.254,.558,[(.122,.122,-.049),(.144,.144,-.029),(.144,.144,.032),
                      (.126,.126,.056)],mat(cat['sweater'],2),18,(-1.57,0,.49))
                paw(-.53,.355,.562,.139 if i==MITTENS else .119,toe)
                lantern(i)
            else:
                gem(s*.362,.04,.482-drop*.68,.122,.137,.219-drop*.24,knit,14,8,(0,-s*.445,0))
                lathe(s*.422,.09,.368-drop*.57,[(.118,.124,-.049),(.136,.135,-.027),
                           (.136,.137,.035),(.122,.128,.053)],mat(cat['sweater'],2),18,(.20,-s*.444,0))
                paw(s*.445,.127,.287-drop*.53,.138 if i==MITTENS else .113,toe)
            # Offset the whole rig, keeping the glass centered in paw space.
            finish('paw%d_%s'%(i,s),(place[0]+s*cat.get('shoulderSpread',0),place[1],0))
        tail(cat,i)
        sweater(cat,i)
        if i==SUSHI: sushi_stitches()
        finish('body'+str(i),place)
        weights={}
        face(i,cat,weights)
        finish('head'+str(i),(place[0],place[1],-drop),(cat,weights))

        # Use the same ears, pigment mask and muzzle for the sleeping pose.
        if i in BLACK_CATS or i==SNICKERS:
            weights=snickers_sleep(cat) if i==SNICKERS else black_cat_sleep(cat,i)
            finish('sleep'+str(i),(place[0],-5,0),(cat,weights))
            continue
        gem(.128,-.117,.284-drop*.22,.564-drop*.42,.367,.278-drop*.22,knit,22,10)
        tail(cat,i,True)
        for s in (-1,1):
            if i in (MOCHI,BUTTERNUT):
                if i==MOCHI:
                    toe=cat['point'] if s<0 else cat['peach']
                    foreleg=cat['fur']
                else:
                    toe='c68c54' if s<0 else cat['point']
                    foreleg='725039'
                gem(-.174+s*.193,.374,.141,.132,.311,.122,foreleg,18,9)
                for j in range(3):
                    gem(-.174+s*.193,.317+j*.099,.146,.133,.062,.125,cat['point'],14,7)
                paw(-.174+s*.193,.638,.131,.15,toe)
                continue
            if i in (SUSHI,OREGANO):
                gem(-.174+s*.199,.27,.143,.141,.193,.118,knit,12,8)
            paw(-.174+s*.199,.409,.131,.147,toe)
        start=len(verts)
        weights={}
        face(i,cat,weights,True)
        pose=Euler((.77,-.13,.098)).to_matrix()
        for j in range(start,len(verts)):
            p=pose @ ((Vector(verts[j])-Vector((0,0,1.174)))*.786)
            verts[j]=(p.x-.168,p.y+.081,p.z+.47)
        finish('sleep'+str(i),(place[0],-5,0),(cat,weights))
