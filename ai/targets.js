// Optional accelerator. Keep the synchronous JS path during loading or on file://.
(async () => {
  if (location.protocol === 'file:' || typeof WebAssembly === 'undefined') return;
  const response = await fetch('ai/targets.wasm');
  if (!response.ok) return;
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  const { buffer, capacity, memory, nearest } = instance.exports;
  const limit = capacity();
  const rows = new Float64Array(memory.buffer, buffer(), limit * 3);
  window.creepTargets = {
    nearest,
    write(i, c) {
      rows[i * 3] = c.x;
      rows[i * 3 + 1] = c.z;
      rows[i * 3 + 2] = c.hp > 0 ? c.team : 0;
    },
    prepare(creeps) {
      if (creeps.length > limit) return null;
      for (let i = 0; i < creeps.length; i++) this.write(i, creeps[i]);
      return this;
    }
  };
})().catch(() => console.warn('WASM unavailable, using JS targeting.'));
