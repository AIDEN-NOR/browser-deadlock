// Blender exporter uses 5 mm signed coordinates and flat-shaded indexed quads.
(function (V) {
  'use strict';
  const [palette, groups] = V.avenueData;
  const courts = groups.filter(g => g[1]).map(([name,side,z]) => ({ name, side, z }));
  function build(renderer) {
    return groups.map(([name,side,z,encoded]) => {
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      const data = new DataView(bytes.buffer);
      const points = data.getUint16(0,true);
      const b = new V.MeshBatch();
      const p = new Float32Array(12);
      for (let i=2+points*6; i<bytes.length; i+=9) {
        const color = palette[bytes[i]];
        for (let j=0;j<4;j++) {
          const k = 2+6*data.getUint16(i+1+2*j,true);
          for (let t=0;t<3;t++) p[j*3+t]=data.getInt16(k+2*t,true)/200;
        }
        const ax=p[3]-p[0], ay=p[4]-p[1], az=p[5]-p[2];
        const bx=p[9]-p[0], by=p[10]-p[1], bz=p[11]-p[2];
        const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx;
        const len=Math.hypot(nx,ny,nz);
        if (!len) continue;
        b._room(4);
        const first=b._vc();
        for (let j=0;j<12;j+=3)
          b._v(p[j],p[j+1],p[j+2],nx/len,ny/len,nz/len,color,color[3],[color[4],color[5]]);
        b.idx.push(first,first+1,first+2,first,first+2,first+3);
      }
      return {name, meshes:b.finish(renderer), pos:side?[side*17,7,z]:[0,11,z*.84], radius:side?14:28};
    });
  }
  // Blind courts, never through lanes. Clamp to the jambs while inside so
  // walking into a wall cannot teleport the player back onto the avenue.
  function constrain(p) {
    if(V.Quarters?.constrain(p))return true;
    if (Math.abs(p.x)<=11.4) return false;
    for (const c of courts) {
      if (p.x*c.side<=0 || Math.abs(p.z-c.z)>6.8) continue;
      if (Math.abs(p.z-c.z)>4.8 && Math.abs(p.x)<12) return false;
      p.x=c.side*Math.min(21.65,Math.abs(p.x));
      p.z=c.z+Math.max(-4.8,Math.min(4.8,p.z-c.z));
      return true;
    }
    return false;
  }
  function clipCamera(p,eye) {
    if(V.Quarters?.clip(p,eye))return;
    if (Math.abs(p.x)<11.4 || Math.abs(eye[0])<11.4) return;
    const c=courts.find(c => p.x*c.side>0 && Math.abs(p.z-c.z)<=4.81);
    if (!c) return;
    // Shorten the boom along its original line at a courtyard wall.
    const dx=(eye[0]-p.x)*c.side, dz=eye[2]-p.z;
    let t=1;
    if (dx>0) t=Math.min(t,(22.14-Math.abs(p.x))/dx);
    if (dz) t=Math.min(t,(5.1-Math.sign(dz)*(p.z-c.z))/Math.abs(dz));
    eye[0]=p.x+c.side*dx*t;
    eye[2]=p.z+dz*t;
  }
  const openings=courts.concat(V.Quarters?.blocks||[]).sort((a,b)=>a.z-b.z);
  V.Avenue={build,courts,openings,constrain,clipCamera};
})(window.CAVisuals);
