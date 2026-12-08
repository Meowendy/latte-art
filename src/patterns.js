// Authentic Barista Latte Art Patterns & Two-Phase Pour Choreography
// Phase 1: Tilted cup + High circular fusion (espresso -> silky hazelnut crema)
// Phase 2: Gradually leveling cup + Low-height microfoam patterning + High cut-through finish

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeInOut(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function lift(x, y, height = 0.72) {
  return { x, y, height, flow: 0, pouring: false };
}

// Shared Phase 1 fusion choreography (spiral swirl in tilted cup)
function sampleFusion(t, dur, radius = 0.14) {
  const u = clamp(t / Math.max(0.01, dur), 0, 1);
  const angle = u * Math.PI * 2 * 2.4;
  const r = radius * (0.65 + 0.35 * Math.sin(u * Math.PI));
  return {
    x: Math.cos(angle) * r,
    y: Math.sin(angle) * r * 0.85,
    height: 0.88 - 0.08 * u,
    flow: 0.52 + 0.08 * u,
    pouring: true,
    tiltX: 0.56 * (1 - 0.18 * u),
    tiltY: 0.18 * (1 - 0.15 * u),
  };
}

export const PATTERNS = [
  {
    id: 'free',
    name: '自由拉花',
    en: 'Free Pour',
    brief: '倾杯高位画圈融合，再降低右手自由创作',
    fusionDuration: 2.6,
    artDuration: 5.5,
    hasGuide: false,
    iconSvg: `
      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="32" fill="#FFFDF9" stroke="#2E2018" stroke-width="2.2"/>
        <circle cx="40" cy="40" r="26" fill="#B5743E"/>
        <path d="M24 44c4-10 14-16 20-12 5 3 2 11-5 13-7 2-11-3-8-8 2-4 8-5 11-2" stroke="#FFFDF7" stroke-width="4.2" stroke-linecap="round"/>
        <circle cx="53" cy="29" r="3.2" fill="#FFFDF7"/>
        <path d="M23 27a21 21 0 0 1 12-7" stroke="#FFFDF7" stroke-width="2" stroke-linecap="round" opacity=".55"/>
      </svg>`,
    sampleDemo(t) {
      if (t < this.fusionDuration) return sampleFusion(t, this.fusionDuration, 0.16);
      const s = t - this.fusionDuration;
      const u = clamp(s / 4.8, 0, 1);
      const tilt = (1 - easeInOut(u)) * 0.44;
      if (s < 2.2) {
        const p = s / 2.2;
        return {
          x: Math.sin(p * Math.PI * 5) * 0.18 * (1 - p * 0.35),
          y: -0.18 + p * 0.36,
          height: 0.14,
          flow: 0.85,
          pouring: true,
          tiltX: tilt,
          tiltY: tilt * 0.25,
        };
      }
      if (s < 3.6) {
        const p = (s - 2.2) / 1.4;
        return {
          x: 0,
          y: 0.22 - p * 0.56,
          height: 0.65,
          flow: 0.42,
          pouring: true,
          tiltX: tilt * 0.5,
          tiltY: 0,
        };
      }
      return { ...lift(0, -0.34, 0.85), tiltX: 0, tiltY: 0 };
    },
    sampleArtGuide() {
      return [];
    },
  },
  {
    id: 'heart',
    name: '经典爱心',
    en: 'Classic Heart',
    brief: '低位定点注入圆润白沫，抬高一拉收心尖',
    fusionDuration: 2.5,
    artDuration: 4.5,
    hasGuide: true,
    iconSvg: `
      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="32" fill="#FFFDF9" stroke="#2E2018" stroke-width="2.2"/>
        <circle cx="40" cy="40" r="26" fill="#B5743E"/>
        <path d="M40 56C40 56 23 45.2 23 33.8C23 27.6 27.8 23.5 33.2 23.5C36.6 23.5 38.8 25.4 40 27.8C41.2 25.4 43.4 23.5 46.8 23.5C52.2 23.5 57 27.6 57 33.8C57 45.2 40 56 40 56Z" fill="#FFFDF7"/>
        <path d="M23 27a21 21 0 0 1 11-7" stroke="#FFFDF7" stroke-width="2" stroke-linecap="round" opacity=".55"/>
      </svg>`,
    sampleArt(s) {
      // s in [0, artDuration]
      const tilt = (1 - easeInOut(clamp(s / 3.2, 0, 1))) * 0.45;
      // 0..2.1s: low pour near center, blooming a lush symmetrical white sphere
      if (s < 2.15) {
        const p = s / 2.15;
        return {
          x: Math.sin(p * Math.PI * 4) * 0.02,
          y: 0.04 + p * 0.04,
          height: 0.12,
          flow: 0.92,
          pouring: true,
          tiltX: tilt,
          tiltY: tilt * 0.25,
        };
      }
      // 2.15..2.4s: brief lift reposition ABOVE top edge of white circle (grabs golden crema for heart cleft!)
      if (s < 2.42) {
        return { ...lift(0, 0.56, 0.78), tiltX: tilt * 0.4, tiltY: 0 };
      }
      // 2.42..3.65s: crisp high cut-through straight down through center -> carves top cleft & pulls sharp heart tip!
      if (s < 3.65) {
        const p = (s - 2.42) / 1.23;
        return {
          x: 0,
          y: 0.56 - easeInOut(p) * 1.18,
          height: 0.78,
          flow: 0.62,
          pouring: true,
          tiltX: tilt * 0.2,
          tiltY: 0,
        };
      }
      return { ...lift(0, -0.62, 0.92), tiltX: 0, tiltY: 0 };
    },
    sampleDemo(t) {
      if (t < this.fusionDuration) return sampleFusion(t, this.fusionDuration, 0.15);
      return this.sampleArt(t - this.fusionDuration);
    },
  },
  {
    id: 'tulip',
    name: '三层郁金香',
    en: 'Stacked Tulip',
    brief: '逐层低位推入三朵奶泡，抬高贯穿成花茎',
    fusionDuration: 2.4,
    artDuration: 6.2,
    hasGuide: true,
    iconSvg: `
      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="32" fill="#FFFDF9" stroke="#2E2018" stroke-width="2.2"/>
        <circle cx="40" cy="40" r="26" fill="#B5743E"/>
        <path d="M23 41c0 9 7.5 15 17 15s17-6 17-15c-4 5.5-10 7.5-17 7.5S27 46.5 23 41Z" fill="#FFFDF7"/>
        <path d="M26.5 34c0 7 6 11.5 13.5 11.5S53.5 41 53.5 34c-3.5 4.2-8.2 5.8-13.5 5.8S30 38.2 26.5 34Z" fill="#FFFDF7"/>
        <path d="M40 37.5c-5 0-9-3.8-9-8.5 0-3 2.1-5.2 4.7-5.2 1.8 0 3.2 1 4.3 2.5 1.1-1.5 2.5-2.5 4.3-2.5 2.6 0 4.7 2.2 4.7 5.2 0 4.7-4 8.5-9 8.5Z" fill="#FFFDF7"/>
        <path d="M40 28v29" stroke="#FFFDF7" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`,
    sampleArt(s) {
      const tilt = (1 - easeInOut(clamp(s / 4.6, 0, 1))) * 0.45;
      // Layer 1 (wide bottom crescent base)
      if (s < 1.05) {
        const p = s / 1.05;
        return { x: 0, y: -0.24 - p * 0.08, height: 0.12, flow: 0.9, pouring: true, tiltX: tilt, tiltY: tilt * 0.22 };
      }
      // Clean lift pause 1 -> move into golden crema gap above Layer 1!
      if (s < 1.48) {
        return { ...lift(0, 0.14, 0.8), tiltX: tilt, tiltY: tilt * 0.18 };
      }
      // Layer 2 (middle petal: push gently DOWN into crema gap -> wraps Layer 1 with golden crema band!)
      if (s < 2.38) {
        const p = (s - 1.48) / 0.9;
        return { x: 0, y: 0.14 - p * 0.11, height: 0.13, flow: 0.86, pouring: true, tiltX: tilt * 0.75, tiltY: tilt * 0.12 };
      }
      // Clean lift pause 2 -> move into golden crema gap above Layer 2!
      if (s < 2.82) {
        return { ...lift(0, 0.40, 0.8), tiltX: tilt * 0.5, tiltY: tilt * 0.06 };
      }
      // Layer 3 (crown heart bud at top: push slightly down to wrap Layer 2!)
      if (s < 3.62) {
        const p = (s - 2.82) / 0.8;
        return { x: 0, y: 0.40 - p * 0.09, height: 0.15, flow: 0.78, pouring: true, tiltX: tilt * 0.25, tiltY: 0 };
      }
      // Brief lift above crown before cut-through
      if (s < 3.92) {
        return { ...lift(0, 0.64, 0.84), tiltX: 0, tiltY: 0 };
      }
      // High cut-through straight down through all 3 stacked layers!
      if (s < 5.35) {
        const p = (s - 3.92) / 1.43;
        return { x: 0, y: 0.64 - easeInOut(p) * 1.28, height: 0.8, flow: 0.65, pouring: true, tiltX: 0, tiltY: 0 };
      }
      return { ...lift(0, -0.64, 0.92), tiltX: 0, tiltY: 0 };
    },
    sampleDemo(t) {
      if (t < this.fusionDuration) return sampleFusion(t, this.fusionDuration, 0.14);
      return this.sampleArt(t - this.fusionDuration);
    },
  },
  {
    id: 'rosetta',
    name: '郁葱树叶',
    en: 'Rosetta',
    brief: '低位手腕匀速左右轻摆并缓慢后撤，最后抬高拉穿',
    fusionDuration: 2.4,
    artDuration: 6.2,
    hasGuide: true,
    iconSvg: `
      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="32" fill="#FFFDF9" stroke="#2E2018" stroke-width="2.2"/>
        <circle cx="40" cy="40" r="26" fill="#B5743E"/>
        <path d="M22 44q18 14 36 0M24 37.5q16 12 32 0M27 31.5q13 10 26 0M30.5 26q9.5 7.5 19 0" stroke="#FFFDF7" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M40 20v37" stroke="#FFFDF7" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`,
    sampleArt(s) {
      const tilt = (1 - easeInOut(clamp(s / 4.5, 0, 1))) * 0.45;
      // Distinct graceful left-right wiggles backing from bottom to top -> feathered leaves with crema veins!
      if (s < 3.9) {
        const p = s / 3.9;
        const amp = 0.42 * (1 - 0.64 * p);
        const freq = 1.18;
        const x = Math.sin(s * freq * Math.PI * 2) * amp;
        const y = -0.44 + p * 0.88;
        return {
          x,
          y,
          height: 0.16,
          flow: 0.76,
          pouring: true,
          tiltX: tilt,
          tiltY: tilt * 0.18,
        };
      }
      // Brief reposition above leaf tip
      if (s < 4.2) {
        return { ...lift(0, 0.60, 0.84), tiltX: 0, tiltY: 0 };
      }
      // High cut-through straight down center to slice all leaves into a crisp feathered Rosetta stem!
      if (s < 5.55) {
        const p = (s - 4.2) / 1.35;
        return {
          x: 0,
          y: 0.60 - easeInOut(p) * 1.24,
          height: 0.8,
          flow: 0.64,
          pouring: true,
          tiltX: 0,
          tiltY: 0,
        };
      }
      return { ...lift(0, -0.64, 0.92), tiltX: 0, tiltY: 0 };
    },
    sampleDemo(t) {
      if (t < this.fusionDuration) return sampleFusion(t, this.fusionDuration, 0.14);
      return this.sampleArt(t - this.fusionDuration);
    },
  },
  {
    id: 'swan',
    name: '优雅天鹅',
    en: 'Graceful Swan',
    brief: '先摆出羽翼，再沿弧线拉出修长脖颈并点缀天鹅头',
    fusionDuration: 2.2,
    artDuration: 6.8,
    hasGuide: true,
    iconSvg: `
      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="32" fill="#FFFDF9" stroke="#2E2018" stroke-width="2.2"/>
        <circle cx="40" cy="40" r="26" fill="#B5743E"/>
        <path d="M28 49c8 4 21 1 25-8-5 2-11 1-16-2 6 0 12-2 15-7-6 1-11 0-15-3" stroke="#FFFDF7" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M31 48c-5-8-6-18 1-23 3-2 7-1 8 2" stroke="#FFFDF7" stroke-width="3.4" stroke-linecap="round"/>
        <circle cx="41" cy="27" r="3.4" fill="#FFFDF7"/>
      </svg>`,
    sampleArt(s) {
      const tilt = (1 - easeInOut(clamp(s / 5.0, 0, 1))) * 0.44;
      // 1. Wing rosetta on right-lower side
      if (s < 3.0) {
        const p = s / 3.0;
        const amp = 0.16 * (1 - 0.55 * p);
        return {
          x: 0.12 + Math.sin(s * 2.5 * Math.PI * 2) * amp - p * 0.08,
          y: -0.28 + p * 0.38,
          height: 0.13,
          flow: 0.84,
          pouring: true,
          tiltX: tilt,
          tiltY: tilt * 0.2,
        };
      }
      // 2. Sweep thin neck curving up-left
      if (s < 5.0) {
        const p = (s - 3.0) / 2.0;
        const x = 0.04 - Math.sin(p * Math.PI * 0.88) * 0.34;
        const y = -0.18 + easeInOut(p) * 0.56;
        return {
          x,
          y,
          height: 0.32,
          flow: 0.58,
          pouring: true,
          tiltX: tilt * 0.4,
          tiltY: 0,
        };
      }
      // 3. Little heart/dot head at top
      if (s < 5.85) {
        const p = (s - 5.0) / 0.85;
        return {
          x: -0.12 + p * 0.14,
          y: 0.36 - p * 0.08,
          height: 0.16,
          flow: 0.72,
          pouring: true,
          tiltX: 0,
          tiltY: 0,
        };
      }
      return { ...lift(0.04, 0.26, 0.88), tiltX: 0, tiltY: 0 };
    },
    sampleDemo(t) {
      if (t < this.fusionDuration) return sampleFusion(t, this.fusionDuration, 0.14);
      return this.sampleArt(t - this.fusionDuration);
    },
  },
];

export function getPattern(id) {
  return PATTERNS.find((p) => p.id === id) || PATTERNS[1];
}

export function buildArtGuidePoints(pattern, count = 90) {
  if (!pattern.hasGuide || !pattern.sampleArt) return [];
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const s = (i / count) * pattern.artDuration;
    pts.push({ ...pattern.sampleArt(s), t: s });
  }
  return pts;
}
