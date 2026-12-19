"""Blender -b -P scripts/creeps.py from project root. Retain the game's rig and clip data."""
import bpy, json, struct
from math import sin, cos, pi
from mathutils import Vector
from pathlib import Path

assert bpy.app.background
bpy.ops.wm.read_factory_settings(use_empty=True)
folder = Path("assets/creeps")


def build(name):
    ally = name == 'marshal'
    scout = name == 'sentinel'
    cloth = '146465' if ally else '762439' if scout else '982f2a'
    trim = 'eeb967' if ally else 'be8b67' if scout else 'c08c57'
    light = '44ffe6' if ally else 'ff451b'
    colors = [cloth, '202133', '496071' if ally else '534755', trim, light]
    verts, faces, slots, joints = [], [], [], []

    # Revolved elliptical profiles in game space, converted to Blender Z-up.
    def shell(j, m, x, y, z, rings, depth=1, n=16, axis=(0,1,0)):
        q = Vector((0,1,0)).rotation_difference(Vector(axis))
        start = len(verts)
        for h, r in rings:
            for i in range(n):
                a = 2*pi*i/n
                X,Y,Z = q @ Vector((r*cos(a), h, -depth*r*sin(a)))
                verts.append((x+X,-z-Z,y+Y))
                joints.append(j)
        for k in range(len(rings)-1):
            for i in range(n):
                a = start+k*n+i
                b = start+k*n+(i+1)%n
                faces.append((a,b,b+n,a+n))
                slots.append(m)
        faces.extend([tuple(reversed(range(start,start+n))),tuple(range(len(verts)-n,len(verts)))])
        slots.extend([m,m])

    def band(j,m,x,y,z,r,h,d=1,n=16):
        shell(j,m,x,y,z,[(-h,.92*r),(-h*.68,r),(h*.68,r),(h,.92*r)],d,n)

    def pin(j,m,A,B,r):
        v = Vector(B)-Vector(A)
        shell(j,m,*A,[(0,r),(v.length,r)],1,8,v)

    def lens(j,x,y,z,r,direction=1):
        for m,scale,h in [(3,1,0),(1,.81,.16),(4,.62,.34)]:
            shell(j,m,x,y,z+direction*r*h,[(0,r*scale),(.22*r,r*scale),(.28*r,.94*r*scale)],1,16,(0,0,direction))

    # Overcoat, layered cuirass, collar and cartridge belt.
    shell(1,0,0,0,0,[(.79,.29),(.83,.3),(1.08,.214),(1.41,.295),(1.55,.29),(1.63,.18)],.72)
    shell(1,2,0,0,.026,[(1.19,.224),(1.33,.27),(1.5,.293),(1.58,.22)],.76)
    band(1,1,0,1.08,0,.249,.073,.81)
    band(1,3,0,1.09,0,.252,.017,.82)
    band(1,0,0,1.636,0,.235,.072,.91)
    band(1,3,0,1.686,0,.239,.014,.92)
    lens(1,0,1.43,.234,.079)
    for s in (-1,1):
        pin(1,3,(0,1.36,.246),(s*.224,1.508,.176),.016)
        for i in range(3):
            band(1,3,s*(.08+i*.045),1.085,.194-i*.018,.021,.065,1,8)
        arm = 3 if s<0 else 4
        x = s*.27
        band(arm,0,x,1.352,0,.105,.199,.97)
        band(arm,1,x,1.127,0,.087,.139)
        band(arm,3,x,1.195,0,.098,.027)
        band(arm,2,x,1.268,0,.107,.068)
        for k in range(2):
            h = 1.42+.087*k
            shell(arm,2 if k else 0,x,0,0,[(h,.15),(h+.068,.142),(h+.124,.092),(h+.138,.05)],.96)
            band(arm,3,x,h,0,.153,.015)
        band(arm,1,s*.239,1.041,.009,.083,.086,.98,12)
        lens(arm,x,1.53,.129,.036)
        leg = arm+2
        band(leg,1,s*.136,.724,0,.137,.24,.98)
        band(leg+2,1,s*.17,.31,0,.111,.214)
        band(leg+2,2,s*.17,.363,.02,.119,.13)
        band(leg+2,3,s*.17,.431,.02,.122,.018)
        band(leg+2,1,s*.17,.093,.055,.126,.092,1.55)
        band(leg+2,2,s*.17,.049,.067,.13,.046,1.57)
        # Breathing canisters with luminous slits.
        band(1,2,s*.105,1.37,-.231,.092,.218)
        for h in (1.22,1.5):
            band(1,3,s*.105,h,-.231,.095,.019)
        pin(1,4,(s*.105,1.265,-.322),(s*.105,1.454,-.322),.018)
    lens(1,0,1.377,-.305,.086,-1)

    # Brass watch helmet, masked infantry or high-crowned monocular marksman.
    band(2,1,0,1.8,.024,.169,.145,1.07)
    for s in (-1,1):
        band(2,3,s*.168,1.81,0,.043,.073,1.42)
        pin(2,2,(s*.133,1.795,.131),(s*.048,1.69,.195),.032)
    if scout:
        band(2,1,0,1.894,0,.268,.021,1.03,24)
        shell(2,0,0,0,0,[(1.9,.184),(2.052,.197),(2.083,.165)],1,20)
        band(2,3,0,1.932,0,.194,.019)
        lens(2,.062,1.815,.19,.082)
    else:
        shell(2,2,0,0,0,[(1.84,.201),(1.922,.183),(1.984,.123),(2.01,.05)],1,20)
        band(2,3,0,1.856,.026,.228 if ally else .201,.021,1.04,20)
        for s in (-1,1):
            pin(2,4,(s*.015,1.792,.202),(s*.112,1.813,.17),.019)
        if ally:
            lens(2,0,1.928,.171,.047)
        else:
            for i in range(6):
                a = (i-2.5)*.39
                pin(2,0,(0,1.86+.125*cos(a),.13*sin(a)),(0,1.86+.218*cos(a),.226*sin(a)),.046)
    for i in range(-2,3):
        pin(2,3,(i*.018,1.692,.201),(i*.022,1.751,.21),.006)

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    assert not mesh.validate()
    for poly,slot in zip(mesh.polygons,slots):
        poly.material_index = slot
    mesh.update()
    mesh.calc_loop_triangles()
    export(name, mesh, joints, colors)


def export(name, mesh, joints, colors):
    # Keep animation samplers and inverse binds byte-for-byte, drop old geometry.
    source = name if name != 'warden' else 'sentinel'
    raw = (folder/(source+'.glb')).read_bytes()
    end = 20 + struct.unpack_from('<I',raw,12)[0]
    doc = json.loads(raw[20:end])
    old = raw[end+8:]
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
    skin['inverseBindMatrices'] = keep(skin['inverseBindMatrices'])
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
    mats, prims = [], []
    for slot,col in enumerate(colors):
        rgb = [v/255 for v in bytes.fromhex(col)]
        mat = dict(pbrMetallicRoughness=dict(baseColorFactor=rgb+[1],
            metallicFactor=[.08,.14,.61,.72,.05][slot],roughnessFactor=[.82,.64,.36,.29,.26][slot]))
        if slot==4:
            mat['emissiveFactor']=rgb
        mats.append(mat)
        ids, indices = {}, []
        for tri in mesh.loop_triangles:
            if tri.material_index == slot:
                indices.extend((ids.setdefault(i,len(ids)),) for i in tri.vertices)
        attrs = dict(POSITION=attr([game(mesh.vertices[i].co) for i in ids],'3f','VEC3',5126,True),
                     NORMAL=attr([game(mesh.vertices[i].normal) for i in ids],'3f','VEC3',5126),
                     JOINTS_0=attr([(joints[i],0,0,0) for i in ids],'4B','VEC4',5121),
                     WEIGHTS_0=attr([(1,0,0,0)]*len(ids),'4f','VEC4',5126))
        prims.append(dict(material=slot,attributes=attrs,indices=attr(indices,'H','SCALAR',5123)))
    data.extend(bytes(-len(data)%4))
    doc.update(accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(data))],
               materials=mats,meshes=[dict(name=name,primitives=prims)])
    doc['asset']['generator']='Blender / Avenue Watch'
    header=json.dumps(doc,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    out=struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(data),len(header),b'JSON')+header
    out+=struct.pack('<I4s',len(data),b'BIN\0')+data
    (folder/(name+'.glb')).write_bytes(out)
    print(name,len(mesh.loop_triangles),len(out))


for role in ('marshal','sentinel','warden'):
    build(role)
