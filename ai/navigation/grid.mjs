function before(a, b) {
  return a.f < b.f || (a.f === b.f && a.id < b.id);
}

function push(heap, entry) {
  let i = heap.length;
  heap.push(entry);
  while (i > 0) {
    const parent = Math.floor((i - 1) / 2);
    if (!before(entry, heap[parent])) break;
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = entry;
}

function pop(heap) {
  const first = heap[0];
  const last = heap.pop();
  if (heap.length) {
    let i = 0;
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < heap.length && before(heap[child + 1], heap[child])) child++;
      if (!before(heap[child], last)) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return first;
}

export function search(grid, w, h, start, target) {
  const size = w * h;
  if (!Number.isInteger(start) || start < 0 || start >= size || grid[start]) return [];
  const tx = target % w, tz = Math.floor(target / w);
  const heuristic = id => Math.abs(id % w - tx) + Math.abs(Math.floor(id / w) - tz);
  const cost = new Float64Array(size).fill(Infinity);
  const parent = new Int32Array(size);
  const heap = [{ id: start, f: heuristic(start) }];
  cost[start] = 0;
  let best = start, distance = Infinity;

  function relax(from, to) {
    const g = cost[from] + 1;
    if (grid[to] || g >= cost[to]) return;
    cost[to] = g;
    parent[to] = from;
    push(heap, { id: to, f: g + heuristic(to) });
  }

  while (heap.length) {
    const { id, f } = pop(heap);
    if (f !== cost[id] + heuristic(id)) continue;
    const x = id % w, z = Math.floor(id / w);
    const d = (x - tx) ** 2 + (z - tz) ** 2;
    if (d < distance || (d === distance && (cost[id] < cost[best] || (cost[id] === cost[best] && id < best)))) {
      best = id;
      distance = d;
    }
    if (id === target) break;
    if (x > 0) relax(id, id - 1);
    if (x + 1 < w) relax(id, id + 1);
    if (z > 0) relax(id, id - w);
    if (z + 1 < h) relax(id, id + w);
  }

  const path = [best];
  while (best !== start) {
    best = parent[best];
    path.push(best);
  }
  return path.reverse();
}

function visible(grid, w, from, to) {
  const dx = to % w - from % w, dz = Math.floor(to / w) - Math.floor(from / w);
  const sx = Math.sign(dx), sz = Math.sign(dz) * w;
  const nx = Math.abs(dx), nz = Math.abs(dz);
  let crossX = nz, crossZ = nx, id = from;
  while (id !== to) {
    if (crossX === crossZ) {
      if (grid[id + sx] || grid[id + sz]) return false;
      id += sx + sz;
      crossX += 2 * nz;
      crossZ += 2 * nx;
    } else if (crossX < crossZ) {
      id += sx;
      crossX += 2 * nz;
    } else {
      id += sz;
      crossZ += 2 * nx;
    }
    if (grid[id]) return false;
  }
  return true;
}

export function smooth(grid, w, path) {
  if (!path.length) return [];
  const result = [path[0]];
  let anchor = 0;
  while (anchor < path.length - 1) {
    let next = anchor + 1;
    for (let stride = 2; next < path.length - 1; stride *= 2) {
      const probe = Math.min(anchor + stride, path.length - 1);
      if (!visible(grid, w, path[anchor], path[probe])) break;
      next = probe;
    }
    result.push(path[next]);
    anchor = next;
  }
  return result;
}

export function occupancy(w, h, obstacles, clearance = 0) {
  const grid = new Uint8Array(w * h);
  const margin = Math.max(0, Math.ceil(clearance - 0.5));
  if (margin) {
    for (let z = 0; z < h; z++) {
      const row = z * w;
      if (z < margin || z >= h - margin) grid.fill(1, row, row + w);
      else {
        grid.fill(1, row, row + Math.min(margin, w));
        grid.fill(1, row + Math.max(w - margin, 0), row + w);
      }
    }
  }
  for (const { x, z, radius = 0 } of obstacles) {
    const r = radius + clearance;
    const left = Math.max(0, Math.ceil(x - r - 0.5)), right = Math.min(w - 1, Math.floor(x + r + 0.5));
    const top = Math.max(0, Math.ceil(z - r - 0.5)), bottom = Math.min(h - 1, Math.floor(z + r + 0.5));
    for (let j = top; j <= bottom; j++) {
      for (let i = left; i <= right; i++) {
        const dx = Math.max(0, Math.abs(i - x) - 0.5), dz = Math.max(0, Math.abs(j - z) - 0.5);
        if (dx * dx + dz * dz <= r * r) grid[j * w + i] = 1;
      }
    }
  }
  return grid;
}
