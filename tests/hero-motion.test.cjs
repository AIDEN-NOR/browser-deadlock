const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx={window:{}};
for(const name of ['cmu-cycles','hero-motion','locomotion'])
  vm.runInNewContext(fs.readFileSync(require.resolve('../visuals/'+name+'.js'),'utf8'),ctx);
const {HeroMotion:h,CAVisuals:v}=ctx.window;
test('LOD hysteresis, sustained slow frames and recovery',()=>{
  const state={}, near=(d,t)=>h.near(state,[0,1,d],0,0,0,t);
  assert.ok(near(5,0)&&near(6.5,0)&&!near(8,0)&&!near(6.5,0));
  for(let i=1;i<=50;i++)near(4,i*.04);
  assert.ok(!near(4,2));
  for(let i=1;i<=360;i++)near(4,2+i/60);
  assert.ok(near(4,8));
});
test('loop seam and wading clearance',()=>{
  for(const speed of [2.4,8]){
    const a=[],b=[],c=[];
    h.leg(a,-.00001,speed,1,0);h.leg(b,.00001,speed,1,0);h.leg(c,0,speed,1,1);
    assert.ok(Math.abs(a[0]-b[0])<.001 && Math.abs(a[1]-b[1])<.001);
    assert.ok(c[1]>1 && c[0]<-.35);
  }
});
test('eight directions, start, stop, pivot, jump, wade and slide stay finite',()=>{
  for(const id of Object.keys(v.LOCOMOTION_STYLE)){
    const lc=new v.LocomotionController(id);
    for(let i=0;i<720;i++){
      const a=Math.floor(i/90)*Math.PI/4, t=i%90, speed=t<25?2.4:t<65?8:0;
      const input={vf:speed*Math.cos(a),vs:speed*Math.sin(a),yaw:i*.07,vy:50-t,airborne:t>42&&t<58,slide:t===61,landTrigger:t===58};
      const o=lc.update(1/60,input);
      h.apply(lc,o,input,i<360?0:1,1/60);
      assert.ok(Object.values(o).flat().every(Number.isFinite));
    }
  }
});
function read(name) {
  const b=fs.readFileSync(require.resolve('../assets/heroes/'+name+'.glb'));
  return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
}
test('near assets preserve rig, animation names and triangle budget',()=>{
  for(const name of ['maestro','sulfur','cobb','ren']){
    const base=read(name),near=read(name+'.near');
    const rig=g=>g.skins?g.skins[0].joints.map(i=>g.nodes[i].name):g.meshes.map(m=>m.name).sort();
    assert.deepEqual(rig(near),rig(base));
    assert.deepEqual(near.animations?.map(a=>a.name),base.animations?.map(a=>a.name));
    const tris=near.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+near.accessors[p.indices].count/3,0);
    assert.ok(tris>=40000 && tris<=60000);
  }
});
test('quick quarter and half turns transfer support once and twice',()=>{
  for(const angle of [Math.PI/2,Math.PI,-Math.PI/2,-Math.PI]){
    const state={lastHeading:0};
    const first=h.pivotStep(state,angle,.1,true);
    const second=h.pivotStep(state,angle,.22,true);
    assert.ok(Math.abs(first)>.9);
    if(Math.abs(angle)>2)assert.ok(first*second<0);
    else assert.equal(Math.abs(second),0);
    assert.equal(Math.abs(h.pivotStep(state,angle,.03,false)),0);
  }
});
