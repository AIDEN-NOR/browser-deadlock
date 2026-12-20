const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const scope={window:{},atob};
for(const name of ['environment','avenue-meshes','quarters','cellars','avenue'])
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+name+'.js'),'utf8'),scope);
const {Cellars:t,Quarters:q,Avenue:a}=scope.window.CAVisuals;
test('two galleries render finite meshes with valid indices',()=>{
  const meshes=t.build({createBatchMesh(pos,nor,col,mat,idx){
    assert.ok(pos.every(Number.isFinite)&&nor.every(Number.isFinite));
    assert.ok(idx.length>0&&idx.every(i=>i<pos.length/3 && i<65536));
    return {};
  }});
  assert.equal(meshes.length,2);
});
test('stairs work both ways, walls keep dashes in the passage',()=>{
  for(const c of t.routes)for(const d of [1,-1]){
    const s=c.side,z=d>0?c.a.z:c.b.z,p={x:s*30,z,yaw:s*Math.PI/2};
    assert.ok(t.direction(p).includes(d>0?c.b.name:c.a.name));
    for(let i=0;i<60;i++){p.x+=s*.25;assert.ok(a.constrain(p));}
    assert.equal(p.x,s*45);assert.equal(t.grade(45),-3.8);
    for(let i=0;i<112;i++){
      p.z+=d*.25;a.constrain(p);
      assert.ok(t.contains(p.x,p.z));
      if(i===50){
        const blocked={...p,x:p.x-s*3.2};
        a.constrain(blocked);assert.equal(blocked.x,s*43.5);
      }
    }
    for(let i=0;i<60;i++){p.x-=s*.25;a.constrain(p);}
    assert.equal(p.x,s*30);assert.equal(p.z,z+d*28);
    assert.ok(!t.contains(p.x,p.z));
  }
});
test('doorways pass shots, basement walls, floors and camera stay bounded',()=>{
  for(const {a:b,side:s} of t.routes){
    const ray={ox:s*31,oy:1,oz:b.z,dx:s,dy:0,dz:0};
    assert.equal(q.wallHit(ray,6),null);
    assert.equal(q.wallHit({...ray,oz:b.z+3},6).t,4);
    const p={x:s*45,y:-3.8,z:b.z+10};
    const eye=[s*39,1,p.z];a.clipCamera(p,eye);
    assert.ok(Math.abs(eye[0])>43 && eye[1]<.7);
    const h=q.wallHit({ox:p.x,oy:-2,oz:p.z,dx:0,dy:-1,dz:0},10);
    assert.equal(h.kind,'ground');assert.equal(h.point[1],-3.8);
  }
});
