// Zero-Dependency WebGL 3D Renderer for Browser Deadlock ("Cursed Apple" Noir Engine)
class CursedApple3D {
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

    this.camPos = [0, 4, -70];
    this.camTarget = [0, 3, -50];
    this.fov = (58 * Math.PI) / 180;

    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.vpMat = new Float32Array(16);

    // Up to 6 dynamic point lights: [x,y,z, radius, r,g,b]
    this.pointLightsPos = new Float32Array(6 * 4);
    this.pointLightsCol = new Float32Array(6 * 3);
    this.numPointLights = 0;

    this.initShaders();
    this.initMeshes();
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
      uniform mat4 uVP;
      uniform mat4 uModel;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vNorm;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vLocalPos = aPos;
        vNorm = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNorm);
        gl_Position = uVP * wp;
      }
    `;

    const fsSource = `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vNorm;

      uniform vec4 uColor;
      uniform int uMatType;
      uniform vec3 uCamPos;
      uniform float uTime;
      uniform float uWireWaveZ;

      uniform vec4 uLightPos[6];
      uniform vec3 uLightCol[6];

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 N = normalize(vNorm);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 base = uColor.rgb;
        float alpha = uColor.a;

        // Material 4: Pure Emissive / Neon / Shield / Beam
        if (uMatType == 4) {
          float fres = 1.0 - abs(dot(N, V));
          vec3 col = base * (1.08 + 0.45 * fres);
          float dist = length(uCamPos - vWorldPos);
          float fog = clamp(exp(-dist * 0.0055), 0.0, 1.0);
          vec3 fogCol = vec3(0.065, 0.062, 0.115);
          gl_FragColor = vec4(mix(fogCol, col, fog), alpha);
          return;
        }

        // Material 1: 1940s NY Brick Tenement + Lit Windows
        float emissiveBoost = 0.0;
        vec3 windowGlow = vec3(0.0);
        if (uMatType == 1) {
          vec2 uv = (abs(N.x) > 0.5) ? vWorldPos.zy : vWorldPos.xy;
          // Brick pattern
          vec2 brickUV = uv * vec2(1.4, 2.8);
          brickUV.x += step(1.0, mod(brickUV.y, 2.0)) * 0.5;
          vec2 bf = fract(brickUV);
          float mortar = step(0.08, bf.x) * step(0.12, bf.y);
          float bNoise = hash21(floor(brickUV)) * 0.18;
          base = mix(vec3(0.11, 0.09, 0.10), base * (0.88 + bNoise), mortar);

          // Procedural Apartment / Occult Windows above ground floor
          if (abs(N.y) < 0.3 && vWorldPos.y > 2.6) {
            vec2 cell = vec2(uv.x * 0.36, (vWorldPos.y - 2.2) * 0.31);
            vec2 cf = fract(cell);
            vec2 cid = floor(cell);
            float inWin = step(0.24, cf.x) * step(cf.x, 0.76) * step(0.20, cf.y) * step(cf.y, 0.80);
            if (inWin > 0.5) {
              float rnd = hash21(cid + floor(vWorldPos.z * 0.05));
              // Mullion crossbars
              float frame = step(abs(cf.x - 0.5), 0.03) + step(abs(cf.y - 0.52), 0.025);
              if (frame > 0.5) {
                base = vec3(0.06, 0.05, 0.07);
              } else if (rnd > 0.38) {
                float flicker = 0.9 + 0.1 * sin(uTime * 2.5 + rnd * 30.0);
                vec3 warmWin = mix(vec3(1.0, 0.68, 0.28), vec3(0.32, 0.88, 0.78), step(0.87, rnd));
                windowGlow = warmWin * flicker * (0.65 + 0.45 * fract(rnd * 13.7));
                emissiveBoost = 1.0;
              } else {
                base = vec3(0.05, 0.06, 0.10);
              }
            }
          }
        }
        // Material 2: Wet Cobblestone Avenue & Lane Markings
        else if (uMatType == 2) {
          vec2 ruv = vWorldPos.xz * 0.85;
          ruv.x += step(1.0, mod(ruv.y, 2.0)) * 0.5;
          vec2 rf = fract(ruv);
          float edge = smoothstep(0.03, 0.12, rf.x) * smoothstep(0.03, 0.12, rf.y);
          float stoneVar = hash21(floor(ruv)) * 0.12;
          base = mix(vec3(0.05, 0.05, 0.07), base + stoneVar * 0.4, edge);

          // Center golden transit lane guide & curbs
          float centerStripe = smoothstep(0.22, 0.14, abs(vWorldPos.x)) * step(0.4, fract(vWorldPos.z * 0.18));
          base = mix(base, vec3(0.52, 0.38, 0.16), centerStripe * 0.65);

          // Wet overhead golden zipline reflection down the center of the street
          float zipRefl = exp(-abs(vWorldPos.x) * 0.32) * 0.22;
          windowGlow += vec3(0.95, 0.68, 0.24) * zipRefl;
        }
        // Material 3: Carved Occult Stone Arches & Pillars
        else if (uMatType == 3) {
          float flute = sin(vLocalPos.x * 18.0) * sin(vLocalPos.z * 18.0) * 0.06;
          float band = step(0.88, fract(vWorldPos.y * 0.55)) * 0.12;
          base = base * (0.94 + flute) + vec3(0.18, 0.14, 0.08) * band;
        }

        // Directional Moonlight + Warm Bounce
        vec3 Ldir = normalize(vec3(-0.42, 0.82, -0.38));
        float ndl = max(dot(N, Ldir), 0.0);
        vec3 ambient = vec3(0.17, 0.16, 0.25) + vec3(0.08, 0.05, 0.03) * max(0.0, -N.y);
        vec3 lit = base * (ambient + vec3(0.68, 0.66, 0.82) * ndl);

        // Subtle Rim Light for Silhouette Clarity
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        lit += vec3(0.22, 0.26, 0.42) * rim * 0.55;

        // Dynamic Point Lights
        for (int i = 0; i < 6; i++) {
          float rad = uLightPos[i].w;
          if (rad > 0.1) {
            vec3 toL = uLightPos[i].xyz - vWorldPos;
            float d = length(toL);
            if (d < rad) {
              float att = pow(1.0 - d / rad, 2.0);
              float pNdl = max(dot(N, toL / max(d, 0.001)), 0.15);
              lit += base * uLightCol[i] * att * pNdl * 2.1 + uLightCol[i] * att * 0.22;
            }
          }
        }

        lit += windowGlow;

        // Sweeping Code-Blueprint Wave Effect (for Block 1 & Block 2 code reveal!)
        float waveDist = abs(vWorldPos.z - uWireWaveZ);
        if (waveDist < 16.0) {
          float wMask = 1.0 - waveDist / 16.0;
          vec3 gf = abs(fract(vWorldPos * 0.75) - 0.5);
          float gridLine = 1.0 - smoothstep(0.02, 0.07, min(min(gf.x, gf.y), gf.z));
          lit = mix(lit, vec3(0.18, 0.95, 0.82) * (0.35 + gridLine * 1.3), wMask * 0.78);
        }

        // Atmospheric Cursed-Apple Evening Fog
        float dist = length(uCamPos - vWorldPos);
        float fog = clamp(exp(-dist * 0.0082), 0.0, 1.0);
        vec3 fogCol = mix(vec3(0.075, 0.068, 0.125), vec3(0.16, 0.10, 0.11), clamp((vWorldPos.z + 90.0) / 200.0, 0.0, 1.0));
        vec3 finalCol = mix(fogCol, lit, fog);

        gl_FragColor = vec4(finalCol, alpha);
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
      uVP: gl.getUniformLocation(prog, 'uVP'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uMatType: gl.getUniformLocation(prog, 'uMatType'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uWireWaveZ: gl.getUniformLocation(prog, 'uWireWaveZ'),
      uLightPos: gl.getUniformLocation(prog, 'uLightPos[0]'),
      uLightCol: gl.getUniformLocation(prog, 'uLightCol[0]'),
    };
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
    // Top & bottom caps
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
  }

  clearLights() {
    this.pointLightsPos.fill(0);
    this.pointLightsCol.fill(0);
    this.numPointLights = 0;
  }

  addPointLight(x, y, z, radius, r, g, b) {
    if (this.numPointLights >= 6) return;
    const i = this.numPointLights++;
    this.pointLightsPos[i * 4 + 0] = x;
    this.pointLightsPos[i * 4 + 1] = y;
    this.pointLightsPos[i * 4 + 2] = z;
    this.pointLightsPos[i * 4 + 3] = radius;
    this.pointLightsCol[i * 3 + 0] = r;
    this.pointLightsCol[i * 3 + 1] = g;
    this.pointLightsCol[i * 3 + 2] = b;
  }

  beginFrame(timeSec) {
    const gl = this.gl;
    gl.clearColor(0.065, 0.06, 0.115, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    CursedApple3D.mat4Perspective(this.projMat, this.fov, this.width / this.height, 0.25, 260.0);
    CursedApple3D.mat4LookAt(this.viewMat, this.camPos, this.camTarget, [0, 1, 0]);
    CursedApple3D.mat4Mul(this.vpMat, this.projMat, this.viewMat);

    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.locs.uVP, false, this.vpMat);
    gl.uniform3fv(this.locs.uCamPos, this.camPos);
    gl.uniform1f(this.locs.uTime, timeSec);
    gl.uniform1f(this.locs.uWireWaveZ, this.wireframeWaveZ);
    gl.uniform4fv(this.locs.uLightPos, this.pointLightsPos);
    gl.uniform3fv(this.locs.uLightCol, this.pointLightsCol);
  }

  bindMesh(name) {
    const gl = this.gl;
    const m = this.meshes[name];
    if (this.boundMesh === m) return m;
    this.boundMesh = m;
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

  // Draw an oriented 3D beam / cable / lightning segment between two 3D points
  drawBeam(p1, p2, thickness, color, matType = 4) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], dz = p2[2] - p1[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.001) return;
    const mx = (p1[0] + p2[0]) * 0.5;
    const my = (p1[1] + p2[1]) * 0.5;
    const mz = (p1[2] + p2[2]) * 0.5;

    const ux = dx / len, uy = dy / len, uz = dz / len;
    // Build orthonormal basis with Y aligned along beam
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
    this.drawMesh('box', m, color, matType);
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

  // R = Ry * Rx * Rz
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
