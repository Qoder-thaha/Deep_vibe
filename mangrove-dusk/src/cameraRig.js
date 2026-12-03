import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, smootherstep } from './utils.js';

const MODE_NAMES = ['Chase', 'Helm', 'Drone'];

const MODES = {
  chase: {
    distance: 10.1,
    pitchBase: .18,
    height: 1.8,
    lookAhead: 3.9,
    lookHeight: 1.02,
    fov: 55,
    smoothing: 3.4,
    minPitch: -.14,
    maxPitch: .62,
  },
  helm: {
    fov: 67,
    smoothing: 11.5,
  },
  drone: {
    distance: 15.8,
    pitchBase: .33,
    height: 2.2,
    lookAhead: 5.2,
    lookHeight: .8,
    fov: 51,
    smoothing: 2.1,
    minPitch: .08,
    maxPitch: .78,
  },
};

export function createCameraRig(camera, boat, world, water, element) {
  camera.fov = 44;
  camera.near = .1;
  camera.far = 620;
  camera.updateProjectionMatrix();

  let mode = 'intro';
  let modeIndex = 0;
  let started = false;
  let initialized = false;

  let yawOffset = 0;
  let pitchOffset = 0;
  let zoomBias = 0;
  let distance = 8.7;

  let dragging = false;
  let pointerId = null;
  let lastX = 0;
  let lastY = 0;
  let lastInteract = -20;
  let hintDismissed = false;

  let lookSmoothed = new THREE.Vector3();
  let shake = 0;
  let lastTime = 0;

  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let menuShownAt = -1;
  let introSettle = 0;
  let pointerX = 0;
  let pointerY = 0;
  let parallaxX = 0;
  let parallaxY = 0;

  const scratchForward = new THREE.Vector3();
  const scratchRight = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function headingForward(physics, out = scratchForward) {
    return out.set(Math.sin(physics.heading), 0, Math.cos(physics.heading));
  }

  function headingRight(physics, out = scratchRight) {
    return out.set(Math.cos(physics.heading), 0, -Math.sin(physics.heading));
  }

  function clampAboveWorld(position, time) {
    const surface = water.sampleHeight(position.x, position.z, time);
    const ground = world.heightAt(position.x, position.z);
    const floor = Math.max(surface + .62, ground + 1.0);
    if (position.y < floor) position.y = floor;
  }

  function introPose(time, physics) {
    const forward = headingForward(physics);
    const right = headingRight(physics);
    const age = menuShownAt < 0 ? 0 : Math.max(0, time - menuShownAt);

    // The title screen opens high over the channel and cranes down into a
    // low, backlit three-quarter shot of the moored trawler. The framing
    // tightens for portrait screens so she stays whole in frame.
    introSettle = reduceMotion ? 1 : smootherstep(0, 11, age);

    const wide = smoothstep(.85, 1.5, camera.aspect);
    const portrait = 1 - smoothstep(.72, 1.1, camera.aspect);
    const settle = introSettle;

    const drift = Math.sin(time * .045 + .4) * (.1 + wide * .03);
    const behind = physics.heading + Math.PI + .42 + drift + parallaxX * .05;

    const nearDistance = lerp(14.6, 21.5, portrait) + wide * 1.5 + Math.sin(time * .062) * .5;
    const highDistance = nearDistance + lerp(10.5, 6.5, portrait);
    const distanceNow = lerp(highDistance, nearDistance, settle);

    const nearHeight = lerp(3, 4.5, portrait) + wide * .55 + Math.sin(time * .08 + 1.6) * .18;
    const highHeight = lerp(12.5, 9.5, portrait);
    const height = lerp(highHeight, nearHeight, settle) - parallaxY * .5;

    desired.set(
      physics.position.x + Math.sin(behind) * distanceNow,
      physics.position.y + height,
      physics.position.z + Math.cos(behind) * distanceNow
    );
    clampAboveWorld(desired, time);

    const sideLook = lerp(3.2, .7, portrait) * settle;
    const aheadLook = lerp(lerp(15.5, 9, portrait), .3, settle) + Math.sin(time * .05 + 1.1) * .5;
    target.copy(physics.position)
      .addScaledVector(right, sideLook)
      .addScaledVector(forward, aheadLook);
    target.y = physics.position.y + lerp(lerp(2.1, 1.7, portrait), lerp(1.32, 2.1, portrait), settle);
  }

  function chasePose(time, physics, settings) {
    const forward = headingForward(physics);
    const speedFactor = clamp(Math.abs(physics.speed) / 8.2, 0, 1);
    const pitchAngle = clamp(settings.pitchBase + pitchOffset, settings.minPitch, settings.maxPitch);
    const distanceNow = clamp(settings.distance + zoomBias, 4.4, 15) + speedFactor * 1.6;
    const behind = physics.heading + Math.PI + yawOffset;
    const horizontal = Math.cos(pitchAngle) * distanceNow;
    desired.set(
      physics.position.x + Math.sin(behind) * horizontal,
      physics.position.y + settings.height + Math.sin(pitchAngle) * distanceNow,
      physics.position.z + Math.cos(behind) * horizontal
    );
    clampAboveWorld(desired, time);

    const ahead = clamp(settings.lookAhead + Math.abs(physics.speed) * .24, settings.lookAhead, 6.2);
    target.copy(physics.position)
      .addScaledVector(forward, ahead);
    target.y = physics.position.y + settings.lookHeight;
  }

  function dronePose(time, physics) {
    const settings = MODES.drone;
    const forward = headingForward(physics);
    const pitchAngle = clamp(settings.pitchBase + pitchOffset, settings.minPitch, settings.maxPitch);
    const distanceNow = clamp(settings.distance + zoomBias, 9, 25);
    const behind = physics.heading + Math.PI + .34 + yawOffset;
    desired.set(
      physics.position.x + Math.sin(behind) * Math.cos(pitchAngle) * distanceNow,
      physics.position.y + settings.height + Math.sin(pitchAngle) * distanceNow,
      physics.position.z + Math.cos(behind) * Math.cos(pitchAngle) * distanceNow
    );
    clampAboveWorld(desired, time);
    target.copy(physics.position).addScaledVector(forward, settings.lookAhead);
    target.y = physics.position.y + settings.lookHeight;
  }

  function helmPose(time, physics) {
    boat.root.updateWorldMatrix(true, true);
    const eye = new THREE.Vector3(-.28, 2.1, -.28);
    boat.body.localToWorld(eye);
    const look = new THREE.Vector3(-.16, .86, 10);
    boat.body.localToWorld(look);

    direction.subVectors(look, eye).normalize();
    const lookYaw = -yawOffset;
    direction.applyAxisAngle(up, lookYaw);
    const horizontalLength = Math.hypot(direction.x, direction.z) || .0001;
    const lookPitch = clamp(pitchOffset * .85, -.5, .55);
    direction.y += Math.tan(lookPitch) * horizontalLength;
    direction.normalize();

    desired.copy(eye);
    target.copy(eye).addScaledVector(direction, 22);

    const bob = Math.sin(time * 1.9) * .006 + Math.sin(time * 3.3 + .8) * .004;
    desired.y += bob;
    target.y += bob;
  }

  function addShake(time, physics) {
    const speedFactor = clamp(Math.abs(physics.speed) / 8.2, 0, 1);
    const amp = started ? speedFactor * .012 + physics.impact * .075 : 0;
    if (amp <= 0.0001) return;
    camera.position.x += Math.sin(time * 26.1) * amp;
    camera.position.y += Math.sin(time * 33.7 + 1.3) * amp * .72;
    camera.position.z += Math.cos(time * 23.3 + .4) * amp;
    shake = amp;
  }

  function update(dt, time, physics) {
    lastTime = time;
    dt = Math.min(dt, .05);

    if (mode === 'intro') {
      parallaxX = damp(parallaxX, pointerX, 2.2, dt);
      parallaxY = damp(parallaxY, pointerY, 2.2, dt);
      introPose(time, physics);
    } else if (mode === 'helm') {
      helmPose(time, physics);
    } else if (mode === 'drone') {
      dronePose(time, physics);
    } else {
      chasePose(time, physics, MODES.chase);
    }

    if (!initialized) {
      camera.position.copy(desired);
      lookSmoothed.copy(target);
      initialized = true;
    } else {
      const settings = MODES[mode] || MODES.chase;
      const smoothing = mode === 'intro' ? 2.2 : settings.smoothing;
      camera.position.x = damp(camera.position.x, desired.x, smoothing, dt);
      camera.position.y = damp(camera.position.y, desired.y, smoothing, dt);
      camera.position.z = damp(camera.position.z, desired.z, smoothing, dt);
      lookSmoothed.x = damp(lookSmoothed.x, target.x, 7.5, dt);
      lookSmoothed.y = damp(lookSmoothed.y, target.y, 7.5, dt);
      lookSmoothed.z = damp(lookSmoothed.z, target.z, 7.5, dt);
    }

    if (!dragging && started && (mode === 'chase' || mode === 'drone')) {
      const idle = time - lastInteract;
      if (idle > 3.4 && Math.abs(physics.speed) > .9) {
        yawOffset = damp(yawOffset, 0, .6, dt);
        pitchOffset = damp(pitchOffset, 0, .6, dt);
        zoomBias = damp(zoomBias, 0, .4, dt);
      }
    }

    clampAboveWorld(camera.position, time);
    addShake(time, physics);

    camera.up.set(0, 1, 0);
    camera.lookAt(lookSmoothed);
    if (started && mode !== 'helm') {
      camera.rotateZ(physics.roll * .16 + physics.yawRate * .015);
    } else if (mode === 'helm') {
      camera.rotateZ(physics.roll * .55);
    }

    let baseFov;
    if (mode === 'intro') {
      const portrait = 1 - smoothstep(.72, 1.1, camera.aspect);
      baseFov = lerp(50, 45, introSettle) + portrait * 4;
    } else {
      baseFov = MODES[mode]?.fov ?? 55;
    }
    const speedFactor = clamp(Math.abs(physics.speed) / 8.2, 0, 1);
    const targetFov = baseFov + (mode === 'intro' ? 0 : speedFactor * 5.2);
    if (Math.abs(camera.fov - targetFov) > .01) {
      camera.fov = damp(camera.fov, targetFov, 2.5, dt);
      camera.updateProjectionMatrix();
    }

    if (mode === 'chase' || mode === 'drone') {
      const settings = MODES[mode];
      distance = damp(distance, clamp(settings.distance + zoomBias, 4.4, 24), 2, dt);
    }
  }

  function snap(physics) {
    initialized = false;
    lookSmoothed.copy(physics.position);
    update(1 / 60, lastTime, physics);
  }

  function begin() {
    if (started) return;
    started = true;
    mode = 'chase';
    modeIndex = 0;
    yawOffset = 0;
    pitchOffset = 0;
    zoomBias = 0;
  }

  function showMenu() {
    menuShownAt = lastTime;
    introSettle = reduceMotion ? 1 : 0;
  }

  function cycle() {
    if (!started) return 'Chase';
    modeIndex = (modeIndex + 1) % MODE_NAMES.length;
    mode = ['chase', 'helm', 'drone'][modeIndex];
    yawOffset = 0;
    pitchOffset = 0;
    zoomBias = 0;
    if (mode === 'helm') {
      dragging = false;
      element.classList.remove('dragging');
    }
    return mode === 'helm' ? 'Helm view — take the wheel' : `${mode === 'chase' ? 'Chase' : 'Drone'} camera`;
  }

  function resetView(physics) {
    mode = started ? 'chase' : 'intro';
    modeIndex = 0;
    yawOffset = 0;
    pitchOffset = 0;
    zoomBias = 0;
    initialized = false;
    snap(physics);
  }

  function onPointerDown(event) {
    if (!started) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest?.('.hud button')) return;
    dragging = true;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    lastInteract = lastTime;
    element.classList.add('dragging');
    element.setPointerCapture?.(event.pointerId);
    if (!hintDismissed) {
      hintDismissed = true;
      document.getElementById('camera-hint')?.classList.add('hidden');
    }
  }

  function onPointerMove(event) {
    if (!dragging || event.pointerId !== pointerId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    lastInteract = lastTime;
    const sensitivity = event.pointerType === 'touch' ? .0065 : .0042;
    yawOffset -= dx * sensitivity;
    pitchOffset = clamp(pitchOffset + dy * (event.pointerType === 'touch' ? .0052 : .0035), -.7, .85);
  }

  function endDrag(event) {
    if (event && pointerId !== null && event.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    element.classList.remove('dragging');
  }

  function onWheel(event) {
    if (!started) return;
    event.preventDefault();
    zoomBias = clamp(zoomBias + event.deltaY * .0065, -4.2, 7.5);
    lastInteract = lastTime;
    if (!hintDismissed) {
      hintDismissed = true;
      document.getElementById('camera-hint')?.classList.add('hidden');
    }
  }

  window.addEventListener('pointermove', event => {
    if (started) return;
    pointerX = clamp((event.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
    pointerY = clamp((event.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1);
  }, { passive: true });

  element.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  element.addEventListener('wheel', onWheel, { passive: false });

  return {
    update,
    begin,
    showMenu,
    snap,
    cycle,
    resetView,
    isStarted: () => started,
    getMode: () => mode,
    getModeName: () => (mode === 'intro' ? 'Intro' : mode === 'helm' ? 'Helm' : mode === 'drone' ? 'Drone' : 'Chase'),
    getShake: () => shake,
    endDrag,
  };
}
