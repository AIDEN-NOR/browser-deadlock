"""From repo root: blender -b --python-exit-code 1 -P scripts/cobb.py.
Reuse the shipped bind matrices and clips. COBB_BLEND optionally saves the studio mesh.
Authoring coordinates: metres, +Y up, +Z forward.
"""
import bpy, os, json, struct
from math import sin,cos,pi
from mathutils import Vector
from pathlib import Path
assert bpy.app.background
bpy.ops.wm.read_factory_settings(use_empty=True)
path=Path('assets/heroes/cobb.glb')
raw=path.read_bytes()
end=20+struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:end])
old=raw[end+8:]
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from sculpt import trouser, sleeve as folded_sleeve
from articulation import extend, glove
hand_scale=1.62
inverse_binds=extend(doc,old,hand_scale)
def bind_to(name):
    global bind
    bind=name
bones=[doc['nodes'][i]['name'] for i in doc['skins'][0]['joints']]
# Base colour, metallic, roughness, emission (small lift under the brim).
palette=[
 ('Verdigris','227e79',.51,.48,.12),('Deep steel','15394a',.58,.4,.08),
 ('Canvas','252337',.05,.74,.03),('Rubber','141320',.08,.57,.03),
 ('Brass','efb05d',.63,.37,.22),('Rust','9e4924',.51,.52,.13),
 ('Nickel','8cbcc0',.68,.37,.14),('Abyss','24ded6',.21,.23,.91)]
leather=len(palette)
palette.append(('Leather','52322b',.04,.64,.015))
vs=[]; fs=[]; ms=[]; weights=[]
def vertex(v):
    x,y,z=v
    vs.append((x,-z,y))
    w=bind(x,y,z) if callable(bind) else {bind:1}
    weights.append({bones.index(k):v for k,v in w.items() if v>0})
    return len(vs)-1
def face(ids,m):
    fs.append(ids);ms.append(m)
def blend(a,b,t):
    f=max(0,min(1,t));return {a:1-f,b:f}
def ringstack(rows,m):
    rows=[[vertex(v) for v in row] for row in rows]
    face(rows[0][::-1],m)
    for a,c in zip(rows,rows[1:]):
        for i in range(len(a)):
            face([a[i-1],a[i],c[i],c[i-1]],m)
    face(rows[-1],m)
def suit(rows,m,n=20):
    n=round(n*1.5)
    ringstack([[(x+w*cos(2*pi*i/n),y,z-d*sin(2*pi*i/n)) for i in range(n)] for x,y,z,w,d in rows],m)
def folded_leg(rows,side):
    ringstack(trouser(rows,side),2)
def oval(x,y,z,w,h,d,m,n=12):
    suit([(x,y+h*sin(t),z,w*cos(t),d*cos(t)) for t in [pi*(i-4)/9 for i in range(9)]],m,n)
def pipe(a,b,r,m,end=None,n=7):
    a=Vector(a);b=Vector(b);w=(b-a).normalized();u=w.orthogonal().normalized();v=w.cross(u)
    if r>.05 and (b-a).length>.18 and n>=14 and m in (0,2):
        ringstack(folded_sleeve(a,b,r,end or r,u,v),m)
        return
    n=round(n*1.45)
    profile=[(a,r),(b,end if end is not None else r)]
    if n>=12 and (b-a).length>.022 and r>.035 and profile[1][1]>.032:
        tip=profile[1][1]
        bevel=min(.006,(b-a).length*.24)
        profile=[(a,r-bevel),(a+w*bevel,r),(b-w*bevel,tip),(b,tip-bevel)]
    ringstack([[p+scale*(u*cos(i*2*pi/n)+v*sin(i*2*pi/n)) for i in range(n)] for p,scale in profile],m)
def line(pts,r,m,n=5):
    for a,b in zip(pts,pts[1:]):pipe(a,b,r,m,n=n)
def arc(x,y,z,r,m,width=.004,a=0,b=2*pi,n=16):
    line([(x+r*cos(a+(b-a)*i/n),y+r*sin(a+(b-a)*i/n),z) for i in range(n+1)],width,m)
def leaf(pts,tip,m):
    # Split the two sides of a fabric fold along a raised central seam.
    for sign in [1,-1]:
        k=vertex((tip[0],tip[1],tip[2]+sign*.002))
        row=[vertex(p) for p in pts[::sign]]
        for i in range(len(row)):face([row[i-1],row[i],k],m)
def torso(x,y,z):
    if y<1.2:return blend('Spine','Spine_01',(y-1)/.2)
    if y<1.4:return blend('Spine_01','Spine_02',(y-1.2)/.2)
    return blend('Spine_02','Chest',(y-1.4)/.22)
bind=torso
def dress(rows,m):
    suit([(0,y,0,w,d) for y,w,d in rows],m,24)
# Layered pressure suit
dress([(.8,.218,.16),(.96,.27,.198),(1.2,.257,.202),(1.46,.325,.247),(1.62,.31,.215),(1.74,.184,.174)],2)
for i in range(3):
    y=1.09+i*.099
    w=.26+.018*i
    dress([(y,w,.214+i*.012),(y+.018,w+.01,.221+i*.012),(y+.125,w+.025,.222+i*.012)],1 if i%2 else 0)
    dress([(y,w+.005,.22+i*.012),(y+.013,w+.015,.225+i*.012)],5)
dress([(1.36,.311,.254),(1.42,.352,.273),(1.58,.364,.26),(1.715,.29,.221),(1.767,.225,.21)],0)
for y,r,m in [(.972,.278,5),(1,.284,3),(1.065,.281,4),(1.713,.268,5),(1.75,.256,4),(1.771,.241,1)]:
    dress([(y,r,.221),(y+(.064 if m==3 else .028),r,.221)],m)
def medal(x,y,z,r,sign):
    def disk(t,k,m):
        pipe((x,y,z+sign*r*t),(x,y,z+sign*r*(t+.09)),r*k,m,n=32)
    disk(0,1,5);disk(.085,.91,4);disk(.17,.79,3);disk(.25,.68,7)
    for i in range(8):
        a=i*pi/4
        oval(x+.847*r*cos(a),y+.847*r*sin(a),z+.21*r*sign,r*.06,r*.06,r*.06,6,6)
medal(0,1.033,.215,.071,1)
medal(0,1.5,.257,.107,1)
# Twin tanks and central exhaust
for s in [-1,1]:
    x=.141*s
    oval(x,1.427,-.239,.101,.287,.104,1,16)
    for y,r,m in [(1.224,.087,5),(1.256,.098,4),(1.41,.108,5),(1.46,.106,7),(1.595,.1,4),(1.631,.091,5),(1.7,.042,4)]:
        pipe((x,y,-.239),(x,y+.025,-.239),r,m,n=16)
    line([(x,1.714,-.239),(s*.225,1.754,-.212),(s*.27,1.697,-.14),(s*.29,1.617,.025)],.024,3,9)
    for j in range(3):
        pipe((s*(.19+j*.03),1.491,.205),(s*(.108+j*.028),1.609,.238),.009,4)
medal(0,1.44,-.309,.119,-1)
for i in range(-2,3):
    pipe((-.081,1.44+i*.028,-.352),(.081,1.44+i*.028,-.352),.008,3)
# Alternating links draped across chest and belt
def chain(points):
    for i,(x,y,z) in enumerate(points):
        u=(Vector(points[min(i+1,len(points)-1)])-Vector(points[max(i-1,0)])).normalized()
        v=u.cross(Vector((0,0,1))).normalized()
        if i%2:v=u.cross(v)
        line([Vector((x,y,z))+u*.044*cos(j*pi/5)+v*.025*sin(j*pi/5) for j in range(11)],.009,4 if i%3 else 5,6)
chain([(-.318+.053*i,1.301+.009*(i-6)**2,.294-.0029*(i-6)**2) for i in range(13)])
chain([(.053*i,.86+.004*i*i,-.232+.003*i*i) for i in range(-5,6)])
bind='Head'
oval(0,1.918,0,.222,.232,.211,0,36)
medal(0,1.93,.153,.178,1)
# Raised seals and slotted fasteners on the porthole.
for r,m in [(.127,4),(.169,6)]:
    line([(r*cos(i*pi/24),1.93+r*sin(i*pi/24),.186) for i in range(49)],.0035,m,6)
for i in range(8):
    a=i*pi/4
    x,y=.151*cos(a),1.93+.151*sin(a)
    pipe((x-.006,y-.002,.201),(x+.006,y+.002,.201),.0018,3,n=6)
for i in range(-2,3):
    h=(.125**2-(.044*i)**2)**.5
    pipe((i*.044,1.93-h,.219),(i*.044,1.93+h,.219),.009,1,n=9)
for i in [-1,1]:
    pipe((-.119,1.93+i*.047,.224),(.119,1.93+i*.047,.224),.008,5,n=9)
medal(0,1.932,-.186,.099,-1)
for i in range(-1,2):
    pipe((i*.032,1.875,-.222),(i*.032,1.989,-.222),.008,5)
for s in [-1,1]:
    for x,r,m in [(.176,.099,5),(.206,.087,4),(.221,.067,3),(.236,.044,7)]:
        pipe((x*s,1.921,0),((x+.021)*s,1.921,0),r,m,n=16)
    line([(s*.065,1.765,.19),(s*.164,1.744,.207),(s*.239,1.803,.159),(s*.235,1.915,.062)],.021,3,7)
    line([(s*.071,2.053,.13),(s*.066,2.142,.045),(s*.066,2.141,-.064),(s*.071,2.047,-.147)],.014,5,8)
for s,L in [(-1,'L'),(1,'R')]:
    shoulder=Vector((s*.23,1.686,0))
    elbow=Vector((-.483,1.356,.053) if s<0 else (.461,1.25,-.108))
    wrist=Vector((-.568,.92,.218) if s<0 else (.445,1.042,-.051))
    # Inner shoulder follows the collar, outer cap rolls with the arm.
    def cap(x,y,z):
        return blend('Clavicle_'+L,'Deltoid_'+L,.23+.69*max(0,min(1,(abs(x)-0.22)/0.22)))
    bind=cap
    x=.331*s
    suit([(x,y,0,w,w*1.05) for y,w in [(1.51,.167),(1.567,.208),(1.682,.197),(1.766,.142),(1.799,.061)]],0,28)
    for y,r,m in [(1.53,.207,5),(1.556,.215,4),(1.642,.207,1)]:
        pipe((x,y,0),(x,y+.025,0),r,m,n=20)
    for i in range(10):
        a=i*pi/5
        oval(x+.193*cos(a),1.685,.205*sin(a),.018,.018,.018,4,7)
    for i in [-1,0,1]:
        pipe((x,1.745,.106*i),(x+s*.065,1.904-.055*abs(i),.143*i),.048,6,.004,8)
    bind='Arm'+L
    pipe(shoulder,elbow,.151,2,.111,16)
    for t in [.6,.73,.85]:
        pipe(shoulder.lerp(elbow,t),shoulder.lerp(elbow,t+.063),.134,5,n=14)
    oval(*elbow,.12,.12,.119,3)
    bind='Forearm_'+L
    pipe(elbow-Vector((.018,0,0)),elbow+Vector((.018,0,0)),.019,4,n=12)
    bind='ForearmTwist_'+L
    pipe(elbow,wrist,.141,0,.098,16)
    for t,m in [(.06,5),(.17,4),(.36,1),(.64,7),(.73,5),(.87,4)]:
        pipe(elbow.lerp(wrist,t),elbow.lerp(wrist,t+.084),.155-.044*t,m,n=16)
    glove(wrist,s,L,hand_scale,bind_to,suit,pipe,oval,(3,1,5))
    bind='Thigh'+L
    folded_leg([(s*x,y,0,w,w) for x,y,w in [(.17,.48,.115),(.164,.548,.123),(.162,.576,.132),(.16,.593,.121),(.158,.618,.137),(.156,.644,.127),(.13,.937,.147)]],s)
    for y,m in [(.704,leather),(.742,5),(.817,3)]:
        pipe((s*.15,y,0),(s*.15,y+.033,0),.147,m,n=16)
    bind='Shin'+L
    x=.17*s
    oval(x,.479,0,.129,.125,.133,1)
    oval(x,.486,.106,.114,.117,.052,5)
    pipe((x,.074,0),(x,.454,0),.118,0,.139,18)
    for y,r,m in [(.127,.131,3),(.179,.133,4),(.353,.147,1),(.401,.148,5)]:
        pipe((x,y,0),(x,y+.035,0),r,m,n=18)
    # Keep heel and cuff rigid, feather the sole into the forefoot.
    def bind(x,y,z):
        t=max(0,min(1,(z-.118)/.09))
        return blend('Foot_'+L,'Toe_'+L,t*t*(3-2*t))
    suit([(x,y,z,w,d) for y,z,w,d in [(0,.065,.132,.206),(.062,.065,.134,.21),(.119,.068,.129,.197),(.168,.014,.112,.129)]],3,18)
    oval(x,.078,.174,.126,.069,.112,5,14)
    suit([(x,.021,.065,.139,.223),(x,.045,.065,.139,.223)],1,18)


mesh=bpy.data.meshes.new('Cobb')
mesh.from_pydata(vs,[],fs)
obj=bpy.data.objects.new('Cobb the Drowning',mesh)
bpy.context.collection.objects.link(obj)
mats=[]
for name,hexcode,metal,rough,glow in palette:
    rgb=[v/255 for v in bytes.fromhex(hexcode)]
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*rgb,1)
    mat.roughness=rough
    mat.metallic=metal
    mesh.materials.append(mat)
    mats.append(dict(name=name,pbrMetallicRoughness=dict(baseColorFactor=rgb+[1],metallicFactor=metal,roughnessFactor=rough),emissiveFactor=[v*glow for v in rgb]))
for poly,slot in zip(mesh.polygons,ms):
    poly.material_index=slot
    poly.use_smooth=True
mesh.update()
mesh.calc_loop_triangles()
groups=[obj.vertex_groups.new(name=n) for n in bones]
for i,w in enumerate(weights):
    for j,f in w.items():groups[j].add([i],f,'REPLACE')
from cavity import bake
cavity = bake(mesh)
if os.getenv('COBB_BLEND'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['COBB_BLEND']))

def pack():
    views, acc, data = [], [], bytearray()
    def append(block, meta):
        data.extend(bytes(-len(data)%4))
        views.append(dict(buffer=0,byteOffset=len(data),byteLength=len(block)))
        data.extend(block)
        acc.append(dict(meta,bufferView=len(views)-1))
        return len(acc)-1
    copied = {}
    def keep(i):
        if i not in copied:
            a = doc['accessors'][i]
            v = doc['bufferViews'][a['bufferView']]
            off = v.get('byteOffset',0)
            copied[i] = append(old[off:off+v['byteLength']],a)
        return copied[i]
    skin = doc['skins'][0]
    skin['inverseBindMatrices'] = append(inverse_binds,dict(type='MAT4',count=len(bones),componentType=5126))
    for clip in doc['animations']:
        for sampler in clip['samplers']:
            for key in ('input','output'):
                sampler[key] = keep(sampler[key])

    def attr(rows,fmt,typ,component,bounds=False):
        meta = dict(type=typ,count=len(rows),componentType=component)
        if bounds:
            meta.update(min=list(map(min,zip(*rows))),max=list(map(max,zip(*rows))))
        return append(b''.join(struct.pack('<'+fmt,*row) for row in rows),meta)
    def game(v):
        return v.x,v.z,-v.y
    prims=[]
    for slot in range(len(mats)):
        ids,indices={},[]
        for tri in mesh.loop_triangles:
            if tri.material_index==slot:
                indices.extend((ids.setdefault(i,len(ids)),) for i in tri.vertices)
        def pad(values):return (list(values)+[0]*4)[:4]
        attrs=dict(POSITION=attr([game(mesh.vertices[i].co) for i in ids],'3f','VEC3',5126,True),
            _CAVITY=attr([(cavity[i],) for i in ids],"f","SCALAR",5126),
            NORMAL=attr([game(mesh.vertices[i].normal) for i in ids],'3f','VEC3',5126),
            JOINTS_0=attr([pad(weights[i]) for i in ids],'4B','VEC4',5121),
            WEIGHTS_0=attr([pad(weights[i].values()) for i in ids],'4f','VEC4',5126))
        prims.append(dict(material=slot,attributes=attrs,indices=attr(indices,'H','SCALAR',5123)))
    data.extend(bytes(-len(data)%4))
    doc.update(accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(data))],
               materials=mats,meshes=[dict(name='Cobb the Drowning',primitives=prims)])
    doc['asset']['generator']='Blender / Cobb the Drowning'
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    out=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(data),len(header),b'JSON')+header
    out+=struct.pack('<I4s',len(data),b'BIN\0')+data
    path.with_suffix('.near.glb').write_bytes(out)
    print(len(mesh.loop_triangles),len(out))
pack()
