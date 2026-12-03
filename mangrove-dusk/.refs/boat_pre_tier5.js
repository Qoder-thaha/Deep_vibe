import * as THREE from 'three';
import {
  RNG, clamp, lerp, smoothstep, catmullRom, createRoundedBox, makeCanvas, canvasTexture, damp,
} from './utils.js';

const LENGTH = 7.7;
const STERN_Z = -3.85;
const BOW_Z = 3.85;
const MAX_BEAM = 2.44;

const CABIN_BACK = -.44;
const CABIN_FRONT = 1.42;
const CABIN_CZ = (CABIN_BACK + CABIN_FRONT) * .5;
const CABIN_BASE = .9;
const CABIN_TOP = 2.32;
const ROOF_TOP = 2.44;

const WIDTH_PROFILE = [.46, .85, 1.05, 1.12, 1.145, 1.135, 1.09, .98, .79, .47, .05];
const SECTION_H = [0, .012, .035, .085, .16, .26, .38, .51, .64, .76, .86, .935, .98, 1];
const SECTION_S = [0, .07, .16, .275, .4, .52, .63, .73, .82, .9, .955, .985, .998, 1];

function halfWidthAt(t) {
  return Math.max(.016, catmullRom(WIDTH_PROFILE, clamp(t, 0, 1)));
}

function sheerAt(t) {
  return .93 + .04 * smoothstep(0, .58, t) + .26 * Math.pow(smoothstep(.55, 1, t), 1.45);
}

function keelAt(t) {
  return -.55 + .24 * Math.pow(1 - t, 2.35) + .43 * Math.pow(smoothstep(.76, 1, t), 1.45);
}

function deckYAt(t) {
  return sheerAt(t) - .155 - .012 * Math.sin(clamp(t, 0, 1) * Math.PI);
}

function zToT(z) {
  return clamp((z - STERN_Z) / LENGTH, 0, 1);
}

function sectionFraction(h) {
  const v = clamp(h, 0, 1);
  for (let i = 1; i < SECTION_H.length; i++) {
    if (v <= SECTION_H[i]) {
      const f = (v - SECTION_H[i - 1]) / (SECTION_H[i] - SECTION_H[i - 1]);
      return lerp(SECTION_S[i - 1], SECTION_S[i], f);
    }
  }
  return 1;
}

function hullHalfWidth(t, h) {
  const flare = .025 + .13 * Math.pow(smoothstep(.58, 1, t), 1.4);
  const f = clamp((h - .55) / .45, 0, 1);
  return Math.min(1.17, halfWidthAt(t) * (sectionFraction(h) + flare * f * f * f));
}

function yToH(t, y) {
  return clamp((y - keelAt(t)) / (sheerAt(t) - keelAt(t)), .001, 1);
}

function hullPoint(t, h, side, out = new THREE.Vector3()) {
  const y = lerp(keelAt(t), sheerAt(t), h);
  return out.set(side * hullHalfWidth(t, h), y, STERN_Z + t * LENGTH);
}

function bootLineY(t) {
  return sheerAt(t) - .27 + .017 * Math.sin(t * 23.7 + 1.3) + .008 * Math.sin(t * 51.2 + .4);
}

function bootTopY(t) {
  return bootLineY(t) + .095 + .012 * Math.sin(t * 17.1 + .6);
}

function maroonBottomY(t) {
  return bootTopY(t) - .002;
}

function alphaHex(a) {
  return Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0');
}

function roundedRect(target, cx, cy, width, height, radius) {
  const w = width * .5;
  const h = height * .5;
  const r = Math.min(radius, w, h);
  const x = cx - w;
  const y = cy - h;
  target.moveTo(x + r, y);
  target.lineTo(x + width - r, y);
  target.quadraticCurveTo(x + width, y, x + width, y + r);
  target.lineTo(x + width, y + height - r);
  target.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  target.lineTo(x + r, y + height);
  target.quadraticCurveTo(x, y + height, x, y + height - r);
  target.lineTo(x, y + r);
  target.quadraticCurveTo(x, y, x + r, y);
  return target;
}

function makeHullGeometry() {
  const stations = 58;
  const n = SECTION_H.length;
  const ring = 2 * (n - 1);
  const positions = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();

  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const pts = [];
    for (let k = 0; k < n; k++) pts.push([-1, SECTION_H[n - 1 - k]]);
    for (let k = 1; k < n; k++) pts.push([1, SECTION_H[k]]);
    for (let j = 0; j < pts.length; j++) {
      const [side, h] = pts[j];
      hullPoint(t, h, side, p);
      positions.push(p.x, p.y, p.z);
      uvs.push(j / (ring - 1), t);
    }
  }

  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + 1;
      const c = (i + 1) * ring + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeHullBandGeometry(lowerAt, upperAt, {
  steps = 4, inset = 0, yOffset = 0, stations = 58, uvV = 1,
} = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const ring = 2 * (steps + 1);
  const rows = [];

  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const low = clamp(lowerAt(t), 0, .999);
    const high = clamp(upperAt(t), low + .001, 1);
    const row = [];
    for (let k = 0; k <= steps; k++) row.push([-1, lerp(high, low, k / steps)]);
    for (let k = 0; k <= steps; k++) row.push([1, lerp(low, high, k / steps)]);
    rows.push(row);
    for (let j = 0; j < row.length; j++) {
      const [side, h] = row[j];
      const y = lerp(keelAt(t), sheerAt(t), h) + yOffset;
      positions.push(side * (hullHalfWidth(t, h) + inset), y, STERN_Z + t * LENGTH);
      uvs.push(j / (ring - 1), t * uvV);
    }
  }

  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + 1;
      const c = (i + 1) * ring + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeDeckGeometry() {
  const segZ = 46;
  const segX = 14;
  const z0 = STERN_Z + .03;
  const z1 = BOW_Z - .02;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ;
    const z = lerp(z0, z1, t);
    const ht = zToT(z);
    const half = Math.max(.02, hullHalfWidth(ht, yToH(ht, deckYAt(ht))) - .05);
    for (let ix = 0; ix <= segX; ix++) {
      const nx = (ix / segX) * 2 - 1;
      positions.push(nx * half, deckYAt(ht) + .022 * (1 - nx * nx), z);
      uvs.push((nx + 1) * .5, t * 1.6);
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = (iz + 1) * (segX + 1) + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeCapGeometry(t = 0) {
  const pts = [];
  const n = SECTION_H.length;
  for (let k = 0; k < n; k++) pts.push([-1, SECTION_H[n - 1 - k]]);
  for (let k = 1; k < n; k++) pts.push([1, SECTION_H[k]]);
  const shape = new THREE.Shape();
  let first = true;
  for (const [side, h] of pts) {
    const x = side * hullHalfWidth(t, h);
    const y = lerp(keelAt(t), sheerAt(t), h);
    if (first) { shape.moveTo(x, y); first = false; } else shape.lineTo(x, y);
  }
  const geo = new THREE.ShapeGeometry(shape, 8);
  const pos = geo.attributes.position;
  const uvs = [];
  const half = Math.max(.01, hullHalfWidth(t, 1) * 1.05);
  const k0 = keelAt(t);
  const range = sheerAt(t) - k0;
  for (let i = 0; i < pos.count; i++) {
    uvs.push((pos.getX(i) / half + 1) * .5, (pos.getY(i) - k0) / range);
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function tube(points, radius, material, radialSegments = 6, segments = 40) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, radialSegments, false), material);
}

function lineSegments(points, material) {
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material);
}

function addBox(parent, w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, rTop, rBottom, height, material, x, y, z, segments = 12, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addRounded(parent, w, h, d, r, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(createRoundedBox(w, h, d, r), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeRoundedPlane(w, h, r) {
  const shape = new THREE.Shape();
  roundedRect(shape, 0, 0, w, h, r);
  return new THREE.ShapeGeometry(shape, 6);
}

function makeFrameGeometry(w, h, r, thickness, depth) {
  const shape = new THREE.Shape();
  roundedRect(shape, 0, 0, w, h, r);
  const hole = new THREE.Path();
  roundedRect(hole, 0, 0, Math.max(.01, w - thickness * 2), Math.max(.01, h - thickness * 2), Math.max(.004, r - thickness));
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: .004, bevelThickness: .004, curveSegments: 4,
  });
}

function makeWallGeometry(width, height, thickness, holes = []) {
  const shape = new THREE.Shape();
  roundedRect(shape, 0, height * .5, width, height, .075);
  for (const hole of holes) {
    const path = new THREE.Path();
    roundedRect(path, hole.x, hole.y, hole.w, hole.h, hole.r ?? .03);
    shape.holes.push(path);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: .012,
    bevelThickness: .012,
    curveSegments: 5,
  });
  geo.translate(0, 0, -thickness * .5);
  return geo;
}

function makeRoofGeometry() {
  const shape = new THREE.Shape();
  roundedRect(shape, 0, 0, 2.02, 2.1, .2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: .075, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: .035, bevelThickness: .028, curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function makeNoiseBump(size = 256, seed = 91) {
  const rng = new RNG(seed);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1800; i++) {
    const v = 95 + rng.next() * 100;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(.08, .35)})`;
    ctx.beginPath();
    ctx.arc(rng.range(0, size), rng.range(0, size), rng.range(.4, 3.2), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = `rgba(${rng.range(70, 150) | 0},${rng.range(70, 150) | 0},${rng.range(70, 150) | 0},.12)`;
    ctx.lineWidth = rng.range(.5, 2);
    ctx.beginPath();
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-24, 24), y + rng.range(-70, 70));
    ctx.stroke();
  }
  return canvasTexture(canvas, { repeat: [3, 3], colorSpace: THREE.NoColorSpace });
}

function makePaintCanvas(base, dark, light, rust, seed, weather = 1) {
  const size = 512;
  const rng = new RNG(seed);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const wash = ctx.createLinearGradient(0, 0, 0, size);
  wash.addColorStop(0, 'rgba(255,238,208,.07)');
  wash.addColorStop(.55, 'rgba(0,0,0,0)');
  wash.addColorStop(1, 'rgba(10,20,18,.14)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 52; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(8, 80);
    const c = rng.pick([dark, dark, light, base]);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `${c}${rng.next() < .5 ? '55' : '38'}`);
    grad.addColorStop(1, `${c}00`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * rng.range(.35, .9), rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 70 * weather; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    ctx.strokeStyle = `${rng.pick([light, dark])}${alphaHex(rng.range(.1, .28))}`;
    ctx.lineWidth = rng.range(.4, 2.1);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-20, 20), y + rng.range(-4, 7));
    ctx.stroke();
  }

  for (let i = 0; i < 16 * weather; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const w = rng.range(2, 14);
    ctx.fillStyle = `${rust}${alphaHex(rng.range(.2, .55))}`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * rng.range(.2, .65), rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${rust}55`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + w * .2);
    ctx.lineTo(x + rng.range(-4, 4), y + w + rng.range(4, 28));
    ctx.stroke();
  }

  for (let i = 0; i < 900; i++) {
    const v = rng.next() < .5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(.015, .055)})`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 1, 1);
  }
  return canvas;
}

function makeDeckCanvas() {
  const size = 1024;
  const rng = new RNG(317);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#6e5c44';
  ctx.fillRect(0, 0, size, size);
  const planks = 14;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const shade = rng.range(-16, 18);
    ctx.fillStyle = `rgb(${112 + shade},${94 + shade * .82},${69 + shade * .66})`;
    ctx.fillRect(p * pw, 0, pw, size);
    for (let i = 0; i < 34; i++) {
      const x = p * pw + rng.range(3, pw - 3);
      ctx.strokeStyle = `${rng.pick(['#4e3d2b', '#917b5e', '#7b654a', '#3d3022'])}${alphaHex(rng.range(.12, .4))}`;
      ctx.lineWidth = rng.range(.5, 2.2);
      ctx.beginPath();
      for (let y = -10; y < size + 10; y += 18) {
        const xx = x + Math.sin(y * .012 + i) * rng.range(.8, 3.4);
        if (y === -10) ctx.moveTo(xx, y); else ctx.lineTo(xx, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(25,20,14,.72)';
    ctx.fillRect(p * pw, 0, 3.2, size);
    ctx.fillStyle = 'rgba(230,205,165,.08)';
    ctx.fillRect(p * pw + 3.2, 0, 1.5, size);
    const joint = rng.range(120, size - 120);
    ctx.fillStyle = 'rgba(22,16,11,.6)';
    ctx.fillRect(p * pw + 2, joint, pw - 4, 4);
    ctx.fillStyle = 'rgba(214,191,153,.12)';
    ctx.fillRect(p * pw + 2, joint + 4, pw - 4, 1);
    for (let b = 0; b < 3; b++) {
      const y = rng.range(6, size - 6);
      ctx.fillStyle = 'rgba(35,33,27,.55)';
      ctx.beginPath();
      ctx.arc(p * pw + 6, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(35,33,27,.55)';
      ctx.beginPath();
      ctx.arc((p + 1) * pw - 6, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 34; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rng.range(12, 70));
    grad.addColorStop(0, `rgba(34,31,23,${rng.range(.06, .24)})`);
    grad.addColorStop(1, 'rgba(28,25,18,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 80, y - 80, 160, 160);
  }
  for (let i = 0; i < 8; i++) {
    ctx.strokeStyle = `rgba(116,68,38,${rng.range(.08, .2)})`;
    ctx.lineWidth = rng.range(3, 9);
    ctx.beginPath();
    ctx.arc(rng.range(0, size), rng.range(0, size), rng.range(6, 22), 0, Math.PI * 2);
    ctx.stroke();
  }
  return canvas;
}

function makeCreamCanvas() {
  const rng = new RNG(612);
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#cbbfa5';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 44; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rng.range(10, 75));
    grad.addColorStop(0, rng.next() < .5 ? 'rgba(245,235,213,.16)' : 'rgba(117,105,83,.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 80, y - 80, 160, 160);
  }
  for (let i = 0; i < 20; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size * .8);
    const len = rng.range(18, 95);
    const grad = ctx.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, `rgba(110,93,65,${rng.range(.05, .16)})`);
    grad.addColorStop(1, 'rgba(110,93,65,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, rng.range(1.5, 5), len);
  }
  const foot = ctx.createLinearGradient(0, size * .82, 0, size);
  foot.addColorStop(0, 'rgba(72,61,43,0)');
  foot.addColorStop(1, 'rgba(72,61,43,.24)');
  ctx.fillStyle = foot;
  ctx.fillRect(0, size * .82, size, size * .18);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = `rgba(126,76,47,${rng.range(.05, .17)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(size * .8, size), rng.range(2, 8), rng.range(4, 18), .2, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function makeRoofCanvas() {
  const rng = new RNG(724);
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#3b2820';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 80; i++) {
    ctx.strokeStyle = `${rng.pick(['#281a14', '#553c2d', '#6a4b38', '#1d1310'])}${alphaHex(rng.range(.1, .45))}`;
    ctx.lineWidth = rng.range(.5, 2.5);
    const y = rng.range(0, size);
    ctx.beginPath();
    for (let x = -10; x < size + 10; x += 22) {
      if (x === -10) ctx.moveTo(x, y + Math.sin(x * .02) * 2); else ctx.lineTo(x, y + Math.sin(x * .02 + i) * 2);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 30; i++) {
    const v = rng.range(20, 60);
    ctx.fillStyle = `rgba(${v},${v * .8},${v * .65},${rng.range(.08, .24)})`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(4, 24), rng.range(1, 4));
  }
  return canvas;
}

function makeRustCanvas() {
  const rng = new RNG(481);
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#7d4530';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 500; i++) {
    const c = rng.pick(['#5b2c1e', '#a15c36', '#3d2a24', '#c07d45', '#6a3f2c']);
    ctx.fillStyle = `${c}${alphaHex(rng.range(.1, .55))}`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(1, 12), rng.range(1, 6), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function makeSmokeTexture() {
  const size = 128;
  const rng = new RNG(207);
  const { canvas, ctx } = makeCanvas(size, size);
  for (let i = 0; i < 9; i++) {
    const x = size * .5 + rng.range(-18, 18);
    const y = size * .5 + rng.range(-18, 18);
    const r = rng.range(24, 48);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(210,205,192,.22)');
    grad.addColorStop(.55, 'rgba(185,180,168,.1)');
    grad.addColorStop(1, 'rgba(170,165,155,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = canvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeGlowTexture() {
  const { canvas, ctx } = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 63);
  grad.addColorStop(0, 'rgba(255,214,151,1)');
  grad.addColorStop(.18, 'rgba(255,178,98,.62)');
  grad.addColorStop(.52, 'rgba(255,132,62,.14)');
  grad.addColorStop(1, 'rgba(255,112,48,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTexture(canvas);
}

function makeTransomCanvas() {
  const size = 512;
  const rng = new RNG(950);
  const { canvas, ctx } = makeCanvas(size, size);
  const k = keelAt(0);
  const s = sheerAt(0);
  const yToCanvas = (y) => (1 - (y - k) / (s - k)) * size;

  ctx.fillStyle = '#3d8588';
  ctx.fillRect(0, 0, size, size);
  const wash = ctx.createLinearGradient(0, 0, 0, size);
  wash.addColorStop(0, 'rgba(220,230,205,.1)');
  wash.addColorStop(.6, 'rgba(0,0,0,0)');
  wash.addColorStop(1, 'rgba(11,30,28,.24)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, size, size);

  const maroonTop = 0;
  const maroonBottom = yToCanvas(bootTopY(0));
  ctx.beginPath();
  ctx.moveTo(0, maroonTop);
  ctx.lineTo(size, maroonTop);
  ctx.lineTo(size, maroonBottom - 9);
  for (let x = size; x >= 0; x -= 16) {
    const v = maroonBottom - 9 + Math.sin(x * .042 + 1.2) * 6 + Math.sin(x * .11) * 3;
    ctx.lineTo(x, v);
  }
  ctx.closePath();
  ctx.fillStyle = '#50252a';
  ctx.fill();

  const bootTopC = yToCanvas(bootTopY(0));
  ctx.beginPath();
  ctx.moveTo(0, bootTopC + 2);
  ctx.lineTo(size, bootTopC + 2);
  ctx.lineTo(size, yToCanvas(bootLineY(0)) - 3);
  for (let x = size; x >= 0; x -= 18) {
    ctx.lineTo(x, yToCanvas(bootLineY(0)) - 4 + Math.sin(x * .05) * 5);
  }
  ctx.closePath();
  ctx.fillStyle = '#d3c7ad';
  ctx.fill();

  for (let i = 0; i < 16; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    ctx.strokeStyle = `rgba(130,79,49,${rng.range(.06, .22)})`;
    ctx.lineWidth = rng.range(1, 3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-3, 3), y + rng.range(10, 50));
    ctx.stroke();
  }
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = `rgba(215,205,185,${rng.range(.02, .12)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(3, 18), rng.range(1, 6), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = canvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createBoatMaterials(baseMats) {
  const bump = makeNoiseBump();
  const teal = canvasTexture(makePaintCanvas('#3d8588', '#2a6063', '#74b0a7', '#7c4c31', 23, .8), { repeat: [1.3, 1.4] });
  const maroon = canvasTexture(makePaintCanvas('#4e252b', '#31161b', '#6a393d', '#7e4b30', 71), { repeat: [1.4, 1.5] });
  const ivory = canvasTexture(makePaintCanvas('#ded4bd', '#b3a88e', '#f0e8d5', '#8a6d4b', 142, .55), { repeat: [1.2, 1.7] });
  const cream = canvasTexture(makeCreamCanvas(), { repeat: [1.1, 1] });
  const roof = canvasTexture(makeRoofCanvas(), { repeat: [1.4, 1.4] });
  const deck = canvasTexture(makeDeckCanvas(), { repeat: [1, 1] });
  const rust = canvasTexture(makeRustCanvas(), { repeat: [2, 2] });
  const transom = makeTransomCanvas();

  const painted = (map, roughness = .66, extra = {}) => new THREE.MeshStandardMaterial({
    map, bumpMap: bump, bumpScale: .012, roughness, metalness: .04, envMapIntensity: .55, ...extra,
  });

  return {
    teal: painted(teal, .62),
    maroon: painted(maroon, .58),
    ivory: painted(ivory, .52),
    cream: painted(cream, .62),
    roof: painted(roof, .78),
    deck: new THREE.MeshStandardMaterial({
      map: deck, bumpMap: bump, bumpScale: .018, roughness: .83, metalness: .02, envMapIntensity: .4,
    }),
    transom: new THREE.MeshStandardMaterial({
      map: transom, bumpMap: bump, bumpScale: .012, roughness: .6, metalness: .04, envMapIntensity: .55,
      side: THREE.DoubleSide,
    }),
    interior: new THREE.MeshStandardMaterial({ color: 0x4b4736, roughness: .86, metalness: .04, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: .74, metalness: .05 }),
    tanRail: new THREE.MeshStandardMaterial({ color: 0x93764f, bumpMap: bump, bumpScale: .008, roughness: .72, metalness: .04 }),
    rustRed: new THREE.MeshStandardMaterial({ map: rust, color: 0xa26048, roughness: .73, metalness: .28 }),
    rustDark: new THREE.MeshStandardMaterial({ map: rust, color: 0x6d5646, roughness: .78, metalness: .25 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x282925, roughness: .55, metalness: .62 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x3b3a34, roughness: .5, metalness: .55 }),
    window: new THREE.MeshPhysicalMaterial({
      color: 0x1b2926,
      roughness: .13,
      metalness: .12,
      transparent: true,
      opacity: .68,
      depthWrite: false,
      envMapIntensity: 1.5,
      clearcoat: 1,
      clearcoatRoughness: .08,
      side: THREE.DoubleSide,
    }),
    windowGlow: new THREE.MeshStandardMaterial({
      color: 0xffb36e,
      emissive: 0xff8f47,
      emissiveIntensity: 1.1,
      roughness: .28,
      transparent: true,
      opacity: .4,
    }),
    lampGlass: new THREE.MeshStandardMaterial({
      color: 0xffc07a,
      emissive: 0xff8c3c,
      emissiveIntensity: 6,
      roughness: .22,
      transparent: true,
      opacity: .86,
      side: THREE.DoubleSide,
    }),
    creamDark: new THREE.MeshStandardMaterial({ color: 0x8f8269, map: cream, roughness: .72 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4c4a3b, roughness: .8, metalness: .08 }),
    redPaint: new THREE.MeshStandardMaterial({ color: 0x6d2b24, roughness: .58, metalness: .15 }),
    base: baseMats,
  };
}

export function createBoat(materials) {
  const mats = materials.boat;
  const M = createBoatMaterials(mats);
  const rng = new RNG(8721);
  const root = new THREE.Group();
  root.name = 'M.V. Mangrove';
  const body = new THREE.Group();
  body.name = 'Boat body';
  root.add(body);

  const hullGeo = makeHullGeometry();
  const hull = new THREE.Mesh(hullGeo, M.teal);
  hull.name = 'Weathered teal trawler hull';
  body.add(hull);

  const maroonBand = new THREE.Mesh(makeHullBandGeometry(
    t => yToH(t, maroonBottomY(t)),
    () => 1,
    { inset: .004, yOffset: .002, steps: 4 },
  ), M.maroon);
  maroonBand.name = 'Maroon topside band';
  body.add(maroonBand);

  const bootBand = new THREE.Mesh(makeHullBandGeometry(
    t => yToH(t, bootLineY(t)),
    t => yToH(t, bootTopY(t)),
    { inset: .006, yOffset: .003, steps: 3 },
  ), M.ivory);
  bootBand.name = 'Wavy ivory boot stripe';
  body.add(bootBand);

  const transom = new THREE.Mesh(makeCapGeometry(0), M.transom);
  transom.name = 'Rounded stern';
  transom.rotation.y = Math.PI;
  transom.position.z = STERN_Z - .003;
  body.add(transom);

  const bowCap = new THREE.Mesh(makeCapGeometry(1), M.transom);
  bowCap.name = 'Flared bow stem plate';
  bowCap.position.z = BOW_Z - .002;
  body.add(bowCap);

  const innerBulwark = new THREE.Mesh(makeHullBandGeometry(
    t => yToH(t, deckYAt(t) - .01),
    () => 1,
    { inset: -.036, yOffset: .012, steps: 3 },
  ), M.interior);
  innerBulwark.name = 'Inner bulwark planking';
  body.add(innerBulwark);

  const deck = new THREE.Mesh(makeDeckGeometry(), M.deck);
  deck.name = 'Weathered work deck';
  deck.receiveShadow = true;
  body.add(deck);

  const sheerPort = [];
  const sheerStar = [];
  for (let i = 0; i <= 58; i++) {
    const t = 0.006 + (i / 58) * .988;
    const z = STERN_Z + t * LENGTH;
    const top = sheerAt(t);
    const x = hullHalfWidth(t, 1);
    sheerPort.push(new THREE.Vector3(-x - .008, top + .006, z));
    sheerStar.push(new THREE.Vector3(x + .008, top + .006, z));
  }
  const sheerCapPort = tube(sheerPort, .044, M.tanRail, 7, 78);
  const sheerCapStar = tube(sheerStar, .044, M.tanRail, 7, 78);
  sheerCapPort.name = 'Port tan gunwale';
  sheerCapStar.name = 'Starboard tan gunwale';
  body.add(sheerCapPort, sheerCapStar);

  const sternW = hullHalfWidth(0, 1) + .008;
  body.add(tube([
    new THREE.Vector3(-sternW, sheerAt(0) + .006, STERN_Z + .006),
    new THREE.Vector3(0, sheerAt(0) + .045, STERN_Z + .012),
    new THREE.Vector3(sternW, sheerAt(0) + .006, STERN_Z + .006),
  ], .042, M.tanRail, 7, 16));

  const bowW = hullHalfWidth(1, 1) + .006;
  body.add(tube([
    new THREE.Vector3(-bowW - .01, sheerAt(1) + .002, BOW_Z - .06),
    new THREE.Vector3(0, sheerAt(1) + .04, BOW_Z + .01),
    new THREE.Vector3(bowW + .01, sheerAt(1) + .002, BOW_Z - .06),
  ], .04, M.tanRail, 7, 14));

  addRounded(body, 1.78, .12, 2.02, .03, M.olive, 0, .842, CABIN_CZ);
  addRounded(body, 1.7, .035, 1.94, .012, M.tanRail, 0, .9, CABIN_CZ);

  const frontWindows = [
    { x: -.5, y: 1.1, w: .36, h: .38, r: .03 },
    { x: 0, y: 1.1, w: .36, h: .38, r: .03 },
    { x: .5, y: 1.1, w: .36, h: .38, r: .03 },
  ];
  const doorHole = { x: 0, y: .68, w: .58, h: 1.26, r: .05 };
  const rearWindows = [
    { x: -.57, y: 1.1, w: .22, h: .34, r: .025 },
    { x: .57, y: 1.1, w: .22, h: .34, r: .025 },
  ];
  const sideWindows = [{ x: 0, y: 1.1, w: 1.12, h: .38, r: .05 }];

  const frontGroup = new THREE.Group();
  frontGroup.position.set(0, CABIN_BASE, CABIN_FRONT - .03);
  const frontWall = new THREE.Mesh(makeWallGeometry(1.64, CABIN_TOP - CABIN_BASE, .06, frontWindows), M.cream);
  frontWall.castShadow = true;
  frontWall.receiveShadow = true;
  frontGroup.add(frontWall);
  body.add(frontGroup);

  const backGroup = new THREE.Group();
  backGroup.position.set(0, CABIN_BASE, CABIN_BACK + .03);
  const backWall = new THREE.Mesh(makeWallGeometry(1.64, CABIN_TOP - CABIN_BASE, .06, [doorHole, ...rearWindows]), M.cream);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  backGroup.add(backWall);
  body.add(backGroup);

  const sideGroupPort = new THREE.Group();
  sideGroupPort.position.set(-.79, CABIN_BASE, CABIN_CZ);
  sideGroupPort.rotation.y = -Math.PI / 2;
  sideGroupPort.add(new THREE.Mesh(makeWallGeometry(CABIN_FRONT - CABIN_BACK, CABIN_TOP - CABIN_BASE, .06, sideWindows), M.cream));
  body.add(sideGroupPort);

  const sideGroupStar = new THREE.Group();
  sideGroupStar.position.set(.79, CABIN_BASE, CABIN_CZ);
  sideGroupStar.rotation.y = Math.PI / 2;
  sideGroupStar.add(new THREE.Mesh(makeWallGeometry(CABIN_FRONT - CABIN_BACK, CABIN_TOP - CABIN_BASE, .06, sideWindows), M.cream));
  body.add(sideGroupStar);

  for (const group of [frontGroup, backGroup, sideGroupPort, sideGroupStar]) {
    group.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
  }

  function addWindow(group, hole, zFace, aftFacing = false) {
    const sign = aftFacing ? -1 : 1;
    const pane = new THREE.Mesh(makeRoundedPlane(hole.w + .012, hole.h + .012, hole.r), M.window);
    pane.position.set(hole.x, hole.y, sign * (zFace - .03));
    pane.castShadow = false;
    pane.receiveShadow = false;
    group.add(pane);
    const frame = new THREE.Mesh(makeFrameGeometry(hole.w + .06, hole.h + .06, hole.r + .025, .024, .013), M.trim);
    frame.position.set(hole.x, hole.y, sign * (zFace - .008));
    frame.castShadow = true;
    group.add(frame);
  }

  for (const hole of frontWindows) addWindow(frontGroup, hole, .042);
  for (const hole of rearWindows) addWindow(backGroup, hole, .042, true);
  for (const hole of sideWindows) addWindow(sideGroupPort, hole, .042);
  for (const hole of sideWindows) addWindow(sideGroupStar, hole, .042);

  const doorFrame = new THREE.Mesh(makeFrameGeometry(doorHole.w + .1, doorHole.h + .1, .06, .035, .015), M.trim);
  doorFrame.position.set(doorHole.x, doorHole.y, -.05);
  backGroup.add(doorFrame);
  addRounded(body, .82, .075, .3, .02, M.tanRail, 0, .885, CABIN_BACK - .11);
  addBox(body, 1.05, .032, .05, M.trim, 0, 1.76, CABIN_FRONT + .012);
  addBox(body, .05, .032, 1.88, M.trim, .828, 1.76, CABIN_CZ);
  addBox(body, .05, .032, 1.88, M.trim, -.828, 1.76, CABIN_CZ);

  for (const sx of [-1, 1]) {
    for (const sz of [CABIN_FRONT - .015, CABIN_BACK + .015]) {
      addRounded(body, .062, 1.4, .075, .014, M.trim, sx * .802, 1.61, sz);
    }
  }
  addBox(body, 1.66, .055, .06, M.trim, 0, 2.29, CABIN_FRONT - .005);
  addBox(body, 1.66, .055, .06, M.trim, 0, 2.29, CABIN_BACK + .005);
  addBox(body, .06, .055, 1.86, M.trim, .815, 2.29, CABIN_CZ);
  addBox(body, .06, .055, 1.86, M.trim, -.815, 2.29, CABIN_CZ);

  const roofMesh = new THREE.Mesh(makeRoofGeometry(), M.roof);
  roofMesh.position.set(0, CABIN_TOP + .012, CABIN_CZ);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  body.add(roofMesh);
  addBox(body, 1.7, .055, .115, M.trim, 0, 2.275, CABIN_FRONT + .055, .07, 0, 0);
  addRounded(body, 1.58, .03, 1.62, .01, M.trim, 0, ROOF_TOP - .005, CABIN_CZ);
  for (let i = 0; i < 3; i++) {
    addBox(body, 1.84, .022, .055, M.trim, 0, ROOF_TOP - .006, CABIN_CZ - .55 + i * .55);
  }
  addCylinder(body, .09, .1, .035, mats.brass, -.58, ROOF_TOP + .02, CABIN_CZ - .55, 14);
  addCylinder(body, .028, .04, .5, mats.brass, -.58, ROOF_TOP + .27, CABIN_CZ - .55, 8);
  const roofLamp = new THREE.Mesh(new THREE.SphereGeometry(.052, 12, 8), M.windowGlow);
  roofLamp.position.set(-.58, ROOF_TOP + .53, CABIN_CZ - .55);
  body.add(roofLamp);

  addCylinder(body, .05, .095, .22, mats.brass, -.5, ROOF_TOP + .11, CABIN_CZ + .52, 12, Math.PI / 2, 0, 0);
  addBox(body, .07, .12, .08, M.darkMetal, -.5, ROOF_TOP + .025, CABIN_CZ + .52);

  const stack = addRounded(body, .2, .56, .22, .032, M.darkMetal, .42, ROOF_TOP + .29, CABIN_CZ + .12);
  stack.name = 'Sooty exhaust stack';
  addRounded(body, .27, .035, .29, .012, M.darkMetal, .42, ROOF_TOP + .58, CABIN_CZ + .12);
  addBox(body, .23, .035, .25, M.trim, .42, ROOF_TOP + .6, CABIN_CZ + .12);
  addRounded(body, .26, .05, .28, .015, M.rustDark, .42, ROOF_TOP + .075, CABIN_CZ + .12);
  addCylinder(body, .012, .016, .3, mats.brass, .42, ROOF_TOP + .49, CABIN_CZ - .03, 6);

  const cabinFloor = addBox(body, 1.53, .035, 1.7, mats.teak, 0, CABIN_BASE + .01, CABIN_CZ);
  cabinFloor.receiveShadow = true;
  addBox(body, 1.52, .025, 1.7, M.trim, 0, CABIN_TOP - .015, CABIN_CZ);
  addBox(body, .09, .1, .09, M.darkMetal, .3, CABIN_TOP - .08, CABIN_CZ + .15);
  addCylinder(body, .05, .07, .08, mats.brass, .3, CABIN_TOP - .11, CABIN_CZ + .15, 10);
  const cabinBulb = new THREE.Mesh(new THREE.SphereGeometry(.05, 12, 8), M.windowGlow);
  cabinBulb.position.set(.3, CABIN_TOP - .155, CABIN_CZ + .15);
  body.add(cabinBulb);
  const cabinLight = new THREE.PointLight(0xffb16b, 1.4, 3.4, 2);
  cabinLight.position.set(.3, CABIN_TOP - .2, CABIN_CZ + .15);
  body.add(cabinLight);

  const consoleBase = addRounded(body, .98, .43, .42, .045, M.olive, -.12, CABIN_BASE + .23, 1.14);
  consoleBase.name = 'Helm console';
  addRounded(body, 1.02, .065, .44, .025, M.trim, -.12, CABIN_BASE + .48, 1.12, -.16, 0, 0);
  addRounded(body, .8, .16, .03, .018, M.darkMetal, -.1, CABIN_BASE + .34, .925);
  for (const gx of [-.28, -.03]) {
    const gauge = new THREE.Mesh(new THREE.CircleGeometry(.062, 22), mats.gauge);
    gauge.position.set(gx, CABIN_BASE + .35, .908);
    gauge.rotation.y = Math.PI;
    body.add(gauge);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(.066, .007, 5, 20), mats.brass);
    bezel.position.set(gx, CABIN_BASE + .35, .903);
    body.add(bezel);
  }
  addRounded(body, .22, .055, .16, .012, mats.teak, .18, CABIN_BASE + .49, 1.0, -.16, 0, 0);
  addCylinder(body, .055, .07, .07, mats.brass, .18, CABIN_BASE + .54, 1.0, 14);
  const compassDome = new THREE.Mesh(new THREE.SphereGeometry(.06, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.glassDark);
  compassDome.position.set(.18, CABIN_BASE + .575, 1.0);
  body.add(compassDome);

  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(-.22, CABIN_BASE + .7, .92);
  wheelPivot.rotation.x = -.14;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(.265, .024, 8, 36), M.trim);
  wheelRim.castShadow = true;
  wheelPivot.add(wheelRim);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    wheelPivot.add(addBox(wheelPivot, .022, .235, .017, mats.brass,
      Math.cos(a) * .12, Math.sin(a) * .12, 0, 0, 0, a - Math.PI / 2));
    addCylinder(wheelPivot, .017, .017, .055, mats.brass,
      Math.cos(a) * .26, Math.sin(a) * .26, .008, 7, Math.PI / 2, 0, 0);
  }
  addCylinder(wheelPivot, .055, .055, .06, mats.brass, 0, 0, -.01, 14, Math.PI / 2, 0, 0);
  body.add(wheelPivot);
  body.add(tube([
    new THREE.Vector3(-.22, CABIN_BASE + .49, 1.16),
    new THREE.Vector3(-.22, CABIN_BASE + .62, 1.06),
    new THREE.Vector3(-.22, CABIN_BASE + .7, .96),
  ], .028, M.darkMetal, 7, 12));

  addBox(body, .17, .05, .2, M.darkMetal, .32, CABIN_BASE + .48, 1.0);
  const throttlePivot = new THREE.Group();
  throttlePivot.position.set(.32, CABIN_BASE + .51, 1.0);
  throttlePivot.add(addCylinder(throttlePivot, .016, .022, .3, M.darkMetal, 0, .15, 0, 8));
  const throttleKnob = new THREE.Mesh(new THREE.SphereGeometry(.048, 12, 8), mats.rubber);
  throttleKnob.position.set(0, .3, 0);
  throttleKnob.castShadow = true;
  throttlePivot.add(throttleKnob);
  body.add(throttlePivot);

  addCylinder(body, .035, .05, .34, M.darkMetal, .47, CABIN_BASE + .45, .92, 8);
  addRounded(body, .28, .06, .26, .025, mats.cushion, .47, CABIN_BASE + .64, .92);
  addRounded(body, .26, .34, .07, .025, mats.cushion, .47, CABIN_BASE + .82, .79, .12, 0, 0);

  const helmChair = new THREE.Group();
  helmChair.position.set(.32, CABIN_BASE, .55);
  addCylinder(helmChair, .11, .16, .36, M.darkMetal, 0, .18, 0, 12);
  addRounded(helmChair, .44, .09, .4, .04, M.trim, 0, .4, 0);
  addRounded(helmChair, .4, .08, .36, .035, mats.cushion, 0, .48, .01);
  addRounded(helmChair, .4, .32, .07, .025, mats.cushion, 0, .69, -.17, -.12, 0, 0);
  body.add(helmChair);

  const smokeTex = makeSmokeTexture();
  const smokeGroup = new THREE.Group();
  smokeGroup.position.set(.42, ROOF_TOP + .63, CABIN_CZ + .12);
  body.add(smokeGroup);
  const smokePuffs = [];
  for (let i = 0; i < 7; i++) {
    const material = new THREE.SpriteMaterial({
      map: smokeTex,
      color: 0x8d8477,
      transparent: true,
      opacity: .16,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(0, .04, 0);
    sprite.scale.set(.22, .22, 1);
    smokeGroup.add(sprite);
    smokePuffs.push({ sprite, phase: i / 7 });
  }

  const mastGroup = new THREE.Group();
  const mastT = zToT(2.2);
  mastGroup.position.set(0, deckYAt(mastT) + .03, 2.2);
  mastGroup.name = 'Mast and rigging';
  const mast = addCylinder(mastGroup, .035, .055, 3.18, M.trim, 0, 1.59, 0, 9);
  mast.name = 'Trawler mast';
  for (const y of [.16, 1.1, 2.1, 2.7]) {
    addCylinder(mastGroup, .061, .061, .035, M.darkMetal, 0, y, 0, 9);
  }
  addCylinder(mastGroup, .085, .1, .075, M.darkMetal, 0, .04, 0, 10);
  addBox(mastGroup, 1.08, .04, .042, M.trim, 0, 2.72, 0);
  addBox(mastGroup, .07, .055, .065, M.darkMetal, -.53, 2.72, 0);
  addBox(mastGroup, .07, .055, .065, M.darkMetal, .53, 2.72, 0);
  addBox(mastGroup, .035, .5, .035, M.trim, -.35, 2.9, 0, 0, 0, -.05);
  addBox(mastGroup, .035, .5, .035, M.trim, .35, 2.9, 0, 0, 0, .05);
  addCylinder(mastGroup, .008, .012, .36, M.darkMetal, 0, 3.32, 0, 5);
  const mastLamp = new THREE.Mesh(new THREE.SphereGeometry(.04, 10, 8), M.windowGlow);
  mastLamp.position.set(0, 3.12, 0);
  mastGroup.add(mastLamp);
  body.add(mastGroup);

  const rigMat = new THREE.LineBasicMaterial({ color: 0x26251f, transparent: true, opacity: .68 });
  const topY = mastGroup.position.y + 3.06;
  const rig = lineSegments([
    new THREE.Vector3(0, topY, 2.2), new THREE.Vector3(0, sheerAt(1) + .05, BOW_Z - .35),
    new THREE.Vector3(0, topY, 2.2), new THREE.Vector3(-.78, CABIN_TOP + .02, CABIN_FRONT - .15),
    new THREE.Vector3(0, topY, 2.2), new THREE.Vector3(.78, CABIN_TOP + .02, CABIN_FRONT - .15),
    new THREE.Vector3(-.5, mastGroup.position.y + 2.7, 2.2), new THREE.Vector3(-.92, sheerAt(zToT(-2.7)) + .02, -2.7),
    new THREE.Vector3(.5, mastGroup.position.y + 2.7, 2.2), new THREE.Vector3(.92, sheerAt(zToT(-2.7)) + .02, -2.7),
  ], rigMat);
  body.add(rig);

  const flagW = .78;
  const flagPositions = [.78, .26, 10, 3];
  const flagVerts = [];
  const flagUVs = [];
  const flagIndices = [];
  for (let iy = 0; iy <= flagPositions[3]; iy++) {
    const fv = iy / flagPositions[3];
    for (let ix = 0; ix <= flagPositions[2]; ix++) {
      const fu = ix / flagPositions[2];
      const taper = 1 - fu * .8;
      flagVerts.push(fu * flagW, (fv - .5) * flagPositions[1] * taper, 0);
      flagUVs.push(fu, fv);
    }
  }
  for (let iy = 0; iy < flagPositions[3]; iy++) {
    for (let ix = 0; ix < flagPositions[2]; ix++) {
      const a = iy * (flagPositions[2] + 1) + ix;
      const b = a + 1;
      const c = (iy + 1) * (flagPositions[2] + 1) + ix;
      const d = c + 1;
      flagIndices.push(a, c, b, b, c, d);
    }
  }
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute(flagVerts, 3));
  flagGeo.setAttribute('uv', new THREE.Float32BufferAttribute(flagUVs, 2));
  flagGeo.setIndex(flagIndices);
  flagGeo.computeVertexNormals();
  const flag = new THREE.Mesh(flagGeo, mats.flag);
  flag.position.set(0, mastGroup.position.y + 2.94, 2.2);
  flag.rotation.y = Math.PI / 2;
  flag.castShadow = true;
  body.add(flag);
  const flagBase = new Float32Array(flagVerts);

  function deckAt(z) {
    const t = zToT(z);
    return deckYAt(t);
  }

  function addStrut(a, b, radius, material, segments = 7) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, len, segments), material);
    mesh.position.copy(a).add(b).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    body.add(mesh);
    return mesh;
  }

  const apexY = 2.62;
  const foreFootZ = -1.62;
  const aftFootZ = -3.38;
  const gantryFore = [];
  const gantryAft = [];
  const gantryApex = [];
  for (const side of [-1, 1]) {
    const fore = new THREE.Vector3(side * .71, deckAt(foreFootZ) + .02, foreFootZ);
    const aft = new THREE.Vector3(side * .53, deckAt(aftFootZ) + .02, aftFootZ);
    const apex = new THREE.Vector3(side * .5, apexY, -3.02);
    gantryFore.push(fore);
    gantryAft.push(aft);
    gantryApex.push(apex);
    addRounded(body, .2, .035, .22, .015, M.rustDark, fore.x, fore.y + .01, fore.z);
    addRounded(body, .2, .035, .22, .015, M.rustDark, aft.x, aft.y + .01, aft.z);
    addStrut(fore, apex, .052, M.rustRed, 8);
    addStrut(aft, apex, .052, M.rustRed, 8);
    addStrut(fore, aft, .024, M.rustDark, 6);
    const braceA = fore.clone().lerp(apex, .52);
    const braceB = aft.clone().lerp(apex, .52);
    addStrut(braceA, braceB, .024, M.rustRed, 6);
    addCylinder(body, .065, .065, .12, M.rustDark, fore.x, fore.y + .06, fore.z, 8);
    addCylinder(body, .065, .065, .12, M.rustDark, aft.x, aft.y + .06, aft.z, 8);
  }
  addStrut(gantryApex[0], gantryApex[1], .05, M.rustRed, 8);
  const midPort = gantryFore[0].clone().lerp(gantryApex[0], .52);
  const midStar = gantryFore[1].clone().lerp(gantryApex[1], .52);
  addStrut(midPort, midStar, .038, M.rustRed, 7);
  addStrut(
    new THREE.Vector3(-.61, deckAt(-2.5), -2.5),
    new THREE.Vector3(.61, deckAt(-2.5), -2.5),
    .032, M.rustDark, 7,
  );
  for (const side of [-1, 1]) {
    const top = new THREE.Vector3(side * .22, apexY - .07, -3.02);
    addCylinder(body, .07, .07, .06, M.rustDark, top.x, top.y, top.z, 10, 0, 0, Math.PI / 2);
    addCylinder(body, .025, .025, .16, M.rustDark, top.x, top.y - .1, top.z, 6);
  }

  const winchZ = -1.98;
  const winchY = deckAt(winchZ) + .045;
  addRounded(body, .88, .08, .46, .02, M.rustDark, 0, winchY, winchZ);
  for (const sx of [-1, 1]) {
    addRounded(body, .055, .36, .36, .018, M.rustRed, sx * .32, winchY + .19, winchZ);
    addCylinder(body, .058, .058, .06, mats.steel, sx * .4, winchY + .2, winchZ, 10, 0, 0, Math.PI / 2);
  }
  const winchDrum = addCylinder(body, .15, .15, .52, M.rustRed, 0, winchY + .2, winchZ, 16, 0, 0, Math.PI / 2);
  winchDrum.name = 'Trawl winch drum';
  for (const x of [-.13, 0, .13]) {
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(.154, .012, 5, 18), M.cable);
    wrap.rotation.y = Math.PI / 2;
    wrap.position.set(x, winchY + .2, winchZ);
    body.add(wrap);
  }
  addBox(body, .05, .05, .32, mats.steel, .4, winchY + .2, winchZ - .1);
  addBox(body, .05, .2, .05, mats.steel, .4, winchY + .3, winchZ - .26);
  addCylinder(body, .035, .035, .17, mats.rubber, .4, winchY + .4, winchZ - .26, 8, Math.PI / 2, 0, 0);

  const cableA = [
    new THREE.Vector3(-.13, winchY + .23, winchZ),
    new THREE.Vector3(-.22, apexY - .12, -3.0),
    new THREE.Vector3(-.22, .98, -3.66),
  ];
  const cableB = [
    new THREE.Vector3(.13, winchY + .23, winchZ),
    new THREE.Vector3(.22, apexY - .12, -3.0),
    new THREE.Vector3(.22, .98, -3.66),
  ];
  body.add(tube(cableA, .011, M.cable, 4, 20));
  body.add(tube(cableB, .011, M.cable, 4, 20));

  const sternRoller = addCylinder(body, .075, .075, .98, M.darkMetal, 0, .91, -3.7, 12, 0, 0, Math.PI / 2);
  sternRoller.name = 'Stern roller';
  for (const sx of [-1, 1]) {
    addBox(body, .055, .18, .16, M.rustDark, sx * .42, .87, -3.7);
  }
  addRounded(body, .9, .06, .14, .015, M.rustDark, 0, .97, -3.76);

  const netRoll = addCylinder(body, .16, .19, .72, M.olive, -.18, deckAt(-3.1) + .2, -3.14, 10, 0, 0, Math.PI / 2);
  netRoll.name = 'Trawl net bundle';
  for (const x of [-.42, -.05, .18]) {
    const tie = new THREE.Mesh(new THREE.TorusGeometry(.17, .014, 5, 14), mats.ropeDark);
    tie.rotation.y = Math.PI / 2;
    tie.position.set(x, deckAt(-3.1) + .2, -3.14);
    body.add(tie);
  }
  for (let i = 0; i < 3; i++) {
    addCylinder(body, .045, .045, .08, M.olive, -.4 + i * .18, deckAt(-3.1) + .37, -3.14 + (i - 1) * .08, 8);
  }

  const hatchZ = -1.08;
  addRounded(body, 1.02, .055, .7, .025, M.tanRail, -.04, deckAt(hatchZ) + .035, hatchZ);
  addBox(body, 1.08, .04, .055, M.trim, -.04, deckAt(hatchZ) + .055, hatchZ - .36);
  addBox(body, 1.08, .04, .055, M.trim, -.04, deckAt(hatchZ) + .055, hatchZ + .36);
  for (let i = 0; i < 5; i++) {
    addBox(body, .88, .012, .035, M.trim, -.04, deckAt(hatchZ) + .066, hatchZ - .25 + i * .125);
  }

  function addCrate(x, z, w, h, d, ry) {
    const group = new THREE.Group();
    group.position.set(x, deckAt(z) + .015, z);
    group.rotation.y = ry;
    body.add(group);
    addRounded(group, w, h, d, .018, M.tanRail, 0, h * .5, 0);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const yy = .055 + i * (h - .1) / 3;
        addBox(group, w + .012, (h - .07) / 5.5, .014, M.trim, 0, yy, side * (d * .5 + .004));
        addBox(group, .014, (h - .07) / 5.5, d + .012, M.trim, side * (w * .5 + .004), yy, 0);
      }
      addBox(group, .035, h + .015, .035, M.trim, side * (w * .5 - .025), h * .5, d * .5 - .025);
      addBox(group, .035, h + .015, .035, M.trim, side * (w * .5 - .025), h * .5, -d * .5 + .025);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(.075, .011, 5, 12, Math.PI), mats.ropeDark);
      handle.position.set(side * (w * .5 + .02), h * .68, 0);
      handle.rotation.y = Math.PI / 2;
      handle.rotation.z = Math.PI / 2;
      group.add(handle);
    }
    addBox(group, w * .82, .012, d * .7, M.trim, 0, h + .006, 0);
    group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return group;
  }
  addCrate(-.62, -2.66, .58, .42, .44, .09);
  addCrate(-.6, -2.64, .38, .28, .31, .24).position.y += .42;

  function addJerryCan(x, z, material, ry) {
    const y = deckAt(z) + .015;
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;
    body.add(group);
    addRounded(group, .27, .36, .17, .035, material, 0, .18, 0);
    addRounded(group, .2, .018, .11, .008, M.trim, 0, .365, 0);
    addBox(group, .1, .045, .05, M.trim, .09, .385, 0);
    addCylinder(group, .028, .028, .05, M.darkMetal, -.085, .39, 0, 8);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(.075, .012, 5, 12, Math.PI), M.darkMetal);
    handle.position.set(.02, .39, 0);
    handle.rotation.z = Math.PI;
    group.add(handle);
    group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }
  addJerryCan(.62, -.93, M.redPaint, .2);
  addJerryCan(.68, -1.2, M.olive, -.4);
  addJerryCan(.7, -.62, M.redPaint, -.15);

  addCylinder(body, .11, .085, .27, M.darkMetal, -.62, deckAt(-.68) + .135, -.68, 12);
  const bucketHandle = new THREE.Mesh(new THREE.TorusGeometry(.1, .009, 5, 14, Math.PI), M.cable);
  bucketHandle.position.set(-.62, deckAt(-.68) + .31, -.68);
  bucketHandle.rotation.y = Math.PI / 2;
  bucketHandle.rotation.z = Math.PI;
  body.add(bucketHandle);

  function makeRopeCoil(cx, cz, radius, loops, lift) {
    const pts = [];
    const count = 90;
    for (let i = 0; i <= count; i++) {
      const f = i / count;
      const a = f * Math.PI * 2 * loops;
      const r = radius * (1 - f * .12);
      pts.push(new THREE.Vector3(
        cx + Math.cos(a) * r,
        deckAt(cz) + .035 + f * lift + Math.sin(a * 2.3) * .008,
        cz + Math.sin(a) * r,
      ));
    }
    return tube(pts, .012, mats.rope, 5, 100);
  }
  body.add(makeRopeCoil(.38, -2.5, .16, 3.5, .035));
  body.add(makeRopeCoil(-.18, -.58, .13, 3, .03));

  function addCleat(x, y, z, ry = 0) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = ry;
    body.add(group);
    addBox(group, .24, .032, .06, M.darkMetal, 0, .055, 0);
    for (const side of [-1, 1]) {
      addCylinder(group, .027, .034, .095, M.darkMetal, side * .08, .026, 0, 7);
    }
  }
  addCleat(-.27, deckAt(3.22) + .01, 3.22, .1);
  addCleat(.27, deckAt(3.22) + .01, 3.22, -.1);
  addCleat(-.36, sheerAt(0) + .015, -3.72);
  addCleat(.12, sheerAt(0) + .015, -3.75);

  for (const side of [-1, 1]) {
    for (const z of [-2.9, -1.3, .2]) {
      const t = zToT(z);
      const x = side * (hullHalfWidth(t, 1) - .035);
      const y = sheerAt(t) + .15;
      addCylinder(body, .03, .038, .33, M.darkMetal, x, y, z, 7);
      addCylinder(body, .045, .045, .028, mats.brass, x, y + .17, z, 8);
    }
  }

  const anchorGroup = new THREE.Group();
  anchorGroup.position.set(-.2, deckAt(3.1), 3.1);
  anchorGroup.rotation.y = -.16;
  body.add(anchorGroup);
  addBox(anchorGroup, .06, .055, .62, M.rustDark, 0, .04, 0);
  addBox(anchorGroup, .42, .045, .07, M.rustDark, 0, .04, .18);
  for (const side of [-1, 1]) {
    const fluke = addBox(anchorGroup, .26, .04, .075, M.rustDark, side * .17, .04, .05, 0, side * .6, 0);
    fluke.geometry.translate(side * .09, 0, 0);
  }
  const anchorRing = new THREE.Mesh(new THREE.TorusGeometry(.065, .011, 5, 14), M.rustDark);
  anchorRing.position.set(0, .05, .35);
  anchorGroup.add(anchorRing);

  addRounded(body, .35, .14, .3, .04, M.rustDark, .34, deckAt(2.78) + .07, 2.78);
  addCylinder(body, .1, .1, .27, M.rustRed, .34, deckAt(2.78) + .2, 2.78, 12, 0, 0, Math.PI / 2);
  addBox(body, .05, .05, .27, mats.steel, .47, deckAt(2.78) + .2, 2.68);
  addCylinder(body, .035, .035, .16, mats.rubber, .47, deckAt(2.78) + .2, 2.55, 7, Math.PI / 2, 0, 0);

  const stemRoller = addCylinder(body, .055, .055, .2, M.rustDark, 0, sheerAt(1) - .08, 3.8, 10, 0, 0, Math.PI / 2);
  stemRoller.name = 'Bow roller';
  const chainPts = [];
  for (let i = 0; i <= 10; i++) {
    const f = i / 10;
    chainPts.push(new THREE.Vector3(lerp(-.08, .02, f), lerp(deckAt(3.1) + .09, sheerAt(1) - .07, f) + Math.sin(f * Math.PI) * .09, lerp(3.42, 3.8, f)));
  }
  body.add(tube(chainPts, .014, M.rustDark, 4, 22));

  for (const [side, material] of [[-1, mats.greenLight], [1, mats.redLight]]) {
    const t = zToT(1.72);
    const x = side * (hullHalfWidth(t, 1) - .06);
    const y = sheerAt(t) + .13;
    addCylinder(body, .045, .055, .18, M.trim, x, y, 1.72, 8);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(.042, 10, 8), material);
    lens.position.set(x, y + .12, 1.72);
    lens.scale.set(.7, 1, 1);
    body.add(lens);
  }

  const fenderGroups = [];
  const fenderDefs = [
    [-1, -1.1, 0], [-1, -2.0, .04], [-1, -2.9, -.03],
    [1, -.88, .02], [1, -1.72, -.02], [1, -2.54, .05], [1, -3.28, 0],
  ];
  for (const [side, z, extraYaw] of fenderDefs) {
    const t = zToT(z);
    const group = new THREE.Group();
    group.position.set(side * (hullHalfWidth(t, 1) + .045), sheerAt(t) - .015, z);
    group.position.y += extraYaw * .3;
    body.add(group);
    addCylinder(group, .011, .011, .28, mats.ropeDark, side * .035, -.14, .01, 5, 0, 0, side * -.06);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(.19, .072, 10, 22), mats.rubber);
    tire.position.set(side * .085, -.37, 0);
    tire.rotation.y = Math.PI / 2;
    tire.scale.set(1, 1, .92);
    tire.castShadow = true;
    tire.receiveShadow = true;
    group.add(tire);
    const knot = new THREE.Mesh(new THREE.TorusGeometry(.04, .012, 5, 10), mats.ropeDark);
    knot.position.set(side * .085, -.155, 0);
    knot.rotation.y = Math.PI / 2;
    group.add(knot);
    group.rotation.y = extraYaw;
    group.userData.baseYaw = extraYaw;
    fenderGroups.push(group);
  }

  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(.38, sheerAt(0) + .01, -3.74);
  lanternGroup.name = 'Stern lantern';
  body.add(lanternGroup);
  addBox(lanternGroup, .13, .05, .13, M.rustDark, 0, .01, 0);
  addCylinder(lanternGroup, .023, .03, .46, M.darkMetal, 0, .25, 0, 7);
  const lampSwing = new THREE.Group();
  lampSwing.position.set(0, .44, 0);
  lanternGroup.add(lampSwing);
  addCylinder(lampSwing, .07, .085, .035, mats.brass, 0, .055, 0, 12);
  const lanternGlow = new THREE.Mesh(new THREE.CylinderGeometry(.065, .072, .17, 12, 1, true), M.lampGlass);
  lanternGlow.position.y = .16;
  lampSwing.add(lanternGlow);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2;
    addBox(lampSwing, .012, .19, .012, mats.brass, Math.cos(a) * .073, .16, Math.sin(a) * .073);
  }
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(.11, .09, 12), mats.brass);
  lanternCap.position.y = .29;
  lampSwing.add(lanternCap);
  const lanternHandle = new THREE.Mesh(new THREE.TorusGeometry(.05, .008, 5, 14, Math.PI), mats.brass);
  lanternHandle.position.y = .35;
  lampSwing.add(lanternHandle);
  const lanternLight = new THREE.PointLight(0xffa25d, 4.6, 7, 2);
  lanternLight.position.set(0, .14, 0);
  lampSwing.add(lanternLight);
  const lanternSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(), color: 0xffbd7c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .8,
  }));
  lanternSprite.scale.set(1.35, 1.35, 1);
  lanternSprite.position.y = .15;
  lampSwing.add(lanternSprite);

  const ladderX = [-.4, -.1];
  for (const x of ladderX) {
    addStrut(new THREE.Vector3(x, .08, -3.885), new THREE.Vector3(x, .99, -3.885), .018, M.rustDark, 5);
    addStrut(new THREE.Vector3(x, .82, -3.885), new THREE.Vector3(x, .82, -3.842), .014, M.rustDark, 5);
  }
  for (let i = 0; i < 4; i++) {
    const y = .2 + i * .22;
    addStrut(new THREE.Vector3(ladderX[0], y, -3.885), new THREE.Vector3(ladderX[1], y, -3.885), .015, M.rustDark, 5);
  }

  const propGroup = new THREE.Group();
  propGroup.position.set(0, -.52, -3.42);
  propGroup.name = 'Propeller';
  const propHub = addCylinder(propGroup, .052, .062, .18, mats.bronze, 0, 0, 0, 12, Math.PI / 2, 0, 0);
  propHub.castShadow = true;
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.SphereGeometry(.15, 8, 6), mats.bronze);
    blade.scale.set(.26, .9, .45);
    blade.position.set(Math.cos(a) * .13, Math.sin(a) * .13, -.045);
    blade.rotation.z = a - Math.PI / 2;
    blade.rotation.y = .32;
    blade.castShadow = true;
    propGroup.add(blade);
  }
  body.add(propGroup);
  addStrut(new THREE.Vector3(0, -.27, -3.08), new THREE.Vector3(0, -.46, -3.38), .025, M.darkMetal, 6);
  addStrut(new THREE.Vector3(0, -.31, -3.15), new THREE.Vector3(0, -.46, -3.42), .018, M.darkMetal, 5);

  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, -.15, -3.72);
  rudderPivot.name = 'Rudder';
  const rudderBlade = addRounded(rudderPivot, .045, .6, .34, .012, mats.bronze, 0, -.3, 0);
  rudderBlade.castShadow = true;
  addCylinder(rudderPivot, .045, .045, .5, mats.bronze, 0, -.1, 0, 8);
  body.add(rudderPivot);
  addRounded(body, .075, .26, .98, .03, M.maroon, 0, -.36, -3.05);

  body.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  body.traverse(o => {
    if (o.isMesh && o.material && o.material.transparent) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  hull.castShadow = true;
  deck.receiveShadow = true;

  const state = {
    wheelAngle: 0,
    throttleAngle: 0,
    propAngle: 0,
    lanternPhase: rng.range(0, 6),
  };

  const boat = {
    root,
    body,
    hull,
    mast,
    wheel: wheelPivot,
    throttle: throttlePivot,
    lantern: lanternGroup,
    lanternLight,
    lanternGlow,
    prop: propGroup,
    rudder: rudderPivot,
    flag,
    flagGeo,
    flagBase,
    fenders: fenderGroups,
    dimensions: { length: LENGTH, beam: MAX_BEAM, draft: .55, waterline: 0 },
    updateVisual(dt, time, physics) {
      dt = clamp(dt ?? 0, 0, .1);
      time = time ?? 0;
      const steer = physics?.steer ?? 0;
      const throttle = physics?.throttle ?? 0;
      const speed = physics?.speed ?? 0;

      state.wheelAngle = damp(state.wheelAngle, -steer * 1.9, 8, dt);
      state.throttleAngle = damp(state.throttleAngle, -.22 - throttle * .62, 6, dt);
      wheelPivot.rotation.z = state.wheelAngle;
      throttlePivot.rotation.x = state.throttleAngle;
      state.propAngle += dt * (1.1 + Math.abs(throttle) * 22 + Math.abs(speed) * 3.3);
      propGroup.rotation.z = state.propAngle;
      rudderPivot.rotation.y = steer * .44;

      const flicker = .84 + Math.sin(time * 11.3 + state.lanternPhase) * .09 + Math.sin(time * 23.7 + 1.7) * .055;
      lanternLight.intensity = 4.6 * flicker;
      M.lampGlass.emissiveIntensity = 5.6 * flicker;
      M.lampGlass.opacity = .74 + flicker * .12;
      lanternSprite.material.opacity = .55 + flicker * .22;
      lanternSprite.scale.setScalar(.95 + flicker * .4);
      cabinLight.intensity = 1.15 + Math.sin(time * 1.7 + .4) * .06 + Math.sin(time * 9.1) * .025;
      M.windowGlow.emissiveIntensity = .9 + Math.sin(time * 3.3) * .07;

      lampSwing.rotation.z = Math.sin(time * 1.22 + 1.3) * .035 + Math.sin(time * 2.7) * .012;
      lampSwing.rotation.x = Math.sin(time * .9 + .2) * .022;

      const pos = flagGeo.attributes.position;
      const wind = .75 + clamp(Math.abs(speed) * .07, 0, .8);
      for (let i = 0; i < pos.count; i++) {
        const bx = flagBase[i * 3];
        const by = flagBase[i * 3 + 1];
        const stretch = bx / .78;
        pos.setZ(i, Math.sin(time * 5.4 + bx * 9.5 + by * 2.4) * .07 * stretch * wind);
        pos.setY(i, by + Math.sin(time * 4.4 + bx * 7.2) * .022 * stretch);
      }
      pos.needsUpdate = true;
      flagGeo.computeVertexNormals();

      for (let i = 0; i < fenderGroups.length; i++) {
        const fg = fenderGroups[i];
        fg.rotation.z = Math.sin(time * 1.31 + i * 1.73) * .055 + Math.sin(time * .57 + i * .9) * .024;
        fg.rotation.x = Math.sin(time * .83 + i * 1.2) * .028;
        fg.rotation.y = fg.userData.baseYaw + Math.sin(time * .47 + i) * .02;
      }

      for (let i = 0; i < smokePuffs.length; i++) {
        const puff = smokePuffs[i];
        const life = (time * .105 + puff.phase) % 1;
        puff.sprite.position.set(
          Math.sin(life * 5.2 + puff.phase * 8) * .05 + life * .08,
          life * 1.02,
          -life * .38 - .02,
        );
        const sc = .12 + life * .62;
        puff.sprite.scale.set(sc, sc, 1);
        puff.sprite.material.opacity = Math.pow(1 - life, 1.35) * .17;
        puff.sprite.material.rotation = life * .55 + puff.phase;
      }
    },
  };

  return boat;
}
