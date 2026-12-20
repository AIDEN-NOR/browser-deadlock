// Two U-shaped storm galleries. Local u increases away from the avenue.
(function(V){
  const start=35, bend=43, end=48, width=2.35, depth=3.8, clearance=4.5;
  const routes=[-1,1].map(side=>{
    const [a,b]=V.Quarters.blocks.filter(c=>c.side===side);
    return {side,a,b,name:side<0?'Котельная':'Бирюзовый коллектор'};
  });
  const route=x=>routes[x<0?0:1];
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const grade=u=>-depth*clamp((u-start)/(bend-start),0,1);
  function offset(c,z){return Math.min(Math.abs(z-c.a.z),Math.abs(z-c.b.z));}
  function contains(x,z,m=0){
    const u=Math.abs(x),c=route(x);
    return u>=start && u<=end-m && z>=c.a.z-width+m && z<=c.b.z+width-m &&
      (u>=bend+m || offset(c,z)<=width-m);
  }
  function constrain(p,previousZ=p.z){
    const u=Math.abs(p.x),c=route(p.x),w=width-.5;
    if(u<start-.8)return false;
    const z0=c.a.z,z1=c.b.z;
    if(u>=bend+.5 || (u>bend-3 && offset(c,previousZ)>w && previousZ>z0 && previousZ<z1)){
      p.x=c.side*clamp(u,bend+.5,end-.5);
      p.z=clamp(p.z,z0-w,z1+w);
      return true;
    }
    const z=Math.abs(previousZ-z0)<Math.abs(previousZ-z1)?z0:z1;
    if(Math.abs(p.z-z)>w && u<=start-.01)return false;
    if(Math.abs(previousZ-z)>w && u<start+3){
      p.x=c.side*(start-.8);
      return false;
    }
    p.z=clamp(p.z,z-w,z+w);
    return true;
  }
  // Sample the boom from the shoulder to avoid crossing the ramp soffit at corners.
  function camera(p,eye){
    if(Math.abs(p.x)<start-5 || (Math.abs(p.x)<start && Math.abs(eye[0])<start-.2))return false;
    const dx=eye[0]-p.x,dz=eye[2]-p.z, y=p.y+1.46;
    const dy=eye[1]-y;
    for(let i=1;i<=32;i++){
      const k=i/32,x=p.x+dx*k,z=p.z+dz*k,h=y+dy*k,u=Math.abs(x);
      if(u<start-.16){
        if(offset(route(x),z)<5.4)continue;
      }else if(contains(Math.sign(x)*Math.max(start,u),z,.19)&&h>grade(u)+.2&&h<grade(u)+clearance-.38)continue;
      const t=(i-1)/32;
      eye[0]=p.x+dx*t;eye[1]=y+dy*t;eye[2]=p.z+dz*t;
      break;
    }
    return true;
  }
  // Intersect gallery side walls, floor, ceiling and both sloped approaches.
  function hit(ray,limit){
    let result=null;
    for(const c of routes){
      const u=c.side*ray.ox,du=c.side*ray.dx, z0=c.a.z,z1=c.b.z;
      if(Math.max(u,u+du*limit)<start)continue;
      function face(t,n,lo,hi,a,b){
        if(!(t>.01 && t<limit))return;
        const x=u+du*t,z=ray.oz+t*ray.dz,y=ray.oy+t*ray.dy;
        if(x<lo-.001||x>hi+.001||z<a-.001||z>b+.001||y<grade(x)-.001||y>grade(x)+clearance+.001)return;
        result={kind:n[1]>0?'ground':'wall',t,normal:n,point:[c.side*x,y,z]};limit=t;
      }
      face((end-u)/du,[-c.side,0,0],bend,end,z0-width,z1+width);
      face((bend-u)/du,[c.side,0,0],bend,end,z0+width,z1-width);
      for(const z of [z0,z1]){
        for(const d of [-1,1]){
          const outer=(z===z0)===(d<0);
          face((z+d*width-ray.oz)/ray.dz,[0,0,-d],start,outer?end:bend,z-width,z+width);
        }
        const slope=depth/(bend-start),len=Math.hypot(1,slope);
        for(const h of [0,clearance]){
          const d=h?-1:1;
          face((h-ray.oy-slope*(u-start))/(ray.dy+slope*du),[d*c.side*slope/len,d/len,0],start,bend,z-width,z+width);
        }
      }
      for(const h of [0,clearance])face((h-depth-ray.oy)/ray.dy,[0,h?-1:1,0],bend,end,z0-width,z1+width);
    }
    return result;
  }
  function build(renderer){
    return routes.map(c=>{
      const b=new V.MeshBatch(),s=c.side,z0=c.a.z,z1=c.b.z;
      const brick=s<0?[.36,.18,.13]:[.12,.29,.29], iron=[.085,.1,.13],gold=[.78,.44,.17];
      const chalk=[.47,.43,.38],light=s<0?[1,.52,.16]:[.15,.95,.9];
      const box=(x,y,z,w,h,d,col,g=0)=>b.box(s*x,y,z,w,h,d,col,{g});
      const pipe=(x,y,z,X,Y,Z,r,col,g=0)=>b.tube([s*x,y,z],[s*X,Y,Z],r,r,col,{sides:10,g});
      for(const z of [z0,z1]){
        // Inset lintel with three luminous downward chevrons.
        for(const a of [-1,1]){
          box(35,2.4,z+a*4.15,.52,4.8,3.6,brick);
          box(34.68,2.21,z+a*2.52,.27,4.42,.37,iron);
          box(34.51,2.23,z+a*2.49,.07,4,.085,light,2);
          box(39,.45,z+a*(width+.17),8,8.9,.34,brick);
          pipe(35,1,z+a*2.17,43,-2.8,z+a*2.17,.063,gold);
          pipe(35,.19,z+a*2.23,43,-3.61,z+a*2.23,.038,light,1.35);
          for(let j=0;j<9;j++)pipe(35+j,grade(35+j),z+a*2.17,35+j,grade(35+j)+1,z+a*2.17,.036,iron);
        }
        box(35,8.3,z,.64,7.6,12,brick);
        box(34.5,4.98,z,.48,1.17,5.6,iron);
        for(const j of [-1,0,1])for(const a of [-1,1])
          pipe(34.22,5.19,z+j*1.23+a*.48,34.22,4.8,z+j*1.23,.059,light,2);
        for(let i=-3;i<=3;i++){
          box(34.63,8.3,z+i*1.5,.18,2.7,1.22,iron);
          for(const a of [-1,1])box(34.51,8.3,z+i*1.5+a*.28,.08,2.25,.48,light,.41);
        }
        for(let i=0;i<20;i++){
          const x=start+.4*i,y=grade(x+.2);
          box(x+.2,y-.15,z,.405,.3,4.72,i%2?chalk:[.35,.33,.32]);
          box(x+.37,y+.008,z,.05,.024,4.42,gold,.3);
          box(x+.2,y+clearance+.16,z,.42,.33,4.8,iron);
          if(i%5===2)box(x+.2,y+4.25,z,.21,.1,2.4,light,1.7);
        }
        box(45.5,-1.6,z+(z===z0?-1:1)*(width+.15),5,4.6,.3,brick);
      }
      // Twin service mains with couplings, control wheels and inset pressure gauges.
      for(const y of [-2.32,-2.83]){
        pipe(43.27,y,z0+width,43.27,y,z1-width,.19,iron);
        for(let z=z0+3;z<z1-2.5;z+=2)pipe(43.27,y,z,43.27,y,z+.13,.235,gold);
      }
      for(const z of [z0+6,z0+14,z0+22]){
        pipe(43.27,-2.34,z,43.27,-1.34,z,.135,gold);
        pipe(43.27,-1.74,z,43.59,-1.74,z,.1,gold);
        b.ring(s*43.59,-1.74,z,.34,.048,[.86,.13,.06],'x',{segs:16,sides:6});
        for(let j=0;j<3;j++){
          const a=j*Math.PI/3,dy=.34*Math.sin(a),dz=.34*Math.cos(a);
          pipe(43.59,-1.74-dy,z-dz,43.59,-1.74+dy,z+dz,.028,gold);
        }
        pipe(43.22,-1.1,z,43.52,-1.1,z,.23,iron);
        pipe(43.52,-1.1,z,43.54,-1.1,z,.19,[.94,.83,.62],.6);
        pipe(43.56,-1.1,z,43.56,-.98,z+.09,.018,iron);
      }
      const mid=(z0+z1)/2;
      box(45.5,.9,mid,5.2,.4,33,iron);
      box(48.2,-1.6,mid,.4,4.8,33,brick);
      box(42.8,-1.6,mid,.4,4.8,28-2*width,brick);
      for(let j=0;j<33;j++){
        const z=mid-16+j;
        box(45.5,-3.93,z,5.03,.26,1,[.19,.21,.24]);
        box(45.5,-3.785,z,.57,.03,.96,iron);
        for(let i=0;i<6;i++)box(45.5,-3.76,z-.4+i*.16,.54,.026,.049,brick);
      }
      for(const a of [-1,1]){
        const x=45.5+a*2.21;
        const inset=a<0?width:-width;
        for(const y of [-.3,.14])pipe(x,y,z0+inset,x,y,z1-inset,.17,a>0?gold:iron);
        box(45.5+a*1.88,-3.78,mid,.06,.03,32.6,light,1);
      }
      for(let i=0;i<=7;i++){
        const z=z0+4*i;
        box(45.5,.33,z,5,.37,.45,iron);
        box(45.5,.04,z,1.65,.16,.28,light,2);
        for(const a of [-1,1]){
          if(a<0&&(i===0||i===7))continue;
          const x=45.5+a*2.38;
          box(x,-1.66,z,.31,4.3,.37,iron);
          pipe(x-a*.19,-2.8,z,x-a*.19,-1.4,z,.047,light,1.65);
          pipe(x-a*.96,.21,z,x,-1.09,z,.13,gold);
        }
        if(i===0||i===7){
          for(const a of [-1,1]){
            const dir=i?-1:1;
            pipe(47.82,-1.48+a*.4,z,47.82,-1.48,z+dir*.48,.075,light,2);
            const wall=z-dir*(width-.12);
            pipe(45.65,-1.54+a*.44,wall,45.12,-1.54,wall,.075,light,2);
          }
        }else{
          b.ring(s*47.91,-1.68,z+1.9,.66,.09,gold,'x',{segs:18,sides:6});
          for(let j=-2;j<=2;j++)box(47.88,-1.68,z+1.9+j*.21,.13,1.04,.055,iron);
        }
      }
      return {pos:[s*41,0,mid],radius:23,quarter:{z:mid},meshes:b.finish(renderer)};
    });
  }
  function direction(p){
    const c=route(p.x), u=Math.abs(p.x),nearA=p.z<(c.a.z+c.b.z)/2;
    const here=nearA?c.a:c.b;
    if(u<start){
      if(u<29||Math.abs(p.z-here.z)>3)return '';
      return '↓  Подвал · '+(nearA?c.b:c.a).name;
    }
    const ahead=Math.cos(p.yaw);
    const target=u<bend && Math.sin(p.yaw)*c.side>.25 ? (nearA?c.b:c.a)
      : u>=bend && Math.abs(ahead)>.5 ? (ahead>0?c.b:c.a) : here;
    const dist=target===here && u<bend ? u-start : Math.max(0,bend-u)+Math.abs(target.z-p.z)+bend-start;
    return target.name+' · '+Math.ceil(dist)+' м';
  }
  V.Cellars={direction,routes,route,contains,grade,constrain,camera,hit,build,start,bend,end,width,clearance};
})(window.CAVisuals);
