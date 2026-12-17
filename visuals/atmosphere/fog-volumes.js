// visuals/atmosphere/fog-volumes.js — Local Volumetric Fog Volumes (Spherical & Box)
// Supports up to 16 active volumes (quality-scaled: low=2, medium=4, high=8, ultra=16).
// API:
//   const id = fogVolumes.add({ position:[x,y,z], radius:12, shape:'sphere'|'box', size:[w,h,d],
//                               density:0.45, color:[r,g,b], noiseScale:0.15, windInfluence:0.6 });
//   fogVolumes.update(id, { position, density, radius, ... });
//   fogVolumes.remove(id);
(function () {
  'use strict';

  const MAX_VOLUMES = 16;

  class AtmosphereFogVolumes {
    constructor() {
      this.volumes = [];
      this._nextId = 1;

      // Pre-allocated flat uniform buffers (zero per-frame JS allocations)
      // posRad: [x, y, z, radius_or_negative_for_box]
      // colDens: [r, g, b, density]
      // boxParams: [halfW, halfH, halfD, noiseScale_packed_with_wind]
      this.uPosRad = new Float32Array(MAX_VOLUMES * 4);
      this.uColDens = new Float32Array(MAX_VOLUMES * 4);
      this.uBoxExt = new Float32Array(MAX_VOLUMES * 4);
      this.activeUploadCount = 0;
    }

    add(cfg = {}) {
      const id = this._nextId++;
      const pos = cfg.position || [0, 2, 0];
      const col = cfg.color || [0.35, 0.42, 0.55];
      const isBox = cfg.shape === 'box' || Array.isArray(cfg.size);
      const size = cfg.size || [10, 4, 10];
      const vol = {
        id,
        shape: isBox ? 'box' : 'sphere',
        x: pos[0] || 0,
        y: pos[1] || 0,
        z: pos[2] || 0,
        radius: cfg.radius !== undefined ? cfg.radius : 10.0,
        hx: (size[0] || 10) * 0.5,
        hy: (size[1] || 4) * 0.5,
        hz: (size[2] || 10) * 0.5,
        density: cfg.density !== undefined ? cfg.density : 0.4,
        r: col[0] !== undefined ? col[0] : 0.35,
        g: col[1] !== undefined ? col[1] : 0.42,
        b: col[2] !== undefined ? col[2] : 0.55,
        noiseScale: cfg.noiseScale !== undefined ? cfg.noiseScale : 0.14,
        windInfluence: cfg.windInfluence !== undefined ? cfg.windInfluence : 0.5,
        tag: cfg.tag || 'custom',
        enabled: true,
      };
      this.volumes.push(vol);
      return id;
    }

    get(id) {
      for (let i = 0; i < this.volumes.length; i++) {
        if (this.volumes[i].id === id) return this.volumes[i];
      }
      return null;
    }

    updateVolume(id, patch) {
      const v = this.get(id);
      if (!v || !patch) return false;
      if (patch.position) {
        v.x = patch.position[0];
        v.y = patch.position[1];
        v.z = patch.position[2];
      }
      if (patch.size) {
        v.shape = 'box';
        v.hx = patch.size[0] * 0.5;
        v.hy = patch.size[1] * 0.5;
        v.hz = patch.size[2] * 0.5;
      }
      if (patch.radius !== undefined) v.radius = patch.radius;
      if (patch.density !== undefined) v.density = patch.density;
      if (patch.color) {
        v.r = patch.color[0];
        v.g = patch.color[1];
        v.b = patch.color[2];
      }
      if (patch.noiseScale !== undefined) v.noiseScale = patch.noiseScale;
      if (patch.windInfluence !== undefined) v.windInfluence = patch.windInfluence;
      if (patch.enabled !== undefined) v.enabled = Boolean(patch.enabled);
      return true;
    }

    remove(id) {
      for (let i = 0; i < this.volumes.length; i++) {
        if (this.volumes[i].id === id) {
          this.volumes.splice(i, 1);
          return true;
        }
      }
      return false;
    }

    removeByTag(tag) {
      for (let i = this.volumes.length - 1; i >= 0; i--) {
        if (this.volumes[i].tag === tag) this.volumes.splice(i, 1);
      }
    }

    clear() {
      this.volumes.length = 0;
    }

    // Pack nearest `maxCount` enabled volumes into flat uniform arrays for the GPU ray marcher
    packForGPU(camPos, maxCount) {
      const limit = Math.min(MAX_VOLUMES, maxCount || MAX_VOLUMES);
      // Sort by squared distance to camera when we have more volumes than the quality limit
      const list = this.volumes;
      let count = 0;

      if (list.length <= limit) {
        for (let i = 0; i < list.length; i++) {
          const v = list[i];
          if (!v.enabled || v.density <= 0.001) continue;
          this._writeSlot(count++, v);
        }
      } else {
        // Lightweight distance selection without breaking caller references
        const scored = [];
        for (let i = 0; i < list.length; i++) {
          const v = list[i];
          if (!v.enabled || v.density <= 0.001) continue;
          const dx = v.x - camPos[0], dy = v.y - camPos[1], dz = v.z - camPos[2];
          scored.push({ v, d2: dx * dx + dy * dy + dz * dz });
        }
        scored.sort((a, b) => a.d2 - b.d2);
        const n = Math.min(limit, scored.length);
        for (let i = 0; i < n; i++) this._writeSlot(count++, scored[i].v);
      }

      // Zero remaining slots
      for (let i = count; i < MAX_VOLUMES; i++) {
        this.uColDens[i * 4 + 3] = 0;
      }
      this.activeUploadCount = count;
      return count;
    }

    _writeSlot(slot, v) {
      const o = slot * 4;
      this.uPosRad[o] = v.x;
      this.uPosRad[o + 1] = v.y;
      this.uPosRad[o + 2] = v.z;
      // Positive w = sphere radius; negative w = box mode flag
      this.uPosRad[o + 3] = v.shape === 'box' ? -1.0 : Math.max(0.5, v.radius);

      this.uColDens[o] = v.r;
      this.uColDens[o + 1] = v.g;
      this.uColDens[o + 2] = v.b;
      this.uColDens[o + 3] = v.density;

      this.uBoxExt[o] = Math.max(0.5, v.hx);
      this.uBoxExt[o + 1] = Math.max(0.5, v.hy);
      this.uBoxExt[o + 2] = Math.max(0.5, v.hz);
      this.uBoxExt[o + 3] = v.noiseScale;
    }
  }

  AtmosphereFogVolumes.MAX_VOLUMES = MAX_VOLUMES;
  window.AtmosphereFogVolumes = AtmosphereFogVolumes;
})();
