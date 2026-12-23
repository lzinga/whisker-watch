"""The little museum spirit. The face, fins and flowing tip have separate motion weights."""
from math import cos, sin, tau
from geometry import add, oval, finish, verts, vertex_tags


def smooth(profile):
    """Insert a Catmull-Rom midpoint between each pair of sculpted sections."""
    for i in range(len(profile)-1):
        yield profile[i]
        rows = (profile[max(0,i-1)], profile[i], profile[i+1], profile[min(len(profile)-1,i+2)])
        yield tuple((9*(b+c)-a-d)/16 for a,b,c,d in zip(*rows))
    yield profile[-1]


def rings(rows, n, color, reverse=False):
    faces = []
    for j in range(len(rows)-1):
        for i in range(n):
            a, b = j*n+i, j*n+(i+1)%n
            face = (a,b,b+n,a+n)
            faces.append(face[::-1] if reverse else face)
    add([p for row in rows for p in row], faces, color, True)


def make_spirit():
    # One continuous surface from the tip to the crown. Each section connects
    # the outside and inside of the curl, with an elliptical cross section.
    curl = [
        # outer x,z   inner x,z   depth   flexibility
        (.973,.302, .975,.304, .001, 1),
        (.911,.200, .940,.271, .038, .96),
        (.782,.099, .838,.235, .081, .88),
        (.580,.046, .727,.241, .129, .78),
        (.320,.056, .620,.296, .181, .64),
        (.078,.117, .533,.383, .228, .52),
        (-.14,.218, .477,.460, .276, .36),
        (-.32,.366, .451,.535, .331, .21),
        (-.43,.535, .458,.612, .386, .10),
    ]
    dome = [(.483,.424,.694),(.50,.450,.812),(.499,.451,.904),
            (.484,.441,1.007),(.451,.415,1.097),(.401,.375,1.184),
            (.329,.314,1.265),(.242,.235,1.324),(.151,.149,1.362),
            (.076,.075,1.379),(.001,.001,1.385)]
    profile = curl + [(-w,h,w,h,d,0) for w,d,h in dome]
    rows = []
    for x0,z0,x1,z1,d,weight in smooth(profile):
        ring = []
        for i in range(40):
            a = i*tau/40
            f = .5+.5*cos(a)
            vertex_tags[len(verts)+len(rows)*40+i] = 160+max(0,round(95*weight))
            ring.append((x0+(x1-x0)*f, sin(a)*d-.065*weight, z0+(z1-z0)*f))
        rows.append(ring)
    rings(rows,40,'82f6ed')

    # The last byte marks the features the shader blinks or reshapes.
    for s in (-1,1):
        oval(.177*s,.415,.941,.084,.047,.125,'10204030',(.14,0,-s*.36),n=20)
        oval(.177*s-.023,.457+.008*s,.987,.023,.012,.026,'fbffff40',n=10)
        oval(.177*s+.024,.460-.009*s,.907,.011,.009,.012,'9efaff40',n=10)
        oval(.293*s,.360,.786,.075,.019,.036,'ff998d20',(-.08,0,-s*.59),n=16)
        # Curved brows lift out of the forehead under pursuit.
        first = len(verts)
        oval(.177*s,.354,1.162,.078,.014,.015,'16536650',(0,0,-s*.36),n=14)
        for i in range(first,len(verts)):
            x,y,z = verts[i]
            u = (s*x-.177)/.078
            verts[i] = (x,y+.017*u,z-.025*u-.019*u*u)
    first = len(verts)
    oval(0,.432,.773,.105,.038,.085,'26193400',n=20)
    oval(0,.460,.729,.065,.015,.031,'ff797710',n=16)
    for i in range(first,len(verts)):
        x,y,z = verts[i]
        verts[i] = (x,y,z+4.2*x*x)
    finish('ghost',(28,-3,0))

    # Independent shoulders with a soft crest at each fingertip.
    for s in (-1,1):
        rows = []
        for x,z,d,h in smooth([(-.10,0,.005,.005),(-.04,0,.131,.135),(.04,-.014,.142,.142),
                        (.14,-.022,.119,.116),(.23,.005,.091,.085),(.31,.050,.064,.064),
                        (.39,.081,.045,.047),(.451,.082,.028,.030),(.49,.062,.002,.002)]):
            rows.append([(s*x,d*cos(i*tau/18),z+h*sin(i*tau/18)) for i in range(18)])
        rings(rows,18,'78eced80',s<0)
        finish('hand'+str(s),(28+s*.398,-3+.022,.720))
