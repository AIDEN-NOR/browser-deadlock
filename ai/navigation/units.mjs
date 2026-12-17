const cellSize = 8;
const cell = value => Math.floor(value / cellSize);
const key = (x, z) => `${x},${z}`;
const active = u => u && u.alive !== false && !u.dead && (u.hp == null || u.hp > 0);

function compareIds(a, b) {
  if (typeof a !== typeof b) return typeof a < typeof b ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export class UnitIndex {
  #units = new Map();
  #cells = new Map();

  clear() {
    this.#units.clear();
    this.#cells.clear();
  }

  update(units) {
    this.clear();
    for (const {id, x, z, team, hp, alive, dead} of units) {
      if (id == null || !Number.isFinite(x) || !Number.isFinite(z)) continue;
      this.#units.set(id, Object.freeze({id, x, z, team, hp, alive, dead}));
    }
    for (const u of this.#units.values()) {
      if (!active(u)) continue;
      const cx = cell(u.x), cz = cell(u.z), k = key(cx, cz);
      let bucket = this.#cells.get(k);
      if (!bucket) {
        bucket = {cx, cz, units: []};
        this.#cells.set(k, bucket);
      }
      bucket.units.push(u);
    }
  }

  get(id) {
    return this.#units.get(id);
  }

  nearest(id) {
    const u = this.get(id);
    if (!active(u)) return null;
    let best = null, distance = Infinity;
    const visit = bucket => {
      for (const other of bucket.units) {
        if (other.team === u.team) continue;
        const d = Math.hypot(other.x - u.x, other.z - u.z);
        if (best === null || d < distance || (d === distance && compareIds(other.id, best.id) < 0)) {
          best = other;
          distance = d;
        }
      }
    };
    const home = this.#cells.get(key(cell(u.x), cell(u.z)));
    visit(home);
    for (const bucket of this.#cells.values()) {
      if (bucket === home) continue;
      const x = bucket.cx * cellSize, z = bucket.cz * cellSize;
      if (Math.max(x - u.x, u.x - (x + cellSize), z - u.z, u.z - (z + cellSize)) > distance) continue;
      visit(bucket);
    }
    return best === null ? null : {id: best.id, distance};
  }

  neighbors(id, radius) {
    const u = this.get(id), ids = [];
    if (!active(u) || !(radius >= 0)) return ids;
    const visit = bucket => {
      if (!bucket) return;
      for (const other of bucket.units) {
        if (other !== u && Math.hypot(other.x - u.x, other.z - u.z) <= radius) ids.push(other.id);
      }
    };
    const left = cell(u.x - radius), right = cell(u.x + radius);
    const top = cell(u.z - radius), bottom = cell(u.z + radius);
    if ([left, right, top, bottom].every(Number.isSafeInteger) &&
        (right - left + 1) * (bottom - top + 1) <= this.#cells.size) {
      for (let x = left; x <= right; x++) {
        for (let z = top; z <= bottom; z++) visit(this.#cells.get(key(x, z)));
      }
    } else {
      for (const bucket of this.#cells.values()) {
        if (bucket.cx >= left && bucket.cx <= right && bucket.cz >= top && bucket.cz <= bottom) visit(bucket);
      }
    }
    return ids.sort(compareIds);
  }
}
