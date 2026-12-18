#!/usr/bin/env python3
"""Add a compatible 48-joint humanoid rig and named sockets to hero GLBs.

The original nine deformation joints and animation channel indices are preserved.
Added joints are bind-correct attachment/secondary joints for later animation phases.
"""
import json, math, struct, sys
from pathlib import Path

HEROES = {
    'maestro': {'height': 1.94, 'arm': 1.0, 'leg': 1.0, 'coat': 1.0},
    'sulfur': {'height': 1.88, 'arm': 0.94, 'leg': 0.98, 'coat': 1.05},
    'cobb': {'height': 2.12, 'arm': 1.18, 'leg': 1.05, 'coat': 1.12},
}
SOCKETS = {
    'Weapon_R': ('ArmR', [0.0, -0.31, 0.055]),
    'Weapon_L': ('ArmL', [0.0, -0.31, 0.055]),
    'Shield_L': ('ArmL', [0.0, -0.28, -0.07]),
    'Back': ('Spine', [0.0, 0.18, -0.22]),
    'Holster_R': ('Root', [0.18, 0.28, 0.12]),
    'Holster_L': ('Root', [-0.18, 0.28, 0.12]),
    'HeadAccessory': ('Head', [0.0, 0.13, 0.0]),
}

def mat_mul(a,b):
    out=[0.0]*16
    for c in range(4):
        for r in range(4):
            out[c*4+r]=sum(a[k*4+r]*b[c*4+k] for k in range(4))
    return out

def trs(t):
    return [1,0,0,0, 0,1,0,0, 0,0,1,0, t[0],t[1],t[2],1]

def inv_rigid(m):
    # Added bind joints use translation-only local transforms.
    x,y,z=m[12],m[13],m[14]
    return [1,0,0,0, 0,1,0,0, 0,0,1,0, -x,-y,-z,1]

def read_glb(p):
    raw=p.read_bytes(); magic,version,length=struct.unpack_from('<III',raw,0)
    assert magic==0x46546c67 and version==2 and length==len(raw)
    off=12; j=None; b=None
    while off < len(raw):
        n,t=struct.unpack_from('<II',raw,off); off+=8
        chunk=raw[off:off+n]; off+=n
        if t==0x4e4f534a: j=json.loads(chunk.decode('utf8'))
        elif t==0x004e4942: b=bytearray(chunk)
    return j,b

def accessor_values(j,b,idx):
    a=j['accessors'][idx]; bv=j['bufferViews'][a['bufferView']]
    off=bv.get('byteOffset',0)+a.get('byteOffset',0)
    return list(struct.unpack_from('<'+'f'* (a['count']*16),b,off))

def write_glb(p,j,b):
    jb=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode()
    jp=(4-len(jb)%4)%4; jb += b' '*jp
    bp=(4-len(b)%4)%4; b=bytes(b)+b'\0'*bp
    total=12+8+len(jb)+8+len(b)
    out=struct.pack('<III',0x46546c67,2,total)
    out+=struct.pack('<II',len(jb),0x4e4f534a)+jb
    out+=struct.pack('<II',len(b),0x004e4942)+b
    p.write_bytes(out)

def node_index(nodes,name):
    for i,n in enumerate(nodes):
        if n.get('name')==name:return i
    raise KeyError(name)

def add_child(nodes,parent, name, t, extras=None):
    n={'name':name,'translation':t,'children':[]}
    if extras:n['extras']=extras
    idx=len(nodes);nodes.append(n);nodes[parent].setdefault('children',[]).append(idx);return idx

def make(path, cfg):
    j,b=read_glb(path); nodes=j['nodes']; skin=j['skins'][0]
    if j['asset'].get('extras', {}).get('phase2Rig'):
        return
    if skin['joints'] != list(range(9)):
        raise ValueError(f'Unexpected source skeleton: {path}')
    # Make names explicit without changing indices or animation targets.
    names=['Root','Spine','Head','ArmL','ArmR','ThighL','ThighR','ShinL','ShinR']
    for i,n in enumerate(names): nodes[i]['name']=n
    by={n['name']:i for i,n in enumerate(nodes[:9])}
    # Separate added functional joints from the original deformation chain.
    added=[]
    def add(name,parent,t,kind='secondary',socket=None):
        ex={'phase2':{'kind':kind}}
        if socket: ex['phase2']['socket']=socket
        idx=add_child(nodes,parent,name,t,ex); added.append(idx); return idx
    root,spine,head,al,ar,tl,tr,sl,sr=[by[n] for n in names]
    spine01=add('Spine_01',root,[0,0.30,0],'deformation')
    spine02=add('Spine_02',spine,[0,0.27,0],'deformation')
    chest=add('Chest',spine,[0,0.18,0],'deformation')
    add('Neck',spine,[0,0.60,0],'deformation')
    add('HeadAccessory',head,[0,0.13,0],'attachment','HeadAccessory')
    for side,arm,sgn in [('L',al,-1),('R',ar,1)]:
        k=cfg['arm']
        clav=add(f'Clavicle_{side}',spine,[sgn*0.18,0.54,0],'deformation')
        add(f'UpperArmTwist_{side}',arm,[0,-0.12*k,0],'twist')
        fore=add(f'Forearm_{side}',arm,[0,-0.28*k,0],'deformation')
        add(f'ForearmTwist_{side}',fore,[0,-0.13*k,0],'twist')
        hand=add(f'Hand_{side}',fore,[0,-0.27*k,0],'deformation')
        add(f'Thumb_{side}',hand,[sgn*0.045,-0.04,0.055],'finger')
        add(f'Index_{side}',hand,[sgn*0.025,-0.06,0.065],'finger')
        add(f'Middle_{side}',hand,[0,-0.065,0.07],'finger')
    for side,thigh,shin,sgn in [('L',tl,sl,-1),('R',tr,sr,1)]:
        k=cfg['leg']
        add(f'ThighTwist_{side}',thigh,[0,-0.20*k,0],'twist')
        foot=add(f'Foot_{side}',shin,[0,-0.43*k,0.045],'deformation')
        add(f'Ankle_{side}',foot,[0,-0.045,0.02],'deformation')
        add(f'Toe_{side}',foot,[0,-0.05,0.16],'deformation')
    for i in range(4):
        add(f'Coat_{i+1}',spine,[0,0.10-0.07*i,-0.08*cfg['coat']],'cloth')
    for name,(parent,t) in SOCKETS.items():
        # HeadAccessory already exists as a socket joint.
        if name=='HeadAccessory': continue
        add(name,by[parent],t,'attachment',name)
    # Compute bind world transforms using translation-only node transforms.
    parent=[-1]*len(nodes)
    for i,n in enumerate(nodes):
        for c in n.get('children',[]): parent[c]=i
    world=[None]*len(nodes)
    def calc(i):
        if world[i] is not None:return world[i]
        local=trs(n['translation']) if (n:=nodes[i]).get('translation') else trs([0,0,0])
        world[i]=mat_mul(calc(parent[i]),local) if parent[i]>=0 else local
        return world[i]
    for i in range(len(nodes)):calc(i)
    # Append inverse bind matrices for added joints and point the skin accessor at all joints.
    ibm_old=accessor_values(j,b,skin['inverseBindMatrices'])
    ibm=ibm_old[:]
    for i in added: ibm += inv_rigid(world[i])
    while len(b)%4:b.append(0)
    ibm_off=len(b); b.extend(struct.pack('<'+'f'*len(ibm),*ibm))
    bv={'buffer':0,'byteOffset':ibm_off,'byteLength':len(ibm)*4}
    bv_idx=len(j['bufferViews']);j['bufferViews'].append(bv)
    acc={'bufferView':bv_idx,'componentType':5126,'count':len(ibm)//16,'type':'MAT4'}
    acc_idx=len(j['accessors']);j['accessors'].append(acc)
    skin['joints']=list(range(9))+added;skin['inverseBindMatrices']=acc_idx
    j['buffers'][0]['byteLength']=len(b)
    j.setdefault('asset',{})['extras']={'phase2Rig':{'jointCount':len(skin['joints']),'originalJointCount':9,'sockets':sorted(SOCKETS)}}
    for node in nodes:
        if node.get('children') == []: del node['children']
    write_glb(path,j,b)
    print(path, 'joints',len(skin['joints']), 'bytes',path.stat().st_size)

if __name__=='__main__':
    root=Path(__file__).resolve().parents[1]
    for stem,cfg in HEROES.items():make(root/'assets'/'heroes'/(stem+'.glb'),cfg)
