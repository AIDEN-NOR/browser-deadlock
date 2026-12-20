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

    // Typed hitmarker state (driven by game.notifyHit). Types: normal|crit|kill|melee|empowered
    this.hitMarker = { type: 'normal', t: 0, max: 0.14 };
    // Melee combo counter + window
    this.comboStep = 0;      // 0 none, 1..3
    this.comboTimer = 0;     // seconds remaining in window
    this.comboWindow = 1.1;
    // Empowered strike consumption flash
    this.empowerFlash = 0;
    this._prevEmpower = 0;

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
    this.hitMarker.type = 'normal'; this.hitMarker.t = 0;
    this.comboStep = 0; this.comboTimer = 0; this.empowerFlash = 0; this._prevEmpower = 0;
  }

  // Called by game.notifyHit(type). Drives typed reticle feedback.
  notifyHit(type) {
    const g = this.game;
    const map = { normal: 0.14, crit: 0.20, kill: 0.30, melee: 0.18, empowered: 0.26 };
    const max = map[type] || 0.14;
    // don't downgrade a stronger active marker within its early window
    if (this.hitMarker.t > 0 && this.hitMarker.max > max && this.hitMarker.t > this.hitMarker.max * 0.5) {
      // keep stronger
    } else {
      this.hitMarker.type = type; this.hitMarker.max = max;
    }
    this.hitMarker.t = Math.max(this.hitMarker.t, max);
    // legacy fields kept in sync (used elsewhere / fallback)
    if (g) { g.hitmarkerTimer = max; g.hitmarkerCrit = (type !== 'normal'); }
    if (type === 'kill') { this.addShake(0.12); }
    if (type === 'empowered' || type === 'melee') { this.addShake(0.10); }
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

    if(g.selectedHeroId==='ren') window.Ren.effect(g,'A');
    this.meleeCd = this.meleeMaxCd * (p.cdMult || 1);
    this.meleeSwing = 0.26;
    // Combo step advances within the window.
    this.comboStep = (this.comboTimer > 0) ? (this.comboStep % 3) + 1 : 1;
    this.comboTimer = this.comboWindow;
    const wasEmpowered = p.meleeEmpower > 0;
    // Cobb's empowered strikes play the heavy melee pose; others use the light chain.
    if (wasEmpowered && g.visuals?.notifyHeavyMelee) g.visuals.notifyHeavyMelee();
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

    // Empowered strike window (Cobb Q/E grant p.meleeEmpower): boosted close-range damage.
    const empowerMult = (p.meleeEmpower > 0) ? 1.7 : 1.0;
    if (p.meleeEmpower > 0) p.meleeEmpower = 0;
    const meleeDmg = Math.round(95 * (p.spiritMult || 1) * empowerMult);
    let hitAny = false;

    for (const c of g.creeps) {
      if (c.team !== -1 || c.hp <= 0) continue;
      const dist = Math.hypot(c.x - strikeX, c.z - strikeZ, (c.y||0)-p.y);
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

    // Slash ribbon tied to this swing (wide sea-teal if empowered).
    if (g.combatVfx) {
      const sx = p.x + fx * 1.6, sz = p.z + fz * 1.6;
      g.combatVfx.slash(sx, p.y + 1.0, sz, p.yaw, g.selectedHeroId, wasEmpowered);
    }
    if (g.destruction && typeof g.destruction.onMelee === 'function') {
      if (g.destruction.onMelee(p.x, p.y, p.z, p.yaw, 4.2, meleeDmg, g.selectedHeroId) > 0) hitAny = true;
    }
    if (wasEmpowered) { this.empowerFlash = 0.4; if (g.notifyHit) g.notifyHit('empowered'); }
    else if (hitAny && g.notifyHit) g.notifyHit('melee');
    if (hitAny) {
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
    // Typed hitmarker + combo + empower decay (all dt-driven, no stuck states).
    if (this.hitMarker.t > 0) this.hitMarker.t = Math.max(0, this.hitMarker.t - dt);
    if (this.comboTimer > 0) { this.comboTimer = Math.max(0, this.comboTimer - dt); if (this.comboTimer === 0) this.comboStep = 0; }
    this.empowerFlash = Math.max(0, this.empowerFlash - dt);
    // Detect empower consumption (drop to 0 while previously active) -> flash.
    if (this.game.player) {
      const emp = this.game.player.meleeEmpower || 0;
      if (this._prevEmpower > 0 && emp <= 0) this.empowerFlash = Math.max(this.empowerFlash, 0.35);
      this._prevEmpower = emp;
    }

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
    // Cobb empowered strike aura — glowing sea-teal sparks around the weapon socket / muzzle.
    const p = this.game.player;
    if (p && (p.meleeEmpower || 0) > 0 && this.game.selectedHeroId === 'cobb_the_drowning') {
      const mw = this.game.visuals?.getMuzzleWorld?.(0.4) || [p.x, p.y + 1.4, p.z];
      const pulse = 0.9 + 0.35 * Math.sin(this.shakeTime * 3.0);
      const s = 0.22 * pulse;
      r.drawTRS('sphere', mw, this.shakeTime, [s, s, s], [0.35, 1.0, 0.92, 0.85], 4);
      for (let i = 0; i < 6; i++) {
        const a = this.shakeTime * 2.4 + i * (Math.PI * 2 / 6);
        const rad = 0.34;
        r.drawTRS('box', [mw[0] + Math.cos(a) * rad, mw[1] + Math.sin(a * 1.3) * 0.2, mw[2] + Math.sin(a) * rad],
          a, [0.05, 0.05, 0.16], [0.4, 1.0, 0.9, 0.7], 4);
      }
    }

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

    // 2. Subtle red damage edge vignette (directional-ish arc when hp drops)
    if (this.damageFlash > 0) {
      const a = Math.min(0.35, this.damageFlash * 0.55);
      const grad = ctx.createRadialGradient(960, 540, 320, 960, 540, 1080);
      grad.addColorStop(0, 'rgba(220, 30, 30, 0)');
      grad.addColorStop(1, `rgba(220, 30, 30, ${a.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1920, 1080);
      // incoming-hit arc at the top of the reticle
      ctx.save(); ctx.globalAlpha = Math.min(1, this.damageFlash * 2.2);
      ctx.strokeStyle = 'rgba(255,70,55,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(960, 540, 56, -2.5, -0.64); ctx.stroke();
      ctx.restore();
    }

    // 3. Typed reticle hitmarker (normal/crit/kill/melee/empowered)
    this._drawHitmarker(ctx, 960, 540);
  }

  _drawHitmarker(ctx, cx, cy) {
    const hm = this.hitMarker;
    if (!hm || hm.t <= 0) return;
    const life = Math.max(0, hm.t / hm.max);           // 1 -> 0
    const a = Math.min(1, life * 1.6);
    const grow = (1 - life) * 8;
    ctx.save();
    ctx.lineCap = 'round';
    if (hm.type === 'crit' || hm.type === 'kill') {
      // amber-crimson double chevron flash
      const col = hm.type === 'kill' ? '#ff5a3c' : '#ffb24d';
      ctx.strokeStyle = col; ctx.globalAlpha = a;
      ctx.lineWidth = 3.2;
      for (const dir of [-1, 1]) {
        const off = 10 + grow;
        ctx.beginPath();
        ctx.moveTo(cx - 12 - grow, cy - dir * (8 + grow));
        ctx.lineTo(cx, cy - dir * (16 + grow));
        ctx.lineTo(cx + 12 + grow, cy - dir * (8 + grow));
        ctx.stroke();
      }
      if (hm.type === 'kill') {
        ctx.fillStyle = 'rgba(255,90,60,' + (a * 0.9).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(cx, cy, 5 + grow * 0.4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (hm.type === 'melee' || hm.type === 'empowered') {
      // heavy arc slash around the reticle
      const col = hm.type === 'empowered' ? '#5cffe0' : '#ffcf7a';
      ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = 4.5 + (hm.type === 'empowered' ? 2 : 0);
      const r = 30 + grow;
      ctx.beginPath(); ctx.arc(cx, cy, r, -2.3, 0.5); ctx.stroke();
      ctx.globalAlpha = a * 0.6; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r + 6, -2.0, 0.2); ctx.stroke();
    } else {
      // normal: tight ivory/gold expanding X ticks
      ctx.strokeStyle = '#fff2d6'; ctx.globalAlpha = a; ctx.lineWidth = 2.6;
      for (const [sx, sy] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * (6 + grow), cy + sy * (6 + grow));
        ctx.lineTo(cx + sx * (15 + grow), cy + sy * (15 + grow));
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,210,120,0.8)'; ctx.lineWidth = 1.4;
      for (const [sx, sy] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * (16 + grow), cy + sy * (16 + grow));
        ctx.lineTo(cx + sx * (20 + grow), cy + sy * (20 + grow));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Art-Deco combo badge + empowered status pill drawn in HUD logical space.
  renderHudBadges(ctx, g) {
    const p = g.player; if (!p) return;
    // Melee combo badge (below reticle)
    if (this.comboStep > 0 && this.comboTimer > 0) {
      const frac = this.comboTimer / this.comboWindow;
      const x = 960, y = 618;
      ctx.save(); ctx.translate(x, y);
      const col = this.comboStep >= 3 ? '#ffcf5a' : '#cfe8ff';
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = 'rgba(8,14,26,0.72)';
      ctx.beginPath(); ctx.moveTo(-46,-16); ctx.lineTo(38,-16); ctx.lineTo(46,0); ctx.lineTo(38,16); ctx.lineTo(-46,16); ctx.lineTo(-54,0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = col; ctx.font = '800 22px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('×' + this.comboStep, -18, 1);
      ctx.font = '800 13px Arial'; ctx.fillStyle = '#eaf3ff';
      ctx.fillText('СЕРИЯ', 16, 1);
      // window bar
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-44, 20, 88, 4);
      ctx.fillStyle = col; ctx.fillRect(-44, 20, 88 * Math.max(0, frac), 4);
      ctx.restore();
    }
    // Empowered strike pill (only while active or flashing) next to shield area
    const emp = p.meleeEmpower || 0;
    const showFlash = this.empowerFlash > 0;
    if (emp > 0 || showFlash) {
      const x = 960, y = 868;
      const pulse = 0.75 + 0.25 * Math.sin(this.shakeTime * 5.5);
      ctx.save(); ctx.translate(x, y);
      const col = showFlash && emp <= 0 ? '#ffffff' : '#5cffe0';
      ctx.globalAlpha = emp > 0 ? pulse : Math.min(1, this.empowerFlash * 3);
      ctx.fillStyle = 'rgba(6,26,24,0.78)';
      const w = 250, h = 34;
      ctx.beginPath(); ctx.moveTo(-w/2,-h/2); ctx.lineTo(w/2-12,-h/2); ctx.lineTo(w/2,-h/2+12); ctx.lineTo(w/2,h/2); ctx.lineTo(-w/2,h/2); ctx.lineTo(-w/2+12,h/2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = col; ctx.font = '800 18px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const label = showFlash && emp <= 0 ? '⚡ УСИЛЕННЫЙ УДАР!' : ('⚡ УСИЛЕННЫЙ УДАР · ' + emp.toFixed(1) + ' с');
      ctx.fillText(label, 0, 0);
      // shrinking gauge
      if (emp > 0) { ctx.fillStyle = 'rgba(92,255,224,0.9)'; ctx.fillRect(-w/2+6, h/2-4, (w-12) * Math.min(1, emp/3), 2.5); }
      ctx.restore();
    }
  }
}

window.CursedAppleCombatFeel = CursedAppleCombatFeel;
