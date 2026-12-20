// Brass Bridge freight platforms. The upper floor only supports feet above deck level.
(function(V){
  const z=-68, stop=z+3, span=z-3, height=20, duration=4;
  const cars=[-1,1].map(side=>({side}));
  function reset(){
    for(const c of cars)Object.assign(c,{y:0,time:0,moving:false,rider:null});
  }
  reset();
  const car=x=>cars[x<0?0:1];
  const aboard=(x,d)=>Math.abs(x)>=9.5 && Math.abs(x)<=14 && Math.abs(d-stop)<=1.85;
  function floor(x,d,y){
    if(y<height-.6)return;
    const u=Math.abs(x);
    if(Math.abs(d-span)<=1.7 && u<=14 ||
       u>=14 && u<=27 && Math.abs(d-z)<=6.5 ||
       aboard(x,d)&&car(x).y===height)return height;
  }
  function constrain(p){
    if(p.y<height-.6 || Math.abs(p.z-z)>9)return false;
    const s=Math.sign(p.x);
    if(Math.abs(p.x)>=14){
      p.x=s*Math.min(26.45,Math.abs(p.x));
      p.z=Math.max(z-6,Math.min(z+6,p.z));
    }
    return floor(p.x,p.z,p.y)===height;
  }
  function guard(p,previousX){
    if(p.y>=height && Math.abs(previousX)>=14 && Math.abs(p.x)<14.4 &&
       Math.abs(p.z-stop)<2 && car(p.x).y!==height){
      p.x=Math.sign(previousX)*14.4;
      p.vx=0;
    }
  }
  function station(p){
    if(p.onZipline||p.onLadder||Math.abs(p.z-stop)>1.85)return;
    const u=Math.abs(p.x);
    if(u>=8 && u<=11.6 && Math.abs(p.y)<.2)return 0;
    if(u>=9.5 && u<=18.5 && Math.abs(p.y-height)<.2)return height;
  }
  function prompt(p){
    const c=car(p.x);
    if(c.rider===p)return 'ЛИФТ  ·  '+Math.round(c.y)+' м';
    const level=station(p);
    if(level==null)return '';
    if(c.moving)return 'ЛИФТ В ПУТИ';
    if(c.y!==level)return '[F] ВЫЗВАТЬ ЛИФТ';
    if(!aboard(p.x,p.z))return 'ВСТАНЬ НА ПЛАТФОРМУ';
    return level?'[F] СПУСТИТЬСЯ':'[F] НА КРЫШУ';
  }
  function sound(audio,hz){
    const ctx=audio?.ctx;
    if(!ctx||!audio.master)return;
    const o=ctx.createOscillator(),v=ctx.createGain(),t=ctx.currentTime;
    o.type='triangle';o.frequency.value=hz;
    v.gain.setValueAtTime(.001,t);v.gain.linearRampToValueAtTime(.18,t+.04);
    v.gain.exponentialRampToValueAtTime(.001,t+.68);
    o.connect(v);v.connect(audio.master);o.start();o.stop(t+.7);
  }
  function use(p,audio){
    const c=car(p.x),level=station(p);
    if(c.rider===p)return true;
    if(level==null)return false;
    if(c.moving)return true;
    if(c.y===level){
      if(!aboard(p.x,p.z))return true;
      c.rider=p;
    }
    c.from=c.y;c.time=0;c.moving=true;sound(audio,92);
    return true;
  }
  function tick(p,dt,audio){
    let riding=false;
    for(const c of cars){
      if(!c.moving)continue;
      c.time=Math.min(duration,c.time+dt);
      const t=c.time/duration;
      c.y=c.from+(height-2*c.from)*t*t*(3-2*t);
      if(c.rider===p){
        riding=true;
        const k=Math.min(1,dt*12);
        p.x+=(11.45*c.side-p.x)*k;p.z+=(stop-p.z)*k;
        p.y=p._peakY=c.y;
        p.vx=p.vy=p.vz=p.dashTimer=p.slideTimer=0;
        p.pendingSlam=false;
      }
      if(t===1){c.moving=false;c.rider=null;sound(audio,660);}
    }
    return riding;
  }
  const iron=[.085,.115,.16],brass=[.73,.42,.14],lamp=[1,.72,.26];
  function build(renderer){
    const b=new V.MeshBatch();
    const pipe=(a,d,r,col,g=0)=>b.tube(a,d,r,r,col,{sides:8,g});
    b.box(0,height-.16,span,28.2,.32,3.4,iron);
    for(const a of [-1,1]){
      const edge=span+a*1.63;
      b.box(0,height-.24,edge,28,.32,.16,brass);
      b.box(0,height+.01,edge-a*.15,28,.025,.055,lamp,{g:2});
      for(let x=-14;x<14;x+=2){
        pipe([x,19.86,edge],[x+1,19.15,edge],.06,iron);
        pipe([x+1,19.15,edge],[x+2,19.86,edge],.06,iron);
      }
    }
    for(const {side:s} of cars){
      const col=s<0?[.34,.16,.12]:[.12,.25,.29],light=s<0?lamp:[.23,1,.87];
      const box=(u,y,d,w,h,l,c,g=0)=>b.box(s*u,y,d,w,h,l,c,{g});
      box(20.5,9.9,z,13,19.8,13,col);
      box(20.5,19.8,z,13.05,.4,13,iron);
      for(let i=-3;i<=3;i++){
        const d=z+i*1.84;
        box(13.91,9.8,d-.89,.2,19.6,.19,iron);
        for(let j=0;j<5;j++){
          const y=2.2+3.68*j;
          box(13.96,y,d,.12,2.4,1.35,iron);
          if((i+j+4)%3)box(13.88,y,d,.06,2.1,1.13,lamp,.65);
          box(13.8,y+.36,d,.12,.1,1.3,iron);
          box(13.8,y,d,.12,2.35,.07,iron);
        }
      }
      for(const a of [-1,1]){
        const d=stop+a*1.93;
        box(13.67,11.7,d,.32,23.4,.35,brass);
        box(13.46,11.7,d,.08,23.4,.08,light,2);
        box(20.5,20.45,z+a*6.4,13,.9,.22,col);
        box(20.5,20.94,z+a*6.4,13,.1,.26,brass);
        pipe([s*13.4,2.6,stop+a*.86],[s*13.4,3.45,stop],.085,light,3);
        pipe([s*11.4,23.4, d],[s*13.7,23.4,d],.13,brass);
        pipe([s*11.4,.05,d],[s*11.4,23.4,d],.043,iron);
      }
      box(26.9,20.5,z,.2,1,13,col);
      // Copper condenser on the outside of the parapet.
      pipe([s*28,17,z],[s*28,23,z],1.3,iron);
      for(let j=0;j<4;j++)pipe([s*28,19+j,z],[s*28,19.15+j,z],1.34,brass);
      box(13.65,23.4,stop,.4,.32,4.2,iron);
      for(let i=0;i<5;i++)box(15+i*2.35,20.015,span,.96,.03,.11,light,1);
    }
    return [{pos:[0,11,z],radius:34,meshes:b.finish(renderer)}];
  }
  function draw(r){
    for(const c of cars){
      const box=(u,y,d,w,h,l,col,m=0)=>r.drawTRS('box',[u*c.side,c.y+y,d],0,[w,h,l],col,m);
      if(c.y!==height){
        r.drawTRS('box',[14*c.side,height+.94,stop],0,[.1,.12,3.8],lamp,4);
      }
      box(11.75,-.14,stop,4.5,.32,3.7,iron);
      box(9.51,0,stop,.12,.09,3.7,lamp,4);
      for(const a of [-1,1]){
        const d=stop+a*1.8;
        box(11.7,1,d,4.4,.11,.11,brass);
        for(const x of [9.6,13.5])box(x,.5,d,.11,1,.11,iron);
      }
    }
  }
  V.Lifts={z,stop,span,height,cars,reset,guard,use,tick,build,draw,prompt,floor,constrain};
})(window.CAVisuals);
