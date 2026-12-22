"""Curved park geometry shared by the Blender scene and game simulation."""
from math import sin, cos, pi, tau, hypot
import json,random
from shapely import MultiPoint,voronoi_polygons
from shapely import Polygon, Point, LineString, box, union_all, constrained_delaunay_triangles
from shapely.affinity import rotate, scale
from geometry import add

def spline(knots, closed=False, spacing=.33):
    """Interpolate the designer's nodes. Keep exact endpoints on open routes."""
    n=len(knots)
    get=lambda i:knots[i%n] if closed else knots[max(0,min(n-1,i))]
    pts=[]
    for j in range(n if closed else n-1):
        a,b,c,d=[get(i) for i in range(j-1,j+3)]
        steps=max(3,round(hypot(c[0]-b[0],c[1]-b[1])/spacing))
        for k in range(steps):
            t=k/steps
            def component(a,b,c,d):
                return b+.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)))
            pts.append(tuple(map(component,a,b,c,d)))
    if not closed: pts.append(knots[-1])
    return pts

def loop(*nodes):
    p=Polygon(spline(nodes,True))
    assert p.is_valid
    return p

def sweep(radius,*nodes):
    return LineString(spline(nodes)).buffer(radius,quad_segs=6)

def oval(x,y,a,b):
    return scale(Point(x,y).buffer(1,quad_segs=12),a,b)

def coords(shape):
    return [(round(u,3),round(v,3)) for u,v in list(shape.exterior.coords)[:-1]]

def trace(line,step):
    n=max(2,round(line.length/step))
    return [line.interpolate(i/n,normalized=True).coords[0] for i in range(n)]

def mesh(shape,z,shade):
    # CDT keeps paths with branching junctions and holes as a single clean surface.
    if shape.is_empty:return
    tris=constrained_delaunay_triangles(shape)
    pts=[]
    faces=[]
    for t in tris.geoms:
        a,b,c=list(t.exterior.coords)[:3]
        i=len(pts)
        pts.extend([(x,y,z) for x,y in [a,b,c]])
        if (b[0]-a[0])*(c[1]-a[1])<(b[1]-a[1])*(c[0]-a[0]):
            faces.append((i,i+2,i+1))
        else:faces.append((i,i+1,i+2))
    if faces:add(pts,faces,shade)

def bluff(shape,base,top,side,cap):
    mesh(shape,top,cap)
    flat=coords(shape)
    pts=[(x,y,z) for x,y in flat for z in [base,top]]
    n=len(pts)
    faces=[(j,(j+2)%n,(j+3)%n,j+1) for j in range(0,n,2)]
    if not shape.exterior.is_ccw:faces=[tuple(reversed(f)) for f in faces]
    add(pts,faces,side)

def outline(plan,root):
    # The lake makes shallow coves in the two sides of the midway.
    land=loop((.62,7.5),(1.55,4.85),(4.5,1.88),(8.2,.9),(13.8,.47),
        (17.8,.67),(22.4,.32),(27.1,.98),(32.6,.48),(36.4,.45),(42.7,1.64),
        (45.6,3.53),(47.16,6.13),(47.64,10.36),(46.39,14.7),(46.93,17.36),
        (47.62,20.88),(46.73,24.16),(44.66,27.08),(41.55,28.87),(36.8,29.47),
        (31.1,28.65),(27.1,29.43),(22.18,29.56),(17.52,28.62),(13.38,29.3),
        (7.21,28.86),(3.5,26.48),(1.5,23.75),(.53,20.33),(1.05,16.03),
        (.56,12.99),(.29,10.08)).simplify(.022)
    w=plan['walls']
    def booth(i,angle):
        x,y,a,b=w[i]
        return rotate(box(x-a/2,y-b/2,x+a/2,y+b/2),angle,origin=(x,y))
    shapes=[
        loop((4.18,7.48),(4.92,5.36),(7,4.49),(11.1,4.92),(15.67,4.22),(17.94,5.42),
             (18.27,7.28),(17.5,9.25),(15.64,10.12),(12.93,11.04),(9.62,10.78),(6.44,10.37),(4.79,9.27)),
        loop((29.77,7.5),(30.63,5.01),(32.85,3.66),(35.27,3.99),(39.2,3.78),
             (41.89,5.14),(42.52,7.57),(42.14,9.84),(41.06,10.62),(38.75,10.96),
             (35.47,11.32),(32.54,10.66),(30.36,10.18)),
        loop((6.82,21.72),(7.36,19.83),(9.77,18.59),(12.64,18.98),(14.08,20.58),
             (14,22.91),(12.23,24.88),(9.44,25.21),(7.16,23.84)),
        loop((32.09,21.73),(32.86,19.72),(35,19.11),(37.07,18.29),(39.19,19.02),
             (41.59,19.68),(42.3,21.87),(41.16,24.64),(39.04,25.12),(36.6,24.66),
             (34,25.04),(32.48,23.58)),
        sweep(.69,(22.96,4.55),(23.66,5.31),(24.25,6.6),(24,7.82)),
        sweep(.71,(24,22),(23.71,23.24),(24.3,24.47),(25.18,25.43)),
        Point(24,15).buffer(2.84,quad_segs=12),booth(7,9),booth(8,-11),
        sweep(.72,(17.06,13.01),(16.38,14.38),(16.56,15.81),(17.43,16.62)),
        sweep(.63,(31.31,13.4),(30.42,14.44),(30.21,15.79),(30.94,16.97)),
        loop((17.05,18.87),(18.48,20.27),(18.57,21.96),(17.3,23.74),(15.33,24.99),
             (14.9,24.24),(15.89,22.83),(16.25,21.7),(15.78,20.04)),
        sweep(.76,(29.09,19.31),(28.29,20.34),(27.77,21.94),(28.14,23.39),(29.22,24.48)),
        sweep(.68,(2.42,17.08),(3.11,18),(4.57,18.52)),
        sweep(.58,(43.38,18.61),(44.56,18.22),(45.21,17.44)),
        booth(15,0),
        sweep(.56,(10.55,1.73),(12.17,1.37),(13.83,1.64),(15.23,2.13)),
        sweep(.55,(32.93,2.05),(34.21,1.62),(35.91,1.31),(37.19,1.63)),
        sweep(.68,(44.59,6.72),(45.26,8.39),(44.91,10.22)),
        sweep(.67,(44.82,20.57),(45.51,21.97),(44.84,23.55)),
        sweep(.56,(9.1,27.38),(10.62,27.91),(12.18,27.67)),
        sweep(.51,(35.39,27.66),(36.91,27.15),(38.32,27.44))]
    assert len(shapes)==len(w)
    shapes=[s.simplify(.014) for s in shapes]
    for i,s in enumerate(shapes):
        assert land.contains(s),i
        for k in range(i):assert shapes[k].disjoint(s),(i,k)
    routes=[]
    for (x,y,u,v),via in zip(plan['rails'],[
        [(7.52,12.2),(11.6,12.96)],[(34.81,16.36),(36.92,16.74),(38.71,17.69),(40.84,17.71)],
        [(20.47,11.15),(19.34,14.37),(19.12,17.71)]]):
        routes.append(spline([(x,y),*via,(u,v)],spacing=.42))
    data=dict(shore=coords(land),islands=[coords(s) for s in shapes],
              tracks=[[[round(x,3),round(y,3)] for x,y in line] for line in routes])
    (root/'src/landscape.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
    return land,shapes,routes

def walking_paths(land,shapes,routes,stations):
    # Different widths give the midway a broad loop and smaller waterfront trails.
    outer=land.buffer(-1.8,quad_segs=5).exterior
    routeBands=[outer.buffer(.63,quad_segs=6),Point(24,15).buffer(4.92,quad_segs=16)]
    routeBands.extend(LineString(route).buffer(.72) for route in routes)
    curves=[
        (.98,[(1.78,11.3),(4.3,12.58),(9.33,12.68),(13.75,12.97),(17.29,12.12),(20.94,11.34),(23.48,10.78)]),
        (.88,[(2.25,20.14),(5.62,18.07),(9,17.38),(12.45,16.45),(15,17.38),(18.61,18.56),(21.2,18.12)]),
        (1.11,[(3.5,25.8),(5.27,22.41),(5.49,19.18),(3.64,15.76),(3.23,12.55),(2.1,8),(3.81,4.32),(7.91,2.53)]),
        (.85,[(4.47,24.15),(8.2,26.48),(12.16,26.21),(15.48,26.43),(18.18,25.11),(20.7,23.82)]),
        (.87,[(12.94,28.94),(13.52,26.11),(14.74,23.44),(14.81,20.45),(13.92,17.97),(13.4,15.23),(12.22,12.5)]),
        (1.05,[(8.2,2.34),(11.51,3.14),(14.55,3.38),(18.43,2.27),(20.88,4.3),(20.38,7.46),(19.6,10.23),(19.12,14.48),(19.08,18.92),(20,22.14),(21.79,25.23),(23.97,27.77)]),
        (.84,[(18.98,7.61),(20.69,8.72),(22.13,10.18),(25.5,10.51),(27.86,8.41),(29.15,6.32)]),
        (.7,[(20.02,5.5),(22.01,3.16),(24.04,2.11),(26.9,3.22),(28.4,5.16)]),
        (.93,[(30.62,1.86),(27.78,4.74),(27.15,7.26),(28.23,10.13),(31.63,12.53),(36.11,12.32),(39.75,13.03),(43.35,12.47),(46.31,10.23)]),
        (1.12,[(25.21,11.18),(30.4,12.23),(33.23,13.12),(34.61,15),(35.52,16.4)]),
        (1.03,[(26.6,18.2),(29.05,18.72),(32.56,17.13),(35.72,16.4),(38.4,17.63),(40.78,17.55),(44.27,16.38)]),
        (.86,[(27.58,28.97),(31.25,26.22),(30.65,22.39),(30.67,19.96),(32.52,17.02)]),
        (1.14,[(19.36,21.19),(21.11,20.85),(23.73,19.48),(26.08,19.54),(26.48,22.32),(27.27,25.13),(24.48,27.31),(21.18,26.41),(17.11,26.81)]),
        (.88,[(30,26.7),(33.52,26.21),(37.21,25.9),(40.68,26.83),(43.22,25.63),(43.78,22.5),(42.58,19.24),(44.24,16.02),(43.54,12.55),(43.42,8.74),(43.14,5.04),(40.44,3.02)]),
        (.77,[(27.32,5.86),(30.1,3.09),(34.3,2.91),(37.1,2.81),(40.88,2.84)])]
    routeBands.extend(sweep(.77*r,*points) for r,points in curves)
    routeBands.extend(Point(*p).buffer(1.15) for p in stations)
    path=union_all(routeBands).buffer(.49,quad_segs=5).buffer(-.49,quad_segs=5)
    # Round the junctions, then leave a green verge by the planted islands.
    gardens=union_all([s.buffer(.31) for i,s in enumerate(shapes) if i!=6])
    path=path.difference(gardens).intersection(land.buffer(-.31))
    path=path.buffer(-.34).buffer(.34).simplify(.022)
    mesh(path.buffer(.118,quad_segs=3).simplify(.022),-.012,'394e50')
    mesh(path.buffer(.069,quad_segs=3).simplify(.021),-.008,'b5a782')
    mesh(path,-.005,'6d6977')
    # Irregular flagstones, clipped at the curbs. All height changes on the
    # paths stay below a paw, so the walkable surface feels continuous.
    randomizer=random.Random(42)
    seeds=MultiPoint([(i*.69+randomizer.uniform(-.24,.24),j*.69+randomizer.uniform(-.24,.24))
                      for i in range(71) for j in range(45)])
    for cell in voronoi_polygons(seeds).geoms:
        if not path.intersects(cell):continue
        stone=cell.buffer(-.009).intersection(path)
        mesh(stone,-.001,randomizer.choice(['888292','8c8799','888398','8e8796','878195']))
    plaza=Point(24,15)
    for radius,z,c in [(4.66,.001,'b14765'),(4.49,.003,'aba3ae'),(4.41,.006,'937684'),(3.42,.009,'d5ae73'),(3.31,.012,'475174')]:
        mesh(plaza.buffer(radius,quad_segs=16),z,c)
    return path
