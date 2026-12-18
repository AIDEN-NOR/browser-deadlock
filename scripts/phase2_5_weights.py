#!/usr/bin/env python3
"""Phase 2.5 offline functional skinning and CPU deformation validation.

Rewrites hero JOINTS_0/WEIGHTS_0 with four normalized, anatomy-constrained
influences per vertex. It is idempotent: processed assets are detected by the
phase2_5 metadata marker. Creep assets are intentionally outside HEROES.
"""
import json, math, struct, sys
from pathlib import Path

HEROES = ('maestro', 'sulfur', 'cobb')
REPORT_NAME = 'phase2_5-validation.json'
EPS = 1e-8

def mat_mul(a,b):
    o=[0.0]*16
    for c in range(4):
        for r in range(4): o[c*4+r]=sum(a[k*4+r]*b[c*4+k] for k in range(4))
    return o

def trs(t): return [1,0,0,0,0,1,0,0,0,0,1,0,t[0],t[1],t[2],1]

def read_glb(p):
    raw=p.read_bytes(); magic,version,length=struct.unpack_from('<III',raw,0)
    if (magic,version,length)!=(0x46546c67,2,len(raw)): raise ValueError(f'bad glb {p}')
    off=12; j=None; b=None
    while off<len(raw):
        n,t=struct.unpack_from('<II',raw,off);off+=8; c=raw[off:off+n];off+=n
        if t==0x4e4f534a:j=json.loads(c.decode())
        elif t==0x004e4942:b=bytearray(c)
    return j,b

def write_glb(p,j,b):
    jb=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode(); jb+=b' ' *((4-len(jb)%4)%4)
    b=bytes(b)+b'\0' *((4-len(b)%4)%4)
    out=struct.pack('<III',0x46546c67,2,12+8+len(jb)+8+len(b))
    p.write_bytes(out+struct.pack('<II',len(jb),0x4e4f534a)+jb+struct.pack('<II',len(b),0x004e4942)+b)

def accessor_bytes(j,b,idx):
    a=j['accessors'][idx]; bv=j['bufferViews'][a['bufferView']]
    off=bv.get('byteOffset',0)+a.get('byteOffset',0)
    return a,bv,off

def read_vec(j,b,idx,fmt,count):
    a,bv,off=accessor_bytes(j,b,idx)
    return list(struct.unpack_from('<'+fmt*(a['count']*count),b,off))

def inv_translation(m):
    return [1,0,0,0,0,1,0,0,0,0,1,0,-m[12],-m[13],-m[14],1]

def add_accessor(j,b,data,component_type,type_name,count,normalized=False):
    align=(4-len(b)%4)%4;b.extend(b'\0'*align); off=len(b);b.extend(data)
    bvi=len(j.setdefault('bufferViews',[])); j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(data)})
    ai=len(j.setdefault('accessors',[])); x={'bufferView':bvi,'componentType':component_type,'count':count,'type':type_name}
    if normalized:x['normalized']=True
    j['accessors'].append(x);return ai

def pos_world(nodes):
    parent=[-1]*len(nodes)
    for i,n in enumerate(nodes):
        for c in n.get('children',[]): parent[c]=i
    world=[None]*len(nodes)
    def calc(i):
        if world[i] is not None:return world[i]
        local=trs(nodes[i].get('translation',[0,0,0]))
        world[i]=mat_mul(calc(parent[i]),local) if parent[i]>=0 else local
        return world[i]
    for i in range(len(nodes)):calc(i)
    return parent,world

def reparent_functional(nodes):
    by={n.get('name'):i for i,n in enumerate(nodes)}
    needed=['Root','Spine','Spine_01','Spine_02','Chest','Neck','Head','Clavicle_L','Clavicle_R','ArmL','ArmR','Forearm_L','Forearm_R','Hand_L','Hand_R','ThighL','ThighR','ShinL','ShinR','Foot_L','Foot_R','Ankle_L','Ankle_R','Toe_L','Toe_R']
    if not all(n in by for n in needed): raise ValueError('incomplete phase2 skeleton')
    parent,world=pos_world(nodes)
    links={'Spine_01':'Spine','Spine_02':'Spine_01','Chest':'Spine_02','Neck':'Chest','Head':'Neck',
           'Clavicle_L':'Chest','ArmL':'Clavicle_L','Forearm_L':'ArmL','Hand_L':'Forearm_L',
           'Clavicle_R':'Chest','ArmR':'Clavicle_R','Forearm_R':'ArmR','Hand_R':'Forearm_R',
           'Foot_L':'ShinL','Ankle_L':'Foot_L','Toe_L':'Foot_L','Foot_R':'ShinR','Ankle_R':'Foot_R','Toe_R':'Foot_R',
           'Weapon_R':'Hand_R','Weapon_L':'Hand_L','Shield_L':'Hand_L','Back':'Chest','Holster_R':'Root','Holster_L':'Root'}
    for child_name,parent_name in links.items():
        c=by[child_name]; p=by[parent_name]
        old=parent[c]
        if old>=0 and c in nodes[old].get('children',[]): nodes[old]['children'].remove(c)
        nodes[p].setdefault('children',[])
        if c not in nodes[p]['children']:nodes[p]['children'].append(c)
        cp=world[c][12:15]; pp=world[p][12:15]
        nodes[c]['translation']=[cp[i]-pp[i] for i in range(3)]
    return by

def choose_weights(v, original, by, hero, prop):
    # Subdivide each original influence within its own animation chain.
    # This preserves shoulders, armor and the coat during legacy clips.
    x,y,z = v
    side = 'L' if x < 0 else 'R'
    if prop:
        return [(by['Hand_R'], 1.0)]
    def ramp(lo, hi, value):
        t = min(1., max(0., (value-lo)/(hi-lo)))
        return t*t*(3-2*t)
    out = {}
    def add(name, weight):
        if weight > 0:
            out[name] = out.get(name,0) + weight
    def arm(w, side):
        if hero == 'sulfur':
            reach = max(0, z) + max(0, 1.55-y)*.5
        else:
            reach = 1.56-y
        elbow = ramp(.16,.38,reach)
        hand = ramp(.40,.56,reach)
        add('Arm'+side, w*(1-elbow))
        add('Forearm_'+side, w*(elbow-hand))
        add('Hand_'+side, w*hand)
    for name,w in original:
        if w <= 0: continue
        if name.startswith('Arm'):
            arm(w,name[-1])
        elif name.startswith('Shin'):
            foot = ramp(.05,.21,y)
            toe = ramp(.08,.20,z)
            add(name,w*foot)
            add('Foot_'+name[-1],w*(1-foot)*(1-toe))
            add('Toe_'+name[-1],w*(1-foot)*toe)
        elif name == 'Spine':
            if hero == 'sulfur':
                fraction = max(ramp(.15,.23,abs(x)),ramp(.12,.25,z))*ramp(1.09,1.30,y)
                arm(w*fraction,side)
                w *= 1-fraction
            chest = ramp(1.21,1.43,y)
            neck = ramp(1.53,1.66,y)
            add('Spine',w*(1-chest))
            add('Chest',w*(chest-neck))
            add('Neck',w*neck)
        elif name == 'Root' and hero == 'maestro' and z < -.12 and y < .98:
            add('Coat_'+str(min(4,1+int((.98-y)/.16))),w)
        else:
            add(name,w)
    top = sorted(out.items(),key=lambda entry:-entry[1])[:4]
    total = sum(w for _,w in top)
    return [(by[n],w/total) for n,w in top]

def skin_point(p,joints,weights,mats):
    out=[0,0,0]
    for ji,w in zip(joints,weights):
        m=mats[ji]; x,y,z=p
        out[0]+=w*(m[0]*x+m[4]*y+m[8]*z+m[12]);out[1]+=w*(m[1]*x+m[5]*y+m[9]*z+m[13]);out[2]+=w*(m[2]*x+m[6]*y+m[10]*z+m[14])
    return out

def rot_y(deg):
    q=math.radians(deg);c=math.cos(q);s=math.sin(q);return [c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]

def deformation_report(j,b,by,skin_joints,all_pos,all_joints,all_weights):
    _,bind=pos_world(j['nodes']); bind_m=[trs([0,0,0]) for _ in skin_joints]
    for k,node_i in enumerate(skin_joints):
        inv=[1,0,0,0,0,1,0,0,0,0,1,0,-bind[node_i][12],-bind[node_i][13],-bind[node_i][14],1]
        bind_m[k]=mat_mul(bind[node_i],inv)
    ibm_acc=j['skins'][0]['inverseBindMatrices']; stored=read_vec(j,b,ibm_acc,'f',16)
    bind_err=0.0
    for k,node_i in enumerate(skin_joints):
        ident=mat_mul(bind[node_i],stored[k*16:(k+1)*16])
        bind_err=max(bind_err,max(abs(ident[i]-(1 if i in (0,5,10,15) else 0)) for i in range(16)))
    def pose_for(name,deg):
        mats=[trs([0,0,0]) for _ in skin_joints]
        node=by[name]
        local=mat_mul(bind[node],mat_mul(rot_y(deg),inv_translation(bind[node])))
        stack=[node]
        while stack:
            child=stack.pop()
            mats[skin_joints.index(child)]=local
            stack.extend(j['nodes'][child].get('children',[]))
        return mats
    stats={}
    for joint,deg in [('Forearm_L',90),('Forearm_R',90),('ShinL',90),('ShinR',90),('Head',45),('Spine_02',25),('Hand_L',30),('Foot_L',30)]:
        if joint not in by:continue
        mats=pose_for(joint,deg); moved=[]
        for p,js,ws in zip(all_pos,all_joints,all_weights):
            a=skin_point(p,js,ws,mats); moved.append(math.dist(a,p))
        stats[joint]={'movedVertices':sum(v>1e-5 for v in moved),'maxDisplacement':max(moved or [0]),'meanDisplacement':sum(moved)/(len(moved) or 1)}
    # Independent-limb probe: opposite-side vertices must remain stable.
    for side,joint in [('L','Forearm_L'),('R','Forearm_R')]:
        if joint not in by: continue
        mats=pose_for(joint,90); opposite=[]; corresponding=[]
        for p,js,ws in zip(all_pos,all_joints,all_weights):
            moved=math.dist(skin_point(p,js,ws,mats),p)
            if (side=='L' and p[0]>0.04) or (side=='R' and p[0]<-0.04): opposite.append(moved)
            if (side=='L' and p[0]<-0.04) or (side=='R' and p[0]>0.04): corresponding.append(moved)
        stats.setdefault(joint, {})['oppositeSideMaxDisplacement']=max(opposite or [0])
        stats[joint]['correspondingSideMovedVertices']=sum(v>1e-5 for v in corresponding)
    return bind_err,stats

def process(path):
    j,b=read_glb(path); meta=j.get('asset',{}).get('extras',{}).get('phase2_5')
    if meta:
        return {'character':path.stem,'alreadyProcessed':True}
    nodes=j['nodes'];by=reparent_functional(nodes);skin=j['skins'][0]; skin_joints=skin['joints']
    # Reparenting changes the bind hierarchy, so regenerate every inverse bind
    # matrix from the corrected world-space bind transforms.
    _, corrected_world=pos_world(nodes)
    ibm_data=[]
    for node_i in skin_joints: ibm_data.extend(inv_translation(corrected_world[node_i]))
    skin['inverseBindMatrices']=add_accessor(j,b,struct.pack('<'+'f'*len(ibm_data),*ibm_data),5126,'MAT4',len(skin_joints))
    joint_pos={node_i:k for k,node_i in enumerate(skin_joints)}
    counts={n:0 for n in by if by[n] in skin_joints}; maxw={n:0.0 for n in by if by[n] in skin_joints}; sums={n:0.0 for n in by if by[n] in skin_joints}; all_pos=[];all_js=[];all_ws=[];tri=0;vtotal=0
    for mesh in j['meshes']:
        for prim in mesh['primitives']:
            pa=prim['attributes']['POSITION']; pos=read_vec(j,b,pa,'f',3);v=len(pos)//3
            # Use local vertices; bind world is also local because root bind is identity.
            old_j = read_vec(j,b,prim['attributes']['JOINTS_0'],'B',4)
            old_w = read_vec(j,b,prim['attributes']['WEIGHTS_0'],'f',4)
            prop = all(old_j[k]==4 and old_w[k]==1 for k in range(0,len(old_j),4))
            js=[];ws=[]
            for i in range(v):
                p=pos[i*3:i*3+3]; original = [(nodes[skin_joints[old_j[k]]]['name'],old_w[k]) for k in range(i*4,i*4+4)]
                picked=choose_weights(p,original,by,path.stem,prop)
                j4=[q[0] for q in picked];w4=[q[1] for q in picked]
                while len(j4)<4:j4.append(j4[-1]);w4.append(0.0)
                # GLB JOINTS_0 stores skin joint array positions, not node indices.
                j4=[joint_pos[n] for n in j4]
                js.extend(j4);ws.extend(w4);all_pos.append(p);all_js.append(j4);all_ws.append(w4)
                for ji,w in zip(j4,w4):
                    if w>1e-5:
                        name=nodes[skin_joints[ji]].get('name');counts[name]+=1;maxw[name]=max(maxw[name],w);sums[name]+=w
            prim['attributes']['JOINTS_0']=add_accessor(j,b,bytes(js),5121,'VEC4',v)
            prim['attributes']['WEIGHTS_0']=add_accessor(j,b,struct.pack('<'+'f'*len(ws),*ws),5126,'VEC4',v)
            tri+= (j['accessors'][prim['indices']]['count']//3 if 'indices' in prim else v//3);vtotal+=v
    j['buffers'][0]['byteLength']=len(b)
    active=[n for n,c in counts.items() if c]
    bind_err,tests=deformation_report(j,b,by,skin_joints,all_pos,all_js,all_ws)
    report={'character':path.stem,'jointCount':len(skin_joints),'meaningfullyWeightedJointCount':len(active),'weightedVertices':vtotal,'verticesInfluencedByJoint':counts,'maxVertexWeightByJoint':maxw,'meanVertexWeightByJoint':{n:(sums[n]/max(counts[n],1)) for n in counts},'maxBindPoseReconstructionError':bind_err,'deformationTests':tests,'triangles':tri,'glbBytes':0,'note':'Source influences subdivided by chain; separate pistol primitives bound to right hand. Integrated equipment remains approximate.'}
    j.setdefault('asset',{}).setdefault('extras',{})['phase2_5']={'jointCount':len(skin_joints),'meaningfullyWeightedJointCount':len(active),'weightAccessorVersion':1,'activeJoints':active}
    write_glb(path,j,b);report['glbBytes']=path.stat().st_size
    return report

def main():
    root=Path(__file__).resolve().parents[1]; reports=[]
    for stem in HEROES:reports.append(process(root/'assets'/'heroes'/(stem+'.glb')))
    report_path=root/'scripts'/REPORT_NAME
    if any(r.get('alreadyProcessed') for r in reports):
        if not report_path.exists(): raise ValueError('assets already processed but report is missing')
        existing=json.loads(report_path.read_text())
        print('Phase 2.5 assets already processed; GLBs unchanged.')
        for r in existing['heroes']:print(r['character'],r['meaningfullyWeightedJointCount'],r['triangles'],r['glbBytes'])
    else:
        report_path.write_text(json.dumps({'phase':'2.5','heroes':reports},indent=2)+'\n')
        for r in reports:print(r['character'],r['meaningfullyWeightedJointCount'],r['triangles'],r['glbBytes'])
if __name__=='__main__':main()
