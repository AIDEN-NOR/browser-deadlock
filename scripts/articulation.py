"""Rest pivots and matched glove geometry for the three skinned heroes."""
import struct
from mathutils import Matrix, Vector

def fingers(side, scale):
    for i, name in enumerate(('Index','Middle','Ring','Little')):
        x = side*(i-1.5)*.021
        length = (.041,.046,.043,.034)[i]
        a = Vector((x,-.029,.033-.003*abs(i-1)))
        b = a + Vector((x*.09,-length,.019-i*.003))
        c = b + Vector((-x*.12,-length*.48,-length*.63))
        yield name, a*scale,b*scale,c*scale,(.0118-.0007*i)*scale
    yield ('Thumb',Vector((-.033*side,-.004,.012))*scale,
           Vector((-.049*side,-.031,.049))*scale,
           Vector((-.028*side,-.054,.064))*scale,.014*scale)

def extend(doc, old, scale):
    skin = doc['skins'][0]
    joints = skin['joints']
    nodes = doc['nodes']
    names = {nodes[n]['name']:i for i,n in enumerate(joints)}
    acc = doc['accessors'][skin['inverseBindMatrices']]
    view = doc['bufferViews'][acc['bufferView']]
    start = view.get('byteOffset',0)+acc.get('byteOffset',0)
    matrices = [Matrix([row for row in struct.iter_unpack('<4f',old[start+i*64:start+i*64+64])]).transposed()
                for i in range(len(joints))]

    def attach(name,parent,offset):
        root = names[parent]
        if name not in names:
            names[name] = len(joints)
            nodes[joints[root]].setdefault('children',[]).append(len(nodes))
            joints.append(len(nodes))
            nodes.append(dict(name=name))
            matrices.append(Matrix.Identity(4))
        idx = names[name]
        assert joints[idx] in nodes[joints[root]]['children']
        node = nodes[joints[idx]]
        node.update(translation=list(offset),rotation=[0,0,0,1])
        matrices[idx] = Matrix.Translation(-offset) @ matrices[root]

    for side,L in [(-1,'L'),(1,'R')]:
        for name,a,b,c,r in fingers(side,scale):
            attach(name+'_'+L,'Hand_'+L,a)
            attach(name+'Tip_'+L,name+'_'+L,b-a)
        clav = 'Clavicle_'+L
        shoulder = matrices[names['Arm'+L]].inverted().translation
        attach('Deltoid_'+L,clav,matrices[names[clav]] @ shoulder)
    assert len(joints)==64
    return b''.join(struct.pack('<4f',*row) for m in matrices for row in m.transposed())

def glove(wrist,side,L,scale,bind_to,suit,pipe,oval,materials):
    palm,outer,joint = materials
    bind_to('Hand_'+L)
    suit([(wrist.x,wrist.y+y*scale,wrist.z+z*scale,w*scale,d*scale)
          for y,z,w,d in [(-.053,.019,.036,.021),(-.035,.014,.046,.032),
                          (-.01,.006,.047,.034),(.019,0,.042,.032),(.047,-.008,.036,.03)]],palm,14)
    for name,a,b,c,r in fingers(side,scale):
        a,b,c = wrist+a,wrist+b,wrist+c
        bind_to(name+'_'+L)
        pipe(a,b,r,outer,r*.92,8)
        oval(*a,r*1.08,r*1.15,r*1.08,joint,5)
        bind_to(name+'Tip_'+L)
        tip=b.lerp(c,.63)+Vector((0,-.16*r,.12*r))
        pipe(b,tip,r*.96,outer,r*.84,9)
        pipe(tip,c,r*.84,outer,r*.71,9)
        oval(*c,r*.72,r*.73,r*.72,outer,6)
        oval(*b,r,r,r,joint,5)
        pipe(c,c+(c-b).normalized()*r*.55,r*.76,outer,r*.43,7)
