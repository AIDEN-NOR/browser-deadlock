// Zero-Dependency WebGL 3D Renderer for Browser Deadlock ("Cursed Apple" Noir Engine)
class CursedApple3D {
  static get heroSurfaceGLSL() {
    return `
      uniform sampler2D uHeroDetail;
      // Broad warm shopfronts and a cool overhead strip, softened by roughness.
      vec3 streetReflection(vec3 r, vec3 tint, float rough) {
        float width = .07 + rough*.28;
        float windowBand = 1.-smoothstep(.0,width,abs(r.y-.13));
        float overhead = 1.-smoothstep(.0,width,abs(r.y-.71));
        vec3 light = vec3(.54,.25,.09)*windowBand + vec3(.27,.4,.6)*overhead;
        return mix(tint,vec3(.52),.22)*light*(1.-rough);
      }
      void heroSurface(vec3 p, vec3 n, float family, inout vec3 base, inout float rough) {
        vec3 w = n*n;
        w *= w;
        w /= max(dot(w,vec3(1.)),.0001);
        p *= family < 1.5 ? 5. : family < 2.5 ? 2.7 : family < 3.5 ? 4. : 1.7;
        vec4 t = texture2D(uHeroDetail,p.zy)*w.x + texture2D(uHeroDetail,p.xz)*w.y
               + texture2D(uHeroDetail,p.xy)*w.z;
        float detail = (family < 1.5 ? t.r : family < 2.5 ? t.g : family < 3.5 ? t.b : t.a) - .502;
        base *= 1. + detail * (family < 1.5 ? .68 : 1.22);
        rough = clamp(rough - detail*.48,.12,.97);
      }
    `;
  }

  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    this.gl = gl;
    this.width = canvas.width;
    this.height = canvas.height;
    this.wireframeWaveZ = -9999; // Sweeping code-geometry shader wave

    // Configurable district atmosphere palette (overridden per district in game.js)
    this.fogNearCol = [0.065, 0.058, 0.115];
    this.fogFarCol = [0.16, 0.095, 0.125];
    this.skyTopCol = [0.035, 0.038, 0.085];
    this.skyHorizonCol = [0.18, 0.11, 0.14];
    this.wetness = 0.65;

    this.camPos = [0, 4, -70];
    this.camTarget = [0, 3, -50];
    this.fov = (58 * Math.PI) / 180;

    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.vpMat = new Float32Array(16);

    // Up to 8 dynamic point lights: [x,y,z, radius, r,g,b]
    this.maxPointLights = 8;
    this.pointLightsPos = new Float32Array(this.maxPointLights * 4);
    this.pointLightsCol = new Float32Array(this.maxPointLights * 3);
    this.numPointLights = 0;

    this.initShaders();
    this.initMeshes();
    this.shadows = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.DynamicShadows)
      ? new window.CAVisuals.DynamicShadows(this)
      : new MoonShadows(this);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  resize(w, h) {
    this.width = w;
    this.height = h;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  initShaders() {
    const gl = this.gl;
    const vsSource = `
      attribute vec3 aPos;
      attribute vec3 aNorm;
      attribute vec4 aCol;
      attribute vec2 aMat;
      uniform mat4 uVP;
      uniform mat4 uModel;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vNorm;
      varying vec4 vCol;
      varying vec2 vMat;
      varying vec3 vLocalNorm;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vLocalPos = aPos;
        vCol = aCol;
        vMat = aMat;
        vLocalNorm = aNorm;
        mat3 basis = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz);
        vec3 scales = vec3(dot(basis[0],basis[0]), dot(basis[1],basis[1]), dot(basis[2],basis[2]));
        vNorm = normalize(basis * (aNorm / max(scales, vec3(0.000001))));
        gl_Position = uVP * wp;
      }
    `;

    const fsSource = `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vNorm;
      varying vec4 vCol;
      varying vec2 vMat;
      varying vec3 vLocalNorm;

      uniform sampler2D uMoonDepth;
      uniform mat4 uLightVP;
      uniform float uTexel;
      uniform vec4 uShadowParams; // x: texel, y: pcfRadius, z: fadeStart, w: fadeEnd
      uniform sampler2D uAtlas;
      uniform vec4 uAtlasRect;
      uniform vec4 uColor;
      uniform int uMatType;
      uniform vec3 uCamPos;
      uniform float uTime;
      uniform float uWireWaveZ;
      uniform vec3 uFogNear;
      uniform vec3 uFogFar;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform float uWetness;
      uniform vec4 uWade;
      uniform vec2 uDrift;
      uniform float uRunoff;

      uniform vec4 uLightPos[8];
      uniform vec3 uLightCol[8];

      ${CursedApple3D.heroSurfaceGLSL}
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      uniform bool uLinearScene;
      vec3 linearRGB(vec3 c) {
        c = max(c, vec3(0.0));
        return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
      }
      vec4 sceneColor(vec3 radiance, float opacity) {
        vec3 c = max(radiance, vec3(0.0));
        if (!uLinearScene) c = pow(c,vec3(1.0/2.2));
        return vec4(c, opacity);
      }

      float visibility(vec3 n) {
        if (uTexel == 0.0) return 1.0;
        vec3 Ldir = normalize(vec3(-0.31, 0.87, -0.39));
        float ndl = max(dot(n, Ldir), 0.0);
        // Normal-offset + slope-scale depth bias prevents shadow acne & peter-panning
        float nOff = mix(0.065, 0.025, ndl);
        vec3 q = (uLightVP * vec4(vWorldPos + n * nOff, 1.0)).xyz * 0.5 + 0.5;
        float edge = max(abs(q.x - 0.5), abs(q.y - 0.5));
        if (edge >= 0.5 || q.z <= 0.0 || q.z >= 1.0) return 1.0;
        float bias = max(0.00018, 0.00062 * (1.0 - ndl));
        float stepUV = uTexel * max(0.75, uShadowParams.y);
        float lit = 0.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
          float depth = texture2D(uMoonDepth, q.xy + vec2(float(x), float(y)) * stepUV).r;
          lit += step(q.z - bias, depth);
        }
        float shadow = lit / 9.0;
        // Smooth edge & distance-based fade so shadow frustum borders never pop
        float edgeFade = smoothstep(0.40, 0.50, edge);
        float camDist = length(vWorldPos - uCamPos);
        float distFade = (uShadowParams.w > uShadowParams.z)
          ? smoothstep(uShadowParams.z, uShadowParams.w, camDist)
          : 0.0;
        return mix(shadow, 1.0, max(edgeFade, distFade));
      }

      // Cook-Torrance with GGX, Schlick Fresnel and Smith masking.
      vec3 brdf(vec3 n, vec3 v, vec3 l, vec3 albedo, float metal, float rough) {
        float nl = max(dot(n,l),0.0), nv = max(dot(n,v),0.001);
        vec3 h = normalize(v+l);
        float nh = max(dot(n,h),0.0);
        float a = rough*rough;
        float d = nh*nh*(a*a-1.0)+1.0;
        float D = a*a/(3.141593*d*d);
        float k = (rough+1.0)*(rough+1.0)*0.125;
        float G = (nl/mix(nl,1.0,k))*(nv/mix(nv,1.0,k));
        vec3 F0 = mix(vec3(0.04),albedo,metal);
        vec3 F = F0+(1.0-F0)*pow(clamp(1.0-dot(v,h),0.0,1.0),5.0);
        vec3 diffuse = (1.0-F)*(1.0-metal)*albedo/3.141593;
        return nl*(diffuse + F*D*G/max(4.0*nl*nv,0.0001));
      }

      void main() {
        vec3 N = normalize(vNorm);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 base = uColor.rgb;
        float alpha = uColor.a;

        if (uMatType == 15) {
          float t=vLocalPos.x;
          float streak=valueNoise(vec2((t-uTime*1.78)*9.,vLocalPos.z*42.+t*2.));
          float edge=pow(1.-clamp(abs(dot(N,V)),0.,1.),2.);
          vec3 spray=mix(vec3(.13,.38,.43),vec3(.75,.94,1.),clamp(.53*streak+.62*edge+.23*t,0.,1.));
          gl_FragColor=sceneColor(linearRGB(spray),.46+.33*streak+.16*edge);
          return;
        }
        if (uMatType == 14) {
          vec2 p = vWorldPos.xz;
          float d = 1.-smoothstep(3.,9.,abs(p.y));
          vec2 waves = vec2(sin(4.1*p.y+uTime*1.3+sin(p.x*3.)),cos(5.*p.x-uTime+sin(p.y*2.)));
          waves += .45*vec2(cos(17.*p.y+uTime*3.),sin(12.*p.x+uTime*2.));
          float rings = 0.;
          for(int i=0;i<2;i++){
            vec2 grid = p*(1.18+float(i)*.67)+float(i)*17.31;
            vec2 cell = floor(grid);
            float clock = uTime*(1.24+.38*float(i))+hash21(cell);
            vec2 id = cell+floor(clock)*13.71;
            vec2 q = fract(grid)-.32-.36*vec2(hash21(id),hash21(id+9.7));
            float age = fract(clock);
            float crest = length(q)-age*.34;
            float ring = (1.-smoothstep(.0,.027,abs(crest)))*(1.-age)*smoothstep(.0,.08,age)*uWade.w;
            rings += ring;
            waves += q*ring*18.;
          }
          // Follow the ballistic stream, then carry fine foam towards the grating.
          float flow=uRunoff;
          vec2 splash=p-vec2(-9.53+1.12*flow,0.);
          float range=length(splash)+waves.x*.045;
          float pulse=sin(range*18.-uTime*10.)*exp(-range*1.35)*flow;
          waves+=splash*pulse*9.;
          float foam=(1.-smoothstep(.06,.68,range))*flow;
          float streamNoise=valueNoise(vec2(p.x*1.5-uTime*1.7,p.y*8.+waves.y*.42));
          float drain=smoothstep(7.,10.5,p.x);
          float runnel=exp(-abs(p.y+.17*waves.y)*(1.25+drain))*smoothstep(0.,1.,splash.x)*flow;
          runnel*=(1.+drain)*(1.-smoothstep(10.3,10.6,p.x));
          waves.y+=runnel*(streamNoise-.5)*3.;
          vec2 delta=p-uWade.xy;
          float radius=length(delta+uDrift*.74)+.056*waves.x;
          float trail=1.-smoothstep(-.25,.25,dot(delta,uDrift));
          float wake=sin(radius*15.-uTime*9.)*exp(-radius*1.65)*uWade.z*(.32+.54*trail);
          waves+=delta*12.*wake;
          vec3 n=normalize(vec3(waves.x*.036,1.,waves.y*.036));
          vec3 ray=reflect(-V,n);
          float fresnel=pow(1.-clamp(dot(n,V),0.,1.),4.);
          vec3 water=mix(vec3(.09,.205,.226),uSkyHorizon,.24+.53*fresnel);
          // Broken reflections of the two rows of lit windows on the avenue.
          float wall=(13.-p.x*sign(ray.x))/max(.05,abs(ray.x));
          vec2 facade=vec2(p.y+wall*ray.z,wall*ray.y);
          vec2 pane=facade/vec2(2.2,3.3);
          vec2 edge=abs(fract(pane)-.5);
          float lamp=(1.-smoothstep(.15,.31,edge.x))*(1.-smoothstep(.16,.33,edge.y));
          lamp*=smoothstep(.62,.85,hash21(floor(pane)))*(1.-smoothstep(12.,34.,facade.y));
          water+=mix(vec3(.12,.48,.47),vec3(.68,.39,.14),step(.0,ray.x))*lamp*.75;
          float glint=pow(max(0.,dot(ray,normalize(vec3(-.32,.62,.73)))),32.);
          water+=vec3(.32,.54,.67)*(rings*.42+max(wake,0.)+.38*glint);
          water+=vec3(.17,.28,.31)*smoothstep(.86,1.,sin(radius*17.-uTime*9.))*exp(-radius)*uWade.z*trail*.52;
          water+=vec3(.63,.82,.86)*(foam*(.44+.72*streamNoise)+.35*max(pulse,0.)
               +runnel*.29*smoothstep(.57,.89,streamNoise));
          gl_FragColor=sceneColor(linearRGB(water),smoothstep(.0,.12,d)*(.38+.38*d+.15*fresnel));
          return;
        }

        // Material 8: Noir Twilight Sky Dome with drifting clouds & skyline glow
        if (uMatType == 8) {
          vec3 dir = normalize(vWorldPos - uCamPos);
          float h = clamp(dir.y * 1.45 + 0.08, 0.0, 1.0);
          vec3 sky = mix(uSkyHorizon, uSkyTop, pow(h, 0.65));
          vec2 cloudUV = dir.xz / (max(dir.y, 0.14) + 0.18) * 1.6 + vec2(uTime * 0.015, uTime * 0.008);
          float c1 = valueNoise(cloudUV * 2.2);
          float c2 = valueNoise(cloudUV * 5.0 - vec2(uTime * 0.02, 0.0));
          float cloud = smoothstep(0.45, 0.85, c1 * 0.65 + c2 * 0.35) * smoothstep(0.0, 0.35, dir.y);
          sky += vec3(0.14, 0.11, 0.19) * cloud * 0.55;
          gl_FragColor = sceneColor(linearRGB(sky), 1.0);
          return;
        }

        // Material 5: Soft Contact Shadow / Ground Decal
        if (uMatType == 5) {
          float r = length(vLocalPos.xz) * 2.0;
          float falloff = clamp(exp(-r * r * 3.2) * (1.0 - smoothstep(0.75, 1.0, r)), 0.0, 1.0);
          gl_FragColor = sceneColor(linearRGB(base), alpha * falloff);
          return;
        }

        // Material 6: Volumetric Streetlamp Light Cone / Occult Mist
        if (uMatType == 6) {
          float vFade = smoothstep(-0.5, 0.45, vLocalPos.y);
          float edge = pow(abs(dot(N, V)), 1.35);
          float pulse = 0.92 + 0.08 * sin(uTime * 4.0 + vWorldPos.z * 0.3);
          float dist = length(uCamPos - vWorldPos);
          float fog = clamp(exp(-dist * 0.009), 0.0, 1.0);
          gl_FragColor = sceneColor(linearRGB(base) * pulse, alpha * vFade * edge * fog);
          return;
        }

        // Material 12: Neon sign panel textured from the sign atlas (faces +-X / +-Z)
        if (uMatType == 12) {
          vec3 ln = vLocalNorm;
          vec3 scol = base * 0.10;
          float glowA = 0.0;
          bool front = false;
          vec2 suv = vec2(0.5, 0.5 - vLocalPos.y);
          if (abs(ln.x) > 0.5) { suv.x = ln.x > 0.0 ? 0.5 - vLocalPos.z : 0.5 + vLocalPos.z; front = true; }
          else if (abs(ln.z) > 0.5) { suv.x = ln.z > 0.0 ? 0.5 + vLocalPos.x : 0.5 - vLocalPos.x; front = true; }
          if (front) {
            vec4 t = texture2D(uAtlas, uAtlasRect.xy + clamp(suv, 0.004, 0.996) * uAtlasRect.zw);
            scol = mix(scol, t.rgb * 1.35, t.a);
            glowA = t.a;
          }
          float sh = hash21(vec2(uAtlasRect.x * 37.0 + floor(uTime * 0.8), uAtlasRect.y * 91.0));
          float sflick = 0.94 + 0.06 * sin(uTime * 7.0 + uAtlasRect.x * 40.0);
          sflick *= 1.0 - 0.7 * step(0.985, sh);
          scol *= mix(1.0, sflick, glowA);
          float sd = length(uCamPos - vWorldPos);
          float sfog = clamp(exp(-sd * 0.0040), 0.0, 1.0);
          vec3 sfogCol = mix(uFogNear, uFogFar, clamp((vWorldPos.z + 90.0) / 200.0, 0.0, 1.0));
          gl_FragColor = sceneColor(mix(linearRGB(sfogCol), linearRGB(scol), sfog), alpha);
          return;
        }

        // Material 4: Pure Emissive / Neon / Shield / Beam
        if (uMatType == 4) {
          float fres = 1.0 - abs(dot(N, V));
          vec3 col = linearRGB(base) * (1.12 + 0.52 * fres);
          float dist = length(uCamPos - vWorldPos);
          float fog = clamp(exp(-dist * 0.0052), 0.0, 1.0);
          vec3 fogCol = mix(uFogNear, uFogFar, clamp((vWorldPos.z + 90.0) / 200.0, 0.0, 1.0));
          gl_FragColor = sceneColor(mix(linearRGB(fogCol), col, fog), alpha);
          return;
        }

        float rough = 0.75;
        float metal = 0.0;
        vec3 windowGlow = vec3(0.0);
        float emissive = 0.0;
        float flickerOn = 0.0;
        float rimBoost = 1.0;

        // Material 1: 1940s NY Brick Tenement + Lit Art-Deco Windows + Ground AO
        if (uMatType == 1 || uMatType == 11) {
          vec2 uv = (abs(N.x) > 0.5) ? vWorldPos.zy : vWorldPos.xy;
          vec2 brickUV = uv * vec2(1.4, 2.8);
          brickUV.x += step(1.0, mod(brickUV.y, 2.0)) * 0.5;
          vec2 bf = fract(brickUV);
          float mortar = step(0.08, bf.x) * step(0.12, bf.y);
          float bNoise = hash21(floor(brickUV)) * 0.20;
          base = mix(vec3(0.09, 0.08, 0.10), base * (0.86 + bNoise), mortar);

          // Ground-level ambient occlusion gradient
          float groundAO = smoothstep(0.0, 3.2, vWorldPos.y);
          base *= mix(0.58, 1.0, groundAO);
          rough = 0.85;

          if (uMatType == 1 && abs(N.y) < 0.3 && vWorldPos.y > 2.6) {
            vec2 cell = vec2(uv.x * 0.36, (vWorldPos.y - 2.2) * 0.31);
            vec2 cf = fract(cell);
            vec2 cid = floor(cell);
            float inWin = step(0.24, cf.x) * step(cf.x, 0.76) * step(0.20, cf.y) * step(cf.y, 0.80);
            if (inWin > 0.5) {
              float rnd = hash21(cid + floor(vWorldPos.z * 0.05));
              float frame = step(abs(cf.x - 0.5), 0.03) + step(abs(cf.y - 0.52), 0.025);
              if (frame > 0.5) {
                base = vec3(0.05, 0.05, 0.07);
              } else if (rnd > 0.36) {
                float flicker = 0.90 + 0.10 * sin(uTime * 2.4 + rnd * 30.0);
                vec3 warmWin = mix(vec3(1.0, 0.68, 0.28), vec3(0.32, 0.92, 0.80), step(0.86, rnd));
                // Subtle Venetian blind stripes inside lit windows
                float blind = 0.82 + 0.18 * sin(cf.y * 42.0);
                windowGlow = warmWin * flicker * blind * (0.65 + 0.45 * fract(rnd * 13.7));
                rough = 0.31;
              } else {
                base = vec3(0.05, 0.06, 0.11);
                rough = 0.27;
              }
            }
          }
        }
        // Material 2: Wet Cobblestone Avenue, Rain Puddles & Ripples
        else if (uMatType == 2) {
          // Staggered setts with worn corners and a shallow rounded shoulder.
          vec2 ruv = vWorldPos.xz * vec2(1.35, 2.3);
          ruv.x += hash21(vec2(floor(ruv.y), 5.7));
          float seed = hash21(floor(ruv));
          vec2 local = (fract(ruv) - 0.5) * vec2(1.7, 1.0);
          float radius = 0.09 + 0.08 * seed;
          vec2 corner = abs(local) - vec2(0.85, 0.5) + radius;
          float inset = radius - length(max(corner, 0.0)) - min(max(corner.x, corner.y), 0.0);
          float edge = smoothstep(0.01, 0.094, inset);
          float nearStone = 1.0 - smoothstep(8.0, 28.0, length(vWorldPos - uCamPos));
          base += mix(0.017, mix(-0.02, seed * 0.041, edge), nearStone);
          vec2 bevel = sign(local) * max(corner, 0.0) * (1.0 - edge) * nearStone;
          N = normalize(N + vec3(bevel.x, 0.0, bevel.y));

          // Procedural wet puddles with animated raindrop ripples (modulated by dynamic uWetness)
          float wet = clamp(uWetness, 0.0, 1.0);
          float puddleMask = smoothstep(0.68 - wet * 0.28, 0.84 - wet * 0.20, valueNoise(vWorldPos.xz * 0.16 + vec2(3.1, 1.7))) * wet;
          vec2 ripCell = fract(vWorldPos.xz * 0.75) - 0.5;
          float ripPhase = fract(uTime * 0.9 + hash21(floor(vWorldPos.xz * 0.75)));
          float ripRing = exp(-abs(length(ripCell) - ripPhase * 0.45) * 28.0) * (1.0 - ripPhase);
          N = normalize(N + vec3(ripCell.x, 0.0, ripCell.y) * ripRing * puddleMask * 0.45);

          // Darken wet stone and boost puddle specular
          base = mix(base, base * 0.58, (0.28 * wet) + puddleMask * 0.65);
          rough = mix(mix(0.86, 0.64, wet), 0.18, puddleMask);

          // Curb AO darkening
          float curbAO = smoothstep(12.2, 9.8, abs(vWorldPos.x));
          base *= mix(0.62, 1.0, curbAO);

          // Center golden transit lane guide
          float centerStripe = smoothstep(0.22, 0.14, abs(vWorldPos.x)) * step(0.4, fract(vWorldPos.z * 0.18));
          base = mix(base, vec3(0.58, 0.42, 0.18), centerStripe * 0.7);

          // Subtle base wet sheen (detailed neon/streetlamp/storefront reflections handled by WetReflections)
          float zipRefl = exp(-abs(vWorldPos.x - 3.25*sin(vWorldPos.z*0.104719755)) * 0.34) * (0.07 + 0.14 * puddleMask);
          float lampWave = exp(-pow(abs(abs(vWorldPos.x) - 10.6), 1.4) * 0.45) * (0.05 + 0.12 * puddleMask);
          windowGlow += vec3(.48,1.,.065)*zipRefl + vec3(0.95, 0.70, 0.25)*lampWave*.75;
          windowGlow += vec3(0.25, 0.85, 0.78) * ripRing * puddleMask * 0.08;
          // Damaged pavement carries hero colour, fracture weight and impact time.
          if (vCol.a > 0.001) {
            vec2 q = vWorldPos.xz * 1.55;
            q += 0.42 * vec2(valueNoise(q*1.8), valueNoise(q*2.1+4.0));
            vec2 cell = floor(q);
            float first = 8.0, second = 8.0;
            for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) {
              vec2 id = cell+vec2(float(i),float(j));
              vec2 delta = id+0.15+0.7*vec2(hash21(id),hash21(id+17.0))-q;
              float d = dot(delta,delta);
              second = min(second,max(first,d));
              first = min(first,d);
            }
            float crack = 1.0-smoothstep(0.012,0.083,second-first);
            float heat = exp(-max(0.0,uTime-vMat.x)*0.58);
            float shade = 0.13+0.08*hash21(cell)+0.23*vWorldPos.y;
            base = mix(base,vec3(shade)*(1.0-crack*0.98),vCol.a);
            windowGlow = mix(windowGlow, vCol.rgb*crack*heat*1.85,vCol.a);
            rough = mix(rough,0.95,vCol.a);
          }
          if (vMat.y > 0.001) {
            float ash = smoothstep(0.06,0.92,vMat.y + (valueNoise(vWorldPos.xz*6.0)-0.5)*0.32);
            base *= 1.0-0.64*ash;
            rough = mix(rough,0.98,ash);
          }
        }
        // Material 3: Carved Occult Art-Deco Stone Arches & Pillars
        else if (uMatType == 3) {
          float flute = sin(vLocalPos.x * 18.0) * sin(vLocalPos.z * 18.0) * 0.07;
          float band = step(0.88, fract(vWorldPos.y * 0.55)) * 0.14;
          float groundAO = smoothstep(0.0, 1.8, vWorldPos.y);
          base = (base * (0.93 + flute) + vec3(0.22, 0.17, 0.09) * band) * mix(0.68, 1.0, groundAO);
          rough = 0.74;
        }
        // Material 7: Polished Art-Deco Brass / Mercury Metal
        else if (uMatType == 7) {
          rough = 0.32;
          metal = 0.92;
          float envBand = 0.5 + 0.5 * sin(N.y * 5.0 + vWorldPos.z * 0.15);
          base *= (0.88 + 0.24 * envBand);
        }
        // Material 9: Vertex-coloured batched geometry (a = emissive, 1..2 = flickering emissive)
        else if (uMatType == 9 || uMatType == 13) {
          base = vCol.rgb * uColor.rgb;
          flickerOn = step(1.0, vCol.a);
          emissive = clamp(vCol.a - flickerOn, 0.0, 1.0);
          metal = clamp(vMat.x,0.0,1.0);
          rough = clamp(vMat.y,0.22,1.0);
          if (uMatType == 13) heroSurface(vLocalPos,vLocalNorm,metal>.4 ? 4. : 2.,base,rough);
          rimBoost = 1.7;
          float gao = smoothstep(0.0, 1.6, vWorldPos.y);
          base *= mix(0.80, 1.0, gao);
        }

        // Bridge authored display colours to linear lighting. Glass remains dielectric.
        vec3 albedo = linearRGB(clamp(base,0.0,1.0));
        vec3 Ldir = normalize(vec3(-0.31,0.87,-0.39));
        float sun = visibility(N);
        vec3 indirect = mix(vec3(0.14,0.12,0.17),vec3(0.25,0.27,0.38),N.y*0.5+0.5);
        vec3 lit = albedo * indirect;
        vec3 reflected = reflect(-V,N);
        vec3 sky = mix(vec3(0.15,0.09,0.05),vec3(0.42,0.52,0.75),smoothstep(-0.2,0.4,reflected.y));
        lit += metal*albedo*sky*(1.0-rough);
        if (uMatType == 13 && metal > .4) lit += streetReflection(reflected,albedo,rough);
        lit += brdf(N,V,Ldir,albedo,metal,rough)*vec3(2.0,2.1,2.8)*sun;

        // Subtle Rim Light for Silhouette Clarity
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        lit += vec3(0.24, 0.30, 0.48) * rim * 0.085 * rimBoost;

        // Dynamic Point Lights (Diffuse + Specular)
        for (int i = 0; i < 8; i++) {
          float rad = uLightPos[i].w;
          if (rad > 0.1) {
            vec3 toL = uLightPos[i].xyz - vWorldPos;
            float d = length(toL);
            if (d < rad) {
              vec3 L = toL / max(d, 0.001);
              float att = pow(1.0 - d / rad, 2.0);
              lit += brdf(N,V,L,albedo,metal,rough)*uLightCol[i]*att*4.5;
            }
          }
        }

        lit += linearRGB(windowGlow);
        if (emissive > 0.001) {
          float fl = 1.0;
          if (flickerOn > 0.5) {
            float cell = hash21(floor(vWorldPos.xz * 0.9) + floor(vWorldPos.y * 0.6) * 7.0);
            fl = 0.95 + 0.05 * sin(uTime * 2.6 + cell * 40.0);
            fl *= 1.0 - 0.85 * step(0.993, hash21(vec2(cell * 91.0, floor(uTime * 0.7))));
          }
          lit = mix(lit, linearRGB(base) * fl, emissive);
        }

        // Sweeping Code-Blueprint Wave Effect (for Director showcase)
        float waveDist = abs(vWorldPos.z - uWireWaveZ);
        if (waveDist < 16.0) {
          float wMask = 1.0 - waveDist / 16.0;
          vec3 gf = abs(fract(vWorldPos * 0.75) - 0.5);
          float gridLine = 1.0 - smoothstep(0.02, 0.07, min(min(gf.x, gf.y), gf.z));
          lit = mix(lit, vec3(0.18, 0.95, 0.82) * (0.35 + gridLine * 1.3), wMask * 0.78);
        }

        // Atmospheric Cursed-Apple Evening Fog (district-tinted)
        float dist = length(uCamPos - vWorldPos);
        float fog = clamp(exp(-dist * 0.0078), 0.0, 1.0);
        fog = mix(fog, clamp(exp(-dist * 0.0042), 0.0, 1.0), emissive);
        vec3 fogCol = mix(uFogNear, uFogFar, clamp((vWorldPos.z + 90.0) / 200.0, 0.0, 1.0));
        vec3 finalCol = mix(linearRGB(fogCol), lit, fog);

        gl_FragColor = sceneColor(finalCol, alpha);
      }
    `;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('Shader error:', gl.getShaderInfoLog(s));
      }
      return s;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.prog = prog;

    this.locs = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      aCol: gl.getAttribLocation(prog, 'aCol'),
      aMat: gl.getAttribLocation(prog, 'aMat'),
      uLinearScene: gl.getUniformLocation(prog, 'uLinearScene'),
      uMoonDepth: gl.getUniformLocation(prog, 'uMoonDepth'),
      uLightVP: gl.getUniformLocation(prog, 'uLightVP'),
      uTexel: gl.getUniformLocation(prog, 'uTexel'),
      uShadowParams: gl.getUniformLocation(prog, 'uShadowParams'),
      uAtlas: gl.getUniformLocation(prog, 'uAtlas'),
      uAtlasRect: gl.getUniformLocation(prog, 'uAtlasRect'),
      uVP: gl.getUniformLocation(prog, 'uVP'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uMatType: gl.getUniformLocation(prog, 'uMatType'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uWireWaveZ: gl.getUniformLocation(prog, 'uWireWaveZ'),
      uFogNear: gl.getUniformLocation(prog, 'uFogNear'),
      uFogFar: gl.getUniformLocation(prog, 'uFogFar'),
      uSkyTop: gl.getUniformLocation(prog, 'uSkyTop'),
      uSkyHorizon: gl.getUniformLocation(prog, 'uSkyHorizon'),
      uRunoff: gl.getUniformLocation(prog,'uRunoff'),
      uDrift: gl.getUniformLocation(prog,'uDrift'),
      uWade: gl.getUniformLocation(prog,'uWade'),
      uWetness: gl.getUniformLocation(prog, 'uWetness'),
      uLightPos: gl.getUniformLocation(prog, 'uLightPos[0]'),
      uLightCol: gl.getUniformLocation(prog, 'uLightCol[0]'),
    };

    // Default 1x1 white atlas on texture unit 2 (replaced by setAtlas)
    this.atlasTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(this.locs.uAtlas, 2);
    // Linear data channels: skin, woven cloth, leather, worn metal.
    const detail = this.heroDetailTex = gl.createTexture();
    gl.uniform1i(gl.getUniformLocation(prog, 'uHeroDetail'), 4);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, detail);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4).fill(128));
    if (typeof Image !== 'undefined') {
      const image = new Image();
      image.onload = () => {
        if (detail !== this.heroDetailTex || gl.isContextLost()) return;
        const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
        gl.activeTexture(gl.TEXTURE4);
        const previous = gl.getParameter(gl.TEXTURE_BINDING_2D);
        const flags = [gl.UNPACK_FLIP_Y_WEBGL,gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,gl.UNPACK_COLORSPACE_CONVERSION_WEBGL];
        const saved = flags.map(k=>gl.getParameter(k));
        flags.forEach(k=>gl.pixelStorei(k,0));
        gl.bindTexture(gl.TEXTURE_2D,detail);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        flags.forEach((k,i)=>gl.pixelStorei(k,saved[i]));
        gl.bindTexture(gl.TEXTURE_2D,previous);
        gl.activeTexture(unit);
        this.heroDetailReady = true;
      };
      image.src = 'assets/heroes/surfaces.png?v=100';
    }
    gl.uniform4f(this.locs.uAtlasRect, 0, 0, 1, 1);
    gl.activeTexture(gl.TEXTURE0);
  }

  // Upload a 2D canvas as the neon sign atlas (texture unit 2, mip-mapped)
  setAtlas(canvas) {
    const gl = this.gl;
    const prevFlip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, prevFlip);
    gl.uniform1i(this.locs.uAtlas, 2);
    gl.activeTexture(gl.TEXTURE0);
  }

  // Batched vertex-coloured mesh: positions, normals, rgba (a = emissive), material (metallic, roughness)
  createBatchMesh(pos, nor, col, mat, idx) {
    const gl = this.gl;
    const mk = (data, target) => {
      const b = gl.createBuffer();
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return b;
    };
    return {
      vboPos: mk(new Float32Array(pos), gl.ARRAY_BUFFER),
      vboNorm: mk(new Float32Array(nor), gl.ARRAY_BUFFER),
      vboCol: mk(new Float32Array(col), gl.ARRAY_BUFFER),
      vboMat: mk(new Float32Array(mat), gl.ARRAY_BUFFER),
      ibo: mk(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER),
      count: idx.length,
    };
  }

  deleteBatchMesh(m) {
    if (!m) return;
    const gl = this.gl;
    [m.vboPos, m.vboNorm, m.vboCol, m.vboMat, m.ibo].forEach(b => b && gl.deleteBuffer(b));
    if (this.boundMesh === m) this.boundMesh = null;
  }

  // Draw a batched mesh (material 9) with an optional model matrix and colour tint
  drawBatchMesh(m, model, tint, matType = 9) {
    const gl = this.gl;
    this.bindMeshObj(m);
    gl.uniformMatrix4fv(this.locs.uModel, false, model || CursedApple3D.identity);
    if (tint) gl.uniform4f(this.locs.uColor, tint[0], tint[1], tint[2], tint[3] !== undefined ? tint[3] : 1.0);
    else gl.uniform4f(this.locs.uColor, 1, 1, 1, 1);
    gl.uniform1i(this.locs.uMatType, matType);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  }

  // Textured neon sign panel (box faces +-X / +-Z carry the atlas rect)
  drawSign(pos, rotY, scale, rect, tint) {
    this.gl.uniform4f(this.locs.uAtlasRect, rect[0], rect[1], rect[2], rect[3]);
    this.drawTRS('box', pos, rotY, scale, tint || [0.4, 0.4, 0.45, 1], 12);
  }

  createMesh(positions, normals, indices) {
    const gl = this.gl;
    const vboPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

    const vboNorm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    return { vboPos, vboNorm, ibo, count: indices.length };
  }

  initMeshes() {
    this.meshes = {};

    // 1. Unit Box [-0.5 .. 0.5]
    const bp = [], bn = [], bi = [];
    const faces = [
      { n: [0, 0, 1],  v: [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]] },
      { n: [0, 0,-1],  v: [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]] },
      { n: [1, 0, 0],  v: [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]] },
      { n: [-1,0, 0],  v: [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]] },
      { n: [0, 1, 0],  v: [[-0.5,0.5,0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5],[-0.5,0.5,-0.5]] },
      { n: [0,-1, 0],  v: [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5],[-0.5,-0.5,0.5]] },
    ];
    faces.forEach((f, idx) => {
      const base = idx * 4;
      f.v.forEach(pt => { bp.push(...pt); bn.push(...f.n); });
      bi.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    this.meshes.box = this.createMesh(bp, bn, bi);
    // A metre-scale gravity arc: flight time is fixed by the 1.4 m outlet height.
    const jet=[], normals=[], jetFaces=[];
    for(let i=0;i<=24;i++){
      const t=i/24, radius=.197/Math.sqrt(1+1.8*t);
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8, y=Math.cos(a), z=Math.sin(a);
        jet.push(t,-1.4*t*t+radius*y,z*radius);
        normals.push(2.8*t*y,y,z);
        const k=i*16+j, next=i*16+(j+1)%16;
        if(i<24) jetFaces.push(k,next,k+16,next,next+16,k+16);
      }
    }
    this.meshes.runoff=this.createMesh(jet,normals,jetFaces);
    this.meshes.rainBasin = this.createMesh([-.5,0,-.5,-.5,0,.5,.5,0,.5,.5,0,-.5],
      [0,1,0,0,1,0,0,1,0,0,1,0],[0,1,2,0,2,3]);

    // 2. Unit Cylinder (radius 0.5, y in [-0.5 .. 0.5])
    const segs = 18;
    const cp = [], cn = [], ci = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
      cp.push(x, -0.5, z, x, 0.5, z);
      cn.push(Math.cos(a), 0, Math.sin(a), Math.cos(a), 0, Math.sin(a));
    }
    for (let i = 0; i < segs; i++) {
      const k = i * 2;
      ci.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
    const topCenter = cp.length / 3;
    cp.push(0, 0.5, 0); cn.push(0, 1, 0);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      cp.push(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5);
      cn.push(0, 1, 0);
    }
    for (let i = 0; i < segs; i++) {
      ci.push(topCenter, topCenter + 1 + i + 1, topCenter + 1 + i);
    }
    this.meshes.cylinder = this.createMesh(cp, cn, ci);

    // 3. Unit Sphere (radius 0.5)
    const sp = [], sn = [], si = [];
    const lat = 12, lon = 16;
    for (let y = 0; y <= lat; y++) {
      const theta = (y * Math.PI) / lat;
      const sinT = Math.sin(theta), cosT = Math.cos(theta);
      for (let x = 0; x <= lon; x++) {
        const phi = (x * 2 * Math.PI) / lon;
        const nx = Math.cos(phi) * sinT;
        const ny = cosT;
        const nz = Math.sin(phi) * sinT;
        sp.push(nx * 0.5, ny * 0.5, nz * 0.5);
        sn.push(nx, ny, nz);
      }
    }
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const first = y * (lon + 1) + x;
        const second = first + lon + 1;
        si.push(first, first + 1, second, second, first + 1, second + 1);
      }
    }
    this.meshes.sphere = this.createMesh(sp, sn, si);

    // 4. Unit Cone (apex at y=+0.5, base radius 0.5 at y=-0.5) — for light cones & Art-Deco spires
    const kp = [], kn = [], ki = [];
    const cSegs = 18;
    for (let i = 0; i <= cSegs; i++) {
      const a = (i / cSegs) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a);
      const ny = 0.4472;
      const nr = 0.8944;
      kp.push(cx * 0.5, -0.5, cz * 0.5);
      kn.push(cx * nr, ny, cz * nr);
      kp.push(0, 0.5, 0);
      kn.push(cx * nr, ny, cz * nr);
    }
    for (let i = 0; i < cSegs; i++) {
      const k = i * 2;
      ki.push(k, k + 2, k + 1);
    }
    this.meshes.cone = this.createMesh(kp, kn, ki);

    // 5. Unit Torus (major radius 0.42, minor radius 0.08, lies in XZ plane) — for occult halos
    const tp = [], tn = [], ti = [];
    const tMaj = 24, tMin = 10;
    const R = 0.42, rTube = 0.08;
    for (let i = 0; i <= tMaj; i++) {
      const u = (i / tMaj) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= tMin; j++) {
        const v = (j / tMin) * Math.PI * 2;
        const cv = Math.cos(v), sv = Math.sin(v);
        const px = (R + rTube * cv) * cu;
        const py = rTube * sv;
        const pz = (R + rTube * cv) * su;
        tp.push(px, py, pz);
        tn.push(cv * cu, sv, cv * su);
      }
    }
    for (let i = 0; i < tMaj; i++) {
      for (let j = 0; j < tMin; j++) {
        const a = i * (tMin + 1) + j;
        const b = a + tMin + 1;
        ti.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.meshes.torus = this.createMesh(tp, tn, ti);

    // 6. Flat Unit Disc (radius 0.5 in XZ plane, y = 0) — for contact shadows & ground seals
    const dp = [0, 0, 0], dn = [0, 1, 0], di = [];
    const dSegs = 20;
    for (let i = 0; i <= dSegs; i++) {
      const a = (i / dSegs) * Math.PI * 2;
      dp.push(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5);
      dn.push(0, 1, 0);
    }
    for (let i = 0; i < dSegs; i++) {
      di.push(0, 1 + i + 1, 1 + i);
    }
    this.meshes.disc = this.createMesh(dp, dn, di);
  }

  clearLights() {
    this.pointLightsPos.fill(0);
    this.pointLightsCol.fill(0);
    this.numPointLights = 0;
  }

  addPointLight(x, y, z, radius, r, g, b) {
    if (this.numPointLights >= this.maxPointLights) return;
    const i = this.numPointLights++;
    this.pointLightsPos[i * 4 + 0] = x;
    this.pointLightsPos[i * 4 + 1] = y;
    this.pointLightsPos[i * 4 + 2] = z;
    this.pointLightsPos[i * 4 + 3] = radius;
    this.pointLightsCol[i * 3 + 0] = r;
    this.pointLightsCol[i * 3 + 1] = g;
    this.pointLightsCol[i * 3 + 2] = b;
  }

  beginFrame(timeSec, game) {
    const gl = this.gl;
    const shadows = this.shadows;
    const active = shadows.available && shadows.enabled && game?.visuals?.ready;
    if (active) shadows.render(game);
    gl.clearColor(this.fogNearCol[0], this.fogNearCol[1], this.fogNearCol[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.boundMesh = null;
    CursedApple3D.mat4Perspective(this.projMat, this.fov, this.width / this.height, 0.25, 360.0);
    CursedApple3D.mat4LookAt(this.viewMat, this.camPos, this.camTarget, [0, 1, 0]);
    CursedApple3D.mat4Mul(this.vpMat, this.projMat, this.viewMat);

    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,this.heroDetailTex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, active ? shadows.depth : this.atlasTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.locs.uLinearScene, game?.postProcess?.capturing ? 1 : 0);
    gl.uniform1i(this.locs.uMoonDepth, 3);
    gl.uniform1f(this.locs.uTexel, active ? 1/shadows.size : 0);
    if (this.locs.uShadowParams) {
      const sp = shadows.shadowParams || [active ? 1/shadows.size : 0, 1.0, 42.0, 62.0];
      gl.uniform4fv(this.locs.uShadowParams, sp);
    }
    gl.uniformMatrix4fv(this.locs.uLightVP, false, shadows.matrix);
    gl.uniformMatrix4fv(this.locs.uVP, false, this.vpMat);
    gl.uniform3fv(this.locs.uCamPos, this.camPos);
    gl.uniform1f(this.locs.uTime, timeSec);
    gl.uniform1f(this.locs.uWireWaveZ, this.wireframeWaveZ);
    gl.uniform3fv(this.locs.uFogNear, this.fogNearCol);
    gl.uniform3fv(this.locs.uFogFar, this.fogFarCol);
    gl.uniform3fv(this.locs.uSkyTop, this.skyTopCol);
    gl.uniform3fv(this.locs.uSkyHorizon, this.skyHorizonCol);
    gl.uniform1f(this.locs.uWetness, this.wetness);
    this.flooded = game?.road?.flooded;
    if (this.flooded) {
      const p=game.player;
      gl.uniform2f(this.locs.uDrift,p.vx*.085,p.vz*.085);
      const rain=Math.min(1,Math.max(0,game.atmosphere?.weather?.state?.rainRate ?? this.wetness));
      const stored=game.road.runoff ?? rain;
      this.runoffFlow=stored<.005 ? 0 : Math.sqrt(stored);
      gl.uniform1f(this.locs.uRunoff,this.runoffFlow);
      gl.uniform4f(this.locs.uWade,p.x,p.z,Math.min(1,Math.hypot(p.vx,p.vz)/4)*game.road.wading(p),rain);
    }
    gl.uniform4fv(this.locs.uLightPos, this.pointLightsPos);
    gl.uniform3fv(this.locs.uLightCol, this.pointLightsCol);
  }

  bindMesh(name) {
    return this.bindMeshObj(this.meshes[name] || this.meshes.box);
  }

  bindMeshObj(m) {
    const gl = this.gl;
    if (this.boundMesh === m) return m;
    this.boundMesh = m;
    const L = this.locs;
    if (m.vboCol) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vboCol);
      gl.enableVertexAttribArray(L.aCol);
      gl.vertexAttribPointer(L.aCol, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vboMat);
      gl.enableVertexAttribArray(L.aMat);
      gl.vertexAttribPointer(L.aMat, 2, gl.FLOAT, false, 0, 0);
    } else {
      if (L.aCol >= 0) { gl.disableVertexAttribArray(L.aCol); gl.vertexAttrib4f(L.aCol, 1, 1, 1, 0); }
      if (L.aMat >= 0) { gl.disableVertexAttribArray(L.aMat); gl.vertexAttrib2f(L.aMat, 0.2, 0.24); }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vboPos);
    gl.enableVertexAttribArray(this.locs.aPos);
    gl.vertexAttribPointer(this.locs.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, m.vboNorm);
    gl.enableVertexAttribArray(this.locs.aNorm);
    gl.vertexAttribPointer(this.locs.aNorm, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
    return m;
  }

  drawMesh(meshName, modelMat, color, matType = 0) {
    const gl = this.gl;
    const m = this.bindMesh(meshName);
    gl.uniformMatrix4fv(this.locs.uModel, false, modelMat);
    gl.uniform4f(this.locs.uColor, color[0], color[1], color[2], color[3] !== undefined ? color[3] : 1.0);
    gl.uniform1i(this.locs.uMatType, matType);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  }

  drawTRS(meshName, pos, rotY, scale, color, matType = 0, rotX = 0, rotZ = 0) {
    const m = CursedApple3D.tempMat;
    CursedApple3D.mat4TRS(m, pos, rotX, rotY, rotZ, scale);
    this.drawMesh(meshName, m, color, matType);
  }

  // Draw a soft contact shadow disc slightly above ground (depthMask disabled to prevent z-fight)
  drawShadow(x, z, radius, opacity = 0.52) {
    const gl = this.gl;
    gl.depthMask(false);
    this.drawTRS('disc', [x, this.flooded && Math.abs(z)<9 ? -.01 : .03, z], 0, [radius * 2, 1, radius * 2], [0.02, 0.02, 0.04, opacity], 5);
    gl.depthMask(true);
  }

  // Draw an additive volumetric light cone (depthMask off, culling off)
  drawLightCone(x, y, z, radius, height, color, opacity = 0.16) {
    const gl = this.gl;
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    this.drawTRS('cone', [x, y, z], 0, [radius * 2, height, radius * 2], [color[0], color[1], color[2], opacity], 6);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
  }

  // Draw the noir twilight sky dome around the camera
  drawSkyDome() {
    const gl = this.gl;
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.drawTRS('sphere', [this.camPos[0], this.camPos[1] - 10, this.camPos[2]], 0, [240, 240, 240], [1, 1, 1, 1], 8);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
  }

  // Draw an oriented 3D beam / cable / lightning segment between two 3D points
  drawBeam(p1, p2, thickness, color, matType = 4, shape = 'box') {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], dz = p2[2] - p1[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.001) return;
    const mx = (p1[0] + p2[0]) * 0.5;
    const my = (p1[1] + p2[1]) * 0.5;
    const mz = (p1[2] + p2[2]) * 0.5;

    const ux = dx / len, uy = dy / len, uz = dz / len;
    let ax = 0, ay = 1, az = 0;
    if (Math.abs(uy) > 0.92) { ax = 1; ay = 0; az = 0; }
    let rx = ay * uz - az * uy;
    let ry = az * ux - ax * uz;
    let rz = ax * uy - ay * ux;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;

    const fx = uy * rz - uz * ry;
    const fy = uz * rx - ux * rz;
    const fz = ux * ry - uy * rx;

    const m = CursedApple3D.tempMat;
    m[0] = rx * thickness; m[1] = ry * thickness; m[2] = rz * thickness; m[3] = 0;
    m[4] = ux * len;       m[5] = uy * len;       m[6] = uz * len;       m[7] = 0;
    m[8] = fx * thickness; m[9] = fy * thickness; m[10] = fz * thickness; m[11] = 0;
    m[12] = mx;            m[13] = my;            m[14] = mz;            m[15] = 1;
    this.drawMesh(shape, m, color, matType);
  }

  projectToScreen(x, y, z) {
    const m = this.vpMat;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.1) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * this.width,
      y: (-ndcY * 0.5 + 0.5) * this.height,
      w: cw,
      inView: ndcX >= -1.2 && ndcX <= 1.2 && ndcY >= -1.2 && ndcY <= 1.2,
    };
  }
}

CursedApple3D.tempMat = new Float32Array(16);
CursedApple3D.identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

CursedApple3D.mat4Perspective = function(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
};

CursedApple3D.mat4LookAt = function(out, eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
};

CursedApple3D.mat4Mul = function(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4 + 0], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
};

CursedApple3D.mat4TRS = function(out, pos, rx, ry, rz, scale) {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  const r00 = cy * cz + sy * sx * sz;
  const r01 = cz * sy * sx - cy * sz;
  const r02 = cx * sy;

  const r10 = cx * sz;
  const r11 = cx * cz;
  const r12 = -sx;

  const r20 = cy * sx * sz - cz * sy;
  const r21 = sy * sz + cy * cz * sx;
  const r22 = cy * cx;

  out[0] = r00 * scale[0]; out[1] = r10 * scale[0]; out[2] = r20 * scale[0]; out[3] = 0;
  out[4] = r01 * scale[1]; out[5] = r11 * scale[1]; out[6] = r21 * scale[1]; out[7] = 0;
  out[8] = r02 * scale[2]; out[9] = r12 * scale[2]; out[10] = r22 * scale[2]; out[11] = 0;
  out[12] = pos[0];        out[13] = pos[1];        out[14] = pos[2];        out[15] = 1;
};

window.CursedApple3D = CursedApple3D;

// Orthographic moon depth pass. Units 0/1 belong to postprocessing, 2 to the sign atlas.
class MoonShadows {
  constructor(renderer) {
    this.gl = renderer.gl;
    this.meshes = renderer.meshes;
    this.camPos = renderer.camPos;
    this.size = 1024;
    this.matrix = new Float32Array(16);
    this.model = new Float32Array(16);
    this.enabled = true;
    const gl = this.gl;
    this.available = false;
    if (!gl.getExtension('WEBGL_depth_texture')) return;
    this.program = gl.createProgram();
    const attach = (type, src) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
      gl.deleteShader(shader);
    };
    attach(gl.VERTEX_SHADER, 'attribute vec3 p; uniform mat4 vp, model; void main(){gl_Position=vp*model*vec4(p,1.0);}');
    attach(gl.FRAGMENT_SHADER, 'precision mediump float; void main(){gl_FragColor=vec4(1.0);}');
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      gl.deleteProgram(this.program);
      return;
    }
    this.pos = gl.getAttribLocation(this.program, 'p');
    this.vp = gl.getUniformLocation(this.program, 'vp');
    this.transform = gl.getUniformLocation(this.program, 'model');
    this.depth = gl.createTexture();
    this.fb = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, this.size, this.size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    this.available = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    if (!this.available) {
      gl.deleteTexture(this.depth);
      gl.deleteFramebuffer(this.fb);
      gl.deleteProgram(this.program);
    }
  }

  drawBatchMesh(mesh, model) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboPos);
    gl.vertexAttribPointer(this.pos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.uniformMatrix4fv(this.transform, false, model || CursedApple3D.identity);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  drawTRS(name, pos, yaw, scale, color, type, pitch=0, roll=0) {
    if (type === 4 || color[3] < 1) return;
    CursedApple3D.mat4TRS(this.model, pos, pitch, yaw, roll, scale);
    this.drawBatchMesh(this.meshes[name], this.model);
  }

  // No projected contact discs or luminous beams in a depth map.
  drawShadow() {}
  drawBeam() {}

  render(game) {
    const gl = this.gl, r = game.renderer, p = game.player;
    this.camPos = r.camPos;
    const z = p.z + Math.cos(p.yaw) * 9;
    const m = this.matrix;
    CursedApple3D.mat4LookAt(m, [-31,87,z-39], [0,0,z], [0,1,0]);
    // 60 m across. Snap light-space translation to texels to avoid crawling edges.
    for (let i=0; i<16; i+=4) {
      m[i] /= 30;
      m[i+1] /= 30;
      m[i+2] /= -80;
    }
    m[14] -= Math.hypot(31,87,39)/80;
    for (const k of [12,13]) m[k] = Math.round(m[k]*this.size/2)*2/this.size;
    const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0,0,this.size,this.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.vp,false,m);
    gl.enableVertexAttribArray(this.pos);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.1, 2);
    try {
      const art = game.visuals;
      for (const rec of art.recs) {
        if (Math.abs(rec.pos[2]-z)<65) for (const mesh of rec.mid) this.drawBatchMesh(mesh);
      }
      for (const chunk of art.chunks) {
        if (Math.abs(chunk.pos[2]-z)<68) for (const mesh of chunk.meshes) this.drawBatchMesh(mesh);
      }
      for (const obj of game.coverCasters) obj.onDraw(this, obj, 'high');
      art.drawHero(this,p.x,p.y,p.z,p.yaw);
      art.drawCreeps(this,game.creeps);
      if (Math.abs(game.guardian.z-z)<48) window.CityArt?.guardian?.(this,game);
    } finally {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, previous);
      gl.viewport(0,0,r.width,r.height);
    }
  }
}
