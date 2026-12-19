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
      } else {
        vec2 q=p*vec2(1.,3.);
        float d=line(q,vec2(-.8,.24),vec2(-.18,-.18));
        d=min(d,line(q,vec2(-.18,-.18),vec2(.16,.14)));
        d=min(d,line(q,vec2(.16,.14),vec2(.72,-.44)));
        d=min(d,line(q,vec2(-.18,-.18),vec2(-.04,-.7)));
        a=(1.-smoothstep(.01,.115,d))*(1.-smoothstep(.4,.96,length(q)));
      }
      gl_FragColor=vec4(color.rgb,color.a*a);
    }`;
  const colors=[
    [[.06,.035,.09],[1,.64,.12],[1,.85,.39]],
    [[.05,.83,.5],[.37,1,.76],[.8,1,.9]],
    [[.38,.67,.85],[.32,.83,1],[.85,.98,1]]
  ];
  class FootTrails {
    constructor(){
      this.pool=Array.from({length:128},()=>({end:0}));
      this.data=new Float32Array(128*9);
      this.reset();
    }
    reset(){
      for(const s of this.pool)s.end=0;
      this.head=this.travel=this.step=0;
      this.last=null;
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
      if(dash && ground===0 && g.road?.scarred(x,z)){
        for(let i=0;i<4;i++)emit(0,[.48,.39,.33],.56,.52,.52,rand()*2,.8+Math.random(),rand()*2);
      }
      const c=colors[h],rand=()=>Math.random()-.5;
      for(let j=0;j<3;j++)
        emit(0,c[0],.48+Math.random()*.38,.55+j*.09,h===0?.58:.34,rand()*.65,.75+Math.random()*.7,rand()*.65);
      for(let j=0;j<(dash?10:h===2?7:4);j++)
        emit(h===2?3:1,c[1+j%2],.04+Math.random()*.065,.34+Math.random()*.34,.97,
          rand()*1.55-dx/dist*.4,h===2?1.6+Math.random()*1.5:1.2+Math.random()*1.5,rand()*1.55-dz/dist*.4);
      if(h===0&&this.step%2)emit(2,c[2],.23,.78,1,side*3,2.4,-.08);
      if(h===2&&ground===0)emit(4,[.025,.04,.07],.85,.89,.93,0,0,0);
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
      this.prog=prog;this.vp=gl.getUniformLocation(prog,'vp');this.scale=gl.getUniformLocation(prog,'scale');
      this.buffer=gl.createBuffer();
    }
    render(r,time){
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
      if(!n)return;
      const gl=r.gl;
      if(!this.prog)this.init(gl);
      if(!this.prog)return;
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.vp,false,r.vpMat);
      gl.uniform1f(this.scale,gl.drawingBufferHeight*r.projMat[5]*.5);
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,a,gl.DYNAMIC_DRAW);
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
