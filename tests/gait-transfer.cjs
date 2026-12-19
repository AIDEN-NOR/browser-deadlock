const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
global.window={};
require('../visuals/locomotion.js');
require('../visuals/gltf-loader.js');
const {LocomotionController}=window.CAVisuals;
for(const [id,file] of Object.entries({maestro_noir:'maestro',sister_sulfur:'sulfur',cobb_the_drowning:'cobb'})){
  test(id+' heel lift drives a weighted toe on each boot',async()=>{
    const b=fs.readFileSync(__dirname+'/../assets/heroes/'+file+'.glb');
    const a=await window.CursedAppleGLTF.parseGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
    const gait=new LocomotionController(id);
    const peaks={L:0,R:0};
    for(let i=0;i<180;i++){
      const pose=gait.update(1/60,{vf:8,vs:0});
      for(const side of ['L','R']){
        const h=gait['heel'+side];
        if(h>0) assert.ok(pose['Toe_'+side][0]<0);
        peaks[side]=Math.max(peaks[side],h);
      }
    }
    for(const side of ['L','R']){
      assert.ok(peaks[side]>.02 && peaks[side]<.07);
      const idx=a.skin.joints.findIndex(n=>a.nodes[n].name==='Toe_'+side);
      assert.ok(a.primitives.some(p=>p.joints.some((j,k)=>j===idx && p.weights[k]>.7)));
    }
    gait.update(1/60,{vf:8,airborne:true});
    assert.equal(gait.heelL+gait.heelR,0);
  });
  for(const axis of ['vf','vs'])test(id+' turn inertia '+axis+' at 30/60/120 FPS',()=>{
    const values=[30,60,120].map(fps=>{
      const gait=new LocomotionController(id);
      function tick(v,n){for(let i=0;i<n;i++)gait.update(1/fps,{[axis]:v});}
      tick(8,fps); tick(-8,fps/10);
      assert.ok(gait.reversalK>0);
      const carry=axis==='vf'?gait.momentum.z:-gait.momentum.x;
      assert.ok(carry>.2 && carry<=1);
      tick(0,fps*2);
      assert.ok(gait.momentum.brace<.001);
      return carry;
    });
    assert.ok(Math.max(...values)-Math.min(...values)<.01);
  });
}
