// Refined 三渲二 (Anime Cel-Shaded) True 3D-Tilting Ceramic Coffee Cup Renderer
// Features:
// - Real 3D perspective foreshortening of cup rim, tapered ceramic outer body & handle when phone tilts
// - Gravity-level coffee surface with deep inner porcelain wall exposure & rim occlusion (遮挡)
// - Dynamic cast shadow of raised cup wall onto coffee liquid
// - Start Ghost Silhouette (初始倒入虚影), Live Cel-Shaded Pitcher Spout & Glossy Milk Stream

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
    this.time = 0;
    this.pourVisual = 0;
    this.pitcherTilt = 0;
    this.spillDrops = [];
  }

  getLayout(width, height, isResult = false) {
    const minDim = Math.min(width, height);
    const outerR = clamp(minDim * (width > height ? 0.30 : 0.365), 94, 205);
    const cx = width * 0.5;
    const cy = isResult ? height * 0.41 : height * 0.52;
    const innerR = outerR * 0.85;
    return { width, height, cx, cy, outerR, innerR };
  }

  // Compute true real-world top-down 3D projection of a tilted latte bowl & gravity-level liquid pool
  // When tilted:
  // - Cup rim is clearly foreshortened into a 3D ellipse (NOT a circle!)
  // - Curved tapered porcelain outer cup body extends visibly beneath the tilted-up rim
  // - Coffee pools into a non-circular D-shaped / elliptical crescent hugging the tilted-down rim,
  //   exposing a deep shaded inner porcelain wall on the tilted-up side and cleanly occluded by the rim!
  computeCup3D(layout, tiltX, tiltY, fill) {
    const { cx, cy, outerR, innerR } = layout;
    const tiltMag = Math.min(1, Math.hypot(tiltX, tiltY));
    // Expressive top-down perspective tilt (even a 15°-25° phone tilt produces unmistakable 3D oval perspective!)
    const tiltCurve = Math.pow(tiltMag, 0.82);
    const theta = tiltCurve * 0.94; // up to ~54° visual tilt
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // Explicit foreshortening ratio along tilt axis: 1.0 (flat circle) -> 0.56 (clearly tilted 3D oval)
    const rimAspect = lerp(1.0, 0.56, tiltCurve);

    // Tilt unit vector (direction cup tilts DOWN toward)
    const ux = tiltMag > 0.001 ? tiltX / tiltMag : 1;
    const uy = tiltMag > 0.001 ? tiltY / tiltMag : 0;
    const tiltAngle = Math.atan2(uy, ux);

    // Rim center shifts slightly toward tilt-down side as the cup body swings under the tilted-up side
    const rimCx = cx + ux * outerR * 0.22 * sinT;
    const rimCy = cy + uy * outerR * 0.22 * sinT;

    // 3D foreshortened rim ellipse (short axis along tiltAngle, full radius perpendicular!)
    const rimRx = outerR * rimAspect;
    const rimRy = outerR;
    const innerRx = innerR * rimAspect;
    const innerRy = innerR;

    // Tapered porcelain cup base projects visibly away from tilt direction
    const cupHeight = outerR * 1.15;
    const baseCx = rimCx - ux * cupHeight * sinT;
    const baseCy = rimCy - uy * cupHeight * sinT;
    const baseRx = outerR * 0.62 * rimAspect;
    const baseRy = outerR * 0.62;

    // Liquid fullness (0.30 freshly pulled espresso -> 0.98 full latte)
    const fillNorm = clamp((fill - 0.28) / 0.72, 0, 1);
    const depthBelowRim = (1 - fillNorm) * outerR * 0.62;

    // Gravity-aligned liquid pool inside the tilted bowl:
    // - NOT a circle when tilted! Forms an elliptical / D-shaped pool hugging the tilted-down rim,
    //   truncated/occluded by the tilted inner lip on the low side and exposing a wide inner ceramic wall on the high side!
    const liqAspect = lerp(1.0, 0.68, tiltCurve);
    const liqScale = 0.76 + 0.24 * fillNorm;
    const liqRy = innerR * (0.80 + 0.20 * fillNorm);
    const liqRx = innerR * liqScale * liqAspect;
    const liqBaseR = liqRy;

    // Slide liquid boldly toward the tilted-down rim (stronger when cup is emptier & tilted more!)
    const slide = innerRx * (0.38 + 0.44 * (1 - fillNorm)) * sinT;
    const liqCx = rimCx + ux * slide;
    const liqCy = rimCy + uy * slide;

    // Deep bottom cavity center (for interior ceramic bowl shading)
    const cavityCx = rimCx - ux * (depthBelowRim * 0.85 + outerR * 0.16) * sinT;
    const cavityCy = rimCy - uy * (depthBelowRim * 0.85 + outerR * 0.16) * sinT;

    return {
      cx, cy, outerR, innerR,
      tiltMag, tiltCurve, theta, cosT, sinT, rimAspect, liqAspect, ux, uy, tiltAngle,
      rimCx, rimCy, rimRx, rimRy, innerRx, innerRy,
      baseCx, baseCy, baseRx, baseRy,
      liqCx, liqCy, liqRx, liqRy, liqBaseR,
      cavityCx, cavityCy,
      fillNorm, depthBelowRim,
    };
  }

  // Map normalized cup liquid coords [-1, 1] (+y up) -> screen px on the tilted elliptical liquid pool
  cupToScreen(nx, ny, g) {
    // Center interactive pouring inside the visible pool area (clamped slightly inside tilted rim)
    const visCx = lerp(g.rimCx, g.liqCx, 0.55);
    const visCy = lerp(g.rimCy, g.liqCy, 0.55);
    const sx0 = nx * g.liqRy * 0.88;
    const sy0 = -ny * g.liqRy * 0.88;
    const c = Math.cos(-g.tiltAngle);
    const s = Math.sin(-g.tiltAngle);
    const lx = (sx0 * c - sy0 * s) * (g.liqRx / Math.max(1, g.liqRy));
    const ly = sx0 * s + sy0 * c;
    const c2 = Math.cos(g.tiltAngle);
    const s2 = Math.sin(g.tiltAngle);
    return {
      x: visCx + (lx * c2 - ly * s2),
      y: visCy + (lx * s2 + ly * c2),
    };
  }

  // Inverse: screen px -> normalized cup liquid coords [-1, 1]
  screenToCup(sx, sy, layout, tiltX = 0, tiltY = 0, fill = 0.35) {
    const g = this.computeCup3D(layout, tiltX, tiltY, fill);
    const visCx = lerp(g.rimCx, g.liqCx, 0.55);
    const visCy = lerp(g.rimCy, g.liqCy, 0.55);
    const dx = sx - visCx;
    const dy = sy - visCy;
    const c = Math.cos(-g.tiltAngle);
    const s = Math.sin(-g.tiltAngle);
    const lx = (dx * c - dy * s) / Math.max(0.25, g.liqRx / Math.max(1, g.liqRy));
    const ly = dx * s + dy * c;
    const c2 = Math.cos(g.tiltAngle);
    const s2 = Math.sin(g.tiltAngle);
    const ux = (lx * c2 - ly * s2) / Math.max(1, g.liqRy * 0.88);
    const uy = -(lx * s2 + ly * c2) / Math.max(1, g.liqRy * 0.88);
    const r = Math.hypot(ux, uy);
    if (r > 0.94) {
      return { x: (ux / r) * 0.94, y: (uy / r) * 0.94 };
    }
    return { x: ux, y: uy };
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
    const g = this.computeCup3D(layout, state.tiltX, state.tiltY, state.fill);

    // 1. Warm Sunlit Anime Café Counter Background
    this.drawTableBackground(ctx, layout);

    // 2. Saucer & Tilt-Reactive Cast Shadow
    this.drawSaucer(ctx, layout, g);

    // 3. Spill Droplets on Saucer (if over-tilted when full)
    this.updateAndDrawSpills(ctx, layout, state, dt);

    // 4. 3D Tilted Ceramic Handle & Tapered Outer Cup Skirt (visible when tilted!)
    this.drawCup3DBody(ctx, g, state);

    // 5. Deep Shaded Inner Ceramic Wall (exposed on high tilted side!)
    this.drawInnerCavity(ctx, g);

    // 6. Crisp High-Res WebGL Coffee Liquid (OCCLUDED cleanly by the tilted ceramic rim!)
    this.drawOccludedLiquid(ctx, g, fluidCanvas, state);

    // 7. Raised Ceramic Rim Lip & Occlusion Edge + Overflow Rim Warning
    this.drawCupRimLip(ctx, g, state);

    // 8. Delicate Rising Anime Steam
    this.drawSteam(ctx, g, state);

    // 9. Practice Mode Soft Guide Path (during Art stage)
    if (!state.isResult && state.guidePoints?.length > 1 && state.stage === 'art') {
      this.drawArtGuide(ctx, g, state.guidePoints, state.guideBead);
    }

    // 10. Start Ghost Silhouette (初始倒入位置虚影)
    if (!state.isResult && state.ghostAlpha > 0.01) {
      this.drawStartGhost(ctx, g, state);
    }

    // 11. Subtle Stage Transition Celebration Shimmer
    if (!state.isResult && state.stageFlash > 0.01) {
      this.drawStagePulse(ctx, g, state.stageFlash);
    }

    // 12. Live Cel-Shaded Virtual Pitcher Spout & Glossy Milk Stream
    if (!state.isResult && (state.showPitcher || this.pourVisual > 0.02)) {
      this.drawPitcherAndStream(ctx, g, state);
    }

    // 13. Minimal Contextual In-Canvas Gauges (Tilt Angle & Pitcher Height)
    if (!state.isResult && !state.isDemo) {
      this.drawMinimalGauges(ctx, layout, g, state);
    }

    return { layout, geom: g };
  }

  drawTableBackground(ctx, layout) {
    const { width, height, cx, cy } = layout;
    const bg = ctx.createRadialGradient(cx * 0.72, cy * 0.55, 20, cx, cy, Math.max(width, height) * 0.85);
    bg.addColorStop(0, '#FBF6EE');
    bg.addColorStop(0.55, '#F3E9DC');
    bg.addColorStop(1, '#E7D8C5');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Sunlit café window light shaft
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

  drawSaucer(ctx, layout, g) {
    const { cx, cy, outerR } = layout;
    const saucerRx = outerR * 1.25;
    const saucerRy = outerR * 1.19;
    // Soft shadow shifts dynamically as you lift/tilt the cup above the saucer
    const shX = cx + outerR * 0.12 - g.ux * outerR * 0.1 * g.sinT;
    const shY = cy + outerR * 0.15 - g.uy * outerR * 0.1 * g.sinT;

    ctx.save();
    ctx.fillStyle = 'rgba(116, 86, 62, 0.15)';
    ctx.beginPath();
    ctx.ellipse(shX, shY, saucerRx * 1.02, saucerRy * 1.0, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FDF9F2';
    ctx.beginPath();
    ctx.ellipse(cx, cy, saucerRx, saucerRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#EDE4D7';
    ctx.beginPath();
    ctx.ellipse(cx + outerR * 0.24, cy + outerR * 0.24, saucerRx * 0.96, saucerRy * 0.94, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx - outerR * 0.68, cy - outerR * 0.66, outerR * 0.42, outerR * 0.2, -0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(46, 32, 24, 0.13)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, outerR * 1.06, outerR * 1.02, 0, 0, Math.PI * 2);
    ctx.stroke();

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
    if (state.fill < 0.34 && this.spillDrops.length > 0 && state.stage === 'fusion') {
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

  // Draws the 3D tilted cup shadow, porcelain handle, and tapered outer ceramic body wall!
  drawCup3DBody(ctx, g, state) {
    ctx.save();

    // 1. Dynamic Cup Cast Shadow on Saucer (stretches & shifts as you tilt the cup!)
    const shX = g.baseCx + g.outerR * 0.11 + g.ux * g.outerR * 0.09 * g.sinT;
    const shY = g.baseCy + g.outerR * 0.12 + g.uy * g.outerR * 0.09 * g.sinT;
    ctx.fillStyle = 'rgba(84, 60, 42, 0.18)';
    ctx.beginPath();
    ctx.ellipse(shX, shY, g.rimRx * 1.03, g.rimRy * 1.01, g.tiltAngle, 0, Math.PI * 2);
    ctx.fill();

    // 2. Ceramic Handle (anchored cleanly to the curved outer cup body on the left side!)
    const midX = lerp(g.rimCx, g.baseCx, 0.34);
    const midY = lerp(g.rimCy, g.baseCy, 0.34);
    const handleAngle = Math.PI + state.tiltY * 0.14;
    ctx.save();
    ctx.translate(midX, midY);
    ctx.rotate(handleAngle);
    const hw = g.outerR * 0.25;
    const hh = g.outerR * 0.145;
    const hx = g.outerR * (0.74 + 0.16 * (1 - g.sinT));

    ctx.fillStyle = 'rgba(84, 60, 42, 0.15)';
    ctx.beginPath();
    ctx.roundRect(hx - 10, -hh * 0.55 + 6, hw + 10, hh * 1.15, hh * 0.55);
    ctx.fill();

    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.roundRect(hx - 14, -hh * 0.62, hw + 14, hh * 1.24, hh * 0.62);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#E6DDD0';
    ctx.fillRect(hx - 14, hh * 0.1, hw + 16, hh * 0.8);
    ctx.restore();
    ctx.stroke();
    ctx.restore();

    // 3. Smooth Convex 3D Tapered Latte Bowl Outer Porcelain Body (Path2D so stroke ALWAYS matches outer body!)
    if (g.sinT > 0.025) {
      ctx.save();
      ctx.translate(g.rimCx, g.rimCy);
      ctx.rotate(g.tiltAngle);
      const footX = -g.rimRx - g.outerR * 0.42 * g.sinT;

      const bodyPath = new Path2D();
      bodyPath.moveTo(0, -g.rimRy);
      bodyPath.bezierCurveTo(
        -g.rimRx * 0.68, -g.rimRy * 0.99,
        footX, -g.rimRy * 0.68,
        footX, 0,
      );
      bodyPath.bezierCurveTo(
        footX, g.rimRy * 0.68,
        -g.rimRx * 0.68, g.rimRy * 0.99,
        0, g.rimRy,
      );
      bodyPath.ellipse(0, 0, g.rimRx, g.rimRy, 0, Math.PI * 0.5, -Math.PI * 0.5, true);
      bodyPath.closePath();

      // Rich 3-tone anime cel shading on curved outer porcelain wall
      const bodyGrad = ctx.createLinearGradient(0, -g.rimRy, footX, g.rimRy);
      bodyGrad.addColorStop(0, '#FFFDF9');
      bodyGrad.addColorStop(0.55, '#EFE6D8');
      bodyGrad.addColorStop(1, '#D6C7B3');
      ctx.fillStyle = bodyGrad;
      ctx.fill(bodyPath);

      // Glossy ceramic specular band + subtle ceramic base foot shadow clipped inside bodyPath
      ctx.save();
      ctx.clip(bodyPath);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(footX * 0.54, -g.rimRy * 0.44, g.outerR * 0.30, g.outerR * 0.11, 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(128, 98, 72, 0.16)';
      ctx.beginPath();
      ctx.ellipse(footX * 0.94, g.rimRy * 0.20, g.baseRx * 0.85, g.baseRy * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.0;
      ctx.stroke(bodyPath);
      ctx.restore();
    }

    // 4. Outer Rim Top Face (Warm Ivory Porcelain Ring)
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.rimRx, g.rimRy, g.tiltAngle, 0, Math.PI * 2);
    ctx.fill();

    // Cel shading on ceramic rim thickness
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.rimRx, g.rimRy, g.tiltAngle, 0, Math.PI * 2);
    ctx.ellipse(g.rimCx, g.rimCy, g.innerRx, g.innerRy, g.tiltAngle, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.fillStyle = '#EAE1D4';
    ctx.beginPath();
    ctx.ellipse(g.rimCx + g.outerR * 0.32, g.rimCy + g.outerR * 0.32, g.rimRx * 0.98, g.rimRy * 0.98, g.tiltAngle, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(g.rimCx - g.outerR * 0.46, g.rimCy - g.outerR * 0.50, g.outerR * 0.34, g.outerR * 0.12, -0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  // Shaded inner ceramic cup interior (visibly exposed on the tilted-up wall when cup is tilted!)
  drawInnerCavity(ctx, g) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.innerRx, g.innerRy, g.tiltAngle, 0, Math.PI * 2);
    ctx.clip();

    // Rich 3D depth shading inside the hollow ceramic cup
    const wallGrad = ctx.createRadialGradient(
      g.cavityCx - g.innerR * 0.18,
      g.cavityCy - g.innerR * 0.18,
      g.innerR * 0.08,
      g.rimCx,
      g.rimCy,
      g.innerR * 1.05,
    );
    wallGrad.addColorStop(0, '#D4C7B4');
    wallGrad.addColorStop(0.58, '#EAE0D2');
    wallGrad.addColorStop(0.88, '#F6F0E6');
    wallGrad.addColorStop(1, '#FFFDF9');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(g.rimCx - g.outerR * 1.2, g.rimCy - g.outerR * 1.2, g.outerR * 2.4, g.outerR * 2.4);

    // Subtle concentric ceramic depth shadow ring near upper inner lip
    ctx.strokeStyle = 'rgba(118, 92, 70, 0.22)';
    ctx.lineWidth = g.outerR * 0.09;
    ctx.beginPath();
    ctx.ellipse(
      g.rimCx - g.ux * g.outerR * 0.06 * g.sinT + g.outerR * 0.03,
      g.rimCy - g.uy * g.outerR * 0.06 * g.sinT + g.outerR * 0.03,
      g.innerRx * 0.99,
      g.innerRy * 0.99,
      g.tiltAngle,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  // Draw the WebGL Coffee Liquid cleanly clipped & occluded by the 3D tilted ceramic cup interior!
  drawOccludedLiquid(ctx, g, fluidCanvas, state) {
    ctx.save();

    // 1. STRICT OCCLUSION CLIP: Coffee liquid can ONLY appear inside the tilted elliptical inner cup opening!
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.innerRx - 0.6, g.innerRy - 0.6, g.tiltAngle, 0, Math.PI * 2);
    ctx.clip();

    // 2. Non-Circular Tilted Liquid Surface Ellipse Clip (intersects tilted inner rim -> real D-oval pool!)
    ctx.beginPath();
    ctx.ellipse(g.liqCx, g.liqCy, g.liqRx, g.liqRy, g.tiltAngle, 0, Math.PI * 2);
    ctx.clip();

    // 3. Draw high-res WebGL cel-shaded fluid projected cleanly onto the foreshortened tilted liquid ellipse!
    const visCx = lerp(g.rimCx, g.liqCx, 0.55);
    const visCy = lerp(g.rimCy, g.liqCy, 0.55);
    ctx.save();
    ctx.translate(visCx, visCy);
    ctx.rotate(g.tiltAngle);
    ctx.scale(g.liqRx / Math.max(1, g.liqRy), 1);
    ctx.rotate(-g.tiltAngle);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const d = g.liqRy * 2.15;
    ctx.drawImage(fluidCanvas, -d * 0.5, -d * 0.5, d, d);
    ctx.restore();

    // 4. Cast shadow from the raised ceramic wall onto the coffee surface (stronger 3D bowl depth when tilted!)
    const shadowStrength = (0.16 + 0.30 * (1 - g.fillNorm)) * (0.4 + 0.6 * g.sinT);
    const shGrad = ctx.createLinearGradient(
      g.rimCx - g.ux * g.innerRx,
      g.rimCy - g.uy * g.innerRx,
      g.rimCx + g.ux * g.innerRx * 0.65,
      g.rimCy + g.uy * g.innerRx * 0.65,
    );
    shGrad.addColorStop(0, `rgba(38, 19, 8, ${shadowStrength.toFixed(3)})`);
    shGrad.addColorStop(0.5, `rgba(38, 19, 8, ${(shadowStrength * 0.25).toFixed(3)})`);
    shGrad.addColorStop(1, 'rgba(38, 19, 8, 0)');
    ctx.fillStyle = shGrad;
    ctx.fillRect(g.rimCx - g.outerR * 1.4, g.rimCy - g.outerR * 1.4, g.outerR * 2.8, g.outerR * 2.8);

    // 5. Crisp crema shoreline meniscus where tilted liquid meets the exposed inner ceramic wall
    ctx.strokeStyle = 'rgba(84, 42, 18, 0.38)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(g.liqCx, g.liqCy, g.liqRx - 0.8, g.liqRy - 0.8, g.tiltAngle, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  // Rim outlines & foreground lip occlusion drawn OVER liquid
  drawCupRimLip(ctx, g, state) {
    ctx.save();

    // Crisp inner porcelain lip edge (occludes liquid cleanly!)
    ctx.strokeStyle = 'rgba(46, 32, 24, 0.30)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.innerRx, g.innerRy, g.tiltAngle, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle specular rim highlight on low lip when coffee approaches rim
    if (g.fillNorm > 0.55 && g.sinT > 0.08) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(g.rimCx, g.rimCy, g.innerRx + 3, g.innerRy + 3, g.tiltAngle, -0.55, 0.55);
      ctx.stroke();
      ctx.restore();
    }

    // Outer ceramic rim anime ink outline
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.rimRx, g.rimRy, g.tiltAngle, 0, Math.PI * 2);
    ctx.stroke();

    // Overflow terracotta warning glow along the tilted-down lip if about to spill!
    if (state.spillRisk > 0.15) {
      ctx.strokeStyle = `rgba(214, 95, 69, ${clamp(state.spillRisk * 0.88, 0, 0.88)})`;
      ctx.lineWidth = 4.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(g.rimCx, g.rimCy, g.rimRx + 4, g.rimRy + 4, g.tiltAngle, -0.62, 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSteam(ctx, g, state) {
    const t = this.time;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const phase = t * 0.72 + i * 2.15;
      const life = (phase % 3.2) / 3.2;
      const alpha = Math.sin(life * Math.PI) * (state.isResult ? 0.25 : 0.15);
      const baseX = g.liqCx + (i - 1) * g.innerR * 0.3;
      const baseY = g.liqCy - g.innerR * 0.12 - life * g.innerR * 0.52;
      ctx.strokeStyle = `rgba(255, 252, 245, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY + 20);
      ctx.bezierCurveTo(
        baseX - 9 + Math.sin(t * 1.8 + i) * 6,
        baseY + 7,
        baseX + 9 - Math.cos(t * 1.5 + i) * 6,
        baseY - 7,
        baseX + Math.sin(t * 1.2 + i) * 5,
        baseY - 20,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Start Ghost Silhouette (虚影 showing initial milk pour drop zone & circular fusion motion!)
  drawStartGhost(ctx, g, state) {
    const a = clamp(state.ghostAlpha, 0, 1);
    const t = this.time;
    const dropPt = this.cupToScreen(0.06, 0.04, g);
    const orbitR = g.liqBaseR * 0.24;

    ctx.save();
    ctx.globalAlpha = a;

    const pulse = 1 + Math.sin(t * 3.4) * 0.08;
    ctx.strokeStyle = 'rgba(255, 249, 236, 0.84)';
    ctx.lineWidth = 1.7;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, orbitR * pulse, t * 1.1, t * 1.1 + Math.PI * 1.72);
    ctx.stroke();
    ctx.setLineDash([]);

    const headAng = t * 1.1 + Math.PI * 1.72;
    const hx = dropPt.x + Math.cos(headAng) * orbitR * pulse;
    const hy = dropPt.y + Math.sin(headAng) * orbitR * pulse;
    ctx.fillStyle = 'rgba(255, 249, 236, 0.92)';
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

    ctx.fillStyle = 'rgba(255, 246, 224, 0.24)';
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, 13 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 250, 238, 0.92)';
    ctx.beginPath();
    ctx.arc(dropPt.x, dropPt.y, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // Translucent Cel-Shaded Ghost Pitcher Silhouette hovering above drop spot
    const bobX = Math.cos(t * 2.3) * orbitR * 0.5;
    const bobY = Math.sin(t * 2.3) * orbitR * 0.4;
    const spoutX = dropPt.x + bobX + 44;
    const spoutY = dropPt.y + bobY - 46;

    ctx.strokeStyle = 'rgba(255, 250, 240, 0.52)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(spoutX - 24, spoutY + 12);
    ctx.quadraticCurveTo(spoutX - 36, dropPt.y + bobY - 12, dropPt.x + bobX, dropPt.y + bobY);
    ctx.stroke();
    ctx.setLineDash([]);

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

    ctx.font = '500 12px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 251, 244, 0.94)';
    ctx.fillText('初始高位注奶 · 画圈融合', dropPt.x, dropPt.y + orbitR + 20);
    ctx.restore();
  }

  drawArtGuide(ctx, g, guidePoints, bead) {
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
      const sp = this.cupToScreen(pt.x, pt.y, g);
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
      const bp = this.cupToScreen(bead.x, bead.y, g);
      ctx.fillStyle = 'rgba(255, 252, 245, 0.84)';
      ctx.strokeStyle = 'rgba(46, 32, 24, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStagePulse(ctx, g, flash) {
    ctx.save();
    const scale = 0.95 + (1 - flash) * 0.22;
    ctx.strokeStyle = `rgba(242, 206, 126, ${(flash * 0.72).toFixed(3)})`;
    ctx.lineWidth = 3 * flash;
    ctx.beginPath();
    ctx.ellipse(g.rimCx, g.rimCy, g.rimRx * scale, g.rimRy * scale, g.tiltAngle, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawPitcherAndStream(ctx, g, state) {
    const pt = this.cupToScreen(state.aimX, state.aimY, g);
    const height = clamp(state.height, 0, 1);

    const elev = 22 + height * 78;
    const backLift = state.backOfHand ? 26 : 0;
    const spoutX = pt.x + 28 + height * 20;
    const spoutY = pt.y - elev - backLift;

    ctx.save();

    // Target Reticle on Coffee Surface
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

    // Glossy Parabolic Milk Stream
    if (this.pourVisual > 0.03) {
      const lowFactor = 1 - height;
      const streamW = (2.8 + lowFactor * 5.8) * (0.55 + 0.45 * this.pourVisual);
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
    const scale = 0.88 + height * 0.24;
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

  drawMinimalGauges(ctx, layout, g, state) {
    const { width, cx, cy, outerR } = layout;

    // 1. Minimal Pitcher Height Gauge on right margin
    const gx = Math.min(width - 20, cx + outerR * 1.42);
    const gh = Math.min(180, outerR * 1.15);
    const gy0 = cy - gh * 0.5;
    const gy1 = cy + gh * 0.5;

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
    ctx.arc(gx, dotY, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '500 10px "PingFang SC", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(46, 32, 24, 0.58)';
    ctx.fillText('高', gx, gy0 - 10);
    ctx.fillText('低', gx, gy1 + 16);

    // 2. Minimal Cup Tilt Indicator below saucer (with live angle readout!)
    const arcY = cy + outerR * 1.33;
    const barW = Math.min(136, outerR * 0.88);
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

    const deg = Math.round(g.tiltMag * 36);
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
    const layout = { width: size, height: size, cx: size * 0.5, cy: size * 0.5, outerR: size * 0.34, innerR: size * 0.34 * 0.85 };
    const snapState = { tiltX: 0, tiltY: 0, fill, spill: 0, spillRisk: 0, isResult: true };
    const g = this.computeCup3D(layout, 0, 0, fill);
    this.drawTableBackground(ctx, layout);
    this.drawSaucer(ctx, layout, g);
    this.drawCup3DBody(ctx, g, snapState);
    this.drawInnerCavity(ctx, g);
    this.drawOccludedLiquid(ctx, g, fluidCanvas, snapState);
    this.drawCupRimLip(ctx, g, snapState);
    return out.toDataURL('image/png');
  }
}
