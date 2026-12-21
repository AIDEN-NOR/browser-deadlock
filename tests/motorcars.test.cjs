const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const scope=vm.createContext({window:{}});
for(const f of ['environment','motorcars','living-city/civilians'])
  vm.runInContext(fs.readFileSync('visuals/'+f+'.js','utf8'),scope);
const V=scope.window.CAVisuals;
const renderer={
  createBatchMesh(pos,nor,col,mat,idx){
    const count=pos.length/3;
    assert.ok(count>0 && count<65536);
    assert.ok(idx.every(i=>i>=0 && i<count));
    for(const a of [pos,nor,col,mat])assert.ok(a.every(Number.isFinite));
    return {count};
  }
};
for(const kind of ['sedan','coupe','taxi','tram','truck','van']){
  test(kind+' has valid full and reduced single-batch models',()=>{
    const counts=[true,false].map(detail=>{
      const b=new V.MeshBatch();
      V.bakeMotorcar(b,kind,[.3,.1,.1],.9,kind==='tram'?4.3:2,detail);
      const meshes=b.finish(renderer);
      assert.equal(meshes.length,1);
      return meshes[0].count;
    });
    assert.ok(counts[0]>counts[1]);
  });
}
test('traffic shares and releases meshes',()=>{
  let draws=0,released=0;
  const r={...renderer,drawBatchMesh(){draws++},deleteBatchMesh(){released++}};
  const population=new scope.window.CALivingCity.LivingCivilians();
  for(let i=0;i<5;i++)population.drawCar(r,{kind:'sedan',x:i,z:10,col:[1,0,0]},0,true);
  assert.equal(draws,5);
  assert.equal(population.fleet.size,1);
  population.dispose();
  assert.equal(released,1);
});
