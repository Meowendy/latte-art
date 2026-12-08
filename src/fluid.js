// High-Resolution WebGL GPU Navier-Stokes Latte Art Fluid Engine
// with Anti-Aliased Cel-Shaded (三渲二) Fragment Rendering — Zero Mosaic

const SIM_RES = 192;
const DYE_RES = 512;
const PRESSURE_ITERS = 16;

const BASE_VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Initial rich dark espresso crema with subtle organic swirl texture
const INIT_DYE_FRAG = `
precision highp float;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  // Subtle freshly pulled espresso crema marbling
  float n1 = noise(p * 4.2 + vec2(cos(a) * 0.6, sin(a) * 0.6));
  float n2 = noise(p * 8.5 + vec2(n1 * 1.4, -n1 * 1.1));
  float swirl = clamp(0.38 + 0.34 * n1 + 0.22 * n2 - 0.14 * r, 0.0, 1.0);
  // R = foam (0), G = baseMix (0.04 fresh espresso), B = cremaSwirl, A = ripple (0)
  gl_FragColor = vec4(0.0, 0.04, swirl, 0.0);
}
`;

const CLEAR_FRAG = `
precision highp float;
uniform vec4 uValue;
void main() {
  gl_FragColor = uValue;
}
`;

// Semi-Lagrangian advection (supports both signed encoded and float FBOs)
const ADVECT_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uDissipation;
uniform float uVelScale;
uniform float uIsVelocity;

vec2 decodeVel(vec2 raw) {
  return (raw - vec2(uVelScale > 0.0 ? 0.5 : 0.0)) * (uVelScale > 0.0 ? uVelScale : 1.0);
}
vec2 encodeVel(vec2 v) {
  return uVelScale > 0.0 ? clamp(v / uVelScale + 0.5, vec2(0.0), vec2(1.0)) : v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 0.995) {
    if (uIsVelocity > 0.5) {
      gl_FragColor = vec4(encodeVel(vec2(0.0)), 0.5, 1.0);
    } else {
      vec4 cur = texture2D(uSource, vUv);
      gl_FragColor = vec4(cur.rgb * 0.98, 0.0);
    }
    return;
  }

  vec2 vel = decodeVel(texture2D(uVelocity, vUv).xy);
  // Midpoint (RK2) backtrace for sharper, less diffusive latte art ribbons!
  vec2 midUv = clamp(vUv - 0.5 * uDt * vel, vec2(0.002), vec2(0.998));
  vec2 midVel = decodeVel(texture2D(uVelocity, midUv).xy);
  vec2 prevUv = vUv - uDt * midVel;

  // Keep backtrace inside the circular cup wall
  vec2 prevP = prevUv * 2.0 - 1.0;
  float pr = length(prevP);
  if (pr > 0.975) {
    prevP = prevP / pr * 0.975;
    prevUv = prevP * 0.5 + 0.5;
  }

  vec4 src = texture2D(uSource, prevUv);
  if (uIsVelocity > 0.5) {
    vec2 sv = decodeVel(src.xy) * uDissipation;
    // Soft no-penetration damping near circular cup wall
    float wall = smoothstep(0.99, 0.88, r);
    sv *= wall;
    gl_FragColor = vec4(encodeVel(sv), 0.5, 1.0);
  } else {
    // Dye channels: R=foam (preserve crispness!), G=baseMix, B=cremaSwirl, A=ripple (decays)
    float foam = clamp(src.r * uDissipation, 0.0, 1.0);
    float baseMix = clamp(src.g, 0.0, 1.0);
    float swirl = clamp(src.b, 0.0, 1.0);
    float ripple = clamp(src.a * 0.90, 0.0, 1.0);
    gl_FragColor = vec4(foam, baseMix, swirl, ripple);
  }
}
`;

// Inject pour velocity (radial bloom + directional jet + swirl + tilt gravity)
const SPLAT_VEL_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uPoint;
uniform vec2 uJetVel;
uniform float uRadius;
uniform float uRadialForce;
uniform float uSwirlForce;
uniform vec2 uTiltForce;
uniform float uActive;
uniform float uVelScale;
uniform float uDt;

vec2 decodeVel(vec2 raw) {
  return (raw - vec2(uVelScale > 0.0 ? 0.5 : 0.0)) * (uVelScale > 0.0 ? uVelScale : 1.0);
}
vec2 encodeVel(vec2 v) {
  if (uVelScale > 0.0) {
    return clamp(v / uVelScale + 0.5, vec2(0.0), vec2(1.0));
  }
  return v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  vec2 vel = decodeVel(texture2D(uVelocity, vUv).xy);

  if (r < 0.98) {
    // Gentle tilt gravity (stronger in center, soft near wall)
    float cupMask = smoothstep(0.98, 0.72, r);
    vel += uTiltForce * uDt * cupMask;

    if (uActive > 0.5) {
      vec2 d = p - uPoint;
      float dist2 = dot(d, d);
      float rad = max(0.012, uRadius);
      float w = exp(-dist2 / (rad * rad));

      // 1. Directional pitcher jet (pushes/cuts foam along hand trajectory)
      vel += uJetVel * w * uDt;

      // 2. Radial outward expansion (makes low pours bloom into smooth round lobes & wrap tulip layers!)
      float dist = sqrt(dist2) + 0.008;
      vec2 dir = d / dist;
      float ring = exp(-dist2 / (rad * rad * 1.65)) * smoothstep(0.0, rad * 0.45, dist);
      vel += dir * uRadialForce * ring * uDt;

      // 3. Swirling tangential vortex (for Stage 1 high circular fusion!)
      vec2 tang = vec2(-dir.y, dir.x);
      float swirlW = exp(-dist2 / (rad * rad * 3.8)) * smoothstep(0.0, rad * 0.55, dist);
      vel += tang * uSwirlForce * swirlW * uDt;
    }

    // Clamp max velocity for stability
    float spd = length(vel);
    if (spd > 6.0) vel = vel / spd * 6.0;

    // Enforce circular wall slip boundary (cancel outward normal velocity near rim)
    if (r > 0.86) {
      vec2 n = p / max(0.001, r);
      float outDot = dot(vel, n);
      if (outDot > 0.0) {
        vel -= n * outDot * smoothstep(0.86, 0.97, r);
      }
    }
  } else {
    vel = vec2(0.0);
  }

  gl_FragColor = vec4(encodeVel(vel), 0.5, 1.0);
}
`;

// Inject milk fusion & white microfoam into the 512x512 dye texture
const SPLAT_DYE_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDye;
uniform vec2 uPoint;
uniform float uRadius;
uniform float uFoamAdd;
uniform float uFoamDissolve;
uniform float uMixAdd;
uniform float uSwirlAdd;
uniform float uRippleAdd;
uniform float uActive;
uniform float uDt;
uniform float uTime;

void main() {
  vec4 dye = texture2D(uDye, vUv);
  if (uActive < 0.5) {
    gl_FragColor = dye;
    return;
  }

  vec2 p = vUv * 2.0 - 1.0;
  vec2 d = p - uPoint;
  float dist2 = dot(d, d);
  float rad = max(0.01, uRadius);

  // Soft Gaussian core for velvety microfoam
  float gFoam = exp(-dist2 / (rad * rad));
  // Wider Gaussian for deep milk-espresso fusion beneath surface
  float mixRad = rad * 3.4 + 0.24;
  float gMix = exp(-dist2 / (mixRad * mixRad));

  // Ripple ring at pour entry point
  float dist = sqrt(dist2);
  float ring = exp(-pow((dist - rad * 1.15) / (rad * 0.55 + 0.015), 2.0));

  float foam = dye.r;
  float baseMix = dye.g;
  float swirl = dye.b;
  float ripple = dye.a;

  // High pour dives beneath crema: increases baseMix and subtly dissolves surface foam right at jet
  baseMix = clamp(baseMix + gMix * uMixAdd * uDt, 0.0, 1.0);

  // Add subtle golden-dark marbling wave while fusing (guarded atan avoids 0/0 NaN)
  float ang = atan(d.y, d.x + 0.00001);
  float wave = 0.5 + 0.5 * sin(dist * 22.0 - uTime * 8.0 + ang * 2.0);
  swirl = clamp(mix(swirl, wave, clamp(gMix * uSwirlAdd * uDt, 0.0, 0.5)), 0.0, 1.0);

  // Dissolve foam slightly when high thin stream pierces (e.g. fusion or high cut-through!)
  if (uFoamDissolve > 0.0) {
    foam = max(0.0, foam - gFoam * uFoamDissolve * uDt);
  }

  // Deposit silky floating white microfoam on low pour!
  if (uFoamAdd > 0.0) {
    foam = clamp(foam + gFoam * uFoamAdd * uDt * (1.0 - 0.35 * foam), 0.0, 1.0);
  }

  // Concentric surface ripple for glossy cel specular
  ripple = clamp(ripple + ring * uRippleAdd * uDt, 0.0, 1.0);

  gl_FragColor = vec4(foam, baseMix, swirl, ripple);
}
`;

// Curl / vorticity computation
const CURL_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uVelScale;

vec2 sampleVel(vec2 uv) {
  vec2 v = texture2D(uVelocity, uv).xy;
  return (v - vec2(uVelScale > 0.0 ? 0.5 : 0.0)) * (uVelScale > 0.0 ? uVelScale : 1.0);
}

void main() {
  float L = sampleVel(vUv - vec2(uTexelSize.x, 0.0)).y;
  float R = sampleVel(vUv + vec2(uTexelSize.x, 0.0)).y;
  float B = sampleVel(vUv - vec2(0.0, uTexelSize.y)).x;
  float T = sampleVel(vUv + vec2(0.0, uTexelSize.y)).x;
  float curl = 0.5 * ((R - L) - (T - B));
  if (uVelScale > 0.0) {
    gl_FragColor = vec4(clamp(curl / 20.0 + 0.5, 0.0, 1.0), 0.0, 0.0, 1.0);
  } else {
    gl_FragColor = vec4(curl, 0.0, 0.0, 1.0);
  }
}
`;

// Subtle vorticity confinement so crema swirls & rosetta curls feel organically alive
const VORTICITY_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform vec2 uTexelSize;
uniform float uCurlStrength;
uniform float uDt;
uniform float uVelScale;

float sampleCurl(vec2 uv) {
  float c = texture2D(uCurl, uv).x;
  return uVelScale > 0.0 ? (c - 0.5) * 20.0 : c;
}
vec2 decodeVel(vec2 raw) {
  return (raw - vec2(uVelScale > 0.0 ? 0.5 : 0.0)) * (uVelScale > 0.0 ? uVelScale : 1.0);
}
vec2 encodeVel(vec2 v) {
  return uVelScale > 0.0 ? clamp(v / uVelScale + 0.5, vec2(0.0), vec2(1.0)) : v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  vec2 vel = decodeVel(texture2D(uVelocity, vUv).xy);
  if (length(p) < 0.94) {
    float L = abs(sampleCurl(vUv - vec2(uTexelSize.x, 0.0)));
    float R = abs(sampleCurl(vUv + vec2(uTexelSize.x, 0.0)));
    float B = abs(sampleCurl(vUv - vec2(0.0, uTexelSize.y)));
    float T = abs(sampleCurl(vUv + vec2(0.0, uTexelSize.y)));
    float C = sampleCurl(vUv);
    vec2 force = 0.5 * vec2(T - B, L - R);
    force /= (length(force) + 0.0001);
    force *= uCurlStrength * C;
    vel += force * uDt;
  }
  gl_FragColor = vec4(encodeVel(vel), 0.5, 1.0);
}
`;

// Velocity divergence for incompressible projection
const DIVERGENCE_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uVelScale;

vec2 sampleVel(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  if (length(p) > 0.98) return vec2(0.0);
  vec2 v = texture2D(uVelocity, uv).xy;
  return (v - vec2(uVelScale > 0.0 ? 0.5 : 0.0)) * (uVelScale > 0.0 ? uVelScale : 1.0);
}

void main() {
  float L = sampleVel(vUv - vec2(uTexelSize.x, 0.0)).x;
  float R = sampleVel(vUv + vec2(uTexelSize.x, 0.0)).x;
  float B = sampleVel(vUv - vec2(0.0, uTexelSize.y)).y;
  float T = sampleVel(vUv + vec2(0.0, uTexelSize.y)).y;
  float div = 0.5 * (R - L + T - B);
  if (uVelScale > 0.0) {
    gl_FragColor = vec4(clamp(div / 10.0 + 0.5, 0.0, 1.0), 0.0, 0.0, 1.0);
  } else {
    gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
  }
}
`;

// Jacobi pressure solver
const PRESSURE_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexelSize;
uniform float uVelScale;

float sampleP(vec2 uv) {
  float p = texture2D(uPressure, uv).x;
  return uVelScale > 0.0 ? (p - 0.5) * 10.0 : p;
}

void main() {
  float L = sampleP(vUv - vec2(uTexelSize.x, 0.0));
  float R = sampleP(vUv + vec2(uTexelSize.x, 0.0));
  float B = sampleP(vUv - vec2(0.0, uTexelSize.y));
  float T = sampleP(vUv + vec2(0.0, uTexelSize.y));
  float div = texture2D(uDivergence, vUv).x;
  if (uVelScale > 0.0) div = (div - 0.5) * 10.0;
  float p = (L + R + B + T - div) * 0.25;
  if (uVelScale > 0.0) {
    gl_FragColor = vec4(clamp(p / 10.0 + 0.5, 0.0, 1.0), 0.0, 0.0, 1.0);
  } else {
    gl_FragColor = vec4(p, 0.0, 0.0, 1.0);
  }
}
`;

// Subtract pressure gradient to enforce div(v) = 0 (this creates authentic tulip wrapping & heart lobes!)
const GRAD_SUB_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uVelScale;

float sampleP(vec2 uv) {
  float p = texture2D(uPressure, uv).x;
  return uVelScale > 0.0 ? (p - 0.5) * 10.0 : p;
}
vec2 decodeVel(vec2 raw) {
  return (raw - vec2(uVelScale > 0.0 ? 0.5 : 0.0)) * (uVelScale > 0.0 ? uVelScale : 1.0);
}
vec2 encodeVel(vec2 v) {
  return uVelScale > 0.0 ? clamp(v / uVelScale + 0.5, vec2(0.0), vec2(1.0)) : v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 0.985) {
    gl_FragColor = vec4(encodeVel(vec2(0.0)), 0.5, 1.0);
    return;
  }
  float L = sampleP(vUv - vec2(uTexelSize.x, 0.0));
  float R = sampleP(vUv + vec2(uTexelSize.x, 0.0));
  float B = sampleP(vUv - vec2(0.0, uTexelSize.y));
  float T = sampleP(vUv + vec2(0.0, uTexelSize.y));
  vec2 vel = decodeVel(texture2D(uVelocity, vUv).xy);
  vel -= vec2(R - L, T - B) * 0.5;
  // Circular boundary slip enforcement
  if (r > 0.88) {
    vec2 n = p / max(0.001, r);
    float outDot = dot(vel, n);
    if (outDot > 0.0) vel -= n * outDot * smoothstep(0.88, 0.98, r);
  }
  gl_FragColor = vec4(encodeVel(vel), 0.5, 1.0);
}
`;

// Refined 三渲二 (Anime Cel-Shaded) Coffee Surface Fragment Shader — Full Resolution, ZERO Mosaic!
const DISPLAY_FRAG = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
varying vec2 vUv;
uniform sampler2D uDye;
uniform vec2 uDyeTexel;
uniform vec2 uTilt;
uniform float uFill;
uniform float uTime;

// Smooth Catmull-Rom-inspired 5-tap bicubic sharpening sample to eliminate any bilinear blur or grid look
vec4 sampleSmooth(vec2 uv) {
  vec4 c  = texture2D(uDye, uv);
  vec4 l  = texture2D(uDye, uv - vec2(uDyeTexel.x, 0.0));
  vec4 r  = texture2D(uDye, uv + vec2(uDyeTexel.x, 0.0));
  vec4 b  = texture2D(uDye, uv - vec2(0.0, uDyeTexel.y));
  vec4 t  = texture2D(uDye, uv + vec2(0.0, uDyeTexel.y));
  return c * 0.56 + (l + r + b + t) * 0.11;
}

// Smooth anti-aliased cel step (anime hand-drawn edge quality, never jagged!)
float celStep(float edge, float softness, float x) {
  return smoothstep(edge - softness, edge + softness, x);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  // Soft anti-aliased circular edge
  float alpha = 1.0 - smoothstep(0.985, 1.0, r);
  if (alpha <= 0.001) discard;

  vec4 dye = sampleSmooth(vUv);
  float foam = clamp(dye.r, 0.0, 1.0);
  float baseMix = clamp(dye.g, 0.0, 1.0);
  float swirl = clamp(dye.b, 0.0, 1.0);
  float ripple = clamp(dye.a, 0.0, 1.0);

  // Surface height gradient for realistic 3D microfoam & ripple normals
  float hL = texture2D(uDye, vUv - vec2(uDyeTexel.x * 2.0, 0.0)).r * 0.8 + texture2D(uDye, vUv - vec2(uDyeTexel.x * 2.0, 0.0)).a * 0.5;
  float hR = texture2D(uDye, vUv + vec2(uDyeTexel.x * 2.0, 0.0)).r * 0.8 + texture2D(uDye, vUv + vec2(uDyeTexel.x * 2.0, 0.0)).a * 0.5;
  float hB = texture2D(uDye, vUv - vec2(0.0, uDyeTexel.y * 2.0)).r * 0.8 + texture2D(uDye, vUv - vec2(0.0, uDyeTexel.y * 2.0)).a * 0.5;
  float hT = texture2D(uDye, vUv + vec2(0.0, uDyeTexel.y * 2.0)).r * 0.8 + texture2D(uDye, vUv + vec2(0.0, uDyeTexel.y * 2.0)).a * 0.5;

  // Meniscus dome + tilt + foam relief normal
  vec3 normal = normalize(vec3(
    (hL - hR) * 1.45 - p.x * 0.28 + uTilt.x * 0.22,
    (hB - hT) * 1.45 - p.y * 0.28 - uTilt.y * 0.22,
    1.0
  ));

  // Warm café window light from upper-left
  vec3 lightDir = normalize(vec3(-0.48, 0.56, 0.68));
  float ndotl = dot(normal, lightDir);

  // Subtle 3-tone anime cel lighting factor (smoothly anti-aliased transitions!)
  float celLit = 0.52
    + 0.28 * celStep(0.36, 0.09, ndotl)
    + 0.20 * celStep(0.72, 0.08, ndotl);

  // --- 1. ESPRESSO TO FUSED CREMA BASE PALETTE ---
  // Fresh dark roasted espresso (baseMix = 0)
  vec3 espDark   = vec3(0.185, 0.090, 0.045);
  vec3 espMid    = vec3(0.305, 0.155, 0.075);
  vec3 espLight  = vec3(0.455, 0.245, 0.120);

  // Silky fused golden-hazelnut café latte canvas (baseMix = 1)
  vec3 fuseDark  = vec3(0.515, 0.295, 0.145);
  vec3 fuseMid   = vec3(0.685, 0.425, 0.220);
  vec3 fuseLight = vec3(0.805, 0.545, 0.305);

  vec3 baseDark  = mix(espDark,  fuseDark,  smoothstep(0.0, 0.95, baseMix));
  vec3 baseMid   = mix(espMid,   fuseMid,   smoothstep(0.0, 0.95, baseMix));
  vec3 baseLight = mix(espLight, fuseLight, smoothstep(0.0, 0.95, baseMix));

  // Organic crema swirl bands (visible when fusing, gently unifying into silky caramel)
  float swirlBand = celStep(0.48, 0.18, swirl) * (1.0 - 0.38 * baseMix);
  vec3 cremaCol = mix(baseMid, baseLight, swirlBand * 0.55);
  cremaCol = mix(baseDark, cremaCol, celStep(0.28, 0.14, ndotl + 0.12 * swirl));

  // Slight toasted edge ring around outer cup meniscus (classic espresso crema collar!)
  float rimCollar = smoothstep(0.78, 0.97, r);
  cremaCol = mix(cremaCol, baseDark * 0.88, rimCollar * 0.38);

  // --- 2. TOASTED CREMA HALO AROUND MICROFOAM (Tiger-stripe realism in anime style!) ---
  float haloMask = smoothstep(0.14, 0.36, foam) * (1.0 - smoothstep(0.50, 0.72, foam));
  vec3 haloCol = mix(vec3(0.42, 0.20, 0.08), vec3(0.58, 0.31, 0.13), baseMix);
  vec3 col = mix(cremaCol, haloCol, haloMask * 0.56);

  // --- 3. VELVETY CEL-SHADED WHITE MICROFOAM ---
  // Crisp yet anti-aliased multi-band anime foam ramp (ZERO mosaic!)
  // Higher foamBody threshold preserves delicate golden-crema veins between Tulip petals & Rosetta leaves!
  float foamSoft = celStep(0.40, 0.10, foam);
  float foamBody = celStep(0.60, 0.072, foam);
  float foamPeak = celStep(0.80, 0.08, foam);

  // Warm ivory-milk palette shaded by cel lighting
  vec3 milkShadow = vec3(0.885, 0.835, 0.760);
  vec3 milkMid    = vec3(0.968, 0.945, 0.902);
  vec3 milkBright = vec3(1.000, 0.992, 0.972);

  vec3 milkCol = mix(milkShadow, milkMid, celStep(0.55, 0.16, celLit));
  milkCol = mix(milkCol, milkBright, celStep(0.82, 0.12, celLit + foamPeak * 0.16));

  // Soft milky veil where thin foam blends into crema
  vec3 veilCol = mix(baseLight, milkShadow, 0.38);
  col = mix(col, veilCol, foamSoft * 0.42);
  // Main crisp velvety white microfoam
  col = mix(col, milkCol, foamBody);

  // --- 4. GLOSSY ANIME SPECULAR & INNER CUP SHADOW ---
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + viewDir);
  float spec = pow(max(0.0, dot(normal, halfVec)), 36.0);
  // Crisp anime highlight gleam on glossy microfoam & pour ripples
  float specCel = celStep(0.52, 0.09, spec + ripple * 0.35);
  col = mix(col, vec3(1.0, 0.995, 0.985), specCel * (0.32 + 0.28 * foamBody));

  // Subtle curved glossy meniscus reflection on top-left edge
  float arcSpec = smoothstep(0.82, 0.93, r) * (1.0 - smoothstep(0.94, 0.985, r))
    * smoothstep(0.32, 0.78, dot(normalize(p + 0.0001), normalize(vec2(-0.65, 0.76))));
  col = mix(col, vec3(1.0, 0.985, 0.96), arcSpec * 0.42);

  // Inner ceramic cup cast shadow on the lower-right crescent (deeper when cup is less full!)
  float depthShadow = (1.0 - smoothstep(0.28, 0.95, uFill)) * 0.55 + 0.28;
  vec2 shadowDir = normalize(vec2(0.58, -0.62) - uTilt * 0.35);
  float rimShadow = smoothstep(0.58, 0.98, r) * smoothstep(0.05, 0.75, dot(p, shadowDir));
  col *= (1.0 - rimShadow * 0.26 * depthShadow);

  gl_FragColor = vec4(col, alpha);
}
`;

export class LatteFluidEngine {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = DYE_RES;
    this.canvas.height = DYE_RES;

    this.gl = null;
    this.isWebGL2 = false;
    this.useFloat = false;
    this.velScale = 0.0; // 0 => native float/half-float; >0 => RGBA8 encoded range [-velScale/2, +velScale/2]
    this.time = 0;

    // Track pour dynamics for authentic fluid physics
    this.lastPourX = 0;
    this.lastPourY = 0;
    this.hasLastPour = false;
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.swirlAccum = 0;

    // Lightweight state metrics (avoid heavy GPU readPixels every frame)
    this.fusionEnergy = 0;
    this.foamAmount = 0;
    this.totalSwirl = 0;

    this.initGL();
  }

  initGL() {
    const attrs = {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: true,
    };

    let gl = this.canvas.getContext('webgl2', attrs);
    if (gl) {
      this.isWebGL2 = true;
    } else {
      gl = this.canvas.getContext('webgl', attrs) || this.canvas.getContext('experimental-webgl', attrs);
      this.isWebGL2 = false;
    }

    if (!gl) {
      console.warn('WebGL unavailable; latte fluid fallback active.');
      return;
    }
    this.gl = gl;

    // Probe best renderable texture format (RGBA16F -> RGBA8 fallback)
    const fmt = this.probeTextureFormat(gl);
    this.texFormat = fmt;
    this.useFloat = fmt.isFloat;
    this.velScale = fmt.isFloat ? 0.0 : 8.0;

    // Compile shader programs
    this.programs = {
      initDye: this.createProgram(BASE_VERT, INIT_DYE_FRAG),
      clear: this.createProgram(BASE_VERT, CLEAR_FRAG),
      advect: this.createProgram(BASE_VERT, ADVECT_FRAG),
      splatVel: this.createProgram(BASE_VERT, SPLAT_VEL_FRAG),
      splatDye: this.createProgram(BASE_VERT, SPLAT_DYE_FRAG),
      curl: this.createProgram(BASE_VERT, CURL_FRAG),
      vorticity: this.createProgram(BASE_VERT, VORTICITY_FRAG),
      divergence: this.createProgram(BASE_VERT, DIVERGENCE_FRAG),
      pressure: this.createProgram(BASE_VERT, PRESSURE_FRAG),
      gradSub: this.createProgram(BASE_VERT, GRAD_SUB_FRAG),
      display: this.createProgram(BASE_VERT, DISPLAY_FRAG),
    };

    // Fullscreen quad
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    // Create ping-pong FBOs
    this.vel = this.createDoubleFBO(SIM_RES, SIM_RES, fmt);
    this.pressure = this.createDoubleFBO(SIM_RES, SIM_RES, fmt);
    this.divergence = this.createFBO(SIM_RES, SIM_RES, fmt);
    this.curl = this.createFBO(SIM_RES, SIM_RES, fmt);
    // Dye can use RGBA16F or RGBA8 cleanly — prefer float/half-float for ultra-smooth gradients!
    this.dye = this.createDoubleFBO(DYE_RES, DYE_RES, fmt);

    this.reset();
  }

  probeTextureFormat(gl) {
    if (this.isWebGL2) {
      const extFloat = gl.getExtension('EXT_color_buffer_float');
      const extHalf = gl.getExtension('EXT_color_buffer_half_float');
      gl.getExtension('OES_texture_float_linear');
      gl.getExtension('OES_texture_half_float_linear');
      if (extFloat || extHalf) {
        const candidate = {
          internalFormat: gl.RGBA16F,
          format: gl.RGBA,
          type: gl.HALF_FLOAT,
          isFloat: true,
        };
        if (this.testFBOFormat(gl, candidate)) return candidate;
      }
    } else {
      gl.getExtension('OES_standard_derivatives');
      const extHalf = gl.getExtension('OES_texture_half_float');
      const extHalfLin = gl.getExtension('OES_texture_half_float_linear');
      if (extHalf && extHalfLin) {
        const candidate = {
          internalFormat: gl.RGBA,
          format: gl.RGBA,
          type: extHalf.HALF_FLOAT_OES,
          isFloat: true,
        };
        if (this.testFBOFormat(gl, candidate)) return candidate;
      }
    }

    return {
      internalFormat: gl.RGBA,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      isFloat: false,
    };
  }

  testFBOFormat(gl, fmt) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, 4, 4, 0, fmt.format, fmt.type, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    return ok;
  }

  compileShader(type, src) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const prog = gl.createProgram();
    gl.attachShader(prog, this.compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, this.compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(prog));
    }
    const uniforms = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) uniforms[info.name] = gl.getUniformLocation(prog, info.name);
    }
    const aPos = gl.getAttribLocation(prog, 'aPos');
    return { prog, uniforms, aPos };
  }

  createFBO(w, h, fmt) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, fmt.format, fmt.type, null);

    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return {
      tex,
      fb,
      w,
      h,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        return unit;
      },
    };
  }

  createDoubleFBO(w, h, fmt) {
    let f1 = this.createFBO(w, h, fmt);
    let f2 = this.createFBO(w, h, fmt);
    return {
      w,
      h,
      get read() {
        return f1;
      },
      get write() {
        return f2;
      },
      swap() {
        const tmp = f1;
        f1 = f2;
        f2 = tmp;
      },
    };
  }

  blit(target, programObj) {
    const gl = this.gl;
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      gl.viewport(0, 0, target.w, target.h);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(programObj.aPos);
    gl.vertexAttribPointer(programObj.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Unbind FBO and texture units after every pass to prevent WebGL2 feedback loops!
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  clearFBO(fbo, r, g, b, a) {
    const gl = this.gl;
    const p = this.programs.clear;
    gl.useProgram(p.prog);
    gl.uniform4f(p.uniforms.uValue, r, g, b, a);
    this.blit(fbo, p);
  }

  reset() {
    this.time = 0;
    this.hasLastPour = false;
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.swirlAccum = 0;
    this.fusionEnergy = 0;
    this.foamAmount = 0;
    this.totalSwirl = 0;

    if (!this.gl) return;
    const zero = this.velScale > 0 ? 0.5 : 0.0;
    this.clearFBO(this.vel.read, zero, zero, 0.5, 1);
    this.clearFBO(this.vel.write, zero, zero, 0.5, 1);
    this.clearFBO(this.pressure.read, zero, 0, 0, 1);
    this.clearFBO(this.pressure.write, zero, 0, 0, 1);
    this.clearFBO(this.divergence, zero, 0, 0, 1);
    this.clearFBO(this.curl, zero, 0, 0, 1);

    const initP = this.programs.initDye;
    this.gl.useProgram(initP.prog);
    this.blit(this.dye.read, initP);
    this.blit(this.dye.write, initP);
  }

  ensureOutputSize(px) {
    const size = Math.max(320, Math.min(1024, Math.round(px)));
    if (this.canvas.width !== size || this.canvas.height !== size) {
      this.canvas.width = size;
      this.canvas.height = size;
    }
  }

  /**
   * Step fluid physics for one frame.
   * @param {number} dt seconds (clamped <= 0.033)
   * @param {object} input
   *   - pouring: boolean
   *   - x, y: normalized cup surface coordinates [-1, 1] (+y = upward / far side of cup)
   *   - height: 0 (low, close to liquid -> white foam) .. 1 (high -> deep fusion)
   *   - flow: 0..1 milk volume flow rate
   *   - tiltX, tiltY: left-hand cup tilt [-1, 1]
   *   - fill: current cup liquid fullness 0.3..1.0
   *   - stage: 'fusion' | 'art'
   */
  step(dt, input) {
    if (!this.gl) return;
    const gl = this.gl;
    const stepDt = Math.min(0.033, Math.max(0.004, dt));
    this.time += stepDt;

    const { pouring, x = 0, y = 0, height = 0.85, flow = 0, tiltX = 0, tiltY = 0, fill = 0.35 } = input;

    // Track pitcher movement velocity & circular swirling
    let instVx = 0;
    let instVy = 0;
    if (pouring) {
      if (this.hasLastPour) {
        instVx = (x - this.lastPourX) / stepDt;
        instVy = (y - this.lastPourY) / stepDt;
        // Cross product relative to cup center detects circular swirling!
        const cross = this.lastPourX * (y - this.lastPourY) - this.lastPourY * (x - this.lastPourX);
        this.swirlAccum = this.swirlAccum * Math.exp(-stepDt * 3.5) + Math.abs(cross) * 4.2;
        this.totalSwirl += Math.abs(cross);
      }
      this.lastPourX = x;
      this.lastPourY = y;
      this.hasLastPour = true;
    } else {
      this.hasLastPour = false;
      this.swirlAccum *= Math.exp(-stepDt * 4.0);
    }

    const velAlpha = 1 - Math.exp(-stepDt * 18);
    this.smoothVx += (instVx - this.smoothVx) * velAlpha;
    this.smoothVy += (instVy - this.smoothVy) * velAlpha;
    const moveSpeed = Math.hypot(this.smoothVx, this.smoothVy);

    // Height regime blending:
    // highFactor ~ 1 when height >= 0.60 (Fusion / High Cut)
    // lowFactor  ~ 1 when height <= 0.36 (Low Latte Art floating microfoam)
    const lowFactor = smoothstep(0.56, 0.22, height);
    const highFactor = smoothstep(0.38, 0.72, height);

    // Compute physically authentic splat parameters
    // Effective pour radius:
    // - Hovering still & low -> wider velvety bloom (Heart / Tulip base)
    // - Moving swiftly / wiggling -> tighter, crisper ribbon so Rosetta leaves & Swan neck have clean crema separation!
    const isCutThrough = pouring && highFactor > 0.32 && moveSpeed > 0.28 && this.foamAmount > 0.03;
    const speedTighten = 1.0 / (1.0 + moveSpeed * 1.05);
    const pourRadius = pouring
      ? isCutThrough
        ? 0.068
        : (0.036 + lowFactor * (0.034 + 0.068 * speedTighten)) * (0.8 + 0.26 * flow)
      : 0.06;

    // Velocity forces (scaled for vivid incompressible Navier-Stokes advection in UV space!):
    // - Directional jet drags & folds foam along trajectory (strongest during high cut-through!)
    const jetGain = isCutThrough ? 14.5 : 5.4 + lowFactor * 3.8;
    const jetX = clamp(this.smoothVx * jetGain * flow, -14.0, 14.0);
    const jetY = clamp(this.smoothVy * jetGain * flow, -14.0, 14.0);

    // - Radial outward expansion (makes low pours bloom generously AND wraps earlier Tulip petals into crescents!)
    const radialForce = pouring
      ? (0.6 + lowFactor * (6.2 + 3.2 * speedTighten)) * flow * (isCutThrough ? 0.05 : 1.0)
      : 0.0;

    // - Swirling rotational impulse (during high circular pour -> stirs dark espresso + milk smoothly!)
    const swirlDir = this.smoothVx * y - this.smoothVy * x >= 0 ? -1 : 1;
    const swirlForce = pouring ? highFactor * (3.2 + Math.min(5.5, this.swirlAccum * 5.0)) * flow * swirlDir : 0.0;

    // - Left-hand tilt gravity (gentle bias, doesn't ruin finished art)
    const tiltGain = pouring ? 0.24 : 0.04;
    const tiltFx = tiltX * tiltGain;
    const tiltFy = -tiltY * tiltGain;

    // Dye injection rates:
    // High pour -> rapid espresso/milk fusion (baseMix) + caramel marbling + zero/minimal white surface foam
    // Low pour -> dense white microfoam floating on top + gentle baseMix continuation
    // High cut-through -> zero new white foam, gently clears foam along narrow cut line while jet pulls cleft & tip!
    const circleBoost = 1.0 + Math.min(0.85, this.swirlAccum * 2.2);
    const mixAdd = pouring ? (0.65 + highFactor * 1.25) * flow * circleBoost : 0.0;
    const swirlAdd = pouring ? highFactor * 2.8 * flow : 0.0;
    const foamAdd = pouring && !isCutThrough ? lowFactor * (4.2 + 1.8 * flow) * flow : 0.0;
    const foamDissolve =
      pouring && isCutThrough
        ? 0.55 * flow
        : pouring && highFactor > 0.5
          ? highFactor * 1.8 * flow
          : 0.0;
    const rippleAdd = pouring ? (0.85 + highFactor * 1.2) * flow : 0.0;

    if (pouring) {
      this.fusionEnergy += mixAdd * stepDt * 0.22;
      this.foamAmount += foamAdd * stepDt * 0.15;
    }

    const simTexelX = 1 / SIM_RES;
    const simTexelY = 1 / SIM_RES;

    // 1. Splat Velocity (jet + bloom + swirl + tilt gravity)
    {
      const p = this.programs.splatVel;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(0));
      gl.uniform2f(p.uniforms.uPoint, x, y);
      gl.uniform2f(p.uniforms.uJetVel, jetX, jetY);
      gl.uniform1f(p.uniforms.uRadius, pourRadius);
      gl.uniform1f(p.uniforms.uRadialForce, radialForce);
      gl.uniform1f(p.uniforms.uSwirlForce, swirlForce);
      gl.uniform2f(p.uniforms.uTiltForce, tiltFx, tiltFy);
      gl.uniform1f(p.uniforms.uActive, pouring ? 1.0 : 0.0);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      gl.uniform1f(p.uniforms.uDt, stepDt);
      this.blit(this.vel.write, p);
      this.vel.swap();
    }

    // 2. Curl & Vorticity Confinement (organic crema curls!)
    {
      const p = this.programs.curl;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(0));
      gl.uniform2f(p.uniforms.uTexelSize, simTexelX, simTexelY);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      this.blit(this.curl, p);
    }
    {
      const p = this.programs.vorticity;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(0));
      gl.uniform1i(p.uniforms.uCurl, this.curl.attach(1));
      gl.uniform2f(p.uniforms.uTexelSize, simTexelX, simTexelY);
      gl.uniform1f(p.uniforms.uCurlStrength, 2.2);
      gl.uniform1f(p.uniforms.uDt, stepDt);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      this.blit(this.vel.write, p);
      this.vel.swap();
    }

    // 3. Divergence & Jacobi Pressure Projection (incompressibility = real latte art physics!)
    {
      const p = this.programs.divergence;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(0));
      gl.uniform2f(p.uniforms.uTexelSize, simTexelX, simTexelY);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      this.blit(this.divergence, p);
    }
    {
      const zero = this.velScale > 0 ? 0.5 : 0.0;
      this.clearFBO(this.pressure.read, zero, 0, 0, 1);
      const p = this.programs.pressure;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uDivergence, this.divergence.attach(1));
      gl.uniform2f(p.uniforms.uTexelSize, simTexelX, simTexelY);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      for (let i = 0; i < PRESSURE_ITERS; i++) {
        gl.uniform1i(p.uniforms.uPressure, this.pressure.read.attach(0));
        this.blit(this.pressure.write, p);
        this.pressure.swap();
      }
    }
    {
      const p = this.programs.gradSub;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uPressure, this.pressure.read.attach(0));
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(1));
      gl.uniform2f(p.uniforms.uTexelSize, simTexelX, simTexelY);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      this.blit(this.vel.write, p);
      this.vel.swap();
    }

    // 4. Advect Velocity (creamy viscous damping so finished latte holds crisp shape)
    {
      const p = this.programs.advect;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(0));
      gl.uniform1i(p.uniforms.uSource, this.vel.read.attach(1));
      gl.uniform2f(p.uniforms.uTexelSize, simTexelX, simTexelY);
      gl.uniform1f(p.uniforms.uDt, stepDt * 0.95);
      gl.uniform1f(p.uniforms.uDissipation, pouring ? 0.935 : 0.89);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      gl.uniform1f(p.uniforms.uIsVelocity, 1.0);
      this.blit(this.vel.write, p);
      this.vel.swap();
    }

    // 5. Advect High-Res 512x512 Dye (Foam + BaseMix + Swirl + Ripple)
    {
      const p = this.programs.advect;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uVelocity, this.vel.read.attach(0));
      gl.uniform1i(p.uniforms.uSource, this.dye.read.attach(1));
      gl.uniform2f(p.uniforms.uTexelSize, 1 / DYE_RES, 1 / DYE_RES);
      gl.uniform1f(p.uniforms.uDt, stepDt * 1.05);
      gl.uniform1f(p.uniforms.uDissipation, 0.9996);
      gl.uniform1f(p.uniforms.uVelScale, this.velScale);
      gl.uniform1f(p.uniforms.uIsVelocity, 0.0);
      this.blit(this.dye.write, p);
      this.dye.swap();
    }

    // 6. Splat New Milk & Microfoam into Dye
    {
      const p = this.programs.splatDye;
      gl.useProgram(p.prog);
      gl.uniform1i(p.uniforms.uDye, this.dye.read.attach(0));
      gl.uniform2f(p.uniforms.uPoint, x, y);
      gl.uniform1f(p.uniforms.uRadius, pourRadius);
      gl.uniform1f(p.uniforms.uFoamAdd, foamAdd);
      gl.uniform1f(p.uniforms.uFoamDissolve, foamDissolve);
      gl.uniform1f(p.uniforms.uMixAdd, mixAdd);
      gl.uniform1f(p.uniforms.uSwirlAdd, swirlAdd);
      gl.uniform1f(p.uniforms.uRippleAdd, rippleAdd);
      gl.uniform1f(p.uniforms.uActive, pouring ? 1.0 : 0.0);
      gl.uniform1f(p.uniforms.uDt, stepDt);
      gl.uniform1f(p.uniforms.uTime, this.time);
      this.blit(this.dye.write, p);
      this.dye.swap();
    }

    // 7. Render Full-Res Anti-Aliased Cel-Shaded Coffee Surface
    this.renderDisplay(tiltX, tiltY, fill);
  }

  renderDisplay(tiltX = 0, tiltY = 0, fill = 0.35) {
    if (!this.gl) return;
    const gl = this.gl;
    const p = this.programs.display;
    gl.useProgram(p.prog);
    gl.uniform1i(p.uniforms.uDye, this.dye.read.attach(0));
    gl.uniform2f(p.uniforms.uDyeTexel, 1 / DYE_RES, 1 / DYE_RES);
    gl.uniform2f(p.uniforms.uTilt, tiltX, tiltY);
    gl.uniform1f(p.uniforms.uFill, fill);
    gl.uniform1f(p.uniforms.uTime, this.time);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.blit(null, p);
  }

  getStats() {
    return {
      fusionProgress: clamp(this.fusionEnergy, 0, 1),
      foamCoverage: clamp(this.foamAmount, 0, 1),
      swirlQuality: clamp(this.totalSwirl * 2.2, 0, 1),
    };
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
