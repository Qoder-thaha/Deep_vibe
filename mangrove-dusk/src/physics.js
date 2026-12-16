import * as THREE from 'three';
import { clamp, damp, smoothstep } from './utils.js';

const ENGINE_FORWARD = 2.75;
const ENGINE_REVERSE = 1.85;
const MAX_YAW = .56;
const MAX_BOUNDARY = 207;
const CELL = 15;

// Keel clearance at which mud starts dragging, and at which she is truly
// stuck. The gap between the two is deliberate: the bottom must bite
// gradually instead of behaving like an invisible wall. Keep the soft edge
// close to the keel: most of the lagoon floor sits just half a metre below
// the hull, and a wider band made swell troughs drag her in open water.
const SHOAL_SOFT = .26;
const GROUND_HARD = -.2;

const TERRAIN_PROBES = [
  { x: 0, z: 3.55, r: .3 },
  { x: -.82, z: 2.4, r: .32 },
  { x: .82, z: 2.4, r: .32 },
  { x: -1.06, z: .2, r: .3 },
  { x: 1.06, z: .2, r: .3 },
  { x: -.92, z: -2.35, r: .32 },
  { x: .92, z: -2.35, r: .32 },
  { x: 0, z: -3.5, r: .3 },
];

function cellKey(cx, cz) {
  return `${cx},${cz}`;
}

export function createBoatPhysics(world, water) {
  const heightAt = world.heightAt;
  const grid = new Map();

  for (const collider of world.colliders) {
    const reach = collider.radius + 2.2;
    const minX = Math.floor((collider.x - reach) / CELL);
    const maxX = Math.floor((collider.x + reach) / CELL);
    const minZ = Math.floor((collider.z - reach) / CELL);
    const maxZ = Math.floor((collider.z + reach) / CELL);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const key = cellKey(cx, cz);
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(collider);
      }
    }
  }

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const push = new THREE.Vector3();
  const probePoint = new THREE.Vector3();
  const waveNormal = new THREE.Vector3();

  const state = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    heading: 0,
    yawRate: 0,
    speed: 0,
    previousSpeed: 0,
    throttle: 0,
    targetThrottle: 0,
    rpm: 0,
    steer: 0,
    steerTarget: 0,
    heave: 0,
    pitch: 0,
    roll: 0,
    squat: 0,
    planing: 0,
    grounded: false,
    shallow: false,
    rootContact: false,
    clearance: 4,
    impact: 0,
    distance: 0,
    time: 0,
    waveLift: 0,
    lateralSlip: 0,
    events: [],
    atBoundary: false,
    inputThrottleAxis: 0,
  };

  let lastTerrainEvent = -10;
  let lastRootEvent = -10;
  let lastBoundaryEvent = -10;
  let lastThrottleAxis = 0;
  let seenRoots = new Set();
  let wasGrounded = false;
  let heaveVelocity = 0;
  let rollVelocity = 0;
  let pitchVelocity = 0;

  function addEvent(type, text, cooldown) {
    const now = state.time;
    if (type === 'ground' && now - lastTerrainEvent < cooldown) return;
    if (type === 'root' && now - lastRootEvent < cooldown) return;
    if (type === 'boundary' && now - lastBoundaryEvent < cooldown) return;
    if (type === 'ground') lastTerrainEvent = now;
    if (type === 'root') lastRootEvent = now;
    if (type === 'boundary') lastBoundaryEvent = now;
    state.events.push({ type, text });
  }

  function reset() {
    state.position.copy(world.startPosition);
    state.position.y = water.sampleHeight(state.position.x, state.position.z, state.time);
    state.velocity.set(0, 0, 0);
    state.heading = world.startHeading;
    state.yawRate = 0;
    state.speed = 0;
    state.previousSpeed = 0;
    state.throttle = 0;
    state.targetThrottle = 0;
    state.rpm = 0;
    state.steer = 0;
    state.steerTarget = 0;
    state.heave = state.position.y;
    state.pitch = 0;
    state.roll = 0;
    state.squat = 0;
    state.planing = 0;
    state.grounded = false;
    state.shallow = false;
    state.rootContact = false;
    state.clearance = 4;
    state.impact = 0;
    state.distance = 0;
    state.lateralSlip = 0;
    state.waveLift = 0;
    state.events.length = 0;
    state.atBoundary = false;
    state.inputThrottleAxis = 0;
    lastThrottleAxis = 0;
    wasGrounded = false;
    heaveVelocity = 0;
    rollVelocity = 0;
    pitchVelocity = 0;
    water.wake?.reset();
    water.spray?.reset();
  }

  function queryColliders(x, z) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const found = [];
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const bucket = grid.get(cellKey(ix, iz));
        if (bucket) {
          for (const c of bucket) {
            if (!seenRoots.has(c)) {
              seenRoots.add(c);
              found.push(c);
            }
          }
        }
      }
    }
    return found;
  }

  function testPointAgainstRoots(x, z, radius) {
    const colliders = queryColliders(x, z);
    let hit = 0;
    for (const c of colliders) {
      const dx = x - c.x;
      const dz = z - c.z;
      const minDist = radius + c.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || .001;
        const nx = dx / dist;
        const nz = dz / dist;
        const penetration = minDist - dist;
        push.x += nx * penetration;
        push.z += nz * penetration;
        hit = Math.max(hit, penetration);
        state.yawRate *= .96;
        state.impact = Math.max(state.impact, Math.min(.55, .06 + penetration * .3));
      }
    }
    return hit;
  }

  function collideRoots(fx, fz) {
    seenRoots.clear();
    push.set(0, 0, 0);
    let hit = 0;
    hit = Math.max(hit, testPointAgainstRoots(state.position.x, state.position.z, 1.02));
    hit = Math.max(hit, testPointAgainstRoots(state.position.x + fx * 2.6, state.position.z + fz * 2.6, .58));
    hit = Math.max(hit, testPointAgainstRoots(state.position.x - fx * 2.6, state.position.z - fz * 2.6, .58));
    if (hit > 0) {
      const len = Math.hypot(push.x, push.z) || 1;
      const nx = push.x / len;
      const nz = push.z / len;
      // Strip only the component driving into the wood and let her slide
      // along it; a hard reflection here reads as an invisible wall.
      const into = state.velocity.x * nx + state.velocity.z * nz;
      if (into < 0) {
        state.velocity.x -= nx * into * 1.03;
        state.velocity.z -= nz * into * 1.03;
      }
      const nudge = Math.min(.012, hit * .35);
      state.position.x += nx * nudge;
      state.position.z += nz * nudge;
      state.velocity.multiplyScalar(.975);
      state.rootContact = true;
      state.speed = state.velocity.dot(forward);
      addEvent('root', 'The prop washes against the mangrove roots. Ease astern.', 2.8);
    }
    return hit;
  }

  function collideTerrain(dt, time) {
    push.set(0, 0, 0);
    let deepest = 0;
    let softness = 0;
    let hard = false;
    const hullBottom = state.heave - .55;

    for (const p of TERRAIN_PROBES) {
      const px = state.position.x + right.x * p.x + forward.x * p.z;
      const pz = state.position.z + right.z * p.x + forward.z * p.z;
      const ground = heightAt(px, pz);
      const wave = water.sampleHeight(px, pz, time);
      const clearance = Math.max(hullBottom, wave - .55) - ground;
      state.clearance = Math.min(state.clearance, clearance);
      if (clearance >= SHOAL_SOFT) continue;

      const depth = clamp((SHOAL_SOFT - clearance) / (SHOAL_SOFT - GROUND_HARD), 0, 1);
      softness = Math.max(softness, depth);

      const eps = 1.35;
      const hx = (heightAt(px + eps, pz) - heightAt(px - eps, pz)) / (eps * 2);
      const hz = (heightAt(px, pz + eps) - heightAt(px, pz - eps)) / (eps * 2);
      probePoint.set(-hx, 0, -hz);
      if (probePoint.lengthSq() < 1e-6) probePoint.set(-forward.x, 0, -forward.z);
      probePoint.normalize();
      const penetration = SHOAL_SOFT - clearance;
      push.x += probePoint.x * penetration;
      push.z += probePoint.z * penetration;

      if (clearance < GROUND_HARD) {
        hard = true;
        deepest = Math.max(deepest, GROUND_HARD - clearance);
      }
    }

    state.shallow = softness > 0;
    if (softness > 0) {
      // The bottom swallows way gradually, giving the helm time to steer
      // back to deep water instead of stopping as if she struck a wall.
      // The old curve reached over four times this bite at the crest and
      // shed several knots in a second; this one bleeds speed but keeps way
      // on so crossing a visible bar feels like drag, not a handbrake.
      const mudDrag = .16 + softness * softness * 2.4;
      const drag = Math.exp(-mudDrag * dt);
      state.velocity.x *= drag;
      state.velocity.z *= drag;
      state.yawRate *= Math.exp(-softness * .9 * dt);
    }

    if (hard) {
      const len = Math.hypot(push.x, push.z) || 1;
      const nx = push.x / len;
      const nz = push.z / len;
      const into = state.velocity.x * nx + state.velocity.z * nz;
      if (into < 0) {
        state.velocity.x -= nx * into * 1.02;
        state.velocity.z -= nz * into * 1.02;
      }
      const correction = Math.min(.01, .002 + deepest * .3);
      state.position.x += nx * correction;
      state.position.z += nz * correction;
      state.grounded = true;
      state.impact = Math.max(state.impact, .12 + deepest * .2);
    }

    state.speed = state.velocity.dot(forward);
    state.lateralSlip = state.velocity.dot(right);

    const radial = Math.hypot(state.position.x, state.position.z);
    if (radial > MAX_BOUNDARY) {
      const nx = state.position.x / radial;
      const nz = state.position.z / radial;
      state.position.x = nx * MAX_BOUNDARY;
      state.position.z = nz * MAX_BOUNDARY;
      const out = state.velocity.x * nx + state.velocity.z * nz;
      if (out > 0) {
        state.velocity.x -= nx * out;
        state.velocity.z -= nz * out;
      }
      state.atBoundary = true;
      addEvent('boundary', 'Open sea lies beyond the estuary mouth. Turn for the roots.', 6.0);
    }
  }

  function step(dt, time) {
    forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    right.set(Math.cos(state.heading), 0, -Math.sin(state.heading));

    water.sampleNormal(state.position.x, state.position.z, time, waveNormal);
    // Wave set only nudges a hull that is already under way; at rest she
    // holds her ground instead of creeping off on her own.
    const hullSpeed = Math.abs(state.velocity.dot(forward));
    const waveDrift = Math.min(.14, hullSpeed * .04);
    state.velocity.x += waveNormal.x * waveDrift * dt;
    state.velocity.z += waveNormal.z * waveDrift * dt;

    let vForward = state.velocity.dot(forward);
    const speedAbs = Math.abs(vForward);
    const rpm = state.rpm;
    let drive = rpm >= 0
      ? ENGINE_FORWARD * Math.pow(Math.abs(rpm), 1.25)
      : -ENGINE_REVERSE * Math.pow(Math.abs(rpm), 1.35);
    // A reversed prop bites hard against headway; without this the hull
    // coasts for far too long when the helmsman pulls the lever astern.
    if (drive < 0 && vForward > .12) drive *= 1.35;

    // A single-screw displacement hull: heavy skin friction plus the drag of
    // a stopped propeller. With the lever at idle she settles quickly.
    const idle = Math.abs(rpm) < .05;
    const hullDrag = .14 * speedAbs + .038 * vForward * vForward + (idle ? .55 : 0);
    let accel = drive;
    if (speedAbs > .01) accel -= Math.sign(vForward) * hullDrag;
    vForward += accel * dt;
    if (idle && Math.abs(vForward) < 1.1) vForward *= Math.exp(-1.7 * dt);
    if (Math.abs(vForward) < .022 && idle) vForward = 0;

    // Rudder authority comes from both hull flow and prop wash. Astern, the
    // rudder works the opposite way, just as it does on a real single screw.
    const flow = Math.min(1.2, Math.abs(vForward) / 4.6 + Math.abs(rpm) * .58);
    const direction = vForward < -.12 ? -1 : 1;
    const authority = .66 * clamp(flow, 0, 1) * (1 - .12 * smoothstep(3.8, 6.4, Math.abs(vForward)));
    const yawNoise = (Math.sin(time * .53) * .0035 + Math.sin(time * 1.37 + 1.1) * .0018)
      * clamp(speedAbs / 2.2 + Math.abs(rpm) * 1.5, 0, 1);
    const targetYaw = state.steer * direction * authority + yawNoise;
    state.yawRate = damp(state.yawRate, clamp(targetYaw, -MAX_YAW, MAX_YAW), 4.1, dt);
    state.heading += state.yawRate * dt;

    forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    right.set(Math.cos(state.heading), 0, -Math.sin(state.heading));

    let vLateral = state.velocity.dot(right);

    // Turn scrub: carrying the rudder hard over costs speed, and the stern
    // slides a little until the hull's lateral grip catches up.
    vForward -= Math.abs(state.yawRate) * vForward * .1 * dt;
    const grip = 2.5 + Math.abs(vForward) * .3;
    vLateral *= Math.exp(-grip * dt);
    vLateral += state.yawRate * Math.abs(vForward) * dt * .26;
    vLateral -= state.rpm * dt * .008 * Math.sign(state.rpm || 1);
    if (idle && Math.abs(vForward) < .6) vLateral *= Math.exp(-2.2 * dt);
    if (Math.abs(vLateral) < .004) vLateral = 0;

    state.velocity.copy(forward).multiplyScalar(vForward).addScaledVector(right, vLateral);
    state.position.x += state.velocity.x * dt;
    state.position.z += state.velocity.z * dt;

    state.speed = vForward;
    state.previousSpeed = vForward;
    state.lateralSlip = vLateral;
    state.planing = smoothstep(2.8, 6, Math.abs(vForward)) * .14;
    state.distance += Math.abs(vForward) * dt;
    const targetSquat = Math.abs(rpm) * .55 * smoothstep(.3, 3.1, Math.abs(vForward)) + Math.abs(vForward) * .05;
    state.squat = damp(state.squat, targetSquat, 2.1, dt);

    state.rootContact = false;
    state.grounded = false;
    state.shallow = false;
    state.atBoundary = false;
    state.clearance = 4;

    collideRoots(forward.x, forward.z);
    const airborne = !wasGrounded;
    const speedBeforeContact = Math.abs(state.speed);
    collideTerrain(dt, time);
    const speedLost = speedBeforeContact - Math.abs(state.speed);
    if (state.grounded && airborne && speedLost > .16) {
      addEvent('ground', speedBeforeContact > 3.4
        ? 'Shoal water. The keel bites the mud — come astern.'
        : 'The keel grazes the shallows. Easy ahead.', 3.0);
    }
    wasGrounded = state.grounded;

    if (state.impact > 0) state.impact = Math.max(0, state.impact - dt * 1.6);
  }

  function updateAttitude(dt, time) {
    forward.set(Math.sin(state.heading), 0, Math.cos(state.heading));
    right.set(Math.cos(state.heading), 0, -Math.sin(state.heading));

    const halfLength = 2.9;
    const halfBeam = 1.05;
    const bowX = state.position.x + forward.x * halfLength;
    const bowZ = state.position.z + forward.z * halfLength;
    const sternX = state.position.x - forward.x * halfLength;
    const sternZ = state.position.z - forward.z * halfLength;
    const portX = state.position.x - right.x * halfBeam;
    const portZ = state.position.z - right.z * halfBeam;
    const starX = state.position.x + right.x * halfBeam;
    const starZ = state.position.z + right.z * halfBeam;

    const hBow = water.sampleHeight(bowX, bowZ, time);
    const hStern = water.sampleHeight(sternX, sternZ, time);
    const hPort = water.sampleHeight(portX, portZ, time);
    const hStar = water.sampleHeight(starX, starZ, time);
    const hCentre = water.sampleHeight(state.position.x, state.position.z, time);

    const mean = hCentre * .36 + (hBow + hStern + hPort + hStar) * .16;
    state.waveLift = mean;
    heaveVelocity += ((mean - state.heave) * 7.8 - heaveVelocity * 3.1) * dt;
    state.heave += heaveVelocity * dt;
    state.position.y = state.heave;

    const speedAbs = Math.abs(state.speed);
    const speedFactor = clamp(speedAbs / 6.6, 0, 1);
    const wavePitch = -Math.atan2(hBow - hStern, 5.8) * .9;
    const powerTrim = -.014 * smoothstep(.12, 1, state.rpm) * (1 - smoothstep(2.8, 5.8, speedAbs));
    const impactPitch = Math.sin(state.time * 47) * state.impact * .035;
    const targetPitch = wavePitch + powerTrim + impactPitch + Math.sin(time * 1.13) * .0035;

    const targetRoll = Math.atan2(hStar - hPort, 2.1) * .82
      + .01
      - state.yawRate * speedFactor * .13
      + Math.sin(time * 1.73 + .8) * .005
      + Math.sin(state.time * 53) * state.impact * .05;

    const pitchAcc = (targetPitch - state.pitch) * 7.2 - pitchVelocity * 3.4;
    pitchVelocity += pitchAcc * dt;
    state.pitch += pitchVelocity * dt;
    const rollAcc = (targetRoll - state.roll) * 5.1 - rollVelocity * 2.6;
    rollVelocity += rollAcc * dt;
    state.roll += rollVelocity * dt;
  }

  function update(dt, time, input = {}) {
    dt = Math.min(dt, .05);
    state.time = time;

    const axis = clamp(input.throttleAxis || 0, -1, 1);
    if (axis !== 0 && lastThrottleAxis === 0) {
      state.targetThrottle = clamp(state.targetThrottle + axis * .2, -.55, 1);
    }
    lastThrottleAxis = axis;
    state.inputThrottleAxis = axis;

    if (input.neutral) {
      state.targetThrottle = 0;
    } else if (input.boost) {
      state.targetThrottle = 1;
    } else if (axis > 0) {
      state.targetThrottle = clamp(state.targetThrottle + dt * 1.35, -.55, 1);
    } else if (axis < 0) {
      // Astern first kills headway, then bites; pulling the lever back on a
      // boat that is still making way should feel like a brake.
      const rate = state.targetThrottle > 0 ? 3.4 : 1.2;
      state.targetThrottle = clamp(state.targetThrottle - dt * rate, -.55, 1);
    } else {
      // The lever is a dead-man control: hands off, the engine eases to idle.
      state.targetThrottle = damp(state.targetThrottle, 0, 5.8, dt);
      if (Math.abs(state.targetThrottle) < .012) state.targetThrottle = 0;
    }
    state.throttle = damp(state.throttle, state.targetThrottle, 5.2, dt);
    if (state.targetThrottle === 0 && Math.abs(state.throttle) < .015) state.throttle = 0;
    const reversing = state.throttle < -.02 || state.targetThrottle < -.02;
    state.rpm = damp(state.rpm, state.throttle < 0 ? state.throttle * .86 : state.throttle, reversing ? 4.8 : 4.6, dt);
    if (Math.abs(state.rpm) < .008) state.rpm = 0;

    state.steerTarget = -clamp(input.steerAxis || 0, -1, 1);
    state.steer = damp(state.steer, state.steerTarget, 7.5, dt);

    if (input.anchored) {
      state.velocity.set(0, 0, 0);
      state.speed = 0;
      state.yawRate = 0;
      state.throttle = 0;
      state.targetThrottle = 0;
      state.rpm = 0;
      state.squat = 0;
      updateAttitude(dt, time);
      return state;
    }

    // Substep to the frame itself instead of a fixed accumulator: every
    // rendered frame advances the hull exactly as far as the clock did, so
    // there is no leftover-time judder when the frame rate drifts.
    const steps = Math.max(1, Math.min(6, Math.ceil(dt / (1 / 120))));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) step(h, time);

    updateAttitude(dt, time);
    return state;
  }

  function applyPose(boat) {
    boat.root.position.copy(state.position);
    boat.root.rotation.y = state.heading;
    const engineShudder = clamp(Math.abs(state.rpm), 0, 1) * .0032;
    const shudder = (Math.sin(state.time * 61) * engineShudder + Math.sin(state.time * 47.3 + 1) * engineShudder * .55)
      + Math.sin(state.time * 49) * state.impact * .012;
    boat.body.rotation.x = state.pitch + shudder * 1.7;
    boat.body.rotation.z = state.roll + Math.sin(state.time * 49) * state.impact * .018;
    boat.body.position.y = -.012 - state.squat * .035 + Math.sin(state.time * 2.2) * .004 + shudder * .5;
  }

  function drainEvents() {
    if (!state.events.length) return null;
    const events = state.events.slice();
    state.events.length = 0;
    return events;
  }

  function teleport(x, z, heading) {
    state.position.x = x;
    state.position.z = z;
    state.heading = heading;
    state.velocity.set(0, 0, 0);
    state.heave = water.sampleHeight(x, z, state.time);
    state.position.y = state.heave;
    state.yawRate = 0;
    state.speed = 0;
    state.squat = 0;
    heaveVelocity = 0;
    pitchVelocity = 0;
    rollVelocity = 0;
  }

  reset();

  return Object.assign(state, {
    update,
    applyPose,
    reset,
    drainEvents,
    teleport,
    forward,
    dimensions: { length: 7.7, beam: 2.44, draft: .55 },
    isMoving: () => Math.abs(state.speed) > .12,
    speedKnots: () => Math.abs(state.speed) * 1.94384,
    bearing: () => (180 - state.heading * 180 / Math.PI + 720) % 360,
  });
}
