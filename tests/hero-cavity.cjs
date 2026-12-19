const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

for (const name of ['maestro', 'sulfur', 'cobb', 'ren']) {
  test(name + ' has finite baked occlusion on every vertex', () => {
    const file = fs.readFileSync(__dirname + '/../assets/heroes/' + name + '.glb');
    const end = 20 + file.readUInt32LE(12);
    const doc = JSON.parse(file.toString('utf8', 20, end));
    let min = 1, max = 0;
    for (const mesh of doc.meshes) {
      for (const {attributes} of mesh.primitives) {
        const a = doc.accessors[attributes._CAVITY];
        assert.equal(a.type, 'SCALAR');
        assert.equal(a.componentType, 5126);
        assert.equal(a.count, doc.accessors[attributes.POSITION].count);
        const view = doc.bufferViews[a.bufferView];
        const start = end + 8 + (view.byteOffset || 0) + (a.byteOffset || 0);
        for (let i = 0; i < a.count; i++) {
          const value = file.readFloatLE(start + i * (view.byteStride || 4));
          assert.ok(value >= 0 && value <= 1);
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
    }
    assert.ok(max - min > .25);
  });
}
