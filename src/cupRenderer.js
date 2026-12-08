// Refined 三渲二 (Anime Cel-Shaded) 3D-Projected Coffee Cup, Milk Stream,
// Virtual Pitcher Spout, Start Ghost Silhouette & Minimal Contextual Visuals

const INK = '#2E2018';
const INK_SOFT = 'rgba(46, 32, 24, 0.32)';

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
    this.time = 0;
    this.pourVisual = 0; // smooth 0..1 milk stream opacity/thickness
    this.pitcherTilt = 0; // smooth 0..1 spout pitch
    this.spillDrops = [];
  }

  getLayout(width, height, isResult = false) {
    const minDim = Math.min(width, height);
    const outerR = clamp(minDim * (width > height ? 0.31 : 0.37), 96, 210);
    const cx = width * 0.5;
    const cy = isResult ? height * 0.41 : height * 0.52;
    const innerR = outerR * 0.84;
    return { width, height, cx, cy, outerR, innerR };
  }

  // Convert normalized cup liquid coordinates [-1, 1] (+y = upward) to screen px
  cupToScreen(nx, ny, layout, liquidCenter, liquidR) {
    return {
      x: liquidCenter.x + nx * liquidR * 0.92,
      y: liquidCenter.y - ny * liquidR * 0.92,
    };
  }

  // Convert screen px to normalized cup liquid coordinates [-1, 1]
  screenToCup(sx, sy, layout, tiltX = 0, tiltY = 0, fill = 0.35) {
    const geom = this.computeLiquidGeometry(layout, tiltX, tiltY, fill);
    const nx = (sx - geom.lx) / Math.max(1, geom.lr * 0.92);
    const ny = -(sy - geom.ly) / Math.max(1, geom.lr * 0.92);
    const r = Math.hypot(nx, ny);
    if (r > 0.94) {
      return { x: (nx / r) * 0.94, y: (ny / r) * 0.94 };
    }
    return { x: nx, y: ny };
  }

  computeLiquidGeometry(layout, tiltX, tiltY, fill) {
    const { cx, cy, innerR } = layout;
    // As cup fills from 0.30 -> 1.00, liquid surface rises closer to rim and appears larger
    const fillNorm = clamp((fill - 0.28) / 0.72, 0, 1);
    const lr = innerR * (0.74 + 0.235 * fillNorm);
    const tiltMag = Math.hypot(tiltX, tiltY);
    const maxShift = Math.max(0, innerR - lr + innerR * 0.045);
    const shift = Math.min(maxShift, innerR * 0.26 * Math.min(1, tiltMag));
    const dx = tiltMag > 0.001 ? (tiltX / tiltMag) * shift : 0;
    const dy = tiltMag > 0.001 ? (tiltY / tiltMag) * shift : 0;
    return {
      lx: cx + dx,
      ly: cy + dy,
      lr,
      fillNorm,
      tiltMag,
      edgeProximity: clamp((shift + lr) / innerR, 0, 1.25),
    };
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
    const geom = this.computeLiquidGeometry(layout, state.tiltX, state.tiltY, state.fill);

    // 1. Warm Sunlit Anime Café Counter Background
    this.drawTableBackground(ctx, layout);

    // 2. Saucer & Tilt-Reactive Cast Shadow
    this.drawSaucer(ctx, layout, state);

    // 3. Spill Droplets on Saucer (if over-tilted when full)
    this.updateAndDrawSpills(ctx, layout, state, dt);

    // 4. Ceramic Cup Body, Handle & Inner Wall
    this.drawCupOuter(ctx, layout, state);

    // 5. Crisp High-Res WebGL Cel-Shaded Coffee Liquid inside Perspective Cup
    this.drawLiquidSurface(ctx, layout, geom, fluidCanvas, state);

    // 6. Cup Rim Outline & Specular Ceramic Glaze
    this.drawCupRim(ctx, layout, state, geom);

    // 7. Delicate Rising Anime Steam
    this.drawSteam(ctx, layout, state);

    // 8. Practice Mode Soft Guide Path (during Art stage)
    if (!state.isResult && state.guidePoints?.length > 1 && state.stage === 'art') {
      this.drawArtGuide(ctx, layout, geom, state.guidePoints, state.guideBead);
    }

    // 9. Start Ghost Silhouette (虚影 showing initial pouring location & circular fusion!)
    if (!state.isResult && state.ghostAlpha > 0.01) {
      this.drawStartGhost(ctx, layout, geom, state);
    }

    // 10. Subtle Stage Transition Celebration Shimmer
    if (!state.isResult && state.stageFlash > 0.01) {
      this.drawStagePulse(ctx, layout, state.stageFlash);
    }

    // 11. Live Cel-Shaded Virtual Pitcher Spout & Parabolic Milk Stream
    if (!state.isResult && (state.showPitcher || this.pourVisual > 0.02)) {
      this.drawPitcherAndStream(ctx, layout, geom, state);
    }

    // 12. Minimal Contextual In-Canvas Gauges (Tilt Arc & Pitcher Height)
    if (!state.isResult && !state.isDemo) {
      this.drawMinimalGauges(ctx, layout, state);
    }

    return { layout, geom };
  }

  drawTableBackground(ctx, layout) {
    const { width, height, cx, cy } = layout;
    // Warm sunlit cream-linen gradient
    const bg = ctx.createRadialGradient(cx * 0.72, cy * 0.55, 20, cx, cy, Math.max(width, height) * 0.85);
    bg.addColorStop(0, '#FBF6EE');
    bg.addColorStop(0.55, '#F3E9DC');
    bg.addColorStop(1, '#E7D8C5');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle sunlit diagonal café window light band (anime atmosphere!)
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

  drawSaucer(ctx, layout, state) {
    const { cx, cy, outerR } = layout;
    const saucerRx = outerR * 1.24;
    const saucerRy = outerR * 1.18;
    // Shadow shifts subtly with left-hand phone tilt
    const shX = cx + outerR * 0.12 - state.tiltX * outerR * 0.08;
    const shY = cy + outerR * 0.15 - state.tiltY * outerR * 0.08;

    // Soft cel-shaded table cast shadow
    ctx.save();
    ctx.fillStyle = 'rgba(116, 86, 62, 0.16)';
    ctx.beginPath();
    ctx.ellipse(shX, shY, saucerRx * 1.02, saucerRy * 1.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Saucer base porcelain
    ctx.fillStyle = '#FDF9F2';
    ctx.beginPath();
    ctx.ellipse(cx, cy, saucerRx, saucerRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Saucer cel-shaded crescent shadow (bottom-right)
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#EDE4D7';
    ctx.beginPath();
    ctx.ellipse(cx + outerR * 0.24, cy + outerR * 0.24, saucerRx * 0.96, saucerRy * 0.94, 0, 0, Math.PI * 2);
    ctx.fill();
    // Top-left sunlit rim highlight
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx - outerR * 0.68, cy - outerR * 0.66, outerR * 0.42, outerR * 0.2, -0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Inner recessed saucer ring
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.13)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, outerR * 1.06, outerR * 1.02, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp anime ink outline
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, saucerRx, saucerRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  updateAndDrawSpills(ctx, layout, state, dt) {
    const { cx, cy, outerR } = layout;
    if (state.spill > 0.08 && Math.random() < state.spill * 0.35 && this.spillDrops.length < 18) {
      const mag = Math.hypot(state.tiltX, state.tiltY) || 1;
      const ang = Math.atan2(state.tiltY / mag, state.tiltX / mag) + (Math.random() - 0.5) * 0.45;
      this.spillDrops.push({
        ang,
        dist: outerR * 1.02,
        targetDist: outerR * (1.08 + Math.random() * 0.14),
        r: 4 + Math.random() * 5.5,
        alpha: 0.85,
      });
    }
    if (state.fill < 0.34 && this.spillDrops.length > 0 && state.stage === 'ready') {
      this.spillDrops.length = 0;
    }

    ctx.save();
    for (const d of this.spillDrops) {
      d.dist = lerp(d.dist, d.targetDist, 1 - Math.exp(-dt * 6));
      const x = cx + Math.cos(d.ang) * d.dist;
      const y = cy + Math.sin(d.ang) * d.dist;
      ctx.fillStyle = `rgba(148, 86, 44, ${d.alpha})`;
      ctx.beginPath();
      ctx.ellipse(x, y, d.r * 1.25, d.r * 0.82, d.ang, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(46, 32, 24, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCupOuter(ctx, layout, state) {
    const { cx, cy, outerR, innerR } = layout;
    // Slight 3D parallax offset of cup shadow when tilted
    const cupShX = cx + outerR * 0.08 - state.tiltX * outerR * 0.07;
    const cupShY = cy + outerR * 0.09 - state.tiltY * outerR * 0.07;

    // Cup shadow on saucer
    ctx.save();
    ctx.fillStyle = 'rgba(84, 60, 42, 0.18)';
    ctx.beginPath();
    ctx.arc(cupShX, cupShY, outerR * 1.01, 0, Math.PI * 2);
    ctx.fill();

    // Ceramic Handle on the left-hand side (left hand holds cup handle / base!)
    // Placed at bottom-left / left-side for classic café presentation
    const handleAngle = Math.PI * 0.96 + state.tiltY * 0.08;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(handleAngle);
    const hw = outerR * 0.25;
    const hh = outerR * 0.14;
    const hx = outerR * 0.95;

    // Handle cast shadow
    ctx.fillStyle = 'rgba(84, 60, 42, 0.16)';
    ctx.beginPath();
    ctx.roundRect(hx - 4, -hh * 0.55 + 5, hw + 4, hh * 1.15, hh * 0.55);
    ctx.fill();

    // Handle ceramic body
    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.roundRect(hx - 6, -hh * 0.62, hw + 6, hh * 1.24, hh * 0.62);
    ctx.fill();
    // Handle lower cel shade
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#E6DDD0';
    ctx.fillRect(hx - 6, hh * 0.1, hw + 8, hh * 0.8);
    ctx.restore();
    ctx.stroke();
    ctx.restore();

    // Cup Outer Rim Body (Warm Ivory Porcelain)
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Outer ceramic cel-shading ring
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.fillStyle = '#EAE1D4';
    ctx.beginPath();
    ctx.arc(cx + outerR * 0.34, cy + outerR * 0.34, outerR * 0.96, 0, Math.PI * 2);
    ctx.fill();
    // Glossy white ceramic rim specular
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx - outerR * 0.48, cy - outerR * 0.52, outerR * 0.34, outerR * 0.12, -0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Deep Inner Ceramic Wall (exposed when cup is low or tilted!)
    const wallGrad = ctx.createRadialGradient(
      cx - innerR * 0.28 + state.tiltX * innerR * 0.18,
      cy - innerR * 0.28 + state.tiltY * innerR * 0.18,
      innerR * 0.1,
      cx,
      cy,
      innerR,
    );
    wallGrad.addColorStop(0, '#DFD4C4');
    wallGrad.addColorStop(0.68, '#EFE7DB');
    wallGrad.addColorStop(1, '#F8F3EB');
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fill();

    // Soft cel shadow band inside inner wall on top-left (cup depth illusion!)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(130, 106, 84, 0.22)';
    ctx.lineWidth = outerR * 0.08;
    ctx.beginPath();
    ctx.arc(cx + outerR * 0.05, cy + outerR * 0.05, innerR * 0.99, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  drawLiquidSurface(ctx, layout, geom, fluidCanvas, state) {
    const { cx, cy, innerR } = layout;
    const { lx, ly, lr } = geom;

    ctx.save();
    // Clip strictly to inner cup opening so tilting never bleeds outside ceramic wall
    ctx.beginPath();
    ctx.arc(cx, cy, innerR - 0.5, 0, Math.PI * 2);
    ctx.clip();

    // Liquid circle clip (shifted by tilt & scaled by fill height)
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.clip();

    // Crisp, anti-aliased WebGL liquid canvas
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const d = lr * 2.02;
    ctx.drawImage(fluidCanvas, lx - d * 0.5, ly - d * 0.5, d, d);

    // Subtle warm coffee-stained meniscus line where liquid touches inner ceramic wall
    ctx.strokeStyle = 'rgba(92, 48, 22, 0.22)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(lx, ly, lr - 0.8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  drawCupRim(ctx, layout, state, geom) {
    const { cx, cy, outerR, innerR } = layout;
    ctx.save();

    // Subtle inner lip line
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();

    // Main outer ceramic anime ink outline
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // Overflow terracotta warning glow along the tilted rim if about to spill!
    if (state.spillRisk > 0.15) {
      const mag = Math.hypot(state.tiltX, state.tiltY) || 1;
      const ang = Math.atan2(state.tiltY / mag, state.tiltX / mag);
      ctx.strokeStyle = `rgba(214, 95, 69, ${clamp(state.spillRisk * 0.85, 0, 0.85)})`;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + 4, ang - 0.65, ang + 0.65);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSteam(ctx, layout, state) {
    const { cx, cy, innerR } = layout;
    const t = this.time;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const phase = t * 0.72 + i * 2.15;
      const life = (phase % 3.2) / 3.2;
      const alpha = Math.sin(life * Math.PI) * (state.isResult ? 0.26 : 0.16);
      const baseX = cx + (i - 1) * innerR * 0.34;
      const baseY = cy - innerR * 0.15 - life * innerR * 0.55;
      ctx.strokeStyle = `rgba(255, 252, 245, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY + 22);
      ctx.bezierCurveTo(
        baseX - 10 + Math.sin(t * 1.8 + i) * 6,
        baseY + 8,
        baseX + 10 - Math.cos(t * 1.5 + i) * 6,
        baseY - 8,
        baseX + Math.sin(t * 1.2 + i) * 5,
        baseY - 22,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Start Ghost Silhouette (虚影 showing initial milk pour drop zone & circular fusion motion!)
  drawStartGhost(ctx, layout, geom, state) {
    const a = clamp(state.ghostAlpha, 0, 1);
    const t = this.time;
    const dropPt = this.cupToScreen(0.06, 0.04, layout, { x: geom.lx, y: geom.ly }, geom.lr);
    const orbitR = geom.lr * 0.24;

    ctx.save();
    ctx.globalAlpha = a;

    // 1. Soft pulsing target spot & circular fusion swirl arrows on espresso surface
    const pulse = 1 + Math.sin(t * 3.4) * 0.08;
    ctx.strokeStyle = 'rgba(255, 249, 236, 0.82)';
    ctx.lineWidth = 1.7;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, orbitR * pulse, t * 1.1, t * 1.1 + Math.PI * 1.72);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small directional arrowhead on the fusion circle
    const headAng = t * 1.1 + Math.PI * 1.72;
    const hx = dropPt.x + Math.cos(headAng) * orbitR * pulse;
    const hy = dropPt.y + Math.sin(headAng) * orbitR * pulse;
    ctx.fillStyle = 'rgba(255, 249, 236, 0.9)';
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

    // Inner glowing bullseye dot
    ctx.fillStyle = 'rgba(255, 246, 224, 0.24)';
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, 13 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 238, 0.92)';
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // 2. Translucent Cel-Shaded Ghost Pitcher Silhouette hovering above the initial drop zone!
    const bobX = Math.cos(t * 2.3) * orbitR * 0.52;
    const bobY = Math.sin(t * 2.3) * orbitR * 0.42;
    const spoutX = dropPt.x + bobX + 44;
    const spoutY = dropPt.y + bobY - 46;

    // Ghost dotted milk stream connecting ghost spout to espresso drop point
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.52)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(spoutX - 24, spoutY + 12);
    ctx.quadraticCurveTo(spoutX - 36, dropPt.y + bobY - 12, dropPt.x + bobX, dropPt.y + bobY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Translucent ghost pitcher silhouette (upper-right)
    ctx.save();
    ctx.translate(spoutX, spoutY);
    ctx.rotate(-0.38);
    ctx.fillStyle = 'rgba(255, 252, 246, 0.24)';
    ctx.strokeStyle = 'rgba(255, 252, 246, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-26, 8);
    ctx.quadraticCurveTo(-8, -12, 16, -16);
    ctx.lineTo(32, -8);
    ctx.quadraticCurveTo(36, 12, 16, 20);
    ctx.lineTo(-10, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Compact label under ghost spot
    ctx.font = '500 12px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 251, 244, 0.92)';
    ctx.fillText('初始高位注奶 · 画圈融合', dropPt.x, dropPt.y + orbitR + 20);

    ctx.restore();
  }

  drawArtGuide(ctx, layout, geom, guidePoints, bead) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = 'rgba(255, 250, 242, 0.42)';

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
      const sp = this.cupToScreen(pt.x, pt.y, layout, { x: geom.lx, y: geom.ly }, geom.lr);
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
      const bp = this.cupToScreen(bead.x, bead.y, layout, { x: geom.lx, y: geom.ly }, geom.lr);
      ctx.fillStyle = 'rgba(255, 252, 245, 0.82)';
      ctx.strokeStyle = 'rgba(46, 32, 24, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStagePulse(ctx, layout, flash) {
    const { cx, cy, outerR } = layout;
    ctx.save();
    const r = outerR * (0.94 + (1 - flash) * 0.24);
    ctx.strokeStyle = `rgba(242, 206, 126, ${(flash * 0.72).toFixed(3)})`;
    ctx.lineWidth = 3 * flash;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Live Cel-Shaded Virtual Stainless Pitcher Spout + Glossy Parabolic Milk Stream
  drawPitcherAndStream(ctx, layout, geom, state) {
    const pt = this.cupToScreen(state.aimX, state.aimY, layout, { x: geom.lx, y: geom.ly }, geom.lr);
    const height = clamp(state.height, 0, 1);

    // Pitcher elevation offset based on right-hand height (high = higher/farther from liquid, low = hugging surface!)
    const elev = 22 + height * 78;
    const backLift = state.backOfHand ? 26 : 0;
    const spoutX = pt.x + 28 + height * 20;
    const spoutY = pt.y - elev - backLift;

    ctx.save();

    // 1. Subtle Landing Target Reticle on Coffee Surface
    const retR = 5.5 + height * 11;
    ctx.strokeStyle = state.pouring
      ? 'rgba(255, 252, 245, 0.78)'
      : state.backOfHand
        ? 'rgba(214, 95, 69, 0.55)'
        : 'rgba(255, 252, 245, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, retR, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Glossy Parabolic Milk Stream (when pouring!)
    if (this.pourVisual > 0.03) {
      const lowFactor = 1 - height;
      // High pour = thin fast stream (~3px); Low pour = lush rich creamy ribbon (~8.5px)!
      const streamW = (2.8 + lowFactor * 5.8) * (0.55 + 0.45 * this.pourVisual);
      const tipX = spoutX - 18;
      const tipY = spoutY + 9;
      const ctrlX = lerp(tipX, pt.x, 0.55) - 6;
      const ctrlY = lerp(tipY, pt.y, 0.25);

      // Soft warm shadow behind milk stream
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(60, 34, 18, 0.22)';
      ctx.lineWidth = streamW + 3.2;
      ctx.beginPath();
      ctx.moveTo(tipX + 2, tipY + 3);
      ctx.quadraticCurveTo(ctrlX + 2, ctrlY + 3, pt.x + 2, pt.y + 2);
      ctx.stroke();

      // Subtle espresso ink contour around cel-shaded milk ribbon
      ctx.strokeStyle = 'rgba(46, 32, 24, 0.42)';
      ctx.lineWidth = streamW + 2.0;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, pt.x, pt.y);
      ctx.stroke();

      // Creamy ivory milk body
      ctx.strokeStyle = '#FFFBF3';
      ctx.lineWidth = streamW;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, pt.x, pt.y);
      ctx.stroke();

      // Pure white glossy anime specular highlight along stream edge
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.2, streamW * 0.34);
      ctx.beginPath();
      ctx.moveTo(tipX - 0.8, tipY - 0.5);
      ctx.quadraticCurveTo(ctrlX - 1.0, ctrlY, pt.x - 0.6, pt.y);
      ctx.stroke();

      // Impact splash ring / creamy glow at liquid contact point
      ctx.fillStyle = lowFactor > 0.45 ? 'rgba(255, 253, 247, 0.85)' : 'rgba(245, 224, 194, 0.58)';
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, streamW * 0.95, streamW * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Cel-Shaded Stainless Steel Virtual Pitcher Spout (moves & tilts with right hand!)
    const scale = 0.88 + height * 0.24; // slightly closer to camera when held high!
    const angle = -0.18 - this.pitcherTilt * 0.34 + (state.backOfHand ? 0.36 : 0);

    ctx.save();
    ctx.translate(spoutX, spoutY);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = state.backOfHand ? 0.52 : 0.94;

    // Pitcher metallic shadow
    ctx.fillStyle = 'rgba(46, 32, 24, 0.14)';
    ctx.beginPath();
    ctx.ellipse(16, 22, 24, 9, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Stainless pitcher upper body & tapered spout
    ctx.beginPath();
    ctx.moveTo(-22, 6); // spout tip
    ctx.quadraticCurveTo(-8, -8, 12, -16); // top spout ridge
    ctx.lineTo(36, -12);
    ctx.quadraticCurveTo(44, 6, 30, 22);
    ctx.lineTo(6, 18);
    ctx.quadraticCurveTo(-8, 14, -22, 6);
    ctx.closePath();

    // Fill with crisp cel-shaded brushed steel tones
    ctx.fillStyle = '#EEF2F5';
    ctx.fill();

    ctx.save();
    ctx.clip();
    // Cel mid-shadow band
    ctx.fillStyle = '#C9D3DC';
    ctx.beginPath();
    ctx.rect(-24, 3, 74, 24);
    ctx.fill();
    // Deep steel accent shadow
    ctx.fillStyle = '#9BA8B4';
    ctx.beginPath();
    ctx.rect(-24, 12, 74, 14);
    ctx.fill();
    // Anime crisp white metallic specular streak
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-14, 1);
    ctx.lineTo(28, -9);
    ctx.lineTo(32, -4);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fill();
    // Creamy milk pooling inside spout tip when pouring
    if (this.pourVisual > 0.08) {
      ctx.fillStyle = '#FFFDF7';
      ctx.beginPath();
      ctx.ellipse(-14, 5, 11, 4.2, -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Crisp anime ink outline on pitcher
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  // Ultra-clean minimal contextual arc (tilt) & vertical pill (right-hand height)
  drawMinimalGauges(ctx, layout, state) {
    const { width, cx, cy, outerR } = layout;

    // 1. Minimal Pitcher Height Gauge on right margin (高·融合 vs 低·拉花)
    const gx = Math.min(width - 22, cx + outerR * 1.42);
    const gh = Math.min(180, outerR * 1.15);
    const gy0 = cy - gh * 0.5;
    const gy1 = cy + gh * 0.5;

    ctx.save();
    // Frosted track
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.14)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx, gy0);
    ctx.lineTo(gx, gy1);
    ctx.stroke();

    // Highlight recommended zone for current stage (Top for Fusion, Bottom for Art)
    const zoneY0 = state.stage === 'art' ? gy0 + gh * 0.58 : gy0 + gh * 0.04;
    const zoneY1 = state.stage === 'art' ? gy1 - gh * 0.04 : gy0 + gh * 0.42;
    ctx.strokeStyle = state.stage === 'art' ? 'rgba(111, 155, 130, 0.62)' : 'rgba(201, 126, 66, 0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gx, zoneY0);
    ctx.lineTo(gx, zoneY1);
    ctx.stroke();

    // Live height marker dot
    const dotY = lerp(gy1, gy0, clamp(state.height, 0, 1));
    ctx.fillStyle = state.pouring ? '#FFFDF8' : '#E7DCCF';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(gx, dotY, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tiny clean labels
    ctx.font = '500 10px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(46, 32, 24, 0.56)';
    ctx.fillText('高', gx, gy0 - 10);
    ctx.fillText('低', gx, gy1 + 16);

    // 2. Minimal Cup Tilt Indicator below saucer (only subtle arc showing tilt vs ideal)
    const arcY = cy + outerR * 1.33;
    const barW = Math.min(130, outerR * 0.85);
    const x0 = cx - barW * 0.5;
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.13)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x0, arcY);
    ctx.lineTo(x0 + barW, arcY);
    ctx.stroke();

    // Ideal tilt sweet-spot dot (tilted right during fusion, gradually returning to center as cup fills!)
    const idealX = cx + state.idealTiltX * (barW * 0.46);
    ctx.fillStyle = 'rgba(111, 155, 130, 0.55)';
    ctx.beginPath();
    ctx.arc(idealX, arcY, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Actual left-hand cup tilt marker
    const curX = cx + clamp(state.tiltX, -1, 1) * (barW * 0.46);
    ctx.fillStyle = state.spillRisk > 0.25 ? '#D65F45' : '#FFFDF8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(curX, arcY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(46, 32, 24, 0.52)';
    ctx.fillText(
      state.stage === 'art' ? '随液面升高回正左手' : '左手微倾咖啡杯',
      cx,
      arcY + 17,
    );

    ctx.restore();
  }

  // Export clean high-res PNG snapshot of the finished latte art cup
  exportSnapshot(fluidCanvas, fill = 0.96) {
    const out = document.createElement('canvas');
    const size = 900;
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    const layout = { width: size, height: size, cx: size * 0.5, cy: size * 0.5, outerR: size * 0.34, innerR: size * 0.34 * 0.84 };
    const snapState = { tiltX: 0, tiltY: 0, fill, spill: 0, spillRisk: 0, isResult: true };
    const geom = this.computeLiquidGeometry(layout, 0, 0, fill);
    this.drawTableBackground(ctx, layout);
    this.drawSaucer(ctx, layout, snapState);
    this.drawCupOuter(ctx, layout, snapState);
    this.drawLiquidSurface(ctx, layout, geom, fluidCanvas, snapState);
    this.drawCupRim(ctx, layout, snapState, geom);
    return out.toDataURL('image/png');
  }
}
