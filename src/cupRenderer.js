// Refined 三渲二 (Anime Cel-Shaded) Cup Scene Renderer
// Composites the real 3D WebGL Specialty Latte Cup Model (CupModel3D)
// with crisp 2D overlays: Start Ghost Silhouette, Steam, Virtual Pitcher Spout,
// Glossy Parabolic Milk Stream, Practice Guide & Minimal Contextual Gauges

import { CupModel3D } from './cupModel3D.js';

const INK = '#2E2018';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class CupRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cup3D = new CupModel3D();
    this.time = 0;
    this.pourVisual = 0;
    this.pitcherTilt = 0;
  }

  getLayout(width, height, isResult = false) {
    return { width, height, cx: width * 0.5, cy: isResult ? height * 0.41 : height * 0.52 };
  }

  // Exact 3D projection: normalized liquid coordinates [-1, 1] -> screen px
  cupToScreen(nx, ny) {
    return this.cup3D.projectLiquidPoint(nx, ny);
  }

  // Exact 3D raycast: screen px -> normalized liquid coordinates [-1, 1]
  screenToCup(sx, sy) {
    return this.cup3D.unprojectScreenToLiquid(sx, sy);
  }

  draw(fluidCanvas, state, dt = 0.016) {
    const canvas = this.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2) return null;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    this.time += dt;
    const targetPour = state.pouring ? clamp(state.flow, 0.25, 1) : 0;
    this.pourVisual += (targetPour - this.pourVisual) * (1 - Math.exp(-dt * 18));
    const targetPitch = state.pouring ? 1 : state.handDetected && !state.backOfHand ? 0.35 : 0;
    this.pitcherTilt += (targetPitch - this.pitcherTilt) * (1 - Math.exp(-dt * 12));

    const layout = this.getLayout(w, h, state.isResult);

    // 1. Warm Sunlit Anime Café Counter Background
    this.drawTableBackground(ctx, layout);

    // 2. Render Real 3D WebGL Coffee Cup + Handle + Saucer + Horizontal Gravity-Level Liquid!
    const sc = this.cup3D.render(w, h, dpr, fluidCanvas, state);
    if (!sc) return null;

    // Soft cast shadow on table beneath the 3D saucer
    this.drawTableSaucerShadow(ctx);

    // Composite the crisp 3D WebGL model directly onto the canvas
    ctx.drawImage(this.cup3D.canvas, 0, 0, w, h);

    // 3. Delicate Rising Anime Steam from the 3D coffee surface
    this.drawSteam(ctx, state);

    // 4. Practice Mode Soft Guide Path (projected onto the 3D horizontal liquid plane!)
    if (!state.isResult && state.guidePoints?.length > 1 && state.stage === 'art') {
      this.drawArtGuide(ctx, state.guidePoints, state.guideBead);
    }

    // 5. Start Ghost Silhouette (初始倒入位置虚影 projected directly onto the 3D tilted espresso!)
    if (!state.isResult && state.ghostAlpha > 0.01) {
      this.drawStartGhost(ctx, state);
    }

    // 6. Stage Transition Celebration Ring around the 3D cup
    if (!state.isResult && state.stageFlash > 0.01) {
      this.drawStagePulse(ctx, state.stageFlash);
    }

    // 7. Live Cel-Shaded Virtual Pitcher Spout & Glossy Parabolic Milk Stream
    if (!state.isResult && (state.showPitcher || this.pourVisual > 0.02)) {
      this.drawPitcherAndStream(ctx, state);
    }

    // 8. Minimal Contextual In-Canvas Gauges (anchored cleanly around the 3D saucer!)
    if (!state.isResult && !state.isDemo) {
      this.drawMinimalGauges(ctx, layout, sc, state);
    }

    return { layout, scene: sc };
  }

  drawTableBackground(ctx, layout) {
    const { width, height, cx, cy } = layout;
    const bg = ctx.createRadialGradient(cx * 0.72, cy * 0.55, 20, cx, cy, Math.max(width, height) * 0.85);
    bg.addColorStop(0, '#FBF6EE');
    bg.addColorStop(0.55, '#F3E9DC');
    bg.addColorStop(1, '#E7D8C5');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Warm sunlit café window light shaft
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#FFFDF8';
    ctx.beginPath();
    ctx.moveTo(-width * 0.1, 0);
    ctx.lineTo(width * 0.42, 0);
    ctx.lineTo(width * 0.14, height);
    ctx.lineTo(-width * 0.32, height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawTableSaucerShadow(ctx) {
    const center = this.cup3D.projectWorldPoint(0.16, -0.14, 0.20);
    const right = this.cup3D.projectWorldPoint(1.56, -0.14, 0.20);
    const bottom = this.cup3D.projectWorldPoint(0.16, -0.14, 1.60);
    const rx = Math.max(20, Math.abs(right.x - center.x));
    const ry = Math.max(20, Math.abs(bottom.y - center.y));

    ctx.save();
    ctx.fillStyle = 'rgba(116, 84, 58, 0.15)';
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSteam(ctx, state) {
    const c = this.cup3D.projectLiquidPoint(0, 0);
    const edge = this.cup3D.projectLiquidPoint(0.85, 0);
    const r = Math.max(24, Math.hypot(edge.x - c.x, edge.y - c.y));
    const t = this.time;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const phase = t * 0.72 + i * 2.15;
      const life = (phase % 3.2) / 3.2;
      const alpha = Math.sin(life * Math.PI) * (state.isResult ? 0.25 : 0.16);
      const baseX = c.x + (i - 1) * r * 0.32;
      const baseY = c.y - r * 0.1 - life * r * 0.52;
      ctx.strokeStyle = `rgba(255, 252, 245, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY + 18);
      ctx.bezierCurveTo(
        baseX - 8 + Math.sin(t * 1.8 + i) * 5,
        baseY + 6,
        baseX + 8 - Math.cos(t * 1.5 + i) * 5,
        baseY - 6,
        baseX + Math.sin(t * 1.2 + i) * 4,
        baseY - 18,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Start Ghost Silhouette projected right onto the 3D tilted espresso surface
  drawStartGhost(ctx, state) {
    const a = clamp(state.ghostAlpha, 0, 1);
    const t = this.time;
    const dropPt = this.cup3D.projectLiquidPoint(0.0, 0.0);
    const edgePt = this.cup3D.projectLiquidPoint(0.32, 0.0);
    const orbitR = clamp(Math.hypot(edgePt.x - dropPt.x, edgePt.y - dropPt.y), 18, 42);

    ctx.save();
    ctx.globalAlpha = a;

    const pulse = 1 + Math.sin(t * 3.4) * 0.08;
    ctx.strokeStyle = 'rgba(255, 249, 236, 0.86)';
    ctx.lineWidth = 1.7;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, orbitR * pulse, t * 1.1, t * 1.1 + Math.PI * 1.72);
    ctx.stroke();
    ctx.setLineDash([]);

    const headAng = t * 1.1 + Math.PI * 1.72;
    const hx = dropPt.x + Math.cos(headAng) * orbitR * pulse;
    const hy = dropPt.y + Math.sin(headAng) * orbitR * pulse;
    ctx.fillStyle = 'rgba(255, 249, 236, 0.94)';
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(headAng + Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-3.5, -3.5);
    ctx.lineTo(-3.5, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 246, 224, 0.25)';
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, 12 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 238, 0.95)';
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Translucent Cel-Shaded Ghost Pitcher Silhouette hovering above drop spot
    const bobX = Math.cos(t * 2.3) * orbitR * 0.48;
    const bobY = Math.sin(t * 2.3) * orbitR * 0.36;
    const spoutX = dropPt.x + bobX + 42;
    const spoutY = dropPt.y + bobY - 44;

    ctx.strokeStyle = 'rgba(255, 250, 240, 0.55)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(spoutX - 22, spoutY + 11);
    ctx.quadraticCurveTo(spoutX - 34, dropPt.y + bobY - 12, dropPt.x + bobX, dropPt.y + bobY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(spoutX, spoutY);
    ctx.rotate(-0.38);
    ctx.fillStyle = 'rgba(255, 252, 246, 0.26)';
    ctx.strokeStyle = 'rgba(255, 252, 246, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-24, 7);
    ctx.quadraticCurveTo(-7, -11, 15, -15);
    ctx.lineTo(30, -7);
    ctx.quadraticCurveTo(34, 11, 15, 19);
    ctx.lineTo(-9, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = '500 11.5px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 251, 244, 0.94)';
    ctx.fillText('初始高位注奶 · 画圈融合', dropPt.x, dropPt.y + orbitR + 18);
    ctx.restore();
  }

  drawArtGuide(ctx, guidePoints, bead) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = 'rgba(255, 250, 242, 0.44)';

    let penDown = false;
    for (let i = 0; i < guidePoints.length; i++) {
      const pt = guidePoints[i];
      if (!pt.pouring) {
        if (penDown) {
          ctx.stroke();
          penDown = false;
        }
        continue;
      }
      const sp = this.cup3D.projectLiquidPoint(pt.x, pt.y);
      if (!penDown) {
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        penDown = true;
      } else {
        ctx.lineTo(sp.x, sp.y);
      }
    }
    if (penDown) ctx.stroke();
    ctx.setLineDash([]);

    if (bead) {
      const bp = this.cup3D.projectLiquidPoint(bead.x, bead.y);
      ctx.fillStyle = 'rgba(255, 252, 245, 0.86)';
      ctx.strokeStyle = 'rgba(46, 32, 24, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStagePulse(ctx, flash) {
    const c = this.cup3D.projectWorldPoint(0, 0.9, 0);
    const edge = this.cup3D.projectWorldPoint(1.15, 0.9, 0);
    const baseR = Math.max(40, Math.hypot(edge.x - c.x, edge.y - c.y));
    ctx.save();
    const r = baseR * (0.94 + (1 - flash) * 0.24);
    ctx.strokeStyle = `rgba(242, 206, 126, ${(flash * 0.76).toFixed(3)})`;
    ctx.lineWidth = 3 * flash;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawPitcherAndStream(ctx, state) {
    const pt = this.cup3D.projectLiquidPoint(state.aimX, state.aimY);
    const height = clamp(state.height, 0, 1);

    const elev = 22 + height * 78;
    const backLift = state.backOfHand ? 26 : 0;
    const spoutX = pt.x + 28 + height * 20;
    const spoutY = pt.y - elev - backLift;

    ctx.save();

    // Target Reticle on 3D Coffee Surface
    const retR = 5.5 + height * 10;
    ctx.strokeStyle = state.pouring
      ? 'rgba(255, 252, 245, 0.78)'
      : state.backOfHand
        ? 'rgba(214, 95, 69, 0.55)'
        : 'rgba(255, 252, 245, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, retR, 0, Math.PI * 2);
    ctx.stroke();

    // Glossy Parabolic Milk Stream
    if (this.pourVisual > 0.03) {
      const lowFactor = 1 - height;
      const streamW = (2.8 + lowFactor * 5.6) * (0.55 + 0.45 * this.pourVisual);
      const tipX = spoutX - 18;
      const tipY = spoutY + 9;
      const ctrlX = lerp(tipX, pt.x, 0.55) - 6;
      const ctrlY = lerp(tipY, pt.y, 0.25);

      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(60, 34, 18, 0.22)';
      ctx.lineWidth = streamW + 3.2;
      ctx.beginPath();
      ctx.moveTo(tipX + 2, tipY + 3);
      ctx.quadraticCurveTo(ctrlX + 2, ctrlY + 3, pt.x + 2, pt.y + 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(46, 32, 24, 0.42)';
      ctx.lineWidth = streamW + 2.0;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, pt.x, pt.y);
      ctx.stroke();

      ctx.strokeStyle = '#FFFBF3';
      ctx.lineWidth = streamW;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, pt.x, pt.y);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.2, streamW * 0.34);
      ctx.beginPath();
      ctx.moveTo(tipX - 0.8, tipY - 0.5);
      ctx.quadraticCurveTo(ctrlX - 1.0, ctrlY, pt.x - 0.6, pt.y);
      ctx.stroke();

      ctx.fillStyle = lowFactor > 0.45 ? 'rgba(255, 253, 247, 0.85)' : 'rgba(245, 224, 194, 0.58)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, streamW * 0.95, streamW * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cel-Shaded Stainless Steel Virtual Pitcher Spout
    const scale = 0.86 + height * 0.22;
    const angle = -0.18 - this.pitcherTilt * 0.34 + (state.backOfHand ? 0.36 : 0);

    ctx.save();
    ctx.translate(spoutX, spoutY);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = state.backOfHand ? 0.52 : 0.94;

    ctx.fillStyle = 'rgba(46, 32, 24, 0.14)';
    ctx.beginPath();
    ctx.ellipse(16, 22, 24, 9, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-22, 6);
    ctx.quadraticCurveTo(-8, -8, 12, -16);
    ctx.lineTo(36, -12);
    ctx.quadraticCurveTo(44, 6, 30, 22);
    ctx.lineTo(6, 18);
    ctx.quadraticCurveTo(-8, 14, -22, 6);
    ctx.closePath();

    ctx.fillStyle = '#EEF2F5';
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#C9D3DC';
    ctx.fillRect(-24, 3, 74, 24);
    ctx.fillStyle = '#9BA8B4';
    ctx.fillRect(-24, 12, 74, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-14, 1);
    ctx.lineTo(28, -9);
    ctx.lineTo(32, -4);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();
    if (this.pourVisual > 0.08) {
      ctx.fillStyle = '#FFFDF7';
      ctx.beginPath();
      ctx.ellipse(-14, 5, 11, 4.2, -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  drawMinimalGauges(ctx, layout, sc, state) {
    const { width, height, cx } = layout;
    const saucerBottom = this.cup3D.projectWorldPoint(0, 0.0, 1.48);
    const saucerRight = this.cup3D.projectWorldPoint(1.52, 0.4, 0);

    // 1. Minimal Pitcher Height Gauge on right margin
    const gx = Math.min(width - 18, Math.max(width - 30, saucerRight.x + 14));
    const gh = clamp(height * 0.24, 110, 175);
    const gy0 = height * 0.5 - gh * 0.5;
    const gy1 = height * 0.5 + gh * 0.5;

    ctx.save();
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.14)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx, gy0);
    ctx.lineTo(gx, gy1);
    ctx.stroke();

    const zoneY0 = state.stage === 'art' ? gy0 + gh * 0.58 : gy0 + gh * 0.04;
    const zoneY1 = state.stage === 'art' ? gy1 - gh * 0.04 : gy0 + gh * 0.42;
    ctx.strokeStyle = state.stage === 'art' ? 'rgba(111, 155, 130, 0.65)' : 'rgba(201, 126, 66, 0.58)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gx, zoneY0);
    ctx.lineTo(gx, zoneY1);
    ctx.stroke();

    const dotY = lerp(gy1, gy0, clamp(state.height, 0, 1));
    ctx.fillStyle = state.pouring ? '#FFFDF8' : '#E7DCCF';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(gx, dotY, 6.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '500 10px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(46, 32, 24, 0.58)';
    ctx.fillText('高', gx, gy0 - 10);
    ctx.fillText('低', gx, gy1 + 16);

    // 2. Minimal Cup Tilt Indicator cleanly below the 3D saucer
    const arcY = clamp(saucerBottom.y + 26, height * 0.72, height - 92);
    const barW = Math.min(136, width * 0.36);
    const x0 = cx - barW * 0.5;
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.13)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x0, arcY);
    ctx.lineTo(x0 + barW, arcY);
    ctx.stroke();

    const idealX = cx + state.idealTiltX * (barW * 0.46);
    ctx.fillStyle = 'rgba(111, 155, 130, 0.58)';
    ctx.beginPath();
    ctx.arc(idealX, arcY, 5.5, 0, Math.PI * 2);
    ctx.fill();

    const curX = cx + clamp(state.tiltX, -1, 1) * (barW * 0.46);
    ctx.fillStyle = state.spillRisk > 0.25 ? '#D65F45' : '#FFFDF8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(curX, arcY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const deg = Math.round(sc.tiltMag * 38);
    const tiltLabel = state.stage === 'art' ? `随液面升高回正左手 · ${deg}°` : `左手微倾咖啡杯 · ${deg}°`;
    ctx.fillStyle = 'rgba(46, 32, 24, 0.56)';
    ctx.fillText(tiltLabel, cx, arcY + 17);
    ctx.restore();
  }

  exportSnapshot(fluidCanvas, fill = 0.96) {
    const out = document.createElement('canvas');
    const size = 900;
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    const layout = { width: size, height: size, cx: size * 0.5, cy: size * 0.5 };
    this.drawTableBackground(ctx, layout);
    const snap3D = new CupModel3D();
    snap3D.render(size, size, 1, fluidCanvas, { tiltX: 0, tiltY: 0, fill, spillRisk: 0, isResult: false });
    ctx.drawImage(snap3D.canvas, 0, 0, size, size);
    return out.toDataURL('image/png');
  }
}
