// Hip and knee pitch sampled on the existing distance clock. Keep the IK contact
// window, lateral splay, upper body, action timing and both weapon sockets intact.
(() => {
  const tau = 2*Math.PI;
  const clamp = x => Math.max(0, Math.min(1,x));
  const mix = (a,b,t) => a+(b-a)*t;
  function channel(track,i,f,c) {
    return mix(track[i][c],track[(i+1)%track.length][c],f);
  }
  function leg(out,phase,speed,forward,water) {
    const {walk,run}=window.heroCycles;
    const k=(phase/tau-Math.floor(phase/tau))*walk.length;
    const i=Math.floor(k), f=k-i;
    const blend=clamp((speed-2.2)/4.3)*(1-.8*water);
    const hip=mix(channel(walk,i,f,0),channel(run,i,f,0),blend);
    const knee=mix(channel(walk,i,f,1),channel(run,i,f,1),blend);
    // Keep knee clearance when travelling sideways. Raise the recovering
    // foot over the surface and avoid driving the planted leg deeper.
    const lift=Math.max(0,Math.cos(phase))**2*water;
    out[0]=hip*forward-.43*knee*(1-forward)-.24*lift;
    out[1]=knee*(.7+.3*forward)+.37*lift;
  }
  // Keyed recoil of the torso and split-leg pose at launch, apex and descent.
  // Time follows vertical velocity so a low ceiling cannot prolong the tuck.
  const airKeys=[[.07,-.12,.03],[-.16,.12,.19],[-.21,.13,.25],[-.08,.06,.12],[.03,-.08,.04]];
  function flight(vy,c) {
    const t=clamp(.5-vy/16)*4, i=Math.min(3,Math.floor(t)), f=t-i;
    return mix(airKeys[i][c],airKeys[i+1][c],f*f*(3-2*f));
  }
  function pivotStep(state,yaw,dt,idle) {
    const delta=yaw-(state.lastHeading??yaw);
    state.lastHeading=yaw;
    state.arc=idle ? (state.arc||0)*Math.exp(-dt*2)+Math.atan2(Math.sin(delta),Math.cos(delta)) : 0;
    if (Math.abs(state.arc)>1.05) {
      // A quick half-turn needs two weight transfers. Never rotate gameplay yaw.
      state.steps=Math.abs(state.arc)>2.36 ? 2 : 1;
      state.sign=Math.sign(state.arc);
      state.arc=0;
    }
    state.steps=idle ? Math.max(0,(state.steps||0)-dt/.22) : 0;
    return (state.sign||0)*Math.sin(Math.PI*state.steps);
  }
  function apply(lc,o,input,depth,dt) {
    if (!(dt>0)) return;
    const foot=lc.captureFoot ||= [0,0];
    const speed=Math.hypot(input.vf,input.vs);
    const water=lc.waterBlend=mix(lc.waterBlend||0,depth,1-Math.exp(-9*dt));
    const stride=clamp(lc.stride);
    const weight=.78*clamp(speed/1.5)*(1-clamp(lc.landK))*(1-clamp(lc.brake)*.65);
    const size=(.5+.5*stride)/Math.sqrt(lc.style.weight);
    if (input.airborne && !input.zip && !input.ladder && !input.dash && !input.slide) {
      o.ThighL[0]+=flight(input.vy,0)*lc.jumpK;
      o.ThighR[0]+=flight(input.vy,1)*lc.jumpK;
      o.ShinL[0]+=flight(input.vy,2)*lc.jumpK;
    }
    const standing=!(input.ladder || input.zip || input.slide || input.dash || input.airborne);
    const step=pivotStep(lc,input.yaw,dt,standing && speed<.6);
    if (!standing) return;
    if (step) {
      const side=step>0?'L':'R';
      lc['stance'+side]=false;
      o['Thigh'+side][0]-=.19*Math.abs(step);
      o['Shin'+side][0]+=.38*Math.abs(step);
      o['Foot_'+side][1]+=.22*step;
    }
    const guard=(1-clamp(stride*2))*(1-lc.turnStep);
    const bend=.095*lc.style.weight*guard;
    o.ThighL[0]-=bend;
    o.ThighR[0]-=.45*bend;
    o.ShinL[0]+=1.45*bend;
    o.ShinR[0]+=1.15*bend;
    o.Root[1]+=lc.style.stanceYaw*guard;
    o.Chest[1]-=lc.style.stanceYaw*guard;
    const turn=lc.turnStep*clamp(Math.abs(lc.turnVel)/4);
    const pivot=turn*Math.sign(lc.turnVel);
    o.Foot_L[1]+=pivot*.32*Math.max(0,Math.sin(lc.turnStepPhase));
    o.Foot_R[1]+=pivot*.32*Math.max(0,-Math.sin(lc.turnStepPhase));
    o.Chest[1]-=.12*pivot;
    o.Spine[0]+=.09*lc.landK;
    if (!weight) return;
    for(const side of ['L','R']) {
      const ph=lc.phase+(side==='R'?Math.PI:0);
      leg(foot,ph,speed,lc.forward,water);
      const thigh=o['Thigh'+side], shin=o['Shin'+side];
      thigh[0]=mix(thigh[0],foot[0]*size,weight);
      shin[0]=mix(shin[0],foot[1]*size,weight);
    }
    // Opposed shoulder and hip yaw gives diagonal travel a leading side.
    const cross=lc.side*lc.forward*stride;
    o.Root[1]+=.22*cross;
    o.Chest[1]-=.17*cross;
    o.Chest[0]+=.09*water*stride;
  }
  function near(state,cam,x,y,z,time) {
    // Shadow and colour passes can share one timestamp. Ignore pause gaps.
    const dt=time-state.sampleTime;
    state.sampleTime=time;
    if (dt>0 && dt<.2) {
      const bad=state.limited ? dt<.022 : dt>.031;
      state.pressure=bad ? (state.pressure||0)+dt : Math.max(0,(state.pressure||0)-dt*2);
      if (state.pressure>(state.limited?5:1.5)) {
        state.limited=!state.limited;
        state.pressure=0;
      }
    }
    if (state.limited) return false;
    if (!cam) return false;
    const d=Math.hypot(cam[0]-x,cam[1]-y-1,cam[2]-z);
    return state.nearby=d<(state.nearby?7:6);
  }
  window.HeroMotion={leg,apply,near,flight,pivotStep};
})();
