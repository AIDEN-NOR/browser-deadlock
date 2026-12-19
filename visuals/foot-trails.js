// One depth-tested point batch. All silhouettes fade to zero inside the sprite.
(function(V){
  const vs = `
    attribute vec4 posSize, tint;
    attribute float shape;
    uniform mat4 vp;
    uniform float scale;
    varying vec4 color;
    varying float kind;
    void main(){
      gl_Position=vp*vec4(posSize.xyz,1.);
      gl_PointSize=clamp(posSize.w*scale/max(.1,gl_Position.w),1.,180.);
      color=tint; kind=shape;
    }`;
  const fs = `
    precision mediump float;
    uniform float clock;
    varying vec4 color;
    varying float kind;
    float line(vec2 p,vec2 a,vec2 b){
      vec2 v=b-a;
      return length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.));
    }
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float r=length(p);
      float a=1.-smoothstep(.0,1.,r);
      if(kind<.5) {
        a*=a;
      } else if(kind<1.5) {
        a=.48*a+.52*(1.-smoothstep(.1,.45,r));
      } else if(kind<2.5) {
        vec2 q=mat2(.97,.24,-.24,.97)*p;
        float d=length((q-vec2(-.23,.42))*vec2(.72,1.))-.18;
        d=min(d,line(q,vec2(-.02,.4),vec2(-.02,-.64))-.06);
        d=min(d,line(q,vec2(-.02,-.64),vec2(.38,-.3))-.085);
        a=.26*a+.74*(1.-smoothstep(-.05,.05,d));
      } else if(kind<3.5) {
        float d=length(p*vec2(1.7,1.));
        a=1.-smoothstep(.15,.83,d);
      } else if(kind<4.5) {
        vec2 q=p*vec2(1.,3.);
        float d=line(q,vec2(-.8,.24),vec2(-.18,-.18));
        d=min(d,line(q,vec2(-.18,-.18),vec2(.16,.14)));
        d=min(d,line(q,vec2(.16,.14),vec2(.72,-.44)));
        d=min(d,line(q,vec2(-.18,-.18),vec2(-.04,-.7)));
        a=(1.-smoothstep(.01,.115,d))*(1.-smoothstep(.4,.96,length(q)));
      } else if(kind<5.5) {
        float theta=atan(p.y,p.x+.0001);
        float jet=pow(max(0.,cos(theta*5.+sin(theta*3.)+clock*2.)),8.);
        float heat=1.-smoothstep(.06,.32+.61*jet,r);
        gl_FragColor=vec4(mix(color.rgb,vec3(1.,.99,.86),heat),color.a*max(heat,a*a));
        return;
      } else if(kind<6.5) {
        a*=.68+.29*sin(p.x*11.+sin(p.y*8.+clock)*2.+clock);
      } else {
        vec2 q=p;
        q.x+=.125*sin(7.*p.y+clock)*max(0.,-p.y);
        q.y*=p.y<0.?.65:1.2;
        float d=length(q);
        float theta=atan(q.y,q.x+.0001);
        float twist=sin(theta*2.+d*9.-clock);
        float rim=1.-smoothstep(.0,.08,abs(d-.36-.068*twist));
        float hot=1.-smoothstep(.07,.31+.045*twist,d);
        vec3 hue=mix(color.rgb,vec3(1.),hot*.96+rim*.36);
        gl_FragColor=vec4(hue,color.a*min(1.,a*a+hot+rim*.78)*(1.-smoothstep(.7,1.,r)));
        return;
      }
      gl_FragColor=vec4(color.rgb,color.a*a);
    }`;
  const colors=[
    [[.06,.035,.09],[1,.64,.12],[1,.85,.39]],
    [[.05,.83,.5],[.37,1,.76],[.8,1,.9]],
    [[.38,.67,.85],[.32,.83,1],[.85,.98,1]]
  ];
  const red=[1,.13,.22],mint=[.12,1,.59],violet=[.73,.34,1],gold=[1,.68,.12];
  const smoke=[.54,.53,.55],fire=[1,.46,.085];
  const soulColor=o=>o.side===-1?red:o.gift==='heal'?mint:o.gift==='haste'?violet:gold;
  class FootTrails {
    constructor(){
      this.pool=Array.from({length:128},()=>({end:0}));
      this.data=new Float32Array(1024*9);
      this.reset();
    }
    reset(){
      for(const s of this.pool)s.end=0;
      this.head=this.travel=this.step=0;
      this.last=null;this.flights=[];this.blast=null;
    }
    update(g,dt){
      const p=g.player;
      if(!this.last || this.last.hero!==g.selectedHeroId){
        this.reset();
        this.last={x:p.x,z:p.z,hero:g.selectedHeroId};return;
      }
      const dx=p.x-this.last.x,dz=p.z-this.last.z;
      this.last.x=p.x;this.last.z=p.z;
      const dist=Math.hypot(dx,dz);
      const ground=g.interiors?.getGroundHeight(p.x,p.z,p.y)??0;
      if(!dt||dist>2.5||dist/dt<2.6||p.y>ground+.08||Math.abs(p.vy)>.6||
         p.onLadder||p.onZipline||p.slideTimer>0||p.hp<=0||g.victory){
        this.travel=0;return;
      }
      const h=g.selectedHeroId==='maestro_noir'?0:g.selectedHeroId==='sister_sulfur'?1:2;
      const dash=p.dashTimer>0;
      const stride=dash?.68:[1.32,1.19,1.48][h];
      this.travel+=dist;
      if(this.travel<stride)return;
      this.travel%=stride;
      const side=(++this.step%2?1:-1)*(h===2?.23:.15);
      const x=p.x+Math.cos(p.yaw)*side-dx/dist*.05;
      const z=p.z-Math.sin(p.yaw)*side-dz/dist*.05;
      const y=ground+.045+(ground===0?(g.road?.height(x,z)||0):0);
      const emit=(kind,col,size,life,alpha,vx,vy,vz)=>{
        const s=this.pool[this.head++%this.pool.length];
        s.x=x;s.y=y+(kind===4?0:.09);s.z=z;s.kind=kind;s.col=col;s.size=size;
        s.life=life;s.end=g.time+life;s.alpha=alpha;
        const carry=kind===4?0:.78/dt;
        s.vx=vx+dx*carry;s.vy=vy;s.vz=vz+dz*carry;
      };
      const c=colors[h],rand=()=>Math.random()-.5;
      if(dash && ground===0 && g.road?.scarred(x,z)){
        for(let i=0;i<4;i++)emit(0,[.48,.39,.33],.56,.52,.52,rand()*2,.8+Math.random(),rand()*2);
      }
      for(let j=0;j<3;j++)
        emit(0,c[0],.48+Math.random()*.38,.55+j*.09,h===0?.58:.34,rand()*.65,.75+Math.random()*.7,rand()*.65);
      for(let j=0;j<(dash?10:h===2?7:4);j++)
        emit(h===2?3:1,c[1+j%2],.04+Math.random()*.065,.34+Math.random()*.34,.97,
          rand()*1.55-dx/dist*.4,h===2?1.6+Math.random()*1.5:1.2+Math.random()*1.5,rand()*1.55-dz/dist*.4);
      if(h===0&&this.step%2)emit(2,c[2],.23,.78,1,side*3,2.4,-.08);
      if(h===2&&ground===0)emit(4,[.025,.04,.07],.85,.89,.93,0,0,0);
    }
    shot(origin,time,col){
      this.blast={origin,time,col};
    }
    absorb(orb,time,deny=false){
      if(this.flights.length>=16)this.flights.shift();
      this.flights.push({x:orb.x,y:orb.y,z:orb.z,time,deny,col:deny?red:soulColor(orb)});
    }
    combat(g,time,n){
      const a=this.data;
      function dot(x,y,z,size,c,alpha,kind=1){
        if(n>=a.length||alpha<=0)return;
        a[n++]=x;a[n++]=y;a[n++]=z;a[n++]=size;
        a[n++]=c[0];a[n++]=c[1];a[n++]=c[2];a[n++]=alpha;a[n++]=kind;
      }
      const b=this.blast;
      if(b && time-b.time<.5){
        const t=time-b.time,u=t*2;
        if(t<.055)b.origin=g.getMuzzlePos();
        const [x,y,z]=b.origin;
        for(let i=0;i<4;i++){
          const drift=u*(.4+i*.13);
          dot(x+Math.sin(i*4+u)*drift*.32,y+drift,z+Math.cos(i)*drift*.4,
              .21+drift,smoke,.26*(1-u)**2,6);
        }
        if(t<.09){
          const [mx,my,mz]=g.getMuzzlePos(),k=1-t/.09;
          dot(mx,my,mz,1.9,b.col,.55*k,0);
          for(let i=4;i>0;i--){
            const length=i*.14*k;
            dot(mx+Math.sin(g.player.yaw)*length,my,mz+Math.cos(g.player.yaw)*length,
                (.72-i*.11)*k,fire,k,5);
          }
          dot(mx,my,mz,1.32*Math.sqrt(k),fire,Math.min(1,k*2),5);
        }
        for(let i=0;i<8;i++){
          const d=t*(1+i*.36);
          dot(x+d*Math.cos(i*2.4),y+d*Math.sin(i*2.4)-5*t*t,z+d*.6,.056,fire,1-t/.18);
        }
      }
      for(const o of g.soulOrbs){
        if(!o.alive)continue;
        const c=soulColor(o),phase=time*4+o.id;
        dot(o.x,o.y,o.z,1.82+.09*Math.sin(phase),c,1,7);
      }
      const p=g.player;
      for(let j=this.flights.length-1;j>=0;j--){
        const f=this.flights[j],t=(time-f.time)/.46;
        if(t>=1){this.flights.splice(j,1);continue}
        for(let i=0;i<14;i++){
          const angle=i*2.4,d=Math.sqrt(t)*(f.deny?1.27:.66);
          dot(f.x+d*Math.cos(angle),f.y+d*Math.sin(angle)+t*.36,f.z+d*Math.sin(i),.115,f.col,(1-t)**2);
        }
        if(f.deny)continue;
        for(let i=20;i>=0;i--){
          const u=t*1.36-i*.018;
          if(u<0||u>1)continue;
          const k=u*u*(3-2*u),arc=Math.sin(u*Math.PI),w=1-i/21;
          dot(f.x+(p.x-f.x)*k+arc*.64,f.y+(p.y+1.3-f.y)*k+arc*.93,
              f.z+(p.z-f.z)*k,.09+w*.26,f.col,w*(1-k*k));
        }
      }
      for(const o of g.soulOrbs){
        if(!o.alive)continue;
        const c=soulColor(o);
        for(let i=0;i<7;i++){
          const h=(time*1.2+i/7)%1,q=h*5+o.id+i*2.4;
          dot(o.x+.45*Math.cos(q),o.y+h-.35,o.z+.42*Math.sin(q),.1,c,Math.sin(h*Math.PI));
        }
      }
      return n;
    }
    init(gl){
      const prog=gl.createProgram();
      for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
        const sh=gl.createShader(type);
        gl.shaderSource(sh,src);gl.compileShader(sh);gl.attachShader(prog,sh);gl.deleteShader(sh);
      }
      ['posSize','tint','shape'].forEach((name,i)=>gl.bindAttribLocation(prog,i,name));
      gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS)){
        console.warn(gl.getProgramInfoLog(prog));gl.deleteProgram(prog);this.failed=true;return;
      }
      this.clock=gl.getUniformLocation(prog,'clock');this.prog=prog;this.vp=gl.getUniformLocation(prog,'vp');this.scale=gl.getUniformLocation(prog,'scale');
      this.buffer=gl.createBuffer();
    }
    render(r,time,g){
      if(this.failed)return;
      const a=this.data;
      let n=0;
      for(const s of this.pool){
        if(s.end<=time)continue;
        const t=s.life-(s.end-time),u=t/s.life;
        const rise=t*s.vy-(s.kind===3?4.9*t*t:0);
        if(rise<0)continue;
        a[n++]=s.x+t*s.vx;a[n++]=s.y+rise;a[n++]=s.z+t*s.vz;
        a[n++]=s.size*(s.kind===0?.52+u:1);
        a[n++]=s.col[0];a[n++]=s.col[1];a[n++]=s.col[2];
        a[n++]=s.alpha*Math.min(1,u*9)*(1-u*u);a[n++]=s.kind;
      }
      if(g)n=this.combat(g,time,n);
      if(!n)return;
      const gl=r.gl;
      if(!this.prog)this.init(gl);
      if(!this.prog)return;
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.vp,false,r.vpMat);
      gl.uniform1f(this.clock,(time*6)%(Math.PI*2));
      gl.uniform1f(this.scale,gl.drawingBufferHeight*r.projMat[5]*.5);
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,a.subarray(0,n),gl.DYNAMIC_DRAW);
      for(let i=0;i<3;i++){
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i,i===2?1:4,gl.FLOAT,false,36,i*16);
      }
      gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      gl.drawArrays(gl.POINTS,0,n/9);
      gl.depthMask(true);
      for(let i=0;i<3;i++)gl.disableVertexAttribArray(i);
      gl.useProgram(r.prog);r.boundMesh=null;
    }
  }
  V.FootTrails=FootTrails;
})(window.CAVisuals=window.CAVisuals||{});
