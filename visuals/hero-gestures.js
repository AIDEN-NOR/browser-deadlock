// Cosmetic layer. All gesture times use the simulation clock, including pauses.
(function(V) {
  const smooth = x => { x=Math.max(0,Math.min(1,x)); return x*x*(3-2*x); };
  const pulse = (t,a,b,c) => smooth((t-a)/(b-a))*(1-smooth((t-b)/(c-b)));
  function blocked(g) {
    const p=g.player, k=g.keys;
    return g.menuMode || g.directorActive || g.victory || g.shopOpen || p.hp<=0 ||
      p.onZipline || p.onLadder || p.slideTimer>0 || p.dashTimer>0 || p.coverBlend>.05 ||
      Math.abs(p.vy)>.1 || p.fireCooldown>0 || p.reloadTimer>0 || g.mouseDown ||
      g.combatFeel?.meleeSwing>0 || k.KeyW || k.KeyA || k.KeyS || k.KeyD;
  }
  function start(g) {
    const p=g.player;
    if (blocked(g) || g.time < p.gestureReady) return;
    p.gesture={start:g.time,hp:p.hp};
    p.gestureReady=g.time+3;
  }
  function tick(g) {
    const p=g.player, state=p.gesture;
    if (!state) return;
    if (blocked(g) || g.time-state.start>=2.35 || p.hp<state.hp) p.gesture=null;
    else state.hp=p.hp;
  }
  // Wrist goals relative to the animated shoulder, in model space.
  function pose(a,id,t) {
    const w=smooth(t/.32)*smooth((2.35-t)/.41);
    if (!w) return;
    let left, right, chest, head;
    if (id==='maestro_noir') {
      // Tip the hat, sweep the free hand out and take a conductor's bow.
      const bow=pulse(t,.57,1.35,2.14), sweep=smooth((t-.52)/.67);
      left=[.125-.47*sweep,.25-.54*sweep,.21+.17*bow];
      right=[.12,-.43,.27];
      chest=[.46*bow,-.26*sweep,.09*bow]; head=[.22-.33*bow,.26*sweep,0];
    } else if (id==='sister_sulfur') {
      // A double laugh. Keep the two-handed weapon grip intact.
      const laugh=pulse(t,.32,.6,.93)+pulse(t,.93,1.15,1.57);
      const nod=pulse(t,1.4,1.79,2.25);
      chest=[-.24*laugh+.18*nod,.24-.43*nod,-.13*laugh];
      head=[-.35*laugh+.18*nod,-.32+.48*nod,.22];
    } else {
      // Two shield checks, then an open challenge.
      const hit=pulse(t,.28,.53,.89)+pulse(t,.85,1.1,1.48);
      const spread=smooth((t-1.16)/.5);
      left=[-.25+.51*hit-.36*spread,-.12+.32*spread,.44-.15*hit];
      right=[.24+.19*spread,-.32+.34*spread,.22];
      chest=[.21*hit-.24*spread,.17*hit,0]; head=[.18*hit-.23*spread,0,0];
    }
    a.applyJointOffsets({Chest:chest,Spine:chest.map(v=>v*.46),Head:head},w);
    a.rebuildSkin();
    if (!left) return;
    const arms=[];
    for (const [side,delta,sign] of [['L',left,-1],['R',right,1]]) {
      const shoulder=a.nodeWorldPos('Arm'+side);
      if (!shoulder) continue;
      arms.push({thigh:'Arm'+side,shin:'Forearm_'+side,foot:'Hand_'+side,
        target:shoulder.map((v,i)=>v+delta[i]),pole:[sign*.8,-.52,-.4],weight:w});
    }
    a.applyArmIK(arms);
  }
  function kick(p,id) {
    if (!(p.recoil>0) || p.reloadTimer>0) return 0;
    const t=1-p.recoil;
    return (id==='maestro_noir'?.235:.105)*(pulse(t,0,.24,.84)-.12*pulse(t,.63,.82,1));
  }
  V.HeroGestures={start,tick,pose,kick};
})(window.CAVisuals=window.CAVisuals||{});
