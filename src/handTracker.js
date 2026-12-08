// MediaPipe HandLandmarker Right-Hand Barista Gesture & Trajectory Tracker
// Detects:
// 1. Thumb (4) + Index (8) Pinch -> Start pouring milk
// 2. Palm vs Back-of-Hand facing camera -> Palm = pour ready, Back-of-Hand = lift pitcher (stop milk)
// 3. Hand Height (distance/size relative to initial fusion height) -> High = thin fusion, Low = rich white microfoam
// 4. 1-Euro Filtered Pinch Trajectory -> Exact pour point & fluid motion

const VISION_ESM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/+esm';
const VISION_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// 1-Euro low-latency adaptive filter (rock-solid stillness + instant wiggle responsiveness)
class OneEuroFilter {
  constructor(minCutoff = 1.6, beta = 0.45, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }

  alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / Math.max(0.001, dt));
  }

  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const dx = (x - this.xPrev) / Math.max(0.004, dt);
    const aD = this.alpha(this.dCutoff, dt);
    const dxHat = this.dxPrev + aD * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this.alpha(cutoff, dt);
    const xHat = this.xPrev + aX * (x - this.xPrev);
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

function emptyReading() {
  return {
    detected: false,
    x: 0,
    y: 0.04,
    height: 0.85,
    flow: 0,
    pouring: false,
    palmFacing: false,
    backOfHand: false,
    pinched: false,
    pinchRatio: 1,
    size: 0,
    imageY: 0.45,
    landmarks: null,
  };
}

// Compute palm-facing score in [-1, 1]: positive = palm facing camera, negative = back of hand facing camera
function computePalmScore(lm, handedness, invertPalm = false) {
  const wrist = lm[0];
  const indexMcp = lm[5];
  const pinkyMcp = lm[17];
  if (!wrist || !indexMcp || !pinkyMcp) return 0;
  const ax = indexMcp.x - wrist.x;
  const ay = indexMcp.y - wrist.y;
  const bx = pinkyMcp.x - wrist.x;
  const by = pinkyMcp.y - wrist.y;
  const cross = ax * by - ay * bx;
  const denom = Math.hypot(ax, ay) * Math.hypot(bx, by) || 1;
  const norm = clamp(cross / denom, -1, 1);
  // MediaPipe assumes mirrored selfie input; on raw unmirrored camera frames,
  // a physical Right hand is classified as "Left" and has negative crossZ when palm faces camera.
  let score = handedness === 'Left' ? -norm : norm;
  if (invertPalm) score = -score;
  return score;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('手势模型加载超时')), ms);
    promise.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}

export class HandTracker {
  constructor(videoEl, overlayCanvas) {
    this.video = videoEl;
    this.overlay = overlayCanvas;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', 'true');
    this.video.autoplay = true;

    this.running = false;
    this.loading = false;
    this.facing = 'user';
    this.invertPalm = false;
    this.error = '';

    this.landmarker = null;
    this.stream = null;
    this.reading = emptyReading();

    // Calibration ranges (also auto-adapted from initial fusion posture!)
    this.sizeHigh = 0.17;
    this.sizeLow = 0.42;
    this.yHigh = 0.28;
    this.yLow = 0.68;
    this.manualCalibrated = false;
    this.autoBaselineCaptured = false;
    this.autoBaselineSamples = [];

    // Smooth filters
    this.filterX = new OneEuroFilter(1.8, 0.55, 1.0);
    this.filterY = new OneEuroFilter(1.8, 0.55, 1.0);
    this.filterH = new OneEuroFilter(1.2, 0.25, 1.0);
    this.palmSmooth = 0;
    this.pinchSmooth = 0.8;
    this.palmFacing = false;
    this.pinched = false;

    this.lastDetectAt = 0;
    this.lastFrameAt = 0;
  }

  resetSessionCalibration() {
    if (!this.manualCalibrated) {
      this.autoBaselineCaptured = false;
      this.autoBaselineSamples = [];
      this.sizeHigh = 0.17;
      this.sizeLow = 0.42;
      this.yHigh = 0.28;
      this.yLow = 0.68;
    }
    this.filterX.reset();
    this.filterY.reset();
    this.filterH.reset();
  }

  calibrateHigh() {
    if (!this.reading.detected || this.reading.size < 0.04) return false;
    this.sizeHigh = this.reading.size;
    this.yHigh = this.reading.imageY;
    if (this.sizeLow < this.sizeHigh + 0.09) {
      this.sizeLow = Math.min(0.68, this.sizeHigh + 0.16);
    }
    this.manualCalibrated = true;
    this.autoBaselineCaptured = true;
    return true;
  }

  calibrateLow() {
    if (!this.reading.detected || this.reading.size < 0.04) return false;
    this.sizeLow = this.reading.size;
    this.yLow = this.reading.imageY;
    if (this.sizeHigh > this.sizeLow - 0.09) {
      this.sizeHigh = Math.max(0.08, this.sizeLow - 0.16);
    }
    this.manualCalibrated = true;
    this.autoBaselineCaptured = true;
    return true;
  }

  async start(facing = this.facing) {
    this.facing = facing;
    this.error = '';
    this.loading = true;
    try {
      await this.openCamera(facing);
      await this.ensureModel();
      this.running = true;
      this.loading = false;
      return true;
    } catch (err) {
      this.stop();
      this.loading = false;
      this.error = err?.message || '无法开启摄像头';
      return false;
    }
  }

  stop() {
    this.running = false;
    this.loading = false;
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    this.video.srcObject = null;
    this.reading = emptyReading();
    this.clearOverlay();
  }

  async openCamera(facing) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头访问');
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
  }

  async ensureModel() {
    if (this.landmarker) return;
    const mod = await withTimeout(import(/* @vite-ignore */ VISION_ESM), 15000);
    const vision = await withTimeout(mod.FilesetResolver.forVisionTasks(VISION_WASM), 15000);
    const baseOpts = {
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    };
    try {
      this.landmarker = await withTimeout(
        mod.HandLandmarker.createFromOptions(vision, {
          ...baseOpts,
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        }),
        14000,
      );
    } catch {
      this.landmarker = await withTimeout(
        mod.HandLandmarker.createFromOptions(vision, {
          ...baseOpts,
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        }),
        14000,
      );
    }
  }

  update(nowMs, isFusionPhase = true) {
    if (!this.running || !this.landmarker || this.video.readyState < 2) {
      return this.reading;
    }
    if (nowMs - this.lastDetectAt < 18) return this.reading;
    const dt = this.lastFrameAt ? Math.min(0.1, (nowMs - this.lastFrameAt) / 1000) : 0.016;
    this.lastDetectAt = nowMs;
    this.lastFrameAt = nowMs;

    let res;
    try {
      res = this.landmarker.detectForVideo(this.video, nowMs);
    } catch {
      return this.reading;
    }

    const lm = res?.landmarks?.[0];
    if (!lm || lm.length < 21) {
      this.reading = {
        ...this.reading,
        detected: false,
        pouring: false,
        flow: 0,
        landmarks: null,
      };
      this.clearOverlay();
      return this.reading;
    }

    const handedness = res?.handednesses?.[0]?.[0]?.categoryName || 'Left';
    this.reading = this.interpret(lm, handedness, dt, isFusionPhase);
    this.drawOverlay(this.reading);
    return this.reading;
  }

  interpret(lm, handedness, dt, isFusionPhase) {
    const aspect =
      this.video.videoHeight > 0 && this.video.videoWidth > 0
        ? this.video.videoHeight / this.video.videoWidth
        : 0.75;

    // 1. Hand apparent size (distance to camera) & palm center Y
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const p of lm) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const spanSize = Math.max(maxX - minX, (maxY - minY) * aspect);
    const palmScale = Math.hypot(lm[9].x - lm[0].x, (lm[9].y - lm[0].y) * aspect) || 0.08;
    const imageY = (lm[0].y + lm[5].y + lm[17].y) / 3;

    // 2. Thumb (4) + Index (8) pinch ratio normalized by palm scale
    const thumb = lm[4];
    const index = lm[8];
    const pinchDist = Math.hypot(thumb.x - index.x, (thumb.y - index.y) * aspect);
    const rawPinchRatio = pinchDist / Math.max(0.05, palmScale);
    const smoothA = 1 - Math.exp(-dt * 16);
    this.pinchSmooth += (rawPinchRatio - this.pinchSmooth) * smoothA;
    // Hysteresis prevents flicker while pinching to pour
    if (this.pinched) {
      this.pinched = this.pinchSmooth < 0.56;
    } else {
      this.pinched = this.pinchSmooth < 0.44;
    }

    // 3. Palm vs Back-of-Hand orientation
    const rawPalm = computePalmScore(lm, handedness, this.invertPalm);
    this.palmSmooth += (rawPalm - this.palmSmooth) * (1 - Math.exp(-dt * 12));
    if (this.palmFacing) {
      this.palmFacing = this.palmSmooth > -0.04;
    } else {
      this.palmFacing = this.palmSmooth > 0.14;
    }
    const backOfHand = !this.palmFacing;

    // 4. Auto-adapt initial high fusion height baseline so lowering hand always triggers white foam!
    if (!this.manualCalibrated && !this.autoBaselineCaptured && isFusionPhase && this.pinched && this.palmFacing) {
      this.autoBaselineSamples.push({ size: spanSize, y: imageY });
      if (this.autoBaselineSamples.length >= 10) {
        const avgSize =
          this.autoBaselineSamples.reduce((acc, s) => acc + s.size, 0) / this.autoBaselineSamples.length;
        const avgY =
          this.autoBaselineSamples.reduce((acc, s) => acc + s.y, 0) / this.autoBaselineSamples.length;
        // Treat starting fusion distance as "High" (~0.82); moving closer by ~45% reaches "Low" (~0.10)
        this.sizeHigh = clamp(avgSize * 0.96, 0.10, 0.36);
        this.sizeLow = clamp(avgSize * 1.48, this.sizeHigh + 0.11, 0.68);
        this.yHigh = clamp(avgY - 0.04, 0.12, 0.58);
        this.yLow = clamp(avgY + 0.24, this.yHigh + 0.14, 0.88);
        this.autoBaselineCaptured = true;
      }
    }

    // 5. Compute Height: 1 = High (farther from cup -> fusion), 0 = Low (closer to cup -> white microfoam)
    const sizeNorm = clamp((spanSize - this.sizeHigh) / Math.max(0.05, this.sizeLow - this.sizeHigh), 0, 1);
    const yNorm = clamp((imageY - this.yHigh) / Math.max(0.05, this.yLow - this.yHigh), 0, 1);
    // Distance (hand size) dominates when hovering above front camera; vertical drop also contributes naturally
    const rawHeight = 1 - clamp(sizeNorm * 0.72 + yNorm * 0.28, 0, 1);
    const height = clamp(this.filterH.filter(rawHeight, dt), 0, 1);

    // 6. Pinch point -> Cup normalized coordinates [-1, 1]
    const rawPx = (thumb.x + index.x) * 0.5;
    const rawPy = (thumb.y + index.y) * 0.5;
    const mirroredX = this.facing === 'user' ? 1 - rawPx : rawPx;
    const cupX = clamp((mirroredX - 0.5) * 2.25, -0.92, 0.92);
    const cupY = clamp((0.5 - rawPy) * 2.25, -0.92, 0.92);
    const x = clamp(this.filterX.filter(cupX, dt), -0.92, 0.92);
    const y = clamp(this.filterY.filter(cupY, dt), -0.92, 0.92);

    // 7. Pouring rule: Palm facing camera AND Thumb+Index pinched!
    // Back of hand facing camera IMMEDIATELY lifts pitcher and stops milk flow!
    const pouring = this.palmFacing && this.pinched;
    // Lower height -> richer, higher milk flow rate (just like real latte art!)
    const flow = pouring ? clamp(0.42 + (1 - height) * 0.56, 0.36, 0.98) : 0;

    return {
      detected: true,
      x,
      y,
      height,
      flow,
      pouring,
      palmFacing: this.palmFacing,
      backOfHand,
      pinched: this.pinched,
      pinchRatio: this.pinchSmooth,
      size: spanSize,
      imageY,
      landmarks: lm,
    };
  }

  clearOverlay() {
    if (!this.overlay) return;
    const ctx = this.overlay.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  drawOverlay(reading) {
    const canvas = this.overlay;
    if (!canvas) return;
    const w = canvas.clientWidth || 120;
    const h = canvas.clientHeight || 96;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const lm = reading.landmarks;
    if (!lm) return;

    // Clean warm anime skeleton
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = reading.pouring
      ? 'rgba(255, 245, 214, 0.92)'
      : reading.backOfHand
        ? 'rgba(218, 130, 108, 0.78)'
        : 'rgba(255, 250, 242, 0.65)';
    ctx.beginPath();
    for (const [a, b] of HAND_EDGES) {
      ctx.moveTo(lm[a].x * w, lm[a].y * h);
      ctx.lineTo(lm[b].x * w, lm[b].y * h);
    }
    ctx.stroke();

    // Pinch spout indicator between thumb (4) and index (8)
    const px = ((lm[4].x + lm[8].x) * 0.5) * w;
    const py = ((lm[4].y + lm[8].y) * 0.5) * h;
    ctx.beginPath();
    ctx.arc(px, py, reading.pouring ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = reading.pouring ? '#F7D47A' : reading.backOfHand ? '#D65F45' : '#FFFDF9';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2E2018';
    ctx.stroke();
  }
}
