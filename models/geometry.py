"""Shared Blender mesh primitives and Whisker Watch binary export."""
import bpy, struct
from math import sin, cos, pi, tau
from mathutils import Vector, Euler

materials = {}
verts, faces, surfaces = [], [], []
vertex_tags = {}
def add(points, polys, color, smooth=False):
    start = len(verts)
    verts.extend(points)
    for face in polys:
        faces.append([i+start for i in face])
        surfaces.append((color, smooth))

def box(x,y,z,w,d,h,c,a=0):
    add([(x+i*w*cos(a)/2-j*d*sin(a)/2,y+j*d*cos(a)/2+i*w*sin(a)/2,z+k*h/2)
         for k in (-1,1) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]],
        [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], c)

def lathe(x,y,z,profile,c,n=16,rot=(0,0,0),smooth=True,wave=0):
    mat=Euler(rot).to_matrix()
    points=[]
    for j,(w,d,h) in enumerate(profile):
        for i in range(n):
            a=tau*i/n
            p=mat @ Vector((cos(a)*w,sin(a)*d,h+wave*sin(a*6)*max(0,1-j/2)))
            points.append((x+p.x,y+p.y,z+p.z))
    add(points,[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(profile)-1) for i in range(n)],c,smooth)

def oval(x,y,z,w,d,h,c,rot=(0,0,0),n=14):
    lathe(x,y,z,[(max(.0001,sin(pi*i/9))*w,max(.0001,sin(pi*i/9))*d,-cos(pi*i/9)*h) for i in range(10)],c,n,rot)
def cyl(x,y,z,r,h,c,rt=None,n=12,rot=(0,0,0)):
    if rt is None: rt=r
    lathe(x,y,z,[(0,0,-h/2),(r,r,-h/2),(rt,rt,h/2),(0,0,h/2)],c,n,rot,False)
def rod(p,q,r,c,r2=None,n=8):
    u,v=Vector(p),Vector(q)
    cyl(*((u+v)/2),r,(u-v).length,c,r2,n,(v-u).to_track_quat('Z','Y').to_euler())
def hoop(x,y,z,r,t,c,rot=(0,0,0),n=32):
    lathe(x,y,z,[(r+t*cos(i*pi/4),r+t*cos(i*pi/4),t*sin(i*pi/4)) for i in range(9)],c,n,rot)
def inlay(x,y,z,r,t,c):
    # Thin brass strips on the floor only need their upper surface.
    lathe(x,y,z,[(r+t,r+t,0),(r-t,r-t,0)],c,n=48,smooth=False)

def material(code):
    if code not in materials:
        m = bpy.data.materials.new(code)
        m.diffuse_color = (*[(i/255)**2.2 for i in bytes.fromhex(code[:6])],1)
        materials[code]=m
    return materials[code]

# Bake evaluated Blender split normals and material colors into one indexed
# mesh per animated part. Positions use a millimetre grid for mobile clients.
stream=bytearray()
def finish(name,location=(0,0,0),coat=None):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    codes=list(dict.fromkeys(c for c,_ in surfaces))
    for code in codes: mesh.materials.append(material(code))
    for f,(code,smooth) in zip(mesh.polygons,surfaces):
        f.material_index=codes.index(code)
        f.use_smooth=smooth
    # A cat's markings are painted directly onto its face. Store the weight in
    # the spare byte of the vertex format, allowing Cat Studio to recolor it.
    masks={}
    if coat:
        colors, weights=coat
        palette=[bytes.fromhex(colors[k]) for k in ('fur','point')]
        accents=[bytes.fromhex(colors[k]) for k in ('peach','cream')] if 'peach' in colors else []
        paint=mesh.color_attributes.new(name='Coat',type='BYTE_COLOR',domain='CORNER')
        for j,poly in enumerate(mesh.polygons):
            code=surfaces[j][0]
            sample=bytes.fromhex(code[:6])
            for k in poly.loop_indices:
                v=mesh.loops[k].vertex_index
                rgb=sample
                if v in weights:
                    q=weights[v]
                    if accents:
                        # Tag 225 uses RGB for three independent paint weights.
                        # Blender shows the actual coat, as does the game after loading.
                        masks[v]=bytes(round(255*w) for w in q)+bytes([225])
                        rgb=list(palette[0])
                        for dye,w in zip([palette[1],*accents],q):
                            rgb=[round(a*(1-w)+b*w) for a,b in zip(rgb,dye)]
                    else:
                        masks[v]=sample+bytes([32+round(192*q)])
                        rgb=[round(a*(1-q)+b*q) for a,b in zip(*palette)]
                paint.data[k].color_srgb=(*[u/255 for u in rgb],1)
    obj=bpy.data.objects.new(name,mesh)
    obj.location=location
    bpy.context.scene.collection.objects.link(obj)
    mesh.calc_loop_triangles()
    vertices,indices={},[]
    corners=mesh.corner_normals
    for tri in mesh.loop_triangles:
        col=codes[tri.material_index]
        rgba=bytes.fromhex(col+('00' if len(col)==6 else ''))
        for i in tri.loops:
            index=mesh.loops[i].vertex_index
            p=mesh.vertices[index].co
            color=masks.get(index,rgba)
            if index in vertex_tags: color=color[:3]+bytes([vertex_tags[index]])
            normal=corners[i].vector
            raw=struct.pack('<3h3b4s',*[round(v*1000) for v in (p.x,p.z,p.y)],*[round(v*127) for v in (normal.x,normal.z,normal.y)],color)
            indices.append(vertices.setdefault(raw,len(vertices)))
    stream.extend(struct.pack('<24sII',name.encode(),len(vertices),len(indices)))
    stream.extend(b''.join(vertices))
    stream.extend(struct.pack('<%dI'%len(indices),*indices))
    verts.clear(); faces.clear(); surfaces.clear(); vertex_tags.clear()

