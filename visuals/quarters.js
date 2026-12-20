// Side streets share one approach with the main lane. Local u runs away
// from the avenue, v follows the bridge. No new creep or objective routes.
(function(V){
  const blocks=[
    {side:-1,z:-54,name:'Кленовый сквер',park:true},
    {side:-1,z:-26,name:'Площадь часовщиков'},
    {side:1,z:30,name:'Медная галерея'},
    {side:1,z:58,name:'Нефритовый сад',park:true}
  ];
  const back=35, edge=5.8;
  const at=(x,z)=>blocks.find(c=>c.side*x>11.4 && c.side*x<=back && Math.abs(z-c.z)<=edge);
  const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
  for(const c of blocks){
    c.beds=[];
    for(const a of [-1,1]) for(const u of [16,22,29,33]){
      c.beds.push({u,v:a*4.25,r:u===33?.68:1.04});
    }
    c.beds.push({u:25.5,v:0,r:c.park?1.67:1.35});
  }
  function constrain(p,previousZ=p.z){
    if(Math.abs(p.x)<=11.4)return false;
    if(V.Cellars?.constrain(p,previousZ))return true;
    const c=blocks.find(b=>p.x*b.side>0 && Math.abs(previousZ-b.z)<=
      (Math.abs(p.x)>12?7:edge-.52));
    if(!c)return false;
    let u=Math.min(back-.8,Math.abs(p.x)),v=clamp(p.z-c.z,-edge+.55,edge-.55);
    for(const bed of c.beds){
      const dx=u-bed.u,dz=v-bed.v,d=Math.hypot(dx,dz);
      if(d<bed.r+.48){
        u=bed.u+(d?dx/d:-1)*(bed.r+.48);
        v=bed.v+(d?dz/d:0)*(bed.r+.48);
      }
    }
    // Seats and lamps form a low border, clear of the two footpaths.
    if(Math.abs(v)>3.3 && (Math.abs(u-19)<1.6 || Math.abs(u-31)<.6))v=Math.sign(v)*3.3;
    if(Math.abs(v)>4 && Math.abs(u-26)<1.6)v=Math.sign(v)*4;
    p.x=c.side*clamp(u,11.4,back-.8);
    p.z=c.z+clamp(v,-edge+.55,edge-.55);
    return true;
  }
  function clip(p,eye){
    if(V.Cellars?.camera(p,eye))return true;
    const c=at(p.x,p.z);
    if(!c)return false;
    const dx=(eye[0]-p.x)*c.side,dz=eye[2]-p.z;
    let t=1;
    if(dx>0)t=Math.min(t,(back-.35-Math.abs(p.x))/dx);
    if(dz)t=Math.min(t,(edge-.24-Math.sign(dz)*(p.z-c.z))/Math.abs(dz));
    const u=p.x*c.side,v=p.z-c.z;
    // Keep the camera in front of trunks and central monuments.
    for(const bed of c.beds){
      const a=dx*dx+dz*dz,b=(u-bed.u)*dx+(v-bed.v)*dz;
      const r=bed.v===0?.85:.45;
      const disc=b*b-a*((u-bed.u)**2+(v-bed.v)**2-r*r);
      if(a>0 && b<0 && disc>0)t=Math.min(t,(-b-Math.sqrt(disc))/a);
    }
    t=clamp(t,.08,1);
    eye[0]=p.x+c.side*dx*t;eye[2]=p.z+dz*t;
    return true;
  }
  function wallHit(ray,maxT){
    let hit=V.Cellars?.hit(ray,maxT)||null;
    if(hit)maxT=hit.t;
    for(const c of blocks){
      const u=c.side*ray.ox,v=ray.oz-c.z,du=c.side*ray.dx;
      function plane(t,normal){
        if(!Number.isFinite(t)||t<=.05||t>=maxT)return;
        const x=u+du*t,z=v+ray.dz*t,y=ray.oy+t*ray.dy;
        if(x<12-.001||x>back+.001||Math.abs(z)>edge+.001||y<0||y>12)return;
        if(x>=back-.001 && V.Cellars && Math.abs(z)<V.Cellars.width && y<V.Cellars.clearance)return;
        maxT=t;
        hit={kind:'wall',t,obj:null,point:[c.side*x,y,c.z+z],normal};
      }
      if(du>0)plane((back-u)/du,[-c.side,0,0]);
      for(const a of [-1,1])if(ray.dz*a>0)plane((a*edge-v)/ray.dz,[0,0,-a]);
    }
    return hit;
  }
  function animate(r,time){
    for(const c of blocks){
      if(Math.abs(r.camPos[2]-c.z)>18 || c.side*r.camPos[0]<-2)continue;
      if(c.park){
        for(let i=0;i<12;i++){
          const a=i*Math.PI/6,k=(time*1.14+i*.37)%1;
          const p=[c.side*(25.5+1.4*k*Math.cos(a)),2.31+1.35*k-3*k*k,c.z+1.4*k*Math.sin(a)];
          r.drawTRS('sphere',p,0,[.048,.09,.048],[.64,1.4,1.7,.88],4);
        }
      }else if(c.side>0){
        for(let i=0;i<3;i++){
          const a=time*(.44+i*.24),t=i*Math.PI/3,d=1.27+.25*i;
          const p=[25.5+d*Math.sin(a)*Math.sin(t),3.6+d*Math.cos(a),c.z+d*Math.sin(a)*Math.cos(t)];
          r.drawTRS('sphere',p,0,[.14,.14,.14],[1.9,1.12,.34,1],4);
        }
      }
    }
  }
  function build(r){
    return blocks.map(c=>{
      const b=new V.MeshBatch(),rand=V.rng(1900+c.z),s=c.side;
      const dark=[.07,.085,.12],stone=[.31,.29,.32],gold=[.76,.46,.18],wood=[.32,.14,.08];
      const accent=s<0?[1,.42,.105]:[.16,.94,.78],lamp=[1,.72,.34];
      const brick=s<0?[.32,.17,.16]:[.14,.23,.26];
      const pos=(u,y,v)=>[u*s,y,c.z+v];
      const box=(u,y,v,w,h,d,col,g=0)=>b.box(...pos(u,y,v),w,h,d,col,{g});
      const line=(p,q,w,col,g=0,end=w)=>b.tube(pos(...p),pos(...q),w,end,col,{sides:7,g});
      const disk=(u,y,v,r,h,col,g=0,top=r)=>b.tube(pos(u,y,v),pos(u,y+h,v),r,top,col,{sides:24,g});
      const ball=(u,y,v,x,h,z,col,g=0)=>b.ball(...pos(u,y,v),x,h,z,col,{seg:7,g});
      box(23.4,-.17,0,23.2,.33,12,[.15,.16,.19]);
      for(let i=0;i<23;i++){
        for(let j=-2;j<=2;j++){
          const k=.195+.04*rand();
          box(12.5+i,.001,2.25*j,.977,.018,2.22,[k,k*.98,k*1.1]);
        }
      }
      for(const a of [-1,1]){
        box(23.5,.015,a*2.85,23,.016,.075,gold,.17);
        // Lit shop bays, fluted pilasters and continuous cornices.
        box(23.5,6,a*6.2,23,12,.8,brick);
        for(let i=0;i<6;i++){
          const x=14+i*3.8,z=a*5.73;
          box(x,1.68,z,3.04,3.25,.17,dark);
          for(let j=-1;j<2;j++){
            box(x+j*.88,1.85,z-a*.1,.79,2.11,.06,rand()>.42?[.59,.31,.12]:[.075,.135,.16],.48);
            box(x+j*.88,2.34,z-a*.15,.8,.05,.06,gold);
          }
          box(x,3.21,z-a*.34,3.25,.22,.94,i%2?dark:brick);
          box(x,3.1,z-a*.79,3.2,.055,.05,accent,1.5);
          for(const y of [5.4,8.65]){
            box(x,y,z,1.82,2.36,.2,dark);
            for(const q of [-1,1])box(x+q*.4,y,z-a*.14,.72,2,.07,rand()>.5?lamp:dark,.45);
            box(x,y-1.22,z-a*.14,2.15,.18,.42,stone);
          }
          box(x-1.74,5.3,z,.32,10.6,.38,stone);
        }
        for(const y of [3.65,7,10.5])box(23.5,y,a*5.55,23,.2,.6,stone);
        if(c.park){
          box(23.6,.02,a*4.44,21.8,.04,2.52,[.063,.21,.115]);
          for(let j=0;j<68;j++){
            const u=13+rand()*21,z=a*(3.25+rand()*.45);
            ball(u,.06,z,.15+rand()*.18,.12+rand()*.25,.23,[.06,.22+.18*rand(),.13],.08);
          }
          for(let j=0;j<70;j++){
            const u=13+rand()*20,z=a*(.6+rand()*2.55);
            ball(u,.022,z,.045+rand()*.045,.008,.035,s<0?[.8,.28,.05]:[.25,.56,.22],.14);
          }
        }else{
          for(let j=0;j<5;j++){
            const u=14+j*4.55;
            line([u,0,a*4.96],[u,4.1,a*4.96],.18,stone);
            for(const y of [.12,3.8])disk(u,y,a*4.96,.29,.17,gold);
            for(let k=0;k<12;k++){
              const pt=i=>[u,4+2.9*Math.sin(i*Math.PI/12),a*4.96*Math.cos(i*Math.PI/12)];
              line(pt(k),pt(k+1),.115,gold,.4);
            }
          }
        }
        // Benches face the promenade.
        for(const x of [19,26]){
          for(let i=0;i<4;i++)box(x,.5,a*(4.67+i*.13),2.4,.09,.11,wood);
          for(let i=0;i<3;i++)box(x,.72+i*.16,a*5.1,2.4,.12,.08,wood);
          for(const d of [-.9,.9])box(x+d,.28,a*4.88,.1,.56,.47,dark);
        }
        for(const x of [12.6,19,31]){
          const z=a*(x===12.6?5.4:3.88);
          disk(x,0,z,.23,.46,dark,0,.12);
          line([x,.36,z],[x,3.56,z],.085,dark);
          for(const y of [.5,3.35,3.62])disk(x,y,z,.16,.08,gold);
          ball(x,3.98,z,.31,.46,.31,lamp,2.7);
          disk(x,4.32,z,.4,.3,dark,0,.04);
          ball(x,.036,z,1.12,.008,.69,[.45,.26,.12],.4);
        }
      }
      for(const {u,v,r:radius} of c.beds){
        if(!v)continue;
        disk(u,0,v,radius,.36,stone);
        disk(u,.36,v,radius,.055,gold);
        disk(u,.415,v,radius*.98,.28,[.08,.24,.14],0,radius*.8);
        for(let i=0;i<12;i++){
          const t=i* Math.PI/6;
          ball(u+.71*radius*Math.cos(t),.67+rand()*.1,v+.71*radius*Math.sin(t),.13,.12,.13,i%3?accent:lamp,.55);
        }
        if(!c.park && u!==16 && u!==29)continue;
        // Sculpted multi-tiered 1949 Noir Maple & Jade park trees (no blobby stacked eggs!)
        const h = 3.2 + rand() * 1.4;
        const bark = [0.18, 0.10, 0.065];
        const leanX = (rand() - 0.5) * 0.28, leanZ = (rand() - 0.5) * 0.22;
        // Flared root buttress + 2-segment organic curved trunk
        line([u, 0.45, v], [u + leanX * 0.5, h * 0.52, v + leanZ * 0.5], 0.28, bark, 0, 0.19);
        line([u + leanX * 0.5, h * 0.50, v + leanZ * 0.5], [u + leanX, h, v + leanZ], 0.19, bark, 0, 0.11);
        // 5 spreading primary boughs with layered flat-crowned foliage pads + warm hanging park lanterns
        const boughs = 5;
        for (let j = 0; j < boughs; j++) {
          const ang = j * (Math.PI * 2 / boughs) + rand() * 0.45;
          const reach = 1.15 + rand() * 0.55;
          const bx = u + leanX + Math.cos(ang) * reach;
          const bz = v + leanZ + Math.sin(ang) * reach;
          const by = h + 0.35 + (j % 3) * 0.42 + rand() * 0.25;
          line([u + leanX * 0.85, h * 0.78, v + leanZ * 0.85], [bx, by, bz], 0.095, bark, 0, 0.038);
          // Secondary twig fork
          const tx = bx + Math.cos(ang + 0.55) * 0.55, tz = bz + Math.sin(ang + 0.55) * 0.55, ty = by + 0.32;
          line([bx, by - 0.05, bz], [tx, ty, tz], 0.045, bark, 0, 0.02);
          // Rich multi-tone foliage pads (wide, layered, organic canopy — not tall spheres!)
          const leafA = s < 0
            ? [0.58 + rand() * 0.30, 0.16 + rand() * 0.18, 0.045]  // deep crimson & burnt autumn maple
            : [0.04, 0.32 + rand() * 0.20, 0.22 + rand() * 0.10];  // rich jade-emerald foliage
          const leafTip = s < 0
            ? [0.92, 0.46 + rand() * 0.18, 0.10]                   // warm golden-amber crown tips
            : [0.14, 0.58, 0.42];                                  // sunlit jade crown tips
          ball(bx, by + 0.18, bz, 0.92 + rand() * 0.28, 0.34 + rand() * 0.14, 0.88 + rand() * 0.26, leafA, 0.10);
          ball(tx, ty + 0.14, tz, 0.68 + rand() * 0.22, 0.28 + rand() * 0.10, 0.66 + rand() * 0.20, leafTip, 0.16);
          // Delicate glowing brass fairy-lantern hanging from every 2nd bough
          if (j % 2 === 0) {
            line([bx, by, bz], [bx, by - 0.32, bz], 0.015, gold);
            ball(bx, by - 0.40, bz, 0.09, 0.13, 0.09, lamp, 2.4);
          }
        }
        // Central crowning foliage tier
        const crownCol = s < 0 ? [0.84, 0.34, 0.08] : [0.08, 0.48, 0.34];
        ball(u + leanX, h + 1.38, v + leanZ, 1.05, 0.42, 1.02, crownCol, 0.14);
      }
      // A stepped fountain or an astronomical clock occupies the plaza island.
      const x=25.5;
      disk(x,0,0,2.68,.026,dark);
      for(const radius of [2.28,2.57])b.ring(...pos(x,.029,0),radius,.028,gold,'y',{segs:40,sides:5,g:.5});
      if(c.park){
        disk(x,0,0,1.66,.57,stone,0,1.74);
        disk(x,.57,0,1.75,.09,gold);
        disk(x,.66,0,1.59,.025,[.08,.62,.7],.78);
        disk(x,.67,0,.5,1.7,stone,0,.17);
        disk(x,1.94,0,.24,.37,gold,0,.86);
        ball(x,2.62,0,.28,.41,.28,lamp,2);
        for(let i=0;i<12;i++){
          const t=i*Math.PI/6;
          let prev=[x,2.31,0];
          for(let j=1;j<=7;j++){
            const k=j/7,q=[x+1.4*k*Math.cos(t),2.31+1.35*k-3*k*k,1.4*k*Math.sin(t)];
            line(prev,q,.026,[.29,.82,.92],.98);prev=q;
          }
        }
      }else if(s>0){
        disk(x,0,0,1.36,.41,stone,0,1.16);
        disk(x,.41,0,1.17,.13,gold);
        disk(x,.54,0,.84,1.68,dark,0,.24);
        ball(x,3.6,0,.58,.58,.58,accent,1.65);
        for(let j=0;j<3;j++){
          const t=j*Math.PI/3,d=1.27+.25*j;
          const orbit=k=>[x+d*Math.sin(k*Math.PI/18)*Math.sin(t),3.6+d*Math.cos(k*Math.PI/18),d*Math.sin(k*Math.PI/18)*Math.cos(t)];
          for(let i=0;i<36;i++)line(orbit(i),orbit(i+1),.057,gold,.65);
        }
      }else{
        disk(x,0,0,1.36,.43,stone,0,1.15);
        disk(x,.43,0,.73,2.65,dark,0,.28);
        for(const y of [.54,2.45,2.78])disk(x,y,0,.79,.085,gold);
        b.tube(pos(x-.24,3.9,0),pos(x+.24,3.9,0),1.24,1.24,dark,{sides:32});
        for(const a of [-1,1]){
          const u=x+a*.26;
          b.ring(...pos(u,3.9,0),1.19,.084,gold,'x',{segs:32,sides:6,g:.6});
          for(let i=0;i<12;i++){
            const t=i*Math.PI/6;
            line([u,3.9+.9*Math.cos(t),.9*Math.sin(t)],[u,3.9+1.06*Math.cos(t),1.06*Math.sin(t)],.041,lamp,1.6);
          }
          line([u,3.9,0],[u,4.48,-.41],.055,accent,2);
          line([u,3.9,0],[u,4.25,.82],.039,accent,2);
        }
      }
      for(const u of [13,20,30]){
        for(let i=-6;i<6;i++){
          const p=j=>[u,5.6+j*j*.032,j*.96];
          line(p(i),p(i+1),.023,dark);
          ball(...p(i),.091,.15,.091,i%3?lamp:accent,2);
        }
      }
      return {quarter:c,pos:pos(23,4,0),radius:15,meshes:b.finish(r)};
    });
  }
  V.Quarters={blocks,at,back,constrain,clip,wallHit,build,animate};
})(window.CAVisuals);
