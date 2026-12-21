// Period coachwork. Local +Z points forward. Both traffic and breakable cars
// use the same contours and materials, with dimensions supplied by the caller.
(function(V){
  'use strict';
  const nickel=[.76,.81,.82],rubber=[.026,.024,.032],ivory=[.96,.84,.59],glass=[.085,.19,.25];
  const bright={m:[.91,.22]},enamel={m:[.43,.27]},windowMat={m:[.52,.13],g:.09};
  function bake(b,kind,col,w,l,detail=true){
    const tram=kind==='tram',truck=kind==='truck',van=kind==='van',taxi=kind==='taxi',coupe=kind==='coupe';
    const n=detail?24:12;
    // Loft rounded horizontal profiles, progressively tapering the bonnet and roof.
    function hull(rows,color,material=enamel){
      let prev;
      for(const [y,width,rear,front,power=.42] of rows){
        const curve=a=>Math.sign(a)*Math.pow(Math.abs(a)<1e-8?0:Math.abs(a),power);
        const ring=Array.from({length:n},(_,i)=>{
          const a=i*Math.PI*2/n;
          return [width*curve(Math.cos(a)),y,(rear+front+(front-rear)*curve(Math.sin(a)))/2];
        });
        if(prev)for(let i=0;i<n;i++){
          const j=(i+1)%n;
          b.quad(prev[i],ring[i],ring[j],prev[j],color,material);
        }
        prev=ring;
      }
    }
    const bar=(a,d,r=.023,c=nickel)=>b.tube(a,d,r,r,c,{sides:6,...bright});
    const lamp=(x,y,z,r,c)=>b.ball(x,y,z,r,r,r*.62,c,{seg:8,g:1.55});
    const axle=l*.63,wr=tram ? .36:.335;
    hull([[.25,w*.72,-l*.92,l*.92],[.39,w*.89,-l,l],[.71,w*.9,-l,l],[.87,w*.81,-l*.97,l*.98],[.98,w*.66,-l*.81,l*.88],[1,w*.43,-l*.64,l*.71],[1.01,.01,-.01,.01]],col);
    for(const s of [-1,1]){
      for(const z of [-axle,axle]){
        const x=s*w*.91;
        if(!tram)b.ball(s*w*.8,.64,z,.26,.238,.69,col,{seg:detail?16:8,...enamel});
        const disc=(depth,r,c,m)=>b.tube([x-s*.11,wr,z],[x+s*depth,wr,z],r,r,c,{sides:detail?20:10,m});
        disc(.105,wr,rubber,[.05,.86]);
        disc(.11,wr*.77,ivory,[.08,.67]);
        disc(.116,wr*.6,rubber,[.12,.52]);
        disc(.124,wr*.49,nickel,bright.m);
        if(detail)b.ball(x+s*.128,wr,z,.045,.112,.112,nickel,{seg:8,...bright});
      }
      b.box(0,.37,s*l,1.77*w,.108,.12,nickel,bright);
      if(!tram){
        b.ball(s*w*.68,.69,l*.96,.17,.17,.135,nickel,{seg:10,...bright});
        lamp(s*w*.68,.69,l*.96+.091,.118,[1,.84,.46]);
        lamp(s*w*.66,.63,-l*.966,.088,[1,.028,.012]);
      }
      if(detail){
        bar([s*w*.916,.47,-axle+.28],[s*w*.916,.47,axle-.28],.036);
        bar([s*w*.869,.81,-l*.68],[s*w*.869,.81,l*.7]);
      }
    }
    if(!tram){
      b.box(0,.63,l+.012,w*.86,.35,.055,rubber);
      for(let j=-4;j<=4;j++)b.box(j*w*.095,.63,l+.045,.032,.33,.032,nickel,bright);
      bar([0,1.01,l*.36],[0,.91,l*.961],.026);
      b.box(0,.44,l+.071,.34,.12,.02,ivory);
    }
    const roof=tram?2.86:van?2.02:truck?1.83:coupe?1.43:1.59;
    const back=tram||van?-l*.985:truck ? .02:coupe?-l*.69:-l*.65;
    const front=tram?l*.985:truck?l*.72:l*.44;
    const width=w*(tram ? .98:van ? .9:.82);
    const rearTop=back+(tram||van||truck ? .07:coupe ? .64:.42);
    const frontTop=front-(tram ? .04:.28);
    const upper=width*(tram||van ? .99:.88);
    const belt=tram?1.34:1.025;
    const rim=roof-.16;
    hull([[.76,width,back,front,.26],[belt,width,back,front,.27]],col);
    hull([[belt,width+.007,back-.01,front+.01,.27],[belt+.038,width+.007,back-.01,front+.01,.27]],nickel,bright);
    hull([[belt+.038,width,back,front,.27],[rim,upper,rearTop,frontTop,.27]],glass,windowMat);
    hull([[rim,upper+.022,rearTop-.03,frontTop+.03,.27],[rim+.07,upper,rearTop,frontTop,.32],[roof,upper*.76,rearTop+.12,frontTop-.12],[roof+.025,.02,(rearTop+frontTop)/2-.02,(rearTop+frontTop)/2+.02]],tram||taxi?ivory:col);
    for(const s of [-1,1]){
      const divisions=tram?10:van?5:coupe||truck?1:2;
      for(let j=0;j<=divisions;j++){
        const t=.1+.8*j/divisions;
        bar([s*width,belt,back+(front-back)*t],[s*upper,rim,rearTop+(frontTop-rearTop)*t],.042,tram?ivory:col);
      }
      if(detail)b.box(s*(width+.02),.95,front*.37,.05,.036,.19,nickel,bright);
      if(taxi)for(let k=0;k<14;k++)b.box(s*(width+.01),.9+.058*(k%2),-.84+k*.1,.024,.065,.096,rubber);
      if(tram){
        b.box(0,.98,s*l*.982,1.77,.68,.05,col);
        lamp(0,1.05,s*l,.16,[1,.8,.42]);
        b.box(0,2.4,s*l*.98,.92,.3,.04,ivory,{g:.5});
      }
    }
    bar([0,belt,front],[0,rim,frontTop],.022);
    if(taxi)b.box(0,roof+.119,-.24,.55,.18,.22,[1,.64,.06],{g:.85});
    if(truck)for(const s of [-1,1])for(let i=0;i<3;i++)
      b.box(s*w*.83,1+i*.141,-l*.48,.065,.116,l*.89,[.37,.19,.09]);
    if(tram)bar([0,roof,1.8],[0,roof+1.6,-2.6],.048,rubber);
  }
  V.bakeMotorcar=bake;
})(window.CAVisuals);
