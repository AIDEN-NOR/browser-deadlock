// visuals/combat-world/persistent-damage.js — MILESTONE H
// Coherent battle-history ledger over the persistent destruction systems. Bounded spatial damage
// cells aggregate minor surface damage (bullet holes / scorch / cracks) into compact per-cell records
// and render them as merged dark patches. The battlefield NEVER self-repairs: permanent states persist
// for the whole match; only a genuine new-match reset() clears them. Temporary effects (smoke, sparks,
// flames, steam) remain owned by their existing systems.
(function () {
  'use strict';
  const CW = (window.CACombatWorld = window.CACombatWorld || {});
  const CELL = 4;
  const MAX_CELLS = 512;
  const MAX_PER_CELL = 12;

  class PersistentDamage {
    constructor(o) {
      this.o = o;
      this.cells = new Map();
      this.marks = 0;
    }

    _key(x, z) { return (Math.floor(x / CELL) + 256) * 1024 + (Math.floor(z / CELL) + 256); }

    recordMark(x, y, z, kind, strength) {
      if (!this.o.damageState.isSpawnSafe(x, z)) return false;   // protected spawns stay clean
      const k = this._key(x, z);
      let cell = this.cells.get(k);
      if (!cell) {
        if (this.cells.size >= MAX_CELLS) { const first = this.cells.keys().next().value; this.cells.delete(first); }
        cell = { marks: [], scorch: 0, cracks: 0 };
        this.cells.set(k, cell);
      }
      let merged = false;
      for (let i = 0; i < cell.marks.length; i++) {
        const m = cell.marks[i];
        if (Math.abs(m.x - x) < 0.8 && Math.abs(m.z - z) < 0.8) { m.strength = Math.min(1, m.strength + strength * 0.5); merged = true; break; }
      }
      if (!merged && cell.marks.length < MAX_PER_CELL) { cell.marks.push({ x, y, z, kind, strength: Math.min(1, strength) }); this.marks++; }
      if (kind === 'scorch') cell.scorch = Math.min(1, cell.scorch + strength * 0.5);
      if (kind === 'crack') cell.cracks = Math.min(3, cell.cracks + 1);
      return true;
    }

    addBulletHole(x, y, z) { return this.recordMark(x, y, z, 'bullet', 0.35); }
    addWallMark(x, y, z) { return this.recordMark(x, y, z, 'wall', 0.4); }
    addCrack(x, z) { return this.recordMark(x, 0.02, z, 'crack', 0.3); }
    addScorchMark(x, z, radius) {
      const n = Math.max(1, Math.round((radius || 1) * 2));
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = Math.random() * (radius || 1); this.recordMark(x + Math.cos(a) * r, 0.02, z + Math.sin(a) * r, 'scorch', 0.3); }
    }

    render(r) {
      const camZ = r.camPos ? r.camPos[2] : 0;
      const camX = r.camPos ? r.camPos[0] : 0;
      for (const cell of this.cells.values()) {
        for (let i = 0; i < cell.marks.length; i++) {
          const m = cell.marks[i];
          if (Math.abs(m.z - camZ) > 90 || Math.abs(m.x - camX) > 60) continue;
          const a = 0.10 + m.strength * 0.28;
          if (m.kind === 'scorch') r.drawTRS('disc', [m.x, 0.03, m.z], 0, [1.0 + m.strength, 1, 1.0 + m.strength], [0.03, 0.02, 0.02, a], 5);
          else if (m.kind === 'crack') r.drawTRS('box', [m.x, 0.021, m.z], (m.x * 1.7) % 3.14, [0.7, 0.01, 0.05], [0.02, 0.02, 0.03, a + 0.15], 5);
          else r.drawTRS('sphere', [m.x, m.y, m.z], 0, [0.045, 0.045, 0.045], [0.02, 0.02, 0.02, a], 0);
        }
      }
    }

    reset() { this.cells.clear(); this.marks = 0; }

    getStats() {
      let scorchCells = 0;
      for (const c of this.cells.values()) if (c.scorch > 0.2 || c.cracks > 0) scorchCells++;
      return { cells: this.cells.size, marks: this.marks, damagedCells: scorchCells, maxCells: MAX_CELLS };
    }
  }

  CW.PersistentDamage = PersistentDamage;
})();
