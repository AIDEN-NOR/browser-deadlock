// visuals/elites/elite-hud.js — Art-Deco elite UI: floating bars, role glyphs, sub-indicators,
// wave announcement. 1920x1080 logical space, RU text, never over the crosshair.
(function () {
  'use strict';
  const V = (window.CAVisuals = window.CAVisuals || {});
  const clamp = (x,a,b) => x<a?a:x>b?b:x;
  const IVORY='#fff4db', RED='#ff7966', TEAL='#68f3cf';
  function glyph(ctx, role, x, y, s, col) {
    ctx.save(); ctx.translate(x,y); ctx.strokeStyle=col; ctx.fillStyle=col; ctx.lineWidth=2;
    if (role==='shield'){ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(s,-s*0.4);ctx.lineTo(s*0.7,s*0.7);ctx.lineTo(0,s);ctx.lineTo(-s*0.7,s*0.7);ctx.lineTo(-s,-s*0.4);ctx.closePath();ctx.stroke();}
    else if (role==='rotary'){for(let i=0;i<6;i++){const a=i/6*Math.PI*2;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(Math.cos(a)*s,Math.sin(a)*s);ctx.stroke();}ctx.beginPath();ctx.arc(0,0,s*0.28,0,Math.PI*2);ctx.fill();}
    else if (role==='medic'){ctx.fillRect(-s*0.28,-s,s*0.56,s*2);ctx.fillRect(-s,-s*0.28,s*2,s*0.56);}
    else if (role==='artillery'){ctx.beginPath();ctx.moveTo(-s,s);ctx.lineTo(s,s);ctx.lineTo(0,-s);ctx.closePath();ctx.stroke();}
    ctx.restore();
  }
  const EliteHUD = {
    announce(eliteList) {
      const cls = eliteList[0] && eliteList[0].elite; if (!cls) return;
      const def = window.CA.EliteConfig.CLASSES[cls];
      this._banner = { label:'ЭЛИТА: '+def.label, sub: def.role, color:'#ffd47c', age:0, maxAge:3.6 };
    },
    draw(ctx, game, cam) {
      const creeps = game.creeps; if (!creeps) return;
      for (const c of creeps) {
        if (!c.elite || c.hp<=0) continue;
        const sp = game.worldToScreen ? game.worldToScreen(c.x,(c.y||0)+(c.elite==='siege'?2.6:2.3),c.z,cam) : null;
        if (!sp || sp.z<=0) continue;
        const dist = Math.hypot(c.x-game.player.x, c.z-game.player.z);
        if (dist>46) continue;
        const w=92, x=sp.x-w/2, y=sp.y;
        const def=window.CA.EliteConfig.CLASSES[c.elite];
        const col=c.team===1?TEAL:RED;
        ctx.save();
        ctx.fillStyle='rgba(9,13,22,0.82)'; ctx.strokeStyle=col; ctx.lineWidth=2;
        ctx.beginPath(); ctx.moveTo(x-4,y-4); ctx.lineTo(x+w+4,y-4); ctx.lineTo(x+w+8,y); ctx.lineTo(x+w+4,y+16); ctx.lineTo(x-4,y+16); ctx.lineTo(x-8,y); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle='rgba(255,255,255,0.12)'; ctx.fillRect(x,y,w,5);
        ctx.fillStyle=col; ctx.fillRect(x,y,w*clamp(c.hp/c.maxHp,0,1),5);
        glyph(ctx,def.icon,x-16,y+5,7,col);
        ctx.fillStyle=IVORY; ctx.font='800 10px "Segoe UI", sans-serif'; ctx.textAlign='left'; ctx.textBaseline='middle';
        ctx.fillText(def.label,x+2,y+14);
        const es=c.eState||{};
        if (c.elite==='bastion'&&es.shieldMax){ctx.fillStyle='rgba(120,200,255,0.25)';ctx.fillRect(x,y+7,w,3);ctx.fillStyle='#7cc8ff';ctx.fillRect(x,y+7,w*clamp(es.shield/es.shieldMax,0,1),3);}
        else if (c.elite==='reaper'){ctx.fillStyle='rgba(255,140,60,0.25)';ctx.fillRect(x,y+7,w,3);ctx.fillStyle=es.overheated>0?'#ff5030':'#ff9a40';ctx.fillRect(x,y+7,w*clamp(es.heat||0,0,1),3);}
        else if (c.elite==='surgeon'){ctx.fillStyle='rgba(104,243,207,0.25)';ctx.fillRect(x,y+7,w,3);ctx.fillStyle=TEAL;ctx.fillRect(x,y+7,w*clamp((es.healRes||0)/(def.healResource||1),0,1),3);}
        ctx.restore();
      }
      const bn=this._banner;
      if (bn) {
        bn.age+=game._frameDt||0.016;
        if (bn.age<bn.maxAge) {
          const t=bn.age/bn.maxAge;
          const a=Math.min(1,t*4)*(1-clamp((t-0.75)/0.25,0,1));
          ctx.save(); ctx.globalAlpha=a; ctx.textAlign='center';
          const cw=460,cx=960,cy=150;
          ctx.fillStyle='rgba(9,13,22,0.86)'; ctx.strokeStyle=bn.color; ctx.lineWidth=2;
          ctx.beginPath(); ctx.moveTo(cx-cw/2,cy-16); ctx.lineTo(cx+cw/2-16,cy-16); ctx.lineTo(cx+cw/2,cy); ctx.lineTo(cx+cw/2,cy+16); ctx.lineTo(cx-cw/2,cy+16); ctx.lineTo(cx-cw/2+16,cy); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle=bn.color; ctx.font='900 20px "Georgia", serif'; ctx.textBaseline='middle';
          ctx.fillText(bn.label,cx,cy-1);
          ctx.fillStyle=IVORY; ctx.font='600 13px "Segoe UI", sans-serif';
          ctx.fillText(bn.sub,cx,cy+13);
          ctx.restore();
        } else this._banner=null;
      }
    },
    reset(){ this._banner=null; },
  };
  V.EliteHUD = EliteHUD;
})();
