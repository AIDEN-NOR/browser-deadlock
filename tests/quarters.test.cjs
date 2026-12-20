const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const scope={window:{},atob};
for(const name of ['environment','avenue-meshes','quarters','avenue'])
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+name+'.js'),'utf8'),scope);
const {Quarters:q,Avenue:a}=scope.window.CAVisuals;
test('four side streets use free, sorted building bays and valid static meshes',()=>{
  assert.equal(new Set(a.openings.map(c=>c.z)).size,8);
  assert.ok(a.openings.every((c,i)=>!i||c.z>a.openings[i-1].z));
  const chunks=q.build({createBatchMesh(pos,nor,col,mat,idx){
    assert.ok(pos.every(Number.isFinite)&&nor.every(Number.isFinite));
    assert.ok(idx.length>0&&idx.every(i=>i<pos.length/3 && i<65536));
    return {};
  }});
  assert.equal(chunks.length,4);
});
test('both paths return to the street, walls stop the camera, shots cross entrances',()=>{
  for(const {side,z} of q.blocks){
    for(const d of [-2.4,2.4]){
      const p={x:side*11,z:z+d};
      for(let i=0;i<100;i++){p.x+=side*.28;a.constrain(p);}
      assert.equal(p.x*side,34.2);
      const eye=[side*39,2,z+d];a.clipCamera(p,eye);
      assert.ok(eye[0]*side<35 && eye[0]*side>=34.2);
      for(let i=0;i<85;i++){p.x-=side*.28;a.constrain(p);}
      assert.ok(Math.abs(p.x)<11.4);
      const hit=q.wallHit({ox:0,oy:1,oz:z+d,dx:side,dy:0,dz:0},60);
      assert.equal(hit.t,35);
    }
    const p={x:side*25,z};a.constrain(p);assert.ok(Math.abs(p.x)<24);
  }
});
