// visuals/skinned-hero.js — WebGL 1 GPU-Skinned PBR Hero Renderer for Cursed Apple
// Features:
// - Up to 64 bone matrices (packed as 192 vec4 rows) -> supports full Mixamo / Blender rigs
// - Cook-Torrance GGX PBR + Moon Shadow Map + 8 dynamic point lights + Linear HDR (uLinearScene)
// - Embedded BaseColor textures (NPOT-safe CLAMP_TO_EDGE + POT mipmaps)
// - Auto-loads assets/heroes/{maestro,sulfur,cobb}.glb with silent fallback to procedural heroes
(function () {
  'use strict';

  const HERO_GLB_PATHS = {
    maestro_noir: { path: 'assets/heroes/maestro.glb?v=103', height: 1.94 },
    sister_sulfur: { path: 'assets/heroes/sulfur.glb?v=103', height: 1.88 },
    cobb_the_drowning: { path: 'assets/heroes/cobb.glb?v=103', height: 2.12 },
  };

  const CREEP_GLB_PATHS = {
    ally: { path: 'assets/creeps/marshal.glb?v=81', height: 1.7 },
    enemy: { path: 'assets/creeps/warden.glb?v=81', height: 1.7 },
    sniper: { path: 'assets/creeps/sentinel.glb?v=81', height: 1.8 },
  };

  const HERO_LOOKS = {
    maestro_noir: { palette: [0.19, 0.34, 0.27], accent: [0.72, 0.48, 0.16], seed: 11.0 },
    sister_sulfur: { palette: [0.25, 0.31, 0.17], accent: [0.68, 0.48, 0.08], seed: 23.0 },
    cobb_the_drowning: { palette: [0.20, 0.27, 0.34], accent: [0.12, 0.58, 0.61], seed: 37.0 },
  };
  const DEFAULT_LOOK = { palette: [0.5, 0.5, 0.5], accent: [0.4, 0.4, 0.4], seed: 1.0 };

  function isPOT(v) {
    return v > 0 && (v & (v - 1)) === 0;
  }

  class CursedAppleSkinnedRenderer {
    constructor(renderer) {
      this.renderer = renderer;
      this.gl = renderer && renderer.gl;
      this.heroes = {};     // heroId -> { status: 'loading'|'ready'|'missing', asset, animator, gpuPrims, ... }
      this.creeps = {};     // kind -> { status, asset, animator, gpuPrims, ... }
      this._modelMat = new Float32Array(16);
      this.available = false;

      if (!this.gl) return;
      this.uintExt = this.gl.getExtension('OES_element_index_uint');
      this._initGL();
      this._prefetchAll();
    }

    _initGL() {
      const gl = this.gl;

      // 1x1 white fallback texture for untextured materials
      this.whiteTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const vs = `
        attribute vec3 aPos;
        attribute vec3 aNorm;
        attribute vec2 aUv;
        attribute vec4 aJoints;
        attribute vec4 aWeights;

        uniform mat4 uVP;
        uniform mat4 uModel;
        uniform bool uSkinned;
        uniform vec4 uJointRows[192]; // 64 bones * 3 affine rows

        varying vec3 vWorldPos;
        varying vec3 vNorm;
        varying vec2 vUv;
        varying vec3 vLocalPos;
        varying vec3 vBindNormal;

        void accumulateBone(float idx, float w, inout vec4 r0, inout vec4 r1, inout vec4 r2) {
          int b = int(idx) * 3;
          r0 += uJointRows[b]     * w;
          r1 += uJointRows[b + 1] * w;
          r2 += uJointRows[b + 2] * w;
        }

        void main() {
          vec4 localPos = vec4(aPos, 1.0);
          vec3 localNorm = aNorm;

          if (uSkinned) {
            vec4 r0 = vec4(0.0);
            vec4 r1 = vec4(0.0);
            vec4 r2 = vec4(0.0);
            accumulateBone(aJoints.x, aWeights.x, r0, r1, r2);
            accumulateBone(aJoints.y, aWeights.y, r0, r1, r2);
            accumulateBone(aJoints.z, aWeights.z, r0, r1, r2);
            accumulateBone(aJoints.w, aWeights.w, r0, r1, r2);

            localPos = vec4(dot(r0, localPos), dot(r1, localPos), dot(r2, localPos), 1.0);
            localNorm = vec3(dot(r0.xyz, aNorm), dot(r1.xyz, aNorm), dot(r2.xyz, aNorm));
          }

          vec4 wp = uModel * localPos;
          vWorldPos = wp.xyz;
          mat3 basis = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz);
          vec3 sc = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
          vNorm = basis * (localNorm / max(sc, vec3(0.000001)));
          vUv = aUv;
          vBindNormal = aNorm;
          vLocalPos = aPos; // Bind pose keeps surface detail attached during animation.
          gl_Position = uVP * wp;
        }
      `;

      const fs = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif

        varying vec3 vWorldPos;
        varying vec3 vNorm;
        varying vec2 vUv;
        varying vec3 vLocalPos;
        varying vec3 vBindNormal;

        uniform sampler2D uBaseTex;
        uniform sampler2D uMoonDepth;
        uniform mat4 uLightVP;
        uniform float uTexel;

        uniform vec4 uBaseColor;
        uniform vec3 uEmissive;
        uniform float uMetallic;
        uniform float uRoughness;
        uniform vec3 uHurtTint;
        uniform vec3 uHeroPalette;
        uniform vec3 uHeroAccent;
        uniform float uHeroSeed;
        uniform float uMaterialClass;

        uniform vec3 uCamPos;
        uniform vec3 uFogNear;
        uniform vec3 uFogFar;
        uniform vec4 uLightPos[8];
        uniform vec3 uLightCol[8];
        uniform bool uLinearScene;

        vec3 linearRGB(vec3 c) {
          c = max(c, vec3(0.0));
          return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
        }

        float moonVis(vec3 n) {
          if (uTexel == 0.0) return 1.0;
          vec3 q = (uLightVP * vec4(vWorldPos + n * 0.04, 1.0)).xyz * 0.5 + 0.5;
          float edge = max(abs(q.x - 0.5), abs(q.y - 0.5));
          if (edge >= 0.5 || q.z <= 0.0 || q.z >= 1.0) return 1.0;
          float d = texture2D(uMoonDepth, q.xy).r;
          return mix(step(q.z - 0.0004, d), 1.0, smoothstep(0.41, 0.5, edge));
        }

        // Smooth variation in bind space. No quantised cells or moving noise.
        uniform float uSurface;
        ${CursedApple3D.heroSurfaceGLSL}
        float grain(vec3 p) {
          vec3 q = sin(p + sin(p.zxy * 1.37 + uHeroSeed));
          return .5 + dot(q, vec3(.23, .16, .11));
        }

        vec3 ggxBrdf(vec3 n, vec3 v, vec3 l, vec3 albedo, float metal, float rough) {
          float nl = max(dot(n, l), 0.0);
          float nv = max(dot(n, v), 0.001);
          vec3 h = normalize(v + l);
          float nh = max(dot(n, h), 0.0);
          float a = rough * rough;
          float d = nh * nh * (a * a - 1.0) + 1.0;
          float D = (a * a) / (3.141593 * d * d);
          float k = (rough + 1.0) * (rough + 1.0) * 0.125;
          float G = (nl / (nl * (1.0 - k) + k)) * (nv / (nv * (1.0 - k) + k));
          vec3 f0 = mix(vec3(0.04), albedo, metal);
          vec3 F = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(v, h), 0.0, 1.0), 5.0);
          vec3 kd = (1.0 - F) * (1.0 - metal);
          return (kd * albedo / 3.141593 + D * G * F / (4.0 * nl * nv + 0.001)) * nl;
        }

        void main() {
          vec4 texCol = texture2D(uBaseTex, vUv);
          vec3 source = texCol.rgb * uBaseColor.rgb;
          float classId = clamp(uMaterialClass, 0.0, 1.0);
          // Object-space detail keeps untextured GLBs readable without per-frame texture work.
          float broad = grain(vLocalPos * vec3(24., 37., 29.));
          float fine = grain(vLocalPos.zxy * vec3(177., 213., 154.));
          float wear = 1.0 + (broad-.5)*mix(.08,.22,classId) + (fine-.5)*.045;
          vec3 palette = mix(vec3(1.0), uHeroPalette, .19);
          vec3 accent = mix(vec3(1.0), uHeroAccent, smoothstep(.5,.91,broad)*.15*classId);
          vec3 albedo = linearRGB(source * palette * accent * wear) * uHurtTint;
          float alpha = texCol.a * uBaseColor.a;
          if (alpha < 0.1) discard;

          vec3 N = vNorm * inversesqrt(max(dot(vNorm, vNorm), 1e-8));
          vec3 V = normalize(uCamPos - vWorldPos);
          float rough = clamp(uRoughness + (broad - 0.5) * (classId > 0.5 ? 0.12 : 0.08), 0.12, 0.96);
          float metal = clamp(uMetallic, 0.0, 1.0);
          if (uSurface > .5) heroSurface(vLocalPos,vBindNormal,uSurface,albedo,rough);
          if (classId > 0.5) metal = min(1.0, metal + 0.08);

          // Moonlight + hemisphere ambient + noir rim light
          vec3 Ldir = normalize(vec3(-0.42, 0.82, -0.38));
          vec3 hemi = mix(vec3(0.10, 0.085, 0.09), vec3(0.19, 0.22, 0.30), N.y * 0.5 + 0.5);
          vec3 lit = albedo * hemi * (1.0 - metal * 0.65);
          lit += ggxBrdf(N, V, Ldir, albedo, metal, rough) * vec3(1.35, 1.42, 1.72) * moonVis(N);

          float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
          // Cool sky and a warm, wide reflection from the street below.
          vec3 R = reflect(-V,N);
          float sky = smoothstep(-.32,.68,R.y);
          vec3 bounce = mix(vec3(.29,.145,.074),vec3(.17,.28,.42),sky);
          lit += bounce * albedo * metal * (.56-.31*rough);
          lit += albedo * vec3(.12,.071,.044) * max(0.,-N.y) * (1.-metal);
          lit += vec3(.075,.104,.16)*rim*(.62+.52*metal);

          // 8 Dynamic Point Lights
          for (int i = 0; i < 8; i++) {
            float rad = uLightPos[i].w;
            if (rad > 0.1) {
              vec3 toL = uLightPos[i].xyz - vWorldPos;
              float dist = length(toL);
              if (dist < rad) {
                float att = pow(1.0 - dist / rad, 2.0);
                lit += ggxBrdf(N, V, toL / max(dist, 0.001), albedo, metal, rough) * uLightCol[i] * att * 2.8;
              }
            }
          }

          if (uSurface > .5) {
            float cavity = clamp(-vUv.x,0.,1.);
            if (uSurface < 1.5) {
              float wrap = max(0.,(dot(N,Ldir)+.55)/1.55);
              lit += albedo * vec3(.24,.12,.08) * (.35+wrap);
            } else if (uSurface > 3.5) {
              lit += streetReflection(R,albedo,rough);
            } else if (uSurface < 2.5) {
              lit += sqrt(max(albedo,vec3(0.))) * rim * .14;
            }
            lit *= 1. - .68*cavity;
          }
          lit += linearRGB(uEmissive) * 1.4;

          float dist = length(uCamPos - vWorldPos);
          float fog = clamp(exp(-dist * 0.0072), 0.0, 1.0);
          vec3 fogCol = linearRGB(mix(uFogNear, uFogFar, clamp((vWorldPos.z + 90.0) / 200.0, 0.0, 1.0)));
          vec3 finalCol = mix(fogCol, lit, fog);
          if (!uLinearScene) finalCol = pow(max(finalCol, vec3(0.0)), vec3(1.0 / 2.2));
          gl_FragColor = vec4(finalCol, alpha);
        }
      `;

      const comp = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('SkinnedHero shader error:', gl.getShaderInfoLog(s));
          gl.deleteShader(s);
          return null;
        }
        return s;
      };

      const vsh = comp(gl.VERTEX_SHADER, vs);
      const fsh = comp(gl.FRAGMENT_SHADER, fs);
      if (!vsh || !fsh) return;
      const p = gl.createProgram();
      gl.attachShader(p, vsh);
      gl.attachShader(p, fsh);
      gl.linkProgram(p);
      gl.deleteShader(vsh);
      gl.deleteShader(fsh);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('SkinnedHero link error:', gl.getProgramInfoLog(p));
        gl.deleteProgram(p);
        return;
      }

      this.prog = p;
      this.a = {
        pos: gl.getAttribLocation(p, 'aPos'),
        norm: gl.getAttribLocation(p, 'aNorm'),
        uv: gl.getAttribLocation(p, 'aUv'),
        joints: gl.getAttribLocation(p, 'aJoints'),
        weights: gl.getAttribLocation(p, 'aWeights'),
      };
      this.u = {
        uVP: gl.getUniformLocation(p, 'uVP'),
        uModel: gl.getUniformLocation(p, 'uModel'),
        uSkinned: gl.getUniformLocation(p, 'uSkinned'),
        uJointRows: gl.getUniformLocation(p, 'uJointRows[0]'),
        uSurface: gl.getUniformLocation(p,'uSurface'),
        uHeroDetail: gl.getUniformLocation(p,'uHeroDetail'),
        uBaseTex: gl.getUniformLocation(p, 'uBaseTex'),
        uMoonDepth: gl.getUniformLocation(p, 'uMoonDepth'),
        uLightVP: gl.getUniformLocation(p, 'uLightVP'),
        uTexel: gl.getUniformLocation(p, 'uTexel'),
        uBaseColor: gl.getUniformLocation(p, 'uBaseColor'),
        uEmissive: gl.getUniformLocation(p, 'uEmissive'),
        uMetallic: gl.getUniformLocation(p, 'uMetallic'),
        uRoughness: gl.getUniformLocation(p, 'uRoughness'),
        uHurtTint: gl.getUniformLocation(p, 'uHurtTint'),
        uHeroPalette: gl.getUniformLocation(p, 'uHeroPalette'),
        uHeroAccent: gl.getUniformLocation(p, 'uHeroAccent'),
        uHeroSeed: gl.getUniformLocation(p, 'uHeroSeed'),
        uMaterialClass: gl.getUniformLocation(p, 'uMaterialClass'),
        uCamPos: gl.getUniformLocation(p, 'uCamPos'),
        uFogNear: gl.getUniformLocation(p, 'uFogNear'),
        uFogFar: gl.getUniformLocation(p, 'uFogFar'),
        uLightPos: gl.getUniformLocation(p, 'uLightPos[0]'),
        uLightCol: gl.getUniformLocation(p, 'uLightCol[0]'),
        uLinearScene: gl.getUniformLocation(p, 'uLinearScene'),
      };
      this.available = true;
    }

    _prefetchAll() {
      if (typeof fetch !== 'function' || typeof window === 'undefined') return;
      // Skip automatic fetch over file:// to avoid noisy CORS errors
      if (window.location && window.location.protocol === 'file:') return;
      for (const [heroId, cfg] of Object.entries(HERO_GLB_PATHS)) {
        this.loadFromUrl(heroId, cfg.path, cfg.height);
      }
      for (const [kind, cfg] of Object.entries(CREEP_GLB_PATHS)) {
        this.loadCreepFromUrl(kind, cfg.path, cfg.height);
      }
    }

    async loadCreepFromUrl(kind, url, targetHeight = 1.7) {
      if (!this.available || !window.CursedAppleGLTF) return false;
      const request = this.creeps[kind] = { status: 'loading' };
      try {
        const res = await fetch(url);
        if (this.creeps[kind] !== request) return false;
        if (!res.ok) { this.creeps[kind] = { status: 'missing' }; return false; }
        const buf = await res.arrayBuffer();
        return await this.loadCreepFromArrayBuffer(kind, buf, targetHeight);
      } catch (_) { this.creeps[kind] = { status: 'missing' }; return false; }
    }

    async loadCreepFromArrayBuffer(kind, arrayBuffer, targetHeight = 1.7) {
      if (!this.available || !window.CursedAppleGLTF) return false;
      const asset = await window.CursedAppleGLTF.parseGLB(arrayBuffer, targetHeight);
      const gl = this.gl; const gpuPrims = []; let triangleCount = 0;
      const mkBuf = (data, target = gl.ARRAY_BUFFER) => { const b=gl.createBuffer(); gl.bindBuffer(target,b); gl.bufferData(target,data,gl.STATIC_DRAW); return b; };
      for (const prim of asset.primitives) {
        let tex = this.whiteTex, ownsTex = false;
        let ibo=null, idxType=gl.UNSIGNED_SHORT, drawCount=prim.vCount;
        if (prim.indices) {
          if (prim.indices instanceof Uint32Array && !this.uintExt) { const d=new Uint16Array(prim.indices.length); for(let i=0;i<prim.indices.length;i++)d[i]=Math.min(65535,prim.indices[i]); ibo=mkBuf(d,gl.ELEMENT_ARRAY_BUFFER); }
          else { ibo=mkBuf(prim.indices,gl.ELEMENT_ARRAY_BUFFER); idxType=prim.indices instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT; }
          drawCount=prim.indices.length;
        }
        triangleCount += Math.floor(drawCount/3);
        gpuPrims.push({ vboPos:mkBuf(prim.pos), vboNorm:mkBuf(prim.norm), vboUv:mkBuf(prim.uv), vboJoints:prim.joints?mkBuf(prim.joints):null, vboWeights:prim.weights?mkBuf(prim.weights):null, ibo, idxType, drawCount, skinned:prim.skinned, tex, ownsTex, baseColor:prim.baseColorFactor, metallic:prim.metallicFactor, roughness:prim.roughnessFactor, emissive:prim.emissiveFactor, materialClass: prim.metallicFactor>0.4?1:(prim.roughnessFactor>0.72?0.25:0) });
      }
      const animator = new window.CursedAppleGLTF.SkeletonAnimator(asset);
      const CREEP_WEAPON = { ally: 'carbine_ally', enemy: 'carbine_warden', sniper: 'rifle_sniper' };
      const weaponKind = CREEP_WEAPON[kind] || null;
      let weaponMesh = null;
      if (weaponKind && typeof window.CAVisuals !== 'undefined' && window.CAVisuals.MeshBatch && window.CAVisuals.Weapons) {
        try { const b = new window.CAVisuals.MeshBatch(); window.CAVisuals.Weapons.buildCanonical(b, weaponKind); weaponMesh = b.finish(this.renderer)[0] || null; } catch (_) { weaponMesh = null; }
      }
      this.creeps[kind] = { status:'ready', asset, animator, gpuPrims, triangleCount, weaponKind, weaponMesh };
      return true;
    }

    hasCreep(kind) { return Boolean(this.creeps[kind] && this.creeps[kind].status === 'ready'); }

    async loadFromUrl(heroId, url, targetHeight = 1.92) {
      if (!this.available || !window.CursedAppleGLTF) return false;
      const request = this.heroes[heroId] = { status: 'loading' };
      try {
        const res = await fetch(url);
        if (this.heroes[heroId] !== request) return false;
        if (!res.ok) {
          this.heroes[heroId] = { status: 'missing' };
          return false;
        }
        const buf = await res.arrayBuffer();
        if (this.heroes[heroId] !== request) return false;
        return await this.loadFromArrayBuffer(heroId, buf, targetHeight);
      } catch (_) {
        this.heroes[heroId] = { status: 'missing' };
        return false;
      }
    }

    async loadFromArrayBuffer(heroId, arrayBuffer, targetHeight = 1.92, nearFor = null) {
      if (!this.available || !window.CursedAppleGLTF) return false;
      if (!nearFor) this._disposeHero(heroId);
      const asset = await window.CursedAppleGLTF.parseGLB(arrayBuffer, targetHeight);
      if (nearFor && (this.heroes[heroId] !== nearFor || !asset.skin ||
          asset.skin.joints.length !== nearFor.asset.skin.joints.length ||
          asset.skin.joints.some((j,i)=>asset.nodes[j].name !== nearFor.asset.nodes[nearFor.asset.skin.joints[i]].name))) return false;
      const gl = this.gl;
      const gpuPrims = [];
      let triangleCount = 0;
      let textureBytes = 0;

      const mkBuf = (data, target = gl.ARRAY_BUFFER) => {
        const b = gl.createBuffer();
        gl.bindBuffer(target, b);
        gl.bufferData(target, data, gl.STATIC_DRAW);
        return b;
      };

      // Maestro v2 ends with five box primitives for the old baked pistol.
      // Keep the glove and holster; only the socketed revolver follows aim.
      const parts = asset.primitives;
      const bakedPistol = heroId === 'maestro_noir' && parts.length === 10 &&
        parts.slice(5).every(part => part.vCount === 24 && part.indices?.length === 36 &&
          part.pos.every((v,i) => i%3 === 0 ? v > .24 && v < .35 :
            i%3 === 1 ? v > .57 && v < 1.04 : v > .13 && v < .4));
      for (const prim of bakedPistol ? parts.slice(0,5) : parts) {
        let tex = this.whiteTex;
        let ownsTex = false;
        if (prim.baseColorImage) {
          const img = prim.baseColorImage;
          tex = gl.createTexture();
          ownsTex = true;
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          textureBytes += img.width * img.height * 4;
          if (isPOT(img.width) && isPOT(img.height)) {
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          } else {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          }
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }

        let indices = prim.indices;
        // Maestro also has a cane split across three shared materials.
        // Cut complete faces in bind space, before the limb weights pull it apart.
        if (bakedPistol && indices && (prim === parts[0] || prim === parts[1] || prim === parts[2])) {
          const cane = i => Math.abs(prim.pos[3*i]) < .11 &&
            prim.pos[3*i+2] > .25 && prim.pos[3*i+1] < 1.32;
          const keep = [];
          for (let k=0; k<indices.length; k+=3) {
            const a=indices[k], b=indices[k+1], c=indices[k+2];
            if (!(cane(a) && cane(b) && cane(c))) keep.push(a,b,c);
          }
          indices = new indices.constructor(keep);
        }
        // The belt shares a material with both cuffs. Follow mesh connectivity
        // instead of X position: the outer belt was pulled along by the wrists.
        if (bakedPistol && prim === parts[1] && prim.joints && prim.weights && indices) {
          const parent = Int32Array.from({ length: prim.vCount }, (_,i) => i);
          const root = i => {
            while (parent[i] !== i) i = parent[i] = parent[parent[i]];
            return i;
          };
          for (let k=0; k<indices.length; k+=3) {
            const a = root(indices[k]);
            parent[root(indices[k+1])] = a;
            parent[root(indices[k+2])] = a;
          }
          const size = new Uint16Array(prim.vCount);
          for (let i=0; i<prim.vCount; i++) size[root(i)]++;
          const spine = asset.skin.joints.findIndex(n => asset.nodes[n].name === 'Spine');
          if (spine >= 0) for (let i=0; i<prim.vCount; i++) {
            if (size[root(i)] !== 735) continue;
            prim.joints[4*i] = spine;
            prim.weights.set([1,0,0,0],4*i);
          }
        }
        // Blend the boot cuff around the measured ankle pivot. Leave coat,
        // holster and toe vertices outside this band on their authored weights.
        if (bakedPistol && prim === parts[2] && prim.joints && prim.weights) {
          const names = asset.skin.joints.map(i => asset.nodes[i].name);
          for (const side of ['L','R']) {
            const shin = names.indexOf('Shin'+side), foot = names.indexOf('Foot_'+side);
            if (shin < 0 || foot < 0) continue;
            for (let i=0; i<prim.vCount; i++) {
              const y = prim.pos[3*i+1], k = 4*i;
              if (y < .045 || y > .175 || prim.pos[3*i+2] > .13) continue;
              let total = 0;
              for (let j=k; j<k+4; j++)
                if (prim.joints[j] === shin || prim.joints[j] === foot) total += prim.weights[j];
              if (total < .9999) continue;
              const t = (y-.045)/.13, blend = t*t*(3-2*t);
              prim.joints[k] = shin; prim.joints[k+1] = foot;
              prim.weights[k] = blend; prim.weights[k+1] = 1-blend;
              prim.weights[k+2] = prim.weights[k+3] = 0;
            }
          }
        }
        // Sulfur's original rifle is skinned across both arms. Its material also
        // contains the boots, separated from the weapon by a gap in bind space.
        if (heroId === 'sister_sulfur' && prim === asset.primitives[2] &&
            prim.vCount === 2677 && indices) {
          indices = indices.filter(i => prim.pos[3*i+1] < 1);
          // Sulfur's rear boot crosses X=0 in bind pose. Its positive-X
          // vertices were assigned to the opposite leg by the auto-rig.
          if (asset.skin && prim.joints) {
            const names = asset.skin.joints.map(i => asset.nodes[i].name);
            const left = names.map(name => names.indexOf(name.replace(/R$/, 'L')));
            for (let i=0; i<prim.vCount; i++) {
              if (prim.pos[3*i+1] >= 1 || prim.pos[3*i+2] >= 0) continue;
              for (let k=i*4; k<i*4+4; k++) {
                const j = prim.joints[k];
                if (/^(ShinR|ThighR|Foot_R|Toe_R)$/.test(names[j]) && left[j]>=0)
                  prim.joints[k] = left[j];
              }
            }
          }
        }
        let ibo = null;
        let idxType = gl.UNSIGNED_SHORT;
        let drawCount = prim.vCount;
        if (indices) {
          if (indices instanceof Uint32Array && !this.uintExt) {
            const down = new Uint16Array(indices.length);
            for (let i = 0; i < indices.length; i++) down[i] = Math.min(65535, indices[i]);
            ibo = mkBuf(down, gl.ELEMENT_ARRAY_BUFFER);
            idxType = gl.UNSIGNED_SHORT;
          } else {
            ibo = mkBuf(indices, gl.ELEMENT_ARRAY_BUFFER);
            idxType = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
          }
          drawCount = indices.length;
        }
        triangleCount += Math.floor(drawCount / 3);

        const surfaceUV = prim.uv;
        if (prim.cavity && !prim.baseColorImage) {
          for (let j=0; j<prim.vCount; j++) surfaceUV[j*2] = -prim.cavity[j];
        }
        gpuPrims.push({
          vboPos: mkBuf(prim.pos),
          vboNorm: mkBuf(prim.norm),
          // UV-free, triplanar heroes carry the baked cavity value in the spare U channel.
          vboUv: mkBuf(surfaceUV),
          vboJoints: prim.joints ? mkBuf(prim.joints) : null,
          vboWeights: prim.weights ? mkBuf(prim.weights) : null,
          ibo,
          idxType,
          drawCount,
          skinned: prim.skinned,
          tex,
          ownsTex,
          baseColor: prim.baseColorFactor,
          surface: prim.metallicFactor > .4 ? 4 :
            /^(Skin|Shadow)/.test(prim.materialName) ? 1 :
            /^(Velvet|Satin|Midnight|Ivory|Wine|Canvas)/.test(prim.materialName) ? 2 :
            /^(Ink|Leather|Rubber)/.test(prim.materialName) ? 3 : 0,
          metallic: prim.metallicFactor,
          roughness: prim.roughnessFactor,
          emissive: prim.emissiveFactor,
          materialClass: prim.metallicFactor > 0.4 ? 1 : (prim.roughnessFactor > 0.72 ? 0.25 : 0),
        });
      }

      if (nearFor) {
        nearFor.nearPrims = gpuPrims;
        nearFor.nearTriangles = triangleCount;
        return true;
      }
      const animator = new window.CursedAppleGLTF.SkeletonAnimator(asset);
      const locomotion = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.LocomotionController)
        ? new window.CAVisuals.LocomotionController(heroId) : null;
      const footIK = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.FootIKSolver)
        ? new window.CAVisuals.FootIKSolver(heroId) : null;
      const upperBody = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.UpperBodyController)
        ? new window.CAVisuals.UpperBodyController(heroId) : null;
      const bodyMech = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.BodyMechanics)
        ? new window.CAVisuals.BodyMechanics(heroId) : null;
      const armIK = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.ArmIK && asset && asset.nodes)
        ? new window.CAVisuals.ArmIK(asset, heroId) : null;
      const ability = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.AbilityController)
        ? new window.CAVisuals.AbilityController(heroId) : null;
      const combat = (typeof window.CAVisuals !== 'undefined' && window.CAVisuals.CombatPoseController)
        ? new window.CAVisuals.CombatPoseController(heroId) : null;
      const WEAPON_KIND = { maestro_noir: 'revolver_brass', sister_sulfur: 'revolver_hypo', cobb_the_drowning: 'revolver_harpoon' };
      const weaponKind = WEAPON_KIND[heroId] || null;
      let weaponMesh = null;
      if (weaponKind && typeof window.CAVisuals !== 'undefined' && window.CAVisuals.MeshBatch && window.CAVisuals.Weapons) {
        try { const b = new window.CAVisuals.MeshBatch(); window.CAVisuals.Weapons.buildCanonical(b, weaponKind); weaponMesh = b.finish(this.renderer)[0] || null; } catch (_) { weaponMesh = null; }
      }
      this.heroes[heroId] = {
        status: 'ready',
        asset,
        animator,
        locomotion,
        footIK,
        upperBody,
        bodyMech,
        armIK,
        ability,
        abilityPending: null,
        combat,
        weaponKind, weaponMesh,
        combatCtl: { prevReload: 0 },
        prevYaw: null,
        prevVy: 0, wasAir: false, pendingLanding: null,
        ikScratch: { worldInv: new Float32Array(16), tmp: new Float32Array(3), worldFootL: [0,0,0], worldFootR: [0,0,0], modelTgt: [0,0,0], legs: [{thigh:'ThighL',shin:'ShinL',foot:'Foot_L',target:[0,0,0],pole:[0,-0.3,1],weight:0},{thigh:'ThighR',shin:'ShinR',foot:'Foot_R',target:[0,0,0],pole:[0,-0.3,1],weight:0}] },
        gpuPrims,
        lastT: 0,
        lastX: 0,
        lastZ: 0,
        lastHp: 9999,
        hurt: 0,
        triangleCount,
        textureBytes,
      };
      return true;
    }

    hasHero(heroId) {
      return Boolean(this.available && this.heroes[heroId] && this.heroes[heroId].status === 'ready');
    }

    // Keep finger flexion downstream of the wrist so weapon sockets never inherit it.
    articulate(entry, heroId, player, time, speed, dt) {
      const heavy = heroId === 'cobb_the_drowning';
      const pistol = heroId === 'maestro_noir';
      if (!entry.hands) {
        const offsets = {}, sides = [];
        for (const sign of [-1,1]) {
          const suffix = sign < 0 ? '_L' : '_R';
          const axis = name => offsets[name+suffix] = [0,0,0];
          sides.push({sign, shoulder:axis('Deltoid'), grip:0,
            digits:['Index','Middle','Ring','Little','Thumb'].map(name=>[axis(name),axis(name+'Tip')])});
        }
        entry.hands = {offsets,sides};
      }
      const alive = player.hp > 0;
      const run = alive && !player.onZipline && !player.onLadder ? Math.min(1,speed/6) : 0;
      const phase = entry.locomotion?.phase || 0;
      const reload = Math.sin(Math.PI*Math.min(1,Math.max(0,player.reloadTimer || 0)/(player.reloadDuration || 1.25)));
      for (const hand of entry.hands.sides) {
        const right = hand.sign > 0;
        const rail = player.onZipline && right === heavy;
        const free = pistol && !right;
        const kick = alive && !heavy && !free ? (player.recoil || 0) : 0;
        const beat = run*hand.sign*Math.sin(phase-.42);
        const target = !alive ? -.5 : rail || player.onLadder ? .53 :
          free ? -.36+.22*run+.08*beat+.46*reload : .19-.37*reload;
        hand.grip += (target-hand.grip)*(1-Math.exp(-dt*16));
        const breath = alive ? Math.sin(time*2.4)*.018 : 0;
        hand.shoulder[0] = (heavy ? .082 : .14)*beat-.08*kick;
        hand.shoulder[1] = .051*beat;
        hand.shoulder[2] = hand.sign*(breath+.055*Math.abs(beat)+.14*rail);
        for (let i=0;i<5;i++) {
          const [base,tip] = hand.digits[i];
          const trigger = i===0 && right && !heavy && !rail;
          const curl = hand.grip*(.84+.07*i)+(trigger ? .32*kick-.13 : 0);
          base[0] = curl*(i===4 ? .36 : .65);
          base[2] = i===4 ? hand.sign*curl*.48 : 0;
          tip[0] = curl*(i===4 ? .45 : .88);
        }
      }
      entry.animator.applyJointOffsets(entry.hands.offsets,1);
    }

    drawHero(renderer, game, heroId, x, y, z, yaw) {
      const entry = this.heroes[heroId];
      if (!this.available || !entry || entry.status !== 'ready') return false;

      const p = game.player;
      const elapsed = game.time - entry.lastT;
      const dt = Math.max(0, Math.min(0.05, elapsed));
      const tracked = entry.lastT > 0 && elapsed > 0 && elapsed < 0.25 &&
        Math.hypot(x-entry.lastX,z-entry.lastZ) < 2;
      // Keep camera and shot direction authoritative. Only the rendered hips trail a turn.
      const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
      const freeAim = entry.upperBody && !p.onZipline && !p.onLadder;
      if (!freeAim || entry.bodyYaw == null || (elapsed !== 0 && !tracked)) {
        entry.bodyYaw = yaw;
        entry.prevYaw = null;
        entry.upperBody?.reset();
      } else if (tracked) {
        const lag = turn(yaw - entry.bodyYaw) * Math.exp(-12 * elapsed);
        entry.bodyYaw = yaw - Math.max(-0.55, Math.min(0.55, lag));
      }
      yaw = entry.bodyYaw;
      let speed = dt ? 0 : (entry.speed || 0);
      if (tracked) {
        speed = Math.hypot(x - entry.lastX, z - entry.lastZ) / elapsed;
        if (p.hp < entry.lastHp - 2) entry.hurt = 1.0;
        if (freeAim && p.hp < entry.lastHp) {
          const source = game.guardian?.laserTarget?.isPlayer ? game.guardian : null;
          const direction = source ? Math.atan2(source.x-x, source.z-z) - yaw : 0;
          entry.upperBody.triggerHit(Math.min(1, (entry.lastHp-p.hp)/35), direction, 0.75);
        }
        entry.hurt = Math.max(0, entry.hurt - dt * 3.5);
      }
      const prevX = entry.lastX, prevZ = entry.lastZ;
      entry.lastX = x; entry.lastZ = z; entry.lastHp = p.hp;
      entry.speed = speed;
      entry.lastT = game.time;

      // Consume a queued ability trigger (set only when a cast actually succeeded).
      if (entry.ability && entry.abilityPending) { entry.ability.trigger(entry.abilityPending); entry.abilityPending = null; }

      // Choose clip based on live player state
      const groundNow = game.interiors?.getGroundHeight(x,z,y) ?? 0;
      const airborneNow = !p.onZipline && !p.onLadder && (y > groundNow + .025 || Math.abs(p.vy) > .1);
      if (entry.wasAir && !airborneNow && !p.onLadder && !p.onZipline && entry.prevVy < 0) {
        const F = window.CAVisuals.FootIK;
        entry.pendingLanding = {level: F.landingLevel(F.landingIntensity(entry.prevVy))};
      }
      entry.wasAir = airborneNow;
      entry.prevVy = p.vy;
      let clip = 'idle';
      if (p.onZipline) clip = 'idle';
      else if (p.dashTimer > 0) clip = 'dash';
      else if (game.combatFeel && game.combatFeel.meleeSwing > 0) clip = 'melee';
      else if (airborneNow || p.onLadder) clip = 'jump';
      // Maestro already has additive combat recoil and hand IK. Switching the
      // whole rig to the shoot clip on each shot snaps the free arm forward.
      else if (p.recoil > 0.3 && !(heroId === 'maestro_noir' && entry.locomotion && entry.combat)) clip = 'shoot';
      else if (speed > 0.8) clip = 'run';

      // Blend the outgoing pose into the next clip, including interrupted attacks.
      const animator = entry.animator;
      if (entry.clip !== clip) {
        if (entry.clip) {
          entry.previousPose = new Float32Array(animator.jointRows);
          entry.transition = 0;
        }
        entry.clip = clip;
        animator.time = 0;
      }

      // Procedural locomotion layer driven by measured velocity (visual only).
      if (entry.locomotion && entry.asset.skin) {
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const rx = -Math.cos(yaw), rz = Math.sin(yaw);
        const vx = tracked ? (x - prevX) / elapsed : 0;
        const vz = tracked ? (z - prevZ) / elapsed : 0;
        const actionPose = clip !== 'idle' && clip !== 'run' && clip !== 'shoot';
        const aiming = (p.recoil > 0.05 || p.reloadTimer > 0) ? 1 : 0;
        let aimW = aiming;
        if (heroId === 'maestro_noir') {
          const target = game.mouseDown || p.recoil > .05 ? 1 : 0;
          const previous = tracked || elapsed === 0 ? (entry.aimBlend ?? target) : target;
          aimW = entry.aimBlend = previous + (target-previous)*(1-Math.exp(-(target ? 34 : 8)*dt));
        }
        const dashX = p.dashDir ? p.dashDir[0] : 0, dashZ = p.dashDir ? p.dashDir[1] : 0;
        const locoIn = {
          vf: vx * fx + vz * fz,
          vs: vx * rx + vz * rz,
          yaw,
          distance: speed * (heroId === 'maestro_noir' && tracked ? elapsed : dt),
          maxSpeed: (game.getHeroData() && game.getHeroData().stats.moveSpeed) || 9.5,
          airborne: airborneNow,
          vy: p.vy,
          slide: p.slideTimer > 0,
          zip: p.onZipline,
          ladder: p.onLadder,
          aimWeight: aimW,
          dash: p.dashTimer > 0,
          dashDir: [dashX * fx + dashZ * fz, -dashX * rx - dashZ * rz], // local (fwd, side)
          landTrigger: !!entry.pendingLanding,
          landLevel: entry.pendingLanding ? entry.pendingLanding.level : 'light',
          time: game.time,
        };
        const w = actionPose ? 0.5 : 1;
        const offs = entry.locomotion.update(dt, locoIn);
        window.HeroMotion?.apply(entry.locomotion,offs,locoIn,game.road?.wading?.(p)||0,dt);
        // Upper-body layer: aim/head/hit/weapon/cloth add on top of locomotion offsets.
        if (entry.upperBody) {
          const relYaw = (() => { let d = (p.yaw || 0) - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); return d; })();
          const accelF = entry.locomotion.accelF;
          const ub = entry.upperBody.update(dt, {
            relYaw: relYaw,
            pitch: p.pitch || 0,
            speed: speed,
            vf: locoIn.vf, vs: locoIn.vs,
            accelF,
            yawRate: (entry.prevYaw !== null) ? turn(p.yaw - entry.prevYaw) / Math.max(dt, 1e-3) : 0,
            land: entry.locomotion.landK || 0,
            wind: game.atmosphere?.wind?.x || 0,
            time: game.time,
          });
          animator.setUpperBodyOffsets(ub, actionPose ? 0.7 : 1);
        }
        entry.prevYaw = p.yaw;
        animator.setLocomotionOffsets(offs, w);
        // Body mechanics: pelvis/spine/shoulder biomechanics on the newly-weighted helpers.
        if (entry.bodyMech) {
          const lc = entry.locomotion;
          const bm = entry.bodyMech.update(dt, {
            speed, A: lc.stride, phase: lc.phase, momentum: lc.momentum,
            vf: locoIn.vf, vs: locoIn.vs,
            accelF: lc.accelF, accelS: lc.accelS,
            lean: lc.lean, brake: lc.brake, turn: lc.turn, pelvisYaw: lc.offsets.Root ? lc.offsets.Root[1] : 0,
            grounded: !airborneNow && !p.slideTimer && !p.onZipline,
            landK: lc.landK, landLevel: lc.landLevel, jumpK: lc.jumpK,
            dashK: lc.dashK, slideK: lc.slideK, aimWeight: aimW, recoil: p.recoil || 0,
          });
          entry._bodyMechRes = bm;
        }
        entry.pendingLanding = null;
      } else {
        animator.setLocomotionOffsets(null, 0);
        entry._bodyMechRes = entry.bodyMech ? entry.bodyMech.update(dt, { grounded:false }) : null;
        entry.pendingLanding = null;
      }

      // Ability layer: keyframed skeletal pose sequence (cosmetic).
      let abilityRes = null;
      if (entry.ability) {
        abilityRes = entry.ability.update(dt);
        entry._abilityRes = abilityRes;
      }

      // Combat action layer: recoil / reload / melee / cover / death (priority arbitrates).
      if (entry.combat) {
        const cIn = {
          recoil: p.recoil || 0,
          reloadTimer: p.reloadTimer || 0,
          reloadDuration: p.reloadDuration || 1.25,
          meleeSwing: game.combatFeel ? game.combatFeel.meleeSwing : 0,
          comboStep: game.combatFeel?.comboStep,
          meleeMaxCd: game.combatFeel ? game.combatFeel.meleeMaxCd : 1.25,
          coverBlend: p.coverBlend || 0,
          peekBlend: p.peekBlend || 0,
          peekSide: p.peekSide || game.cover?.peekSide || 1,
          dead: p.hp <= 0,
          speed,
          abilityR: entry._abilityRes && entry._abilityRes.key === 'R',
        };
        entry._combatRes = entry.combat.update(dt, cIn);
      } else {
        entry._combatRes = null;
      }
      // Procedural steps replace the baked run cycle, while action clips retain priority.
      animator.evaluate(dt, entry.locomotion && clip === 'run' ? 'idle' : clip);
      // Body-mechanics layer: distributed pelvis/spine/shoulder motion (additive, base-preserving).
      this.articulate(entry,heroId,p,game.time,speed,dt);
      const _bmRes = entry._bodyMechRes;
      if (_bmRes && _bmRes.rot) {
        animator.applyJointOffsets(_bmRes.rot, 1);
        if (_bmRes.trn) animator.applyJointTranslations(_bmRes.trn, 1);
      }
      animator.rebuildSkin();
      // Apply the ability pose on top of the evaluated base (ability overrides aim/arms with priority).
      const _abRes = entry._abilityRes;
      if (_abRes && _abRes.offsets) {
        animator.applyJointOffsets(_abRes.offsets, 1);
        animator.rebuildSkin();
      }
      const _cbRes = entry._combatRes;
      if (_cbRes && _cbRes.offsets) {
        animator.applyJointOffsets(_cbRes.offsets, 1);
        animator.rebuildSkin();
      }
      const asset = entry.asset;
      const s = asset.autoScale;
      const bob = entry.locomotion && asset.skin ? (entry.locomotion.bounce || 0) : (!asset.skin && speed > 0.8 && !p.onZipline) ? Math.abs(Math.sin(game.time * 10)) * 0.08 : 0;
      const lean = entry.locomotion ? 0 : (p.slideTimer > 0 ? -0.45 : 0);

      // ---- Foot IK + jump/landing pose (visual only), applied after locomotion pose.
      let pelvisDrop = 0;
      if (entry.footIK && (p.onZipline || p.onLadder || (dt && !tracked))) {
        entry.footIK.resetContacts();
        if (entry.armIK) { entry.armIK.wL = entry.armIK.wR = 0; }
        if (entry.ability) entry.ability.cancel();
        if (entry.bodyMech) entry.bodyMech.reset();
      }
      if (entry.footIK && asset.skin && !p.onZipline && !p.onLadder) {
        const sk = entry.ikScratch, FIK = window.CAVisuals.FootIK;
        if (!animator._nameIdx) { const o={}; asset.nodes.forEach((n,i)=>{if(n.name)o[n.name]=i;}); animator._nameIdx=o; }
        const I = animator._nameIdx;
        // Base model matrix (no pelvis drop yet) used for world<->model conversion.
        CursedApple3D.mat4TRS(this._modelMat, [x, y + bob, z], lean, yaw, 0, [s, s, s]);
        const mm = this._modelMat;
        for (let k=0;k<3;k++) mm[12+k] -= mm[k]*asset.bounds.centerX + mm[4+k]*asset.bounds.minY + mm[8+k]*asset.bounds.centerZ;
        FIK.invertAffine(sk.worldInv, mm);
        // Probe current animated foot world positions.
        animator._invalidateUp(I['Foot_L']); animator._computeWorld(I['Foot_L']);
        animator._invalidateUp(I['Foot_R']); animator._computeWorld(I['Foot_R']);
        const wfL = animator.worldMat[I['Foot_L']], wfR = animator.worldMat[I['Foot_R']];
        FIK.transformPoint(sk.worldFootL, mm, [wfL[12],wfL[13],wfL[14]]);
        FIK.transformPoint(sk.worldFootR, mm, [wfR[12],wfR[13],wfR[14]]);
        const hipWm = animator.worldMat[I['ThighL']];
        const hipsWorld = FIK.transformPoint([0,0,0], mm, [hipWm[12],hipWm[13],hipWm[14]]);

        const sampler = { sample: (fx, fz, hint) => {
          const gy = game.interiors?.getGroundHeight(fx,fz,hint || 0) ?? 0;
          return { y: gy + .05*s, normal: [0,1,0], valid: Math.abs(gy-groundNow)<.55 };
        } };
        entry.footIK.sampler = sampler;
        const legLen = 0.86 * s;

        const lc = entry.locomotion;
        const res = entry.footIK.update(dt, {
          footL: sk.worldFootL, footR: sk.worldFootR, hips: hipsWorld, groundY: groundNow, legLen,
          airborne: airborneNow, vy: p.vy, dash: p.dashTimer > 0, slide: p.slideTimer > 0,
          zip: p.onZipline, ladder: p.onLadder, debug: window.CAVisuals.__ikDebug === true,
          stancePhaseL: lc?.stancePhaseL, stancePhaseR: lc?.stancePhaseR,
          stanceL: lc ? lc.stanceL : undefined, stanceR: lc ? lc.stanceR : undefined,
          footRollL: lc ? lc.footRollL : 0, footRollR: lc ? lc.footRollR : 0,
          releaseRate: heroId === 'maestro_noir' ? 32 : 10,
          kneeSpread: heroId === 'cobb_the_drowning' ? 0.28 : 0.18,
        });
        if (res) {
          pelvisDrop = (res.pelvisDrop || 0) + .36 * (entry.locomotion?.slideK || 0);
          if (entry.locomotion && entry.locomotion.landDrop) pelvisDrop += entry.locomotion.landDrop;
          if (res.ikLegs) {
            // Apply pelvis drop to the model matrix, then recompute world foot positions
            // against the dropped matrix so IK targets stay in the final model space.
            CursedApple3D.mat4TRS(this._modelMat, [x, y + bob - pelvisDrop, z], lean, yaw, 0, [s, s, s]);
            for (let k=0;k<3;k++) mm[12+k] -= mm[k]*asset.bounds.centerX + mm[4+k]*asset.bounds.minY + mm[8+k]*asset.bounds.centerZ;
            FIK.invertAffine(sk.worldInv, mm);
            let anyW = 0;
            for (const leg of res.ikLegs) {
              if (leg.weight <= 0.005) { leg.weight = 0; continue; }
              anyW += leg.weight;
              // Raise the ankle around the planted forefoot before the IK solve.
              if (lc) leg.target[1] += s*(leg.foot === 'Foot_L' ? lc.heelL : lc.heelR) || 0;
              FIK.transformPoint(sk.tmp, sk.worldInv, leg.target);
              leg.target[0]=sk.tmp[0]; leg.target[1]=sk.tmp[1]; leg.target[2]=sk.tmp[2];
            }
            if (anyW > 0.005) { animator.applyLegIK(res.ikLegs); }
          }
          // ---- Milestone D: weapon handling & arm IK driven by measured skeleton dimensions.
          if (entry.armIK) {
            let relYaw = (p.yaw || 0) - yaw; relYaw = Math.atan2(Math.sin(relYaw), Math.cos(relYaw));
            const kick = window.CAVisuals.HeroGestures?.kick(p,heroId) || 0;
            const pitch = (p.pitch || 0) + kick*.54;
            const aimDir = [ Math.sin(relYaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(relYaw) * Math.cos(pitch) ];
            const shoulderR = animator.nodeWorldPos(heroId === 'maestro_noir' ? 'ArmR' : 'Clavicle_R');
            const shoulderL = animator.nodeWorldPos('Clavicle_L');
            if (shoulderR && shoulderL) {
              // Real bone lengths from the actual skeleton (Phase 7D pivot fix makes these true).
              if (!entry._armLen) {
                const er = animator.nodeWorldPos('Forearm_R'), hr = animator.nodeWorldPos('Hand_R');
                entry._armLen = Math.hypot(er[0]-shoulderR[0], er[1]-shoulderR[1], er[2]-shoulderR[2])
                              + Math.hypot(hr[0]-er[0], hr[1]-er[1], hr[2]-er[2]);
              }
              const info = window.CAVisuals.Weapons.CANON ? window.CAVisuals.Weapons.CANON[entry.weaponKind] : null;
              // ---- MAESTRO: one-handed gunslinger aim. Full arm reach toward aim, slight bend.
              if (heroId === 'maestro_noir') {
                const aim = Math.max(entry.aimBlend || 0, p.recoil || 0);
                const carry = Math.min(1, lc?.speed || 0)*(1-aim);
                const armBeat = Math.sin((lc?.phase || 0)-.35)*carry;
                const reach = entry._armLen * (.87 + .07*aim - .23*carry + .04*armBeat) - .042*(p.recoil || 0) - kick*.24;
                const tgtR = [
                  shoulderR[0] + aimDir[0]*reach,
                  shoulderR[1] + aimDir[1]*reach - .09 - .17*carry + .07*aim + .014*armBeat,
                  shoulderR[2] + aimDir[2]*reach,
                ];
                const poleR = [0.55, -0.35, -0.45];
                let armW = .76 + .2*aim;
                if (entry._abilityRes?.armIKScale !== undefined) armW *= entry._abilityRes.armIKScale;
                if (entry._combatRes?.armIKScale !== undefined) armW *= entry._combatRes.armIKScale;
                if (p.hp <= 0) armW = 0;
                entry.armIK.solve(animator, dt, { right: tgtR, left: null }, armW, { poleR, poleL: poleR });
              }
              // ---- SISTER SULFUR: two-handed rifle system. Trigger hand grips; support hand on
              // the actual foregrip point derived from the weapon frame (never assumed).
              else if (heroId === 'sister_sulfur' && info) {
                // Rifle stock sits near the right shoulder; grip point in front of chest.
                const grip = [
                  shoulderR[0]*0.45 + shoulderL[0]*0.55 + aimDir[0]*0.20,
                  shoulderR[1]*0.45 + shoulderL[1]*0.55 + aimDir[1]*0.20 - 0.06,
                  Math.max(shoulderR[2], shoulderL[2]) + aimDir[2]*0.20,
                ];
                // weapon frame at grip with aim orientation
                const fz = aimDir;
                let up = [0,1,0]; const d = fz[0]*up[0]+fz[1]*up[1]+fz[2]*up[2];
                let ux = up[0]-fz[0]*d, uy = up[1]-fz[1]*d, uz = up[2]-fz[2]*d;
                const ul = Math.hypot(ux,uy,uz)||1; ux/=ul; uy/=ul; uz/=ul;
                const rx0=uy*fz[2]-uz*fz[1], ry0=uz*fz[0]-ux*fz[2], rz0=ux*fz[1]-uy*fz[0];
                const g = info.foregrip, muz = info.muzzle;
                const pt = (v) => [ grip[0]+rx0*v[0]+ux*v[1]+fz[0]*v[2],
                                    grip[1]+ry0*v[0]+uy*v[1]+fz[1]*v[2],
                                    grip[2]+rz0*v[0]+uz*v[1]+fz[2]*v[2] ];
                const tgtR = pt([0, -0.03, 0.05]);            // trigger hand just under receiver
                const tgtL = pt(g);                            // support hand on the foregrip socket
                const poleR = [0.55, -0.35, -0.45];
                const poleL = [-0.55, -0.35, -0.45];
                let armW = 0.85;
                if (entry._abilityRes?.armIKScale !== undefined) armW *= entry._abilityRes.armIKScale;
                if (entry._combatRes?.armIKScale !== undefined) armW *= entry._combatRes.armIKScale;
                if (p.hp <= 0) armW = 0;
                entry.armIK.solve(animator, dt, { right: tgtR, left: tgtL }, armW, { poleR, poleL });
                // expose muzzle/grip world anchor for Phase-5 muzzle queries (model-space here)
                entry.weaponGrip = pt([0,0,0]);
              }
              // ---- COBB: melee brawler. No pistol aim pose; light two-hand anchor support during
              // melee swings only (heavy weapon both-hands feel), free-guard otherwise.
              else if (heroId === 'cobb_the_drowning') {
                const meleeW = (game.combatFeel && game.combatFeel.meleeSwing > 0) ? 1 : 0;
                if (meleeW && info) {
                  // both hands together on the anchor shaft during a swing
                  const grip = [
                    shoulderR[0]*0.5 + shoulderL[0]*0.5 + 0.0,
                    shoulderR[1]*0.5 + shoulderL[1]*0.5 - 0.16,
                    Math.max(shoulderR[2], shoulderL[2]) + 0.24,
                  ];
                  entry.armIK.solve(animator, dt, { right: grip, left: [grip[0]-0.09, grip[1]-0.05, grip[2]+0.08] }, 0.7,
                    { poleR: [0.55,-0.35,-0.45], poleL: [-0.55,-0.35,-0.45] });
                } else {
                  entry.armIK.solve(animator, dt, { right: null, left: null }, 0, {});
                }
              }
            }
          }
          entry._ikDebug = res;
          if (window.CAVisuals.__ikDebug) entry._ikDebugInfo = {
            footL: res.ikLegs ? res.ikLegs[0].target.slice() : null,
            footR: res.ikLegs ? res.ikLegs[1].target.slice() : null,
            wL: res.ikLegs ? res.ikLegs[0].weight : 0, wR: res.ikLegs ? res.ikLegs[1].weight : 0,
            pelvisDrop: pelvisDrop, land: res.landIntensity, level: res.landLevel,
            state: airborneNow ? 'air' : (p.slideTimer>0?'slide':(p.dashTimer>0?'dash':'ground')),
          };
        }
      }

      // Anchor the hero's free hand directly to the overhead zipline rail during travel.
      // Cobb holds his heavy tower shield on the left arm, so he grips the rail with Hand_R!
      const hanging = p.onZipline && p.hp > 0 && !!asset.skin;
      const cobbHang = hanging && heroId === 'cobb_the_drowning';
      if (hanging) {
        entry.previousPose = null;
        const trail = (p.ziplineDir || 1)*Math.cos(yaw);
        const swing = .06*Math.sin(game.time*4);
        animator.applyJointOffsets(cobbHang ? {
          Spine:[-.12*trail,0,-.06], ArmL:[.18,0,-.18], Forearm_L:[-.28,0,0],
          ThighL:[.24*trail + swing - .14,0,-.06],
          ThighR:[.24*trail - swing - .30,0,.06],
          ShinL:[.42,0,0], ShinR:[.68,0,0]
        } : {
          Spine:[-.10*trail,0,.06], ArmR:[.12,0,.12],
          ThighL:[.26*trail + swing - .18,0,-.08],
          ThighR:[.26*trail - swing - .38,0,.08],
          ShinL:[.36,0,0], ShinR:[.65,0,0]
        },1);
        animator.rebuildSkin();
      }
      if (cobbHang) {
        const shoulderR = animator.nodeWorldPos('ArmR');
        if (shoulderR) {
          const target = [shoulderR[0]-.12, shoulderR[1]+.76, shoulderR[2]+.08*(p.ziplineDir || 1)*Math.cos(yaw)];
          animator.applyArmIK([{thigh:'ArmR', shin:'Forearm_R', foot:'Hand_R',
            target, pole:[1,0,-.3], weight:1}]);
        }
      } else if ((hanging || (heroId === 'maestro_noir' && p.hp > 0 &&
          !p.onLadder && !airborneNow && !p.slideTimer && !p.dashTimer &&
          !p.reloadTimer && !game.combatFeel?.meleeSwing && !_abRes?.key && !p.coverBlend))) {
        const shoulder = animator.nodeWorldPos('ArmL');
        if (shoulder) {
          const gait = entry.locomotion;
          const beat = gait ? Math.sin(gait.phase-.25)*gait.stride : 0;
          const target = hanging
            ? [shoulder[0]+.13, shoulder[1]+.73, shoulder[2]+.08*(p.ziplineDir || 1)*Math.cos(yaw)]
            : [shoulder[0]-.115, shoulder[1]-.65+.055*beat*beat, shoulder[2]+.07-.22*beat];
          animator.applyArmIK([{thigh:'ArmL', shin:'Forearm_L', foot:'Hand_L',
            target, pole:hanging ? [-1,0,-.3] : [-.5,0,-1], weight:1}]);
        }
      }
      window.CAVisuals.HeroGestures?.idle?.(game,animator,heroId,clip!=='idle' || !!_abRes?.key || hanging);
      // Seat the support glove on the animated rifle after upper-body offsets.
      if (heroId === 'sister_sulfur' && !p.onZipline && !p.onLadder && p.hp > 0 &&
          !p.gesture && !p.reloadTimer && !_abRes?.key && !game.combatFeel?.meleeSwing) {
        const hand = animator.nodeWorldPos('Hand_R');
        const socket = window.CAVisuals.Weapons?.CANON?.[entry.weaponKind]?.foregrip;
        if (hand && socket) {
          const angle = (p.yaw || 0) - yaw;
          const pitch = (p.pitch || 0) + (window.CAVisuals.HeroGestures?.kick(p,heroId) || 0);
          const along = socket[2]*Math.cos(pitch) - (socket[1]+.055)*Math.sin(pitch);
          const rise = socket[2]*Math.sin(pitch) + (socket[1]+.055)*Math.cos(pitch);
          const target = [hand[0]+Math.sin(angle)*along,hand[1]+rise,hand[2]+Math.cos(angle)*along];
          animator.applyArmIK([{thigh:'ArmL',shin:'Forearm_L',foot:'Hand_L',
            target,pole:[-.55,-.35,-.45],weight:1}]);
        }
      }
      if (p.gesture) {
        if (_abRes?.key || airborneNow || hanging || p.hp<=0 || p.reloadTimer>0 || p.recoil>0 || game.combatFeel?.meleeSwing>0) p.gesture=null;
        else window.CAVisuals.HeroGestures?.pose(animator,heroId,game.time-p.gesture.start);
      }
      if (entry.previousPose) {
        entry.transition = Math.min(1,entry.transition + dt*9);
        const t = entry.transition;
        for (let i=0;i<animator.jointRows.length;i++) {
          animator.jointRows[i] = entry.previousPose[i]*(1-t)+animator.jointRows[i]*t;
        }
        if (t===1) entry.previousPose = null;
      }

      // Ground contact shadow
      renderer.drawShadow(x, z, p.onZipline ? 0.65 : 0.95, p.onZipline ? 0.28 : 0.56);

      // Final model matrix (with pelvis drop + ability center-of-gravity rootY applied).
      const abilityRootY = (entry._abilityRes && Number.isFinite(entry._abilityRes.rootY)) ? entry._abilityRes.rootY : 0;
      CursedApple3D.mat4TRS(
        this._modelMat,
        [x, y + bob - pelvisDrop + abilityRootY, z],
        lean, yaw, 0,
        [s, s, s]
      );
      const m = this._modelMat;
      for (let k=0;k<3;k++) {
        m[12+k] -= m[k]*asset.bounds.centerX + m[4+k]*asset.bounds.minY + m[8+k]*asset.bounds.centerZ;
      }
      if (hanging) {
        // Anchor the evaluated wrist (Hand_R for Cobb, Hand_L for Maestro/Sulfur), not the player origin.
        const hand = animator.nodeWorldPos(cobbHang ? 'Hand_R' : 'Hand_L');
        if (hand) {
          const grip = [x,y+2.52,z];
          for (let k=0;k<3;k++) m[12+k] = grip[k] - m[k]*hand[0] - m[4+k]*hand[1] - m[8+k]*hand[2];
        }
      }
      const gl = this.gl;
      const linearScene = Boolean(game.postProcess && game.postProcess.capturing);
      const shadows = renderer.shadows;
      const hasShadow = Boolean(shadows && shadows.available && shadows.enabled && shadows.depth);

      gl.useProgram(this.prog);
      const u = this.u;
      gl.uniformMatrix4fv(u.uVP, false, renderer.vpMat);
      gl.uniformMatrix4fv(u.uModel, false, this._modelMat);
      gl.uniform3fv(u.uCamPos, renderer.camPos);
      gl.uniform3fv(u.uFogNear, renderer.fogNearCol);
      gl.uniform3fv(u.uFogFar, renderer.fogFarCol);
      gl.uniform4fv(u.uLightPos, renderer.pointLightsPos);
      gl.uniform3fv(u.uLightCol, renderer.pointLightsCol);
      gl.uniform1i(u.uLinearScene, linearScene ? 1 : 0);

      const h = entry.hurt;
      const heroLook = HERO_LOOKS[heroId] || DEFAULT_LOOK;
      gl.uniform3f(u.uHurtTint, 1 + h * 1.3, 1 - h * 0.55, 1 - h * 0.55);
      gl.uniform3fv(u.uHeroPalette, heroLook.palette);
      gl.uniform3fv(u.uHeroAccent, heroLook.accent);
      gl.uniform1f(u.uHeroSeed, heroLook.seed);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D,this.renderer.heroDetailTex);
      gl.uniform1i(u.uHeroDetail,4);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, hasShadow ? shadows.depth : this.whiteTex);
      gl.uniform1i(u.uMoonDepth, 3);
      gl.uniform1f(u.uTexel, hasShadow ? 1.0 / shadows.size : 0.0);
      if (shadows) gl.uniformMatrix4fv(u.uLightVP, false, shadows.matrix);

      if (asset.skin) {
        gl.uniform4fv(u.uJointRows, entry.animator.jointRows);
      }

      const a = this.a;
      const close = window.HeroMotion?.near(entry,renderer.camPos,x,y,z,game.time);
      const cfg = HERO_GLB_PATHS[heroId];
      if (close && cfg && !entry.nearRequested && entry.asset.skin) {
        entry.nearRequested = true;
        fetch(cfg.path.split('.glb')[0]+'.near.glb?v=112')
          .then(res=>res.ok ? res.arrayBuffer() : null)
          .then(buf=>buf && this.loadFromArrayBuffer(heroId,buf,cfg.height,entry))
          .catch(err=>console.warn('Hero detail unavailable',err));
      }
      const high = close && entry.nearPrims;
      entry.drawTriangles = high ? entry.nearTriangles : entry.triangleCount;
      for (const gp of high || entry.gpuPrims) {
        gl.uniform1i(u.uSkinned, gp.skinned ? 1 : 0);
        gl.uniform4fv(u.uBaseColor, gp.baseColor);
        gl.uniform3fv(u.uEmissive, gp.emissive);
        gl.uniform1f(u.uMetallic, gp.metallic);
        gl.uniform1f(u.uRoughness, gp.roughness);
        gl.uniform1f(u.uSurface,gp.surface || 0);
        gl.uniform1f(u.uMaterialClass, gp.materialClass);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, gp.tex);
        gl.uniform1i(u.uBaseTex, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboPos);
        gl.enableVertexAttribArray(a.pos);
        gl.vertexAttribPointer(a.pos, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboNorm);
        gl.enableVertexAttribArray(a.norm);
        gl.vertexAttribPointer(a.norm, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboUv);
        gl.enableVertexAttribArray(a.uv);
        gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, 0, 0);

        if (gp.skinned && gp.vboJoints && gp.vboWeights) {
          gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboJoints);
          gl.enableVertexAttribArray(a.joints);
          gl.vertexAttribPointer(a.joints, 4, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboWeights);
          gl.enableVertexAttribArray(a.weights);
          gl.vertexAttribPointer(a.weights, 4, gl.FLOAT, false, 0, 0);
        } else {
          if (a.joints >= 0) { gl.disableVertexAttribArray(a.joints); gl.vertexAttrib4f(a.joints, 0, 0, 0, 0); }
          if (a.weights >= 0) { gl.disableVertexAttribArray(a.weights); gl.vertexAttrib4f(a.weights, 1, 0, 0, 0); }
        }

        if (gp.ibo) {
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gp.ibo);
          gl.drawElements(gl.TRIANGLES, gp.drawCount, gp.idxType, 0);
        } else {
          gl.drawArrays(gl.TRIANGLES, 0, gp.drawCount);
        }
      }

      // Restore engine3d GL state cleanly
      if (a.joints >= 0) gl.disableVertexAttribArray(a.joints);
      if (a.weights >= 0) gl.disableVertexAttribArray(a.weights);
      if (a.uv >= 0) gl.disableVertexAttribArray(a.uv);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(renderer.prog);
      renderer.boundMesh = null;

      // ---- Socketed weapon (GPU-skinned geometry has no baked weapon; it must be attached).
      this._drawWeapon(renderer, game, entry, heroId, animator, asset, p, s, yaw);
      // ---- Ability cast juice: hand charge glow, live 3D swing trail, and impact burst.
      this._drawAbilityJuice(renderer, game, entry, heroId, animator, asset);

      return true;
    }

    _drawAbilityJuice(renderer, game, entry, heroId, animator, asset) {
      const ab = entry._abilityRes;
      if (!ab) {
        if (entry._abTrail) entry._abTrail.length = 0;
        entry.abilityState = null;
        return;
      }
      if (!animator._nameIdx) { const o={}; asset.nodes.forEach((n,i)=>{if(n.name)o[n.name]=i;}); animator._nameIdx=o; }
      const I = animator._nameIdx;
      const m = this._modelMat;
      const nodeWorld = (name) => {
        const idx = I[name]; if (idx === undefined) return null;
        animator._invalidateUp(idx); animator._computeWorld(idx);
        const w = animator.worldMat[idx];
        const lx = w[12], ly = w[13], lz = w[14];
        return [
          m[0]*lx + m[4]*ly + m[8]*lz + m[12],
          m[1]*lx + m[5]*ly + m[9]*lz + m[13],
          m[2]*lx + m[6]*ly + m[10]*lz + m[14],
        ];
      };
      const handR = nodeWorld('Hand_R');
      const handL = ab.dualHand ? nodeWorld('Hand_L') : null;
      const col = ab.color || [1.0, 0.72, 0.24];
      const glow = ab.glow || 0;
      const tip = (heroId === 'cobb_the_drowning' && entry.muzzleWorld && entry.muzzleWorld.every(Number.isFinite))
        ? entry.muzzleWorld : handR;

      if (handR && handR.every(Number.isFinite)) {
        entry.abilityState = {
          key: ab.key, u: ab.u, color: col, glow, camBoost: ab.camBoost || 0,
          handWorld: handR, time: game.time,
        };
        const gl = this.gl;
        gl.enable(gl.DEPTH_TEST);
        // 1. Hand charge orb + orbiting energy shards
        const pulse = 0.85 + 0.3 * Math.sin(game.time * 28);
        const rSize = (ab.key === 'R' ? 0.22 : 0.15) * glow * pulse;
        const drawGlow = (pt) => {
          if (!pt) return;
          renderer.drawTRS('sphere', pt, game.time * 4, [rSize, rSize, rSize], [col[0]*1.5, col[1]*1.5, col[2]*1.5, 0.85 * glow], 4);
          for (let k = 0; k < 3; k++) {
            const ang = game.time * 11 + k * (Math.PI * 2 / 3);
            const rad = rSize * 1.55;
            renderer.drawTRS('box', [pt[0] + Math.cos(ang)*rad, pt[1] + Math.sin(ang*1.4)*rad*0.45, pt[2] + Math.sin(ang)*rad],
              ang, [0.04, 0.04, 0.11], [col[0]*1.7, col[1]*1.7, col[2]*1.7, 0.75 * glow], 4);
          }
        };
        drawGlow(handR);
        if (handL) drawGlow(handL);

        // 2. Live 3D motion trail ribbon following the casting hand / Cobb's anchor tip
        if (!entry._abTrail) entry._abTrail = [];
        const trail = entry._abTrail;
        if (ab.trail && tip && tip.every(Number.isFinite)) {
          trail.push([tip[0], tip[1], tip[2]]);
          if (trail.length > 10) trail.shift();
        } else if (trail.length > 0) {
          trail.shift();
        }
        if (trail.length >= 2 && typeof renderer.drawBeam === 'function') {
          const baseThick = ab.key === 'R' ? 0.16 : (heroId === 'cobb_the_drowning' ? 0.14 : 0.10);
          for (let i = 1; i < trail.length; i++) {
            const frac = i / (trail.length - 1);
            renderer.drawBeam(trail[i - 1], trail[i], baseThick * frac, [col[0]*1.5, col[1]*1.5, col[2]*1.5, 0.8 * frac * glow], 4);
          }
        }

        // 3. Peak impact cue: micro camera shake + burst sparks at the casting hand/weapon
        if (ab.impact) {
          if (game.combatFeel?.addShake) game.combatFeel.addShake(ab.key === 'R' ? 0.16 : 0.07);
          if (game.combatVfx?.spark && tip) game.combatVfx.spark(tip[0], tip[1], tip[2], col, ab.key === 'R' ? 12 : 7);
        }
      }
    }

    // Bind the shared skinned program and draw one primitive set using jointRows.
    _skinDrawPrims(gpuPrims, jointRows, hasShadow, shadows, hurt = 0, linearScene = false) {
      const gl = this.gl, u = this.u, a = this.a;
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(u.uVP, false, this.renderer.vpMat);
      gl.uniform3fv(u.uCamPos, this.renderer.camPos);
      gl.uniform3fv(u.uFogNear, this.renderer.fogNearCol);
      gl.uniform3fv(u.uFogFar, this.renderer.fogFarCol);
      gl.uniform4fv(u.uLightPos, this.renderer.pointLightsPos);
      gl.uniform3fv(u.uLightCol, this.renderer.pointLightsCol);
      gl.uniform1i(u.uLinearScene, linearScene ? 1 : 0);
      gl.uniform3f(u.uHurtTint, 1 + hurt * 1.35, 1 - hurt * 0.55, 1 - hurt * 0.55);
      gl.uniform1f(u.uHeroSeed, 1.0);
      gl.uniform3f(u.uHeroPalette, 1, 1, 1); gl.uniform3f(u.uHeroAccent, 1, 1, 1);
      if (jointRows) gl.uniform4fv(u.uJointRows, jointRows);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D,this.renderer.heroDetailTex);
      gl.uniform1i(u.uHeroDetail,4);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, hasShadow ? shadows.depth : this.whiteTex);
      gl.uniform1i(u.uMoonDepth, 3);
      gl.uniform1f(u.uTexel, hasShadow ? 1.0 / shadows.size : 0.0);
      if (shadows) gl.uniformMatrix4fv(u.uLightVP, false, shadows.matrix);
      for (const gp of gpuPrims) {
        gl.uniform1i(u.uSkinned, gp.skinned ? 1 : 0);
        gl.uniform4fv(u.uBaseColor, gp.baseColor || [1,1,1,1]);
        gl.uniform3fv(u.uEmissive, gp.emissive || [0,0,0]);
        gl.uniform1f(u.uMetallic, gp.metallic); gl.uniform1f(u.uRoughness, gp.roughness);
        gl.uniform1f(u.uSurface,gp.surface || 0);
        gl.uniform1f(u.uMaterialClass, gp.materialClass || 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gp.tex || this.whiteTex); gl.uniform1i(u.uBaseTex, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboPos); gl.enableVertexAttribArray(a.pos); gl.vertexAttribPointer(a.pos,3,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboNorm); gl.enableVertexAttribArray(a.norm); gl.vertexAttribPointer(a.norm,3,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboUv); gl.enableVertexAttribArray(a.uv); gl.vertexAttribPointer(a.uv,2,gl.FLOAT,false,0,0);
        if (gp.skinned && gp.vboJoints && gp.vboWeights) {
          gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboJoints); gl.enableVertexAttribArray(a.joints); gl.vertexAttribPointer(a.joints,4,gl.FLOAT,false,0,0);
          gl.bindBuffer(gl.ARRAY_BUFFER, gp.vboWeights); gl.enableVertexAttribArray(a.weights); gl.vertexAttribPointer(a.weights,4,gl.FLOAT,false,0,0);
        } else { if (a.joints>=0){gl.disableVertexAttribArray(a.joints);gl.vertexAttrib4f(a.joints,0,0,0,0);} if (a.weights>=0){gl.disableVertexAttribArray(a.weights);gl.vertexAttrib4f(a.weights,1,0,0,0);} }
        if (gp.ibo) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gp.ibo); gl.drawElements(gl.TRIANGLES, gp.drawCount, gp.idxType, 0); }
        else gl.drawArrays(gl.TRIANGLES, 0, gp.drawCount);
      }
      if (a.joints>=0) gl.disableVertexAttribArray(a.joints);
      if (a.weights>=0) gl.disableVertexAttribArray(a.weights);
      if (a.uv>=0) gl.disableVertexAttribArray(a.uv);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(this.renderer.prog);
      this.renderer.boundMesh = null;
    }

    // Draw a skinned creep at world (x,y,z,yaw) using its CreepAnimator offsets. Returns true if drawn.
    drawSkinnedCreep(renderer, creep, x, y, z, yaw, scale) {
      const e = this.creeps[creep.kind];
      if (!e || e.status !== 'ready' || !creep.animato) return false;
      if (!renderer.vpMat) return false;
      const animator = e.animator, asset = e.asset;
      const dt = Math.max(0, Math.min(0.05, creep.dt || 0));
      const offs = (creep.step === false || dt <= 0) ? creep.animato.offsets : (creep.animato.update(dt, creep.animInp || {}) || creep.animato.offsets);
      animator.setLocomotionOffsets(offs, 1);
      animator.evaluate(dt, 'idle');
      const s = scale || asset.autoScale;
      const mm = this._modelMat;
      CursedApple3D.mat4TRS(mm, [x, y, z], 0, yaw, 0, [s, s, s]);
      for (let k=0;k<3;k++) mm[12+k] -= mm[k]*asset.bounds.centerX + mm[4+k]*asset.bounds.minY + mm[8+k]*asset.bounds.centerZ;
      const gl = this.gl;
      const shadows = renderer.shadows;
      const hasShadow = Boolean(shadows && shadows.available && shadows.enabled && shadows.depth);
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.u.uModel, false, mm);
      this._skinDrawPrims(e.gpuPrims, animator.jointRows, hasShadow, shadows, creep.hurt || 0, creep.linearScene);
      // Attach creep's 3D weapon to its animated right arm (ArmR) and record live world muzzle!
      if (e.weaponMesh && window.CAVisuals?.Weapons?.CANON?.[e.weaponKind]) {
        if (!animator._nameIdx) { const o={}; asset.nodes.forEach((n,i)=>{if(n.name)o[n.name]=i;}); animator._nameIdx=o; }
        const armIdx = animator._nameIdx['ArmR'];
        if (armIdx !== undefined) {
          animator._invalidateUp(armIdx); animator._computeWorld(armIdx);
          const aw = animator.worldMat[armIdx];
          // Hand lies ~0.52m down the ArmR bone (-Y in bind pose, rotated forward when aiming)
          const hx = aw[12] - aw[4] * 0.52, hy = aw[13] - aw[5] * 0.52, hz = aw[14] - aw[6] * 0.52;
          const wm = this._wm || (this._wm = new Float32Array(16));
          wm[0]=1; wm[1]=0; wm[2]=0; wm[3]=0;
          wm[4]=0; wm[5]=1; wm[6]=0; wm[7]=0;
          wm[8]=0; wm[9]=0; wm[10]=1; wm[11]=0;
          wm[12]=hx; wm[13]=hy; wm[14]=hz; wm[15]=1;
          const out = this._wOut || (this._wOut = new Float32Array(16));
          CursedApple3D.mat4Mul(out, mm, wm);
          gl.enable(gl.DEPTH_TEST);
          renderer.drawBatchMesh(e.weaponMesh, out, null, 9);
          if (creep.ref) {
            const mz = window.CAVisuals.Weapons.CANON[e.weaponKind].muzzle;
            creep.ref._muzzleWorld = [
              out[0]*mz[0] + out[4]*mz[1] + out[8]*mz[2] + out[12],
              out[1]*mz[0] + out[5]*mz[1] + out[9]*mz[2] + out[13],
              out[2]*mz[0] + out[6]*mz[1] + out[10]*mz[2] + out[14],
            ];
          }
        }
      }
      return true;
    }

    // Attach the hero's weapon to the animated Weapon_R / Weapon_L sockets. The canonical weapon
    // mesh is authored grip-at-origin / barrel-along-+Z; we build a mount matrix whose +Z axis is
    // the aim direction and whose origin is the animated Weapon_R position, so the barrel aligns
    // with the aim vector regardless of the hand's residual orientation (fixes Sulfur's weapon).
    _drawWeapon(renderer, game, entry, heroId, animator, asset, p, s, yaw) {
      if (!entry.weaponMesh || !window.CAVisuals?.Weapons?.CANON) return;
      const info = window.CAVisuals.Weapons.CANON[entry.weaponKind];
      if (!info) return;
      if (!animator._nameIdx) { const o={}; asset.nodes.forEach((n,i)=>{if(n.name)o[n.name]=i;}); animator._nameIdx=o; }
      const I = animator._nameIdx;
      // Attach directly to Hand_R (actual palm) rather than Weapon_R (which sits +0.21m up toward the elbow in the GLB).
      const sockIdx = I['Hand_R'] !== undefined ? I['Hand_R'] : I['Weapon_R'];
      if (sockIdx === undefined) return; // graceful fallback: no socket
      // Animated palm position (model space).
      animator._invalidateUp(sockIdx); animator._computeWorld(sockIdx);
      const sw = animator.worldMat[sockIdx];
      let mx = sw[12], my = sw[13], mz = sw[14];
      // Aim direction in model space: character faces +Z at relYaw=0.
      let relYaw = (p.yaw || 0) - yaw; relYaw = Math.atan2(Math.sin(relYaw), Math.cos(relYaw));
      const pitch = (p.pitch || 0) + (window.CAVisuals.HeroGestures?.kick(p,heroId) || 0);
      // camera-relative offset: weapon should point where crosshair aims incl. pitch.
      const cy = Math.cos(relYaw), sy = Math.sin(relYaw);
      let fz = [sy * Math.cos(pitch), Math.sin(pitch), cy * Math.cos(pitch)];
      // Convert model-forward to world-forward; but we build matrix in model space then premultiply model.
      // Build orthonormal basis with Z=fz (fwd), Y≈up, X=right.
      let up = [0, 1, 0];
      // orthogonalize
      const d = fz[0]*up[0]+fz[1]*up[1]+fz[2]*up[2];
      let ux = up[0]-fz[0]*d, uy = up[1]-fz[1]*d, uz = up[2]-fz[2]*d;
      const ul = Math.hypot(ux,uy,uz)||1; ux/=ul; uy/=ul; uz/=ul;
      const rx0 = uy*fz[2]-uz*fz[1], ry0 = uz*fz[0]-ux*fz[2], rz0 = ux*fz[1]-uy*fz[0];
      if (heroId === 'sister_sulfur') {
        // Raise the receiver above the trigger palm in weapon space.
        mx += ux*.055; my += uy*.055; mz += uz*.055;
      }
      // model-space weapon matrix (grip at socket). Column-major 4x4.
      const wm = this._wm || (this._wm = new Float32Array(16));
      if (heroId === 'cobb_the_drowning') {
        // Cobb is a melee brawler: his anchor-axe ALWAYS follows the animated Weapon_R bone,
        // never locking horizontally to the crosshair like a firearm.
        const lx = Math.hypot(sw[0], sw[1], sw[2]) || 1;
        const ly = Math.hypot(sw[4], sw[5], sw[6]) || 1;
        const lz = Math.hypot(sw[8], sw[9], sw[10]) || 1;
        wm[0]=sw[0]/lx; wm[1]=sw[1]/lx; wm[2]=sw[2]/lx; wm[3]=0;
        wm[4]=sw[4]/ly; wm[5]=sw[5]/ly; wm[6]=sw[6]/ly; wm[7]=0;
        wm[8]=sw[8]/lz; wm[9]=sw[9]/lz; wm[10]=sw[10]/lz; wm[11]=0;
        wm[12]=mx; wm[13]=my; wm[14]=mz; wm[15]=1;
      } else {
        wm[0]=rx0; wm[1]=ry0; wm[2]=rz0; wm[3]=0;
        wm[4]=ux;  wm[5]=uy;  wm[6]=uz;  wm[7]=0;
        wm[8]=fz[0]; wm[9]=fz[1]; wm[10]=fz[2]; wm[11]=0;
        wm[12]=mx; wm[13]=my; wm[14]=mz; wm[15]=1;
      }
      // world = modelMatrix * wm
      const out = this._wOut || (this._wOut = new Float32Array(16));
      CursedApple3D.mat4Mul(out, this._modelMat, wm);
      const gl = this.gl;
      gl.enable(gl.DEPTH_TEST);
      renderer.drawBatchMesh(entry.weaponMesh, out, null, 9);
      // Track resolved muzzle (world) for optional VFX alignment queries.
      const mz4 = [info.muzzle[0], info.muzzle[1], info.muzzle[2]];
      const wxp = out[0]*mz4[0]+out[4]*mz4[1]+out[8]*mz4[2]+out[12];
      const wyp = out[1]*mz4[0]+out[5]*mz4[1]+out[9]*mz4[2]+out[13];
      const wzp = out[2]*mz4[0]+out[6]*mz4[1]+out[10]*mz4[2]+out[14];
      entry.muzzleWorld = [wxp, wyp, wzp];
      entry.muzzleWorldTime = game.time;
      entry.foregripWorld = null;
    }

    _disposeHero(heroId) {
      const e = this.heroes[heroId];
      if (!e || !e.gpuPrims) return;
      const gl = this.gl;
      for (const gp of e.gpuPrims.concat(e.nearPrims || [])) {
        [gp.vboPos, gp.vboNorm, gp.vboUv, gp.vboJoints, gp.vboWeights, gp.ibo].forEach(b => b && gl.deleteBuffer(b));
        if (gp.ownsTex && gp.tex) gl.deleteTexture(gp.tex);
      }
      if (e.weaponMesh) this.renderer.deleteBatchMesh(e.weaponMesh);
      delete this.heroes[heroId];
    }

    dispose() {
      for (const id of Object.keys(this.heroes)) this._disposeHero(id);
      if (this.gl) {
        if (this.whiteTex) this.gl.deleteTexture(this.whiteTex);
        if (this.prog) this.gl.deleteProgram(this.prog);
      }
      this.available = false;
    }
  }

  CursedAppleSkinnedRenderer.HERO_GLB_PATHS = HERO_GLB_PATHS;
  window.CursedAppleSkinnedRenderer = CursedAppleSkinnedRenderer;
})();
