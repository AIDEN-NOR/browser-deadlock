// visuals/elites/elite-effects.js — bounded, pooled elite combat VFX (round sprites only).
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x,a,b) => x<a?a:x>b?b:x;
  function Ring(cap) { this.cap=cap; this.items=[]; for(let i=0;i<cap;i++) this.items.push({age:1,maxAge:1,x:0,y:0,z:0,vx:0,vy:0,vz:0,r:0.1,r0:0.1,col:[1,1,1],g:0,grav:1,kind:0}); this.head=0; }
  Ring.prototype.spawn = function(){ const it=this.items[this.head]; this.head=(this.head+1)%this.cap; return it; };
  class EliteEffects {
    constructor() {
      this.parts = new Ring(96); this.warns = []; this.time = 0;
    }
    reset() { for (const p of this.parts.items) p.age = 1; this.warns.length = 0; }
    _spark(x,y,z,col,spd,n,size,grav) {
      for (let i=0;i<n;i++) {
        const p=this.parts.spawn();
        p.age=0; p.maxAge=0.25+Math.random()*0.3; p.x=x; p.y=y; p.z=z;
        const a=Math.random()*Math.PI*2, up=0.4+Math.random()*0.8;
        p.vx=Math.cos(a)*spd*(0.3+Math.random()*0.7); p.vz=Math.sin(a)*spd*(0.3+Math.random()*0.7); p.vy=up*spd;
        p.r=p.r0=size*(0.6+Math.random()*0.8);
        p.col[0]=col[0]; p.col[1]=col[1]; p.col[2]=col[2];
        p.g=0; p.grav=grav===undefined?1:grav; p.kind=0;
      }
    }
    damageSparks(x,y,z,col) { this._spark(x,y,z,col,5.5,5,0.06,1); }
    eliteDeath(x,y,z,col) {
      this._spark(x,y+0.8,z,col,7.5,16,0.09,1);
      for (let i=0;i<6;i++) {
        const p=this.parts.spawn();
        p.age=0; p.maxAge=0.9+Math.random()*0.5;
        p.x=x+(Math.random()-0.5)*0.5; p.y=y+0.4+Math.random()*0.6; p.z=z+(Math.random()-0.5)*0.5;
        p.vx=(Math.random()-0.5)*0.5; p.vz=(Math.random()-0.5)*0.5; p.vy=0.8+Math.random()*0.6;
        p.r=p.r0=0.22+Math.random()*0.18; p.col[0]=0.25; p.col[1]=0.24; p.col[2]=0.26;
        p.g=0.25; p.grav=-0.05; p.kind=1;
      }
    }
    shieldBreak(x,y,z,col) { this._spark(x,y+1.1,z,[col[0]*1.1,col[1]*1.1,col[2]*1.1],6,12,0.08,1); }
    overheatSteam(x,y,z) {
      for (let i=0;i<4;i++) {
        const p=this.parts.spawn();
        p.age=0; p.maxAge=0.55+Math.random()*0.35;
        p.x=x+(Math.random()-0.5)*0.15; p.y=y; p.z=z+(Math.random()-0.5)*0.15;
        p.vx=(Math.random()-0.5)*0.4; p.vz=(Math.random()-0.5)*0.4; p.vy=1.6+Math.random()*0.8;
        p.r=p.r0=0.12; p.col[0]=0.8; p.col[1]=0.85; p.col[2]=0.92; p.g=0.15; p.grav=-0.1; p.kind=1;
      }
    }
    artilleryWarning(x,z,radius,life) { this.warns.push({x,z,r:radius,age:0,maxAge:life}); }
    artilleryImpact(x,y,z,col) {
      this._spark(x,y,z,[col[0]*1.3,col[1]*0.6,col[2]*0.3],9,18,0.12,1);
      for (let i=0;i<5;i++) {
        const p=this.parts.spawn();
        p.age=0; p.maxAge=0.7+Math.random()*0.4;
        p.x=x; p.y=y+0.3; p.z=z;
        p.vx=(Math.random()-0.5)*2.5; p.vz=(Math.random()-0.5)*2.5; p.vy=1.2+Math.random();
        p.r=p.r0=0.3; p.col[0]=0.3; p.col[1]=0.28; p.col[2]=0.3; p.g=0.2; p.grav=-0.05; p.kind=1;
      }
    }
    update(dt) {
      dt=clamp(dt||0,0,0.05); this.time+=dt;
      for (const p of this.parts.items) {
        if (p.age>=p.maxAge) continue;
        p.age+=dt;
        p.vy-=10*p.grav*dt;
        p.x+=p.vx*dt; p.y+=p.vy*dt; p.z+=p.vz*dt;
        if (p.y<0.04&&p.grav>0){p.y=0.04;p.vy*=-0.3;p.vx*=0.7;p.vz*=0.7;}
      }
      for (const w of this.warns) w.age+=dt;
      this.warns=this.warns.filter(w=>w.age<w.maxAge);
    }
    render(r) {
      const gl=r.gl;
      gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      for (const p of this.parts.items) {
        if (p.age>=p.maxAge) continue;
        const t=p.age/p.maxAge;
        const a=Math.min(1,t*6)*(1-t*t)*(p.kind===1?0.55:0.9);
        const rad=p.kind===1?p.r0*(0.7+t*1.6):p.r0*(1-t*0.5);
        if (p.kind===1) r.drawTRS('sphere',[p.x,p.y,p.z],0,[rad,rad,rad],[p.col[0],p.col[1],p.col[2],a],4);
        else r.drawTRS('sphere',[p.x,p.y,p.z],p.age*6,[rad*0.5,rad*0.5,rad*0.5],[p.col[0]*(1+p.g),p.col[1]*(1+p.g),p.col[2]*(1+p.g),a],4);
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (const w of this.warns) {
        const t=w.age/w.maxAge, a=(1-t)*0.85;
        r.drawTRS('torus',[w.x,0.06,w.z],0,[w.r,0.09,w.r],[1.0,0.42,0.2,a],4);
        r.drawTRS('torus',[w.x,0.06,w.z],t*2.5,[w.r*0.6*(1-t*0.4),0.05,w.r*0.6*(1-t*0.4)],[1.0,0.2,0.12,a*0.7],4);
      }
      gl.depthMask(true);
    }
  }
  V.EliteEffects = EliteEffects;
})();
