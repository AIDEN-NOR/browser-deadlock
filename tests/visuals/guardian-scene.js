(() => {
  const status = document.querySelector('#status');
  const gallery = document.querySelector('main');
  const laser = document.querySelector('#laser');
  const source = document.createElement('canvas');
  source.width = 420;
  source.height = 360;
  try {
    const r = new CursedApple3D(source);
    const gl = r.gl;
    const draw = gl.drawElements.bind(gl);
    let calls = 0;
    gl.drawElements = (...args) => { calls++; return draw(...args); };
    r.camPos = [1.2, 6.9, 68];
    r.camTarget = [0, 4.6, 81];
    r.addPointLight(0, 5.3, 79.5, 24, 1, 0.42, 0.22);
    const guardian = { x: 0, y: 1.8, z: 81, phase: 1, ringAngle: 1.1, alive: true, shielded: true };
    const state = { guardian, time: 1.25, player: { x: 0, y: 2, z: 68 } };
    for (const [renderer, input] of [[r, null], [r, { ...state, time: NaN }],
      ...[{ phase: 4 }, { alive: false }, { x: Infinity }, { laserTarget: { pos: [0, 1] } }].map(patch => [r, { ...state, guardian: { ...guardian, ...patch } }]),
      [Object.assign(Object.create(r), { drawBeam: null }), state], [Object.assign(Object.create(r), { meshes: {} }), state]]) {
      if (CityArt.guardian(renderer, input) !== false || calls !== 0) throw Error('Invalid input was not rejected before drawing');
    }
    function render() {
      gallery.replaceChildren();
      guardian.laserTarget = laser.checked ? { pos: [-3, 3, 75] } : null;
      for (const phase of [1, 2, 3]) {
        guardian.phase = phase;
        for (const shielded of [true, false]) {
          guardian.shielded = shielded;
          let baseline;
          for (const original of [true, false]) {
            r.beginFrame(state.time);
            calls = 0;
            if (original) DeadlockGame.prototype.renderGuardian3D.call(state, r);
            else if (!CityArt.guardian(r, state)) throw Error('Valid guardian rejected');
            if (!calls || gl.getError() !== gl.NO_ERROR) throw Error('WebGL draw failed');
            if (original) baseline = calls;
            const canvas = document.createElement('canvas');
            canvas.width = source.width;
            canvas.height = source.height;
            canvas.getContext('2d').drawImage(source, 0, 0);
            const figure = document.createElement('figure');
            const caption = document.createElement('figcaption');
            caption.textContent = `P${phase} · ${shielded ? 'shielded' : 'exposed'} · ${original ? 'original' : 'new'} · ${calls} draws`;
            if (!original) caption.textContent += ` (Δ ${calls - baseline})`;
            figure.append(caption, canvas);
            gallery.append(figure);
          }
        }
      }
      status.textContent = 'Fixed camera and time. Counts are WebGL drawElements calls per guardian.';
    }
    render();
    laser.addEventListener('change', render);
  } catch (error) {
    status.textContent = `Comparison failed: ${error.message}`;
    throw error;
  }
})();
