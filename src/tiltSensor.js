// Left-Hand Phone Tilt Sensor (DeviceOrientation + DeviceMotion fallback)
// Robust iOS Safari 13+ permission handling & screen-orientation aware tilt mapping

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function getScreenAngle() {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

export class TiltSensor {
  constructor() {
    this.access = 'unknown'; // 'unknown' | 'granted' | 'denied' | 'unavailable'
    this.listening = false;
    this.sawOrientation = false;
    this.rawBeta = null;
    this.rawGamma = null;
    this.neutralBeta = 18;
    this.neutralGamma = 0;
    this.autoZeroedBeta = false;

    this.smoothX = 0;
    this.smoothY = 0;
    this.hasReading = false;

    this.onOrientation = this.onOrientation.bind(this);
    this.onMotion = this.onMotion.bind(this);
  }

  // Call synchronously inside user click/tap handler for iOS Safari!
  async enable() {
    if (typeof window === 'undefined') {
      this.access = 'unavailable';
      return this.access;
    }
    const DO = window.DeviceOrientationEvent;
    const DM = window.DeviceMotionEvent;
    if (!DO && !DM) {
      this.access = 'unavailable';
      return this.access;
    }

    const reqs = [];
    if (DO && typeof DO.requestPermission === 'function') {
      reqs.push(DO.requestPermission());
    }
    if (DM && typeof DM.requestPermission === 'function') {
      reqs.push(DM.requestPermission());
    }

    if (reqs.length > 0) {
      const results = await Promise.allSettled(reqs);
      const anyGranted = results.some((r) => r.status === 'fulfilled' && r.value === 'granted');
      this.access = anyGranted ? 'granted' : 'denied';
    } else {
      this.access = 'granted';
    }

    if (this.access === 'granted') {
      this.listen();
    }
    return this.access;
  }

  listen() {
    if (this.listening || typeof window === 'undefined') return;
    this.listening = true;
    window.addEventListener('deviceorientation', this.onOrientation, true);
    window.addEventListener('devicemotion', this.onMotion, true);
  }

  calibrateLevel() {
    if (this.rawBeta === null || this.rawGamma === null) return false;
    this.neutralBeta = this.rawBeta;
    this.neutralGamma = this.rawGamma;
    this.autoZeroedBeta = true;
    return true;
  }

  onOrientation(ev) {
    if (ev.beta == null || ev.gamma == null) return;
    this.sawOrientation = true;
    this.rawBeta = ev.beta;
    this.rawGamma = ev.gamma;
    if (!this.autoZeroedBeta) {
      // Gently adopt user's natural viewing pitch (e.g. holding phone slightly angled toward eyes),
      // while keeping left/right roll (gamma) referenced to true gravity level (0°)!
      this.neutralBeta = clamp(ev.beta, 0, 42);
      this.neutralGamma = 0;
      this.autoZeroedBeta = true;
    }
    this.hasReading = true;
  }

  onMotion(ev) {
    if (this.sawOrientation) return;
    const g = ev.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null || g.z == null) return;
    const norm = Math.hypot(g.x, g.y, g.z) || 9.81;
    this.rawGamma = (Math.asin(clamp(g.x / norm, -1, 1)) * 180) / Math.PI;
    this.rawBeta = (Math.asin(clamp(-g.y / norm, -1, 1)) * 180) / Math.PI;
    if (!this.autoZeroedBeta) {
      this.neutralBeta = clamp(this.rawBeta, 0, 42);
      this.neutralGamma = 0;
      this.autoZeroedBeta = true;
    }
    this.hasReading = true;
  }

  get ready() {
    return this.hasReading && this.rawBeta !== null && this.rawGamma !== null;
  }

  sample(dt = 0.016) {
    if (!this.ready) {
      return { x: 0, y: 0, ready: false, angleDeg: 0 };
    }
    let rx = (this.rawGamma - this.neutralGamma) / 32;
    let ry = (this.rawBeta - this.neutralBeta) / 32;

    // Rotate tilt vector if device is in landscape
    const screenAngle = getScreenAngle();
    if (screenAngle === 90) {
      const tmp = rx;
      rx = ry;
      ry = -tmp;
    } else if (screenAngle === -90 || screenAngle === 270) {
      const tmp = rx;
      rx = -ry;
      ry = tmp;
    } else if (screenAngle === 180) {
      rx = -rx;
      ry = -ry;
    }

    rx = clamp(rx, -1, 1);
    ry = clamp(ry, -1, 1);
    const mag = Math.hypot(rx, ry);
    const nx = mag > 1 ? rx / mag : rx;
    const ny = mag > 1 ? ry / mag : ry;

    const a = 1 - Math.exp(-dt * 14);
    this.smoothX += (nx - this.smoothX) * a;
    this.smoothY += (ny - this.smoothY) * a;

    return {
      x: this.smoothX,
      y: this.smoothY,
      ready: true,
      angleDeg: Math.round(Math.min(45, Math.hypot(this.smoothX, this.smoothY) * 32)),
    };
  }
}
