// visuals/street-details.js — everything at street level: art-deco lamps, utility poles with sagging
// wires, string lights, props (bins, dumpsters, crates, hydrants, phone booths, newsstands, benches),
// newspapers, road cracks / patches / oil stains, manholes with live steam, gutter grates, fire barrels.
// Static parts are baked into 5 z-sliced meshes; animated parts are drawn by `dynamic()`.
(function () {
  'use strict';
  const V = window.CAVisuals, MAT = V.MAT, PI = Math.PI;
  const IRON = [0.07, 0.068, 0.08], WIRE = [0.025, 0.022, 0.03], WOOD = [0.2, 0.13, 0.08];
  const SL = [[-112, -64], [-64, -16], [-16, 32], [32, 80], [80, 112]];

  function build(mgr) {
    const game = mgr.game, r = mgr.r, cfg = mgr.cfg;
    const rnd = V.rng(V.strHash(mgr.districtId) + 991);
    const B = SL.map(() => new V.MeshBatch());
    const bi = z => { for (let i = 0; i < SL.length; i++) if (z < SL[i][1]) return i; return SL.length - 1; };
    const dyn = { manholes: [], fires: [] };

    // Bridge deck scupper, riveted downpipe and opposite overflow screen.
    if (mgr.districtId === 'brass_bridge') {
      const b=B[bi(0)], brass=[.67,.41,.16], bronze=[.22,.35,.33];
      const tube=(a,c,r,col=bronze,end=r)=>b.tube(a,c,r,end,col,{sides:20,m:MAT.brass});
      const x=-10.38;
      // A sloping lateral also feeds the collector from the adjacent rooftop.
      const roof=game.buildings.find(b=>b.side===-1 && b.z===2);
      if (roof) {
        const wall=roof.x+roof.w*.5+.32;
        tube([wall,9.25,1.9],[wall,roof.h,1.9],.155);
        tube([wall,roof.h-.25,1.9],[wall-.48,roof.h,1.9],.18,bronze,.33);
        tube([wall,9.25,1.9],[x,8.72,0],.166);
        b.ball(wall,9.25,1.9,.2,.2,.2,brass,{seg:10,m:MAT.brass});
        for(let y=10;y<roof.h;y+=2) tube([wall,y,1.9],[wall,y+.105,1.9],.19,brass);
      }
      tube([x,8.94,0],[x,9.64,0],.25,bronze,.54);
      tube([x,9.43,0],[x,9.55,0],.56,brass);
      tube([x,1.81,0],[x,9.04,0],.245);
      for(const y of [2.05,3.8,5.55,7.3,8.94]){
        b.box(-10.68,y,0,.4,.18,.64,IRON);
        tube([x,y-.062,0],[x,y+.062,0],.293,brass);
      }
      // Quarter-circle elbow into the open mouth.
      let prev=[x,1.84,0];
      for(let j=1;j<=8;j++){
        const a=j*PI/16, next=[x+.44*(1-Math.cos(a)),1.84-.44*Math.sin(a),0];
        tube(prev,next,.25);
        b.ball(...next,.25,.25,.25,bronze,{seg:12,m:MAT.metal});
        prev=next;
      }
      tube(prev,[-9.58,1.4,0],.25,bronze,.30);
      tube([-9.7,1.4,0],[-9.54,1.4,0],.36,brass);
      tube([-9.54,1.4,0],[-9.527,1.4,0],.264,[.017,.026,.031]);
      for(let i=0;i<10;i++){
        const a=i*PI/5;
        tube([-9.54,1.4+.314*Math.cos(a),.314*Math.sin(a)],[-9.51,1.4+.314*Math.cos(a),.314*Math.sin(a)],.023,IRON);
      }
      b.box(10.72,.23,0,.18,1.03,1.78,[.018,.027,.035]);
      for(const y of [.04,.76]) b.box(10.54,y,0,.26,.092,1.83,brass,{m:MAT.brass});
      for(let j=-5;j<=5;j++) tube([10.51,-.08,j*.16],[10.51,.76,j*.16],.037,j%5?bronze:brass);
    }

    // ---------------------------------------------------------------- art-deco street lamps
    for (const sl of game.streetLamps) {
      const b = B[bi(sl.z)], x = sl.x, z = sl.z, s = Math.sign(x);
      b.tube([x, 0, z], [x, 0.6, z], 0.3, 0.2, IRON, { sides: 8, m: MAT.metal });
      b.tube([x, 0.6, z], [x, 4.7, z], 0.11, 0.075, IRON, { sides: 8, m: MAT.metal });
      for (const y of [1.0, 3.3]) b.tube([x, y, z], [x, y + 0.13, z], 0.16, 0.16, [0.5, 0.36, 0.14], { sides: 8, m: MAT.brass });
      b.tube([x, 4.7, z], [x, 4.82, z], 0.34, 0.34, [0.45, 0.33, 0.14], { sides: 10, m: MAT.brass });
      for (let k = 0; k < 4; k++) { const a = k * PI / 2 + PI / 4; b.tube([x + Math.cos(a) * 0.3, 4.82, z + Math.sin(a) * 0.3], [x + Math.cos(a) * 0.3, 5.5, z + Math.sin(a) * 0.3], 0.022, 0.022, [0.45, 0.33, 0.14], { sides: 4, m: MAT.brass }); }
      b.tube([x, 5.5, z], [x, 5.85, z], 0.42, 0.03, IRON, { sides: 10, m: MAT.metal });
      b.ball(x, 5.95, z, 0.07, 0.07, 0.07, [0.8, 0.6, 0.25], { seg: 4, m: MAT.brass });
      b.box(x - s * 0.45, 3.9, z, 0.9, 0.05, 0.05, IRON, { m: MAT.metal });             // bracket for a hanging sign
      b.box(x - s * 0.8, 3.62, z, 0.03, 0.42, 0.62, [1.1, 0.8, 0.3], { g: 1.4 });
    }

    // ---------------------------------------------------------------- utility poles + wires
    const poles = [];
    for (let z = -67; z <= 77; z += 18) {
      const court = V.Avenue?.openings.find(c => Math.abs(z-c.z)<5.5);
      poles.push(court ? court.z-6.4 : z);
    }
    for (const sx of [-1, 1]) {
      const x = sx * 12.9;
      poles.forEach((z, i) => {
        const b = B[bi(z)];
        b.tube([x, 0.3, z], [x, 10.4, z], 0.17, 0.12, WOOD, { sides: 6, m: MAT.wood });
        b.box(x, 9.7, z, 2.4, 0.12, 0.12, WOOD, { m: MAT.wood });
        b.box(x, 8.8, z, 1.7, 0.1, 0.1, WOOD, { m: MAT.wood });
        b.tube([x, 9.4, z], [x - 0.8, 9.7, z], 0.04, 0.04, IRON, { sides: 3 });
        for (const o of [-0.9, -0.3, 0.3, 0.9]) {
          b.tube([x + o, 9.76, z], [x + o, 10.02, z], 0.05, 0.04, [0.3, 0.9, 0.85], { sides: 5, g: 0.35, m: MAT.glass });
        }
        if (i % 3 === 1) b.tube([x - sx * 0.4, 8.0, z], [x - sx * 0.4, 8.9, z], 0.3, 0.3, [0.22, 0.24, 0.22], { sides: 8, m: MAT.metal });
        if (i < poles.length - 1) {
          for (const o of [-0.9, -0.3, 0.3, 0.9]) b.catenary([x + o, 10.0, z], [x + o, 10.0, poles[i + 1]], 0.5, 6, 0.024, WIRE, { sides: 3 });
        }
      });
    }
    poles.forEach((z, i) => {
      if (i % 2 === 0) for (const dz of [-0.35, 0.35]) B[bi(z)].catenary([-12.9, 8.85, z + dz], [12.9, 8.85, z + dz], 1.3, 14, 0.026, WIRE, { sides: 3 });
    });

    // ---------------------------------------------------------------- string lights over the avenue
    [-50, 14, 52].forEach((z, k) => {
      const b = B[bi(z)];
      b.catenary([-13.2, 7.4, z], [13.2, 7.4, z], 1.7, 18, 0.02, WIRE, { sides: 3 });
      for (let i = 1; i < 26; i++) {
        const t = i / 26, x = V.lerp(-13.2, 13.2, t), y = 7.4 - 4 * 1.7 * t * (1 - t) - 0.14;
        const c = (i + k) % 4 === 0 ? [0.4, 1.5, 1.35] : (i % 3 === 0 ? [1.6, 0.8, 0.4] : [1.7, 1.25, 0.6]);
        b.ball(x, y, z, 0.13, 0.15, 0.13, c, { seg: 5, g: 1.95 });
      }
    });

    // ---------------------------------------------------------------- sidewalk props
    const prop = {
      trash(b, x, z) {
        b.tube([x, 0.33, z], [x, 1.18, z], 0.34, 0.38, [0.2, 0.21, 0.23], { sides: 10, m: MAT.metal });
        for (const y of [0.6, 0.95]) b.tube([x, y, z], [x, y + 0.05, z], 0.395, 0.395, [0.13, 0.14, 0.16], { sides: 10 });
        b.tube([x, 1.18, z], [x, 1.24, z], 0.4, 0.38, [0.26, 0.26, 0.28], { sides: 10, m: MAT.metal });
        b.ball(x, 1.3, z, 0.15, 0.06, 0.15, [0.2, 0.2, 0.22], { seg: 5 });
        if (rnd() < 0.6) for (let k = 0; k < 3; k++) b.ball(x + (rnd() - 0.5) * 0.3, 1.3 + k * 0.05, z + (rnd() - 0.5) * 0.3, 0.2, 0.09, 0.17, [0.5 + rnd() * 0.3, 0.46, 0.38], { seg: 4 });
      },
      dumpster(b, x, z) {
        b.box(x, 1.0, z, 1.25, 1.2, 2.5, [0.07, 0.2, 0.15], { m: MAT.metal });
        b.box(x, 1.65, z - 0.6, 1.3, 0.1, 1.4, [0.05, 0.13, 0.1], { rot: [0.12, 0, 0], m: MAT.metal });
        b.box(x, 1.65, z + 0.7, 1.3, 0.1, 1.1, [0.05, 0.13, 0.1], { rot: [-0.55, 0, 0], m: MAT.metal });
        for (const dz of [-1.0, 1.0]) b.tube([x + 0.5, 0.33, z + dz], [x + 0.5, 0.45, z + dz], 0.13, 0.13, IRON, { sides: 6 });
        b.box(x, 0.8, z, 1.28, 0.12, 2.54, [0.28, 0.12, 0.08], { m: MAT.rust });
      },
      crates(b, x, z) {
        const n = 2 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const cx = x + (k % 2) * 0.1 + (rnd() - 0.5) * 0.4, cz = z + (k > 1 ? 0.5 : -0.45) + (rnd() - 0.5) * 0.2, cy = 0.33 + 0.4 + (k > 1 ? 0.8 : 0), ry = (rnd() - 0.5) * 0.5;
          b.box(cx, cy, cz, 0.8, 0.8, 0.8, V.mul(WOOD, 0.9 + rnd() * 0.5), { rot: [0, ry, 0], m: MAT.wood });
          b.box(cx, cy, cz, 0.84, 0.08, 0.84, [0.1, 0.07, 0.05], { rot: [0, ry, 0] });
          b.box(cx, cy - 0.28, cz, 0.84, 0.08, 0.84, [0.1, 0.07, 0.05], { rot: [0, ry, 0] });
          b.box(cx, cy + 0.28, cz, 0.84, 0.08, 0.84, [0.1, 0.07, 0.05], { rot: [0, ry, 0] });
        }
      },
      barrel(b, x, z, fire) {
        b.tube([x, 0.33, z], [x, 1.28, z], 0.36, 0.36, fire ? [0.22, 0.2, 0.2] : [0.18, 0.12, 0.09], { sides: 10, m: MAT.metal });
        for (const y of [0.45, 0.8, 1.15]) b.tube([x, y, z], [x, y + 0.05, z], 0.375, 0.375, IRON, { sides: 10, m: MAT.metal });
        if (fire) { b.ball(x, 1.27, z, 0.33, 0.04, 0.33, [1.7, 0.6, 0.15], { seg: 6, g: 1.9 }); dyn.fires.push([x, 1.3, z]); }
        else b.tube([x, 1.28, z], [x, 1.31, z], 0.34, 0.34, [0.1, 0.08, 0.07], { sides: 10 });
      },
      hydrant(b, x, z) {
        const R = [0.72, 0.1, 0.08];
        b.tube([x, 0.33, z], [x, 0.95, z], 0.17, 0.15, R, { sides: 8, m: MAT.metal });
        b.tube([x, 0.95, z], [x, 1.12, z], 0.19, 0.05, R, { sides: 8, m: MAT.metal });
        b.tube([x - 0.28, 0.72, z], [x + 0.28, 0.72, z], 0.075, 0.075, R, { sides: 6, m: MAT.metal });
        b.ball(x, 1.15, z, 0.07, 0.07, 0.07, [0.8, 0.7, 0.3], { seg: 4, m: MAT.brass });
        b.tube([x, 0.33, z], [x, 0.4, z], 0.23, 0.2, IRON, { sides: 8 });
      },
      news(b, x, z) {
        b.box(x, 1.4, z, 1.1, 2.1, 1.7, [0.12, 0.09, 0.07], { m: MAT.wood });
        b.box(x, 2.6, z, 1.5, 0.1, 2.0, [0.14, 0.05, 0.05], { rot: [0.0, 0, 0.1], m: MAT.stone });
        b.box(x - Math.sign(x) * 0.58, 1.5, z, 0.04, 1.0, 1.4, [1.3, 0.9, 0.4], { g: 1.4 });
        for (let k = 0; k < 4; k++) b.box(x - Math.sign(x) * 0.6, 1.2 + k * 0.22, z + (rnd() - 0.5) * 0.4, 0.03, 0.18, 0.5, [0.7 + rnd() * 0.3, 0.55 + rnd() * 0.3, 0.4], { m: MAT.cloth });
      },
      phone(b, x, z) {
        const R = [0.12, 0.06, 0.05];
        for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) b.box(x + dx, 1.35, z + dz, 0.09, 2.1, 0.09, R, { m: MAT.wood });
        b.box(x, 2.45, z, 1.2, 0.18, 1.2, R, { m: MAT.wood });
        b.box(x, 2.62, z, 0.8, 0.3, 0.8, [1.7, 1.05, 0.4], { g: 1.9 });
        for (const [px, pz, sx, sz] of [[0, -0.5, 0.9, 0.03], [0, 0.5, 0.9, 0.03], [-0.5, 0, 0.03, 0.9], [0.5, 0, 0.03, 0.9]]) b.box(x + px, 1.35, z + pz, sx, 1.8, sz, [0.8, 0.62, 0.3], { g: 0.55 });
        b.box(x, 1.5, z - 0.3, 0.3, 0.4, 0.12, [0.03, 0.03, 0.04], { m: MAT.metal });
      },
      bench(b, x, z) {
        for (let k = 0; k < 4; k++) b.box(x, 0.8 + k * 0.01, z - 0.7 + k * 0.45, 0.45, 0.06, 0.36, WOOD, { m: MAT.wood });
        for (let k = 0; k < 3; k++) b.box(x - Math.sign(x) * 0.32, 1.15 + k * 0.17, z, 0.05, 0.12, 1.6, WOOD, { m: MAT.wood });
        for (const dz of [-0.75, 0.75]) b.box(x, 0.58, z + dz, 0.45, 0.5, 0.07, IRON, { m: MAT.metal });
      },
      mail(b, x, z) {
        b.box(x, 1.0, z, 0.55, 1.2, 0.5, [0.1, 0.16, 0.45], { m: MAT.metal });
        b.ball(x, 1.62, z, 0.28, 0.2, 0.25, [0.1, 0.16, 0.45], { seg: 6, m: MAT.metal });
        b.box(x - Math.sign(x) * 0.28, 1.2, z, 0.03, 0.05, 0.3, [0.02, 0.02, 0.03]);
      },
      barber(b, x, z) {
        b.tube([x, 0.33, z], [x, 0.5, z], 0.16, 0.14, IRON, { sides: 8, m: MAT.metal });
        for (let k = 0; k < 8; k++) b.tube([x, 0.5 + k * 0.2, z], [x, 0.5 + (k + 1) * 0.2, z], 0.12, 0.12, k % 2 ? [0.85, 0.85, 0.85] : [0.75, 0.1, 0.1], { sides: 8, g: k % 2 ? 0 : 0.15 });
        b.ball(x, 2.2, z, 0.16, 0.16, 0.16, [1.5, 1.1, 0.5], { seg: 5, g: 1.9 });
      },
    };
    const propNames = ['trash', 'trash', 'crates', 'barrel', 'dumpster', 'hydrant', 'news', 'phone', 'bench', 'mail', 'barber'];
    for (const bd of game.buildings) {
      if (bd.court) continue;
      const n = 1 + Math.floor(rnd() * 2.2);
      for (let k = 0; k < n; k++) {
        const x = bd.side * (12.3 + rnd() * 0.9), z = bd.z + (rnd() - 0.5) * (bd.d - 3.5);
        const name = propNames[Math.floor(rnd() * propNames.length)], b = B[bi(z)];
        if (name === 'barrel') prop.barrel(b, x, z, rnd() < 0.3); else prop[name](b, x, z);
      }
    }

    // ---------------------------------------------------------------- road surface detail
    // Keep baked surface markings separate so a blast can remove floating patches.
    const marks = SL.map(() => []);
    const record = (kind,...args) => marks[bi(args[2])].push({kind,args});
    for (let k = 0; k < 70; k++) {                           // cracks
      let x = (rnd() - 0.5) * 21, z = (rnd() - 0.5) * 205, a = rnd() * PI * 2;
      const n = 3 + Math.floor(rnd() * 4);
      for (let s = 0; s < n; s++) {
        const len = 0.5 + rnd() * 0.9; a += (rnd() - 0.5) * 1.1;
        record('box', x + Math.cos(a) * len * 0.5, 0.022, z + Math.sin(a) * len * 0.5, len, 0.008, 0.05 + rnd() * 0.03, [0.008, 0.008, 0.014], { rot: [0, -a, 0] });
        if (rnd() < 0.2) record('box', x + Math.cos(a + 1.2) * 0.3, 0.022, z + Math.sin(a + 1.2) * 0.3, 0.6, 0.008, 0.04, [0.008, 0.008, 0.014], { rot: [0, -(a + 1.2), 0] });
        x += Math.cos(a) * len; z += Math.sin(a) * len;
      }
    }
    for (let k = 0; k < 20; k++) {                           // asphalt patches + oil stains
      const x = (rnd() - 0.5) * 20, z = (rnd() - 0.5) * 200;
      record('box', x, 0.014, z, 1.6 + rnd() * 2.2, 0.006, 1.2 + rnd() * 1.6, [0.05 + rnd() * 0.03, 0.05 + rnd() * 0.03, 0.065], { rot: [0, rnd() * PI, 0], m: MAT.dull });
      record('ball', (rnd() - 0.5) * 20, 0.02, z + (rnd() - 0.5) * 8, 0.5 + rnd() * 0.8, 0.004, 0.4 + rnd() * 0.6, [0.012, 0.012, 0.02], { seg: 8, m: MAT.glass });
    }
    for (const [x, z] of [[-5.5, -75], [4.2, -48], [-2.4, -18], [6.4, 8], [-6.2, 26], [2.6, 44], [-4.0, 62]]) {   // manholes with steam
      const b = B[bi(z)];
      b.tube([x, 0.0, z], [x, 0.045, z], 0.6, 0.6, [0.08, 0.08, 0.1], { sides: 16, m: MAT.metal });
      b.tube([x, 0.0, z], [x, 0.035, z], 0.68, 0.68, [0.03, 0.03, 0.04], { sides: 16 });
      b.box(x, 0.05, z, 1.0, 0.012, 0.07, [0.2, 0.2, 0.23], { m: MAT.metal });
      b.box(x, 0.05, z, 0.07, 0.012, 1.0, [0.2, 0.2, 0.23], { m: MAT.metal });
      b.ring(x, 0.052, z, 0.4, 0.016, [0.18, 0.18, 0.2], 'y', { segs: 12, sides: 4 });
      b.ball(x, 0.06, z, 0.05, 0.02, 0.05, [1.3, 0.8, 0.3], { seg: 4, g: 0.8 });
      dyn.manholes.push([x, z]);
    }
    for (let z = -98; z <= 98; z += 14) for (const sx of [-1, 1]) {   // gutter grates
      const b = B[bi(z)];
      b.box(sx * 11.55, 0.02, z, 0.45, 0.03, 1.1, [0.04, 0.04, 0.05], { m: MAT.metal });
      for (let k = 0; k < 4; k++) b.box(sx * 11.55, 0.04, z - 0.4 + k * 0.27, 0.4, 0.015, 0.03, [0.16, 0.16, 0.18], { m: MAT.metal });
    }
    for (let k = 0; k < 40; k++) {                           // litter / newspapers
      const onWalk = rnd() < 0.5, x = onWalk ? (rnd() < 0.5 ? -1 : 1) * (12.0 + rnd() * 1.6) : (rnd() - 0.5) * 22, z = (rnd() - 0.5) * 200;
      const y = onWalk ? 0.335 : 0.025, a = rnd() * PI * 2, w = 0.3, h = 0.22, c = Math.cos(a), s = Math.sin(a);
      const p = (u, v) => [x + u * c - v * s, y, z + u * s + v * c], b = B[bi(z)];
      b.quad(p(-w, -h), p(-w, h), p(w, h), p(w, -h), [0.74 + rnd() * 0.12, 0.7, 0.6], { m: MAT.cloth });
      b.quad(p(-w * 0.7, -h * 0.3), p(-w * 0.7, h * 0.5), p(w * 0.6, h * 0.5), p(w * 0.6, -h * 0.3), [0.12, 0.1, 0.1], { m: MAT.cloth });
    }

    // ---------------------------------------------------------------- finish static chunks
    const chunks = SL.map((s, i) => ({ meshes: B[i].finish(r), pos: [0, 5, (s[0] + s[1]) / 2], radius: (s[1] - s[0]) / 2 + 22 }));

    const markings = chunks.map(c => ({pos:c.pos, radius:c.radius, meshes:[]}));
    chunks.push(...markings);
    mgr.refreshMarkings = road => {
      markings.forEach((chunk,i) => {
        const batch = new V.MeshBatch();
        for (const {kind,args} of marks[i]) {
          const [x,,z,w,,depth] = args;
          const radius = Math.max(w,depth)*.5;
          if (road?.flooded && Math.abs(z)<9+radius) continue;
          if (road && [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]]
              .some(([dx,dz])=>Math.abs(road.height(x+dx,z+dz))>.001)) continue;
          batch[kind](...args);
        }
        chunk.meshes.forEach(m=>r.deleteBatchMesh(m));
        chunk.meshes=batch.finish(r);
      });
    };
    mgr.refreshMarkings(game.road);

    // ---------------------------------------------------------------- animated street parts
    function dynamic(r, t, cam) {
      const gl = r.gl, game = mgr.game, dim = game.lanternDimTimer > 0;
      for (const sl of game.streetLamps) {          // lamp bulbs (flicker during the lantern event; dark/sparking if shattered)
        if (Math.abs(sl.z - cam[2]) > 150) continue;
        if (sl.broken) {
          if (sl.sparkFlash > 0.06) {
            const sf = sl.sparkFlash;
            r.drawTRS('sphere', [sl.x, 5.15, sl.z], 0, [0.32, 0.38, 0.32], [0.75 * sf, 1.25 * sf, 2.2 * sf], 4);
          } else {
            r.drawTRS('sphere', [sl.x, 5.15, sl.z], 0, [0.22, 0.28, 0.22], [0.05, 0.05, 0.07], 0);
          }
          continue;
        }
        const f = dim ? 0.25 + 0.4 * Math.abs(Math.sin(t * 18 + sl.z)) : 1 + 0.04 * Math.sin(t * 5 + sl.z);
        r.drawTRS('sphere', [sl.x, 5.15, sl.z], 0, [0.5, 0.62, 0.5], [1.5 * f, 1.05 * f, 0.5 * f], 4);
      }
      gl.depthMask(false);
      for (const m of dyn.manholes) {               // rising steam puffs
        if (Math.abs(m[1] - cam[2]) > 110) continue;
        for (let k = 0; k < 6; k++) {
          const ph = (t * 0.32 + k / 6 + m[0] * 0.13) % 1, a = ph < 0.12 ? ph / 0.12 : 1;
          const sc = 0.5 + ph * 2.6;
          r.drawTRS('sphere', [m[0] + Math.sin(t * 0.9 + k * 2 + m[1]) * 0.35 * ph * 2, 0.25 + ph * 4.6, m[1] + Math.cos(t * 0.7 + k) * 0.3 * ph * 2], 0, [sc, sc * 0.85, sc], [0.62, 0.62, 0.7, 0.2 * (1 - ph) * a], 4);
        }
      }
      for (const f of dyn.fires) {                  // fire barrels
        if (Math.abs(f[2] - cam[2]) > 80) continue;
        const k = 1 + 0.2 * Math.sin(t * 19 + f[2]) + 0.12 * Math.sin(t * 31 + f[0]);
        r.drawTRS('cone', f.map((v, i) => (i === 1 ? v + 0.38 * k : v)), 0, [0.55, 1.0 * k, 0.55], [1.7, 0.6, 0.12, 0.85], 4);
        r.drawTRS('cone', f.map((v, i) => (i === 1 ? v + 0.24 : v)), 0, [0.3, 0.6 * k, 0.3], [1.9, 1.5, 0.7, 0.95], 4);
      }
      gl.depthMask(true);
    }

    return { chunks, dynamic };
  }

  V.StreetDetails = { build };
})();
