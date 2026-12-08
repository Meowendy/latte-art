// High-Resolution WebGL GPU Latte Art Fluid Engine
// Based on Lu et al. (2012) "Mathematical Marbling" Area-Preserving Drop + Incompressible Tine Cusp Drag + Fusion Vortex
// Produces:
// 1. Stationary low pour -> Exact area-preserving radial expansion centered at pour spot (grows larger & wraps prior foam!)
// 2. Slow moving low pour -> Smooth cylindrical brush-like ribbon with natural cream displacement
// 3. Fast moving / pushing / pulling -> Incompressible Stokes-Oseen Tine Cusp pulls sharp pointed tips (尖角) proportional to speed!
// 4. High circular pour -> Rotational vortex swirls & blends dark espresso into silky golden-hazelnut crema
// 5. Full-Resolution Anti-Aliased 三渲二 Cel-Shaded Liquid Shader — ZERO Mosaic!

const TEX_RES = 768;

const BASE_VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Initial rich dark roasted espresso crema with organic marbling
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
  float a = atan(p.y, p.x + 0.00001);
  float n1 = noise(p * 4.0 + vec2(cos(a) * 0.55, sin(a) * 0.55));
  float n2 = noise(p * 8.2 + vec2(n1 * 1.3, -n1 * 1.0));
  float swirl = clamp(0.36 + 0.36 * n1 + 0.22 * n2 - 0.14 * r, 0.0, 1.0);
  // R = foam (0), G = baseMix (0.04 dark espresso), B = cremaSwirl, A = ripple (0)
  gl_FragColor = vec4(0.0, 0.04, swirl, 0.0);
}
`;

// Exact Mathematical Marbling Inverse-Warp & Pour Injection Shader
// Combines:
// - Area-Preserving Milk Drop Expansion: P_prev = C + (P - C) * sqrt(1 - r^2 / d^2)
// - Incompressible Tine Cusp Drag:       P_prev = P - M * (alpha * lambda / (lambda + d_perp))
// - High-Pour Fusion Vortex:             rotational swirl around pour spot
// - Gentle Gravity Tilt Drift & Ripple Decay
const WARP_POUR_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uDye;
uniform vec2 uTexel;
uniform vec2 uPrevPos;     // A: previous sub-step pour point in [-1, 1]
uniform vec2 uPos;         // B: current sub-step pour point in [-1, 1]
uniform float uDropR;      // Area-preserving milk drop radius for this sub-step
uniform float uFoamDeposit;// 0..1 microfoam whiteness deposited inside drop
uniform float uFoamDissolve;// High-stream foam plunge dissolution
uniform float uTineAlpha;  // Incompressible tine drag distance along motion direction
uniform float uTineLambda; // Sharpness width (smaller = sharper pointed cusp tip!)
uniform float uTineLength; // Longitudinal falloff along motion axis
uniform float uVortexAmt;  // Rotational swirl angle (Stage 1 high circular fusion)
uniform float uVortexR;    // Swirl influence radius
uniform float uMixAdd;     // Base espresso->crema fusion increment
uniform float uSwirlAdd;   // Crema marbling wave intensity
uniform float uRippleAdd;  // Surface pour ripple intensity
uniform vec2 uTiltDrift;   // Subtle tilt shift
uniform float uActive;     // 1.0 when pouring, 0.0 idle decay
uniform float uTime;

// Clean bilinear sample inside ping-pong feedback (zero ringing / zero stippling!)
vec4 sampleDye(vec2 uv) {
  return texture2D(uDye, uv);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float radCup = length(p);

  if (radCup > 0.998) {
    vec4 cur = texture2D(uDye, vUv);
    gl_FragColor = vec4(cur.rgb * 0.96, 0.0);
    return;
  }

  // Smooth circular cup-wall mask (fluid glides along & stops cleanly at porcelain wall)
  float wallMask = smoothstep(0.992, 0.85, radCup);

  vec2 q = p;
  float newFoamMask = 0.0;

  if (uActive > 0.5) {
    // --- 1. AREA-PRESERVING DROP INVERSE WARP (applied last in forward time -> first in inverse!) ---
    // Stationary pour: expands radially centered at uPos, pushing all prior foam outward into crisp wrapping crescents!
    if (uDropR > 0.0005) {
      vec2 dDrop = q - uPos;
      float d2 = dot(dDrop, dDrop);
      float rEff = uDropR * (0.35 + 0.65 * wallMask);
      float r2 = rEff * rEff;
      // Soft anti-aliased edge for the brand new milk drop core (zero mosaic!)
      float dist = sqrt(d2);
      float aa = max(0.0045, rEff * 0.16);
      newFoamMask = 1.0 - smoothstep(rEff - aa, rEff + aa, dist);

      // Exact Lu et al. (2012) Eq. 1 inverse area-preserving radial warp outside the new drop!
      if (d2 > r2) {
        float scale = sqrt(max(0.0, 1.0 - r2 / d2));
        q = uPos + dDrop * scale;
      } else {
        q = uPos;
      }
    }

    // --- 2. INCOMPRESSIBLE TINE CUSP DRAG (Lu et al. 2012 Eq. 2) ---
    // Moving pour stream drags surrounding foam forward with a sharp cusp peak right at d_perp = 0!
    // Faster movement -> higher uTineAlpha & tighter uTineLambda -> razor-sharp pointed tip (尖角)!
    vec2 seg = uPos - uPrevPos;
    float segLen = length(seg);
    if (uTineAlpha > 0.0002 && segLen > 0.0002) {
      vec2 M = seg / segLen;
      vec2 N = vec2(-M.y, M.x);

      // Project pixel onto motion segment uPrevPos -> uPos
      vec2 relStart = q - uPrevPos;
      float proj = dot(relStart, M);
      float clampedProj = clamp(proj, 0.0, segLen);
      vec2 closest = uPrevPos + M * clampedProj;

      float dPerp = abs(dot(q - closest, N));
      // Distance ahead of / behind the segment along motion direction
      float dAhead = max(0.0, proj - segLen);
      float dBehind = max(0.0, -proj);

      // Sharp cusp profile: peaks sharply at dPerp = 0 (creates authentic pointed tips!), smooth away from stream
      float cuspProfile = uTineLambda / (uTineLambda + dPerp);
      // Smooth longitudinal locality window so drag focuses near the active stream
      float aheadEnv = exp(-(dAhead * dAhead) / (uTineLength * uTineLength * 1.15));
      float behindEnv = exp(-(dBehind * dBehind) / (uTineLength * uTineLength * 2.2));
      float longEnv = aheadEnv * behindEnv;

      float drag = uTineAlpha * cuspProfile * longEnv * wallMask;
      q -= M * drag;
    }

    // --- 3. HIGH-POUR ROTATIONAL FUSION VORTEX (Stage 1 circular stirring!) ---
    if (abs(uVortexAmt) > 0.0002) {
      vec2 dv = q - uPos;
      float d = length(dv);
      float ang = uVortexAmt * exp(-(d * d) / (uVortexR * uVortexR)) * wallMask;
      float cs = cos(ang);
      float sn = sin(ang);
      q = uPos + vec2(dv.x * cs - dv.y * sn, dv.x * sn + dv.y * cs);
    }
  }

  // Subtle tilt drift inside cup
  q -= uTiltDrift * wallMask;

  // Clamp warped coordinate safely inside circular cup domain
  float qLen = length(q);
  if (qLen > 0.985) {
    q = q / qLen * 0.985;
  }

  vec2 srcUv = q * 0.5 + 0.5;
  vec4 dye = sampleDye(srcUv);

  float foam = dye.r;
  float baseMix = dye.g;
  float swirl = dye.b;
  float ripple = dye.a * 0.92;

  if (uActive > 0.5) {
    vec2 dp = p - uPos;
    float d2 = dot(dp, dp);
    float dist = sqrt(d2);

    // Deep milk-espresso fusion beneath surface (wide smooth caramel blending)
    float mixRad = 0.28 + uDropR * 2.2;
    float gMix = exp(-d2 / (mixRad * mixRad));
    baseMix = clamp(baseMix + gMix * uMixAdd, 0.0, 1.0);

    // Organic espresso-caramel swirl wave during Stage 1 high fusion
    if (uSwirlAdd > 0.001) {
      float ang = atan(dp.y, dp.x + 0.00001);
      float wave = 0.5 + 0.5 * sin(dist * 20.0 - uTime * 7.5 + ang * 2.0);
      swirl = clamp(mix(swirl, wave, clamp(gMix * uSwirlAdd, 0.0, 0.45)), 0.0, 1.0);
    }

    // High thin stream plunges beneath crema: subtly clears foam right at impact point
    if (uFoamDissolve > 0.001) {
      float plungeR = 0.055;
      float gPlunge = exp(-d2 / (plungeR * plungeR));
      foam = max(0.0, foam - gPlunge * uFoamDissolve);
    }

    // Deposit brand-new velvety white microfoam inside the area-preserving drop core!
    if (uFoamDeposit > 0.001 && newFoamMask > 0.001) {
      foam = clamp(max(foam, newFoamMask * uFoamDeposit), 0.0, 1.0);
    }

    // Concentric surface ripple ring for glossy cel specular
    float ripR = max(0.045, uDropR * 1.45);
    float ring = exp(-pow((dist - ripR) / (ripR * 0.55 + 0.014), 2.0));
    ripple = clamp(ripple + ring * uRippleAdd, 0.0, 1.0);
  }

  gl_FragColor = vec4(foam, baseMix, swirl, ripple);
}
`;

// Refined 三渲二 (Anime Cel-Shaded) Coffee Surface Fragment Shader — Full Resolution, ZERO Mosaic!
const DISPLAY_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDye;
uniform vec2 uDyeTexel;
uniform vec2 uTilt;
uniform float uFill;
uniform float uTime;

// Smooth anti-aliased cel step
float celStep(float edge, float softness, float x) {
  return smoothstep(edge - softness, edge + softness, x);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float alpha = 1.0 - smoothstep(0.986, 1.0, r);
  if (alpha <= 0.001) discard;

  vec4 dye = texture2D(uDye, vUv);
  float foam = clamp(dye.r, 0.0, 1.0);
  float baseMix = clamp(dye.g, 0.0, 1.0);
  float swirl = clamp(dye.b, 0.0, 1.0);
  float ripple = clamp(dye.a, 0.0, 1.0);

  // Finite-difference surface normals for velvety 3D microfoam relief & glossy ripples
  float stepPx = uDyeTexel.x * 2.2;
  float hL = texture2D(uDye, vUv - vec2(stepPx, 0.0)).r * 0.85 + texture2D(uDye, vUv - vec2(stepPx, 0.0)).a * 0.45;
  float hR = texture2D(uDye, vUv + vec2(stepPx, 0.0)).r * 0.85 + texture2D(uDye, vUv + vec2(stepPx, 0.0)).a * 0.45;
  float hB = texture2D(uDye, vUv - vec2(0.0, stepPx)).r * 0.85 + texture2D(uDye, vUv - vec2(0.0, stepPx)).a * 0.45;
  float hT = texture2D(uDye, vUv + vec2(0.0, stepPx)).r * 0.85 + texture2D(uDye, vUv + vec2(0.0, stepPx)).a * 0.45;

  vec3 normal = normalize(vec3(
    (hL - hR) * 1.35 - p.x * 0.26 + uTilt.x * 0.24,
    (hB - hT) * 1.35 - p.y * 0.26 - uTilt.y * 0.24,
    1.0
  ));

  vec3 lightDir = normalize(vec3(-0.48, 0.56, 0.68));
  float ndotl = dot(normal, lightDir);

  float celLit = 0.52
    + 0.28 * celStep(0.36, 0.09, ndotl)
    + 0.20 * celStep(0.72, 0.08, ndotl);

  // --- 1. ESPRESSO TO FUSED GOLDEN-HAZELNUT CREMA PALETTE ---
  vec3 espDark   = vec3(0.185, 0.090, 0.045);
  vec3 espMid    = vec3(0.305, 0.155, 0.075);
  vec3 espLight  = vec3(0.455, 0.245, 0.120);

  vec3 fuseDark  = vec3(0.515, 0.295, 0.145);
  vec3 fuseMid   = vec3(0.685, 0.425, 0.220);
  vec3 fuseLight = vec3(0.805, 0.545, 0.305);

  vec3 baseDark  = mix(espDark,  fuseDark,  smoothstep(0.0, 0.92, baseMix));
  vec3 baseMid   = mix(espMid,   fuseMid,   smoothstep(0.0, 0.92, baseMix));
  vec3 baseLight = mix(espLight, fuseLight, smoothstep(0.0, 0.92, baseMix));

  float swirlBand = celStep(0.48, 0.17, swirl) * (1.0 - 0.36 * baseMix);
  vec3 cremaCol = mix(baseMid, baseLight, swirlBand * 0.55);
  cremaCol = mix(baseDark, cremaCol, celStep(0.28, 0.14, ndotl + 0.12 * swirl));

  // Classic toasted espresso crema collar hugging cup wall
  float rimCollar = smoothstep(0.78, 0.97, r);
  cremaCol = mix(cremaCol, baseDark * 0.86, rimCollar * 0.38);

  // --- 2. TOASTED CARAMEL HALO AROUND WHITE MICROFOAM ---
  float haloMask = smoothstep(0.08, 0.30, foam) * (1.0 - smoothstep(0.44, 0.68, foam));
  vec3 haloCol = mix(vec3(0.42, 0.20, 0.08), vec3(0.57, 0.30, 0.12), baseMix);
  vec3 col = mix(cremaCol, haloCol, haloMask * 0.54);

  // --- 3. CRISP ANTI-ALIASED CEL-SHADED WHITE MICROFOAM (ZERO MOSAIC!) ---
  float foamSoft = celStep(0.32, 0.09, foam);
  float foamBody = celStep(0.52, 0.065, foam);
  float foamPeak = celStep(0.76, 0.08, foam);

  vec3 milkShadow = vec3(0.895, 0.848, 0.778);
  vec3 milkMid    = vec3(0.972, 0.950, 0.910);
  vec3 milkBright = vec3(1.000, 0.994, 0.978);

  vec3 milkCol = mix(milkShadow, milkMid, celStep(0.55, 0.16, celLit));
  milkCol = mix(milkCol, milkBright, celStep(0.82, 0.12, celLit + foamPeak * 0.16));

  vec3 veilCol = mix(baseLight, milkShadow, 0.40);
  col = mix(col, veilCol, foamSoft * 0.42);
  col = mix(col, milkCol, foamBody);

  // --- 4. GLOSSY ANIME SPECULAR & MENISCUS LIGHT ---
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + viewDir);
  float spec = pow(max(0.0, dot(normal, halfVec)), 36.0);
  float specCel = celStep(0.54, 0.09, spec + ripple * 0.32);
  col = mix(col, vec3(1.0, 0.996, 0.986), specCel * (0.28 + 0.28 * foamBody));

  float arcSpec = smoothstep(0.82, 0.93, r) * (1.0 - smoothstep(0.94, 0.985, r))
    * smoothstep(0.32, 0.78, dot(normalize(p + 0.0001), normalize(vec2(-0.65, 0.76))));
  col = mix(col, vec3(1.0, 0.988, 0.965), arcSpec * 0.42);

  gl_FragColor = vec4(col, alpha);
}
`;

export class LatteFluidEngine {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = TEX_RES;
    this.canvas.height = TEX_RES;

    this.gl = null;
    this.isWebGL2 = false;
    this.time = 0;

    this.lastPourX = 0;
    this.lastPourY = 0;
    this.hasLastPour = false;
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.swirlAccum = 0;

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
      console.warn('WebGL unavailable.');
      return;
    }
    this.gl = gl;

    const fmt = this.probeTextureFormat(gl);
    this.programs = {
      initDye: this.createProgram(BASE_VERT, INIT_DYE_FRAG),
      warpPour: this.createProgram(BASE_VERT, WARP_POUR_FRAG),
      display: this.createProgram(BASE_VERT, DISPLAY_FRAG),
    };

    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.dye = this.createDoubleFBO(TEX_RES, TEX_RES, fmt);
    this.reset();
  }

  probeTextureFormat(gl) {
    if (this.isWebGL2) {
      const extFloat = gl.getExtension('EXT_color_buffer_float');
      const extHalf = gl.getExtension('EXT_color_buffer_half_float');
      gl.getExtension('OES_texture_half_float_linear');
      if (extFloat || extHalf) {
        const cand = { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
        if (this.testFBOFormat(gl, cand)) return cand;
      }
    }
    return { internalFormat: gl.RGBA, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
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
    return { prog, uniforms, aPos: gl.getAttribLocation(prog, 'aPos') };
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
      get read() { return f1; },
      get write() { return f2; },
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

    // Unbind to guarantee zero WebGL2 feedback loops
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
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
    const p = this.programs.initDye;
    this.gl.useProgram(p.prog);
    this.blit(this.dye.read, p);
    this.blit(this.dye.write, p);
  }

  ensureOutputSize(px) {
    const size = Math.max(360, Math.min(1024, Math.round(px)));
    if (this.canvas.width !== size || this.canvas.height !== size) {
      this.canvas.width = size;
      this.canvas.height = size;
    }
  }

  step(dt, input) {
    if (!this.gl) return;
    const gl = this.gl;
    const stepDt = Math.min(0.033, Math.max(0.004, dt));
    this.time += stepDt;

    const { pouring, x = 0, y = 0, height = 0.85, flow = 0, tiltX = 0, tiltY = 0, fill = 0.35 } = input;

    let prevX = x;
    let prevY = y;
    let instVx = 0;
    let instVy = 0;

    if (pouring) {
      if (this.hasLastPour) {
        prevX = this.lastPourX;
        prevY = this.lastPourY;
        instVx = (x - prevX) / stepDt;
        instVy = (y - prevY) / stepDt;
        const cross = prevX * (y - prevY) - prevY * (x - prevX);
        this.swirlAccum = this.swirlAccum * Math.exp(-stepDt * 3.5) + Math.abs(cross) * 4.5;
        this.totalSwirl += Math.abs(cross);
      }
      this.lastPourX = x;
      this.lastPourY = y;
      this.hasLastPour = true;
    } else {
      this.hasLastPour = false;
      this.swirlAccum *= Math.exp(-stepDt * 4.0);
    }

    const vAlpha = 1 - Math.exp(-stepDt * 20);
    this.smoothVx += (instVx - this.smoothVx) * vAlpha;
    this.smoothVy += (instVy - this.smoothVy) * vAlpha;
    const moveDist = pouring ? Math.hypot(x - prevX, y - prevY) : 0;
    const moveSpeed = Math.hypot(this.smoothVx, this.smoothVy);

    // Height regime:
    // highFactor -> 1 when height >= 0.60 (Stage 1 Fusion OR High Cut-Through)
    // lowFactor  -> 1 when height <= 0.36 (Stage 2 White Microfoam Pour)
    const lowFactor = smoothstep(0.56, 0.20, height);
    const highFactor = smoothstep(0.38, 0.72, height);
    const isCutThrough = pouring && highFactor > 0.35 && moveSpeed > 0.24 && this.foamAmount > 0.02;

    // Sub-step fast strokes so rapid Rosetta wiggles & fast Heart cut-throughs are 100% continuous!
    const subSteps = pouring ? clamp(Math.ceil(moveDist / 0.028), 1, 5) : 1;
    const subDt = stepDt / subSteps;

    // Speed-responsive physical parameters (exact match to real barista physics!):
    // - Stationary (speed ≈ 0): pure area-preserving circular expansion (r grows as sqrt(area))!
    // - Slow move (speed ~ 0.15..0.5): cylindrical brush-like ribbon + gentle forward foam push
    // - Fast move / forward push / cut (speed > 0.6): strong tight Tine Cusp pulls sharp pointed tips (尖角)!
    const speedNorm = clamp(moveSpeed / 1.4, 0, 1.5);

    // Area-preserving milk drop radius per sub-step:
    // Stationary low pour -> generous radial bloom centered at pour spot!
    // Slow move -> smooth cylindrical brush stroke; Fast move -> slender sharp stream
    const areaPerSec = pouring && !isCutThrough ? lowFactor * flow * (0.34 / (1 + speedNorm * 0.42)) : 0;
    const dropR = areaPerSec > 0 ? Math.sqrt((areaPerSec * subDt) / Math.PI) : 0;
    const foamDeposit = pouring && !isCutThrough ? clamp(lowFactor * 1.15, 0, 1) : 0;

    // Incompressible Tine Cusp Drag (calibrated so cut-through carves a crisp top cleft + pointed tip WITHOUT splitting the pattern in half!):
    // - Stationary -> tineAlpha = 0 (pure circular radial expansion)
    // - Slow move -> gentle wide drag (cylindrical brush stroke)
    // - Fast move / forward push / cut-through -> tight sharp cusp pulls pointed tips (尖角)!
    const subDist = moveDist / subSteps;
    const tineGain = isCutThrough
      ? 0.56 + 0.22 * speedNorm
      : (0.34 + 0.56 * speedNorm) * (0.45 + 0.55 * flow);
    const tineAlpha = pouring ? subDist * tineGain : 0;
    const tineLambda = isCutThrough
      ? 0.095
      : lerp(0.24, 0.095, clamp(speedNorm, 0, 1));
    const tineLength = isCutThrough ? 0.22 : lerp(0.18, 0.26, clamp(speedNorm, 0, 1));

    // Stage 1 High-Pour Rotational Vortex (swirls espresso + milk smoothly!)
    const swirlDir = this.smoothVx * y - this.smoothVy * x >= 0 ? -1 : 1;
    const vortexAmt =
      pouring && !isCutThrough && highFactor > 0.3
        ? highFactor * (1.2 + Math.min(2.4, this.swirlAccum * 2.5)) * flow * subDt * swirlDir
        : 0;
    const vortexR = 0.48;

    // Fusion baseMix & crema swirl
    const circleBoost = 1.0 + Math.min(0.85, this.swirlAccum * 2.2);
    const mixAdd = pouring ? (0.72 + highFactor * 1.38) * flow * circleBoost * subDt : 0;
    const swirlAdd = pouring ? highFactor * 2.4 * flow * subDt : 0;
    // Never dissolve white foam during cut-through (let pure incompressible Tine Cusp pull cleft & pointed tip!)
    const foamDissolve =
      pouring && !isCutThrough && highFactor > 0.55
        ? highFactor * 0.14 * flow * subDt * 60
        : 0;
    const rippleAdd = pouring ? (0.85 + highFactor * 1.1) * flow * subDt : 0;

    if (pouring) {
      this.fusionEnergy += mixAdd * 0.24;
      this.foamAmount += areaPerSec * stepDt * 1.6;
    }

    // Gentle cup-tilt drift only while actively pouring (keeps finished art crisp!)
    const driftGain = pouring ? 0.012 * subDt : 0;
    const driftX = tiltX * driftGain;
    const driftY = -tiltY * driftGain;

    const p = this.programs.warpPour;
    gl.useProgram(p.prog);
    gl.uniform2f(p.uniforms.uTexel, 1 / TEX_RES, 1 / TEX_RES);
    gl.uniform1f(p.uniforms.uDropR, dropR);
    gl.uniform1f(p.uniforms.uFoamDeposit, foamDeposit);
    gl.uniform1f(p.uniforms.uFoamDissolve, foamDissolve);
    gl.uniform1f(p.uniforms.uTineAlpha, tineAlpha);
    gl.uniform1f(p.uniforms.uTineLambda, tineLambda);
    gl.uniform1f(p.uniforms.uTineLength, tineLength);
    gl.uniform1f(p.uniforms.uVortexAmt, vortexAmt);
    gl.uniform1f(p.uniforms.uVortexR, vortexR);
    gl.uniform1f(p.uniforms.uMixAdd, mixAdd);
    gl.uniform1f(p.uniforms.uSwirlAdd, swirlAdd);
    gl.uniform1f(p.uniforms.uRippleAdd, rippleAdd);
    gl.uniform2f(p.uniforms.uTiltDrift, driftX, driftY);
    gl.uniform1f(p.uniforms.uActive, pouring ? 1.0 : 0.0);
    gl.uniform1f(p.uniforms.uTime, this.time);

    for (let s = 0; s < subSteps; s++) {
      const t0 = s / subSteps;
      const t1 = (s + 1) / subSteps;
      const ax = lerp(prevX, x, t0);
      const ay = lerp(prevY, y, t0);
      const bx = lerp(prevX, x, t1);
      const by = lerp(prevY, y, t1);

      gl.uniform1i(p.uniforms.uDye, this.dye.read.attach(0));
      gl.uniform2f(p.uniforms.uPrevPos, ax, ay);
      gl.uniform2f(p.uniforms.uPos, bx, by);
      this.blit(this.dye.write, p);
      this.dye.swap();
    }

    this.renderDisplay(tiltX, tiltY, fill);
  }

  renderDisplay(tiltX = 0, tiltY = 0, fill = 0.35) {
    if (!this.gl) return;
    const gl = this.gl;
    const p = this.programs.display;
    gl.useProgram(p.prog);
    gl.uniform1i(p.uniforms.uDye, this.dye.read.attach(0));
    gl.uniform2f(p.uniforms.uDyeTexel, 1 / TEX_RES, 1 / TEX_RES);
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

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
