"""From repo root: blender -b --python-exit-code 1 -P scripts/maestro.py.
Reuse the shipped bind matrices and clips. MAESTRO_BLEND optionally saves the studio mesh.
Authoring coordinates: metres, +Y up, +Z forward.
"""
import bpy, os, json, struct
from math import sin,cos,pi
from mathutils import Vector
from pathlib import Path
assert bpy.app.background
bpy.ops.wm.read_factory_settings(use_empty=True)
path=Path('assets/heroes/maestro.glb')
raw=path.read_bytes()
end=20+struct.unpack_from('<I',raw,12)[0]
doc=json.loads(raw[20:end])
old=raw[end+8:]
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from sculpt import trouser, sleeve as folded_sleeve
from articulation import extend, glove
hand_scale=1
inverse_binds=extend(doc,old,hand_scale)
def bind_to(name):
    global bind
    bind=name
bones=[doc['nodes'][i]['name'] for i in doc['skins'][0]['joints']]
# Base colour, metallic, roughness, emission (small lift under the brim).
palette=[
 ('Velvet','138369',.03,.78,.045),('Satin','084a45',.11,.48,.035),
 ('Midnight','222037',.1,.52,.025),('Ink','100e1a',.06,.53,.01),
 ('Gold','ffca68',.65,.29,.26),('Bronze','a4562d',.56,.36,.15),
 ('Ivory','fff0c8',.04,.63,.17),('Skin','df997a',0,.56,.11),
 ('Shadow','ae6246',0,.7,.25),('Steel','657485',.7,.3,.1),
 ('Jade','36ffca',.26,.27,.68),('Wine','bc234a',.07,.6,.16)]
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
    if y<1.26:return blend('Spine','Spine_01',(y-1.02)/.24)
    if y<1.44:return blend('Spine_01','Spine_02',(y-1.26)/.18)
    return blend('Spine_02','Chest',(y-1.44)/.125)
bind=torso
# Shaped frock, bib, shawl lapels and double-breasted waistcoat.
suit([(0,y,0,w,d) for y,w,d in [( .953,.222,.153),(1.05,.202,.143),(1.17,.189,.148),(1.32,.226,.166),(1.47,.267,.184),(1.542,.258,.147),(1.602,.119,.101)]],0,28)
suit([(0,1.53,0,.101,.1),(0,1.699,.015,.083,.086)],7)
leaf([(-.145,1.563,.12),(0,1.247,.182),(.145,1.563,.12)],(0,1.494,.203),6)
for s in [-1,1]:
    def side(points):return [(s*x,y,z) for x,y,z in points]
    lapel=side([(.015,1.206,.166),(.202,1.45,.144),(.141,1.474,.167),(.209,1.516,.12),(.111,1.606,.085),(.074,1.53,.174)])
    leaf(lapel,(s*.108,1.451,.201),1)
    line(lapel[:5],.006,4)
    line([lapel[0],(s*.091,1.436,.204),lapel[-1]],.004,4)
    leaf(side([(.041,1.494,.213),(.127,1.578,.133),(.068,1.58,.151)]),(s*.071,1.528,.214),6)
    oval(s*.043,1.504,.211,.045,.032,.024,11,10)
    for j in range(4):oval(s*.046,1.108+.055*j,.16+j*.009,.011,.011,.01,4,8)
    # Back yoke and gold staff lines following the shoulders.
    for j in range(3):
        line(side([(0,1.306+j*.028,-.177),(.114,1.362+j*.028,-.164),(.218,1.462+j*.023,-.113)]),.004,4 if j==1 else 1)
    leaf(side([(0,1.319,-.172),(.239,1.49,-.103),(.126,1.567,-.125),(0,1.601,-.11)]),(s*.09,1.465,-.182),1)
    line(side([(0,1.594,-.111),(.133,1.569,-.124),(.219,1.506,-.116)]),.008,4)
    line(side([(.132,1.079,-.121),(.145,1.277,-.14),(.204,1.441,-.124)]),.005,5)
oval(0,1.507,.226,.024,.027,.014,4)
oval(0,1.507,.237,.015,.02,.012,10)
# Signature lyre on the back.
for s in [-1,1]:
    line([(0,1.369,-.201),(s*.057,1.39,-.204),(s*.076,1.435,-.201),(s*.049,1.491,-.201),(s*.076,1.524,-.171)],.009,4)
    for i in (1,2):pipe((s*.019*i,1.395,-.193),(s*.019*i,1.487,-.193),.003,4)
pipe((-.052,1.487,-.201),(.052,1.487,-.201),.006,4)
# Repeating feather motif, visible at the normal gameplay camera distance.
for s in [-1,1]:
    for j in range(6):
        x=.026+j*.023
        y=1.255+.43*x
        z=-.173+.26*x
        leaf([(s*x,y,z),(s*(x+.021),y+.042,z+.007),(s*(x+.01),y+.012,z)],(s*(x+.003),y+.017,z-.006),4)
    for j in range(3):
        oval(s*.047,1.118+j*.057,-.15-j*.008,.009,.009,.01,4,8)
oval(0,1.369,-.206,.016,.026,.012,10)
# Belt and pocket watch. Keep the mechanism rigid against the waist.
bind='Spine'
suit([(0,1.003,0,.225,.161),(0,1.067,0,.209,.154)],leather)
for y in [1.01,1.064]:suit([(0,y,0,.228,.164),(0,y+.008,0,.228,.164)],5)
for s in [-1,1]:
    pipe((0,1.041,.156*s),(0,1.041,.178*s),.051,4,n=12)
    pipe((0,1.041,.178*s),(0,1.041,.183*s),.036,1,n=12)
    oval(0,1.041,.185*s,.014,.026,.009,10)
for j in range(2):
    line([(-.155+.165*i/18,1.137+.033*j-.116*sin(i*pi/18)-.064*i/18,.151+.039*i/18) for i in range(19)],.004,4)
x=-.147;y=1.141
pipe((x,y,.126),(x,y,.161),.056,4,n=24)
pipe((x,y,.161),(x,y,.165),.045,6,n=24)
arc(x,y+.059,.155,.012,4,n=10)
for i in range(12):
    a=i*pi/6
    pipe((x+.036*cos(a),y+.036*sin(a),.167),(x+.043*cos(a),y+.043*sin(a),.167),.0025,3,n=4)
line([(x-.028,y+.019,.168),(x,y,.168),(x+.021,y+.013,.168)],.0035,3)
# Split tails with scalloped lining and embroidered curls.
for s in [-1,1]:
    for layer in [0,1]:
        def tails(x,y,z):
            return blend('Spine','ThighL' if s<0 else 'ThighR',min(.44,(1-y)*.74))
        bind=tails
        def hem(t,u):
            a=u*2.39+.076+.023*t
            f=.228+.116*t+.02*layer
            h=1.014-t*(.655-.174*layer-.186*u**2+.047*sin(u*pi*2))
            return (s*(f*sin(a)+t*.045+.012*layer*u),h,-(.167+.113*t+.023*layer)*cos(a)-.053*t+.012*t*sin(u*pi*5)-.011*layer*(1-u))
        rows=[]
        for i in range(8):
            row=[Vector(hem(i/7,j/20)) for j in range(21)]
            rows.append(row+[Vector((v.x*.965,v.y,v.z*.965)) for v in row[::-1]])
        ringstack(rows if s==1 else rows[::-1],1 if layer==0 else 0)
        for t in [1,.952]:
            line([hem(t,j/20) for j in range(21)],.006,4 if t==1 else 5)
        for u in [0,1]:line([hem(i/7,u) for i in range(8)],.005,4)
        if layer:
            for j in range(5):
                u=.11+j*.18
                line([hem(.875,u-.065),hem(.795,u),hem(.88,u+.065)],.004,4)
                oval(*hem(.89,u),.012,.018,.012,4,6)
# Portrait: recessed temples, high cheekbones, hollow cheeks, cut jaw and swept hair.
bind='Head'
from portrait import portrait
portrait(False,ringstack,oval,pipe)
oval(0,1.767,-.059,.132,.152,.117,3,18)
for s in [-1,1]:
    oval(s*.113,1.697,.002,.023,.044,.026,7)
    oval(s*.112,1.74,-.023,.024,.094,.069,3)
    for i in range(4):
        pipe((s*(.109-.012*i),1.81,.06+.017*i),(s*(.122-.005*i),1.694+.017*i,.04+.012*i),.014,9,.002)
    # Follow the cheek and jaw instead of straight edges across the face.
    for i in range(10):
        def curl(t):
            return (s*(.004+.069*t),1.675-.01*sin(pi*t)+.006*t**5,.155-.025*t*t)
        def beard(t):
            return (s*(.101-.089*t),1.674-.057*sin(t*1.52),.079+.055*sin(t*1.62))
        t=i/10
        pipe(curl(t),curl(t+.1),.0085-.007*t,3,.0085-.007*(t+.1))
        pipe(beard(t),beard(t+.1),.005+.008*t,3,.005+.008*(t+.1))
suit([(0,1.582,.128,.004,.004),(0,1.604,.129,.024,.009),(0,1.622,.133,.029,.012),(0,1.633,.14,.012,.007)],3,14)
arc(-.053,1.736,.153,.037,4,n=20)
line([(-.09,1.739,.151),(-.135,1.673,.101),(-.112,1.611,.052)],.0025,4)
# Fedora with rolled brim, grosgrain ribbon, fan of feather barbs and a treble clef.
def brim(t,a):
    return (.324*t*cos(a),1.813+.056*t*t*cos(a)**6+.024*t*sin(a)-.024*t*cos(a),-.251*t*sin(a))
ringstack([[Vector(brim(t,j*pi/24))+Vector((0,h,0)) for j in range(48)] for t,h in [(1,-.013),(1,0),(.46,.018)]],2)
line([brim(1,j*pi/24) for j in range(49)],.005,4)
suit([(0,y,z,w,d) for y,z,w,d in [(1.817,0,.178,.174),(1.958,-.015,.145,.143),(1.98,-.015,.137,.134),(1.99,-.015,.093,.092),(1.97,-.015,.076,.075)]],2,28)
for y,h,m in [(1.827,.057,1),(1.875,.008,4),(1.836,.009,5)]:
    suit([(0,y,-.002,.178,.177),(0,y+h,-.002,.174,.173)],m,28)
for i in range(3):
    root=(-.144,1.85,.103)
    peak=(-.31+i*.053,2.025+.055*sin(pi*i/2),-.105+i*.047)
    leaf([root,(peak[0]-.008,peak[1]-.06,peak[2]),peak,(peak[0]+.052,peak[1]-.042,peak[2])],((peak[0]-.144)/2,1.97,.047),[0,6,1][i])
    pipe(root,peak,.005,4,.001)
arc(-.124,1.864,.137,.034,4)
oval(-.124,1.864,.139,.021,.029,.012,10)
for s,L in [(-1,'L'),(1,'R')]:
    # Inner shoulder follows the collar, outer cap rolls with the arm.
    def cap(x,y,z):
        return blend('Clavicle_'+L,'Deltoid_'+L,.23+.69*max(0,min(1,(abs(x)-0.16)/0.16)))
    bind=cap
    oval(.224*s,1.509,0,.113,.079,.124,1,14)
    for i in range(9):
        a=i*pi/8
        pipe((s*(.232+.103*sin(a)),1.54,.12*cos(a)),(s*(.238+.108*sin(a)),1.469+.01*cos(3*a),.122*cos(a)),.01,4,.006,5)
    def sleeve(x,y,z):
        return blend('Arm'+L,'Deltoid_'+L,(y-1.355)/.185)
    bind=sleeve
    suit([(x*s,y,z,w,d) for x,y,z,w,d in [(.247,1.178,-.042,.065,.069),(.265,1.246,-.032,.094,.087),(.256,1.284,-.019,.087,.085),(.251,1.302,-.017,.096,.092),(.249,1.325,-.013,.09,.081),(.255,1.36,-.008,.097,.097),(.266,1.418,0,.086,.092),(.257,1.511,0,.094,.101),(.235,1.55,0,.069,.079)]],0 if s==1 else 2,16)
    elbow=Vector((.251,1.235,-.042) if s==1 else (-.245,1.223,-.045))
    wrist=Vector((.289,1.018,.158) if s==1 else (-.276,1.039,.143))
    bind='Forearm_'+L
    def arm(t):return elbow.lerp(wrist,t)
    # Elbow hinge pin and rotating sleeve shell.
    pipe(elbow-Vector((.018,0,0)),elbow+Vector((.018,0,0)),.019,4,n=12)
    bind='ForearmTwist_'+L
    pipe(arm(0),arm(.84),.082,0 if s==1 else 3,.061,16)
    pipe(arm(.025),arm(.105),.085,1 if s==1 else 4,.082,12)
    bind='ForearmTwist_'+L
    if s<0:
        for t,r,m in [(.12,.081,3),(.25,.09,4)]:
            pipe(arm(t),arm(t+.091),r,m,r*.965,14)
        u=(wrist-elbow).normalized();v=Vector((1,0,0));w=u.cross(v).normalized()
        for j in range(10):
            a=j*pi/5;offset=v*cos(a)+w*sin(a)
            pipe(arm(.32)+offset*.082,arm(.847)+offset*.069,.013,4 if j%2==0 else 9,.01)
        bind="ArmL"
        oval(*elbow,.094,.087,.094,5)
        for x,r,m in [(.071,.061,3),(.091,.052,4),(.111,.032,5),(.12,.019,10)]:
            pipe(elbow-Vector((x,0,0)),elbow-Vector((x+.014,0,0)),r,m,n=14)
    bind="ForearmTwist_"+L
    for t,m in [(.71,5),(.77,4),(.84,1),(.9,6 if s==1 else 4)]:pipe(arm(t),arm(t+.064),.078,m,n=14)
    glove(wrist,s,L,hand_scale,bind_to,suit,pipe,oval,(3,4 if s<0 else 2,5 if s<0 else 3))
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

mesh=bpy.data.meshes.new('Noir')
mesh.from_pydata(vs,[],fs)
obj=bpy.data.objects.new('Maestro Noir',mesh)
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
if os.getenv('MAESTRO_BLEND'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['MAESTRO_BLEND']))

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
               materials=mats,meshes=[dict(name='Maestro Noir',primitives=prims)])
    doc['asset']['generator']='Blender / Maestro Noir'
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    out=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(data),len(header),b'JSON')+header
    out+=struct.pack('<I4s',len(data),b'BIN\0')+data
    path.with_suffix('.near.glb').write_bytes(out)
    print(len(mesh.loop_triangles),len(out))
pack()
