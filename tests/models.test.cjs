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
