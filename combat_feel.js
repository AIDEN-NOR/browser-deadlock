// combat_feel.js — Zero-Dependency Combat Feel, Headshots, Heavy Melee & Noir Weather for CursedApple3D
//
// Independent module layered cleanly over DeadlockGame & CursedApple3D:
// - 3D Noir Rain + Floating Occult Embers around the camera (pairs with Bloom post-processing)
// - Camera Shake & HUD Crit / Damage Vignette feedback
// - Headshot Critical Hit detection (x1.75 damage on creep visor / Guardian eye)
// - Heavy Melee Strike (RMB / X): forward lunge + 3D shockwave ring + guaranteed Soul Secure on kill
// - Synthesized Web Audio feedback for Headshot Crit and Heavy Melee impact

class CursedAppleCombatFeel {
  constructor(game, options = {}) {
    this.game = game;
    this.rainEnabled = options.rainEnabled ?? true;
    this.embersEnabled = options.embersEnabled ?? true;

    this.shakeAmp = 0;
    this.shakeTime = 0;
    this.critFlash = 0;
    this.damageFlash = 0;
    this.meleeCd = 0;
    this.meleeMaxCd = 1.25;
    this.meleeSwing = 0;
    this.lastPlayerHp = game.player ? game.player.hp : 750;

    // 3D shockwave rings expanding on melee strike / crit / slam
    this.shockwaves = [];

    // Pre-allocated 3D rain streaks and floating embers around camera
    this.rainDrops = [];
    for (let i = 0; i < 64; i++) {
      this.rainDrops.push({
        ox: (Math.random() - 0.5) * 30,
        oy: Math.random() * 18,
        oz: (Math.random() - 0.5) * 34,
        speed: 22 + Math.random() * 10,
        len: 0.75 + Math.random() * 0.45,
      });
    }

    this.embers = [];
    for (let i = 0; i < 34; i++) {
      this.embers.push({
        ox: (Math.random() - 0.5) * 28,
        oy: 0.4 + Math.random() * 10,
        oz: (Math.random() - 0.5) * 36,
        vy: 0.55 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        size: 0.08 + Math.random() * 0.08,
        warm: Math.random() > 0.3,
      });
    }
  }

  reset() {
    this.shakeAmp = 0;
    this.critFlash = 0;
    this.damageFlash = 0;
    this.meleeCd = 0;
    this.meleeSwing = 0;
    this.shockwaves.length = 0;
    this.lastPlayerHp = this.game.player ? this.game.player.hp : 750;
  }

  addShake(amount) {
    this.shakeAmp = Math.min(0.42, Math.max(this.shakeAmp, amount));
  }

  addShockwave(x, y, z, maxRadius, color, duration = 0.35) {
    this.shockwaves.push({ x, y, z, maxRadius, color, age: 0, maxAge: duration });
  }

  // Synthesize crisp headshot chime or heavy melee thud using game's existing AudioContext
  playCritSfx() {
    const a = this.game.audio;
    const dest = a && (a.master || a.masterGain);
    if (!a || !a.ctx || !dest) return;
    const ctx = a.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.09);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playMeleeSfx() {
    const a = this.game.audio;
    const dest = a && (a.master || a.masterGain);
    if (!a || !a.ctx || !dest) return;
    const ctx = a.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  // Check if a ray hit a creep's head visor or unshielded Guardian eye
  checkHeadshot(ray, hitKind, hitObj) {
    if (hitKind === 'creep' && hitObj) {
      const th = DeadlockGame.raySphere(
        ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz,
        hitObj.x, hitObj.y + 1.68*Math.cos((hitObj.fall || 0)*1.45) + .24*Math.abs(hitObj.fall || 0),
        hitObj.z - .83*hitObj.team*Math.sin((hitObj.fall || 0)*1.45), 0.44
      );
      return th !== null;
    }
    if (hitKind === 'guardian' && hitObj && !hitObj.shielded) {
      const th = DeadlockGame.raySphere(
        ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz,
        hitObj.x, hitObj.y + 3.45, hitObj.z - 1.15, 1.25
      );
      return th !== null;
    }
    return false;
  }

  onCritHit(x, y, z) {
    this.critFlash = 0.24;
    this.addShake(0.14);
    this.addShockwave(x, y, z, 1.8, [1.0, 0.85, 0.28], 0.24);
    this.game.addFloatingText(x, y + 0.6, z, 'КРИТ ×1.75!', '#ffe066', 1.25);
    this.playCritSfx();
  }

  // Heavy Melee Strike (RMB or X): lunge forward, damage & knockback, instant Soul Secure on kill!
  triggerMelee() {
    const g = this.game;
    const p = g.player;
    if (this.meleeCd > 0 || g.shopOpen || g.victory) return false;
    if (p.onZipline) return false;

    this.meleeCd = this.meleeMaxCd * (p.cdMult || 1);
    this.meleeSwing = 0.26;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);

    // Forward lunge impulse
    p.vx += fx * 12.5;
    p.vz += fz * 12.5;

    const strikeX = p.x + fx * 2.2;
    const strikeY = p.y + 1.15;
    const strikeZ = p.z + fz * 2.2;

    this.addShake(0.22);
    this.addShockwave(strikeX, p.y + 0.22, strikeZ, 4.4, [1.0, 0.62, 0.22], 0.32);
    g.spawnBurstParticles(strikeX, strikeY, strikeZ, [1.0, 0.66, 0.24], 16, 8.5, 0.2);
    this.playMeleeSfx();

    const meleeDmg = Math.round(95 * (p.spiritMult || 1));
    let hitAny = false;

    for (const c of g.creeps) {
      if (c.team !== -1 || c.hp <= 0) continue;
      const dist = Math.hypot(c.x - strikeX, c.z - strikeZ);
      if (dist <= 4.1) {
        hitAny = true;
        const willKill = c.hp <= meleeDmg;
        // Knockback enemy away from hero
        c.z += fz * 2.2;
        c.x = Math.max(-10.5, Math.min(10.5, c.x + fx * 1.6));

        if (willKill) {
          // Deadlock signature: Melee kill instantly secures full soul value (no enemy deny!)
          c.hp = 0;
          g.progress.train(1,20);
          g.progress.gain(c.sharpshooter ? 40 : 35);
          p.creepsKilled++;
          p.orbsSecured++;
          const bonusSouls = 110;
          p.souls += bonusSouls;
          p.totalSoulsEarned += bonusSouls;
          g.addFloatingText(c.x, c.y + 2.3, c.z, `БЛИЖНИЙ БОЙ! +${bonusSouls} ДУШ`, '#5ef2c8', 1.25);
          g.spawnBurstParticles(c.x, c.y + 1.2, c.z, [0.32, 0.96, 0.85], 18, 7.5, 0.22);
          if (p.lifesteal > 0) p.hp = Math.min(p.maxHp, p.hp + meleeDmg * p.lifesteal);
          this.critFlash = 0.22;
        } else {
          g.damageCreep(c, meleeDmg, true, '⚔');
        }
      }
    }

    if (g.guardian.alive && Math.hypot(g.guardian.x - strikeX, g.guardian.z - strikeZ) <= 5.6) {
      hitAny = true;
      g.damageGuardian(meleeDmg);
    }

    if (hitAny) {
      g.hitmarkerTimer = 0.2;
      g.hitmarkerCrit = true;
      this.addShake(0.28);
    }
    return true;
  }

  update(dt) {
    this.shakeTime += dt * 42;
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 1.15);
    this.critFlash = Math.max(0, this.critFlash - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.6);
    this.meleeCd = Math.max(0, this.meleeCd - dt);
    this.meleeSwing = Math.max(0, this.meleeSwing - dt);

    // Detect player HP loss for subtle red vignette flash
    if (this.game.player) {
      const hp = this.game.player.hp;
      if (hp < this.lastPlayerHp - 1) {
        this.damageFlash = Math.min(0.55, this.damageFlash + 0.25);
        this.addShake(0.12);
      }
      this.lastPlayerHp = hp;
    }

    // Update shockwave rings
    for (const sw of this.shockwaves) sw.age += dt;
    this.shockwaves = this.shockwaves.filter(sw => sw.age < sw.maxAge);

    // Update rain & embers
    for (const d of this.rainDrops) {
      d.oy -= d.speed * dt;
      d.ox -= 1.8 * dt;
      if (d.oy < 0) {
        d.oy = 15 + Math.random() * 5;
        d.ox = (Math.random() - 0.5) * 30;
        d.oz = (Math.random() - 0.5) * 34;
      }
    }

    for (const e of this.embers) {
      e.oy += e.vy * dt;
      e.phase += dt * 2.2;
      if (e.oy > 11.5) {
        e.oy = 0.3 + Math.random() * 1.2;
        e.ox = (Math.random() - 0.5) * 28;
        e.oz = (Math.random() - 0.5) * 36;
      }
    }
  }

  applyCameraShake(cam) {
    if (this.shakeAmp <= 0.002) return cam;
    const s = this.shakeAmp;
    const ox = Math.sin(this.shakeTime * 1.3) * s;
    const oy = Math.cos(this.shakeTime * 1.7) * s * 0.7;
    return {
      eye: [cam.eye[0] + ox, cam.eye[1] + oy, cam.eye[2]],
      target: [cam.target[0] + ox * 0.5, cam.target[1] + oy * 0.5, cam.target[2]],
    };
  }

  render3D(r) {
    const camX = r.camPos[0];
    const camZ = r.camPos[2];

    // 1. Expanding 3D Shockwave Rings
    for (const sw of this.shockwaves) {
      const t = sw.age / sw.maxAge;
      const rad = 0.4 + sw.maxRadius * (1 - Math.pow(1 - t, 3));
      const alpha = (1 - t) * 0.65;
      r.drawTRS(
        'cylinder',
        [sw.x, sw.y, sw.z],
        t * 2.0,
        [rad * 2, 0.14, rad * 2],
        [sw.color[0], sw.color[1], sw.color[2], alpha],
        4
      );
    }

    // 2. Atmospheric 3D Noir Rain Streaks around camera
    if (this.rainEnabled) {
      for (const d of this.rainDrops) {
        const x = camX + d.ox;
        const y = d.oy;
        const z = camZ + d.oz;
        r.drawTRS('box', [x, y, z], 0, [0.025, d.len, 0.025], [0.58, 0.72, 0.92, 0.24], 4, 0, 0.08);
      }
    }

    // 3. Floating Occult Amber/Teal Embers (catch Bloom nicely!)
    if (this.embersEnabled) {
      for (const e of this.embers) {
        const x = camX + e.ox + Math.sin(e.phase) * 0.55;
        const y = e.oy;
        const z = camZ + e.oz + Math.cos(e.phase * 0.8) * 0.55;
        const col = e.warm ? [1.0, 0.66, 0.22, 0.85] : [0.32, 0.94, 0.86, 0.75];
        r.drawTRS('box', [x, y, z], e.phase, [e.size, e.size, e.size], col, 4);
      }
    }
  }

  renderHudOverlay(ctx) {
    // 1. Subtle golden crit screen flash
    if (this.critFlash > 0) {
      const a = (this.critFlash / 0.24) * 0.16;
      const grad = ctx.createRadialGradient(960, 540, 260, 960, 540, 1050);
      grad.addColorStop(0, 'rgba(255, 220, 90, 0)');
      grad.addColorStop(1, `rgba(255, 195, 65, ${a.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1920, 1080);
    }

    // 2. Subtle red damage edge vignette
    if (this.damageFlash > 0) {
      const a = Math.min(0.35, this.damageFlash * 0.55);
      const grad = ctx.createRadialGradient(960, 540, 320, 960, 540, 1080);
      grad.addColorStop(0, 'rgba(220, 30, 30, 0)');
      grad.addColorStop(1, `rgba(220, 30, 30, ${a.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1920, 1080);
    }

    // 3. Compact Melee cooldown badge next to Q/E/R cards
    const bx = 1236, by = 928, bw = 104, bh = 108;
    const ready = this.meleeCd <= 0;
    ctx.save();
    ctx.fillStyle = 'rgba(12, 13, 22, 0.84)';
    ctx.strokeStyle = ready ? '#5ef2c8' : 'rgba(140, 150, 175, 0.35)';
    ctx.lineWidth = ready ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '800 15px "Segoe UI", sans-serif';
    ctx.fillStyle = ready ? '#5ef2c8' : '#8a92a8';
    ctx.fillText('[ПКМ / X]', bx + bw * 0.5, by + 26);

    ctx.font = '900 26px "Segoe UI", sans-serif';
    ctx.fillStyle = ready ? '#ffffff' : '#ffb84d';
    ctx.fillText(ready ? 'УДАР' : this.meleeCd.toFixed(1), bx + bw * 0.5, by + 64);

    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.fillStyle = '#c8d0e0';
    ctx.fillText('БЛИЖНИЙ БОЙ', bx + bw * 0.5, by + 92);
    ctx.restore();
  }
}

window.CursedAppleCombatFeel = CursedAppleCombatFeel;
