// Left-Hand Phone Tilt Sensor (DeviceOrientation + DeviceMotion fallback)
// Simulates tilting the espresso cup in your left hand during fusion and gradually leveling it as it fills

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class TiltSensor {
  constructor() {
    this.access = 'unknown'; // 'unknown' | 'granted' | 'denied' | 'unavailable'
    this.listening = false;
    this.sawOrientation = false;
    this.rawBeta = null;
    this.rawGamma = null;
    this.neutralBeta = 22; // comfortable slight viewing angle
    this.neutralGamma = 0;

    this.smoothX = 0;
    this.smoothY = 0;
    this.hasReading = false;

    this.onOrientation = this.onOrientation.bind(this);
    this.onMotion = this.onMotion.bind(this);
  }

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
      try {
        const results = await Promise.all(reqs);
        this.access = results.every((r) => r === 'granted') ? 'granted' : 'denied';
      } catch {
        this.access = 'denied';
      }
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
    return true;
  }

  onOrientation(ev) {
    if (ev.beta == null || ev.gamma == null) return;
    this.sawOrientation = true;
    this.rawBeta = ev.beta;
    this.rawGamma = ev.gamma;
    this.hasReading = true;
  }

  onMotion(ev) {
    if (this.sawOrientation) return;
    const g = ev.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null || g.z == null) return;
    const norm = Math.hypot(g.x, g.y, g.z) || 9.81;
    // Approximate gamma (roll) & beta (pitch) from gravity vector
    this.rawGamma = (Math.asin(clamp(g.x / norm, -1, 1)) * 180) / Math.PI;
    this.rawBeta = (Math.asin(clamp(-g.y / norm, -1, 1)) * 180) / Math.PI;
    this.hasReading = true;
  }

  get ready() {
    return this.hasReading && this.rawBeta !== null && this.rawGamma !== null;
  }

  sample(dt = 0.016) {
    if (!this.ready) {
      return { x: 0, y: 0, ready: false, angleDeg: 0 };
    }
    // Map ~36° of phone tilt to full cup tilt [-1, 1]
    const targetX = clamp((this.rawGamma - this.neutralGamma) / 36, -1, 1);
    const targetY = clamp((this.rawBeta - this.neutralBeta) / 36, -1, 1);
    // Keep within unit circle
    const mag = Math.hypot(targetX, targetY);
    const nx = mag > 1 ? targetX / mag : targetX;
    const ny = mag > 1 ? targetY / mag : targetY;

    const a = 1 - Math.exp(-dt * 12);
    this.smoothX += (nx - this.smoothX) * a;
    this.smoothY += (ny - this.smoothY) * a;
    return {
      x: this.smoothX,
      y: this.smoothY,
      ready: true,
      angleDeg: Math.round(Math.min(45, Math.hypot(this.smoothX, this.smoothY) * 36)),
    };
  }
}
