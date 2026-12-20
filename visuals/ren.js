// Ren — rigid lamellar pieces share a rest pose in game coordinates.
// Animate around anatomical pivots so plates and blade never stretch.
(() => {
  const ID='ren', PI=Math.PI, {sin,cos}=Math;
  const models=new WeakMap();
  const locos=new WeakMap();
  async function load(r,detail=false) {
    const response=await fetch(detail?'assets/heroes/ren.near.glb?v=112':'assets/heroes/ren.glb?v=102');
    if(!response.ok) throw Error(response.statusText);
    const asset=await window.CursedAppleGLTF.parseGLB(await response.arrayBuffer());
    const parts={};
    for(const p of asset.primitives) {
      const b=parts[p.meshName] ||= {v:[],n:[],c:[],m:[],i:[]};
      const off=b.v.length/3, [red,g,blue]=p.baseColorFactor;
      for(let j=0;j<p.vCount;j++){
        const shade = 1 - .34*(p.cavity?.[j] || 0);
        b.c.push(red*shade,g*shade,blue*shade,red>.95 ? 0.86:g>.85 ? 0.4:red>.8 ? 0.14:0);
        b.m.push(p.metallicFactor,p.roughnessFactor);
      }
      b.v.push(...p.pos); b.n.push(...p.norm);
      for(const i of p.indices)b.i.push(i+off);
    }
    for(const [k,b] of Object.entries(parts)) parts[k]=r.createBatchMesh(b.v,b.n,b.c,b.m,b.i);
    parts.transforms=Array.from({length:22},()=>new Float32Array(16));
    return parts;
  }
  function prefetch(main) {
    if (!main || models.has(main)) return;
    models.set(main, null);
    load(main).then(m => {
      models.set(main, m);
      if (!m.requested) {
        m.requested = true;
        load(main, true).then(d => { m.detail = d; }).catch(() => {});
      }
    }).catch(e => console.warn('Ren GLB', e));
  }
  function draw(r,g,x,y,z,yaw) {
    const main=g.renderer;
    if(!models.has(main)) prefetch(main);
    const base=models.get(main);
    if(!base)return false;
    const close=window.HeroMotion?.near(base,main.camPos,x,y,z,g.time);
    if(close && !base.requested){
      base.requested=true;
      load(main,true).then(m=>base.detail=m).catch(e=>console.warn('Ren detail',e));
    }
    const parts=(close && base.detail)||base;
    const p=g.player,t=g.time, zip=p.onZipline, slide=p.slideTimer>0;
    const dt=Math.max(0,Math.min(.08,t-(p.renTime??t)));
    p.renTime=t;
    const speed=Math.hypot(p.vx,p.vz), run=zip||slide?0:Math.min(1,speed/7);
    const dirSign=(p.vz*cos(yaw)+p.vx*sin(yaw))<0?-1:1;
    const strafe=(p.vx*cos(yaw)-p.vz*sin(yaw))/Math.max(speed,1);
    // Phase 11: distance-driven gait via RenLocomotion (no slide, smooth reverse, landing absorption).
    const L=(locos.get(p)||(locos.set(p,new window.CAVisuals.RenLocomotion()),locos.get(p)));
    const floor=g.interiors?.getGroundHeight(x,z,y) ?? 0;
    const airAmt=zip||slide?0:Math.min(1,Math.max(Math.abs(p.vy)/4,(y-floor)*4));
    const L0=L.update(dt,{speed,run,zip,slide,air:zip?0:airAmt,vy:p.vy,yaw,dirSign});
    const pivot=window.HeroMotion?.pivotStep(L,yaw,dt,!zip&&!slide&&!airAmt&&speed<.6)||0;
    const dir=L0.dir, cycle=L0.phase;
    const action=p.renAction, u=action?Math.min(1,Math.max(0,(t-action.time)/action.life)):1;
    const weight=sin(PI*u), spin=action?.key==='R'?2*PI*u*u*(3-2*u):0;
    const guard=action?.key==='E'?weight:0;
    const swing=weight-guard, cut=(action?.side||1)*swing*Math.sin((u-.38)*PI*1.7);
    const air=airAmt;
    const bow=p.gesture?sin(PI*Math.min(1,(t-p.gesture.start)/2.35))**2:0;
    // Settle into a measured blade salute and follow the edge with the eyes.
    const salute=window.CAVisuals.HeroGestures?.rest?.(g,u<1 || air>.02) || 0;
    const inertia=p.renMomentum ||= new window.CAVisuals.GaitMomentum();
    inertia.update(dt,strafe*run,(p.vz*cos(yaw)+p.vx*sin(yaw))/7,.92,!zip&&!slide&&!air&&p.hp>0);
    const shift=-.033*cos(cycle)*dir*run*(1-air)+.029*inertia.x;
    const lift=zip ? 0.12:slide?-.47
      :Math.abs(cos(cycle))*.083*run-.048*run-.068*weight
      -L0.crouch-L0.landDrop;
    const M=window.CursedApple3D, unit=[1,1,1];
    let next=0;
    const root=parts.transforms[next++];
    M.mat4TRS(root,[x+shift*cos(yaw),y+lift-.029*inertia.brace,z-shift*sin(yaw)],0,yaw+spin,0,unit);
    function joint(name,parent,a,b,c,rx,ry=0,rz=0){
      const out=parts.transforms[next++];
      M.mat4TRS(out,[a,b,c],rx,ry,rz,unit);
      for(let i=0;i<3;i++)out[12+i]-=a*out[i]+b*out[i+4]+c*out[i+8];
      M.mat4Mul(out,parent,out);
      r.drawBatchMesh(parts[name],out,null,13);
      return out;
    }
    const stance=zip||slide?0:1-run;
    const twist=-.29*stance+.17*run*sin(cycle)+.66*cut+.08*sin(t*1.8);
    const chest=joint('chest',root,0,1.04,0,.45*bow+.064*inertia.z+.19*run+.11*swing+.025*sin(3*t)-.22*slide+.12*salute,twist-.19*salute,-.08*inertia.x);
    joint('helm',chest,0,1.6,0,bow*.2-.14*run+.026*cos(t*2),-.78*twist-.33*salute);
    for(const s of [-1,1]){
      const L=s<0?'R':'L', step=sin(cycle)*s*run;
      const turnLift=(s>0?L0.turnLiftL:L0.turnLiftR)+.17*Math.max(0,s*pivot);
      let bend=zip ? 0.85+s*.34:slide ? 0.38
        :air*(.71+s*.31)+run*(.31+.82*Math.max(0,s*cos(cycle)*dir))+.14*weight
        +L0.landBend*(s*cos(cycle)*dir>0?1.15:0.85);
      let thigh=zip?-.42:slide?-1.27:-.28*air-.67*step*(1-.65*Math.abs(strafe))-.49*bend-turnLift*1.4;
      bend+=.32*Math.max(0,s*pivot);
      if(window.HeroMotion && air && !p.onLadder){
        thigh+=air*window.HeroMotion.flight(p.vy,s>0?0:1);
        bend+=air*window.HeroMotion.flight(p.vy,2);
      }
      if(window.HeroMotion && run && !air && !p.onLadder && !p.dashTimer){
        const foot=L0.capture ||= [0,0];
        window.HeroMotion.leg(foot,cycle+(s<0?PI:0),speed,
          Math.sqrt(Math.max(0,1-strafe*strafe)),g.road?.wading?.(p)||0);
        const w=.74*Math.min(1,run*2.35)*(1-L0.landK)*(1-weight);
        thigh+=w*(foot[0]*(.52+.48*run)-thigh);
        bend+=w*(foot[1]*(.52+.48*run)-bend);
      }
      const hip=joint('hip'+L,root,s*.133,.993,0,thigh,-.2*s*stance,.045*s+.142*s*stance+step*strafe*.49);
      const knee=joint('knee'+L,hip,s*.133,.508,0,bend);
      const push=Math.max(0,-sin(cycle)*s)**4*run*(1-air)*(1-Math.abs(strafe));
      const roll=(s>0?L0.footRollL:L0.footRollR)*(zip||slide?0:1);
      joint('foot'+L,knee,s*.133,.124,0,-thigh-bend+.27*bend+.19*push+.45*roll);
      joint('tail'+L,chest,0,1.56,-.174,-.94+.63*run+.12*sin(5*t+s),.52*s+.18*sin(3*t),0);
      const sword=s<0, hook=zip&&!sword;
      const shoulder=hook?-PI:sword?-.49-.56*salute+.18*step-.93*swing-.54*guard:.57*step-.61*bow+.32*swing-.62*guard;
      const arm=joint('arm'+L,chest,s*.303,1.49,0,shoulder,sword?cut:0,hook?-.425:s*(.14+.21*swing));
      joint('pauldron'+L,arm,s*.303,1.49,0,-.12*shoulder,.05*step,s*(.09*weight+.04*Math.abs(step)));
      const forearm=joint('hand'+L,arm,s*.303,1.148,0,hook?0:sword?-.52-.38*salute+.34*swing-.44*guard:-.59-.31*run-.66*guard);
      const wrist=hook ? 0 : sword ? -.13*swing+.09*guard : .135*step+.035*sin(2*t);
      const hand=joint('palm'+L,forearm,s*.303,.883,0,wrist,0,s*.035*weight);
      const curl=hook || sword ? .05+.13*weight : -.34+.2*run+.08*step;
      joint('grip'+L,hand,s*.34,.835,0,0,0,-s*curl);
      if(hook && r.vpMat){
        const grip=[0,1,2].map(i=>hand[12+i]+.303*hand[i]+.83*hand[4+i]);
        r.drawBeam(grip,[x,y+2.55,z],.045,[.91,.54,.12],0);
      }
      if(sword){
        const blade=parts.transforms[next++];
        M.mat4TRS(blade,[-.303,.83,0],.93-.18*swing-1.26*guard,-.44+.47*swing+.72*cut+1.23*guard,0,unit);
        M.mat4Mul(blade,hand,blade);
        r.drawBatchMesh(parts.katana,blade,null,13);
      }
    }
    if(r.vpMat)r.drawShadow(x,z,.81,zip ? 0.16:.45);
    return true;
  }
  function effect(g,key){
    const p=g.player,v=g.abilityVfx, ult=key==='R', block=key==='E', basic=key==='A';
    const side=p.renAction?.side===1?-1:1;
    p.renAction={key,time:g.time,life:ult ? 0.86:basic ? 0.34:.56,side};
    if(!v)return;
    const palette=block?[[.18,.92,1],[.5,.62,1]]:ult?[[1,.12,.43],[1,.65,.14],[.66,.22,1]]:[[1,.14,.18],[1,.76,.35]];
    const radius=ult?7+(g.progress.bonus.zone||0):block?1.35:basic?2.45:5.7+(g.progress.bonus.cleave||0);
    if (!basic) {
      // Crossing cut, lunar guard and radial sword fall.
      const n=ult?8:2;
      for (let i=0;i<n;i++) {
        const a=p.yaw+2*PI*i/n, sign=i?1:-1;
        const point=(angle,d,h)=>[p.x+sin(angle)*d,p.y+h,p.z+cos(angle)*d];
        const from=ult?point(a+.38,radius*.72,3.8):block?point(a,1.21,.12):point(p.yaw-.83,2,1.08+sign*.82);
        const to=ult?point(a,radius*.92,.12):block?point(a+PI,1.21,2.11):point(p.yaw+.83,3,1.08-sign*.82);
        v.ribbons?.spawnBezierStream?.({from,to,ctrl:ult?point(a,radius*.85,2):
          block?point(a+PI/2,2.1,1.27):point(p.yaw,5.3,1.2),
          color:palette[i%palette.length],width0:ult ? .12 : .095,width1:.014,
          alpha:.87,maxAge:ult ? .86 : block ? .66 : .34,segs:22});
      }
    }
    if (!basic) v.ribbons?.spawnSpiralRibbon?.({
      x:p.x,y:p.y+.07,z:p.z,phase:PI/2-p.yaw-1.25,rotSpeed:0,
      turns:block?1:.4,radius0:block?1.12:2.15,radius1:block?1.23:4.15,
      height0:block ? .1 : 1.51,height1:block?1.9:.22,color:block?[.68,1,1]:[1,.76,.53],
      width0:.068,width1:.012,alpha:.95,maxAge:.39,segs:32});
    const count=ult?9:block?4:basic?1:3;
    for(let i=0;i<count;i++){
      const color=palette[i%palette.length], speed=ult?3:block?-4:0;
      v.ribbons?.spawnSpiralRibbon({x:p.x,y:p.y+(ult ? 0.14:block ? 0.06:1.04),z:p.z,
        phase:(ult||block?i*2*PI/count:PI/2-p.yaw-1.17)-speed*v.ribbons.time,
        turns:ult ? 0.64:block ? 0.77:.37,rotSpeed:speed,radius0:radius*(ult ? 0.16:.74),radius1:radius*(1-.06*i),
        height0:i*.07,height1:ult ? 0.3+i*.4:block?2.05:(i-1)*.52,
        width0:basic ? 0.12:.29,width1:.014,color,alpha:.86,maxAge:ult?1.18:block ? 0.78:basic ? 0.21:.46,segs:32});
    }
    for(let i=0;i<(ult?65:basic?5:23);i++){
      const a=p.yaw+(Math.random()-.5)*(block||ult?6.28:2.2),d=Math.random()*radius;
      v.particles?.spawn({kind:'ember',additive:true,x:p.x+d*sin(a),z:p.z+d*cos(a),
        y:p.y+.22+Math.random(),vx:cos(a)*2,vz:-sin(a)*2,vy:1+Math.random()*4,
        grav:5,drag:.5,size0:ult ? 0.16:.09,size1:.012,color:palette[i%palette.length],alpha:.89,maxAge:ult?1.32:.55});
    }
    v.addTempLight(p.x,p.y+1,p.z,ult?11:5,palette[0],ult ? 0.75:.22);
  }
  function cast(g,key){
    const p=g.player,b=g.progress.bonus;
    const mult=p.cdMult*(1-.06*g.progress.ranks['QER'.indexOf(key)]);
    const ult=key==='R',range=ult?7+(b.zone||0):5.7+(b.cleave||0);
    effect(g,key);
    g.audio.playAbility(key,[p.x,p.y+1,p.z]);
    if(key==='E'){
      p.eCd=8*mult;
      p.ward=Math.max(p.ward,Math.round((148+(b.shield||0))*p.spiritMult));
      p.wardTime=3+(b.shieldTime||0);
      p.meleeEmpower=p.wardTime;
      g.addFloatingText(p.x,p.y+2.35,p.z,'ЛУННАЯ СТОЙКА','#72efff',1);
      return true;
    }
    if(!ult)p.qCd=5*mult*(p.ownedItems.has('w1') ? 0.8:1);
    g.destruction?.onAbility(ID,key,p.x,p.y,p.z,p.yaw,range);
    const dmg=(ult?216:102*(1+(b.cleavePower||0)))*p.spiritMult*(p.ownedItems.has('w4')?1.35:1);
    const inArc=c=>{
      const dx=c.x-p.x,dz=c.z-p.z,d=Math.hypot(dx,dz);
      return d<=range&&(ult||d<.5||dx*sin(p.yaw)+dz*cos(p.yaw)>.39*d);
    };
    for(const c of g.creeps)if(c.team===-1&&c.hp>0&&inArc(c)){
      g.damageCreep(c,dmg,true,'✦ ');
      if(ult)c.slowTimer=Math.max(c.slowTimer||0,2+(b.duration||0));
    }
    if(g.guardian.alive&&inArc(g.guardian))g.damageGuardian(dmg);
    return true;
  }
  window.Ren={ID,draw,cast,effect,prefetch};
})();
