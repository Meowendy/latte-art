// Real 3D WebGL Specialty Latte Cup Model with 三渲二 (Anime Cel-Shading + Inverted-Hull Ink Outlines)
// Procedural 3D Meshes:
// - Specialty Tulip/Bowl Porcelain Latte Cup (Lathe mesh with foot ring, curved belly, thick rounded lip & inner bowl)
// - Ergonomic 3D Ceramic Handle (Tube mesh swept along 3D Bezier loop welded to cup wall)
// - Porcelain Saucer (Lathe mesh resting flat beneath the tilted cup with dynamic projected shadow)
// - True World-Space Horizontal Gravity-Aligned Coffee Liquid Plane clipped analytically against the exact 3D inner bowl profile!

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ================= MINIMAL 3D MATRIX MATH (COLUMN-MAJOR) =================
function mat4Identity() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function mat4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function mat4Perspective(fovYRad, aspect, near, far) {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const m = new Float32Array(16);
  m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0;
  m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0;
  m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  m[15] = 1;
  return m;
}

function mat4Translate(x, y, z) {
  const m = mat4Identity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

function mat4RotX(rad) {
  const m = mat4Identity();
  const c = Math.cos(rad), s = Math.sin(rad);
  m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
  return m;
}

function mat4RotZ(rad) {
  const m = mat4Identity();
  const c = Math.cos(rad), s = Math.sin(rad);
  m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
  return m;
}

// Rigid-body inverse of M = T(t) * R (orthogonal upper 3x3)
function mat4InvertRigid(m) {
  const o = new Float32Array(16);
  // Transpose 3x3 rotation
  o[0] = m[0]; o[1] = m[4]; o[2] = m[8];  o[3] = 0;
  o[4] = m[1]; o[5] = m[5]; o[6] = m[9];  o[7] = 0;
  o[8] = m[2]; o[9] = m[6]; o[10] = m[10]; o[11] = 0;
  const tx = m[12], ty = m[13], tz = m[14];
  o[12] = -(o[0] * tx + o[4] * ty + o[8] * tz);
  o[13] = -(o[1] * tx + o[5] * ty + o[9] * tz);
  o[14] = -(o[2] * tx + o[6] * ty + o[10] * tz);
  o[15] = 1;
  return o;
}

function mat4TransformPoint(m, x, y, z) {
  const ox = m[0] * x + m[4] * y + m[8] * z + m[12];
  const oy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const oz = m[2] * x + m[6] * y + m[10] * z + m[14];
  const ow = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [ox, oy, oz, ow];
}

// General 4x4 matrix inverse (for unprojecting camera rays onto the 3D liquid plane)
function mat4Invert(m) {
  const inv = new Float32Array(16);
  inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
  inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
  inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
  inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
  inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
  inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
  inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
  inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
  inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
  inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
  inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
  inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
  inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
  inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
  inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
  inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];

  let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
  if (Math.abs(det) < 1e-8) return mat4Identity();
  det = 1 / det;
  for (let i = 0; i < 16; i++) inv[i] *= det;
  return inv;
}

// ================= ANALYTICAL 3D LATTE CUP PROFILE =================
// Exact shared curve used BOTH for the 3D Lathe mesh AND for exact pixel-accurate liquid clipping in GLSL!
// Cup dimensions (normalized cup units):
//   Outer rim radius = 1.00, height y = 0.00 (foot) .. 1.02 (lip)
//   Inner bowl: y in [0.14, 0.99], smooth rounded specialty latte egg-cup curve!
const CUP_RIM_Y = 1.00;
const INNER_BOTTOM_Y = 0.14;

function innerRadiusAtY(y) {
  const t = clamp((y - INNER_BOTTOM_Y) / (CUP_RIM_Y - INNER_BOTTOM_Y), 0, 1);
  // Smooth rounded bowl profile: narrow curved bottom -> wide flared specialty latte rim (0.91)
  return 0.42 + 0.49 * Math.pow(t, 0.56);
}

function outerRadiusAtY(y) {
  const t = clamp(y / CUP_RIM_Y, 0, 1);
  return 0.52 + 0.48 * Math.pow(t, 0.52);
}

// Build closed watertight 3D Lathe mesh from (r, y) profile points (counterclockwise winding -> outward normals!)
function buildLatheGeometry(profile, radialSegs = 64) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // Compute smooth 2D profile normals pointing outward
  const profNorms = [];
  for (let i = 0; i < profile.length; i++) {
    const p0 = profile[Math.max(0, i - 1)];
    const p1 = profile[Math.min(profile.length - 1, i + 1)];
    const dr = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    // Outward normal for ascending outer -> descending inner profile: (dy, -dr)
    let nr = dy;
    let ny = -dr;
    const len = Math.hypot(nr, ny) || 1;
    profNorms.push([nr / len, ny / len]);
  }

  for (let i = 0; i < profile.length; i++) {
    const [r, y, innerFlag = 0] = profile[i];
    const [nr, ny] = profNorms[i];
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(r * ca, y, r * sa);
      normals.push(nr * ca, ny, nr * sa);
      // Store (yNormalized, innerFlag) in uv for cel-shader bowl AO!
      uvs.push(y / CUP_RIM_Y, innerFlag);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < profile.length - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

function createLatteCupGeometry() {
  const profile = [];
  // 1. Center of outer flat foot
  profile.push([0.001, 0.0, 0]);
  profile.push([0.48, 0.0, 0]);
  profile.push([0.52, 0.03, 0]);
  // 2. Smooth outer specialty latte bowl wall (y: 0.05 -> 0.98)
  const outerSteps = 18;
  for (let i = 1; i <= outerSteps; i++) {
    const y = 0.04 + (i / outerSteps) * (CUP_RIM_Y - 0.06);
    profile.push([outerRadiusAtY(y), y, 0]);
  }
  // 3. Rounded thick glazed porcelain lip (semicircle from outer r=1.00 to inner r=0.91!)
  const lipMidR = 0.955;
  const lipRad = 0.045;
  const lipSteps = 8;
  for (let i = 1; i < lipSteps; i++) {
    const ang = (i / lipSteps) * Math.PI;
    const r = lipMidR + Math.cos(ang) * lipRad;
    const y = CUP_RIM_Y - 0.015 + Math.sin(ang) * (lipRad * 0.92);
    profile.push([r, y, i > lipSteps * 0.5 ? 1 : 0]);
  }
  // 4. Smooth inner ceramic bowl descending down to INNER_BOTTOM_Y (flag = 1)
  const innerSteps = 18;
  for (let i = 0; i <= innerSteps; i++) {
    const t = 1 - i / innerSteps;
    const y = INNER_BOTTOM_Y + t * (CUP_RIM_Y - 0.015 - INNER_BOTTOM_Y);
    profile.push([innerRadiusAtY(y), y, 1]);
  }
  // 5. Smooth rounded inner bottom floor
  profile.push([0.22, INNER_BOTTOM_Y - 0.01, 1]);
  profile.push([0.001, INNER_BOTTOM_Y - 0.012, 1]);

  return buildLatheGeometry(profile, 64);
}

// 3D Ergonomic Ceramic Ear Handle welded cleanly onto the LEFT side (-X) of the cup!
function createHandleGeometry() {
  // Cubic Bezier curve in XY plane (z = 0) attached at upper (-0.94, 0.80) and lower (-0.75, 0.34) cup wall
  const p0 = [-0.90, 0.80, 0];
  const p1 = [-1.42, 0.84, 0];
  const p2 = [-1.40, 0.34, 0];
  const p3 = [-0.74, 0.30, 0];

  function evalBezier(t) {
    const u = 1 - t;
    const b0 = u * u * u;
    const b1 = 3 * u * u * t;
    const b2 = 3 * u * t * t;
    const b3 = t * t * t;
    return [
      b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
      b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
      0,
    ];
  }

  function evalTangent(t) {
    const u = 1 - t;
    const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
    const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len, 0];
  }

  const segs = 28;
  const ringSegs = 16;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = evalBezier(t);
    const tang = evalTangent(t);
    // In-plane normal (perpendicular to tangent in XY plane) & binormal (Z)
    const n1 = [-tang[1], tang[0], 0];
    const n2 = [0, 0, 1];

    // Slightly flattened oval ceramic handle cross-section (wider in Z, sleeker in XY)
    const rx = 0.068;
    const rz = 0.105;

    for (let j = 0; j <= ringSegs; j++) {
      const a = (j / ringSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = c[0] + n1[0] * ca * rx + n2[0] * sa * rz;
      const py = c[1] + n1[1] * ca * rx + n2[1] * sa * rz;
      const pz = c[2] + n1[2] * ca * rx + n2[2] * sa * rz;
      positions.push(px, py, pz);

      let nx = n1[0] * ca / rx + n2[0] * sa / rz;
      let ny = n1[1] * ca / rx + n2[1] * sa / rz;
      let nz = n1[2] * ca / rx + n2[2] * sa / rz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / nl, ny / nl, nz / nl);
      uvs.push(py / CUP_RIM_Y, 0);
    }
  }

  const stride = ringSegs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

// 3D Porcelain Saucer resting flat on the sunlit café table under the cup
function createSaucerGeometry() {
  const profile = [
    [0.001, -0.14, 0],
    [0.72, -0.14, 0],
    [0.86, -0.10, 0],
    [1.36, -0.02, 0],
    [1.40, 0.03, 0],
    [1.37, 0.06, 0],
    [1.28, 0.04, 1],
    [0.78, -0.04, 1],
    [0.58, -0.06, 1],
    [0.001, -0.06, 1],
  ];
  return buildLatheGeometry(profile, 64);
}

// High-res horizontal 3D disk in XZ plane (r = 1.05) — clipped analytically in fragment shader to exact 3D cup interior!
function createLiquidDiskGeometry() {
  const rings = 20;
  const segs = 64;
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices = [];

  for (let r = 1; r <= rings; r++) {
    const rad = (r / rings) * 1.08;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      positions.push(x, 0, z);
      normals.push(0, 1, 0);
      uvs.push(x, z);
    }
  }

  // Center fan
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(0, 1 + next, 1 + s);
  }
  // Concentric rings
  for (let r = 1; r < rings; r++) {
    const base0 = 1 + (r - 1) * segs;
    const base1 = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      indices.push(base0 + s, base0 + next, base1 + s);
      indices.push(base0 + next, base1 + next, base1 + s);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

// ================= SHADERS (三渲二 CEL PORCELAIN + INVERTED-HULL OUTLINE + 3D HORIZONTAL LIQUID) =================

const CEL_VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;

uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat4 uNormalMat;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize((uNormalMat * vec4(aNormal, 0.0)).xyz);
  vUv = aUv;
  gl_Position = uMVP * vec4(aPos, 1.0);
}
`;

// Crisp 三渲二 Porcelain Cel Shader (warm sunlit ivory glaze, 3-tone cel ramp, inner bowl AO, dynamic saucer cup-shadow!)
const CEL_FRAG = `
precision highp float;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec2 vUv;

uniform vec3 uCamPos;
uniform float uIsSaucer;
uniform vec2 uCupShadowPos;
uniform float uCupTiltMag;
uniform float uSpillRisk;
uniform vec3 uCupLocalLight;

float celStep(float edge, float soft, float x) {
  return smoothstep(edge - soft, edge + soft, x);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  // Warm sunlit café window key-light from upper-left
  vec3 L = normalize(vec3(-0.52, 0.82, 0.36));

  float ndotl = dot(N, L);
  float isInner = vUv.y;
  float hNorm = clamp(vUv.x, 0.0, 1.0);

  // 3-tone anime ceramic porcelain palette
  vec3 colLit    = vec3(1.000, 0.994, 0.980);
  vec3 colMid    = vec3(0.955, 0.925, 0.882);
  vec3 colShadow = vec3(0.865, 0.818, 0.758);

  float band1 = celStep(0.18, 0.06, ndotl);
  float band2 = celStep(0.62, 0.07, ndotl);
  vec3 col = mix(colShadow, colMid, band1);
  col = mix(col, colLit, band2);

  // Inner ceramic bowl depth ambient occlusion (smooth darker cavity toward bottom of cup!)
  if (isInner > 0.5 && uIsSaucer < 0.5) {
    float depthAO = smoothstep(0.10, 0.95, hNorm);
    col *= mix(0.80, 1.0, depthAO);
    // Subtle warm coffee bounce tint near lower inner wall
    col = mix(col, vec3(0.84, 0.74, 0.63), (1.0 - depthAO) * 0.24);
  }

  // Glossy glazed ceramic anime specular highlight
  vec3 H = normalize(L + V);
  float spec = pow(max(0.0, dot(N, H)), 42.0);
  float specCel = celStep(0.54, 0.07, spec);
  col = mix(col, vec3(1.0, 1.0, 1.0), specCel * 0.55);

  // Subtle crisp rim-light along glazed porcelain edge
  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.0);
  col = mix(col, vec3(1.0, 0.996, 0.985), celStep(0.55, 0.12, fresnel) * 0.22);

  // Dynamic projected shadow of the 3D cup onto the saucer!
  if (uIsSaucer > 0.5) {
    vec2 d = vWorldPos.xz - uCupShadowPos;
    float r = length(d);
    float cupSh = 1.0 - smoothstep(0.55, 0.98 + uCupTiltMag * 0.15, r);
    col *= (1.0 - cupSh * 0.17);
    // Subtle inner saucer well ring line
    float wellRing = smoothstep(0.56, 0.585, length(vWorldPos.xz)) * (1.0 - smoothstep(0.585, 0.615, length(vWorldPos.xz)));
    col *= (1.0 - wellRing * 0.08);
  }

  // Soft warm terracotta overflow warning glow near outer rim when about to spill
  if (uIsSaucer < 0.5 && uSpillRisk > 0.1 && hNorm > 0.92) {
    col = mix(col, vec3(0.86, 0.39, 0.28), uSpillRisk * 0.45);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

// Inverted-Hull 三渲二 Anime Ink Outline Pass (renders crisp espresso-ink contours around 3D cup & handle!)
const OUTLINE_VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
uniform mat4 uMVP;
uniform float uOutlineWidth;
void main() {
  // Keep outer silhouette & rim lip bold while keeping inner bowl outline delicate so liquid meets ceramic cleanly
  float w = uOutlineWidth * mix(1.0, 0.32, step(0.5, aUv.y));
  vec3 pos = aPos + normalize(aNormal) * w;
  gl_Position = uMVP * vec4(pos, 1.0);
}
`;

const OUTLINE_FRAG = `
precision highp float;
uniform vec4 uInkColor;
void main() {
  gl_FragColor = uInkColor;
}
`;

// World-Space Horizontal 3D Coffee Liquid Surface Shader
// Analytically clips against the EXACT tilted 3D cup inner bowl profile innerRadiusAtY(y_local)!
const LIQUID_VERT = `
attribute vec3 aPos;
uniform mat4 uVP;
uniform float uLiquidY;
uniform vec2 uLiquidCenterXZ;
varying vec3 vWorldPos;
void main() {
  vec3 wp = vec3(aPos.x + uLiquidCenterXZ.x, uLiquidY, aPos.z + uLiquidCenterXZ.y);
  vWorldPos = wp;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

const LIQUID_FRAG = `
precision highp float;
varying vec3 vWorldPos;

uniform mat4 uInvCupModel;
uniform sampler2D uFluidTex;
uniform vec2 uFluidCenterXZ;
uniform float uFluidRadius;
uniform vec3 uCamPos;
uniform float uTiltMag;
uniform float uFillNorm;

float innerRadiusAtY(float y) {
  float t = clamp((y - 0.14) / (1.00 - 0.14), 0.0, 1.0);
  return 0.42 + 0.49 * pow(t, 0.56);
}

void main() {
  // Transform world-space horizontal liquid point into the tilted 3D cup's local space!
  vec3 localP = (uInvCupModel * vec4(vWorldPos, 1.0)).xyz;
  float rLocal = length(localP.xz);
  float maxR = innerRadiusAtY(localP.y);

  // Strict exact 3D intersection with tilted inner ceramic bowl & rim lip!
  if (localP.y < 0.13 || localP.y > 0.992 || rLocal > maxR + 0.008) {
    discard;
  }

  // Smooth anti-aliased edge right where liquid kisses inner porcelain wall
  float wallEdge = 1.0 - smoothstep(maxR - 0.012, maxR + 0.006, rLocal);

  // Map horizontal world XZ (centered at visible pool center) to fluid simulation UV [0, 1]
  // Note: world -Z is screen UP (+y in fluid texture), world +X is screen RIGHT (+x in fluid texture)!
  vec2 rel = (vWorldPos.xz - uFluidCenterXZ) / max(0.25, uFluidRadius);
  vec2 fluidUv = vec2(rel.x * 0.5 + 0.5, -rel.y * 0.5 + 0.5);

  // Clamp gently inside circular fluid texture
  vec2 cUv = fluidUv * 2.0 - 1.0;
  float cr = length(cUv);
  if (cr > 0.96) {
    cUv = cUv / cr * 0.96;
    fluidUv = cUv * 0.5 + 0.5;
  }

  vec4 fluidCol = texture2D(uFluidTex, fluidUv);
  vec3 col = fluidCol.rgb;

  // Authentic 3D inner-cup cast shadow onto liquid:
  // Wherever the ceramic rim towers high above the liquid (y_rim - localP.y is large), cast deeper shadow!
  float wallAbove = clamp(0.99 - localP.y, 0.0, 0.85);
  float rimProx = smoothstep(0.45, 1.0, rLocal / max(0.1, maxR));
  float bowlShadow = wallAbove * (0.20 + 0.34 * rimProx);
  col *= (1.0 - clamp(bowlShadow, 0.0, 0.36));

  // Crisp toasted espresso meniscus ring where coffee hugs the curved white ceramic wall
  float meniscus = smoothstep(0.88, 0.99, rLocal / max(0.1, maxR));
  col = mix(col, col * 0.72, meniscus * 0.45);

  // Subtle horizontal café window reflection shimmer across liquid plane
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(vec3(-0.48, 0.85, 0.34));
  float spec = pow(max(0.0, dot(N, normalize(L + V))), 48.0);
  col = mix(col, vec3(1.0, 0.99, 0.97), smoothstep(0.45, 0.62, spec) * 0.16);

  gl_FragColor = vec4(col, wallEdge);
}
`;

export class CupModel3D {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 640;
    this.canvas.height = 640;
    this.gl = null;

    // Cached camera & liquid plane state for exact 3D <-> 2D projection/raycasting
    this.viewProj = mat4Identity();
    this.invViewProj = mat4Identity();
    this.liquidY = 0.5;
    this.fluidCenterXZ = [0, 0];
    this.fluidRadius = 0.75;
    this.width = 640;
    this.height = 640;

    this.initGL();
  }

  initGL() {
    const attrs = {
      alpha: true,
      antialias: true,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: true,
    };
    const gl =
      this.canvas.getContext('webgl2', attrs) ||
      this.canvas.getContext('webgl', attrs) ||
      this.canvas.getContext('experimental-webgl', attrs);
    if (!gl) {
      console.warn('WebGL unavailable for 3D cup model.');
      return;
    }
    this.gl = gl;

    this.progCel = this.createProgram(CEL_VERT, CEL_FRAG);
    this.progOutline = this.createProgram(OUTLINE_VERT, OUTLINE_FRAG);
    this.progLiquid = this.createProgram(LIQUID_VERT, LIQUID_FRAG);

    this.meshCup = this.uploadMesh(createLatteCupGeometry());
    this.meshHandle = this.uploadMesh(createHandleGeometry());
    this.meshSaucer = this.uploadMesh(createSaucerGeometry());
    this.meshLiquid = this.uploadMesh(createLiquidDiskGeometry());

    // GPU Texture for uploading the high-res 768x768 Mathematical Marbling fluid canvas
    this.fluidTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fluidTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  }

  compileShader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('3D Cup Shader error:', gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  createProgram(vs, fs) {
    const gl = this.gl;
    const prog = gl.createProgram();
    gl.attachShader(prog, this.compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, this.compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('3D Cup Link error:', gl.getProgramInfoLog(prog));
    }
    const uniforms = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) uniforms[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return {
      prog,
      uniforms,
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNormal: gl.getAttribLocation(prog, 'aNormal'),
      aUv: gl.getAttribLocation(prog, 'aUv'),
    };
  }

  uploadMesh(geo) {
    const gl = this.gl;
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.uvs, gl.STATIC_DRAW);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

    return { posBuf, normBuf, uvBuf, idxBuf, count: geo.indices.length };
  }

  bindMesh(mesh, prog) {
    const gl = this.gl;
    if (prog.aPos >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
      gl.enableVertexAttribArray(prog.aPos);
      gl.vertexAttribPointer(prog.aPos, 3, gl.FLOAT, false, 0, 0);
    }
    if (prog.aNormal >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
      gl.enableVertexAttribArray(prog.aNormal);
      gl.vertexAttribPointer(prog.aNormal, 3, gl.FLOAT, false, 0, 0);
    }
    if (prog.aUv >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuf);
      gl.enableVertexAttribArray(prog.aUv);
      gl.vertexAttribPointer(prog.aUv, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
  }

  /**
   * Compute cup transform, world-space horizontal liquid plane, and responsive camera framing
   * so the entire 3D cup + handle + saucer fits cleanly on BOTH portrait phones and wide desktops!
   */
  computeScene(width, height, state) {
    const aspect = Math.max(0.35, width / Math.max(1, height));
    const tiltX = clamp(state.tiltX || 0, -1, 1);
    const tiltY = clamp(state.tiltY || 0, -1, 1);
    const tiltMag = Math.min(1, Math.hypot(tiltX, tiltY));
    const fill = clamp(state.fill ?? 0.35, 0.28, 1.0);
    const fillNorm = clamp((fill - 0.28) / 0.72, 0, 1);

    // Real 3D rotation of the coffee cup in your left hand (up to ~38° physical tilt!)
    // Positive tiltX (rolling phone right) -> rotates cup clockwise around Z (-rotZ)!
    // Positive tiltY (tilting phone bottom down) -> rotates cup toward viewer (+rotX)!
    const maxTiltRad = 0.66; // ~38° real 3D rotation!
    const rotZ = -tiltX * maxTiltRad;
    const rotX = tiltY * maxTiltRad;

    // Lift the cup slightly off the saucer when tilted so the bottom edge never clips through the saucer!
    const liftY = 0.04 + Math.sin(tiltMag * maxTiltRad) * 0.42;

    // Pivot smoothly around cup center (0, 0.50, 0) so tilting stays balanced in center of screen!
    const pivotUp = mat4Translate(0, 0.50 + liftY, 0);
    const rotMat = mat4Mul(mat4RotX(rotX), mat4RotZ(rotZ));
    const pivotDown = mat4Translate(0, -0.50, 0);
    const cupModel = mat4Mul(mat4Mul(pivotUp, rotMat), pivotDown);
    const invCupModel = mat4InvertRigid(cupModel);

    // Compute world-space horizontal liquid height Y:
    // Find the lowest rim lip point of the tilted cup so liquid never exceeds rim (unless overflowing)
    // Sample 16 rim points to get exact lowest rim Y and cup-interior center at liquidY!
    let lowestRimY = 10;
    let lowestBottomY = 10;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rx = Math.cos(a) * 0.90;
      const rz = Math.sin(a) * 0.90;
      const wpRim = mat4TransformPoint(cupModel, rx, 0.985, rz);
      if (wpRim[1] < lowestRimY) lowestRimY = wpRim[1];

      const bx = Math.cos(a) * 0.42;
      const bz = Math.sin(a) * 0.42;
      const wpBot = mat4TransformPoint(cupModel, bx, 0.16, bz);
      if (wpBot[1] < lowestBottomY) lowestBottomY = wpBot[1];
    }

    // Center of inner cup at current fill level (before tilt adjustment)
    const minY = lowestBottomY + 0.14;
    const maxY = lowestRimY - 0.018;
    // As fill rises 0 -> 1, liquid rises from deep bottom right up to the lowest tilted rim lip!
    const liquidY = lerp(minY, maxY, Math.pow(fillNorm, 0.85));

    // Compute exact horizontal bounding center & radius of the coffee surface at world height `liquidY`
    // by sampling local bowl cross-section points that intersect y = liquidY
    let minX = 10, maxX = -10, minZ = 10, maxZ = -10;
    let found = false;
    for (let iy = 0; iy <= 14; iy++) {
      const ly = INNER_BOTTOM_Y + (iy / 14) * (0.985 - INNER_BOTTOM_Y);
      const lr = innerRadiusAtY(ly);
      for (let is = 0; is < 24; is++) {
        const a = (is / 24) * Math.PI * 2;
        const wp = mat4TransformPoint(cupModel, Math.cos(a) * lr, ly, Math.sin(a) * lr);
        if (Math.abs(wp[1] - liquidY) < 0.09) {
          if (wp[0] < minX) minX = wp[0];
          if (wp[0] > maxX) maxX = wp[0];
          if (wp[2] < minZ) minZ = wp[2];
          if (wp[2] > maxZ) maxZ = wp[2];
          found = true;
        }
      }
    }
    const fluidCenterXZ = found ? [(minX + maxX) * 0.5, (minZ + maxZ) * 0.5] : [0, 0];
    const fluidRadius = found
      ? clamp(Math.max(maxX - minX, maxZ - minZ) * 0.52, 0.44, 0.92)
      : 0.72;

    // Responsive 3D Perspective Camera:
    // Top-down barista POV (slightly angled ~14° from vertical so 3D cup depth & rim thickness look lush!)
    // Automatically zooms back smoothly on narrow portrait phone screens so saucer + handle NEVER clip off edges!
    const fovY = 34 * (Math.PI / 180);
    const neededRadius = 1.60; // saucer (1.40) + handle & tilt breathing room without clipping portrait edges
    const halfTanY = Math.tan(fovY * 0.5);
    const halfTanX = halfTanY * aspect;
    const minTan = Math.min(halfTanX, halfTanY);
    const camDist = (neededRadius / minTan) * (state.isResult ? 1.06 : 1.04);

    // Shift camera target slightly when in Result screen (lifts cup up above bottom result card!)
    const targetZ = state.isResult ? 0.34 : 0.04;
    const camPos = [0.0, camDist * 0.97, targetZ + camDist * 0.24];
    const target = [-0.04, 0.48, targetZ];

    const proj = mat4Perspective(fovY, aspect, 0.2, 40.0);
    const view = mat4LookAt(camPos, target, [0, 0, -1]);
    const viewProj = mat4Mul(proj, view);
    const invViewProj = mat4Invert(viewProj);

    // Cup shadow center projected onto saucer plane
    const cupCenterW = mat4TransformPoint(cupModel, 0, 0.45, 0);
    const cupShadowPos = [cupCenterW[0] + 0.16, cupCenterW[2] + 0.18];

    return {
      cupModel,
      invCupModel,
      saucerModel: mat4Identity(),
      viewProj,
      invViewProj,
      camPos,
      liquidY,
      fluidCenterXZ,
      fluidRadius,
      cupShadowPos,
      tiltMag,
      fillNorm,
    };
  }

  render(width, height, dpr, fluidCanvas, state) {
    if (!this.gl || width < 2 || height < 2) return null;
    const gl = this.gl;
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.width = width;
    this.height = height;

    const sc = this.computeScene(width, height, state);
    this.viewProj = sc.viewProj;
    this.invViewProj = sc.invViewProj;
    this.liquidY = sc.liquidY;
    this.fluidCenterXZ = sc.fluidCenterXZ;
    this.fluidRadius = sc.fluidRadius;

    gl.viewport(0, 0, pw, ph);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    const drawCelMesh = (mesh, model, isSaucer, outlineW = 0.024) => {
      const mvp = mat4Mul(sc.viewProj, model);

      // Pass 1: Inverted-Hull 三渲二 Ink Outline (front-face culled, extruded along normal!)
      gl.cullFace(gl.FRONT);
      gl.useProgram(this.progOutline.prog);
      gl.uniformMatrix4fv(this.progOutline.uniforms.uMVP, false, mvp);
      gl.uniform1f(this.progOutline.uniforms.uOutlineWidth, outlineW);
      gl.uniform4f(this.progOutline.uniforms.uInkColor, 0.18, 0.125, 0.094, 1.0);
      this.bindMesh(mesh, this.progOutline);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);

      // Pass 2: 3-Tone Anime Porcelain Cel Shading (back-face culled!)
      gl.cullFace(gl.BACK);
      gl.useProgram(this.progCel.prog);
      gl.uniformMatrix4fv(this.progCel.uniforms.uMVP, false, mvp);
      gl.uniformMatrix4fv(this.progCel.uniforms.uModel, false, model);
      gl.uniformMatrix4fv(this.progCel.uniforms.uNormalMat, false, model);
      gl.uniform3fv(this.progCel.uniforms.uCamPos, sc.camPos);
      gl.uniform1f(this.progCel.uniforms.uIsSaucer, isSaucer ? 1.0 : 0.0);
      gl.uniform2fv(this.progCel.uniforms.uCupShadowPos, sc.cupShadowPos);
      gl.uniform1f(this.progCel.uniforms.uCupTiltMag, sc.tiltMag);
      gl.uniform1f(this.progCel.uniforms.uSpillRisk, state.spillRisk || 0);
      this.bindMesh(mesh, this.progCel);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    };

    // 1. Render 3D Porcelain Saucer (flat on café table)
    drawCelMesh(this.meshSaucer, sc.saucerModel, true, 0.022);

    // 2. Render 3D Tilted Latte Cup + Welded Ceramic Handle (real Z-buffer occlusion!)
    drawCelMesh(this.meshCup, sc.cupModel, false, 0.022);
    drawCelMesh(this.meshHandle, sc.cupModel, false, 0.018);

    // 3. Upload latest 768x768 Mathematical Marbling Fluid Canvas & Render Horizontal 3D Coffee Surface!
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fluidTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fluidCanvas);

    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.progLiquid.prog);
    gl.uniformMatrix4fv(this.progLiquid.uniforms.uVP, false, sc.viewProj);
    gl.uniformMatrix4fv(this.progLiquid.uniforms.uInvCupModel, false, sc.invCupModel);
    gl.uniform1f(this.progLiquid.uniforms.uLiquidY, sc.liquidY);
    gl.uniform2fv(this.progLiquid.uniforms.uLiquidCenterXZ, sc.fluidCenterXZ);
    gl.uniform2fv(this.progLiquid.uniforms.uFluidCenterXZ, sc.fluidCenterXZ);
    gl.uniform1f(this.progLiquid.uniforms.uFluidRadius, sc.fluidRadius);
    gl.uniform3fv(this.progLiquid.uniforms.uCamPos, sc.camPos);
    gl.uniform1f(this.progLiquid.uniforms.uTiltMag, sc.tiltMag);
    gl.uniform1f(this.progLiquid.uniforms.uFillNorm, sc.fillNorm);
    gl.uniform1i(this.progLiquid.uniforms.uFluidTex, 0);
    this.bindMesh(this.meshLiquid, this.progLiquid);
    gl.drawElements(gl.TRIANGLES, this.meshLiquid.count, gl.UNSIGNED_SHORT, 0);

    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);

    return sc;
  }

  // Exact 3D -> 2D screen projection of normalized liquid coords (nx, ny) in [-1, 1] (+y = upward / -Z)
  projectLiquidPoint(nx, ny) {
    const wx = this.fluidCenterXZ[0] + nx * this.fluidRadius * 0.90;
    const wz = this.fluidCenterXZ[1] - ny * this.fluidRadius * 0.90;
    const wy = this.liquidY;
    const clip = mat4TransformPoint(this.viewProj, wx, wy, wz);
    const w = Math.abs(clip[3]) > 1e-5 ? clip[3] : 1;
    const ndcX = clip[0] / w;
    const ndcY = clip[1] / w;
    return {
      x: (ndcX * 0.5 + 0.5) * this.width,
      y: (0.5 - ndcY * 0.5) * this.height,
    };
  }

  // Exact 2D screen -> 3D horizontal liquid plane raycast returning normalized liquid coords [-1, 1]
  unprojectScreenToLiquid(sx, sy) {
    const ndcX = (sx / Math.max(1, this.width)) * 2 - 1;
    const ndcY = 1 - (sy / Math.max(1, this.height)) * 2;
    const nearP = mat4TransformPoint(this.invViewProj, ndcX, ndcY, -1);
    const farP = mat4TransformPoint(this.invViewProj, ndcX, ndcY, 1);

    const n0 = [nearP[0] / nearP[3], nearP[1] / nearP[3], nearP[2] / nearP[3]];
    const f0 = [farP[0] / farP[3], farP[1] / farP[3], farP[2] / farP[3]];
    const dirY = f0[1] - n0[1];
    const t = Math.abs(dirY) > 1e-5 ? (this.liquidY - n0[1]) / dirY : 0;
    const wx = n0[0] + (f0[0] - n0[0]) * t;
    const wz = n0[2] + (f0[2] - n0[2]) * t;

    const nx = (wx - this.fluidCenterXZ[0]) / Math.max(0.2, this.fluidRadius * 0.90);
    const ny = -(wz - this.fluidCenterXZ[1]) / Math.max(0.2, this.fluidRadius * 0.90);
    const r = Math.hypot(nx, ny);
    if (r > 0.94) return { x: (nx / r) * 0.94, y: (ny / r) * 0.94 };
    return { x: nx, y: ny };
  }

  // Project arbitrary 3D world point (used for placing gauges cleanly below the saucer!)
  projectWorldPoint(wx, wy, wz) {
    const clip = mat4TransformPoint(this.viewProj, wx, wy, wz);
    const w = Math.abs(clip[3]) > 1e-5 ? clip[3] : 1;
    return {
      x: ((clip[0] / w) * 0.5 + 0.5) * this.width,
      y: (0.5 - (clip[1] / w) * 0.5) * this.height,
    };
  }
}
