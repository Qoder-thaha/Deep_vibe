import * as THREE from 'three';
import { createMaterials } from './materials.js';
import { createWorld } from './world.js';
import { Water } from './water.js';
import { createBoat } from './boat.js';
import { createFishPopulation } from './fish.js';
import { createBoatPhysics } from './physics.js';
import { createCameraRig } from './cameraRig.js';
import { PostPipeline } from './post.js';
import { createAudio } from './audio.js';
import { clamp, damp } from './utils.js';

const stage = document.getElementById('stage');
const loading = document.getElementById('loading');
const loadFill = document.getElementById('load-fill');
const loadLabel = document.getElementById('load-label');
const intro = document.getElementById('intro');
const beginButton = document.getElementById('begin');
const menuSound = document.getElementById('menu-sound');
const hud = document.getElementById('hud');
const speedEl = document.getElementById('speed');
const throttleFill = document.getElementById('throttle-fill');
const throttleNotch = document.getElementById('throttle-notch');
const bearingEl = document.getElementById('bearing');
const clockEl = document.getElementById('clock');
const compassTape = document.getElementById('compass-tape');
const compassWindow = document.querySelector('.compass-window');
const noticeEl = document.getElementById('notice-text');
const toastEl = document.getElementById('toast');
const helpCard = document.getElementById('helm-card');
const helpToggle = document.getElementById('help-toggle');
const helpClose = document.getElementById('help-close');
const soundToggle = document.getElementById('sound-toggle');
const cameraHint = document.getElementById('camera-hint');
const webglError = document.getElementById('webgl-error');

const CARDINALS = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

let app = null;
let toastTimeout = 0;
let lastToast = '';

function nextFrame() {
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(finish);
    setTimeout(finish, 80);
  });
}

function setLoad(progress, label) {
  loadFill.style.width = `${Math.round(progress * 100)}%`;
  if (label) loadLabel.textContent = label;
}

function showToast(text, duration = 3600) {
  if (!text || text === lastToast) return;
  lastToast = text;
  toastEl.textContent = text;
  toastEl.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    toastEl.classList.remove('visible');
    if (lastToast === text) lastToast = '';
  }, duration);
}

function buildCompass() {
  if (!compassTape) return [];
  const marks = [];
  for (let deg = 0; deg < 360; deg += 15) {
    const span = document.createElement('span');
    const label = CARDINALS[deg];
    span.textContent = label || (deg % 30 === 0 ? String(deg / 10).padStart(2, '0') : '');
    if (label === 'N' || label === 'E' || label === 'S' || label === 'W') span.className = 'cardinal';
    span.dataset.deg = String(deg);
    compassTape.appendChild(span);
    marks.push({ deg, el: span });
  }
  return marks;
}

const compassMarks = buildCompass();
let compassWidth = 300;
let lastBearingShown = -1;
let lastSpeedShown = -1;
let lastClockShown = '';
let displaySpeed = 0;
let noticeStage = -1;
const NOTICE_STAGES = [
  { distance: 0, html: 'The tide is turning.<br><em>Keep to the channel.</em>' },
  { distance: 85, html: 'Egrets keep the western bank.<br><em>Follow the deeper green.</em>' },
  { distance: 210, html: 'The roots are breathing.<br><em>Slacken your wake.</em>' },
  { distance: 380, html: 'The light is nearly gone.<br><em>Turn for home.</em>' },
];

function measureCompass() {
  compassWidth = compassWindow?.clientWidth || 300;
  lastBearingShown = -1;
}

function updateCompass(bearingValue) {
  const rounded = Math.round(bearingValue * 10) / 10;
  if (Math.abs(rounded - lastBearingShown) < .08) return;
  lastBearingShown = rounded;
  const pxPerDeg = compassWidth / 96;
  const center = compassWidth / 2;
  for (const mark of compassMarks) {
    let delta = ((mark.deg - bearingValue + 540) % 360) - 180;
    mark.el.style.left = `${center + delta * pxPerDeg}px`;
  }
  const whole = Math.round(bearingValue) % 360;
  bearingEl.textContent = `${String(whole).padStart(3, '0')}°`;
}

function setHelpOpen(open) {
  if (!helpCard || !helpToggle) return;
  helpCard.classList.toggle('visible', open);
  helpCard.setAttribute('aria-hidden', String(!open));
  helpToggle.setAttribute('aria-pressed', String(open));
}

function syncSoundButtons() {
  if (!app?.audio) return;
  const started = app.audio.isStarted();
  const available = app.audio.isAvailable();
  const muted = !started || app.audio.isMuted();
  if (soundToggle) {
    soundToggle.classList.toggle('muted', muted);
    soundToggle.setAttribute('aria-pressed', String(!muted));
    soundToggle.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }
  if (menuSound) {
    menuSound.classList.toggle('hidden', !available);
    menuSound.classList.toggle('muted', muted);
    menuSound.setAttribute('aria-pressed', String(!muted));
    menuSound.setAttribute('aria-label', !started ? 'Turn on ambient sound' : muted ? 'Unmute sound' : 'Mute sound');
  }
}

function toggleSound() {
  if (!app?.audio) return;
  const muted = app.audio.toggleMuted();
  syncSoundButtons();
  showToast(muted ? 'Sound muted. The estuary falls quiet.' : 'Sound on. Listen to the water.', 2200);
}

async function toggleMenuSound() {
  if (!app?.audio) return;
  if (!app.audio.isStarted()) {
    const ok = await app.audio.start();
    if (ok) app.audio.setMuted(false);
  } else {
    app.audio.toggleMuted();
  }
  syncSoundButtons();
}

function updateHud(dt, time, physics) {
  displaySpeed = damp(displaySpeed, physics.speedKnots(), 5, dt);
  const shown = displaySpeed < .08 ? 0 : displaySpeed;
  if (Math.abs(shown - lastSpeedShown) > .04) {
    lastSpeedShown = shown;
    speedEl.textContent = shown.toFixed(1);
  }

  const throttle = clamp(physics.throttle, -1, 1);
  const amount = Math.abs(throttle) * 50;
  throttleFill.style.left = throttle >= 0 ? '50%' : `${50 - amount}%`;
  throttleFill.style.width = `${amount}%`;
  throttleNotch.style.left = `${50 + throttle * 50}%`;

  updateCompass(physics.bearing());

  const startMinute = 18 * 60 + 42;
  const minutes = startMinute + Math.floor((app.started ? time - app.startedAt : 0) / 4);
  const hours = Math.floor(minutes / 60) % 24;
  const mins = Math.floor(minutes % 60);
  const clockText = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  if (clockText !== lastClockShown) {
    lastClockShown = clockText;
    clockEl.textContent = clockText;
  }

  let stageIndex = 0;
  for (let i = NOTICE_STAGES.length - 1; i >= 0; i--) {
    if (physics.distance > NOTICE_STAGES[i].distance) {
      stageIndex = i;
      break;
    }
  }
  if (stageIndex !== noticeStage) {
    noticeStage = stageIndex;
    noticeEl.innerHTML = NOTICE_STAGES[stageIndex].html;
  }
}

function update(dt, time) {
  if (!app) return;
  const { physics, boat, cameraRig, world, water, audio, fish } = app;

  const input = app.started
    ? {
      throttleAxis: (app.keys.KeyW || app.keys.ArrowUp || app.touch.ahead ? 1 : 0)
        + (app.keys.KeyS || app.keys.ArrowDown || app.touch.reverse ? -1 : 0),
      steerAxis: (app.keys.KeyD || app.keys.ArrowRight || app.touch.right ? 1 : 0)
        + (app.keys.KeyA || app.keys.ArrowLeft || app.touch.left ? -1 : 0),
      boost: !!(app.keys.ShiftLeft || app.keys.ShiftRight),
      neutral: !!app.keys.Space,
      anchored: false,
    }
    : { throttleAxis: 0, steerAxis: 0, boost: false, neutral: false, anchored: true };

  physics.update(dt, time, input);
  physics.applyPose(boat);
  boat.updateVisual(dt, time, physics);
  cameraRig.update(dt, time, physics);
  fish.update(dt, time);
  world.update(time, dt, physics.position, app.camera);
  water.update(time, dt, app.camera, physics);
  audio.update(dt, time, physics);

  const events = physics.drainEvents();
  if (events) {
    for (const event of events) {
      showToast(event.text, 3800);
      if (event.type === 'ground' || event.type === 'root') audio.impact(clamp(physics.impact + .35, 0, 1));
    }
  }

  if (app.started) updateHud(dt, time, physics);
}

function render(time) {
  if (!app) return;
  app.water.renderReflection(app.renderer, app.world.scene, app.camera);
  app.post.render(app.world.scene, app.camera, time);
}

function frame(now) {
  if (!app || app.stopped) return;
  requestAnimationFrame(frame);
  const raw = (now - app.lastNow) / 1000;
  app.lastNow = now;
  if (!app.ready) return;

  app.frameCount = (app.frameCount + 1) % 2;
  // A moving hull needs a fresh shadow every frame; at rest every other is
  // plenty and saves the forest a full shadow pass.
  const underway = Math.abs(app.physics.speed) > .05 || Math.abs(app.physics.yawRate) > .003;
  if (underway || app.frameCount === 0) app.renderer.shadowMap.needsUpdate = true;

  const dt = clamp(raw, .001, .05);
  app.elapsed += dt;
  update(dt, app.elapsed);
  render(app.elapsed);
}

function beginVoyage() {
  if (!app || !app.ready || app.started) return;
  app.started = true;
  app.startedAt = app.elapsed;
  app.cameraRig.begin();
  beginButton.blur();

  intro.classList.add('casting-off');
  intro.style.pointerEvents = 'none';
  intro.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => { intro.style.opacity = '0'; }, 480);
  window.setTimeout(() => intro.classList.add('hidden'), 1900);

  hud.classList.remove('hidden');
  hud.classList.add('fade-in');
  hud.setAttribute('aria-hidden', 'false');
  measureCompass();
  displaySpeed = 0;

  if (app.audio.isAvailable() && !app.audio.isStarted()) {
    app.audio.start().then(ok => { if (!ok) syncSoundButtons(); });
  }
  syncSoundButtons();

  window.setTimeout(() => {
    if (app.started) showToast('W eases ahead · A and D steer · C changes the view', 5200);
  }, 1400);
  window.setTimeout(() => {
    cameraHint?.classList.add('hidden');
  }, 12000);
}

function resetVoyage() {
  if (!app || !app.started) return;
  app.physics.reset();
  app.physics.applyPose(app.boat);
  app.boat.updateVisual(1 / 60, app.elapsed, app.physics);
  app.cameraRig.resetView(app.physics);
  app.cameraRig.snap(app.physics);
  app.water.wake?.reset();
  app.water.spray?.reset();
  displaySpeed = 0;
  noticeStage = -1;
  showToast('Back at the mooring. The tide has not waited.', 3200);
}

function handleKeyDown(event) {
  if (!app) return;

  if (!app.started) {
    if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') {
      if (event.code === 'Space' || event.code === 'Enter') event.preventDefault();
      beginVoyage();
    }
    return;
  }

  const held = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'];
  if (held.includes(event.code)) event.preventDefault();
  if (event.repeat) return;
  app.keys[event.code] = true;

  if (event.code === 'KeyC') {
    showToast(app.cameraRig.cycle(), 2600);
  } else if (event.code === 'KeyR') {
    resetVoyage();
  } else if (event.code === 'KeyH') {
    setHelpOpen(!helpCard.classList.contains('visible'));
    helpToggle.setAttribute('aria-pressed', String(helpCard.classList.contains('visible')));
  } else if (event.code === 'KeyM') {
    toggleSound();
  } else if (event.code === 'Escape') {
    setHelpOpen(false);
  }
}

function handleKeyUp(event) {
  if (!app) return;
  app.keys[event.code] = false;
}

function bindTouchHold(button, onDown, onUp) {
  if (!button) return;
  let active = false;
  const down = event => {
    event.preventDefault();
    active = true;
    button.setPointerCapture?.(event.pointerId);
    onDown();
  };
  const up = event => {
    if (!active) return;
    event?.preventDefault();
    active = false;
    onUp();
  };
  button.addEventListener('pointerdown', down);
  button.addEventListener('pointerup', up);
  button.addEventListener('pointercancel', up);
  button.addEventListener('lostpointercapture', up);
  button.addEventListener('contextmenu', event => event.preventDefault());
}

function bindUi() {
  beginButton.addEventListener('click', beginVoyage);
  menuSound?.addEventListener('click', toggleMenuSound);
  helpToggle.addEventListener('click', () => {
    const open = !helpCard.classList.contains('visible');
    setHelpOpen(open);
  });
  helpClose.addEventListener('click', () => setHelpOpen(false));
  soundToggle.addEventListener('click', toggleSound);

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', () => {
    if (!app) return;
    app.keys = {};
    app.touch = { left: false, right: false, ahead: false, reverse: false };
  });

  bindTouchHold(document.getElementById('touch-left'), () => { if (app) app.touch.left = true; }, () => { if (app) app.touch.left = false; });
  bindTouchHold(document.getElementById('touch-right'), () => { if (app) app.touch.right = true; }, () => { if (app) app.touch.right = false; });
  bindTouchHold(document.getElementById('touch-ahead'), () => { if (app) app.touch.ahead = true; }, () => { if (app) app.touch.ahead = false; });
  bindTouchHold(document.getElementById('touch-reverse'), () => { if (app) app.touch.reverse = true; }, () => { if (app) app.touch.reverse = false; });

  const onResize = () => {
    if (!app) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    app.camera.aspect = width / height;
    app.camera.updateProjectionMatrix();
    app.renderer.setSize(width, height);
    app.post.resize();
    app.water.resize();
    measureCompass();
  };
  window.addEventListener('resize', onResize);

  document.addEventListener('visibilitychange', () => {
    if (!app?.audio) return;
    app.audio.setPaused(document.hidden);
    if (!document.hidden) app.lastNow = performance.now();
  });
}

async function boot() {
  try {
    if (!window.WebGL2RenderingContext) throw new Error('WebGL 2 is required for this voyage.');

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x0b1b18, 1);
    renderer.domElement.setAttribute('aria-label', 'The estuary at sunset, seen from a small fishing trawler');
    stage.appendChild(renderer.domElement);

    setLoad(.06, 'Mixing rust, salt and last light…');
    await nextFrame();
    const materials = createMaterials(renderer);

    setLoad(.22, 'Raising two thousand mangroves…');
    await nextFrame();
    const world = createWorld(renderer, materials);

    setLoad(.6, 'Warming the trawler’s diesel…');
    await nextFrame();
    const boat = createBoat(materials);
    world.scene.add(boat.root);

    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, .1, 620);
    camera.position.set(4, 3, 96);

    const water = new Water(renderer, world, camera, materials.textures.foamMap);
    water.addToScene(world.scene);

    setLoad(.78, 'Reading the tide…');
    await nextFrame();
    const physics = createBoatPhysics(world, water);
    physics.applyPose(boat);
    boat.updateVisual(1 / 60, 0, physics);

    const cameraRig = createCameraRig(camera, boat, world, water, renderer.domElement);
    cameraRig.snap(physics);

    setLoad(.86, 'Waking the bait shoals…');
    await nextFrame();
    const fish = createFishPopulation(world.scene, world, water, physics);

    const post = new PostPipeline(renderer);
    const audio = createAudio();

    measureCompass();

    app = {
      renderer,
      materials,
      world,
      boat,
      camera,
      water,
      physics,
      fish,
      cameraRig,
      post,
      audio,
      keys: {},
      touch: { left: false, right: false, ahead: false, reverse: false },
      started: false,
      ready: false,
      stopped: false,
      startedAt: 0,
      elapsed: 0,
      lastNow: performance.now(),
      frameCount: 0,
    };
    window.__mangrove = app;
    syncSoundButtons();

    renderer.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      app.stopped = true;
      webglError.classList.remove('hidden');
      const heading = webglError.querySelector('h2');
      if (heading) heading.textContent = 'The river slipped away.';
    });

    setLoad(.92, 'Lighting the lantern…');
    await nextFrame();

    app.ready = true;
    requestAnimationFrame(frame);

    update(1 / 60, 0);
    render(0);
    requestAnimationFrame(() => {
      render(app.elapsed);
      setLoad(1, 'Slack water.');
      window.setTimeout(revealIntro, 420);
    });
  } catch (error) {
    console.error(error);
    loading.classList.add('hidden');
    intro.classList.add('hidden');
    hud.classList.add('hidden');
    webglError.classList.remove('hidden');
    const heading = webglError.querySelector('h2');
    if (heading) heading.textContent = error.message?.includes('WebGL') ? 'This voyage needs WebGL 2.' : 'The river could not be charted.';
  }
}

function revealIntro() {
  if (!app || app.started) return;
  app.cameraRig.showMenu();
  loading.style.opacity = '0';
  loading.style.pointerEvents = 'none';
  window.setTimeout(() => loading.classList.add('hidden'), 1500);
  intro.classList.remove('hidden');
  intro.classList.add('is-live');
  window.setTimeout(() => intro.classList.add('title-settled'), 2100);
  intro.style.opacity = '0';
  intro.setAttribute('aria-hidden', 'false');
  void intro.offsetWidth;
  requestAnimationFrame(() => {
    intro.style.opacity = '1';
  });
}

bindUi();
boot();
