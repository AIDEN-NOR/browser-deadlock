// visuals/landmarks.js — Blender-Sculpted Gothic Art-Deco Avenue Landmarks
// Loads lightweight static .glb architectural sculptures via CursedAppleGLTF.parseGLB and bakes
// each into a single engine3d.js PBR batch mesh (1 draw call per landmark) so the player has
// clear spatial orientation along the lane:
//   - Player Base Gate (z = -52)    : Winged Art-Deco Eagles on fluted obsidian/brass columns
//   - Mid-Lane Crossroads (z = -2)  : Occult Sunburst Art-Deco Obelisk Pylons
//   - Guardian Approach (z = +46)   : Gothic Sentinel Gargoyles with glowing crimson eyes & braziers
(function () {
  'use strict';

  const V = (window.CAVisuals = window.CAVisuals || {});
  const M4 = new Float32Array(16);
  const TINT = [1, 1, 1, 1];

  const ASSET_DEFS = {
    eagle:      { url: 'assets/landmarks/artdeco_eagle_pillar.glb?v=1', targetHeight: 5.5 },
    obelisk:    { url: 'assets/landmarks/midlane_obelisk_arch.glb?v=1', targetHeight: 6.8 },
    gargoyle:   { url: 'assets/landmarks/guardian_gargoyle.glb?v=1',    targetHeight: 5.8 },
    playerBase: { url: 'assets/landmarks/player_base_sanctum.glb?v=1',  targetHeight: 15.5 },
    enemyBase:  { url: 'assets/landmarks/enemy_base_citadel.glb?v=1',   targetHeight: 20.5 },
    telePad:    { url: 'assets/landmarks/teleport_pad.glb?v=1',         targetHeight: 2.65 },
  };

  // Placed strictly outside the |x| <= 11.2 gameplay corridor along the sidewalks & lane ends
  const PLACEMENTS = [
    // 0. Grand Bases framing both ends of the avenue
    { kind: 'playerBase', x:   0.0, y: 0.0, z: -87, yaw: Math.PI, scale: 0.46, maxDist: 185 },
    { kind: 'enemyBase',  x:   0.0, y: 0.0, z:  87, yaw: Math.PI, scale: 0.40, maxDist: 185 },
    // 0b. Linked Occult Teleport Pads (Base <-> Forward Flank)
    { kind: 'telePad',    x:  -8.4, y: 0.0, z: -68, yaw:  0.4,    scale: 1.0, maxDist: 110 },
    { kind: 'telePad',    x:   8.4, y: 0.0, z:  16, yaw: -2.4,    scale: 1.0, maxDist: 110 },
    // 1. Player Base Gate — Art-Deco Winged Eagles welcoming the hero onto the avenue
    { kind: 'eagle',      x: -12.1, y: 0.0, z: -52, yaw:  0.42,   scale: 1.0 },
    { kind: 'eagle',      x:  12.1, y: 0.0, z: -52, yaw: -0.42,   scale: 1.0 },
    // 2. Mid-Lane Crossroads — Occult Sunburst Pylons marking center lane
    { kind: 'obelisk',    x: -12.3, y: 0.0, z:  -2, yaw:  0.22,   scale: 1.0 },
    { kind: 'obelisk',    x:  12.3, y: 0.0, z:  -2, yaw: -0.22,   scale: 1.0 },
    // 3. Guardian Approach — Gothic Sentinel Gargoyles staring down approaching heroes
    { kind: 'gargoyle',   x: -12.0, y: 0.0, z:  51, yaw:  2.62,   scale: 1.0 },
    { kind: 'gargoyle',   x:  12.0, y: 0.0, z:  51, yaw: -2.62,   scale: 1.0 },
  ];

  function bakeAssetToBatchMesh(r, asset) {
    if (!r || !r.createBatchMesh || !asset || !asset.primitives) return null;
    const s = asset.autoScale || 1.0;
    const cx = asset.bounds ? asset.bounds.centerX : 0;
    const minY = asset.bounds ? asset.bounds.minY : 0;
    const cz = asset.bounds ? asset.bounds.centerZ : 0;

    let totalVerts = 0;
    let totalIdx = 0;
    for (const p of asset.primitives) {
      totalVerts += p.vCount;
      totalIdx += p.indices ? p.indices.length : p.vCount;
    }
    if (totalVerts === 0 || totalVerts > 65535) return null;

    const pos = new Float32Array(totalVerts * 3);
    const nor = new Float32Array(totalVerts * 3);
    const col = new Float32Array(totalVerts * 4);
    const mat = new Float32Array(totalVerts * 2);
    const idx = new Uint16Array(totalIdx);

    let vOff = 0;
    let iOff = 0;

    for (const p of asset.primitives) {
      const bc = p.baseColorFactor || [0.5, 0.5, 0.5, 1];
      const em = p.emissiveFactor || [0, 0, 0];
      const emMag = Math.max(em[0], em[1], em[2]);
      const isEmissive = emMag > 0.08;
      const cr = isEmissive ? Math.min(1.8, em[0] * 1.45 + bc[0] * 0.35) : bc[0];
      const cg = isEmissive ? Math.min(1.8, em[1] * 1.45 + bc[1] * 0.35) : bc[1];
      const cb = isEmissive ? Math.min(1.8, em[2] * 1.45 + bc[2] * 0.35) : bc[2];
      const glow = isEmissive ? 0.96 : 0.0;
      const metallic = p.metallicFactor !== undefined ? p.metallicFactor : 0.15;
      const rough = p.roughnessFactor !== undefined ? p.roughnessFactor : 0.55;

      for (let i = 0; i < p.vCount; i++) {
        const vi = vOff + i;
        pos[vi * 3]     = (p.pos[i * 3]     - cx) * s;
        pos[vi * 3 + 1] = (p.pos[i * 3 + 1] - minY) * s;
        pos[vi * 3 + 2] = (p.pos[i * 3 + 2] - cz) * s;
        if (p.norm) {
          nor[vi * 3]     = p.norm[i * 3];
          nor[vi * 3 + 1] = p.norm[i * 3 + 1];
          nor[vi * 3 + 2] = p.norm[i * 3 + 2];
        } else {
          nor[vi * 3 + 1] = 1;
        }
        col[vi * 4]     = cr;
        col[vi * 4 + 1] = cg;
        col[vi * 4 + 2] = cb;
        col[vi * 4 + 3] = glow;
        mat[vi * 2]     = metallic;
        mat[vi * 2 + 1] = rough;
      }

      if (p.indices) {
        for (let k = 0; k < p.indices.length; k++) {
          idx[iOff++] = vOff + p.indices[k];
        }
      } else {
        for (let k = 0; k < p.vCount; k++) {
          idx[iOff++] = vOff + k;
        }
      }
      vOff += p.vCount;
    }

    return r.createBatchMesh(pos, nor, col, mat, idx);
  }

  class CityLandmarks {
    constructor(renderer) {
      this.r = renderer || null;
      this.meshes = {};
      this.placements = PLACEMENTS;
      this.loadedCount = 0;
      if (this.r && typeof fetch === 'function' && window.CursedAppleGLTF && window.CursedAppleGLTF.parseGLB) {
        this._loadAll();
      }
    }

    _loadAll() {
      for (const kind in ASSET_DEFS) {
        const def = ASSET_DEFS[kind];
        fetch(def.url)
          .then(res => (res.ok ? res.arrayBuffer() : null))
          .then(buf => (buf ? window.CursedAppleGLTF.parseGLB(buf, def.targetHeight) : null))
          .then(asset => {
            if (!asset || !this.r) return;
            const mesh = bakeAssetToBatchMesh(this.r, asset);
            if (mesh) {
              this.meshes[kind] = mesh;
              this.loadedCount++;
            }
          })
          .catch(() => {});
      }
    }

    render(r) {
      const ren = r || this.r;
      if (!ren || typeof ren.drawBatchMesh !== 'function') return;
      const camZ = ren.camPos ? ren.camPos[2] : 0;

      for (let i = 0; i < this.placements.length; i++) {
        const pl = this.placements[i];
        const mesh = this.meshes[pl.kind];
        if (!mesh) continue;
        // Distance cull far landmarks behind/beyond fog
        if (Math.abs(pl.z - camZ) > (pl.maxDist || 95)) continue;
        CursedApple3D.mat4TRS(M4, [pl.x, pl.y, pl.z], 0, pl.yaw, 0, [pl.scale, pl.scale, pl.scale]);
        ren.drawBatchMesh(mesh, M4, TINT, 9);
      }
    }
  }

  V.CityLandmarks = CityLandmarks;
  V.LANDMARK_PLACEMENTS = PLACEMENTS;
})();
