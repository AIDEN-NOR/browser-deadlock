const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scope = {window:{}, atob};
for (const name of ['environment','avenue-meshes','avenue']) {
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+name+'.js'),'utf8'),scope);
}
const {Avenue} = scope.window.CAVisuals;

test('two termini and four courts fit indexed meshes and the static LOD pipeline',()=>{
  const chunks=Avenue.build({createBatchMesh(pos,nor,col,mat,idx) {
    const n=pos.length/3;
    assert.ok(n>0 && n<65536);
    assert.ok(idx.every(i=>i>=0 && i<n));
    assert.equal(nor.length,n*3);
    assert.equal(col.length,n*4);
    assert.equal(mat.length,n*2);
    assert.ok(pos.every(Number.isFinite) && nor.every(Number.isFinite));
    return {count:idx.length};
  }});
  assert.equal(chunks.length,6);
  assert.ok(chunks.every(c=>c.meshes.length===1 && c.meshes[0].count>0));
});
test('courts stop at the back wall and leave the central lane open',()=>{
  assert.equal(Avenue.courts.length,4);
  for(const {side,z} of Avenue.courts){
    const p={x:side*22,z};
    assert.ok(Avenue.constrain(p));
    assert.equal(p.x,side*21.65);
    const eye=[side*26,2,z+2];
    Avenue.clipCamera(p,eye);
    assert.ok(Math.abs(eye[0])<22.2);
    p.z+=5;
    Avenue.constrain(p);
    assert.ok(Math.abs(p.z-z)<5);
    assert.equal(Avenue.constrain({x:side*11,z}),false);
    assert.equal(Avenue.constrain({x:side*11.5,z:z+8}),false);
  }
});
