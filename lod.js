// lod.js — Zero-Dependency LOD + Frustum Culling for CursedApple3D
//
// A layer above the object list: game.js registers objects, this manager
// decides which LOD level to draw and culls off-screen objects.
// Does NOT modify engine3d.js.
//
// ORDERING: unregister() uses swap-remove (O(1)) — object order in the
// internal list is NOT preserved. If the scene relies on draw order for alpha
// blending, sort visible objects explicitly (e.g. by distance) before drawing.
//
// CONTRACT: obj.position, obj.radius and obj.distances are read live every
// frame and must stay valid for the object's lifetime (finite numbers;
// radius >= 0; distances finite positive, highToMid <= midToLow).
// With debug: true, update() validates them each frame and throws on invalid
// values — _visible keeps the previous frame's list in that case.
//
// STABLE IDENTITY: getVisible() returns the same array object across frames
// (update() copies the staging buffer into it), so it is safe to hold a
// reference. Do NOT mutate the returned array.

class CursedAppleLOD {
  // ---------------------------------------------------------------------
  // Validation helpers
  // ---------------------------------------------------------------------

  static _isFiniteVec3(v) {
    return (
      v != null &&
      typeof v.length === 'number' &&
      v.length >= 3 &&
      Number.isFinite(v[0]) &&
      Number.isFinite(v[1]) &&
      Number.isFinite(v[2])
    );
  }

  static _validDistances(d) {
    return (
      (Array.isArray(d) || ArrayBuffer.isView(d)) &&
      d.length >= 2 &&
      Number.isFinite(d[0]) &&
      Number.isFinite(d[1]) &&
      d[0] > 0 &&
      d[1] > 0 &&
      d[0] <= d[1]
    );
  }

  constructor(options = {}) {
    const dd = options.defaultDistances ?? [30, 80];
    if (!CursedAppleLOD._validDistances(dd)) {
      throw new Error(
        'defaultDistances must be [highToMid, midToLow]: finite positive numbers, highToMid <= midToLow'
      );
    }

    const h = options.hysteresis ?? 0.1;
    if (!Number.isFinite(h) || h < 0 || h >= 1) {
      throw new Error('hysteresis must be a finite number in [0, 1)');
    }

    this.defaultDistances = [dd[0], dd[1]];
    this.frustumCull = options.frustumCull ?? true;
    this.lodEnabled = options.lodEnabled ?? true;
    this.hysteresis = h;
    this.debug = options.debug ?? false;

    this.objects = [];
    this._visible = [];      // stable identity across frames
    this._visibleTemp = [];  // staging buffer for update()
    this._frustumPlanes = new Float32Array(24); // 6 planes * 4 floats
    this._registeredSet = new Set();

    // Identity defaults — no per-frame allocations in draw()
    this._identityScale = [1, 1, 1];
    this._identityColor = [1, 1, 1, 1];
    this._identityRot = [0, 0, 0];

    // Stats and one-time debug warnings
    this._fallbackSkips = 0;
    this._emptyLevelSkips = 0;
    this._warnedFallback = new WeakSet();
    this._warnedEmpty = new WeakSet();
  }

  // ---------------------------------------------------------------------
  // Registration
  // ---------------------------------------------------------------------

  /**
   * Register an object. All fields are read live from obj each frame.
   * @param {Object} obj
   * @param {number[]} obj.position - finite [x, y, z]
   * @param {number} obj.radius - finite, >= 0
   * @param {Object} [obj.levels] - { high: meshName, mid: meshName, low: meshName }
   * @param {number[]} [obj.distances] - [highToMid, midToLow], finite positive,
   *   measured to the object's surface. Must stay valid.
   * @param {Function} [obj.onDraw] - callback(renderer, obj, level)
   * @param {number[]} [obj.rotation] - [rx, ry, rz], finite, length >= 3
   * @param {number[]} [obj.scale] - [sx, sy, sz], finite, length >= 3
   * @param {boolean} [obj.cullable=true] - false for skybox/sun/always-visible
   * @param {any} [obj.userData]
   * @returns {Object} entry to pass to unregister()
   */
  register(obj) {
    if (!obj || typeof obj !== 'object') {
      throw new Error('LOD object must be an object');
    }
    if (!CursedAppleLOD._isFiniteVec3(obj.position)) {
      throw new Error('LOD object requires finite position [x, y, z]');
    }
    if (!Number.isFinite(obj.radius) || obj.radius < 0) {
      throw new Error('LOD object radius must be finite and >= 0');
    }
    if (obj.distances != null && !CursedAppleLOD._validDistances(obj.distances)) {
      throw new Error(
        'LOD distances must be [highToMid, midToLow]: finite positive numbers, highToMid <= midToLow'
      );
    }
    if (obj.onDraw != null && typeof obj.onDraw !== 'function') {
      throw new Error('LOD onDraw must be a function');
    }
    if (obj.levels != null) {
      if (typeof obj.levels !== 'object') {
        throw new Error('LOD levels must be an object { high, mid, low }');
      }
      const lv = obj.levels;
      const hasAny =
        (typeof lv.high === 'string' && lv.high !== '') ||
        (typeof lv.mid === 'string' && lv.mid !== '') ||
        (typeof lv.low === 'string' && lv.low !== '');
      if (!hasAny) {
        throw new Error('LOD levels must contain at least one non-empty string');
      }
    }
    if (obj.rotation != null && !CursedAppleLOD._isFiniteVec3(obj.rotation)) {
      throw new Error('LOD rotation must be a finite [rx, ry, rz] of length >= 3');
    }
    if (obj.scale != null && !CursedAppleLOD._isFiniteVec3(obj.scale)) {
      throw new Error('LOD scale must be a finite [sx, sy, sz] of length >= 3');
    }
    if (this._registeredSet.has(obj)) {
      throw new Error('LOD object is already registered');
    }

    this._registeredSet.add(obj);
    const entry = { src: obj, visible: true, level: 'high', distance: 0 };
    this.objects.push(entry);
    return entry;
  }

  /**
   * Unregister an object. Accepts the entry returned by register() or the
   * original object reference. Uses swap-remove (O(1)); order is NOT preserved.
   * Also removes the entry from the current visible list so it is not drawn
   * between update() and the next frame.
   */
  unregister(entryOrSrc) {
    const idx = this.objects.findIndex(
      (e) => e === entryOrSrc || e.src === entryOrSrc
    );
    if (idx === -1) return;
    const removed = this.objects[idx];
    this._registeredSet.delete(removed.src);

    const last = this.objects.pop();
    if (idx < this.objects.length) this.objects[idx] = last;

    const vIdx = this._visible.indexOf(removed);
    if (vIdx !== -1) this._visible.splice(vIdx, 1);
  }

  clear() {
    this.objects.length = 0;
    this._visible.length = 0;
    this._visibleTemp.length = 0;
    this._registeredSet.clear();
    this._fallbackSkips = 0;
    this._emptyLevelSkips = 0;
    this._warnedFallback = new WeakSet();
    this._warnedEmpty = new WeakSet();
  }

  // ---------------------------------------------------------------------
  // Frustum culling
  // ---------------------------------------------------------------------

  /**
   * Extract 6 frustum planes from a view-projection matrix.
   * Writes directly into this._frustumPlanes (no allocations).
   * @param {Float32Array} vp - 16-float column-major VP matrix
   */
  _extractFrustumPlanes(vp) {
    const p = this._frustumPlanes;
    const m = vp;

    // Left
    p[0] = m[3] + m[0];
    p[1] = m[7] + m[4];
    p[2] = m[11] + m[8];
    p[3] = m[15] + m[12];

    // Right
    p[4] = m[3] - m[0];
    p[5] = m[7] - m[4];
    p[6] = m[11] - m[8];
    p[7] = m[15] - m[12];

    // Bottom
    p[8] = m[3] + m[1];
    p[9] = m[7] + m[5];
    p[10] = m[11] + m[9];
    p[11] = m[15] + m[13];

    // Top
    p[12] = m[3] - m[1];
    p[13] = m[7] - m[5];
    p[14] = m[11] - m[9];
    p[15] = m[15] - m[13];

    // Near
    p[16] = m[3] + m[2];
    p[17] = m[7] + m[6];
    p[18] = m[11] + m[10];
    p[19] = m[15] + m[14];

    // Far
    p[20] = m[3] - m[2];
    p[21] = m[7] - m[6];
    p[22] = m[11] - m[10];
    p[23] = m[15] - m[14];

    for (let i = 0; i < 6; i++) {
      const o = i * 4;
      const a = p[o], b = p[o + 1], c = p[o + 2];
      const len = Math.sqrt(a * a + b * b + c * c) || 1;
      p[o] = a / len;
      p[o + 1] = b / len;
      p[o + 2] = c / len;
      p[o + 3] /= len;
    }
  }

  _sphereInFrustum(center, radius) {
    const p = this._frustumPlanes;
    for (let i = 0; i < 6; i++) {
      const o = i * 4;
      const dist = p[o] * center[0] + p[o + 1] * center[1] + p[o + 2] * center[2] + p[o + 3];
      if (dist < -radius) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Per-frame update
  // ---------------------------------------------------------------------

  /**
   * Update visibility and LOD level for all objects.
   * Call once per frame before drawing.
   * Culled objects keep their previous level/distance (not updated this frame).
   *
   * Throws if cameraPos is not finite [x,y,z].
   * Throws if culling is active and cameraVP is not a 16-float matrix.
   * With debug: true, also validates live position/radius/distances per object.
   *
   * @param {number[]} cameraPos - [x, y, z] finite
   * @param {Float32Array} cameraVP - 16-float column-major VP matrix (renderer.vpMat)
   */
  update(cameraPos, cameraVP) {
    if (!CursedAppleLOD._isFiniteVec3(cameraPos)) {
      throw new Error('LOD update requires finite cameraPos [x,y,z]');
    }
    const doCull = this.frustumCull && cameraVP != null;
    if (doCull && cameraVP.length !== 16) {
      throw new Error('cameraVP must be a 16-float matrix');
    }

    this._visibleTemp.length = 0;
    if (doCull) {
      this._extractFrustumPlanes(cameraVP);
    }

    const objs = this.objects;
    const len = objs.length;
    const h = this.hysteresis;

    for (let i = 0; i < len; i++) {
      const obj = objs[i];
      const src = obj.src;
      const pos = src.position;

      if (this.debug) {
        if (!CursedAppleLOD._isFiniteVec3(pos)) {
          throw new Error('LOD live position must be finite [x,y,z]');
        }
        if (!Number.isFinite(src.radius) || src.radius < 0) {
          throw new Error('LOD live radius must be finite and >= 0');
        }
        const d = src.distances;
        if (d != null && !CursedAppleLOD._validDistances(d)) {
          throw new Error('LOD live distances must be [highToMid, midToLow] finite positive, ordered');
        }
      }

      if (doCull && src.cullable !== false) {
        if (!this._sphereInFrustum(pos, src.radius)) {
          obj.visible = false;
          continue;
        }
      }

      obj.visible = true;
      const dx = pos[0] - cameraPos[0];
      const dy = pos[1] - cameraPos[1];
      const dz = pos[2] - cameraPos[2];
      const rawDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      obj.distance = Math.max(0, rawDist - src.radius);

      const levels = src.levels;
      if (this.lodEnabled && levels) {
        const dists = src.distances ?? this.defaultDistances;
        const t1 = dists[0];
        const t2 = dists[1];
        const d = obj.distance;

        if (obj.level === 'high') {
          if (d > t1 * (1 + h)) obj.level = d > t2 * (1 + h) ? 'low' : 'mid';
        } else if (obj.level === 'mid') {
          if (d < t1 * (1 - h)) obj.level = 'high';
          else if (d > t2 * (1 + h)) obj.level = 'low';
        } else {
          if (d < t2 * (1 - h)) obj.level = d < t1 * (1 - h) ? 'high' : 'mid';
        }
      } else {
        obj.level = 'high';
      }

      this._visibleTemp.push(obj);
    }

    // Copy into stable _visible array (identity does not alternate between frames)
    this._visible.length = 0;
    for (let i = 0; i < this._visibleTemp.length; i++) {
      this._visible.push(this._visibleTemp[i]);
    }
  }

  // ---------------------------------------------------------------------
  // Access / draw
  // ---------------------------------------------------------------------

  /**
   * Returns internal array of visible objects.
   * Array identity is stable across frames — safe to hold a reference.
   * Do NOT mutate or sort this array — it is reused every frame.
   * Each entry has .level, .distance, .src (original object).
   */
  getVisible() {
    return this._visible;
  }

  /**
   * Iterate visible objects without exposing the internal array.
   * @param {Function} cb - callback(entry, index)
   */
  forEachVisible(cb) {
    if (typeof cb !== 'function') {
      throw new Error('forEachVisible requires a callback function');
    }
    const vis = this._visible;
    for (let i = 0; i < vis.length; i++) cb(vis[i], i);
  }

  /**
   * Draw visible objects using the renderer.
   * If obj.onDraw is a function, it is called with (renderer, obj, level).
   * Otherwise, obj.levels[obj.level] is used as meshName and drawn via
   * renderer.drawTRS(meshName, pos, rotY, scale, color, matType, rotX, rotZ)
   * — matching engine3d.js signature.
   * @param {CursedApple3D} renderer
   * @param {Function} [drawFn] - custom draw function (renderer, obj, level, meshName)
   */
  draw(renderer, drawFn) {
    if (drawFn !== undefined && typeof drawFn !== 'function') {
      throw new Error('drawFn must be a function');
    }

    const vis = this._visible;
    const len = vis.length;
    const identScale = this._identityScale;
    const identColor = this._identityColor;
    const identRot = this._identityRot;
    let fallbackSkips = 0;
    let emptySkips = 0;

    for (let i = 0; i < len; i++) {
      const obj = vis[i];
      const src = obj.src;

      if (typeof src.onDraw === 'function') {
        src.onDraw(renderer, src, obj.level);
        continue;
      }

      const levels = src.levels;
      if (!levels) continue;

      let meshName = levels[obj.level];
      if (!meshName) {
        meshName = levels.high || levels.mid || levels.low;
        if (!meshName) {
          emptySkips++;
          if (this.debug && !this._warnedEmpty.has(src)) {
            this._warnedEmpty.add(src);
            console.warn('LOD: object has no usable mesh name');
          }
          continue;
        }
        fallbackSkips++;
        if (this.debug && !this._warnedFallback.has(src)) {
          this._warnedFallback.add(src);
          console.warn(`LOD: levels.${obj.level} missing, fallback used`);
        }
      }

      if (drawFn) {
        drawFn(renderer, src, obj.level, meshName);
      } else {
        const rot = src.rotation || identRot;
        const scl = src.scale || identScale;
        renderer.drawTRS(meshName, src.position, rot[1], scl, identColor, 0, rot[0], rot[2]);
      }
    }

    if (this.debug) {
      if (fallbackSkips > 0) this._fallbackSkips += fallbackSkips;
      if (emptySkips > 0) this._emptyLevelSkips += emptySkips;
    }
  }
}

window.CursedAppleLOD = CursedAppleLOD;
