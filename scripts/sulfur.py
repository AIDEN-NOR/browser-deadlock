"""From repo root: blender -b --python-exit-code 1 -P scripts/sulfur.py.
Reuse the shipped bind matrices and clips. SULFUR_BLEND optionally saves the studio mesh.
Authoring coordinates: metres, +Y up, +Z forward.
"""
import bpy, os, json, struct
from math import sin,cos,pi
from mathutils import Vector
from pathlib import Path
assert bpy.app.background
bpy.ops.wm.read_factory_settings(use_empty=True)
path=Path('assets/heroes/sulfur.glb')
raw=path.read_bytes()
end=20+struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:end])
old=raw[end+8:]
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from sculpt import trouser, sleeve as folded_sleeve
from articulation import extend, glove
hand_scale=0.92
inverse_binds=extend(doc,old,hand_scale)
def bind_to(name):
    global bind
    bind=name
bones=[doc['nodes'][i]['name'] for i in doc['skins'][0]['joints']]
# Base colour, metallic, roughness, emission (small lift under the brim).
palette=[
 ('Velvet','48723c',.03,.78,.045),('Satin','084a45',.11,.48,.035),
 ('Midnight','422634',.1,.52,.025),('Ink','100e1a',.06,.53,.01),
 ('Gold','ffca68',.65,.29,.26),('Bronze','a4562d',.56,.36,.15),
 ('Ivory','fff0c8',.04,.63,.17),('Skin','df997a',0,.56,.11),
 ('Shadow','ae6246',0,.7,.25),('Steel','657485',.7,.3,.1),
 ('Jade','36ffca',.26,.27,.68),('Wine','bb2640',.07,.6,.16),('Amber','ff961d',.1,.24,.63),('Copper hair','9c341e',.06,.58,.21)]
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
    if n>=12 and r>.035 and profile[1][1]>.032:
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
dress([(.87,.211,.157),(1,.219,.154),(1.19,.151,.117),(1.31,.148,.118),(1.5,.207,.158),(1.59,.219,.15),(1.68,.189,.108),(1.728,.083,.086)],0)
dress([(1.07,.202,.149),(1.19,.158,.121),(1.255,.155,.122)],2)
dress([(1.055,.212,.158),(1.12,.191,.144)],leather)
dress([(1.66,.135,.12),(1.737,.113,.108),(1.777,.124,.11)],1)
pipe((0,1.71,0),(0,1.82,0),.074,7)
# Distillation chamber and shielded reagent cartridges
def vial(x,y,z,h,r,m):
    suit([(x,y+h*t,z,r*k,r*k) for t,k in [(0,.75),(.07,1),(.72,1),(.84,.55),(1,.55)]],m,14)
    for t,k in [(.05,1.1),(.69,1.07),(.92,.72)]:
        pipe((x,y+h*t,z),(x,y+h*(t+.09),z),r*k,4,n=14)
    pipe((x,y+h,z),(x,y+h*1.08,z),r*.5,3)
oval(0,1.473,-.146,.182,.205,.083,2,18)
vial(0,1.318,-.208,.304,.083,10)
for s in [-1,1]:
    vial(.126*s,1.343,-.193,.21,.041,12)
    line([(0,1.64,-.208),(.068*s,1.683,-.19),(.123*s,1.648,-.2),(.126*s,1.564,-.193)],.013,5)
    line([(.054*s,1.347,-.281),(.054*s,1.548,-.281)],.008,4)
    line([(.14*s,1.68,-.08),(.153*s,1.7,.063),(.142*s,1.51,.124),(.089*s,1.254,.105)],.024,2)
    line([(.119*s,1.685,.078),(.021*s,1.519,.161),(0,1.258,.122)],.006,4)
    for i in range(4):oval(.05*s,1.305+i*.06,.119+i*.012,.012,.012,.01,4,8)
    for i in range(3):vial(s*(.139+.041*i),.948,.123-.054*i,.151,.027,[10,12,11][i])
    # Split ivory field coat
    bind='Thigh'+('R' if s>0 else 'L')
    for j in range(9):
        def hem(t,a):
            return (s*(.104+.034*t+(.104+.033*t)*cos(a)),1.062-t*(.287-.119*sin(a)),(.144+.04*t)*sin(a)-.021*t)
        a=-2.25+j*.36
        pts=[hem(0,a),hem(0,a+.36),hem(1,a+.36),hem(1,a)]
        leaf(pts,hem(.48,a+.18),0)
        pipe(hem(.92,a),hem(.92,a+.36),.006,6)
        pipe(hem(.87,a),hem(.87,a+.36),.003,4)
        pipe(pts[2],pts[3],.009,5)
    bind=torso
for z,y in [(-.301,1.454),(.171,1.09)]:
    oval(0,y,z,.055,.055,.011,1)
    arc(0,y,z+(.012 if z>0 else -.012),.054,4)
    dz=z+(.018 if z>0 else -.018)
    for x,h in [(.03,0),(0,.03)]:pipe((-x,y-h,dz),(x,y+h,dz),.009,6)
bind='Head'
from portrait import portrait
portrait(True,ringstack,oval,pipe)
oval(0,1.914,-.056,.144,.151,.131,13,18)
for s in [-1,1]:
    for j in range(3):
        pipe((s*(.06+j*.032),1.955,.118-j*.035),(s*(.106+j*.015),1.787+j*.013,.087-j*.025),.034,13,.003)
    arc(s*.126,1.794,.045,.023,4,n=10)
# Three tapered interlacing locks replace the segmented ponytail.
for strand in range(3):
    rows=[]
    for i in range(29):
        t=i/28
        a=strand*2*pi/3+11*t
        rows.append((.094+.022*sin(a)+.012*t,1.912-.27*t,-.162+.019*sin(2*a)-.021*t,.029-.012*t,.027-.011*t))
    suit(rows[::-1],13,9)
oval(.108,1.644,-.154,.037,.019,.04,4)
suit([(x,y,0,w,d) for x,y,w,d in [(0,1.928,.157,.165),(.004,1.96,.169,.17),(-.035,2.006,.178,.177),(-.05,2.048,.142,.145),(-.048,2.067,.075,.08)]],0,28)
dress([(1.925,.158,.17),(1.949,.163,.174)],2)
for s in [-1,1]:
    x=.066*s
    pipe((x,1.97,.127),(x,1.97,.182),.062,5,n=20)
    arc(x,1.97,.185,.054,4,.008)
    oval(x,1.97,.185,.047,.047,.016,1)
    oval(x-.014,1.985,.2,.018,.009,.003,10)
pipe((-.018,1.97,.175),(.018,1.97,.175),.01,4)
for s,L in [(-1,'L'),(1,'R')]:
    shoulder=Vector((s*.23,1.686,0))
    elbow=Vector((-.08,1.536,.3) if s<0 else (.229,1.435,.276))
    wrist=Vector((-.069,1.594,.524) if s<0 else (.147,1.455,.447))
    # Inner shoulder follows the collar, outer cap rolls with the arm.
    def cap(x,y,z):
        return blend('Clavicle_'+L,'Deltoid_'+L,.23+.69*max(0,min(1,(abs(x)-0.14)/0.14)))
    bind=cap
    oval(.194*s,1.665,0,.093,.079,.095,0,16)
    for t,m in [(.016,5),(.035,4)]:
        pipe(shoulder+Vector((0,t,0)),shoulder+Vector((0,t+.017,0)),.097,m,n=18)
    bind='Arm'+L
    oval(*shoulder,.085,.081,.087,6)
    pipe(shoulder,elbow,.078,0,.058,16)
    for t,m in [(.24,2),(.31,4),(.38,6),(.55,4)]:
        pipe(shoulder.lerp(elbow,t),shoulder.lerp(elbow,t+.071),.085,m,n=16)
    oval(*elbow,.067,.067,.067,2)
    bind='Forearm_'+L
    pipe(elbow-Vector((.018,0,0)),elbow+Vector((.018,0,0)),.019,4,n=12)
    bind='ForearmTwist_'+L
    pipe(elbow,wrist,.069,2,.052,16)
    for t,m in [(.11,5),(.23,4),(.51,10),(.72,5),(.8,6)]:
        pipe(elbow.lerp(wrist,t),elbow.lerp(wrist,t+.082),.072-.014*t,m,n=14)

    glove(wrist,s,L,hand_scale,bind_to,suit,pipe,oval,(3,2,3))
    bind='Thigh'+L
    folded_leg([(x*s,y,z,w,d) for x,y,z,w,d in [(.17,.448,0,.075,.081),(.168,.511,.014,.089,.092),(.161,.553,0,.082,.086),(.159,.576,0,.093,.097),(.157,.593,0,.085,.091),(.155,.618,0,.101,.108),(.152,.644,0,.095,.105),(.143,.725,0,.114,.125),(.113,.89,0,.121,.137),(.104,1.025,0,.105,.116)]],s)
    pipe((s*.222,.512,.019),(s*.205,.992,.073),.008,5)
    bind='Shin'+L
    x=s*.17
    suit([(x,y,z,w,d) for y,z,w,d in [(.053,.01,.067,.071),(.174,.012,.074,.083),(.216,0,.064,.076),(.355,-.014,.09,.099),(.414,0,.085,.092),(.497,0,.073,.078)]],3,16)
    for y,r,m in [(.37,.096,2),(.384,.098,5),(.154,.079,5),(.17,.08,2)]:
        suit([(x,y,0,r,r+.013),(x,y+.016,0,r,r+.013)],m,16)
    # Keep heel and cuff rigid, feather the sole into the forefoot.
    def bind(x,y,z):
        t=max(0,min(1,(z-.118)/.09))
        return blend('Foot_'+L,'Toe_'+L,t*t*(3-2*t))
    suit([(x,y,z,w,d) for y,z,w,d in [(0,.059,.084,.162),(.042,.059,.092,.17),(.082,.069,.089,.157),(.128,.032,.078,.099),(.179,0,.064,.076)]],3,16)
    suit([(x,.016,.06,.092,.169),(x,.028,.06,.092,.169)],5,16)
    for j in range(4):
        pipe((x-.046,.087+j*.011,.171-.019*j),(x+.046,.087+j*.011,.171-.019*j),.006,9)

mesh=bpy.data.meshes.new('Sulfur')
mesh.from_pydata(vs,[],fs)
obj=bpy.data.objects.new('Sister Sulfur',mesh)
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
if os.getenv('SULFUR_BLEND'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['SULFUR_BLEND']))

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
               materials=mats,meshes=[dict(name='Sister Sulfur',primitives=prims)])
    doc['asset']['generator']='Blender / Sister Sulfur'
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    out=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(data),len(header),b'JSON')+header
    out+=struct.pack('<I4s',len(data),b'BIN\0')+data
    path.with_suffix('.near.glb').write_bytes(out)
    print(len(mesh.loop_triangles),len(out))
pack()
