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
    const animator = new SkeletonAnimator(asset);
    for (const role of ['idle','run','jump','dash','shoot','melee']) {
      assert.ok(asset.clipList.some(c => c.name === role),role);
      animator.evaluate(.04,role);
      assert.ok(animator.jointRows.length && animator.jointRows.every(Number.isFinite));
    }
  });
}
