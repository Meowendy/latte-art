// MediaPipe HandLandmarker Right-Hand Barista Gesture & Trajectory Tracker
// Uses local ./models/hand_landmarker.task (same-origin, zero Google Storage blocking!)
// Detects:
// 1. Thumb (4) + Index (8) Pinch -> Start pouring milk
// 2. Palm vs Back-of-Hand facing camera -> Palm = pour ready, Back-of-Hand = lift pitcher (stop milk)
// 3. Hand Height (distance/size relative to initial fusion height) -> High = thin fusion, Low = rich white microfoam
// 4. 1-Euro Filtered Pinch Trajectory -> Exact pour point & fluid velocity

const VISION_SOURCES = [
  {
    esm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/+esm',
    wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm',
  },
  {
    esm: 'https://unpkg.com/@mediapipe/tasks-vision@0.10.17/vision_bundle.mjs',
    wasm: 'https://unpkg.com/@mediapipe/tasks-vision@0.10.17/wasm',
  },
];

const MODEL_URLS = [
  new URL('../models/hand_landmarker.task', import.meta.url).href,
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
];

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

class OneEuroFilter {
  constructor(minCutoff = 1.8, beta = 0.55, dCutoff = 1.0) {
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
  // Real-phone verified orientation: positive = palm facing camera, negative = back of hand facing camera
  let score = handedness === 'Left' ? norm : -norm;
  if (invertPalm) score = -score;
  return score;
}

function withTimeout(promise, ms, msg = '模型加载超时') {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(msg)), ms);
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
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.autoplay = true;

    this.running = false;
    this.loading = false;
    this.facing = 'user';
    this.invertPalm = false;
    this.error = '';

    this.landmarker = null;
    this.modelPromise = null;
    this.stream = null;
    this.reading = emptyReading();

    // Auto-adaptive height baseline (initial high fusion distance -> lowered art distance)
    this.sizeHigh = 0.17;
    this.sizeLow = 0.40;
    this.yHigh = 0.28;
    this.yLow = 0.66;
    this.manualCalibrated = false;
    this.autoBaselineCaptured = false;
    this.autoBaselineSamples = [];

    this.filterX = new OneEuroFilter(1.9, 0.6, 1.0);
    this.filterY = new OneEuroFilter(1.9, 0.6, 1.0);
    this.filterH = new OneEuroFilter(1.3, 0.28, 1.0);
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
      this.sizeLow = 0.40;
      this.yHigh = 0.28;
      this.yLow = 0.66;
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

  async start(facing = this.facing, onStatus = null) {
    this.facing = facing;
    this.error = '';
    this.loading = true;
    try {
      onStatus?.('请求摄像头…');
      await this.openCamera(facing);
      onStatus?.('加载手势模型…');
      await this.ensureModel();
      this.running = true;
      this.loading = false;
      onStatus?.('请伸出右手');
      return true;
    } catch (err) {
      this.stop();
      this.loading = false;
      this.error = this.formatError(err);
      onStatus?.(this.error);
      return false;
    }
  }

  formatError(err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return '请允许摄像头权限';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return '未检测到摄像头';
    }
    if (name === 'NotReadableError') {
      return '摄像头被占用';
    }
    return err?.message || '摄像头启动失败';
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
      throw new Error('需在 HTTPS 浏览器中启用摄像头');
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
    this.stream = stream;
    this.video.srcObject = stream;
    this.video.muted = true;
    await this.video.play();

    // Ensure video has decoded at least 1 frame on iOS Safari
    if (this.video.readyState < 2) {
      await new Promise((resolve) => {
        const done = () => {
          this.video.removeEventListener('loadeddata', done);
          resolve();
        };
        this.video.addEventListener('loadeddata', done, { once: true });
        setTimeout(done, 1200);
      });
    }
  }

  async ensureModel() {
    if (this.landmarker) return;
    if (this.modelPromise) return this.modelPromise;

    this.modelPromise = (async () => {
      let mod = null;
      let vision = null;
      let lastErr = null;

      for (const src of VISION_SOURCES) {
        try {
          mod = await withTimeout(import(/* @vite-ignore */ src.esm), 15000, '手势库加载超时');
          vision = await withTimeout(mod.FilesetResolver.forVisionTasks(src.wasm), 15000, 'WASM 加载超时');
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!mod || !vision) {
        throw lastErr || new Error('手势库加载失败');
      }

      const baseOpts = {
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      };

      for (const modelUrl of MODEL_URLS) {
        for (const delegate of ['GPU', 'CPU']) {
          try {
            this.landmarker = await withTimeout(
              mod.HandLandmarker.createFromOptions(vision, {
                ...baseOpts,
                baseOptions: { modelAssetPath: modelUrl, delegate },
              }),
              16000,
              '手势模型加载超时',
            );
            return;
          } catch (err) {
            lastErr = err;
          }
        }
      }
      throw lastErr || new Error('手势模型加载失败');
    })();

    try {
      await this.modelPromise;
    } finally {
      if (!this.landmarker) this.modelPromise = null;
    }
  }

  update(nowMs, isFusionPhase = true) {
    if (!this.running || !this.landmarker || this.video.readyState < 2 || this.video.videoWidth === 0) {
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

    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const p of lm) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const spanSize = Math.max(maxX - minX, (maxY - minY) * aspect);
    const palmScale = Math.hypot(lm[9].x - lm[0].x, (lm[9].y - lm[0].y) * aspect) || 0.08;
    // Also measure local thumb+index finger scale so low-position 2-finger pinch stays rock-solid even if wrist/palm is partly cropped!
    const thumbSeg =
      Math.hypot(lm[4].x - lm[3].x, (lm[4].y - lm[3].y) * aspect) +
      Math.hypot(lm[3].x - lm[2].x, (lm[3].y - lm[2].y) * aspect);
    const indexSeg =
      Math.hypot(lm[8].x - lm[7].x, (lm[8].y - lm[7].y) * aspect) +
      Math.hypot(lm[7].x - lm[6].x, (lm[7].y - lm[6].y) * aspect);
    const fingerScale = Math.max(palmScale, (thumbSeg + indexSeg) * 0.85, 0.06);
    const imageY = (lm[0].y + lm[5].y + lm[17].y) / 3;

    // 1. Thumb (4) + Index (8) pinch detection (normalized by resilient fingerScale)
    const thumb = lm[4];
    const index = lm[8];
    const pinchDist = Math.hypot(thumb.x - index.x, (thumb.y - index.y) * aspect);
    const rawPinchRatio = pinchDist / fingerScale;
    const smoothA = 1 - Math.exp(-dt * 18);
    this.pinchSmooth += (rawPinchRatio - this.pinchSmooth) * smoothA;
    if (this.pinched) {
      this.pinched = this.pinchSmooth < 0.58;
    } else {
      this.pinched = this.pinchSmooth < 0.44;
    }

    // 2. Palm vs Back-of-Hand facing camera
    const rawPalm = computePalmScore(lm, handedness, this.invertPalm);
    this.palmSmooth += (rawPalm - this.palmSmooth) * (1 - Math.exp(-dt * 13));
    if (this.palmFacing) {
      this.palmFacing = this.palmSmooth > -0.05;
    } else {
      this.palmFacing = this.palmSmooth > 0.12;
    }

    // 3. Auto-capture initial fusion high-hand distance baseline
    if (!this.manualCalibrated && !this.autoBaselineCaptured && isFusionPhase && this.pinched && this.palmFacing) {
      this.autoBaselineSamples.push({ size: spanSize, y: imageY });
      if (this.autoBaselineSamples.length >= 8) {
        const avgSize =
          this.autoBaselineSamples.reduce((acc, s) => acc + s.size, 0) / this.autoBaselineSamples.length;
        const avgY =
          this.autoBaselineSamples.reduce((acc, s) => acc + s.y, 0) / this.autoBaselineSamples.length;
        this.sizeHigh = clamp(avgSize * 0.96, 0.10, 0.36);
        this.sizeLow = clamp(avgSize * 1.44, this.sizeHigh + 0.10, 0.68);
        this.yHigh = clamp(avgY - 0.04, 0.12, 0.58);
        this.yLow = clamp(avgY + 0.22, this.yHigh + 0.14, 0.88);
        this.autoBaselineCaptured = true;
      }
    }

    // 4. Height: 1 = High (farther from cup -> fusion), 0 = Low (closer to cup -> rich white microfoam)
    const sizeNorm = clamp((spanSize - this.sizeHigh) / Math.max(0.05, this.sizeLow - this.sizeHigh), 0, 1);
    const yNorm = clamp((imageY - this.yHigh) / Math.max(0.05, this.yLow - this.yHigh), 0, 1);
    const rawHeight = 1 - clamp(sizeNorm * 0.74 + yNorm * 0.26, 0, 1);
    const height = clamp(this.filterH.filter(rawHeight, dt), 0, 1);

    // 5. Pinch point -> Cup normalized coordinates [-1, 1]
    const rawPx = (thumb.x + index.x) * 0.5;
    const rawPy = (thumb.y + index.y) * 0.5;
    const mirroredX = this.facing === 'user' ? 1 - rawPx : rawPx;
    const cupX = clamp((mirroredX - 0.5) * 2.25, -0.92, 0.92);
    const cupY = clamp((0.5 - rawPy) * 2.25, -0.92, 0.92);
    const x = clamp(this.filterX.filter(cupX, dt), -0.92, 0.92);
    const y = clamp(this.filterY.filter(cupY, dt), -0.92, 0.92);

    // 6. Dual-Regime Gesture Rule:
    // - LOW position (height <= 0.48, Latte Art): ONLY check thumb+index two-finger pinch!
    //   Pinched = pour white microfoam; Released = lift pitcher & stop immediately!
    // - HIGH position (height > 0.48, Fusion): Palm facing camera + pinched = pour; Back of hand or unpinched = lift/stop!
    const lowPinchOnly = height <= 0.48;
    const pouring = lowPinchOnly ? this.pinched : this.palmFacing && this.pinched;
    const backOfHand = lowPinchOnly ? !this.pinched : !this.palmFacing;
    const flow = pouring ? clamp(0.42 + (1 - height) * 0.58, 0.38, 1.0) : 0;

    return {
      detected: true,
      x,
      y,
      height,
      flow,
      pouring,
      lowPinchOnly,
      palmFacing: lowPinchOnly ? true : this.palmFacing,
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

    // In low-height two-finger mode, highlight thumb + index bones prominently!
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = reading.lowPinchOnly
      ? 'rgba(255, 250, 242, 0.30)'
      : reading.pouring
        ? 'rgba(255, 245, 214, 0.95)'
        : reading.backOfHand
          ? 'rgba(218, 130, 108, 0.85)'
          : 'rgba(255, 250, 242, 0.68)';
    ctx.beginPath();
    for (const [a, b] of HAND_EDGES) {
      ctx.moveTo(lm[a].x * w, lm[a].y * h);
      ctx.lineTo(lm[b].x * w, lm[b].y * h);
    }
    ctx.stroke();

    // Highlight thumb (1-4) & index (5-8) cleanly when in low two-finger pinch mode
    if (reading.lowPinchOnly) {
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = reading.pouring ? '#F7D47A' : '#E07A62';
      ctx.beginPath();
      for (const [a, b] of [[1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8]]) {
        ctx.moveTo(lm[a].x * w, lm[a].y * h);
        ctx.lineTo(lm[b].x * w, lm[b].y * h);
      }
      ctx.stroke();
    }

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
