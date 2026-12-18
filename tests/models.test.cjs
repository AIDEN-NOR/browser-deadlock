const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scope = {window: {}, TextDecoder, ArrayBuffer};
vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/gltf-loader.js'),'utf8'), scope);
const {parseGLB, SkeletonAnimator} = scope.window.CursedAppleGLTF;

for (const name of ['maestro','sulfur','cobb','sentinel','marshal']) {
  test(name + ' loads and animates all gameplay poses', async () => {
    const folder = ['sentinel','marshal'].includes(name) ? 'creeps' : 'heroes';
    const file = fs.readFileSync(require.resolve('../assets/'+folder+'/'+name+'.glb'));
    const asset = await parseGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),2);
    assert.ok(asset.skin);
    assert.ok(asset.skin.joints.length <= 64);
    assert.ok(asset.skin.joints.length >= (['sentinel','marshal'].includes(name) ? 1 : 35));
    assert.equal(new Set(asset.skin.joints).size, asset.skin.joints.length);
    for (const m of asset.skin.ibm) assert.ok(Number.isFinite(m));
    for (const prim of asset.primitives) {
      if (!prim.weights) continue;
      for (let i = 0; i < prim.weights.length; i += 4) {
        const sum = prim.weights[i] + prim.weights[i + 1] + prim.weights[i + 2] + prim.weights[i + 3];
        assert.ok(Math.abs(sum - 1) < 1e-4);
        for (let k = 0; k < 4; k++) assert.ok(prim.joints[i + k] < asset.skin.joints.length);
      }
    }
    if (!['sentinel','marshal'].includes(name)) {
      for (const socket of ['Weapon_R','Weapon_L','Shield_L','Back','Holster_R','Holster_L','HeadAccessory']) assert.ok(Number.isInteger(asset.sockets[socket]), socket);
    }
    const animator = new SkeletonAnimator(asset);
    for (const role of ['idle','run','jump','dash','shoot','melee']) {
      assert.ok(asset.clipList.some(c => c.name === role),role);
      animator.evaluate(.04,role);
      assert.ok(animator.jointRows.length && animator.jointRows.every(Number.isFinite));
    }
  });
}


// Use the same joint matrices as the renderer, including inherited rotations.
function probe(asset, name, degrees) {
  const node = asset.nodes.find(n => n.name === name);
  const rest = node.r.slice();
  const angle = degrees * Math.PI / 360;
  node.r.set([Math.sin(angle), 0, 0, Math.cos(angle)]);
  const animator = new SkeletonAnimator(asset);
  animator.evaluate(0);
  node.r.set(rest);
  let moved = 0, opposite = 0, torso = 0, samples = 0, max = 0;
  for (const {pos,joints,weights,vCount} of asset.primitives) {
    for (let i=0; i<vCount; i++) {
      const [x,y,z] = pos.subarray(3*i,3*i+3);
      const q = [0,0,0], rows = animator.jointRows;
      for (let k=4*i; k<4*i+4; k++) {
        for (let r=0; r<3; r++) {
          const o = 12*joints[k]+4*r;
          q[r] += weights[k]*(rows[o]*x+rows[o+1]*y+rows[o+2]*z+rows[o+3]);
        }
      }
      const d = Math.hypot(q[0]-x,q[1]-y,q[2]-z);
      max = Math.max(max,d);
      if (d>1e-4) moved++;
      if ((name.endsWith('L') && x>.04) || (name.endsWith('R') && x<-.04))
        opposite = Math.max(opposite,d);
      if (Math.abs(x)<.13 && y>1.12 && y<1.38 && z<.1) {
        samples++;
        torso = Math.max(torso,d);
      }
    }
  }
  return {moved,opposite,torso,samples,max};
}

for (const name of ['maestro','sulfur','cobb']) {
  test(name + ' reconstructs bind pose and isolates articulated limbs', async () => {
    const file = fs.readFileSync(require.resolve('../assets/heroes/'+name+'.glb'));
    const asset = await parseGLB(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),2);
    asset.clips = {}; // isolate the requested joint from idle animation
    assert.ok(probe(asset,'Root',0).max < 1e-5);
    for (const side of ['L','R']) {
      for (const joint of ['Arm','Forearm_','Hand_','Shin','Foot_']) {
        const id = joint+side;
        const p = probe(asset,id, joint==='Hand_' ? 30 : 90);
        assert.ok(p.moved>10 && p.max>.005,id);
        assert.ok(p.opposite<1e-5,id+' moves opposite side');
        assert.ok(p.samples>0 && p.torso<1e-5,id+' moves torso');
      }
    }
  });
}
