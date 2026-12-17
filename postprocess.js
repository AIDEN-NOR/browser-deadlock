// Cursed Apple — WebGL 1 scene-linear post chain. No canvas upload or dependencies.
(() => {
'use strict';
const vertex = `attribute vec2 pos; varying mediump vec2 uv;
void main(){uv=pos*.5+.5; gl_Position=vec4(pos,0.,1.);}`;
const head = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying mediump vec2 uv;
uniform highp sampler2D src;
`;
// Interpolate in highp on capable devices, including the vertex/fragment interface.
const bright = `uniform float threshold;
void main(){vec3 c=texture2D(src,uv).rgb; float peak=max(max(c.r,c.g),c.b);
float k=max(.001,threshold*.3), s=clamp(peak-threshold+k,0.,2.*k);
float gain=max(peak-threshold,s*s/(4.*k))/max(.0001,peak);
gl_FragColor=vec4(c*gain,1.);}`;
const blur = `uniform vec2 stepUV;
void main(){vec3 c=texture2D(src,uv).rgb*.227027;
c+=(texture2D(src,uv+1.384615*stepUV).rgb+texture2D(src,uv-1.384615*stepUV).rgb)*.316216;
c+=(texture2D(src,uv+3.230769*stepUV).rgb+texture2D(src,uv-3.230769*stepUV).rgb)*.070270;
gl_FragColor=vec4(c,1.);}`;
const composite = `uniform highp sampler2D bloom;
uniform float strength, exposure, gammaInv, aces, aspect, chroma, grain, vignette, time;
void main(){vec2 dir=(uv-.5)*vec2(aspect,1.); float d=length(dir);vec2 ca=dir*chroma*d;
vec3 c=texture2D(src,uv).rgb;
if(chroma>0.){c.r=texture2D(src,uv+ca).r;c.b=texture2D(src,uv-ca).b;}
if(strength>0.) c+=texture2D(bloom,uv).rgb*strength;
c=clamp(c*exposure,0.,100.);
// Algebraically equivalent ACES fit, factored to avoid mediump overflow.
if(aces>.5)c=(2.51*c+.03)/(2.43*c+.59+.14/max(c,vec3(.00001)));
// Split tone: restrained cool shadows and amber highlights, after the shoulder.
float tone=dot(c,vec3(.2126,.7152,.0722));
c*=mix(vec3(.94,.97,1.02),vec3(1.015,.995,.965),smoothstep(.06,.8,tone));
c=clamp(c,0.,1.)*(1.-vignette*smoothstep(.25,1.,d*1.6));
c=pow(c,vec3(gammaInv));
vec2 p=mod(gl_FragCoord.xy,128.); float n=fract(52.9829*fract(dot(p,vec2(.06711,.00584))+time));
gl_FragColor=vec4(c+(n-.5)*grain,1.);}`;
// Quality FXAA: local contrast rejection, edge orientation, bidirectional span search,
// polarity test and a bounded subpixel correction. Samples display-encoded RGB.
function fxaa(high){return `uniform vec2 px;
float Y(vec2 p){return dot(texture2D(src,p).rgb,vec3(.299,.587,.114));}
void main(){vec3 rgb=texture2D(src,uv).rgb;float m=dot(rgb,vec3(.299,.587,.114));
vec2 x=vec2(px.x,0.),y=vec2(0.,px.y);
float n=Y(uv+y),s=Y(uv-y),e=Y(uv+x),w=Y(uv-x);
float hi=max(m,max(max(n,s),max(e,w))),lo=min(m,min(min(n,s),min(e,w))),range=hi-lo;
if(range<max(${high?'.0312':'.0625'},hi*${high?'.125':'.20'})){gl_FragColor=vec4(rgb,1.);return;}
float ne=Y(uv+x+y),nw=Y(uv-x+y),se=Y(uv+x-y),sw=Y(uv-x-y);
float h=abs(nw+sw-2.*w)+2.*abs(n+s-2.*m)+abs(ne+se-2.*e);
float v=abs(nw+ne-2.*n)+2.*abs(w+e-2.*m)+abs(sw+se-2.*s);
bool horiz=h>=v; vec2 along=horiz?x:y, across=horiz?y:x;
float a=horiz?n:e,b=horiz?s:w;if(abs(b-m)>abs(a-m)){a=b;across=-across;}
float mid=.5*(a+m), stop=max(.00001,.25*abs(a-m)); vec2 base=uv+.5*across;
float left=1.,right=1.,dl=0.,dr=0.;bool l=false,r=false;
for(int i=0;i<${high?8:3};++i){if(!l){dl=Y(base-left*along)-mid;l=abs(dl)>=stop;}
if(!r){dr=Y(base+right*along)-mid;r=abs(dr)>=stop;}if(l&&r)break;
float stride=i<2?1.:(i<5?2.:4.);if(!l)left+=stride;if(!r)right+=stride;}
bool first=left<right;float off=.5-min(left,right)/(left+right);
if(!(first?l:r)||(((first?dl:dr)<0.)==(m-mid<0.)))off=0.;
float sub=clamp(abs((2.*(n+s+e+w)+ne+nw+se+sw)/12.-m)/range,0.,1.);
sub=sub*sub*(3.-2.*sub);off=max(off,sub*sub*.40);
gl_FragColor=vec4(texture2D(src,uv+across*off).rgb,1.);}`;}
const presets={low:[false,'low',false],medium:[true,'low',false],high:[true,'high',true],ultra:[true,'high',true]};
class CursedApplePostProcess {
 constructor(canvas,gl,options={}){
  this.srcCanvas=canvas; this.gl=gl;this.params=Object.assign({enabled:true,fxaaEnabled:true,fxaaQuality:'high',hdrEnabled:true,toneMapping:'aces',exposure:1,gamma:2.2,bloomStrength:.65,bloomThreshold:1,bloomRadius:2.2,vignette:.28,chroma:.0014,grain:.018},options);
  this.lost=e=>{e.preventDefault();this.initialized=false;this.capturing=false;this.targets=null;this.hdrActive=false;};
  this.restored=()=>this.init(); canvas.addEventListener('webglcontextlost',this.lost);canvas.addEventListener('webglcontextrestored',this.restored);
  try{this.init();}catch(e){this.dispose();throw e;}
 }
 init(){const g=this.gl;this.programs=[];this.targets=null;this.key='';this.capturing=false;this.hdrActive=false;
  const hf=g.getExtension('OES_texture_half_float');g.getExtension('EXT_color_buffer_half_float');this.half=hf&&hf.HALF_FLOAT_OES;this.halfLinear=!!g.getExtension('OES_texture_half_float_linear');this.vaoExt=g.getExtension('OES_vertex_array_object');this.depthTexExt=g.getExtension('WEBGL_depth_texture');
  const hi=g.getShaderPrecisionFormat(g.FRAGMENT_SHADER,g.HIGH_FLOAT).precision>0;
  const compile=(body,names)=>{const p=g.createProgram();try{for(const [type,raw] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,head+body]]){const sh=g.createShader(type);try{const code=hi?raw.replace('varying mediump','varying highp'):raw.replaceAll('highp sampler','mediump sampler');g.shaderSource(sh,code);g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh));g.attachShader(p,sh);}finally{g.deleteShader(sh);}}g.bindAttribLocation(p,0,'pos');g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));}catch(e){g.deleteProgram(p);throw e;}this.programs.push(p);const obj={p};for(const n of names.split(' '))obj[n]=g.getUniformLocation(p,n);return obj;};
  this.bright=compile(bright,'src threshold');this.blur=compile(blur,'src stepUV');this.comp=compile(composite,'src bloom strength exposure gammaInv aces aspect chroma grain vignette time');this.aa=[false,true].map(h=>compile(fxaa(h),'src px'));
  const buf=g.getParameter(g.ARRAY_BUFFER_BINDING);this.vbo=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,this.vbo);g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);
  const ext=this.vaoExt;if(ext){const old=g.getParameter(ext.VERTEX_ARRAY_BINDING_OES);this.vao=ext.createVertexArrayOES();ext.bindVertexArrayOES(this.vao);this.attribute();ext.bindVertexArrayOES(old);}g.bindBuffer(g.ARRAY_BUFFER,buf);this.initialized=true;
 }
 attribute(){const g=this.gl;g.bindBuffer(g.ARRAY_BUFFER,this.vbo);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);}
 setPreset(name){const v=presets[String(name).toLowerCase()];if(!v)throw RangeError('Unknown graphics preset: '+name);[this.params.fxaaEnabled,this.params.fxaaQuality,this.params.hdrEnabled]=v;}
 resize(){this.width=this.gl.drawingBufferWidth;this.height=this.gl.drawingBufferHeight;} // Defer allocation until capture, after all resize events.
 free(t){if(!t)return;const g=this.gl;if(t.colorOnlyFbo)g.deleteFramebuffer(t.colorOnlyFbo);for(const x of t.items){g.deleteFramebuffer(x.f);g.deleteTexture(x.t);if(x.z)g.deleteRenderbuffer(x.z);if(x.depthTex)g.deleteTexture(x.depthTex);}}
 allocate(w,h,type,bloomOn,aaOn){const g=this.gl,t={items:[]};const target=(w,h,type,depth)=>{const a={w,h,t:g.createTexture(),f:g.createFramebuffer()};t.items.push(a);if(!a.t||!a.f)throw Error('Target allocation failed');g.bindTexture(g.TEXTURE_2D,a.t);const filter=type===g.UNSIGNED_BYTE||this.halfLinear?g.LINEAR:g.NEAREST;for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,filter);for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,k,g.CLAMP_TO_EDGE);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,w,h,0,g.RGBA,type,null);g.bindFramebuffer(g.FRAMEBUFFER,a.f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,a.t,0);if(depth){let ok=false;if(this.depthTexExt){const dt=g.createTexture();if(dt){g.bindTexture(g.TEXTURE_2D,dt);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT,w,h,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,dt,0);if(g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE){a.depthTex=dt;ok=true;}else{g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,null,0);g.deleteTexture(dt);}}}if(!ok){a.z=g.createRenderbuffer();if(!a.z)throw Error('Depth allocation failed');g.bindRenderbuffer(g.RENDERBUFFER,a.z);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,w,h);g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,a.z);}}if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Incomplete postprocess framebuffer');return a;};
  try{t.scene=target(w,h,type,true);if(t.scene.depthTex){const cf=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,cf);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,t.scene.t,0);if(g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE)t.colorOnlyFbo=cf;else g.deleteFramebuffer(cf);}if(bloomOn){const bw=Math.max(1,w>>1),bh=Math.max(1,h>>1);t.a=target(bw,bh,type,false);t.b=target(bw,bh,type,false);}if(aaOn)t.display=target(w,h,g.UNSIGNED_BYTE,false);return t;}catch(e){this.free(t);throw e;}
 }
 getDepthTexture(){return this.capturing&&this.targets&&this.targets.scene?this.targets.scene.depthTex||null:null;}
 bindSceneColorOnly(){if(!this.capturing||!this.targets||!this.targets.colorOnlyFbo)return false;const g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,this.targets.colorOnlyFbo);g.viewport(0,0,this.width,this.height);return true;}
 bindScene(){if(!this.capturing||!this.targets||!this.targets.scene)return false;const g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,this.targets.scene.f);g.viewport(0,0,this.width,this.height);return true;}
 beginScene(){const g=this.gl,p=this.params;if(!this.initialized||this.capturing)return false;if(!p.enabled){this.free(this.targets);this.targets=null;this.key='';this.hdrActive=false;return false;}this.resize();const w=this.width,h=this.height;if(!w||!h)return false;const bloom=p.bloomStrength>0,aa=!!p.fxaaEnabled,key=[w,h,!!p.hdrEnabled,bloom,aa].join(':');this.output=g.getParameter(g.FRAMEBUFFER_BINDING);
  if(this.key!==key){const tex=g.getParameter(g.TEXTURE_BINDING_2D),rb=g.getParameter(g.RENDERBUFFER_BINDING);this.free(this.targets);this.targets=null;this.hdrActive=false;try{if(p.hdrEnabled&&this.half){try{this.targets=this.allocate(w,h,this.half,bloom,aa);this.hdrActive=true;}catch(e){console.warn('HDR unavailable; trying RGBA8:',e.message);}}if(!this.targets)this.targets=this.allocate(w,h,g.UNSIGNED_BYTE,bloom,aa);}catch(e){console.warn('Postprocessing unavailable:',e.message);}finally{g.bindFramebuffer(g.FRAMEBUFFER,this.output);g.bindRenderbuffer(g.RENDERBUFFER,rb);g.bindTexture(g.TEXTURE_2D,tex);}this.key=key;}
  if(!this.targets)return false;g.bindFramebuffer(g.FRAMEBUFFER,this.targets.scene.f);this.capturing=true;return true;
 }
 render(time=0){if(!this.capturing)return;this.capturing=false;const g=this.gl,t=this.targets,p=this.params,ext=this.vaoExt;
  const caps=[g.BLEND,g.DEPTH_TEST,g.STENCIL_TEST,g.CULL_FACE,g.SCISSOR_TEST,g.SAMPLE_COVERAGE,g.SAMPLE_ALPHA_TO_COVERAGE],on=caps.map(c=>g.isEnabled(c));const vp=g.getParameter(g.VIEWPORT),mask=g.getParameter(g.COLOR_WRITEMASK),prog=g.getParameter(g.CURRENT_PROGRAM),unit=g.getParameter(g.ACTIVE_TEXTURE),buf=g.getParameter(g.ARRAY_BUFFER_BINDING),vao=ext&&g.getParameter(ext.VERTEX_ARRAY_BINDING_OES);
  const attrib=ext?null:[g.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING,g.VERTEX_ATTRIB_ARRAY_SIZE,g.VERTEX_ATTRIB_ARRAY_TYPE,g.VERTEX_ATTRIB_ARRAY_NORMALIZED,g.VERTEX_ATTRIB_ARRAY_STRIDE,g.VERTEX_ATTRIB_ARRAY_ENABLED].map(k=>g.getVertexAttrib(0,k));const offset=ext?0:g.getVertexAttribOffset(0,g.VERTEX_ATTRIB_ARRAY_POINTER);
  const bindings=[0,1].map(i=>{g.activeTexture(g.TEXTURE0+i);return g.getParameter(g.TEXTURE_BINDING_2D);});
  const pass=(shader,target,src)=>{g.bindFramebuffer(g.FRAMEBUFFER,target?target.f:this.output);g.viewport(0,0,target?target.w:this.width,target?target.h:this.height);g.useProgram(shader.p);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,src.t);g.uniform1i(shader.src,0);};const draw=()=>g.drawArrays(g.TRIANGLES,0,3);
  try{caps.forEach(c=>g.disable(c));g.colorMask(true,true,true,true);if(ext)ext.bindVertexArrayOES(this.vao);else this.attribute();
   if(t.a){pass(this.bright,t.a,t.scene);g.uniform1f(this.bright.threshold,Math.max(0,p.bloomThreshold));draw();pass(this.blur,t.b,t.a);g.uniform2f(this.blur.stepUV,p.bloomRadius/t.a.w,0);draw();pass(this.blur,t.a,t.b);g.uniform2f(this.blur.stepUV,0,p.bloomRadius/t.a.h);draw();}
   const c=this.comp;pass(c,t.display,t.scene);g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,(t.a||t.scene).t);g.uniform1i(c.bloom,1);g.uniform1f(c.strength,t.a?p.bloomStrength:0);g.uniform1f(c.exposure,Math.max(0,p.exposure));g.uniform1f(c.gammaInv,1/Math.max(.1,p.gamma));g.uniform1f(c.aces,p.toneMapping==='aces'?1:0);g.uniform1f(c.aspect,p.aspect??this.width/this.height);g.uniform1f(c.chroma,p.chroma);g.uniform1f(c.grain,p.grain);g.uniform1f(c.vignette,p.vignette);g.uniform1f(c.time,(time*.173)%1);draw();
   if(t.display){const s=this.aa[p.fxaaQuality==='low'?0:1];pass(s,null,t.display);g.uniform2f(s.px,1/this.width,1/this.height);draw();}
  }finally{if(ext)ext.bindVertexArrayOES(vao);else{if(attrib[0]){g.bindBuffer(g.ARRAY_BUFFER,attrib[0]);g.vertexAttribPointer(0,...attrib.slice(1,5),offset);}if(!attrib[5])g.disableVertexAttribArray(0);}g.bindBuffer(g.ARRAY_BUFFER,buf);bindings.forEach((v,i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,v);});g.activeTexture(unit);g.useProgram(prog);g.bindFramebuffer(g.FRAMEBUFFER,this.output);g.viewport(...vp);g.colorMask(...mask);caps.forEach((c,i)=>{if(on[i])g.enable(c);});}
 }
 dispose(){const g=this.gl;this.srcCanvas.removeEventListener('webglcontextlost',this.lost);this.srcCanvas.removeEventListener('webglcontextrestored',this.restored);if(this.capturing)g.bindFramebuffer(g.FRAMEBUFFER,this.output);this.free(this.targets);this.targets=null;if(this.vao&&this.vaoExt)this.vaoExt.deleteVertexArrayOES(this.vao);if(this.vbo)g.deleteBuffer(this.vbo);for(const p of this.programs||[])g.deleteProgram(p);this.initialized=this.capturing=this.hdrActive=false;}
}
window.CursedApplePostProcess=CursedApplePostProcess;
})();
