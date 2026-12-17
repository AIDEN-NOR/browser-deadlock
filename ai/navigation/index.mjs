import { occupancy, search, smooth } from './grid.mjs';
import { UnitIndex } from './units.mjs';

export async function createNavigation({ wasm, maxSearchesPerFrame = 8 } = {}) {
  if (!Number.isSafeInteger(maxSearchesPerFrame) || maxSearchesPerFrame < 1) throw new RangeError('Invalid search budget');
  let kernel = null;
  if (wasm != null) {
    const result = await WebAssembly.instantiate(wasm);
    kernel = (result.instance ?? result).exports;
  }
  const units = new UnitIndex(), cache = new Map(), grids = new Map();
  const obstacles = new Map(), assigned = new Map(), pending = new Map();
  let width = 0, height = 0, remaining = 0, disposed = false, loadedGrid = null;

  function invalidate() {
    cache.clear(); grids.clear(); assigned.clear(); pending.clear(); loadedGrid = null;
  }
  function ready() {
    if (!width || disposed) throw new Error('Navigation is not initialized');
  }
  function addObstacle(obstacle) {
    ready();
    const {id, x, z, radius = 0} = obstacle;
    if (id == null || ![x,z,radius].every(Number.isFinite) || radius < 0) throw new RangeError('Invalid obstacle');
    obstacles.set(id,{x,z,radius}); invalidate();
    return id;
  }
  function cell({x,z}) {
    x = Math.round(x); z = Math.round(z);
    if (!(x >= 0 && x < width && z >= 0 && z < height)) throw new RangeError('Point outside map');
    return z * width + x;
  }
  const point = id => ({x:id % width,z:Math.floor(id / width)});
  function route(start,target,clearance,unitId) {
    const key = `${start}:${target}:${clearance}`;
    let path = cache.get(key);
    if (!path) {
      if (!remaining) {
        if (unitId != null) {
          assigned.delete(unitId);
          pending.set(unitId,{start,target,clearance});
        }
        return null;
      }
      remaining--;
      let grid = grids.get(clearance);
      if (!grid) {
        grid = occupancy(width,height,obstacles.values(),clearance);
        if (grids.size >= 8) grids.delete(grids.keys().next().value);
        grids.set(clearance,grid);
      }
      let raw;
      if (kernel) {
        if (loadedGrid !== grid) {
          new Uint8Array(kernel.memory.buffer,kernel.grid_ptr(),grid.length).set(grid);
          loadedGrid = grid;
        }
        const length = kernel.search(width,height,start,target);
        raw = new Uint32Array(kernel.memory.buffer,kernel.path_ptr(),length);
      } else raw = search(grid,width,height,start,target);
      path = smooth(grid,width,raw);
      if (cache.size >= 256) cache.delete(cache.keys().next().value);
      cache.set(key,path);
    }
    if (unitId != null) {
      pending.delete(unitId);
      assigned.set(unitId,{path,index:1});
    }
    return path;
  }
  return {
    initialize({width:w,height:h,obstacles:initial = [],pillars = []}) {
      if (disposed) throw new Error('Navigation disposed');
      if (![w,h].every(Number.isSafeInteger) || w < 1 || h < 1 || w*h > 262144) throw new RangeError('Invalid grid dimensions');
      width = w; height = h; remaining = maxSearchesPerFrame;
      units.clear(); obstacles.clear(); invalidate(); kernel?.setup(w*h);
      for (const obstacle of [...initial,...pillars]) addObstacle(obstacle);
    },
    addObstacle,
    removeObstacle(id) {
      ready();
      if (!obstacles.delete(id)) return false;
      invalidate(); return true;
    },
    findPath(start,target,{clearance = 0,unitId} = {}) {
      ready();
      if (!Number.isFinite(clearance) || clearance < 0) throw new RangeError('Invalid clearance');
      const path = route(cell(start),cell(target),clearance,unitId);
      return path && path.map(point);
    },
    updateUnits(snapshot) {
      ready(); units.update(snapshot);
      for (const routes of [assigned,pending]) {
        for (const id of routes.keys()) {
          const unit = units.get(id);
          if (!unit || unit.dead || unit.alive === false || (unit.hp != null && unit.hp <= 0)) routes.delete(id);
        }
      }
    },
    findNearestEnemy(id) { ready(); return units.nearest(id); },
    findNeighbors(id,radius) { ready(); return units.neighbors(id,radius); },
    getNextWaypoint(id) {
      ready();
      const entry = assigned.get(id), unit = units.get(id);
      if (!entry || (unit && (unit.dead || unit.alive === false || unit.hp <= 0))) return null;
      const at = entry.path[entry.index];
      if (at === undefined) return null;
      const next = point(at);
      if (!unit || Math.hypot(unit.x-next.x,unit.z-next.z) > 0.5) return next;
      const after = entry.path[++entry.index];
      return after === undefined ? null : point(after);
    },
    update(dt) {
      ready();
      remaining = maxSearchesPerFrame;
      let jobs = remaining;
      for (const [id,{start,target,clearance}] of pending) {
        if (!jobs--) break;
        const unit = units.get(id);
        route(unit ? cell(unit) : start,target,clearance,id);
      }
    },
    dispose() {
      invalidate(); obstacles.clear(); units.clear(); kernel = null; disposed = true;
    }
  };
}
