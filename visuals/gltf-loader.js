// visuals/gltf-loader.js — Zero-Dependency Binary glTF 2.0 (.glb) Parser & Skeleton Evaluator
// Supports:
// - Embedded meshes (POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0, indices)
// - Embedded PBR BaseColor textures (PNG / JPEG / WebP) + metallic/roughness/emissive factors
// - Skins (up to 64 joints for full Mixamo / Blender rigs) + inverseBindMatrices
// - Animations (LINEAR / STEP translation & scale, SLERP rotation) with clip crossfading
// - Auto-height normalization (handles Mixamo cm-scale or Blender m-scale seamlessly)
// - Static (unrigged) .glb meshes from Tripo3D / Meshy / Rodin with graceful fallback
(function () {
  'use strict';

  const IDENTITY16 = new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);

  const COMPONENT_ARRAYS = {
    5120: Int8Array,
    5121: Uint8Array,
    5122: Int16Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
  };

  const TYPE_COUNTS = {
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
    MAT4: 16,
  };

  function quatSlerp(out, a, b, t) {
    let ax = a[0], ay = a[1], az = a[2], aw = a[3];
    let bx = b[0], by = b[1], bz = b[2], bw = b[3];
    let dot = ax * bx + ay * by + az * bz + aw * bw;
    if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let s0, s1;
    if (1.0 - dot > 0.0005) {
      const omega = Math.acos(Math.min(1, dot));
      const sinO = Math.sin(omega);
      s0 = Math.sin((1.0 - t) * omega) / sinO;
      s1 = Math.sin(t * omega) / sinO;
    } else {
      s0 = 1.0 - t;
      s1 = t;
    }
    out[0] = s0 * ax + s1 * bx;
    out[1] = s0 * ay + s1 * by;
    out[2] = s0 * az + s1 * bz;
    out[3] = s0 * aw + s1 * bw;
    const l = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l; out[3] /= l;
  }

  function mat4FromTRS(out, t, q, s) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s[0], sy = s[1], sz = s[2];

    out[0] = (1 - (yy + zz)) * sx;
    out[1] = (xy + wz) * sx;
    out[2] = (xz - wy) * sx;
    out[3] = 0;

    out[4] = (xy - wz) * sy;
    out[5] = (1 - (xx + zz)) * sy;
    out[6] = (yz + wx) * sy;
    out[7] = 0;

    out[8] = (xz + wy) * sz;
    out[9] = (yz - wx) * sz;
    out[10] = (1 - (xx + yy)) * sz;
    out[11] = 0;

    out[12] = t[0];
    out[13] = t[1];
    out[14] = t[2];
    out[15] = 1;
  }

  function mat4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
  }

  function readAccessor(gltf, binView, accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const Ctor = COMPONENT_ARRAYS[acc.componentType];
    const comps = TYPE_COUNTS[acc.type];
    const bpe = Ctor.BYTES_PER_ELEMENT;
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (comps * bpe);

    if (stride === comps * bpe) {
      return new Ctor(binView.buffer, binView.byteOffset + byteOffset, acc.count * comps);
    }
    // De-interleave strided buffer view into a tight typed array
    const out = new Ctor(acc.count * comps);
    const dv = new DataView(binView.buffer, binView.byteOffset);
    for (let i = 0; i < acc.count; i++) {
      const base = byteOffset + i * stride;
      for (let c = 0; c < comps; c++) {
        const off = base + c * bpe;
        if (acc.componentType === 5126) out[i * comps + c] = dv.getFloat32(off, true);
        else if (acc.componentType === 5123) out[i * comps + c] = dv.getUint16(off, true);
        else if (acc.componentType === 5121) out[i * comps + c] = dv.getUint8(off);
        else if (acc.componentType === 5125) out[i * comps + c] = dv.getUint32(off, true);
        else if (acc.componentType === 5122) out[i * comps + c] = dv.getInt16(off, true);
        else out[i * comps + c] = dv.getInt8(off);
      }
    }
    return out;
  }

  function toFloatArray(arr, normalized, compType) {
    if (arr instanceof Float32Array) return arr;
    const out = new Float32Array(arr.length);
    const div = normalized ? (compType === 5121 ? 255 : (compType === 5123 ? 65535 : 1)) : 1;
    for (let i = 0; i < arr.length; i++) out[i] = arr[i] / div;
    return out;
  }

  function decodeImageFromBufferView(gltf, binView, imageIdx) {
    return new Promise((resolve) => {
      const imgDef = gltf.images && gltf.images[imageIdx];
      if (!imgDef || imgDef.bufferView === undefined) return resolve(null);
      const bv = gltf.bufferViews[imgDef.bufferView];
      const bytes = new Uint8Array(binView.buffer, binView.byteOffset + (bv.byteOffset || 0), bv.byteLength);
      const blob = new Blob([bytes], { type: imgDef.mimeType || 'image/png' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }

  function classifyClipName(name) {
    const n = String(name || '').toLowerCase();
    if (n.includes('run') || n.includes('sprint') || n.includes('jog') || n.includes('walk')) return 'run';
    if (n.includes('jump') || n.includes('fall') || n.includes('air')) return 'jump';
    if (n.includes('shoot') || n.includes('fire') || n.includes('aim') || n.includes('recoil')) return 'shoot';
    if (n.includes('melee') || n.includes('punch') || n.includes('slash') || n.includes('attack')) return 'melee';
    if (n.includes('dash') || n.includes('dodge') || n.includes('roll')) return 'dash';
    if (n.includes('idle') || n.includes('stand') || n.includes('breath')) return 'idle';
    return n || 'idle';
  }

  async function parseGLB(arrayBuffer, targetHeight = 1.92) {
    const dv = new DataView(arrayBuffer);
    if (dv.byteLength < 20) throw new Error('GLB file too small');
    const magic = dv.getUint32(0, true);
    const version = dv.getUint32(4, true);
    if (magic !== 0x46546C67 || version !== 2) throw new Error('Not a valid glTF 2.0 GLB');

    let offset = 12;
    let gltf = null;
    let binView = null;
    while (offset + 8 <= dv.byteLength) {
      const chunkLen = dv.getUint32(offset, true);
      const chunkType = dv.getUint32(offset + 4, true);
      offset += 8;
      if (chunkType === 0x4E4F534A) {
        const jsonBytes = new Uint8Array(arrayBuffer, offset, chunkLen);
        gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
      } else if (chunkType === 0x004E4942) {
        binView = new Uint8Array(arrayBuffer, offset, chunkLen);
      }
      offset += chunkLen;
    }
    if (!gltf || !binView) throw new Error('GLB missing JSON or BIN chunk');

    // Decode embedded images
    const images = [];
    if (gltf.images) {
      for (let i = 0; i < gltf.images.length; i++) {
        images.push(await decodeImageFromBufferView(gltf, binView, i));
      }
    }

    // Parse nodes & parent relationships
    const nodes = (gltf.nodes || []).map((n, idx) => ({
      index: idx,
      name: n.name || `node_${idx}`,
      parent: -1,
      children: n.children || [],
      t: new Float32Array(n.translation || [0, 0, 0]),
      r: new Float32Array(n.rotation || [0, 0, 0, 1]),
      s: new Float32Array(n.scale || [1, 1, 1]),
      matrix: n.matrix ? new Float32Array(n.matrix) : null,
      mesh: n.mesh,
      skin: n.skin,
    }));
    for (const n of nodes) {
      for (const ch of n.children) {
        if (nodes[ch]) nodes[ch].parent = n.index;
      }
    }

    // Parse skin (if rigged)
    let skin = null;
    if (gltf.skins && gltf.skins.length > 0) {
      const sDef = gltf.skins[0];
      const joints = sDef.joints || [];
      let ibm = null;
      if (sDef.inverseBindMatrices !== undefined) {
        ibm = toFloatArray(readAccessor(gltf, binView, sDef.inverseBindMatrices), false, 5126);
      } else {
        ibm = new Float32Array(joints.length * 16);
        for (let i = 0; i < joints.length; i++) {
          ibm[i * 16] = ibm[i * 16 + 5] = ibm[i * 16 + 10] = ibm[i * 16 + 15] = 1;
        }
      }
      skin = { joints, ibm };
    }

    // Parse animations
    const clips = {};
    const clipList = [];
    for (const anim of (gltf.animations || [])) {
      let duration = 0;
      const samplers = (anim.samplers || []).map(sp => {
        const input = toFloatArray(readAccessor(gltf, binView, sp.input), false, 5126);
        const outAcc = gltf.accessors[sp.output];
        const output = toFloatArray(readAccessor(gltf, binView, sp.output), Boolean(outAcc.normalized), outAcc.componentType);
        if (input.length > 0 && input[input.length - 1] > duration) {
          duration = input[input.length - 1];
        }
        return { input, output, interp: sp.interpolation || 'LINEAR', stride: TYPE_COUNTS[outAcc.type] };
      });
      const channels = (anim.channels || []).filter(ch => ch.target && ch.target.node !== undefined).map(ch => ({
        node: ch.target.node,
        path: ch.target.path, // 'translation' | 'rotation' | 'scale'
        sampler: samplers[ch.sampler],
      }));
      const clip = { name: anim.name || 'clip', duration: Math.max(0.01, duration), channels };
      clipList.push(clip);
      const role = classifyClipName(clip.name);
      if (!clips[role]) clips[role] = clip;
    }
    if (!clips.idle && clipList.length > 0) clips.idle = clipList[0];

    // Parse primitives & compute bounding box for auto-scale
    const primitives = [];
    let minY = Infinity, maxY = -Infinity;
    let minX = Infinity, maxX = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    for (const mesh of (gltf.meshes || [])) {
      for (const prim of (mesh.primitives || [])) {
        if (prim.mode !== undefined && prim.mode !== 4) continue; // TRIANGLES only
        const attrs = prim.attributes || {};
        if (attrs.POSITION === undefined) continue;

        const pos = toFloatArray(readAccessor(gltf, binView, attrs.POSITION), false, 5126);
        const vCount = pos.length / 3;

        for (let i = 0; i < vCount; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }

        let norm;
        if (attrs.NORMAL !== undefined) {
          norm = toFloatArray(readAccessor(gltf, binView, attrs.NORMAL), false, 5126);
          // Normalize imported normals once so bad source magnitudes cannot cause black facets.
          for (let i = 0; i < vCount; i++) {
            const o = i * 3, l = Math.hypot(norm[o], norm[o + 1], norm[o + 2]);
            if (l > 0.0001) { norm[o] /= l; norm[o + 1] /= l; norm[o + 2] /= l; }
            else { norm[o] = 0; norm[o + 1] = 1; norm[o + 2] = 0; }
          }
        } else {
          norm = new Float32Array(vCount * 3);
          for (let i = 0; i < vCount; i++) norm[i * 3 + 1] = 1;
        }

        let uv;
        if (attrs.TEXCOORD_0 !== undefined) {
          uv = toFloatArray(readAccessor(gltf, binView, attrs.TEXCOORD_0), false, 5126);
        } else {
          uv = new Float32Array(vCount * 2);
        }

        let joints = null;
        let weights = null;
        if (skin && attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined) {
          const jRaw = readAccessor(gltf, binView, attrs.JOINTS_0);
          joints = new Float32Array(vCount * 4);
          for (let i = 0; i < jRaw.length; i++) joints[i] = Math.min(63, jRaw[i]);
          const wAcc = gltf.accessors[attrs.WEIGHTS_0];
          weights = toFloatArray(readAccessor(gltf, binView, attrs.WEIGHTS_0), Boolean(wAcc.normalized), wAcc.componentType);
          // Normalize weights per vertex
          for (let i = 0; i < vCount; i++) {
            const o = i * 4;
            const sum = weights[o] + weights[o + 1] + weights[o + 2] + weights[o + 3];
            if (sum > 0.0001) {
              weights[o] /= sum; weights[o + 1] /= sum; weights[o + 2] /= sum; weights[o + 3] /= sum;
            } else {
              weights[o] = 1;
            }
          }
        }

        let indices = null;
        if (prim.indices !== undefined) {
          const rawIdx = readAccessor(gltf, binView, prim.indices);
          if (rawIdx instanceof Uint16Array) {
            indices = rawIdx;
          } else if (rawIdx instanceof Uint32Array) {
            indices = rawIdx;
          } else {
            indices = new Uint16Array(rawIdx.length);
            for (let i = 0; i < rawIdx.length; i++) indices[i] = rawIdx[i];
          }
        }

        // Material
        const matDef = prim.material !== undefined && gltf.materials ? gltf.materials[prim.material] : null;
        const pbr = (matDef && matDef.pbrMetallicRoughness) || {};
        let baseColorImage = null;
        if (pbr.baseColorTexture && gltf.textures) {
          const texDef = gltf.textures[pbr.baseColorTexture.index];
          if (texDef && texDef.source !== undefined) baseColorImage = images[texDef.source] || null;
        }

        primitives.push({
          meshName: mesh.name,
          cavity: attrs._CAVITY === undefined ? null : readAccessor(gltf, binView, attrs._CAVITY),
          pos, norm, uv, joints, weights, indices, vCount,
          skinned: Boolean(joints && weights),
          baseColorFactor: pbr.baseColorFactor || [1, 1, 1, 1],
          metallicFactor: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.15,
          roughnessFactor: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.65,
          materialName: matDef?.name || "",
          emissiveFactor: (matDef && matDef.emissiveFactor) || [0, 0, 0],
          baseColorImage,
        });
      }
    }

    const rawHeight = Math.max(0.001, maxY - minY);
    const autoScale = targetHeight / rawHeight;
    const centerX = (minX + maxX) * 0.5;
    const centerZ = (minZ + maxZ) * 0.5;

    const sockets = {};
    for (let i = 0; i < nodes.length; i++) {
      const extra = gltf.nodes && gltf.nodes[i] && gltf.nodes[i].extras;
      const socket = extra && extra.phase2 && extra.phase2.socket;
      if (socket) sockets[socket] = i;
    }

    return {
      nodes,
      skin,
      jointCount: skin ? skin.joints.length : 0,
      sockets,
      clips,
      clipList,
      primitives,
      bounds: { minY, maxY, rawHeight, centerX, centerZ },
      autoScale,
      yOffset: -minY * autoScale,
    };
  }

  // Evaluate skeleton pose into packed 3x4 joint matrices (64 * 12 floats)
  class SkeletonAnimator {
    constructor(asset) {
      this.asset = asset;
      const nCount = asset.nodes.length;
      this.localT = asset.nodes.map(n => new Float32Array(n.t));
      this.localR = asset.nodes.map(n => new Float32Array(n.r));
      this.localS = asset.nodes.map(n => new Float32Array(n.s));
      this.localMat = asset.nodes.map(() => new Float32Array(16));
      this.worldMat = asset.nodes.map(() => new Float32Array(16));
      this._computed = new Uint8Array(nCount);
      this._tmpMat = new Float32Array(16);
      this._tmpQ = new Float32Array(4);
      this._tmpV = new Float32Array(3);

      // 64 bones * 3 vec4 rows (row-major 3x4 affine matrices for WebGL 1 vertex shader)
      this.jointRows = new Float32Array(64 * 12);
      for (let i = 0; i < 64; i++) {
        this.jointRows[i * 12 + 0] = 1;
        this.jointRows[i * 12 + 5] = 1;
        this.jointRows[i * 12 + 10] = 1;
      }

      this.time = 0;
      this.currentClip = 'idle';
    }

    _sampleChannel(ch, t, outArr) {
      const sp = ch.sampler;
      const times = sp.input;
      const vals = sp.output;
      const st = sp.stride;
      const len = times.length;
      if (len === 0) return;
      if (len === 1 || t <= times[0]) {
        for (let k = 0; k < st; k++) outArr[k] = vals[k];
        return;
      }
      if (t >= times[len - 1]) {
        const base = (len - 1) * st;
        for (let k = 0; k < st; k++) outArr[k] = vals[base + k];
        return;
      }
      // Binary search keyframe interval
      let lo = 0, hi = len - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (times[mid] <= t) lo = mid; else hi = mid;
      }
      const span = times[hi] - times[lo];
      const f = span > 0.00001 ? (t - times[lo]) / span : 0;
      const b0 = lo * st, b1 = hi * st;
      if (ch.path === 'rotation') {
        quatSlerp(outArr, vals.subarray(b0, b0 + 4), vals.subarray(b1, b1 + 4), sp.interp === 'STEP' ? 0 : f);
      } else {
        const ff = sp.interp === 'STEP' ? 0 : f;
        for (let k = 0; k < st; k++) outArr[k] = vals[b0 + k] + (vals[b1 + k] - vals[b0 + k]) * ff;
      }
    }

    _computeWorld(idx) {
      if (this._computed[idx]) return this.worldMat[idx];
      const node = this.asset.nodes[idx];
      if (node.parent >= 0) {
        const pw = this._computeWorld(node.parent);
        mat4Mul(this.worldMat[idx], pw, this.localMat[idx]);
      } else {
        this.worldMat[idx].set(this.localMat[idx]);
      }
      this._computed[idx] = 1;
      return this.worldMat[idx];
    }

    // Additive cosmetic locomotion layer. offsets maps joint name -> [rx, ry, rz] Euler offsets
    // (radians) applied after the clip pose; weight globally fades the layer in/out.
    setLocomotionOffsets(offsets, weight) {
      this._locoOffsets = offsets || null;
      this._locoWeight = Math.max(0, Math.min(1, weight === undefined ? 1 : weight));
    }
    // Upper-body additive layer, applied after locomotion in evaluate().
    setUpperBodyOffsets(offsets, weight) {
      this._ubOffsets = offsets || null;
      this._ubWeight = Math.max(0, Math.min(1, weight === undefined ? 1 : weight));
    }

    // Build a unit quaternion from small Euler offsets (x swing, y turn, z lean).
    _offsetQuat(out, rx, ry, rz) {
      const cx = Math.cos(rx*0.5), sx = Math.sin(rx*0.5);
      const cy = Math.cos(ry*0.5), sy = Math.sin(ry*0.5);
      const cz = Math.cos(rz*0.5), sz = Math.sin(rz*0.5);
      // z-y-x intrinsic order keeps swing/turn/lean composition stable at small angles.
      out[0] = sx*cy*cz - cx*sy*sz;
      out[1] = cx*sy*cz + sx*cy*sz;
      out[2] = cx*cy*sz - sx*sy*cz;
      out[3] = cx*cy*cz + sx*sy*sz;
      const l = Math.hypot(out[0],out[1],out[2],out[3]) || 1;
      out[0]/=l; out[1]/=l; out[2]/=l; out[3]/=l;
      return out;
    }

    evaluate(dt, clipName = 'idle') {
      const asset = this.asset;
      if (!asset.skin) return;
      this.time += dt;

      // Reset to rest pose
      const nodes = asset.nodes;
      for (let i = 0; i < nodes.length; i++) {
        this.localT[i].set(nodes[i].t);
        this.localR[i].set(nodes[i].r);
        this.localS[i].set(nodes[i].s);
      }

      const clip = asset.clips[clipName] || asset.clips.idle;
      if (clip) {
        const ct = this.time % clip.duration;
        for (let i = 0; i < clip.channels.length; i++) {
          const ch = clip.channels[i];
          if (ch.path === 'translation') this._sampleChannel(ch, ct, this.localT[ch.node]);
          else if (ch.path === 'rotation') this._sampleChannel(ch, ct, this.localR[ch.node]);
          else if (ch.path === 'scale') this._sampleChannel(ch, ct, this.localS[ch.node]);
        }
      }

      // Layer additive locomotion offsets onto the animated local rotations of
      // joints that actually carry vertex weight, then rebuild skin matrices.
      const loco = this._locoOffsets;
      if (loco) {
        const w = this._locoWeight;
        if (!this._locoQ) this._locoQ = new Float32Array(4);
        if (!this._locoPose) this._locoPose = new Float32Array(4);
        for (let i = 0; i < nodes.length; i++) {
          const nm = nodes[i].name;
          const off = nm ? loco[nm] : null;
          if (!off) continue;
          if (!(off[0] || off[1] || off[2])) continue;
          const q = this._locoPose;
          q.set(this.localR[i]);
          this._offsetQuat(this._locoQ, off[0]*w, off[1]*w, off[2]*w);
          quatMul(this._locoQ, this._locoQ, q); // offset * pose (local space)
          this.localR[i].set(this._locoQ);
        }
      }
      // Upper-body additive layer (aim/head/hit/weapon/cloth), applied on top.
      const ub = this._ubOffsets;
      if (ub) {
        const w = this._ubWeight;
        if (!this._ubQ) this._ubQ = new Float32Array(4);
        if (!this._ubPose) this._ubPose = new Float32Array(4);
        for (let i = 0; i < nodes.length; i++) {
          const nm = nodes[i].name; const off = nm ? ub[nm] : null;
          if (!off || !(off[0]||off[1]||off[2])) continue;
          const q = this._ubPose; q.set(this.localR[i]);
          this._offsetQuat(this._ubQ, off[0]*w, off[1]*w, off[2]*w);
          quatMul(this._ubQ, this._ubQ, q);
          this.localR[i].set(this._ubQ);
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].matrix && !clip) {
          this.localMat[i].set(nodes[i].matrix);
        } else {
          mat4FromTRS(this.localMat[i], this.localT[i], this.localR[i], this.localS[i]);
        }
        this._computed[i] = 0;
      }

      const joints = asset.skin.joints;
      const ibm = asset.skin.ibm;
      const maxJ = Math.min(64, joints.length);
      const tmp = this._tmpMat;
      const rows = this.jointRows;

      for (let j = 0; j < maxJ; j++) {
        const wm = this._computeWorld(joints[j]);
        // skinMat = worldMat[joint] * inverseBindMatrix[j]
        mat4Mul(tmp, wm, ibm.subarray(j * 16, j * 16 + 16));
        // Pack column-major 4x4 into 3 row-major vec4s for fast dot-product skinning in GLSL
        const o = j * 12;
        rows[o + 0] = tmp[0]; rows[o + 1] = tmp[4]; rows[o + 2] = tmp[8];  rows[o + 3] = tmp[12];
        rows[o + 4] = tmp[1]; rows[o + 5] = tmp[5]; rows[o + 6] = tmp[9];  rows[o + 7] = tmp[13];
        rows[o + 8] = tmp[2]; rows[o + 9] = tmp[6]; rows[o + 10] = tmp[10]; rows[o + 11] = tmp[14];
      }
    }

    // Analytical two-bone leg IK applied to the current pose (model space).
    // legs: [{ thigh, shin, foot, target:[x,y,z], pole:[x,y,z], weight }]. Alloc-free in the hot
    // path: scratch quaternions/vectors are created once. Rebuilds skin matrices afterward.
    applyLegIK(legs) {
      const asset = this.asset;
      if (!asset || !asset.skin || !legs || !legs.length) return;
      const FIK = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.FootIK) || null;
      if (!FIK || !FIK.solveTwoBone) return;
      if (!this._nameIdx) {
        this._nameIdx = Object.create(null);
        for (let i = 0; i < asset.nodes.length; i++) if (asset.nodes[i].name) this._nameIdx[asset.nodes[i].name] = i;
      }
      if (!this._ik) {
        this._ik = {
          qRw: new Float32Array(4), qRp: new Float32Array(4), qD: new Float32Array(4),
          qConj: new Float32Array(4), qNew: new Float32Array(4),
          up: new Float32Array(3), lo: new Float32Array(3),
          curUp: new Float32Array(3), curLo: new Float32Array(3),
          hip: [0,0,0], knee: [0,0,0], foot: [0,0,0], tgt: [0,0,0], pole: [0,0,0],
        };
      }
      const k = this._ik, I = this._nameIdx, nodes = asset.nodes;
      let touched = false;
      for (let li = 0; li < legs.length; li++) {
        const leg = legs[li];
        const w = leg.weight === undefined ? 1 : leg.weight;
        if (!(w > 0.0001)) continue;
        const ti = I[leg.thigh], si = I[leg.shin], fi = I[leg.foot];
        if (ti === undefined || si === undefined || fi === undefined) continue;
        // Ensure world transforms are current given possibly modified ancestors.
        this._invalidateUp(ti); this._invalidateUp(si); this._invalidateUp(fi);
        this._computeWorld(ti); this._computeWorld(si); this._computeWorld(fi);
        const wT = this.worldMat[ti], wS = this.worldMat[si], wF = this.worldMat[fi];
        k.hip[0]=wT[12]; k.hip[1]=wT[13]; k.hip[2]=wT[14];
        k.knee[0]=wS[12]; k.knee[1]=wS[13]; k.knee[2]=wS[14];
        k.foot[0]=wF[12]; k.foot[1]=wF[13]; k.foot[2]=wF[14];
        const upperLen = Math.hypot(k.knee[0]-k.hip[0], k.knee[1]-k.hip[1], k.knee[2]-k.hip[2]);
        const lowerLen = Math.hypot(k.foot[0]-k.knee[0], k.foot[1]-k.knee[1], k.foot[2]-k.knee[2]);
        if (upperLen < 1e-4 || lowerLen < 1e-4) continue;
        const res = FIK.solveTwoBone(k.hip, leg.target, upperLen, lowerLen, leg.pole, k.up, k.lo);
        // ---- thigh: rotate current world dir -> desired, blend by weight
        this._dir(k.curUp, k.knee, k.hip);
        this._applyBoneDelta(ti, k.curUp, k.up, w, k);
        // recompute shin AND foot after thigh change (invalidate foot cache too)
        this._invalidateUp(si); this._invalidateUp(fi); this._computeWorld(si); this._computeWorld(fi);
        const wS2 = this.worldMat[si], wF2 = this.worldMat[fi];
        k.knee[0]=wS2[12]; k.knee[1]=wS2[13]; k.knee[2]=wS2[14];
        k.foot[0]=wF2[12]; k.foot[1]=wF2[13]; k.foot[2]=wF2[14];
        this._dir(k.curLo, k.foot, k.knee);
        this._applyBoneDelta(si, k.curLo, k.lo, w, k);
        this._invalidateUp(fi);
        // Phase 11: stance foot leveling. leg.level is an extra local-X pitch (radians) supplied by
        // the IK solver; it flattens the sole onto the ground while the foot is planted (weight
        // blended), so heels/toes stop sinking or floating on contact. Swing feet (w~0) are unaffected.
        if (leg.level) {
          if (!this._lvlQ) { this._lvlQ = new Float32Array(4); this._lvlPose = new Float32Array(4); }
          this._lvlPose.set(this.localR[fi]);
          this._offsetQuat(this._lvlQ, leg.level * w, 0, 0);
          quatMul(this._lvlQ, this._lvlQ, this._lvlPose);
          this.localR[fi].set(this._lvlQ);
          mat4FromTRS(this.localMat[fi], this.localT[fi], this.localR[fi], this.localS[fi]);
        }
        touched = true;
      }
      if (touched) this._rebuildJointRows();
    }

    // Compose additional additive Euler joint offsets (map: name->[rx,ry,rz]) onto the
    // current local pose. Used by upper-body aim, hit reactions, weapon and cloth layers.
    // Does not rebuild skin matrices; call rebuildSkin() once at the end of the pipeline.
    applyJointOffsets(map, weight) {
      if (!map) return;
      const asset = this.asset; if (!asset) return;
      if (!this._nameIdx) { this._nameIdx = Object.create(null); for (let i=0;i<asset.nodes.length;i++) if (asset.nodes[i].name) this._nameIdx[asset.nodes[i].name]=i; }
      const w = weight === undefined ? 1 : weight;
      if (!this._offQ) { this._offQ = new Float32Array(4); this._offPose = new Float32Array(4); }
      for (const name in map) {
        const idx = this._nameIdx[name]; if (idx === undefined) continue;
        const off = map[name]; if (!off) continue;
        if (!(off[0]||off[1]||off[2])) continue;
        this._offPose.set(this.localR[idx]);
        this._offsetQuat(this._offQ, off[0]*w, off[1]*w, off[2]*w);
        quatMul(this._offQ, this._offQ, this._offPose);
        this.localR[idx].set(this._offQ);
        mat4FromTRS(this.localMat[idx], this.localT[idx], this.localR[idx], this.localS[idx]);
        this._invalidateUp(idx);
      }
    }

    // Additive local-space *translation* offsets (meters, model units): name -> [dx,dy,dz].
    // Applied once after rotations; requires rebuildSkin() after.
    applyJointTranslations(map, weight) {
      if (!map) return;
      const asset = this.asset; if (!asset) return;
      if (!this._nameIdx) { this._nameIdx = Object.create(null); for (let i=0;i<asset.nodes.length;i++) if (asset.nodes[i].name) this._nameIdx[asset.nodes[i].name]=i; }
      const w = weight === undefined ? 1 : weight;
      for (const name in map) {
        const idx = this._nameIdx[name]; if (idx === undefined) continue;
        const off = map[name]; if (!off) continue;
        if (!(off[0]||off[1]||off[2])) continue;
        const t = this.localT[idx];
        t[0] += off[0]*w; t[1] += off[1]*w; t[2] += off[2]*w;
        mat4FromTRS(this.localMat[idx], t, this.localR[idx], this.localS[idx]);
        this._invalidateUp(idx);
      }
    }

    // Rebuild GPU skin matrices for all bound joints from current world transforms.
    rebuildSkin() { this._rebuildJointRows(); }

    // Current world-space (model-space) position of a named node, as a fresh [x,y,z].
    nodeWorldPos(name) {
      if (!this._nameIdx) { this._nameIdx = Object.create(null); for (let i=0;i<this.asset.nodes.length;i++) if (this.asset.nodes[i].name) this._nameIdx[this.asset.nodes[i].name]=i; }
      const idx = this._nameIdx[name]; if (idx === undefined) return null;
      this._invalidateUp(idx); const m = this._computeWorld(idx);
      return [m[12],m[13],m[14]];
    }

    // Analytical two-bone arm IK (Arm->Forearm->Hand). Same math as applyLegIK but
    // keeps wrist orientation stable by leaving the hand's local rotation to the base pose.
    applyArmIK(arms) {
      const asset = this.asset;
      if (!asset || !asset.skin || !arms || !arms.length) return;
      const FIK = (typeof window !== 'undefined' && window.CAVisuals && window.CAVisuals.FootIK) || null;
      if (!FIK || !FIK.solveTwoBone) return;
      if (!this._nameIdx) { this._nameIdx = Object.create(null); for (let i=0;i<asset.nodes.length;i++) if (asset.nodes[i].name) this._nameIdx[asset.nodes[i].name]=i; }
      if (!this._aik) this._aik = {
        qRw: new Float32Array(4), qRp: new Float32Array(4), qD: new Float32Array(4),
        qConj: new Float32Array(4), qNew: new Float32Array(4),
        up: new Float32Array(3), lo: new Float32Array(3), curUp: new Float32Array(3), curLo: new Float32Array(3),
        shoulder: [0,0,0], elbow: [0,0,0], hand: [0,0,0],
      };
      const k = this._aik, I = this._nameIdx;
      let touched = false;
      for (let ai = 0; ai < arms.length; ai++) {
        const arm = arms[ai]; const w = arm.weight === undefined ? 1 : arm.weight;
        if (!(w > 0.0001)) continue;
        const ui = I[arm.thigh], fi = I[arm.shin], hi = I[arm.foot];
        if (ui === undefined || fi === undefined || hi === undefined) continue;
        this._invalidateUp(ui); this._invalidateUp(fi); this._invalidateUp(hi);
        this._computeWorld(ui); this._computeWorld(fi); this._computeWorld(hi);
        const wU = this.worldMat[ui], wF = this.worldMat[fi], wH = this.worldMat[hi];
        k.shoulder[0]=wU[12]; k.shoulder[1]=wU[13]; k.shoulder[2]=wU[14];
        k.elbow[0]=wF[12]; k.elbow[1]=wF[13]; k.elbow[2]=wF[14];
        k.hand[0]=wH[12]; k.hand[1]=wH[13]; k.hand[2]=wH[14];
        const upperLen = Math.hypot(k.elbow[0]-k.shoulder[0],k.elbow[1]-k.shoulder[1],k.elbow[2]-k.shoulder[2]);
        const lowerLen = Math.hypot(k.hand[0]-k.elbow[0],k.hand[1]-k.elbow[1],k.hand[2]-k.elbow[2]);
        if (upperLen < 1e-4 || lowerLen < 1e-4) continue;
        const res = FIK.solveTwoBone(k.shoulder, arm.target, upperLen, lowerLen, arm.pole, k.up, k.lo);
        this._dir(k.curUp, k.elbow, k.shoulder);
        this._applyBoneDelta(ui, k.curUp, k.up, w, k);
        this._invalidateUp(fi); this._invalidateUp(hi); this._computeWorld(fi); this._computeWorld(hi);
        const wF2 = this.worldMat[fi], wH2 = this.worldMat[hi];
        k.elbow[0]=wF2[12]; k.elbow[1]=wF2[13]; k.elbow[2]=wF2[14];
        k.hand[0]=wH2[12]; k.hand[1]=wH2[13]; k.hand[2]=wH2[14];
        this._dir(k.curLo, k.hand, k.elbow);
        this._applyBoneDelta(fi, k.curLo, k.lo, w, k);
        this._invalidateUp(hi);
        touched = true;
      }
      if (touched) this._rebuildJointRows();
    }

    _invalidateUp(nodeIdx) {
      // Mark this node and all ancestors as needing recompute (cheap: walk parents).
      let i = nodeIdx;
      let guard = 0;
      while (i >= 0 && guard < 128) { this._computed[i] = 0; i = this.asset.nodes[i].parent; guard++; }
    }
    _dir(out, a, b) { let x=a[0]-b[0], y=a[1]-b[1], z=a[2]-b[2]; const l=Math.hypot(x,y,z)||1; out[0]=x/l; out[1]=y/l; out[2]=z/l; return out; }
    _applyBoneDelta(nodeIdx, fromDir, toDir, weight, k) {
      const FIK = window.CAVisuals.FootIK;
      const node = this.asset.nodes[nodeIdx];
      const pIdx = node.parent;
      if (pIdx >= 0) { this._invalidateUp(pIdx); this._computeWorld(pIdx); }
      // current world rotation of the bone
      const wm = this.worldMat[nodeIdx];
      quatFromMat4(k.qRw, wm);
      // delta rotation (world) from current dir to target dir
      FIK.quatFromTo(k.qD, fromDir, toDir);
      // partial application: slerp identity->qD by weight
      if (weight < 0.9999) { partialQuat(k.qD, weight); }
      // newWorld = qD * Rw
      quatMul(k.qNew, k.qD, k.qRw);
      // parent world rotation
      if (pIdx >= 0) quatFromMat4(k.qRp, this.worldMat[pIdx]); else { k.qRp[0]=0;k.qRp[1]=0;k.qRp[2]=0;k.qRp[3]=1; }
      quatConj(k.qConj, k.qRp);
      // newLocal = conj(Rp) * newWorld
      quatMul(k.qRw, k.qConj, k.qNew); // reuse qRw as newLocal storage
      this.localR[nodeIdx].set(k.qRw);
      mat4FromTRS(this.localMat[nodeIdx], this.localT[nodeIdx], this.localR[nodeIdx], this.localS[nodeIdx]);
      this._invalidateUp(nodeIdx);
    }
    _rebuildJointRows() {
      const asset = this.asset, joints = asset.skin.joints, ibm = asset.skin.ibm;
      const maxJ = Math.min(64, joints.length), tmp = this._tmpMat, rows = this.jointRows;
      for (let i = 0; i < this._computed.length; i++) this._computed[i] = 0;
      for (let j = 0; j < maxJ; j++) {
        const wm = this._computeWorld(joints[j]);
        mat4Mul(tmp, wm, ibm.subarray(j*16, j*16+16));
        const o = j*12;
        rows[o]=tmp[0];rows[o+1]=tmp[4];rows[o+2]=tmp[8];rows[o+3]=tmp[12];
        rows[o+4]=tmp[1];rows[o+5]=tmp[5];rows[o+6]=tmp[9];rows[o+7]=tmp[13];
        rows[o+8]=tmp[2];rows[o+9]=tmp[6];rows[o+10]=tmp[10];rows[o+11]=tmp[14];
      }
    }
  }

  // Multiply two unit quaternions (a*b) into out; used to compose additive joint offsets.
  function quatMul(out, a, b) {
    const ax=a[0],ay=a[1],az=a[2],aw=a[3],bx=b[0],by=b[1],bz=b[2],bw=b[3];
    out[0]=aw*bx+ax*bw+ay*bz-az*by;
    out[1]=aw*by-ax*bz+ay*bw+az*bx;
    out[2]=aw*bz+ax*by-ay*bx+az*bw;
    out[3]=aw*bw-ax*bx-ay*by-az*bz;
    const l=Math.hypot(out[0],out[1],out[2],out[3])||1;
    out[0]/=l; out[1]/=l; out[2]/=l; out[3]/=l;
    return out;
  }

  // Extract a unit rotation quaternion from a column-major 4x4 (scale removed).
  function quatFromMat4(out, m) {
    const sx = Math.hypot(m[0],m[1],m[2]) || 1;
    const sy = Math.hypot(m[4],m[5],m[6]) || 1;
    const sz = Math.hypot(m[8],m[9],m[10]) || 1;
    const m00=m[0]/sx, m01=m[4]/sy, m02=m[8]/sz;
    const m10=m[1]/sx, m11=m[5]/sy, m12=m[9]/sz;
    const m20=m[2]/sx, m21=m[6]/sy, m22=m[10]/sz;
    const tr = m00+m11+m22;
    if (tr > 0) {
      const S = Math.sqrt(tr+1.0)*2;
      out[3]=0.25*S; out[0]=(m21-m12)/S; out[1]=(m02-m20)/S; out[2]=(m10-m01)/S;
    } else if (m00 > m11 && m00 > m22) {
      const S = Math.sqrt(1.0+m00-m11-m22)*2;
      out[3]=(m21-m12)/S; out[0]=0.25*S; out[1]=(m01+m10)/S; out[2]=(m02+m20)/S;
    } else if (m11 > m22) {
      const S = Math.sqrt(1.0+m11-m00-m22)*2;
      out[3]=(m02-m20)/S; out[0]=(m01+m10)/S; out[1]=0.25*S; out[2]=(m12+m21)/S;
    } else {
      const S = Math.sqrt(1.0+m22-m00-m11)*2;
      out[3]=(m10-m01)/S; out[0]=(m02+m20)/S; out[1]=(m12+m21)/S; out[2]=0.25*S;
    }
    const l=Math.hypot(out[0],out[1],out[2],out[3])||1;
    out[0]/=l;out[1]/=l;out[2]/=l;out[3]/=l; return out;
  }
  function partialQuat(q, w) { // slerp from identity toward q by weight w
    if (q[3] < 0) { q[0]=-q[0]; q[1]=-q[1]; q[2]=-q[2]; q[3]=-q[3]; }
    const ang = Math.acos(Math.max(-1,Math.min(1,q[3])));
    const s = Math.sin(ang) || 1e-6;
    const t = ang * w;
    const k = Math.sin(t) / s;
    q[0]*=k; q[1]*=k; q[2]*=k; q[3]=Math.cos(t);
  }
  function quatConj(out, q) { out[0]=-q[0]; out[1]=-q[1]; out[2]=-q[2]; out[3]=q[3]; return out; }
  function quatRotateVec(out, q, v) {
    const x=q[0],y=q[1],z=q[2],w=q[3];
    const vx=v[0],vy=v[1],vz=v[2];
    const tx=2*(y*vz-z*vy), ty=2*(z*vx-x*vz), tz=2*(x*vy-y*vx);
    out[0]=vx+w*tx+(y*tz-z*ty);
    out[1]=vy+w*ty+(z*tx-x*tz);
    out[2]=vz+w*tz+(x*ty-y*tx);
    return out;
  }

  window.CursedAppleGLTF = {
    parseGLB,
    SkeletonAnimator,
  };
})();
