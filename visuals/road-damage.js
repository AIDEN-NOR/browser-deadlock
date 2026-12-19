// Fixed 1/3 m height field. Even a fully destroyed avenue fits 16-bit indices.
class RoadDamage {
  static width = 73;
  static rows = 631;

  constructor(flooded=false) {
    this.flooded = flooded;
    if (flooded) { this.init(); this.dirty=true; }
    this.debris = [];
    this.mesh = null;
  }

  // The permanent grade is independent of the destructible pavement offsets.
  bed(x,z) {
    if (!this.flooded || Math.abs(x)>12 || Math.abs(z)>=9) return 0;
    const t=Math.min(1,(9-Math.abs(z))/6);
    return -t*t*(3-2*t);
  }

  // Rain reaches the outlet after collecting on the deck. Stored water
  // drains more slowly than the gutter fills during a downpour.
  updateRunoff(dt,rain) {
    const target=Math.max(0,Math.min(1,rain));
    if (this.runoff == null) this.runoff=target;
    const seconds=target>this.runoff ? 2.5 : 12;
    this.runoff+=(target-this.runoff)*(1-Math.exp(-dt/seconds));
  }

  wading(p) {
    if (!this.flooded || p.onZipline || p.onLadder) return 0;
    const depth=Math.min(-this.bed(p.x,p.z),-p.y);
    const t=Math.max(0,Math.min(1,(depth-.18)/.78));
    return t*t*(3-2*t);
  }

  dispose(r) {
    if (this.mesh) r.deleteBatchMesh(this.mesh);
    this.mesh = null;
  }

  init() {
    const w = RoadDamage.width, n = w * RoadDamage.rows;
    this.pos = new Float32Array(n*3);
    this.norm = new Float32Array(n*3);
    this.color = new Float32Array(n*4);
    this.mat = new Float32Array(n*2);
    for (let i=0; i<n; i++) {
      this.pos[3*i] = i%w/3-12;
      this.pos[3*i+2] = Math.floor(i/w)/3-105;
      this.norm[3*i+1] = 1;
    }
  }

  // Barycentric interpolation along the same diagonal used for the triangles.
  height(x,z) {
    if (!this.pos || Math.abs(x)>=12 || Math.abs(z)>=105) return 0;
    const w=RoadDamage.width, u=(x+12)*3, v=(z+105)*3;
    const i=Math.floor(v)*w+Math.floor(u), a=u%1, b=v%1;
    const h=k=>this.pos[3*k+1];
    return a+b<=1 ? h(i)*(1-a-b)+h(i+1)*a+h(i+w)*b :
      h(i+w+1)*(a+b-1)+h(i+1)*(1-b)+h(i+w)*(1-a);
  }

  broken(x,z) {
    if (!this.color || Math.abs(x)>=12 || Math.abs(z)>=105) return false;
    const i=Math.round((z+105)*3)*RoadDamage.width+Math.round((x+12)*3);
    return this.color[4*i+3]>.35;
  }

  // Material channel Y stores permanent scorch intensity, independent of trip hazards.
  stain(x,z,radius) {
    if (!(radius>0) || Math.abs(x)>=12 || z>66 || z< -88) return;
    if (!this.pos) this.init();
    const cx=(x+12)*3, cz=(z+105)*3, r=radius*3;
    for(let j=Math.ceil(cz-r);j<=cz+r;j++) {
      if(j<51 || j>513) continue;
      for(let k=Math.max(1,Math.ceil(cx-r));k<=Math.min(71,cx+r);k++){
        const d=Math.hypot(j-cz,k-cx)/r;
        if(d>=1 || Math.hypot(k/3-12,j/3-23)<5.5) continue;
        const i=2*(j*RoadDamage.width+k)+1;
        const strength=Math.min(1,(1-d)*3);
        if(this.mat[i]<strength){this.mat[i]=strength;this.dirty=true;}
      }
    }
  }

  scarred(x,z) {
    if(!this.mat || Math.abs(x)>=12 || Math.abs(z)>=105)return false;
    const i=Math.round((z+105)*3)*RoadDamage.width+Math.round((x+12)*3);
    return this.mat[2*i+1]>.3 || this.broken(x,z);
  }

  impact(x,z,radius,time,tint) {
    if (z>66 || z< -88 || Math.hypot(x,z+82)<5.5) return false;
    if (!this.pos) this.init();
    const w=RoadDamage.width;
    const cx=(x+12)*3, cz=(z+105)*3, reach=Math.ceil(radius*3.6)+2;
    const left=Math.max(1,Math.floor(cx)-reach), right=Math.min(w-2,Math.ceil(cx)+reach);
    const top=Math.max(1,Math.floor(cz)-reach);
    const bottom=Math.min(RoadDamage.rows-2,Math.ceil(cz)+reach);
    for (let j=top;j<=bottom;j++) for (let k=left;k<=right;k++) {
      const i=j*w+k, dx=k-cx, dz=j-cz, angle=Math.atan2(dz,dx);
      const d=Math.hypot(dx,dz)/(3*radius)*(1+.09*Math.sin(7*angle)+.06*Math.cos(11*angle));
      const wz=j/3-105;
      if (d>=1 || wz>=66 || Math.hypot(k/3-12,wz+82)<5.5) continue;
      const weight=Math.min(1,(1-d)*5);
      const rim=Math.max(0,1-Math.abs(d-.77)*6);
      const y=-.29*Math.max(0,1-d*d*1.9)+rim*(.06+Math.random()*.17);
      const old=this.pos[i*3+1];
      this.pos[i*3+1]=Math.max(-.33,Math.min(old<0?old:Infinity,Math.min(0,old)+y+weight*(Math.random()-.5)*.084));
      this.color.set(tint,i*4);
      this.color[i*4+3]=Math.max(this.color[i*4+3],weight);
      this.mat[i*2]=time;
    }
    for (let j=top;j<=bottom;j++) for (let k=left;k<=right;k++) {
      const i=j*w+k;
      const nx=(this.pos[3*(i-1)+1]-this.pos[3*(i+1)+1])*1.5;
      const nz=(this.pos[3*(i-w)+1]-this.pos[3*(i+w)+1])*1.5;
      const len=Math.hypot(nx,1,nz);
      this.norm.set([nx/len,1/len,nz/len],3*i);
    }
    this.dirty=true;
    this.debris=[];
    for (let i=0;i<32;i++) {
      const a=i*2.4, speed=1.6+Math.random()*3;
      this.debris.push({x,z,time,dx:Math.sin(a)*speed,dz:Math.cos(a)*speed,
        vy:3+Math.random()*6, size:.12+Math.random()*.38,a});
    }
    return true;
  }

  draw(r,time) {
    if (!this.pos) return false;
    if (this.dirty) {
      // Collapse intact strips into long quads. Rebuild only on successful casts.
      const indices=[], w=RoadDamage.width;
      const marked=i=>this.color[4*i+3] || this.mat[2*i+1];
      for (let j=0;j<RoadDamage.rows-1;j++) {
        let start=0;
        for (let k=1;k<w;k++) {
          const i=j*w+k;
          if (k<w-1 && !marked(i) && !marked(i+w) && !marked(i-1) && !marked(i+w-1)) continue;
          const a=j*w+start;
          indices.push(a,a+w,i,i,a+w,i+w);
          start=k;
        }
      }
      this.dispose(r);
      // Upload only vertices referenced by the damaged strips.
      const remap=new Map(), pos=[], norm=[], color=[], mat=[];
      for (let k=0;k<indices.length;k++) {
        const i=indices[k];
        if (!remap.has(i)) {
          remap.set(i,remap.size);
          const x=this.pos[3*i], z=this.pos[3*i+2];
          pos.push(x,this.pos[3*i+1]+this.bed(x,z),z);
          const ny=this.norm[3*i+1];
          norm.push(this.norm[3*i],ny,this.norm[3*i+2]+ny*1.5*(this.bed(x,z-1/3)-this.bed(x,z+1/3)));
          color.push(this.color[4*i],this.color[4*i+1],this.color[4*i+2],this.color[4*i+3]);
          mat.push(this.mat[2*i],this.mat[2*i+1]);
        }
        indices[k]=remap.get(i);
      }
      this.mesh=r.createBatchMesh(pos,norm,color,mat,indices);
      this.dirty=false;
    }
    r.drawBatchMesh(this.mesh,null,[.16,.16,.20,1],2);
    for (const b of this.debris) {
      const t=time-b.time, y=.12+t*(b.vy-8*t);
      const x=b.x+b.dx*t,z=b.z+b.dz*t;
      if (y<this.height(x,z) || Math.abs(x)>11.9) continue;
      r.drawTRS('sphere',[x,y,z],b.a+t*5,[b.size*.42,b.size*.105,b.size*.27],[.16,.14,.15],0,t*8,b.a);
    }
    if (this.debris.length && time-this.debris[0].time>1.3) this.debris=[];
    return true;
  }
}
