import struct,json,math,glob,collections,sys
def read(p):
    d=open(p,'rb').read();off=12;j=None;b=None
    while off<len(d):
        n,t=struct.unpack_from('<II',d,off);off+=8;c=d[off:off+n];off+=n
        if t==0x4e4f534a:j=json.loads(c.decode())
        elif t==0x004e4942:b=bytearray(c)
    return j,b
def write(p,j,b):
    jb=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();jb+=b' '*((4-len(jb)%4)%4)
    b=bytes(b)+b'\0'*((4-len(b)%4)%4)
    out=struct.pack('<III',0x46546C67,2,12+8+len(jb)+8+len(b))
    out+=struct.pack('<II',len(jb),0x4E4F534A)+jb+struct.pack('<II',len(b),0x004E4942)+b
    p.write_bytes(out)
def accd(j,b,idx):
    a=j['accessors'][idx];bv=j['bufferViews'][a['bufferView']];return a,bv.get('byteOffset',0)+a.get('byteOffset',0)
def getverts(j,b):
    out=[]
    for m in j['meshes']:
        for pr in m['primitives']:
            A=pr['attributes']
            if 'POSITION' not in A:continue
            pa,po=accd(j,b,A['POSITION']);pos=struct.unpack_from('<'+'f'*(pa['count']*3),b,po)
            J=W=None
            if 'JOINTS_0' in A:
                ja,jo=accd(j,b,A['JOINTS_0']);ct=ja['componentType'];fmt='<'+('B' if ct==5121 else 'H' if ct==5123 else 'I')*(ja['count']*4)
                J=struct.unpack_from(fmt,b,jo);wa,wo=accd(j,b,A['WEIGHTS_0']);W=struct.unpack_from('<'+'f'*(wa['count']*4),b,wo)
            out.append((pos,J,W,pa['count']))
    return out
def wpos(nodes,parent,i,memo):
    if i in memo:return memo[i]
    t=nodes[i].get('translation') or [0,0,0]
    w=[t[0]+q for q in [0,0,0]]
    if i in parent:
        pw=wpos(nodes,parent,parent[i],memo);w=[pw[0]+t[0],pw[1]+t[1],pw[2]+t[2]]
    memo[i]=w;return w
def skinned_rest(j,b):
    """skin all verts at rest -> returns list of (pos arrays)."""
    nodes=j['nodes'];names=[n.get('name') for n in nodes];parent={}
    for k,n in enumerate(nodes):
        for c in n.get('children',[]):parent[c]=k
    skin=j['skins'][0];joints=skin['joints']
    ia,io=accd(j,b,skin['inverseBindMatrices']);IBM=struct.unpack_from('<'+'f'*(ia['count']*16),b,io)
    memo={};res=[]
    for pos,J,W,cnt in getverts(j,b):
        if J is None:res.append(pos);continue
        o=[]
        for i in range(cnt):
            x,y,z=pos[i*3],pos[i*3+1],pos[i*3+2];ax=ay=az=0.0
            for k in range(4):
                w=W[i*4+k]
                if w<=0:continue
                ji=joints[J[i*4+k]];wp=wpos(nodes,parent,ji,memo)
                b16=IBM[(J[i*4+k])*16:(J[i*4+k])*16+16]
                tx=wp[0]+b16[12];ty=wp[1]+b16[13];tz=wp[2]+b16[14]
                ax+=w*(x+tx);ay+=w*(y+ty);az+=w*(z+tz)
            o.extend([ax,ay,az])
        res.append(o)
    return res

if __name__=='__main__':
    for name in ['maestro','sulfur','cobb']:
        p='assets/heroes/%s.glb'%name
        j,b=read(p);nodes=j['nodes'];names=[n.get('name') for n in nodes]
        parent={}
        for k,n in enumerate(nodes):
            for c in n.get('children',[]):parent[c]=k
        skin=j['skins'][0];joints=skin['joints'];nameByIdx=names
        # dominant-joint vertex clusters (rest skin, clips ignored since 0 rotation on target bones)
        memo={}
        cl=collections.defaultdict(list)
        for pos,J,W,cnt in getverts(j,b):
            if J is None:continue
            for i in range(cnt):
                best=0;bj=0
                for k in range(4):
                    if W[i*4+k]>best:best=W[i*4+k];bj=J[i*4+k]
                if best<0.6:continue
                nm=nameByIdx[joints[bj]]
                cl[nm].append((pos[i*3],pos[i*3+1],pos[i*3+2]))
        def centroid(nm):
            v=cl.get(nm);
            if not v:return None
            sx=sy=sz=0
            for a in v:sx+=a[0];sy+=a[1];sz+=a[2]
            n=len(v);return [sx/n,sy/n,sz/n]
        # Estimate joint = near parent boundary: for Forearm use nearest-to-Arm centroid verts; for Hand nearest-to-Forearm.
        def joint_est(child,par):
            c=cl.get(child);pc=cl.get(par)
            if not c or not pc:return None
            px=sum(a[0] for a in pc)/len(pc);py=sum(a[1] for a in pc)/len(pc);pz=sum(a[2] for a in pc)/len(pc)
            d2=lambda a:(a[0]-px)**2+(a[1]-py)**2+(a[2]-pz)**2
            s=sorted(c,key=d2);k=max(8,int(len(s)*0.3))
            sx=sum(a[0] for a in s[:k])/k;sy=sum(a[1] for a in s[:k])/k;sz=sum(a[2] for a in s[:k])/k
            return [sx,sy,sz]
        # only move Forearm_* and Hand_* (zero baked rotation in all clips -> appearance-safe)
        moves={}
        for side,up,fo,ha in [('L','ArmL','Forearm_L','Hand_L'),('R','ArmR','Forearm_R','Hand_R')]:
            fe=joint_est(fo,up); he=joint_est(ha,fo)
            if fe: moves[fo]=fe
            if he: moves[ha]=he
        # Apply as world positions -> convert to local (parent-relative); rotations identity
        changed=[]
        for nm,targetW in moves.items():
            i=names.index(nm);pi=parent[i]
            pw=wpos(nodes,parent,pi,memo)
            newt=[targetW[0]-pw[0],targetW[1]-pw[1],targetW[2]-pw[2]]
            nodes[i]['translation']=[round(x,5) for x in newt]
            changed.append((nm,[round(x,3) for x in (nodes[i]['translation'])]))
        # recompute IBMs from new world positions
        memo2={}
        ibm=[]
        for node_i in joints:
            w=wpos(nodes,parent,node_i,memo2)
            ibm+=[1,0,0,0,0,1,0,0,0,0,1,0,-w[0],-w[1],-w[2],1]
        raw=struct.pack('<'+'f'*len(ibm),*ibm)
        align=(4-len(b)%4)%4;b.extend(b'\0'*align);off=len(b);b.extend(raw)
        bvi=len(j['bufferViews']);j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(raw)})
        ai=len(j['accessors']);j['accessors'].append({'bufferView':bvi,'componentType':5126,'count':len(joints),'type':'MAT4'})
        skin['inverseBindMatrices']=ai
        j['buffers'][0]['byteLength']=len(b)
        j.setdefault('asset',{}).setdefault('extras',{})['phase7D_pivotFix']={'moved':[m[0] for m in changed]}
        from pathlib import Path
        write(Path(p),j,b)
        print(name,'moved:',changed)
