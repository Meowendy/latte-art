// Main Latte Art Studio Controller
// Coordinates WebGL Fluid Engine, Cel-Shaded Cup Renderer, MediaPipe Hand Tracker,
// Left-Hand Phone Tilt Sensor, Demo Choreography & Minimalist Café UI

import { PATTERNS, getPattern, buildArtGuidePoints } from './patterns.js';
import { LatteFluidEngine } from './fluid.js';
import { CupRenderer } from './cupRenderer.js';
import { HandTracker } from './handTracker.js';
import { TiltSensor } from './tiltSensor.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const INITIAL_FILL = 0.32;
const FUSION_TARGET_FILL = 0.62;
const FULL_CUP_FILL = 0.985;

// DOM References
const el = {
  body: document.body,
  screenMenu: document.getElementById('screen-menu'),
  screenPour: document.getElementById('screen-pour'),
  screenResult: document.getElementById('screen-result'),

  patternGrid: document.getElementById('pattern-grid'),
  patternBrief: document.getElementById('pattern-brief'),
  btnStart: document.getElementById('btn-start'),
  btnDemo: document.getElementById('btn-demo'),
  btnQuickCam: document.getElementById('btn-quick-cam'),
  menuCamDot: document.getElementById('menu-cam-dot'),
  menuCamLabel: document.getElementById('menu-cam-label'),
  btnSettings: document.getElementById('btn-settings'),

  cupCanvas: document.getElementById('cup-canvas'),
  btnBack: document.getElementById('btn-back'),
  btnHudCam: document.getElementById('btn-hud-cam'),
  btnFinish: document.getElementById('btn-finish'),
  stageBadge: document.getElementById('stage-badge'),
  stageText: document.getElementById('stage-text'),
  stageBarFill: document.getElementById('stage-bar-fill'),

  camPip: document.getElementById('cam-pip'),
  camVideo: document.getElementById('cam-video'),
  camOverlay: document.getElementById('cam-overlay'),
  camStatusChip: document.getElementById('cam-status-chip'),

  touchBar: document.getElementById('touch-bar'),
  btnHeightHigh: document.getElementById('btn-height-high'),
  btnHeightLow: document.getElementById('btn-height-low'),
  btnLift: document.getElementById('btn-lift'),
  btnResetCup: document.getElementById('btn-reset-cup'),

  demoBar: document.getElementById('demo-bar'),
  btnDemoReplay: document.getElementById('btn-demo-replay'),
  btnDemoTry: document.getElementById('btn-demo-try'),

  pauseLayer: document.getElementById('pause-layer'),
  btnResume: document.getElementById('btn-resume'),
  btnRestart: document.getElementById('btn-restart'),
  btnQuit: document.getElementById('btn-quit'),

  resultEyebrow: document.getElementById('result-eyebrow'),
  resultTitle: document.getElementById('result-title'),
  resultNote: document.getElementById('result-note'),
  mFusion: document.getElementById('m-fusion'),
  mFoam: document.getElementById('m-foam'),
  mBalance: document.getElementById('m-balance'),
  btnRetry: document.getElementById('btn-retry'),
  btnSave: document.getElementById('btn-save'),
  btnResultMenu: document.getElementById('btn-result-menu'),

  scrim: document.getElementById('scrim'),
  sheet: document.getElementById('sheet'),
  btnSheetClose: document.getElementById('btn-sheet-close'),
  optCamera: document.getElementById('opt-camera'),
  btnSwitchCam: document.getElementById('btn-switch-cam'),
  btnInvertPalm: document.getElementById('btn-invert-palm'),
  btnCalHigh: document.getElementById('btn-cal-high'),
  btnCalLow: document.getElementById('btn-cal-low'),
  calStatus: document.getElementById('cal-status'),
  optGuide: document.getElementById('opt-guide'),
  btnCalLevel: document.getElementById('btn-cal-level'),
  tiltStatus: document.getElementById('tilt-status'),
};

// Core Subsystems
const fluid = new LatteFluidEngine();
const renderer = new CupRenderer(el.cupCanvas);
const handTracker = new HandTracker(el.camVideo, el.camOverlay);
const tiltSensor = new TiltSensor();

// Application State
const state = {
  screen: 'menu', // 'menu' | 'pour' | 'result'
  patternId: 'heart',
  isDemo: false,
  paused: false,
  showGuide: true,
  preferCamera: true, // Auto-enable right-hand camera tracking when starting a pour!

  // Barista Session State
  stage: 'fusion', // 'fusion' | 'art'
  fill: INITIAL_FILL,
  spillTotal: 0,
  spill: 0,
  spillRisk: 0,
  stageFlash: 0,
  ghostAlpha: 1.0,
  settleTimer: 0,
  artElapsed: 0,
  demoTime: 0,
  autoSwitchedTouchHeight: false,

  // Cup Tilt
  tiltX: 0.45,
  tiltY: 0.14,
  idealTiltX: 0.5,

  // Pitcher / Pouring
  aimX: 0.04,
  aimY: 0.04,
  height: 0.84,
  flow: 0,
  pouring: false,
  backOfHand: false,
  handDetected: false,

  // Pointer/Touch Fallback Control
  pointerDown: false,
  pointerId: -1,
  pointerX: 0.04,
  pointerY: 0.04,
  manualHeight: 0.84, // controlled via toggle button or mouse wheel
  manualLift: false,

  // Guide cache
  guidePoints: [],
};

let lastFrameTime = performance.now();
let lastLayout = null;

// ================= SCREEN & MENU =================
function setScreen(next) {
  state.screen = next;
  el.body.dataset.screen = next;
  el.screenMenu.classList.toggle('on', next === 'menu');
  el.screenPour.classList.toggle('on', next === 'pour' || next === 'result');
  el.screenResult.classList.toggle('on', next === 'result');
  syncControlsVisibility();
}

function buildPatternCards() {
  el.patternGrid.innerHTML = '';
  for (const pat of PATTERNS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pattern-card' + (pat.id === state.patternId ? ' on' : '');
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', pat.id === state.patternId ? 'true' : 'false');
    btn.dataset.id = pat.id;
    btn.innerHTML = `${pat.iconSvg}<span>${pat.name}</span>`;
    btn.addEventListener('click', () => selectPattern(pat.id));
    el.patternGrid.appendChild(btn);
  }
  updatePatternBrief();
}

function selectPattern(id) {
  state.patternId = id;
  for (const btn of el.patternGrid.querySelectorAll('.pattern-card')) {
    const active = btn.dataset.id === id;
    btn.classList.toggle('on', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  }
  updatePatternBrief();
}

function updatePatternBrief() {
  const pat = getPattern(state.patternId);
  el.patternBrief.textContent = pat.brief;
}

// ================= SESSION LIFECYCLE =================
function resetCupSession(isDemo = false) {
  const pat = getPattern(state.patternId);
  state.isDemo = isDemo;
  state.paused = false;
  state.stage = 'fusion';
  state.fill = INITIAL_FILL;
  state.spillTotal = 0;
  state.spill = 0;
  state.spillRisk = 0;
  state.stageFlash = 0;
  state.ghostAlpha = isDemo ? 0.0 : 1.0;
  state.settleTimer = 0;
  state.artElapsed = 0;
  state.demoTime = 0;
  state.autoSwitchedTouchHeight = false;

  state.tiltX = 0.5;
  state.tiltY = 0.16;
  state.idealTiltX = 0.5;
  state.aimX = 0.06;
  state.aimY = 0.04;
  state.height = 0.84;
  state.manualHeight = 0.84;
  state.manualLift = false;
  state.pouring = false;
  state.flow = 0;
  state.backOfHand = false;

  state.guidePoints = !isDemo && state.showGuide ? buildArtGuidePoints(pat, 96) : [];
  handTracker.resetSessionCalibration();
  fluid.reset();
  el.pauseLayer.hidden = true;
  el.btnFinish.hidden = true;

  updateTouchHeightChip();
  syncControlsVisibility();
  updateStageHud();
}

async function startSession(isDemo = false) {
  // 1. Synchronously trigger iOS Safari gyroscope permission inside the user click gesture!
  if (!isDemo && (tiltSensor.access === 'unknown' || tiltSensor.access === 'denied')) {
    tiltSensor.enable().then((status) => {
      if (status === 'granted') {
        el.tiltStatus.textContent = '已连接手机陀螺仪：左手倾斜手机即可控杯。';
      } else if (status === 'denied') {
        el.tiltStatus.textContent = '未授权陀螺仪，已启用智能倾杯辅助。';
      }
    });
  }

  // 2. Switch to pouring screen FIRST so <video> is visible (iOS Safari requires non-hidden video!)
  resetCupSession(isDemo);
  setScreen('pour');

  // 3. Auto-start right-hand camera tracking immediately when starting interactive pour!
  if (!isDemo && state.preferCamera && !handTracker.running && !handTracker.loading) {
    toggleCamera(true);
  }
}

function finishCupSession() {
  if (state.screen === 'result') return;
  const pat = getPattern(state.patternId);
  const stats = fluid.getStats();

  // Warm encouraging barista craft evaluation
  const fusionLabel = stats.fusionProgress > 0.55 ? '丝滑均匀' : stats.fusionProgress > 0.25 ? '自然柔和' : '浓郁深烘';
  const foamLabel = stats.foamCoverage > 0.32 ? '层次分明' : stats.foamCoverage > 0.1 ? '轻盈绵密' : '淡雅微沫';
  const balanceLabel = state.spillTotal < 0.08 ? '稳健洁净' : state.spillTotal < 0.35 ? '微有洒溢' : '倾角偏大';

  let note = '融合温润，白沫沿着液面自然铺展。';
  if (state.spillTotal >= 0.35) {
    note = '纹理已成形，下次随着液面升高再早一点回正左手杯身。';
  } else if (stats.foamCoverage > 0.35 && stats.fusionProgress > 0.5) {
    note = '高位融合细腻、低位出沫饱满，是一杯很有手感的拿铁！';
  } else if (stats.foamCoverage < 0.08) {
    note = '基底融合得不错，进入拉花阶段把右手再放低些，白色奶泡会更明显。';
  }

  el.resultEyebrow.textContent = state.isDemo ? 'BARISTA DEMO' : 'LATTE ART COMPLETE';
  el.resultTitle.textContent = pat.name;
  el.resultNote.textContent = note;
  el.mFusion.textContent = fusionLabel;
  el.mFoam.textContent = foamLabel;
  el.mBalance.textContent = balanceLabel;

  setScreen('result');
}

// ================= CAMERA HAND TRACKING TOGGLE =================
async function toggleCamera(forceState) {
  const wantOn = typeof forceState === 'boolean' ? forceState : !handTracker.running;
  if (wantOn) {
    state.preferCamera = true;
    if (handTracker.loading) return;
    el.menuCamLabel.textContent = '正在开启手势…';
    el.camStatusChip.textContent = '请求摄像头…';
    el.camStatusChip.className = 'cam-chip';
    // Keep cam-pip visible while loading on pour screen so iOS Safari decodes video frames reliably!
    if (state.screen === 'pour' && !state.isDemo) {
      el.camPip.hidden = false;
    }
    const ok = await handTracker.start(handTracker.facing, (msg) => {
      el.camStatusChip.textContent = msg;
      el.calStatus.textContent = msg;
    });
    if (!ok) {
      el.calStatus.textContent = `${handTracker.error || '未能开启摄像头'}（已切换为触控/鼠标模式）`;
      el.camPip.hidden = true;
    } else {
      el.calStatus.textContent = '手势追踪已就绪：掌心朝镜头捏合倒奶，手背抬缸。';
    }
  } else {
    state.preferCamera = false;
    handTracker.stop();
    el.calStatus.textContent = '已关闭摄像头，可使用触控或鼠标模拟拉花。';
  }
  syncCameraUI();
}

function syncCameraUI() {
  const on = handTracker.running;
  el.optCamera.checked = on;
  el.menuCamDot.classList.toggle('active', on);
  el.menuCamLabel.textContent = handTracker.loading
    ? '开启手势中…'
    : on
      ? '手势追踪已开启'
      : '手势追踪（开始时自动启用）';
  el.btnHudCam.classList.toggle('active', on);
  el.camPip.classList.toggle('mirror', handTracker.facing === 'user');
  syncControlsVisibility();
}

function syncControlsVisibility() {
  const pouringScreen = state.screen === 'pour';
  const camVisible = handTracker.running || handTracker.loading;
  el.camPip.hidden = !(pouringScreen && camVisible && !state.isDemo);
  el.touchBar.hidden = !(pouringScreen && !handTracker.running && !state.isDemo);
  el.demoBar.hidden = !(pouringScreen && state.isDemo);
}

function updateTouchHeightChip() {
  const isLow = state.manualHeight < 0.45;
  el.btnHeightHigh.classList.toggle('on', !isLow);
  el.btnHeightLow.classList.toggle('on', isLow);
  el.btnHeightLow.classList.toggle('low', isLow);
  el.btnLift.classList.toggle('lifted', state.manualLift);
}

function updateStageHud() {
  if (state.isDemo) {
    const pat = getPattern(state.patternId);
    const total = pat.fusionDuration + pat.artDuration;
    const pct = clamp((state.demoTime / total) * 100, 0, 100);
    const inArt = state.demoTime >= pat.fusionDuration;
    el.stageBadge.textContent = inArt ? '示范·拉花' : '示范·融合';
    el.stageBadge.classList.toggle('art', inArt);
    el.stageText.textContent = inArt ? '低位大流量勾形，随液面回正并抬高收尾' : '左手倾杯，右手高位画圈搅拌融合';
    el.stageBarFill.style.width = `${pct.toFixed(1)}%`;
    el.stageBarFill.classList.toggle('art', inArt);
    return;
  }

  if (state.stage === 'fusion') {
    const pct = clamp(((state.fill - INITIAL_FILL) / (FUSION_TARGET_FILL - INITIAL_FILL)) * 100, 0, 100);
    el.stageBadge.textContent = '1 融合';
    el.stageBadge.classList.remove('art');
    el.stageText.textContent = handTracker.running
      ? '左手倾杯，右手掌心捏合高位画圈'
      : '高位按住画圈搅拌融合（滚轮调高度）';
    el.stageBarFill.style.width = `${pct.toFixed(1)}%`;
    el.stageBarFill.classList.remove('art');
  } else {
    const pct = clamp(((state.fill - FUSION_TARGET_FILL) / (FULL_CUP_FILL - FUSION_TARGET_FILL)) * 100, 0, 100);
    el.stageBadge.textContent = '2 拉花';
    el.stageBadge.classList.add('art');
    el.stageText.textContent = handTracker.running
      ? '降低右手出白沫，随液面回正左手，手背抬缸'
      : '低位勾画白沫，抬高一拉收尾，按住抬缸停奶';
    el.stageBarFill.style.width = `${pct.toFixed(1)}%`;
    el.stageBarFill.classList.add('art');
  }

  // Reveal Done button once user is into Stage 2
  el.btnFinish.hidden = state.isDemo || state.fill < FUSION_TARGET_FILL + 0.06;
}

// ================= SETTINGS DRAWER =================
function openSettings() {
  el.scrim.hidden = false;
  el.sheet.hidden = false;
}

function closeSettings() {
  el.scrim.hidden = true;
  el.sheet.hidden = true;
}

// ================= INPUT LISTENERS (POINTER / WHEEL / KEYS) =================
function updatePointerCoords(ev) {
  const rect = el.cupCanvas.getBoundingClientRect();
  const sx = ev.clientX - rect.left;
  const sy = ev.clientY - rect.top;
  const layout = lastLayout || renderer.getLayout(rect.width, rect.height, false);
  const pt = renderer.screenToCup(sx, sy, layout, state.tiltX, state.tiltY, state.fill);
  state.pointerX = pt.x;
  state.pointerY = pt.y;
}

el.cupCanvas.addEventListener('pointerdown', (ev) => {
  if (state.screen !== 'pour' || state.paused || state.isDemo || handTracker.running) return;
  if (ev.button === 2) {
    state.manualLift = true;
    updateTouchHeightChip();
    return;
  }
  el.cupCanvas.setPointerCapture(ev.pointerId);
  state.pointerDown = true;
  state.pointerId = ev.pointerId;
  updatePointerCoords(ev);
});

el.cupCanvas.addEventListener('pointermove', (ev) => {
  if (state.screen !== 'pour' || state.paused || state.isDemo || handTracker.running) return;
  if (state.pointerDown && ev.pointerId === state.pointerId) {
    updatePointerCoords(ev);
  } else if (ev.pointerType === 'mouse') {
    updatePointerCoords(ev);
  }
});

el.cupCanvas.addEventListener('pointerup', (ev) => {
  if (ev.button === 2) {
    state.manualLift = false;
    updateTouchHeightChip();
    return;
  }
  if (ev.pointerId === state.pointerId) {
    state.pointerDown = false;
    state.pointerId = -1;
  }
});

el.cupCanvas.addEventListener('pointercancel', (ev) => {
  if (ev.pointerId === state.pointerId) {
    state.pointerDown = false;
    state.pointerId = -1;
  }
});

el.cupCanvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

// Mouse wheel adjusts virtual pitcher height smoothly (up = higher fusion/cut, down = lower white foam)
el.cupCanvas.addEventListener(
  'wheel',
  (ev) => {
    if (state.screen !== 'pour' || state.isDemo || handTracker.running) return;
    ev.preventDefault();
    state.manualHeight = clamp(state.manualHeight - ev.deltaY * 0.0012, 0.08, 0.94);
    updateTouchHeightChip();
  },
  { passive: false },
);

window.addEventListener('keydown', (ev) => {
  if (state.screen !== 'pour' || state.isDemo) return;
  if (ev.code === 'Space') {
    ev.preventDefault();
    state.manualLift = true;
    updateTouchHeightChip();
  }
});

window.addEventListener('keyup', (ev) => {
  if (ev.code === 'Space') {
    state.manualLift = false;
    updateTouchHeightChip();
  }
});

// ================= BUTTON WIRING =================
el.btnStart.addEventListener('click', () => startSession(false));
el.btnDemo.addEventListener('click', () => startSession(true));
el.btnQuickCam.addEventListener('click', () => toggleCamera());
el.btnHudCam.addEventListener('click', () => toggleCamera());
el.btnSettings.addEventListener('click', openSettings);
el.btnSheetClose.addEventListener('click', closeSettings);
el.scrim.addEventListener('click', closeSettings);

el.btnBack.addEventListener('click', () => {
  if (state.isDemo) {
    setScreen('menu');
    return;
  }
  state.paused = true;
  el.pauseLayer.hidden = false;
});

el.btnResume.addEventListener('click', () => {
  state.paused = false;
  el.pauseLayer.hidden = true;
});

el.btnRestart.addEventListener('click', () => resetCupSession(false));
el.btnQuit.addEventListener('click', () => {
  state.paused = false;
  el.pauseLayer.hidden = true;
  setScreen('menu');
});

el.btnFinish.addEventListener('click', finishCupSession);

el.btnHeightHigh.addEventListener('click', () => {
  state.manualHeight = 0.84;
  updateTouchHeightChip();
});

el.btnHeightLow.addEventListener('click', () => {
  state.manualHeight = 0.14;
  updateTouchHeightChip();
});

const startLift = (ev) => {
  ev.preventDefault();
  state.manualLift = true;
  updateTouchHeightChip();
};
const endLift = () => {
  state.manualLift = false;
  updateTouchHeightChip();
};
el.btnLift.addEventListener('pointerdown', startLift);
el.btnLift.addEventListener('pointerup', endLift);
el.btnLift.addEventListener('pointerleave', endLift);
el.btnLift.addEventListener('pointercancel', endLift);

el.btnResetCup.addEventListener('click', () => resetCupSession(false));

el.btnDemoReplay.addEventListener('click', () => resetCupSession(true));
el.btnDemoTry.addEventListener('click', () => startSession(false));

el.btnRetry.addEventListener('click', () => startSession(false));
el.btnResultMenu.addEventListener('click', () => setScreen('menu'));

el.btnSave.addEventListener('click', () => {
  const url = renderer.exportSnapshot(fluid.canvas, state.fill);
  const a = document.createElement('a');
  a.href = url;
  a.download = `latte-art-${state.patternId}-${Date.now()}.png`;
  a.click();
});

// Settings Controls
el.optCamera.addEventListener('change', () => toggleCamera(el.optCamera.checked));

el.btnSwitchCam.addEventListener('click', async () => {
  const nextFacing = handTracker.facing === 'user' ? 'environment' : 'user';
  handTracker.facing = nextFacing;
  if (handTracker.running) {
    await handTracker.start(nextFacing);
  }
  syncCameraUI();
  el.calStatus.textContent = nextFacing === 'user' ? '已切换至前置摄像头。' : '已切换至后置摄像头。';
});

el.btnInvertPalm.addEventListener('click', () => {
  handTracker.invertPalm = !handTracker.invertPalm;
  el.calStatus.textContent = handTracker.invertPalm
    ? '已反转手心/手背判定方向。'
    : '已恢复标准手心/手背判定方向。';
});

el.btnCalHigh.addEventListener('click', () => {
  el.calStatus.textContent = handTracker.calibrateHigh()
    ? '已记录当前右手位置为「高位融合」参考。'
    : '请先开启摄像头并让右手进入画面。';
});

el.btnCalLow.addEventListener('click', () => {
  el.calStatus.textContent = handTracker.calibrateLow()
    ? '已记录当前右手位置为「低位拉花」参考。'
    : '请先开启摄像头并让右手进入画面。';
});

el.optGuide.addEventListener('change', () => {
  state.showGuide = el.optGuide.checked;
  if (state.screen === 'pour' && !state.isDemo) {
    const pat = getPattern(state.patternId);
    state.guidePoints = state.showGuide ? buildArtGuidePoints(pat, 96) : [];
  }
});

el.btnCalLevel.addEventListener('click', () => {
  if (tiltSensor.calibrateLevel()) {
    el.tiltStatus.textContent = '已将当前握持角度校准为杯身水平。';
  } else {
    el.tiltStatus.textContent = '当前设备未检测到陀螺仪，已启用智能控杯辅助。';
  }
});

// ================= MAIN SIMULATION LOOP =================
function tick(now) {
  requestAnimationFrame(tick);

  const dt = Math.min(0.033, Math.max(0.004, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  if (state.screen === 'menu') return;

  // Keep WebGL fluid resolution crisp and matched to display cup size
  const cw = el.cupCanvas.clientWidth || 512;
  const ch = el.cupCanvas.clientHeight || 512;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const targetPx = Math.min(ch, cw) * 0.72 * dpr;
  fluid.ensureOutputSize(targetPx);

  if (state.paused || state.screen === 'result') {
    fluid.renderDisplay(state.tiltX, state.tiltY, state.fill);
    renderer.draw(
      fluid.canvas,
      {
        tiltX: state.screen === 'result' ? lerp(state.tiltX, 0, 0.08) : state.tiltX,
        tiltY: state.screen === 'result' ? lerp(state.tiltY, 0, 0.08) : state.tiltY,
        fill: state.fill,
        spill: 0,
        spillRisk: 0,
        isResult: state.screen === 'result',
        isDemo: state.isDemo,
        stage: state.stage,
        ghostAlpha: 0,
        stageFlash: 0,
        showPitcher: false,
        pouring: false,
        flow: 0,
        height: 0.85,
        aimX: state.aimX,
        aimY: state.aimY,
        backOfHand: false,
        handDetected: false,
        idealTiltX: 0,
      },
      dt,
    );
    if (state.screen === 'result') {
      state.tiltX = lerp(state.tiltX, 0, 1 - Math.exp(-dt * 4));
      state.tiltY = lerp(state.tiltY, 0, 1 - Math.exp(-dt * 4));
    }
    return;
  }

  // Compute ideal left-hand cup tilt for current liquid fullness:
  // Tilted (~0.52) at start (low espresso), gradually leveling to 0.0 as cup fills to 95%!
  const levelProgress = clamp((state.fill - 0.56) / 0.36, 0, 1);
  state.idealTiltX = 0.52 * (1 - levelProgress);
  const idealTiltY = 0.16 * (1 - levelProgress);

  let showPitcher = false;
  let guideBead = null;

  if (state.isDemo) {
    // --- DEMO MODE (Real GPU Fluid Physics driven by Barista Choreography!) ---
    const pat = getPattern(state.patternId);
    state.demoTime += dt;
    const totalDur = pat.fusionDuration + pat.artDuration;
    const sample = pat.sampleDemo(Math.min(state.demoTime, totalDur));

    state.aimX = sample.x;
    state.aimY = sample.y;
    state.height = sample.height;
    state.flow = sample.flow;
    state.pouring = sample.pouring;
    state.backOfHand = !sample.pouring;
    state.tiltX = lerp(state.tiltX, sample.tiltX ?? 0, 1 - Math.exp(-dt * 6));
    state.tiltY = lerp(state.tiltY, sample.tiltY ?? 0, 1 - Math.exp(-dt * 6));
    state.stage = state.demoTime < pat.fusionDuration ? 'fusion' : 'art';
    // Hide virtual pitcher cleanly once demo completes so the finished latte art shines unobstructed!
    showPitcher = state.demoTime < totalDur - 0.15;

    if (state.pouring) {
      // Scale volume rise to fill cup cleanly over demo duration
      state.fill = clamp(state.fill + state.flow * dt * 0.115, INITIAL_FILL, 0.96);
    }
    updateStageHud();
  } else {
    // --- INTERACTIVE BARISTA MODE ---
    // 1. Left Hand Cup Tilt (Phone Gyroscope or Smooth Auto-Assist)
    const gyro = tiltSensor.sample(dt);
    if (gyro.ready) {
      state.tiltX = gyro.x;
      state.tiltY = gyro.y;
    } else {
      // Graceful auto-assist tilt when no gyroscope (tilted for fusion, levels out as cup fills!)
      state.tiltX = lerp(state.tiltX, state.idealTiltX, 1 - Math.exp(-dt * 3.5));
      state.tiltY = lerp(state.tiltY, idealTiltY, 1 - Math.exp(-dt * 3.5));
    }

    // 2. Right Hand Tracking (MediaPipe Camera) OR Pointer/Touch Fallback
    if (handTracker.running) {
      const hr = handTracker.update(now, state.stage === 'fusion');
      state.handDetected = hr.detected;
      if (hr.detected) {
        state.aimX = hr.x;
        state.aimY = hr.y;
        state.height = hr.height;
        state.pouring = hr.pouring;
        state.flow = hr.flow;
        state.backOfHand = hr.backOfHand;
        showPitcher = true;

        // Live crisp gesture badge on corner camera PIP
        if (hr.lowPinchOnly) {
          if (hr.pouring) {
            el.camStatusChip.textContent = '低位 · 捏合出沫';
            el.camStatusChip.className = 'cam-chip pouring';
          } else {
            el.camStatusChip.textContent = '低位 · 松指抬缸';
            el.camStatusChip.className = 'cam-chip lifted';
          }
        } else if (hr.backOfHand) {
          el.camStatusChip.textContent = '高位 · 手背抬缸';
          el.camStatusChip.className = 'cam-chip lifted';
        } else if (hr.pouring) {
          el.camStatusChip.textContent = '高位 · 捏合融合';
          el.camStatusChip.className = 'cam-chip pouring';
        } else {
          el.camStatusChip.textContent = '掌心 · 捏合倒奶';
          el.camStatusChip.className = 'cam-chip';
        }
      } else {
        state.pouring = false;
        state.flow = 0;
        state.backOfHand = false;
        el.camStatusChip.textContent = '请伸出右手';
        el.camStatusChip.className = 'cam-chip';
      }
    } else {
      // Touch / Mouse fallback (matches same high/low + lift physics!)
      state.handDetected = true;
      state.aimX = lerp(state.aimX, state.pointerX, 1 - Math.exp(-dt * 24));
      state.aimY = lerp(state.aimY, state.pointerY, 1 - Math.exp(-dt * 24));
      state.height = lerp(state.height, state.manualHeight, 1 - Math.exp(-dt * 12));
      state.backOfHand = state.manualLift;
      state.pouring = state.pointerDown && !state.manualLift;
      // Lower height -> larger milk flow rate!
      state.flow = state.pouring ? clamp(0.42 + (1 - state.height) * 0.56, 0.36, 0.96) : 0;
      showPitcher = true;
    }

    // 3. Liquid Fill & Two-Phase Transition (Fusion -> Latte Art)
    if (state.pouring) {
      // Higher flow when pouring low; steady rise during fusion
      const fillRate = (0.088 + (1 - state.height) * 0.052) * state.flow;
      state.fill = clamp(state.fill + fillRate * dt, INITIAL_FILL, FULL_CUP_FILL);
    }

    // Smoothly fade out Start Ghost Silhouette once fusion begins
    const targetGhost = state.stage === 'fusion' ? clamp(1 - (state.fill - INITIAL_FILL) / 0.14, 0, 1) : 0;
    state.ghostAlpha = lerp(state.ghostAlpha, targetGhost, 1 - Math.exp(-dt * 6));

    // Check transition from Stage 1 (Fusion) -> Stage 2 (Latte Art)
    if (state.stage === 'fusion' && state.fill >= FUSION_TARGET_FILL) {
      state.stage = 'art';
      state.stageFlash = 1.0;
      // In touch/mouse fallback mode, gently lower virtual pitcher height into white-foam zone once fusion completes!
      if (!handTracker.running && !state.autoSwitchedTouchHeight) {
        state.manualHeight = 0.14;
        state.autoSwitchedTouchHeight = true;
        updateTouchHeightChip();
      }
    }

    if (state.stage === 'art') {
      state.artElapsed += dt;
      const pat = getPattern(state.patternId);
      if (state.guidePoints.length > 0 && pat.sampleArt) {
        const loopT = state.artElapsed % pat.artDuration;
        guideBead = pat.sampleArt(loopT);
      }
    }

    // 4. Spill Physics: tilting heavily when cup is nearly full risks spilling over rim!
    const tiltMag = Math.hypot(state.tiltX, state.tiltY);
    const safeTilt = clamp((1.03 - state.fill) * 2.2, 0.12, 1.0);
    const excess = Math.max(0, tiltMag - safeTilt);
    state.spillRisk = clamp(excess / 0.25, 0, 1);
    state.spill = excess > 0.12 ? clamp((excess - 0.12) * 3.2, 0, 1) : 0;
    if (state.spill > 0.05) {
      state.spillTotal += state.spill * dt;
    }

    // 5. Auto-complete gracefully when cup reaches brim
    if (state.fill >= FULL_CUP_FILL - 0.002) {
      state.pouring = false;
      state.flow = 0;
      state.settleTimer += dt;
      if (state.settleTimer > 0.65) {
        finishCupSession();
      }
    }

    updateStageHud();
  }

  state.stageFlash = Math.max(0, state.stageFlash - dt * 1.35);

  // Step GPU Navier-Stokes Fluid Simulation & Render Anti-Aliased Cel-Shaded Coffee!
  fluid.step(dt, {
    pouring: state.pouring,
    x: state.aimX,
    y: state.aimY,
    height: state.height,
    flow: state.flow,
    tiltX: state.tiltX,
    tiltY: state.tiltY,
    fill: state.fill,
    stage: state.stage,
  });

  // Render Cel-Shaded 3D Ceramic Cup, Ghost Silhouette, Milk Stream & Minimal Gauges
  const res = renderer.draw(
    fluid.canvas,
    {
      tiltX: state.tiltX,
      tiltY: state.tiltY,
      fill: state.fill,
      spill: state.spill,
      spillRisk: state.spillRisk,
      isResult: false,
      isDemo: state.isDemo,
      stage: state.stage,
      ghostAlpha: state.ghostAlpha,
      stageFlash: state.stageFlash,
      showPitcher,
      pouring: state.pouring,
      flow: state.flow,
      height: state.height,
      aimX: state.aimX,
      aimY: state.aimY,
      backOfHand: state.backOfHand,
      handDetected: state.handDetected,
      idealTiltX: state.idealTiltX,
      guidePoints: state.guidePoints,
      guideBead,
    },
    dt,
  );
  if (res) lastLayout = res.layout;
}

// Boot
buildPatternCards();
syncCameraUI();
setScreen('menu');
requestAnimationFrame(tick);
