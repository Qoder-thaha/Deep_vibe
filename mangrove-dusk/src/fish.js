import * as THREE from 'three';
import { RNG, clamp, damp, dampAngle, smoothstep } from './utils.js';

const TAU = Math.PI * 2;
const MAX_RADIUS = 160;
const GRAVITY = 9.2;
const RIPPLE_COUNT = 44;
const WAKE_COUNT = 30;
const SPRAY_COUNT = 120;

// ---------------------------------------------------------------------------
// Species: low-poly silhouettes plus the handling that makes each one read
// differently on the water. All geometry is built once, at nominal length.
// ---------------------------------------------------------------------------

const SPECIES = {
  minnow: {
    label: 'Baitfish',
    length: .12,
    minSize: .08,
    maxSize: .16,
    rings: [
      [-.36, .010, .018, 0],
      [-.24, .028, .042, .002],
      [-.08, .048, .064, .004],
      [.10, .052, .068, .003],
      [.26, .042, .056, .001],
      [.38, .028, .038, 0],
      [.46, .013, .018, 0],
      [.50, .003, .004, 0],
    ],
    colors: { back: 0x354636, side: 0xb9c6b1, belly: 0xe1e3d2, fin: 0x6f7f69, finTip: 0x9aa894, warm: 0xd6c59b },
    tail: { tipZ: -.50, notchZ: -.428, rootZ: -.35, span: .105, rootSpan: .022 },
    dorsal: { z0: .02, z1: .26, height: .075, spikes: 1 },
    anal: { z0: .08, z1: .22, height: .045 },
    pectoral: { z: .24, spread: .075, drop: .018, length: .055 },
    eye: { z: .365, y: .018, radius: .030 },
    tailFreq: 10.5,
    tailAmp: .013,
    roughness: .30,
    metalness: .55,
    submerge: .42,
    bobAmp: .0035,
    bobRate: 3.1,
    speedMin: .95,
    speedMax: 1.7,
    scatterSpeed: 3.8,
    thinkInterval: .28,
    turnLambda: 5.4,
    waypointRadius: 13,
    wakeLength: 1.15,
    wakeWidth: .62,
  },
  mullet: {
    label: 'Mullet',
    length: .35,
    minSize: .25,
    maxSize: .45,
    rings: [
      [-.36, .012, .020, 0],
      [-.25, .035, .070, .003],
      [-.10, .068, .112, .008],
      [.06, .082, .128, .010],
      [.22, .072, .112, .007],
      [.36, .050, .079, .003],
      [.45, .026, .043, 0],
      [.50, .007, .010, 0],
    ],
    colors: { back: 0x2e403d, side: 0xc2cabb, belly: 0xe8e2cf, fin: 0x6d7a6d, finTip: 0x9da48d, warm: 0xd9b98d },
    tail: { tipZ: -.50, notchZ: -.425, rootZ: -.35, span: .145, rootSpan: .03 },
    dorsal: { z0: -.02, z1: .22, height: .115, spikes: 1 },
    anal: { z0: .06, z1: .21, height: .065 },
    pectoral: { z: .22, spread: .085, drop: .02, length: .08 },
    eye: { z: .375, y: .028, radius: .045 },
    tailFreq: 5.2,
    tailAmp: .040,
    roughness: .26,
    metalness: .58,
    submerge: .52,
    bobAmp: .006,
    bobRate: 1.35,
    speedMin: .42,
    speedMax: .78,
    scatterSpeed: 2.2,
    thinkInterval: .55,
    turnLambda: 1.5,
    waypointRadius: 19,
    wakeLength: 1.7,
    wakeWidth: .78,
  },
  snapper: {
    label: 'Mangrove snapper',
    length: .42,
    minSize: .30,
    maxSize: .55,
    rings: [
      [-.36, .012, .018, 0],
      [-.24, .042, .075, .004],
      [-.08, .082, .135, .010],
      [.08, .098, .162, .014],
      [.24, .088, .148, .010],
      [.37, .058, .100, .004],
      [.46, .028, .048, 0],
      [.50, .008, .012, 0],
    ],
    colors: { back: 0x5b3833, side: 0xc99572, belly: 0xe8d8bc, fin: 0x7d4b3d, finTip: 0xc38369, warm: 0xe3a57f },
    tail: { tipZ: -.50, notchZ: -.425, rootZ: -.35, span: .155, rootSpan: .032 },
    dorsal: { z0: -.02, z1: .28, height: .150, spikes: 5 },
    anal: { z0: .06, z1: .24, height: .085 },
    pectoral: { z: .22, spread: .09, drop: .022, length: .085 },
    eye: { z: .365, y: .032, radius: .050 },
    tailFreq: 4.6,
    tailAmp: .038,
    roughness: .28,
    metalness: .48,
    submerge: .72,
    bobAmp: .007,
    bobRate: 1.15,
    speedMin: .55,
    speedMax: 1.05,
    scatterSpeed: 2.6,
    thinkInterval: .48,
    turnLambda: 2.2,
    waypointRadius: 16,
    wakeLength: 0,
    wakeWidth: 0,
  },
  needlefish: {
    label: 'Needlefish',
    length: .70,
    minSize: .50,
    maxSize: .90,
    rings: [
      [-.36, .006, .009, 0],
      [-.22, .015, .022, 0],
      [-.04, .021, .030, .001],
      [.14, .022, .031, .001],
      [.28, .018, .026, 0],
      [.38, .012, .018, 0],
      [.44, .006, .009, 0],
      [.50, .002, .003, 0],
    ],
    colors: { back: 0x234c48, side: 0x9ebfb1, belly: 0xd6ddc9, fin: 0x547d6f, finTip: 0x8fb2a2, warm: 0xc7b487 },
    tail: { tipZ: -.50, notchZ: -.44, rootZ: -.35, span: .075, rootSpan: .012 },
    dorsal: { z0: -.17, z1: -.01, height: .055, spikes: 1 },
    anal: { z0: -.10, z1: .04, height: .045 },
    pectoral: { z: .22, spread: .04, drop: .012, length: .05 },
    eye: { z: .40, y: .012, radius: .022 },
    tailFreq: 8.5,
    tailAmp: .035,
    roughness: .25,
    metalness: .52,
    submerge: .48,
    bobAmp: .005,
    bobRate: 2.2,
    speedMin: 2.0,
    speedMax: 3.2,
    scatterSpeed: 4.4,
    thinkInterval: .34,
    turnLambda: 1.8,
    waypointRadius: 26,
    wakeLength: 2.4,
    wakeWidth: .42,
  },
  tarpon: {
    label: 'Tarpon',
    length: .95,
    minSize: .70,
    maxSize: 1.20,
    rings: [
      [-.36, .014, .022, 0],
      [-.24, .048, .088, .005],
      [-.08, .092, .158, .010],
      [.08, .108, .180, .013],
      [.23, .098, .157, .009],
      [.36, .068, .112, .004],
      [.45, .034, .058, 0],
      [.50, .009, .014, 0],
    ],
    colors: { back: 0x273f3e, side: 0xc0c9c3, belly: 0xe7e1ce, fin: 0x5c6b62, finTip: 0x94a08e, warm: 0xd4b48c },
    tail: { tipZ: -.50, notchZ: -.405, rootZ: -.35, span: .180, rootSpan: .042 },
    dorsal: { z0: -.08, z1: .22, height: .145, spikes: 1 },
    anal: { z0: .02, z1: .22, height: .080 },
    pectoral: { z: .20, spread: .10, drop: .026, length: .11 },
    eye: { z: .385, y: .038, radius: .038 },
    tailFreq: 3.6,
    tailAmp: .075,
    roughness: .24,
    metalness: .62,
    submerge: .66,
    bobAmp: .012,
    bobRate: .92,
    speedMin: .9,
    speedMax: 1.7,
    scatterSpeed: 3.1,
    thinkInterval: .5,
    turnLambda: 1.6,
    waypointRadius: 32,
    wakeLength: 3.0,
    wakeWidth: 1.0,
    jumpVy: [3.3, 4.5],
    jumpSpeed: [2.7, 4.2],
    jumpCooldown: [18, 34],
  },
};

SPECIES.snapper.jumpVy = [1.55, 2.25];
SPECIES.snapper.jumpSpeed = [1.5, 2.4];
SPECIES.snapper.jumpCooldown = [22, 40];

// Build vertex arrays, normalised around a fish pointing down +Z.
function buildFishGeometry(spec) {
  const L = spec.length;
  const positions = [];
  const colors = [];
  const bends = [];
  const indices = [];
  const c = new THREE.Color();
  const scratch = new THREE.Color();
  const back = new THREE.Color(spec.colors.back);
  const side = new THREE.Color(spec.colors.side);
  const belly = new THREE.Color(spec.colors.belly);
  const fin = new THREE.Color(spec.colors.fin);
  const finTip = new THREE.Color(spec.colors.finTip);
  const warm = new THREE.Color(spec.colors.warm);

  function vertex(x, y, z, color, bend) {
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
    bends.push(bend);
    return positions.length / 3 - 1;
  }

  function tri(a, b, d, colorA, colorB, colorC, bendA, bendB, bendC) {
    const i0 = vertex(a[0], a[1], a[2], colorA, bendA);
    const i1 = vertex(b[0], b[1], b[2], colorB, bendB);
    const i2 = vertex(d[0], d[1], d[2], colorC, bendC);
    indices.push(i0, i1, i2);
  }

  function ringColor(up, t, out) {
    out.copy(belly).lerp(side, smoothstep(-.92, .24, up));
    out.lerp(back, smoothstep(.24, .94, up));
    out.lerp(warm, .07 * (1 - Math.abs(up)) * (1 - t * .35));
    out.lerp(back, .10 * smoothstep(.62, 1, t) * Math.max(0, up));
    return out;
  }

  function bendAt(t) {
    return Math.pow(clamp((.64 - t) / .64, 0, 1), 1.45);
  }

  function profileAt(t) {
    const rings = spec.rings;
    if (t <= rings[0][0]) return { w: rings[0][1], h: rings[0][2], y: rings[0][3] };
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i];
      const b = rings[i + 1];
      if (t <= b[0]) {
        const f = (t - a[0]) / (b[0] - a[0]);
        return { w: a[1] + (b[1] - a[1]) * f, h: a[2] + (b[2] - a[2]) * f, y: a[3] + (b[3] - a[3]) * f };
      }
    }
    const last = rings[rings.length - 1];
    return { w: last[1], h: last[2], y: last[3] };
  }

  // Fusiform body built from elliptical rings.
  const radial = 8;
  const ringVerts = [];
  for (let r = 0; r < spec.rings.length; r++) {
    const ring = spec.rings[r];
    const z = ring[0] * L;
    const t = (ring[0] + .36) / .86;
    const bend = bendAt(t);
    const row = [];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      const up = Math.sin(a);
      const x = Math.cos(a) * ring[1] * L;
      const y = ring[3] * L + up * ring[2] * L;
      ringColor(up, t, c);
      row.push(vertex(x, y, z, c, bend));
    }
    ringVerts.push(row);
  }
  for (let r = 0; r < ringVerts.length - 1; r++) {
    const rear = ringVerts[r];
    const front = ringVerts[r + 1];
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      indices.push(rear[j], rear[j2], front[j]);
      indices.push(rear[j2], front[j2], front[j]);
    }
  }
  const noseProfile = profileAt(.5);
  const noseBend = 0;
  const nose = vertex(0, noseProfile.y * L, L * .505, ringColor(1, 1, scratch).clone(), noseBend);
  const lastRow = ringVerts[ringVerts.length - 1];
  for (let j = 0; j < radial; j++) {
    indices.push(lastRow[j], lastRow[(j + 1) % radial], nose);
  }

  // Caudal fin, forked and thin.
  const tail = spec.tail;
  const rootTop = [0, tail.rootSpan * L, tail.rootZ * L];
  const tipTop = [0, tail.span * L, tail.tipZ * L];
  const notch = [0, 0, tail.notchZ * L];
  const tipBottom = [0, -tail.span * L, tail.tipZ * L];
  const rootBottom = [0, -tail.rootSpan * L, tail.rootZ * L];
  const tailBase = scratch.copy(side).lerp(fin, .35);
  const tailTip = finTip.clone().lerp(back, .18);
  tri(rootTop, tipTop, notch, tailBase, tailTip, tailBase, 1, 1, 1);
  tri(notch, tipBottom, rootBottom, tailBase, tailTip, tailBase, 1, 1, 1);
  tri(rootTop, notch, rootBottom, tailBase, tailBase, tailBase, 1, 1, 1);

  // Dorsal fin: smooth for most fish, saw-toothed for snapper.
  const dorsal = spec.dorsal;
  const dTop = (z) => (profileAt(z).h + profileAt(z).y) * L;
  const dorsalBase = scratch.copy(fin).lerp(back, .25);
  const dorsalTip = finTip.clone().lerp(warm, .15);
  if (dorsal.spikes <= 1) {
    const z0 = dorsal.z0, z1 = dorsal.z1;
    const midZ = z0 + (z1 - z0) * .42;
    tri(
      [0, dTop(z0), z0 * L],
      [0, dTop(midZ) + dorsal.height * L, midZ * L],
      [0, dTop(z1) + dorsal.height * .62 * L, z1 * L],
      dorsalBase, dorsalTip, dorsalTip, .08, .16, .12
    );
    tri(
      [0, dTop(z0), z0 * L],
      [0, dTop(z1) + dorsal.height * .62 * L, z1 * L],
      [0, dTop(z1), z1 * L],
      dorsalBase, dorsalTip, dorsalBase, .08, .12, .06
    );
  } else {
    for (let i = 0; i < dorsal.spikes; i++) {
      const za = dorsal.z0 + (i / dorsal.spikes) * (dorsal.z1 - dorsal.z0);
      const zb = dorsal.z0 + ((i + 1) / dorsal.spikes) * (dorsal.z1 - dorsal.z0);
      const zm = (za + zb) * .5;
      const h = dorsal.height * (i === dorsal.spikes - 1 ? .7 : 1);
      tri(
        [0, dTop(za), za * L],
        [0, dTop(zm) + h * L, zm * L],
        [0, dTop(zb), zb * L],
        dorsalBase, dorsalTip, dorsalBase, .08, .16, .06
      );
    }
  }

  // Anal fin, kept small but useful in jumps and turns.
  const anal = spec.anal;
  const dBottom = (z) => (profileAt(z).y - profileAt(z).h) * L;
  const analBase = scratch.copy(fin).lerp(back, .15);
  const midAnal = anal.z0 + (anal.z1 - anal.z0) * .45;
  tri(
    [0, dBottom(anal.z0), anal.z0 * L],
    [0, dBottom(midAnal) - anal.height * L, midAnal * L],
    [0, dBottom(anal.z1), anal.z1 * L],
    analBase, finTip, analBase, .12, .22, .1
  );

  // Pectorals sit on both flanks, angled back a little.
  for (let s = -1; s <= 1; s += 2) {
    const p = spec.pectoral;
    const w = profileAt(p.z).w * L;
    const y = (profileAt(p.z).y - .012) * L;
    const a = [s * w, y, p.z * L];
    const b = [s * (w + p.spread * L), y - p.drop * L, (p.z - p.length) * L];
    const d = [s * (w + p.spread * .48 * L), y - p.drop * .72 * L, (p.z - p.length * .45) * L];
    tri(a, b, d, fin, finTip, fin, .04, .12, .08);
  }

  // Eye: a small dark octahedron with a single warm catchlight vertex.
  const e = spec.eye;
  const ew = profileAt(e.z).w * L;
  const eyeCenter = new THREE.Vector3(0, (profileAt(e.z).y + e.y) * L, e.z * L);
  const er = e.radius * L;
  const dark = new THREE.Color(0x0a0d0c);
  const glint = new THREE.Color(0x8d7854);
  for (let s = -1; s <= 1; s += 2) {
    const cx = s * (ew * .90);
    const ex = s * er * .48;
    const vOut = [cx + ex, eyeCenter.y, eyeCenter.z];
    const vIn = [cx - ex, eyeCenter.y, eyeCenter.z];
    const vTop = [cx, eyeCenter.y + er, eyeCenter.z];
    const vBottom = [cx, eyeCenter.y - er, eyeCenter.z];
    const vFront = [cx, eyeCenter.y, eyeCenter.z + er * .82];
    const vBack = [cx, eyeCenter.y, eyeCenter.z - er * .82];
    const outI = vertex(vOut[0], vOut[1], vOut[2], glint, 0);
    const inI = vertex(vIn[0], vIn[1], vIn[2], dark, 0);
    const topI = vertex(vTop[0], vTop[1], vTop[2], dark, 0);
    const botI = vertex(vBottom[0], vBottom[1], vBottom[2], dark, 0);
    const froI = vertex(vFront[0], vFront[1], vFront[2], dark, 0);
    const bacI = vertex(vBack[0], vBack[1], vBack[2], dark, 0);
    if (s > 0) {
      indices.push(outI, topI, froI, outI, froI, botI, outI, botI, bacI, outI, bacI, topI);
    } else {
      indices.push(outI, froI, topI, outI, botI, froI, outI, bacI, botI, outI, topI, bacI);
    }
    indices.push(inI, froI, topI, inI, botI, froI, inI, bacI, botI, inI, topI, bacI);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aBend', new THREE.Float32BufferAttribute(bends, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createFishMaterial(spec, timeUniform) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: spec.roughness,
    metalness: spec.metalness,
    envMapIntensity: 1.05,
    side: THREE.DoubleSide,
  });
  material.name = `Fish material - ${spec.label}`;
  material.onBeforeCompile = shader => {
    shader.uniforms.uFishTime = timeUniform;
    shader.uniforms.uFishFreq = { value: spec.tailFreq };
    shader.uniforms.uFishAmp = { value: spec.tailAmp };
    shader.vertexShader = `
      uniform float uFishTime;
      uniform float uFishFreq;
      uniform float uFishAmp;
      attribute float aPhase;
      attribute float aBend;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float fishWave = sin(uFishTime * uFishFreq + aPhase + position.z * 2.4);
      transformed.x += fishWave * aBend * uFishAmp;
      transformed.y += cos(uFishTime * uFishFreq * .5 + aPhase) * aBend * uFishAmp * .16;`
    );
  };
  material.customProgramCacheKey = () => 'fish-tail-sway';
  return material;
}

function createRippleField(group) {
  const geometry = new THREE.RingGeometry(.72, 1, 28, 1);
  geometry.rotateX(-Math.PI / 2);
  const alphas = new Float32Array(RIPPLE_COUNT);
  geometry.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xffdfbe) } },
    vertexShader: /* glsl */`
      attribute float aAlpha;
      varying float vAlpha;
      varying float vRadius;
      varying float vAngle;
      void main() {
        vAlpha = aAlpha;
        vRadius = length(position.xz);
        vAngle = atan(position.z, position.x);
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * local;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vAlpha;
      varying float vRadius;
      varying float vAngle;
      void main() {
        float band = smoothstep(.76, .87, vRadius) * (1.0 - smoothstep(.9, .98, vRadius));
        float ragged = .55 + .45 * (0.5 + 0.5 * sin(vAngle * 5.0 + 1.3)) * (0.6 + 0.4 * sin(vAngle * 9.0 - .4));
        float alpha = vAlpha * band * ragged * .32;
        if (alpha < .004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, RIPPLE_COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = 'Fish ripple rings';
  group.add(mesh);
  return { mesh, alphas };
}

function createWakeField(group) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const corners = [
    [.022, .065], [.10, .018], [.42, -1], [.28, -1],
    [-.022, .065], [-.10, .018], [-.42, -1], [-.28, -1],
  ];
  for (let arm = 0; arm < 2; arm++) {
    const base = arm * 4;
    for (let i = 0; i < 4; i++) {
      const q = corners[base + i];
      positions.push(q[0], 0, q[1]);
      uvs.push(i === 0 || i === 3 ? 0 : 1, i < 2 ? 0 : 1);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const alphas = new Float32Array(WAKE_COUNT);
  geometry.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xffe4c8) } },
    vertexShader: /* glsl */`
      attribute float aAlpha;
      varying float vAlpha;
      varying vec2 vUv;
      void main() {
        vAlpha = aAlpha;
        vUv = uv;
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * local;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vAlpha;
      varying vec2 vUv;
      void main() {
        float along = smoothstep(0.0, .10, vUv.y) * (1.0 - smoothstep(.56, 1.0, vUv.y));
        float across = smoothstep(0.0, .28, vUv.x) * (1.0 - smoothstep(.72, 1.0, vUv.x));
        float alpha = vAlpha * along * across * .34;
        if (alpha < .003) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, WAKE_COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = 'Fish V wakes';
  group.add(mesh);
  return { mesh, alphas };
}

function createSprayField(group) {
  const positions = new Float32Array(SPRAY_COUNT * 3);
  const sizes = new Float32Array(SPRAY_COUNT);
  const alphas = new Float32Array(SPRAY_COUNT);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(0xffe2c0) },
      uPixelRatio: { value: 1.5 },
    },
    vertexShader: /* glsl */`
      attribute float aSize;
      attribute float aAlpha;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uPixelRatio * (22.0 / max(2.0, -mv.z)), 1.0, 24.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float r = length(p) * 2.0;
        float core = smoothstep(1.0, .12, r);
        float alpha = core * vAlpha * .52;
        if (alpha < .006) discard;
        vec3 col = mix(uColor, vec3(1.0, .93, .82), smoothstep(.72, 0.0, r));
        gl_FragColor = vec4(col * 1.08, alpha);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  points.name = 'Fish splash spray';
  group.add(points);
  return { points, geometry, positions, sizes, alphas };
}

export function createFishPopulation(scene, world, water, physics) {
  const rng = new RNG(9271);
  const heightAt = world.heightAt;
  const islands = Array.isArray(world.islands) ? world.islands : [];
  const startX = world.startPosition ? world.startPosition.x : 0;
  const startZ = world.startPosition ? world.startPosition.z : 80;
  const group = new THREE.Group();
  group.name = 'Fish population';
  const timeUniform = { value: 0 };
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  let currentTime = 0;

  const COUNTS = { minnow: 120, mullet: 18, needlefish: 8, snapper: 10, tarpon: 4 };
  const counters = { minnow: 0, mullet: 0, needlefish: 0, snapper: 0, tarpon: 0 };
  const meshes = {};
  const meshKeys = Object.keys(COUNTS);

  for (const key of Object.keys(COUNTS)) {
    const spec = SPECIES[key];
    const count = COUNTS[key];
    const geometry = buildFishGeometry(spec);
    const phases = new Float32Array(count);
    geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    let halfHeight = 0;
    for (const ring of spec.rings) halfHeight = Math.max(halfHeight, ring[2]);
    const mesh = new THREE.InstancedMesh(geometry, createFishMaterial(spec, timeUniform), count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = `Fish - ${spec.label}`;
    group.add(mesh);
    meshes[key] = { spec, mesh, geometry, phases, halfHeight: halfHeight * spec.length };
  }

  // Start every instance collapsed; the first update places them on the water.
  dummy.position.set(0, -50, 0);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(0, 0, 0);
  dummy.updateMatrix();
  for (const key of Object.keys(meshes)) {
    const mesh = meshes[key].mesh;
    for (let i = 0; i < COUNTS[key]; i++) mesh.setMatrixAt(i, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  const ripples = createRippleField(group);
  const wakes = createWakeField(group);
  const spray = createSprayField(group);

  // --- Ripple ring pool ----------------------------------------------------
  const rippleSlots = [];
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    rippleSlots.push({ active: false, age: 0, life: 1, x: 0, z: 0, start: .15, end: .6, strength: 0 });
  }
  let rippleCursor = 0;

  function spawnRipple(x, z, strength, lifeScale = 1) {
    const slot = rippleSlots[rippleCursor++ % RIPPLE_COUNT];
    const power = clamp(strength, .08, 1.8);
    slot.active = true;
    slot.age = 0;
    slot.life = (1.05 + power * .55) * lifeScale;
    slot.x = x;
    slot.z = z;
    slot.strength = clamp(power * .8, .10, .85);
    slot.start = .10 + power * .12;
    slot.end = slot.start * (2.6 + power * 3.2);
  }

  // --- Splash droplet pool -------------------------------------------------
  const sprayVel = new Float32Array(SPRAY_COUNT * 3);
  const sprayAge = new Float32Array(SPRAY_COUNT);
  const sprayLife = new Float32Array(SPRAY_COUNT);
  const sprayFloor = new Float32Array(SPRAY_COUNT);
  const spraySize = new Float32Array(SPRAY_COUNT);
  let sprayCount = 0;

  function emitSpray(x, z, count, power) {
    const surface = water.sampleHeight(x, z, currentTime);
    const p = clamp(power, .12, 1.8);
    for (let i = 0; i < count && sprayCount < SPRAY_COUNT; i++) {
      const index = sprayCount++;
      const a = rng.range(0, TAU);
      const radius = rng.range(0, .12 + p * .16);
      const outward = rng.range(.15, .85) * p;
      spray.positions[index * 3] = x + Math.cos(a) * radius;
      spray.positions[index * 3 + 1] = surface + .025;
      spray.positions[index * 3 + 2] = z + Math.sin(a) * radius;
      sprayVel[index * 3] = Math.cos(a) * outward;
      sprayVel[index * 3 + 1] = rng.range(.7, 2.1) * (0.55 + p * .5);
      sprayVel[index * 3 + 2] = Math.sin(a) * outward;
      sprayAge[index] = 0;
      sprayLife[index] = rng.range(.32, .72) * (.8 + p * .25);
      sprayFloor[index] = surface;
      spraySize[index] = rng.range(1.4, 3.4) * (.7 + p * .65);
    }
  }

  function splash(x, z, strength) {
    const px = Number(x);
    const pz = Number(z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return false;
    if (Math.hypot(px, pz) > MAX_RADIUS + 4) return false;
    if (heightAt(px, pz) > -.5) return false;
    const power = clamp(Number.isFinite(strength) ? strength : .5, .05, 2);
    spawnRipple(px, pz, power, .95 + power * .3);
    emitSpray(px, pz, Math.round(4 + power * 12), power);
    return true;
  }

  // --- Placement -----------------------------------------------------------
  function placeNearShore() {
    for (let attempt = 0; attempt < 70; attempt++) {
      const island = islands.length ? islands[Math.floor(rng.next() * islands.length)] : null;
      if (!island) break;
      const a = rng.range(0, TAU);
      const stretch = rng.range(1.02, 1.44);
      const ca = Math.cos(island.rot);
      const sa = Math.sin(island.rot);
      const lx = Math.cos(a) * island.rx * stretch;
      const lz = Math.sin(a) * island.rz * stretch;
      const x = island.cx + lx * ca - lz * sa;
      const z = island.cz + lx * sa + lz * ca;
      if (Math.hypot(x, z) > MAX_RADIUS - 3) continue;
      const h = heightAt(x, z);
      if (h > -.70 || h < -3.5) continue;
      const inwardX = x + (island.cx - x) * .14;
      const inwardZ = z + (island.cz - z) * .14;
      if (heightAt(inwardX, inwardZ) < -1.85) continue;
      return { x, z };
    }
    return placeNearPoint(startX, startZ, 12, 30) || { x: startX, z: startZ };
  }

  function placeNearPoint(x0, z0, minR, maxR) {
    for (let attempt = 0; attempt < 32; attempt++) {
      const a = rng.range(0, TAU);
      const r = rng.range(minR, maxR);
      const x = x0 + Math.cos(a) * r;
      const z = z0 + Math.sin(a) * r;
      if (Math.hypot(x, z) > MAX_RADIUS - 2) continue;
      if (heightAt(x, z) < -.70) return { x, z };
    }
    return null;
  }

  const tint = new THREE.Color();
  function tintInstance(key, slot) {
    tint.setRGB(
      .86 + rng.next() * .20,
      .85 + rng.next() * .20,
      .83 + rng.next() * .20
    );
    meshes[key].mesh.setColorAt(slot, tint);
  }

  function pickWaypoint(agent, radius) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const a = rng.range(0, TAU);
      const r = rng.range(radius * .30, radius);
      const x = agent.homeX + Math.cos(a) * r;
      const z = agent.homeZ + Math.sin(a) * r;
      if (Math.hypot(x, z) > MAX_RADIUS - 4) continue;
      if (heightAt(x, z) > -.72) continue;
      agent.tx = x;
      agent.tz = z;
      agent.waypointTime = currentTime + rng.range(4, 11);
      return;
    }
    agent.tx = agent.homeX;
    agent.tz = agent.homeZ;
    agent.waypointTime = currentTime + rng.range(3, 6);
  }

  // --- Fish records --------------------------------------------------------
  const minnowSchools = [];
  const mulletShoals = [];
  const needlefish = [];
  const jumpers = [];
  const wakeSources = [];

  function registerWake(kind, source) {
    if (wakeSources.length >= WAKE_COUNT) {
      source.wakeSlot = -1;
      return;
    }
    source.wakeSlot = wakeSources.length;
    wakeSources.push({ kind, source });
  }

  function addMember(key, school, index, memberCount, spreadRadius) {
    const info = meshes[key];
    const spec = info.spec;
    const slot = counters[key]++;
    const size = rng.range(spec.minSize, spec.maxSize);
    const scale = size / spec.length;
    info.phases[slot] = rng.range(0, TAU);
    tintInstance(key, slot);
    const angle = index * 2.399963 + rng.range(-.25, .25);
    const radius = Math.sqrt((index + .55) / memberCount) * spreadRadius * rng.range(.7, 1.05);
    school.members.push({
      slot,
      ox: Math.cos(angle) * radius,
      oz: Math.sin(angle) * radius,
      size,
      scale,
      phase: rng.range(0, TAU),
      bobPhase: rng.range(0, TAU),
      dartAmp: key === 'minnow' ? rng.range(.025, .075) : rng.range(.012, .035),
    });
  }

  function createSchool(key, x, z, memberCount, spreadRadius) {
    const spec = SPECIES[key];
    const school = {
      key,
      spec,
      x,
      z,
      yaw: rng.range(0, TAU),
      desiredYaw: 0,
      speed: rng.range(spec.speedMin, spec.speedMax),
      targetSpeed: rng.range(spec.speedMin, spec.speedMax),
      homeX: x,
      homeZ: z,
      tx: x,
      tz: z,
      waypointTime: 0,
      thinkTimer: rng.range(.02, .25),
      phase: rng.range(0, TAU),
      scatterTimer: 0,
      nextScatter: 0,
      fleeYaw: 0,
      spread: 1,
      spreadTarget: 1,
      splashClock: rng.range(.8, 3),
      breakClock: rng.range(7, 14),
      wakeSlot: -1,
      members: [],
    };
    school.desiredYaw = school.yaw;
    for (let i = 0; i < memberCount; i++) addMember(key, school, i, memberCount, spreadRadius);
    if (key === 'minnow') {
      minnowSchools.push(school);
      registerWake('minnowSchool', school);
    } else {
      mulletShoals.push(school);
      registerWake('mulletShoal', school);
    }
    return school;
  }

  function createSwimmer(key, x, z) {
    const info = meshes[key];
    const spec = info.spec;
    const slot = counters[key]++;
    const size = rng.range(spec.minSize, spec.maxSize);
    const scale = size / spec.length;
    info.phases[slot] = rng.range(0, TAU);
    tintInstance(key, slot);
    const swimmer = {
      key,
      spec,
      slot,
      size,
      scale,
      x,
      z,
      yaw: rng.range(0, TAU),
      desiredYaw: 0,
      speed: rng.range(spec.speedMin, spec.speedMax),
      targetSpeed: rng.range(spec.speedMin, spec.speedMax),
      thinkTimer: rng.range(.02, .28),
      phase: rng.range(0, TAU),
      bobPhase: rng.range(0, TAU),
      homeX: x,
      homeZ: z,
      tx: x,
      tz: z,
      waypointTime: 0,
      pitch: 0,
      roll: 0,
      airborne: false,
      airAge: 0,
      airVy: 0,
      airVx: 0,
      airVz: 0,
      airY: 0,
      nextJump: rng.range(0, 9),
      splashCooldown: rng.range(1, 5),
      wakeSlot: -1,
    };
    swimmer.desiredYaw = swimmer.yaw;
    if (key === 'needlefish') {
      needlefish.push(swimmer);
      registerWake('needlefish', swimmer);
    } else {
      jumpers.push(swimmer);
      if (key === 'tarpon') registerWake('tarpon', swimmer);
    }
    return swimmer;
  }

  // Baitfish: dense schools close to shore and around the mooring.
  for (let i = 0; i < 12; i++) {
    let spot;
    if (i < 2) spot = placeNearPoint(-12, 8, 8, 17);
    else if (i < 4) spot = placeNearPoint(8, 60, 9, 18);
    else if (i < 5) spot = placeNearPoint(startX, startZ, 12, 26);
    if (!spot) spot = placeNearShore();
    createSchool('minnow', spot.x, spot.z, 10, 1.75);
  }

  // Mullet shoals cruise the shallows and make small surface breaks.
  for (let i = 0; i < 6; i++) {
    let spot;
    if (i === 0) spot = placeNearPoint(-12, 8, 11, 20);
    else if (i === 1) spot = placeNearPoint(8, 60, 11, 20);
    else if (i === 2) spot = placeNearPoint(startX, startZ, 14, 30);
    if (!spot) spot = placeNearShore();
    createSchool('mullet', spot.x, spot.z, 3, 1.15);
  }

  // Needlefish skim fast, solitary paths.
  for (let i = 0; i < 8; i++) {
    let spot;
    if (i === 0 || i === 1) spot = placeNearPoint(-12, 8, 8, 22);
    else if (i === 2) spot = placeNearPoint(8, 60, 10, 24);
    else if (i === 3) spot = placeNearPoint(startX, startZ, 14, 34);
    else spot = placeNearShore();
    if (!spot) spot = placeNearShore();
    createSwimmer('needlefish', spot.x, spot.z);
  }

  // Snapper sit near structure; usually solitary.
  for (let i = 0; i < 10; i++) {
    let spot;
    if (i === 8) spot = placeNearPoint(-12, 8, 10, 22);
    else if (i === 9) spot = placeNearPoint(8, 60, 10, 22);
    else spot = placeNearShore();
    if (!spot) spot = placeNearShore();
    createSwimmer('snapper', spot.x, spot.z);
  }

  // Tarpon roam wider and provide the big jumps.
  for (let i = 0; i < 4; i++) {
    let spot;
    if (i === 0) spot = placeNearPoint(startX, startZ, 18, 38);
    else if (i === 1) spot = placeNearPoint(8, 60, 14, 28);
    else if (i === 2) spot = placeNearPoint(-12, 8, 14, 28);
    else spot = placeNearShore();
    if (!spot) spot = placeNearShore();
    createSwimmer('tarpon', spot.x, spot.z);
  }

  for (const key of Object.keys(meshes)) {
    const info = meshes[key];
    info.geometry.attributes.aPhase.needsUpdate = true;
    info.mesh.instanceMatrix.needsUpdate = true;
    if (info.mesh.instanceColor) info.mesh.instanceColor.needsUpdate = true;
  }

  let jumpTimer = rng.range(3.0, 6.0);
  let nextStartleAt = 0;

  function writeFishMatrix(key, slot, x, y, z, yaw, pitch, roll, scale) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(pitch, yaw, roll);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    meshes[key].mesh.setMatrixAt(slot, dummy.matrix);
  }

  function surfaceSwimY(spec, key, x, z, scale, phase, time) {
    const info = meshes[key];
    const surface = water.sampleHeight(x, z, time);
    const depth = spec.submerge * info.halfHeight * scale * .72;
    const bob = Math.sin(time * spec.bobRate + phase) * spec.bobAmp * scale;
    let y = surface - depth + bob;
    const liftCap = surface + info.halfHeight * scale * .22;
    if (y > liftCap) y = liftCap;
    return y;
  }

  function angleTo(fromX, fromZ, toX, toZ) {
    return Math.atan2(toX - fromX, toZ - fromZ);
  }

  function steerFromTerrain(agent) {
    const eps = 2.2;
    const hx = heightAt(agent.x + eps, agent.z) - heightAt(agent.x - eps, agent.z);
    const hz = heightAt(agent.x, agent.z + eps) - heightAt(agent.x, agent.z - eps);
    if (Math.abs(hx) + Math.abs(hz) < .0004) return agent.yaw + Math.PI * .55;
    return Math.atan2(-hx, -hz);
  }

  function thinkSchool(school) {
    const spec = school.spec;
    const look = 2.3 + school.speed * 1.15 + spec.length * 2;
    const ahead = heightAt(
      school.x + Math.sin(school.yaw) * look,
      school.z + Math.cos(school.yaw) * look
    );
    let desired = school.desiredYaw;
    let target = (spec.speedMin + spec.speedMax) * .5;

    if (ahead > -.68) {
      desired = steerFromTerrain(school);
      target = spec.scatterSpeed * .62;
    } else if (school.scatterTimer > 0) {
      desired = school.fleeYaw;
      target = spec.scatterSpeed;
    } else {
      const dx = school.tx - school.x;
      const dz = school.tz - school.z;
      if (dx * dx + dz * dz < 14 || currentTime > school.waypointTime) {
        pickWaypoint(school, spec.waypointRadius);
      }
      desired = angleTo(school.x, school.z, school.tx, school.tz)
        + Math.sin(currentTime * .45 + school.phase) * .28;
      const hx = school.homeX - school.x;
      const hz = school.homeZ - school.z;
      const homeLimit = spec.waypointRadius * 1.55;
      if (hx * hx + hz * hz > homeLimit * homeLimit) desired = Math.atan2(hx, hz);
      target = spec.speedMin + (spec.speedMax - spec.speedMin)
        * (.5 + .5 * Math.sin(currentTime * .40 + school.phase * 1.7));
    }

    if (Math.hypot(school.x, school.z) > MAX_RADIUS - 5) {
      desired = Math.atan2(-school.x, -school.z);
    }
    const bx = school.x - physics.position.x;
    const bz = school.z - physics.position.z;
    const bd2 = bx * bx + bz * bz;
    if (bd2 < 36) {
      const bd = Math.sqrt(bd2) || 1;
      desired = Math.atan2(bx / bd, bz / bd);
      target = Math.max(target, spec.speedMax);
    }
    school.desiredYaw = desired;
    school.targetSpeed = target;
  }

  function checkSchoolScatter(school, boatSpeed) {
    const dx = school.x - physics.position.x;
    const dz = school.z - physics.position.z;
    const minnow = school.key === 'minnow';
    const radius = minnow ? 6.5 + boatSpeed * 1.55 : 5.4 + boatSpeed * 1.05;
    if (boatSpeed < .72 || currentTime < school.nextScatter) return;
    if (dx * dx + dz * dz > radius * radius) return;

    const d = Math.hypot(dx, dz) || 1;
    school.nextScatter = currentTime + (minnow ? 2.8 : 3.6);
    school.scatterTimer = minnow ? rng.range(1.3, 2.2) : rng.range(.9, 1.6);
    school.fleeYaw = Math.atan2(dx / d, dz / d) + rng.range(-.48, .48);
    school.desiredYaw = school.fleeYaw;
    school.targetSpeed = school.spec.scatterSpeed;
    school.spreadTarget = minnow ? 2.2 : 1.7;

    const rippleCount = minnow ? 3 : 2;
    for (let i = 0; i < rippleCount; i++) {
      const a = rng.range(0, TAU);
      const r = rng.range(.25, 1.5);
      spawnRipple(
        school.x + Math.cos(a) * r,
        school.z + Math.sin(a) * r,
        minnow ? .34 : .42,
        .85
      );
    }
    emitSpray(school.x, school.z, minnow ? 5 : 3, minnow ? .28 : .36);
  }

  function updateSchool(school, dt, time, boatSpeed) {
    const spec = school.spec;
    school.scatterTimer = Math.max(0, school.scatterTimer - dt);
    if (school.scatterTimer <= 0) school.spreadTarget = 1;
    checkSchoolScatter(school, boatSpeed);

    school.thinkTimer -= dt;
    if (school.thinkTimer <= 0) {
      school.thinkTimer = spec.thinkInterval * (.78 + rng.next() * .46);
      thinkSchool(school);
    }

    school.yaw = dampAngle(school.yaw, school.desiredYaw, spec.turnLambda, dt);
    school.speed = damp(school.speed, school.targetSpeed, 2.0, dt);
    school.x += Math.sin(school.yaw) * school.speed * dt;
    school.z += Math.cos(school.yaw) * school.speed * dt;
    const radial = Math.hypot(school.x, school.z);
    if (radial > MAX_RADIUS) {
      school.x *= MAX_RADIUS / radial;
      school.z *= MAX_RADIUS / radial;
    }
    school.spread = damp(school.spread, school.spreadTarget, 3.4, dt);

    // A faint flash of surface activity keeps baitfish readable even at rest.
    school.splashClock -= dt;
    if (school.splashClock <= 0) {
      school.splashClock = school.key === 'minnow' ? rng.range(1.8, 3.6) : rng.range(5.5, 10);
      spawnRipple(
        school.x + rng.range(-school.spread, school.spread),
        school.z + rng.range(-school.spread, school.spread),
        school.key === 'minnow' ? .16 : .26,
        .8
      );
    }

    if (school.key === 'mullet') {
      school.breakClock -= dt;
      if (school.breakClock <= 0) {
        school.breakClock = rng.range(8, 16);
        if (school.members.length) {
          const m = school.members[Math.floor(rng.next() * school.members.length)];
          const bx = school.x + m.ox * school.spread;
          const bz = school.z + m.oz * school.spread;
          spawnRipple(bx, bz, .38, .9);
          emitSpray(bx, bz, 4, .32);
        }
      }
    }

    const cosYaw = Math.cos(school.yaw);
    const sinYaw = Math.sin(school.yaw);
    const turn = Math.atan2(
      Math.sin(school.desiredYaw - school.yaw),
      Math.cos(school.desiredYaw - school.yaw)
    );
    const scattering = school.scatterTimer > 0;
    for (let i = 0; i < school.members.length; i++) {
      const m = school.members[i];
      const wiggleRate = 1.35 + (m.slot % 7) * .16;
      const jitterScale = scattering ? 1.8 : 1;
      const ox = m.ox * school.spread + Math.sin(time * wiggleRate + m.phase) * m.dartAmp * jitterScale;
      const oz = m.oz * school.spread + Math.cos(time * wiggleRate * .83 + m.phase) * m.dartAmp * .7 * jitterScale;
      const x = school.x + cosYaw * ox + sinYaw * oz;
      const z = school.z - sinYaw * ox + cosYaw * oz;
      const y = surfaceSwimY(spec, school.key, x, z, m.scale, m.bobPhase, time);
      const yaw = school.yaw + Math.sin(time * 1.7 + m.phase) * .14;
      const pitch = Math.sin(time * 2.15 + m.phase) * .032;
      const roll = Math.sin(time * 1.9 + m.bobPhase) * .06 + clamp(turn * .28, -.20, .20);
      writeFishMatrix(school.key, m.slot, x, y, z, yaw, pitch, roll, m.scale);
    }
  }

  function thinkSwimmer(fish) {
    const spec = fish.spec;
    const needle = fish.key === 'needlefish';
    const look = 2.4 + fish.speed * 1.2 + fish.size * 2.2;
    const ahead = heightAt(
      fish.x + Math.sin(fish.yaw) * look,
      fish.z + Math.cos(fish.yaw) * look
    );
    let desired = fish.desiredYaw;
    let target = (spec.speedMin + spec.speedMax) * .5;

    if (ahead > -.68) {
      desired = steerFromTerrain(fish);
      target = spec.scatterSpeed * .72;
    } else {
      const dx = fish.tx - fish.x;
      const dz = fish.tz - fish.z;
      const arrive = 7 + fish.size * 16;
      if (dx * dx + dz * dz < arrive * arrive || currentTime > fish.waypointTime) {
        pickWaypoint(fish, spec.waypointRadius);
      }
      desired = angleTo(fish.x, fish.z, fish.tx, fish.tz)
        + Math.sin(currentTime * (needle ? .52 : .38) + fish.phase) * (needle ? .10 : .24);
      const hx = fish.homeX - fish.x;
      const hz = fish.homeZ - fish.z;
      const homeLimit = spec.waypointRadius * 1.7;
      if (hx * hx + hz * hz > homeLimit * homeLimit) desired = Math.atan2(hx, hz);
      target = spec.speedMin + (spec.speedMax - spec.speedMin)
        * (.5 + .5 * Math.sin(currentTime * .34 + fish.phase * 1.4));
    }

    if (Math.hypot(fish.x, fish.z) > MAX_RADIUS - 5) {
      desired = Math.atan2(-fish.x, -fish.z);
    }

    const bx = fish.x - physics.position.x;
    const bz = fish.z - physics.position.z;
    const bd2 = bx * bx + bz * bz;
    const shyRadius = needle ? 9.5 : 6.5;
    if (bd2 < shyRadius * shyRadius) {
      const bd = Math.sqrt(bd2) || 1;
      desired = Math.atan2(bx / bd, bz / bd);
      target = Math.max(target, spec.scatterSpeed);
      if (needle && currentTime > fish.splashCooldown) {
        fish.splashCooldown = currentTime + rng.range(1.8, 3.6);
        spawnRipple(fish.x, fish.z, .24, .7);
        emitSpray(fish.x, fish.z, 2, .2);
      }
    }

    fish.desiredYaw = desired;
    fish.targetSpeed = target;
  }

  function startJump(fish, startled) {
    if (fish.airborne) return false;
    if (heightAt(fish.x, fish.z) > -.62) return false;
    const spec = fish.spec;
    if (!spec.jumpVy || !spec.jumpSpeed) return false;

    const vy = rng.range(spec.jumpVy[0], spec.jumpVy[1]);
    const flight = (vy * 2) / GRAVITY;
    let hs = rng.range(spec.jumpSpeed[0], spec.jumpSpeed[1]);
    let yaw = fish.yaw;
    if (startled) {
      const away = Math.atan2(fish.x - physics.position.x, fish.z - physics.position.z);
      yaw = away + rng.range(-.55, .55);
    } else {
      yaw += rng.range(-.42, .42);
    }

    let valid = false;
    for (let attempt = 0; attempt < 5 && hs >= .34; attempt++) {
      const lx = fish.x + Math.sin(yaw) * hs * flight;
      const lz = fish.z + Math.cos(yaw) * hs * flight;
      const mx = fish.x + Math.sin(yaw) * hs * flight * .5;
      const mz = fish.z + Math.cos(yaw) * hs * flight * .5;
      if (
        Math.hypot(lx, lz) < MAX_RADIUS - 3
        && heightAt(lx, lz) < -.62
        && heightAt(mx, mz) < -.85
      ) {
        valid = true;
        break;
      }
      hs *= .68;
    }
    if (!valid) return false;

    fish.yaw = yaw;
    fish.desiredYaw = yaw;
    fish.airborne = true;
    fish.airAge = 0;
    fish.airVy = vy;
    fish.airVx = Math.sin(yaw) * hs;
    fish.airVz = Math.cos(yaw) * hs;
    fish.airY = water.sampleHeight(fish.x, fish.z, currentTime) + fish.size * .055;
    fish.speed = 0;
    fish.targetSpeed = spec.speedMin;
    fish.pitch = -Math.atan2(vy, hs);
    fish.roll = 0;
    fish.nextJump = currentTime + rng.range(spec.jumpCooldown[0], spec.jumpCooldown[1]);
    spawnRipple(fish.x, fish.z, .34 + fish.size * .26, .72);
    emitSpray(fish.x, fish.z, startled ? 6 : 4, .36);
    return true;
  }

  function updateSwimmer(fish, dt, time, isJumper) {
    const spec = fish.spec;
    if (!fish.airborne) {
      fish.thinkTimer -= dt;
      if (fish.thinkTimer <= 0) {
        fish.thinkTimer = spec.thinkInterval * (.78 + rng.next() * .46);
        thinkSwimmer(fish);
      }
      fish.yaw = dampAngle(fish.yaw, fish.desiredYaw, spec.turnLambda, dt);
      fish.speed = damp(fish.speed, fish.targetSpeed, 2.1, dt);
    }

    let renderY;
    if (fish.airborne) {
      fish.airAge += dt;
      fish.airVy -= GRAVITY * dt;
      fish.airY += fish.airVy * dt;
      fish.x += fish.airVx * dt;
      fish.z += fish.airVz * dt;
      fish.pitch = -Math.atan2(fish.airVy, Math.max(.2, Math.hypot(fish.airVx, fish.airVz)));
      fish.roll = Math.sin(fish.airAge * 10 + fish.phase) * .16;
      renderY = fish.airY;

      const surface = water.sampleHeight(fish.x, fish.z, time);
      if (fish.airVy < 0 && fish.airY <= surface) {
        const fallSpeed = Math.abs(fish.airVy);
        const power = clamp(fish.size * .72 + fallSpeed * .14, .34, 1.65);
        spawnRipple(fish.x, fish.z, power, 1.05);
        emitSpray(fish.x, fish.z, Math.round(6 + power * 13), power);
        fish.airborne = false;
        fish.airY = surface;
        fish.speed = Math.hypot(fish.airVx, fish.airVz) * .25;
        fish.targetSpeed = spec.speedMin;
        fish.pitch = 0;
        fish.roll = 0;
        renderY = surface;
      }
    } else {
      fish.x += Math.sin(fish.yaw) * fish.speed * dt;
      fish.z += Math.cos(fish.yaw) * fish.speed * dt;
      const radial = Math.hypot(fish.x, fish.z);
      if (radial > MAX_RADIUS) {
        fish.x *= MAX_RADIUS / radial;
        fish.z *= MAX_RADIUS / radial;
      }
      renderY = surfaceSwimY(spec, fish.key, fish.x, fish.z, fish.scale, fish.bobPhase, time);
      fish.pitch = Math.sin(time * 1.6 + fish.phase) * .035;
      fish.roll = Math.sin(time * 1.3 + fish.bobPhase) * .05;
      if (isJumper && currentTime > fish.splashCooldown) {
        fish.splashCooldown = currentTime + rng.range(2.5, 5.5);
        if (fish.speed > spec.speedMin * 1.15 && rng.next() < .45) {
          spawnRipple(
            fish.x - Math.sin(fish.yaw) * fish.size * .5,
            fish.z - Math.cos(fish.yaw) * fish.size * .5,
            .20 + fish.size * .15,
            .65
          );
        }
      }
    }

    writeFishMatrix(fish.key, fish.slot, fish.x, renderY, fish.z, fish.yaw, fish.pitch, fish.roll, fish.scale);
  }

  function updateJumpers(dt, time, boatSpeed) {
    if (boatSpeed > 1.0 && currentTime >= nextStartleAt) {
      const radius = 6.2 + boatSpeed * 1.55;
      const r2 = radius * radius;
      for (let i = 0; i < jumpers.length; i++) {
        const fish = jumpers[i];
        if (fish.airborne || currentTime < fish.nextJump) continue;
        const dx = fish.x - physics.position.x;
        const dz = fish.z - physics.position.z;
        if (dx * dx + dz * dz > r2) continue;
        if (startJump(fish, true)) {
          nextStartleAt = currentTime + 10;
          break;
        }
      }
    }

    jumpTimer -= dt;
    if (jumpTimer <= 0) {
      let best = null;
      let bestScore = Infinity;
      for (let i = 0; i < jumpers.length; i++) {
        const fish = jumpers[i];
        if (fish.airborne || currentTime < fish.nextJump) continue;
        const dx = fish.x - physics.position.x;
        const dz = fish.z - physics.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 90 * 90) continue;
        const score = d2 + rng.range(0, 2800);
        if (score < bestScore) {
          bestScore = score;
          best = fish;
        }
      }
      if (best && startJump(best, false)) {
        jumpTimer = rng.range(5.5, 10.5);
      } else {
        jumpTimer = rng.range(1.8, 3.4);
      }
    }

    for (let i = 0; i < jumpers.length; i++) updateSwimmer(jumpers[i], dt, time, true);
  }

  function updateWakes(time) {
    for (let i = 0; i < WAKE_COUNT; i++) {
      const entry = wakeSources[i];
      let x = 0;
      let z = 0;
      let yaw = 0;
      let length = 0;
      let width = 0;
      let alpha = 0;

      if (entry) {
        const source = entry.source;
        if (entry.kind === 'minnowSchool' || entry.kind === 'mulletShoal') {
          const spec = source.spec;
          const school = source;
          const behind = (school.key === 'minnow' ? .9 : 1.15) + (school.spread - 1) * .9;
          x = school.x - Math.sin(school.yaw) * behind;
          z = school.z - Math.cos(school.yaw) * behind;
          yaw = school.yaw;
          length = spec.wakeLength * (school.key === 'minnow' ? .78 + school.spread * .18 : 1);
          width = spec.wakeWidth * (school.key === 'minnow' ? .82 + school.spread * .12 : 1);
          alpha = clamp(.10 + (school.speed / spec.speedMax) * .24, .08, .44);
          if (school.scatterTimer > 0) alpha = Math.min(.58, alpha + .12);
        } else if (entry.kind === 'needlefish') {
          const fish = source;
          if (!fish.airborne) {
            x = fish.x - Math.sin(fish.yaw) * fish.size * .55;
            z = fish.z - Math.cos(fish.yaw) * fish.size * .55;
            yaw = fish.yaw;
            length = fish.spec.wakeLength * fish.scale;
            width = fish.spec.wakeWidth * fish.scale;
            alpha = .36 * clamp(fish.speed / 1.6, 0, 1);
          }
        } else if (entry.kind === 'tarpon') {
          const fish = source;
          if (!fish.airborne) {
            x = fish.x - Math.sin(fish.yaw) * fish.size * .55;
            z = fish.z - Math.cos(fish.yaw) * fish.size * .55;
            yaw = fish.yaw;
            length = fish.spec.wakeLength * fish.scale;
            width = fish.spec.wakeWidth * fish.scale;
            alpha = .25 * clamp(fish.speed / .9, 0, 1);
          }
        }
      }

      if (alpha > .002 && heightAt(x, z) > -.30) alpha = 0;
      if (alpha > .002) {
        dummy.position.set(x, water.sampleHeight(x, z, time) + .038, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(width, 1, length);
      } else {
        dummy.position.set(0, -50, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
      }
      dummy.updateMatrix();
      wakes.mesh.setMatrixAt(i, dummy.matrix);
      wakes.alphas[i] = alpha;
    }
    wakes.mesh.instanceMatrix.needsUpdate = true;
    wakes.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }

  function updateRipples(dt, time) {
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const ring = rippleSlots[i];
      let alpha = 0;
      let radius = 0;
      let x = 0;
      let z = 0;
      if (ring.active) {
        ring.age += dt;
        if (ring.age < ring.life) {
          const t = ring.age / ring.life;
          radius = ring.start + (ring.end - ring.start) * (1 - (1 - t) * (1 - t));
          alpha = ring.strength * smoothstep(0, .10, t) * (1 - t) * (1 - t);
          x = ring.x;
          z = ring.z;
          if (heightAt(x, z) > -.30) alpha = 0;
        } else {
          ring.active = false;
        }
      }
      if (alpha > .003) {
        dummy.position.set(x, water.sampleHeight(x, z, time) + .044, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(radius, 1, radius);
      } else {
        dummy.position.set(0, -50, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
      }
      dummy.updateMatrix();
      ripples.mesh.setMatrixAt(i, dummy.matrix);
      ripples.alphas[i] = alpha;
    }
    ripples.mesh.instanceMatrix.needsUpdate = true;
    ripples.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }

  function updateSpray(dt) {
    let write = 0;
    for (let i = 0; i < sprayCount; i++) {
      const age = sprayAge[i] + dt;
      const life = sprayLife[i];
      if (age >= life) continue;

      const drag = Math.exp(-1.15 * dt);
      let vx = sprayVel[i * 3] * drag;
      let vy = sprayVel[i * 3 + 1] - 5.8 * dt;
      let vz = sprayVel[i * 3 + 2] * drag;
      const px = spray.positions[i * 3] + vx * dt;
      const py = spray.positions[i * 3 + 1] + vy * dt;
      const pz = spray.positions[i * 3 + 2] + vz * dt;
      if (py < sprayFloor[i] - .025) continue;

      const fade = 1 - age / life;
      sprayAge[i] = age;
      sprayVel[i * 3] = vx;
      sprayVel[i * 3 + 1] = vy;
      sprayVel[i * 3 + 2] = vz;

      spray.positions[write * 3] = px;
      spray.positions[write * 3 + 1] = py;
      spray.positions[write * 3 + 2] = pz;
      spray.sizes[write] = spraySize[i];
      spray.alphas[write] = fade * fade * .88;
      if (write !== i) {
        sprayAge[write] = age;
        sprayLife[write] = life;
        sprayFloor[write] = sprayFloor[i];
        spraySize[write] = spraySize[i];
        sprayVel[write * 3] = vx;
        sprayVel[write * 3 + 1] = vy;
        sprayVel[write * 3 + 2] = vz;
      }
      write++;
    }
    sprayCount = write;
    spray.geometry.setDrawRange(0, sprayCount);
    spray.geometry.attributes.position.needsUpdate = true;
    spray.geometry.attributes.aSize.needsUpdate = true;
    spray.geometry.attributes.aAlpha.needsUpdate = true;
  }

  function update(dt, time) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .05);
    currentTime = Number.isFinite(time) ? Math.max(0, time) : currentTime;
    timeUniform.value = currentTime;

    const boatSpeed = Math.abs(Number.isFinite(physics.speed) ? physics.speed : 0);

    for (let i = 0; i < minnowSchools.length; i++) {
      updateSchool(minnowSchools[i], dt, currentTime, boatSpeed);
    }
    for (let i = 0; i < mulletShoals.length; i++) {
      updateSchool(mulletShoals[i], dt, currentTime, boatSpeed);
    }
    for (let i = 0; i < needlefish.length; i++) {
      updateSwimmer(needlefish[i], dt, currentTime, false);
    }
    updateJumpers(dt, currentTime, boatSpeed);

    updateWakes(currentTime);
    updateRipples(dt, currentTime);
    updateSpray(dt);

    for (let i = 0; i < meshKeys.length; i++) {
      meshes[meshKeys[i]].mesh.instanceMatrix.needsUpdate = true;
    }
  }

  scene.add(group);
  update(0, 0);

  return {
    group,
    update,
    splash,
    fishCount: 160,
    counts: { ...COUNTS },
    ripples: RIPPLE_COUNT,
    wakes: WAKE_COUNT,
  };
}
