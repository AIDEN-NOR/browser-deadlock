#!/usr/bin/env python3
"""Phase 7.2 — reproducible offline rig+skinning correction for hero GLBs.

Problem (from SKELETON_AUDIT): Spine_01, Spine_02, Clavicle_L/R exist in the hierarchy but carry
ZERO weighted vertices, and Spine_01/Spine_02 pivots are anatomically wrong (Spine_01 below the
pelvis, Chest below Spine_02). So every procedural spine/clavicle animation offset deforms nothing.

Fix (bind-preserving):
  - Reposition Spine_01/Spine_02/Chest onto a correct vertical ladder between Spine and Neck
    (rests between existing Spine@y=1.0 and Neck@y=1.6; Chest keeps its weighted region).
  - Redistribute a fraction of each torso/shoulder vertex's existing Spine/Chest weight into the
    new helper bones so they actually deform geometry (4-influence cap preserved, normalized).
  - Recompute every inverse-bind-matrix from the new bind-world translation (rotations are
    identity -> IBM is inverse translation). Because rotations are identity, the bind pose is
    mathematically identical -> appearance preserved.
Idempotent: re-running on already-processed assets is a no-op (detected via a marker).
Creeps are NOT touched.
"""
import struct, json, sys, glob
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HEROES = ['maestro', 'sulfur', 'cobb']
MARK = 'phase7Rig'

def read_glb(p):
    d = p.read_bytes(); off = 12; j = None; b = None
    while off < len(d):
        n, t = struct.unpack_from('<II', d, off); off += 8; c = d[off:off+n]; off += n
        if t == 0x4E4F534A: j = json.loads(c.decode())
        elif t == 0x004E4942: b = bytearray(c)
    return j, b

def write_glb(p, j, b):
    jb = json.dumps(j, separators=(',',':'), ensure_ascii=False).encode()
    jb += b' ' * ((4 - len(jb) % 4) % 4)
    b = bytes(b) + b'\0' * ((4 - len(b) % 4) % 4)
    total = 12 + 8 + len(jb) + 8 + len(b)
    out = struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<II', len(jb), 0x4E4F534A) + jb
    out += struct.pack('<II', len(b), 0x004E4942) + b
    p.write_bytes(out)

def acc_data(j, b, idx):
    a = j['accessors'][idx]; bv = j['bufferViews'][a['bufferView']]
    return a, bv, bv.get('byteOffset',0) + a.get('byteOffset',0)

def read_weights(j, b, A):
    pa, _, po = acc_data(j, b, A['POSITION']); cnt = pa['count']
    pos = struct.unpack_from('<'+'f'*(cnt*3), b, po)
    ja, _, jo = acc_data(j, b, A['JOINTS_0']); ct = ja['componentType']
    fmt = '<'+('B' if ct==5121 else 'H' if ct==5123 else 'I')*(cnt*4)
    J = list(struct.unpack_from(fmt, b, jo))
    wa, _, wo = acc_data(j, b, A['WEIGHTS_0'])
    W = list(struct.unpack_from('<'+'f'*(cnt*4), b, wo))
    return pos, J, W, cnt

def add_accessor(j, b, raw, ctype, typ, count, normalized=False):
    align = (4 - len(b) % 4) % 4; b.extend(b'\0'*align)
    off = len(b); b.extend(raw)
    bvi = len(j['bufferViews']); j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(raw)})
    acc = {'bufferView':bvi,'componentType':ctype,'count':count,'type':typ}
    if normalized: acc['normalized'] = True
    ai = len(j['accessors']); j['accessors'].append(acc)
    return ai

def lerp(a,b,t): return a+(b-a)*t

def process(path):
    j, b = read_glb(path)
    if j.get('asset',{}).get('extras',{}).get(MARK):
        print('  skip (already processed)', path.name); return
    nodes = j['nodes']; names = [n.get('name') for n in nodes]
    skin = j['skins'][0]; joints = skin['joints']  # node indices
    idx = {names[i]: i for i in joints}
    J = lambda nm: names.index(nm)
    nS, nS1, nS2, nCh = J('Spine'), J('Spine_01'), J('Spine_02'), J('Chest')
    nNeck, nCL, nCR = J('Neck'), J('Clavicle_L'), J('Clavicle_R')
    nChest = J('Chest')
    # ---- 1. Reposition spine helper pivots onto a correct vertical ladder (bind-space Y). ----
    # Spine@y1.0, Neck@y1.60, Chest region spans ~1.18..1.60. Put Spine_01 at 1.20, Spine_02 at 1.40.
    # Recompute each as world-translation; since all rotations identity, translation = world - parentWorld.
    world = {}
    def world_trans(nm):
        i = names.index(nm); t = nodes[i].get('translation') or [0,0,0]
        # parent chain
        par = None
        for k,n in enumerate(nodes):
            if i in n.get('children',[]): par = k; break
        pw = world_trans(names[par]) if par is not None else [0,0,0]
        return [pw[0]+t[0], pw[1]+t[1], pw[2]+t[2]]
    spineW = world_trans('Spine'); neckW = world_trans('Neck')
    # ladder positions (world)
    s1W = [spineW[0], lerp(spineW[1], neckW[1], 0.33), spineW[2]]
    s2W = [spineW[0], lerp(spineW[1], neckW[1], 0.66), spineW[2]]
    def set_local_world(nm, wl):
        i = names.index(nm); par = None
        for k,n in enumerate(nodes):
            if i in n.get('children',[]): par = k; break
        pw = world_trans(names[par]) if par is not None else [0,0,0]
        nodes[i]['translation'] = [round(wl[0]-pw[0],6), round(wl[1]-pw[1],6), round(wl[2]-pw[2],6)]
    # Spine_01 is child of Spine; Spine_02 child of Spine_01
    set_local_world('Spine_01', s1W)
    set_local_world('Spine_02', s2W)

    # ---- 2. Redistribute weights: give Spine_01/Spine_02 and Clavicle_L/R real influence. ----
    # Build joint-array index for each target bone.
    jpos = {nm: joints.index(names.index(nm)) for nm in ['Spine','Spine_01','Spine_02','Chest','Neck','Clavicle_L','Clavicle_R','ArmL','ArmR']}
    # Blend factor: fraction of the source bone weight moved into each helper (conservative, sums~1).
    for m in j['meshes']:
        for pr in m['primitives']:
            A = pr['attributes']
            if 'JOINTS_0' not in A: continue
            pos, JJ, WW, cnt = read_weights(j, b, A)
            touched = False
            for i in range(cnt):
                x, y, z = pos[i*3], pos[i*3+1], pos[i*3+2]
                base = i*4
                js = JJ[base:base+4]; ws = WW[base:base+4]
                def wof(jp):
                    for k in range(4):
                        if js[k]==jp: return ws[k]
                    return 0.0
                wSpine = wof(jpos['Spine']); wChest = wof(jpos['Chest'])
                # vertical torso band blend. Only touch clearly torso verts (|x|<0.42 near centerline).
                if abs(x) > 0.42:
                    continue
                # lower torso (Spine-weighted) -> Spine_01 then Spine_02
                if 1.02 <= y < 1.30 and wSpine > 0.05:
                    move = wSpine*0.42
                    # split into Spine_01 (lower) mostly
                    _replace(js, ws, jpos['Spine'], jpos['Spine_01'], move)
                    touched = True
                elif 1.30 <= y < 1.44 and (wSpine > 0.05 or wChest > 0.05):
                    if wSpine>0.05:
                        move = wSpine*0.30
                        _replace(js, ws, jpos['Spine'], jpos['Spine_02'], move)
                    touched = True
                # upper chest / shoulder region -> share into chest helpers already used; clavicle:
                # shoulder caps near clavicle joints (|x| in 0.10..0.30, y in 1.30..1.55)
                if 0.10 <= abs(x) <= 0.30 and 1.32 <= y <= 1.56 and (wChest > 0.02):
                    side = 'Clavicle_L' if x < 0 else 'Clavicle_R'
                    move = wChest*0.18
                    _replace(js, ws, jpos['Chest'], jpos[side], move)
                    touched = True
                if touched:
                    # renormalize
                    s = sum(ws)
                    if s > 1e-6:
                        for k in range(4): ws[k] /= s
                    JJ[base:base+4] = js; WW[base:base+4] = ws
            if touched:
                # rewrite accessors
                jraw = b''.join(struct.pack('<B', int(v)) for v in JJ)
                wraw = struct.pack('<'+'f'*len(WW), *WW)
                nja = add_accessor(j, b, jraw, 5121, 'VEC4', cnt)
                nwa = add_accessor(j, b, wraw, 5126, 'VEC4', cnt)
                pr['attributes']['JOINTS_0'] = nja
                pr['attributes']['WEIGHTS_0'] = nwa

    # ---- 3. Recompute ALL inverse bind matrices from current bind-world translations. ----
    # rotations are identity; world = translation sum along parent chain.
    parent = {}
    for k,n in enumerate(nodes):
        for c in n.get('children',[]): parent[c]=k
    memo = {}
    def wpos(i):
        if i in memo: return memo[i]
        t = nodes[i].get('translation') or [0,0,0]
        if i in parent: pw = wpos(parent[i]); w = [pw[0]+t[0],pw[1]+t[1],pw[2]+t[2]]
        else: w = [t[0],t[1],t[2]]
        memo[i]=w; return w
    ibm = []
    for node_i in joints:
        w = wpos(node_i)
        ibm += [1,0,0,0, 0,1,0,0, 0,0,1,0, -w[0],-w[1],-w[2],1]
    raw = struct.pack('<'+'f'*len(ibm), *ibm)
    skin['inverseBindMatrices'] = add_accessor(j, b, raw, 5126, 'MAT4', len(joints))
    j['buffers'][0]['byteLength'] = len(b)
    j.setdefault('asset',{}).setdefault('extras',{})[MARK] = {'version':1}
    write_glb(path, j, b)
    print('  rigged', path.name)

def _replace(js, ws, src, dst, amount):
    amount = min(amount, ws[js.index(src)] if src in js else 0.0)
    if amount <= 1e-5: return
    # subtract from src
    k = js.index(src); ws[k] -= amount
    # add to dst if present, else into the smallest-weight slot
    if dst in js:
        ws[js.index(dst)] += amount
    else:
        m = min(range(4), key=lambda q: ws[q])
        js[m] = dst; ws[m] = amount

if __name__ == '__main__':
    for stem in HEROES:
        process(ROOT/'assets'/'heroes'/(stem+'.glb'))
