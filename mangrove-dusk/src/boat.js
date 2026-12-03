import * as THREE from 'three';
import {
  RNG, clamp, lerp, damp, smoothstep, catmullRom, makeCanvas, canvasTexture, createRoundedBox,
} from './utils.js';

const LENGTH = 7.7;
const STERN_Z = -3.85;
const BOW_Z = 3.85;
const MAX_BEAM = 2.44;
const KEEL_MIN = -.55;

const HULL_BLUE = [156, 195, 204];
const BOOT_WHITE = [232, 234, 224];
const HULL_MAROON = [90, 42, 44];
const HULL_BLACK = [20, 21, 26];

const WIDTH_PROFILE = [.94, 1.08, 1.15, 1.19, 1.215, 1.22, 1.22, 1.20, 1.16, 1.07, .90, .60, .10];
const PAINT_Y0 = -.8;
const PAINT_Y1 = 1.45;

function halfBeamAt(t) {
  return Math.max(.012, catmullRom(WIDTH_PROFILE, clamp(t, 0, 1)));
}

function sheerAt(t) {
  return 1.00 + .13 * smoothstep(0, .55, t) + .21 * Math.pow(smoothstep(.55, 1, t), 1.35);
}

function keelAt(t) {
  return KEEL_MIN + .10 * Math.pow(1 - t, 2) + .32 * smoothstep(.78, 1, t);
}

function deckYAt(t) {
  return sheerAt(t) - .40;
}

function zToT(z) {
  return clamp((z - STERN_Z) / LENGTH, 0, 1);
}

function tToZ(t) {
  return STERN_Z + t * LENGTH;
}

function sectionWidth(t, h) {
  const hh = clamp(h, 0, 1);
  const flare = .012 + .10 * Math.pow(smoothstep(.55, 1, t), 1.3);
  return Math.min(1.235, halfBeamAt(t) * (Math.pow(Math.sin(hh * Math.PI * .5), .62) + flare * Math.pow(smoothstep(.5, 1, hh), 2)));
}

function yToH(t, y) {
  return clamp((y - keelAt(t)) / (sheerAt(t) - keelAt(t)), .0001, 1);
}

function hullPoint(t, h, side, out = new THREE.Vector3()) {
  const y = lerp(keelAt(t), sheerAt(t), clamp(h, 0, 1));
  return out.set(side * sectionWidth(t, h), y, tToZ(t));
}

function hullHalfWidthTop(t) {
  return sectionWidth(t, yToH(t, sheerAt(t) - .30));
}

function bowTaper(t) {
  return t <= .9 ? 1 : lerp(1, .18, smoothstep(.9, 1, t));
}

function bootTopAt(t) {
  const bumps =
    .020 * Math.exp(-Math.pow((t - .18) / .035, 2)) +
    .014 * Math.exp(-Math.pow((t - .31) / .022, 2)) +
    .026 * Math.exp(-Math.pow((t - .45) / .028, 2)) +
    .017 * Math.exp(-Math.pow((t - .57) / .02, 2)) +
    .021 * Math.exp(-Math.pow((t - .70) / .03, 2)) +
    .012 * Math.exp(-Math.pow((t - .83) / .02, 2));
  return .300 + .009 * Math.sin(t * 21.3 + .8) + .005 * Math.sin(t * 53.7 + 2.1) + bumps * .5;
}

function bootBottomAt(t) {
  return .200 + .008 * Math.sin(t * 25.1 + 2.4) + .005 * Math.sin(t * 61.3);
}

function blackBottomAt(t) {
  return sheerAt(t) - .395;
}

function alphaHex(a) {
  return Math.round(clamp(a, 0, 1) * 255).toString(16).padStart(2, '0');
}

function makeHullPaintCanvas() {
  const W = 2048;
  const H = 1024;
  const rng = new RNG(4412);
  const { canvas, ctx } = makeCanvas(W, H);
  const px = (t) => t * W;
  const py = (y) => (1 - (clamp(y, PAINT_Y0, PAINT_Y1) - PAINT_Y0) / (PAINT_Y1 - PAINT_Y0)) * H;
  const strip = (topFn, botFn, color, steps = 220) => {
    ctx.beginPath();
    ctx.moveTo(0, py(topFn(0)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      ctx.lineTo(px(t), py(topFn(t)));
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      ctx.lineTo(px(t), py(botFn(t)));
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  ctx.fillStyle = `rgb(${HULL_BLUE.join(',')})`;
  ctx.fillRect(0, 0, W, H);

  const blueWash = ctx.createLinearGradient(0, py(.32), 0, H);
  blueWash.addColorStop(0, 'rgba(56,104,116,.34)');
  blueWash.addColorStop(.35, 'rgba(130,178,190,.10)');
  blueWash.addColorStop(1, 'rgba(20,56,68,.30)');
  ctx.fillStyle = blueWash;
  ctx.fillRect(0, py(.32), W, H - py(.32));

  strip(() => PAINT_Y1 + .4, bootTopAt, `rgb(${HULL_MAROON.join(',')})`);
  strip(blackBottomAt, () => PAINT_Y1 + .4, `rgb(${HULL_BLACK.join(',')})`);
  strip(bootTopAt, bootBottomAt, `rgb(${BOOT_WHITE.join(',')})`);

  const S = sheerAt;
  strip(t => S(t) - .012, t => S(t) - .060, 'rgb(147,169,163)');
  strip(t => S(t) - .058, t => S(t) - .130, 'rgb(112,117,102)');
  strip(t => S(t) - .128, t => S(t) - .236, 'rgb(147,169,163)');
  strip(t => S(t) - .234, t => S(t) - .250, 'rgb(94,102,88)');

  for (let i = 0; i < 46; i++) {
    const x = rng.range(0, W);
    const y = rng.range(py(.31), H);
    const r = rng.range(20, 130);
    const grad = ctx.createLinearGradient(x, y, x, y + r);
    grad.addColorStop(0, `rgba(190,222,226,${rng.range(.02, .09)})`);
    grad.addColorStop(1, 'rgba(190,222,226,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, rng.range(6, 40), r);
  }

  for (let i = 0; i < 9; i++) {
    const x = rng.range(W * .04, W * .95);
    const y = py(blackBottomAt(x / W));
    const len = rng.range(40, 150);
    const grad = ctx.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, `rgba(30,23,22,${rng.range(.08, .2)})`);
    grad.addColorStop(1, 'rgba(30,23,22,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, rng.range(2, 6), len);
  }

  const seams = [.055, .17, .30, .435, .565, .70, .82, .93];
  for (const s of seams) {
    const x = px(s);
    const y0 = py(blackBottomAt(s));
    const y1 = py(bootTopAt(s) + .02);
    const grad = ctx.createLinearGradient(x, 0, x + 10, 0);
    grad.addColorStop(0, 'rgba(24,14,16,.22)');
    grad.addColorStop(.6, 'rgba(24,14,16,.07)');
    grad.addColorStop(1, 'rgba(24,14,16,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y0, 10, y1 - y0);
    ctx.fillStyle = 'rgba(255,230,205,.05)';
    ctx.fillRect(x + 10, y0, 2, y1 - y0);
  }

  for (let i = 0; i < 34; i++) {
    const t = rng.range(.02, .97);
    const y = rng.range(bootTopAt(t) + .03, blackBottomAt(t) - .02);
    const w = rng.range(6, 34);
    const h = rng.range(2, 9);
    ctx.fillStyle = `rgba(52,25,30,${rng.range(.08, .22)})`;
    ctx.beginPath();
    ctx.ellipse(px(t), py(y), w, h, rng.range(-.2, .2), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 11; i++) {
    const t = rng.range(.03, .96);
    const y = rng.range(.37, blackBottomAt(t) - .04);
    ctx.fillStyle = `rgba(120,70,50,${rng.range(.12, .3)})`;
    ctx.fillRect(px(t), py(y), rng.pick([2, 3, 4]), rng.range(18, 80));
  }
  for (let i = 0; i < 1200; i++) {
    const v = rng.next() < .5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(.01, .045)})`;
    ctx.fillRect(rng.range(0, W), rng.range(0, H), 1.4, 1.4);
  }

  const tex = canvasTexture(canvas, { repeat: [1, 1], anisotropy: 8 });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeHullGeometry() {
  const stations = 84;
  const rows = 18;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const top = 1;
    const ring = [];
    for (let k = 0; k <= rows; k++) ring.push([1, lerp(top, 0, Math.pow(k / rows, 1.08))]);
    for (let k = rows; k >= 0; k--) ring.push([-1, lerp(top, 0, Math.pow(k / rows, 1.08))]);
    for (const [side, h] of ring) {
      const p = hullPoint(t, h, side);
      positions.push(p.x, p.y, p.z);
      uvs.push(t, (clamp(p.y, PAINT_Y0, PAINT_Y1) - PAINT_Y0) / (PAINT_Y1 - PAINT_Y0));
    }
  }

  const ring = rows * 2 + 2;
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

function makeEndFace(t, outward) {
  const cols = 10;
  const rows = 16;
  const positions = [];
  const uvs = [];
  const indices = [];
  const top = 1;
  const z = outward > 0 ? BOW_Z - .001 : STERN_Z + .001;
  const u = outward > 0 ? .999 : .001;
  for (let r = 0; r <= rows; r++) {
    const h = lerp(top, 0, r / rows);
    const y = lerp(keelAt(t), sheerAt(t), h);
    const w = sectionWidth(t, h);
    for (let c = 0; c <= cols; c++) {
      positions.push(lerp(-w, w, c / cols), y, z);
      uvs.push(u, (clamp(y, PAINT_Y0, PAINT_Y1) - PAINT_Y0) / (PAINT_Y1 - PAINT_Y0));
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      if (outward > 0) indices.push(a, d, b, b, d, e);
      else indices.push(a, b, d, b, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// weathered paint / surface canvases
// ---------------------------------------------------------------------------

function makePaintCanvas(base, dark, light, rust, seed, grime = .7, size = 512) {
  const rng = new RNG(seed);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 26; i++) {
    const x = rng.range(-40, size);
    const w = rng.range(6, 60);
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(.5, `${light}${alphaHex(rng.range(.02, .09))}`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, w, size);
  }
  for (let i = 0; i < 30; i++) {
    const x = rng.range(-20, size);
    const y = rng.range(0, size);
    const h = rng.range(30, 210);
    const w = rng.range(2, 18);
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, `${dark}${alphaHex(rng.range(.03, .12) * grime)}`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 30; i++) {
    ctx.globalAlpha = rng.range(.02, .08) * grime;
    ctx.fillStyle = rng.next() < .5 ? dark : light;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(4, 26), rng.range(2, 10), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const rustBottom = size * .68;
  for (let i = 0; i < 16; i++) {
    const x = rng.range(0, size);
    const y = rng.range(rustBottom, size);
    const len = rng.range(20, 100);
    const grad = ctx.createLinearGradient(0, y, 0, y + len);
    grad.addColorStop(0, `${rust}${alphaHex(rng.range(.10, .30) * grime)}`);
    grad.addColorStop(1, `${rust}00`);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, rng.range(1.5, 5), len);
  }
  for (let i = 0; i < 22; i++) {
    const x = rng.range(0, size);
    const y = rng.range(size * .78, size);
    ctx.fillStyle = `${rust}${alphaHex(rng.range(.05, .18) * grime)}`;
    ctx.beginPath();
    ctx.ellipse(x, y, rng.range(3, 14), rng.range(1.5, 7), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    const v = rng.next() < .5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(.008, .04)})`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 1.3, 1.3);
  }
  return canvas;
}

function makeDeckCanvas() {
  const size = 1024;
  const rng = new RNG(9127);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#4a302b';
  ctx.fillRect(0, 0, size, size);
  const plank = 84;
  for (let y = 0; y < size; y += plank) {
    const shade = rng.range(-14, 12);
    ctx.fillStyle = `rgb(${82 + shade},${50 + shade},${45 + shade * .8})`;
    ctx.fillRect(0, y, size, plank - 3);
    ctx.fillStyle = 'rgba(18,19,16,.55)';
    ctx.fillRect(0, y + plank - 3, size, 3);
    for (let i = 0; i < 34; i++) {
      const yy = y + rng.range(2, plank - 6);
      ctx.strokeStyle = `rgba(${rng.range(28, 60)},${rng.range(28, 60)},${rng.range(22, 52)},${rng.range(.08, .28)})`;
      ctx.lineWidth = rng.range(.6, 2.2);
      ctx.beginPath();
      ctx.moveTo(rng.range(0, size), yy);
      ctx.bezierCurveTo(size * .3, yy + rng.range(-2, 2), size * .7, yy + rng.range(-2, 2), size, yy + rng.range(-3, 3));
      ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const x = rng.range(0, size);
      ctx.fillStyle = 'rgba(20,21,18,.35)';
      ctx.fillRect(x, y + 8, 2.4, plank - 14);
      ctx.fillStyle = 'rgba(200,198,182,.10)';
      ctx.fillRect(x + 12, y + 8, 2, plank - 14);
    }
  }
  for (let i = 0; i < 46; i++) {
    ctx.fillStyle = `rgba(${rng.range(70, 110)},${rng.range(60, 100)},${rng.range(48, 82)},${rng.range(.05, .16)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(6, 40), rng.range(3, 16), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 700; i++) {
    const v = rng.next() < .5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(.01, .035)})`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 1.2, 1.2);
  }
  return canvas;
}

function makeNoiseBump() {
  const size = 256;
  const rng = new RNG(317);
  const { canvas, ctx } = makeCanvas(size, size);
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 128 + (rng.next() - .5) * 70;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(90,90,90,${rng.range(.05, .2)})`;
    ctx.lineWidth = rng.range(1, 4);
    ctx.beginPath();
    const x = rng.range(0, size);
    ctx.moveTo(x, 0);
    ctx.lineTo(x + rng.range(-14, 14), size);
    ctx.stroke();
  }
  return canvas;
}

function makeRustCanvas() {
  const size = 512;
  const rng = new RNG(551);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#6f4632';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(${rng.range(70, 155)},${rng.range(38, 82)},${rng.range(22, 52)},${rng.range(.08, .3)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(3, 34), rng.range(2, 16), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(${rng.range(38, 70)},${rng.range(24, 44)},${rng.range(18, 34)},${rng.range(.06, .2)})`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, size), rng.range(0, size), rng.range(2, 12), rng.range(6, 44), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 480; i++) {
    const v = rng.next() < .5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(.01, .05)})`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 1.6, 1.6);
  }
  return canvas;
}

function makeRadialCanvas(stops) {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

// ---------------------------------------------------------------------------
// bulwark / deck geometry
// ---------------------------------------------------------------------------

function makeBulwarkBand(y0Fn, y1Fn, outFn, side) {
  const stations = 88;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const w = hullHalfWidthTop(t);
    const z = tToZ(t);
    const y0 = typeof y0Fn === 'function' ? y0Fn(t) : y0Fn;
    const y1 = typeof y1Fn === 'function' ? y1Fn(t) : y1Fn;
    const out = typeof outFn === 'function' ? outFn(t) : outFn;
    positions.push(side * (w + out), y0, z, side * (w + out), y1, z);
    uvs.push(t * 3.2, 0, t * 3.2, 1);
  }
  for (let i = 0; i < stations; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    if (side > 0) indices.push(a, b, c, b, d, c);
    else indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const CAP_PROFILE = [
  [-.105, -.018],
  [-.105, .014],
  [-.050, .040],
  [.004, .044],
  [.032, .030],
  [.032, .006],
  [.018, -.004],
];

function makeBulwarkCap(side) {
  const stations = 88;
  const ring = CAP_PROFILE.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const w = hullHalfWidthTop(t);
    const z = tToZ(t);
    const y = sheerAt(t);
    for (let j = 0; j < ring; j++) {
      const [ex, ey] = CAP_PROFILE[j];
      positions.push(side * (w + ex), y + ey, z);
      uvs.push(t * 3.2, j / (ring - 1));
    }
  }
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      if (side > 0) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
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
  const stations = 88;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const w = Math.max(.02, hullHalfWidthTop(t) - .118);
    const z = tToZ(t);
    const y = sheerAt(t) - .004;
    positions.push(-w, y, z, w, y, z);
    uvs.push(0, t * 5, 1, t * 5);
  }
  for (let i = 0; i < stations; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function deckAt(z) {
  return sheerAt(zToT(z)) - .004;
}

function hullNormalAt(t, h, side, out = new THREE.Vector3()) {
  const pA = hullPoint(clamp(t - .004, 0, 1), h, side);
  const pB = hullPoint(clamp(t + .004, 0, 1), h, side);
  const tangent = pB.sub(pA).normalize();
  out.crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
  if (out.x * side < 0) out.negate();
  return out;
}

// ---------------------------------------------------------------------------
// materials
// ---------------------------------------------------------------------------

const BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const CYL_GEO = new THREE.CylinderGeometry(.5, .5, 1, 12);
const cylCache = new Map();

function cylGeometry(segments, open = false) {
  const key = `${segments}_${open ? 1 : 0}`;
  if (!cylCache.has(key)) {
    cylCache.set(key, new THREE.CylinderGeometry(.5, .5, 1, segments, 1, open));
  }
  return cylCache.get(key);
}

function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(BOX_GEO, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, rTop, rBottom, h, material, x = 0, y = 0, z = 0, segments = 12, rx = 0, ry = 0, rz = 0) {
  const tapered = Math.abs(rTop - rBottom) > 1e-5;
  const geo = tapered
    ? new THREE.CylinderGeometry(rTop, rBottom, h, segments)
    : cylGeometry(segments);
  const mesh = new THREE.Mesh(geo, material);
  if (!tapered) mesh.scale.set(rBottom * 2, h, rBottom * 2);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function addRounded(parent, w, h, d, r, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(createRoundedBox(w, h, d, r, 2), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function addStrut(parent, a, b, radius, material, segments = 7, rTop = radius) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-4, dir.length());
  const geo = new THREE.CylinderGeometry(rTop, radius, len, segments);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

function addBeam(parent, a, b, width, depth, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(BOX_GEO, material);
  mesh.scale.set(width, len, depth);
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

function addTube(parent, points, radius, material, radialSegments = 6, tubularSegments = 26) {
  const curve = new THREE.CatmullRomCurve3(points);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false), material);
  parent.add(mesh);
  return mesh;
}

function addTorus(parent, radius, tube, material, x, y, z, rx = 0, ry = 0, rz = 0, segments = 20, tubeSegments = 8) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, tubeSegments, segments), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function createBoatMaterials(baseMats) {
  const bump = canvasTexture(makeNoiseBump(), { repeat: [2, 2], anisotropy: 4 });
  bump.colorSpace = THREE.NoColorSpace;

  const seafoamMap = canvasTexture(makePaintCanvas('#849b95', '#586f69', '#b8cac2', '#7c5335', 812, .9), { repeat: [1.5, 1] });
  const creamMap = canvasTexture(makePaintCanvas('#d9d6c6', '#aaa592', '#f1efe3', '#8a6240', 931, .8), { repeat: [1.4, 1] });
  const maroonMap = canvasTexture(makePaintCanvas('#63302f', '#3d1b1b', '#83443e', '#7a452c', 517, 1), { repeat: [2, 2] });
  const winchMap = canvasTexture(makePaintCanvas('#9aaba3', '#697b73', '#c8d4cc', '#7c5335', 312, .9), { repeat: [1.2, 1.2] });
  const funnelMap = canvasTexture(makePaintCanvas('#71382c', '#421f18', '#8f5138', '#38261d', 221, 1), { repeat: [1, 1] });
  const rustMap = canvasTexture(makeRustCanvas(), { repeat: [2, 2] });
  const deckMap = canvasTexture(makeDeckCanvas(), { repeat: [1, 3] });

  const painted = (map, extras = {}) => new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: .014,
    roughness: .62,
    metalness: .05,
    envMapIntensity: .55,
    ...extras,
  });

  const seafoam = painted(seafoamMap, { roughness: .58 });
  const cream = painted(creamMap, { roughness: .55 });
  const maroon = painted(maroonMap, { roughness: .57 });
  const funnelRed = painted(funnelMap, { roughness: .6, metalness: .12 });
  const winchPale = painted(winchMap, { roughness: .6 });

  return {
    hull: new THREE.MeshStandardMaterial({
      map: makeHullPaintCanvas(),
      bumpMap: bump,
      bumpScale: .02,
      roughness: .5,
      metalness: .05,
      envMapIntensity: .7,
      side: THREE.DoubleSide,
    }),
    hullEnd: null,
    seafoam,
    cream,
    creamLight: painted(creamMap, { color: 0xf4eeda, roughness: .46 }),
    maroon,
    maroonDark: painted(maroonMap, { color: 0x8d8172, roughness: .68 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x666d5f, roughness: .56, metalness: .08, bumpMap: bump, bumpScale: .01 }),
    blackPaint: new THREE.MeshStandardMaterial({ color: 0x181a20, roughness: .5, metalness: .16, bumpMap: bump, bumpScale: .008 }),
    deck: new THREE.MeshStandardMaterial({
      map: deckMap, bumpMap: bump, bumpScale: .02, roughness: .84, metalness: .02, envMapIntensity: .35,
    }),
    roof: new THREE.MeshStandardMaterial({
      map: maroonMap, color: 0x8a6a63, roughness: .8, metalness: .04, bumpMap: bump, bumpScale: .018,
    }),
    rust: new THREE.MeshStandardMaterial({ map: rustMap, color: 0xb26b45, roughness: .72, metalness: .24 }),
    rustDark: new THREE.MeshStandardMaterial({ map: rustMap, color: 0x77553f, roughness: .76, metalness: .3 }),
    funnelRed,
    funnelBlack: new THREE.MeshStandardMaterial({ color: 0x191a1d, roughness: .55, metalness: .3 }),
    winchPale,
    gantry: painted(seafoamMap, { color: 0xccd6c8, roughness: .58 }),
    railPale: new THREE.MeshStandardMaterial({ color: 0xb9c3b5, roughness: .5, metalness: .3 }),
    mast: new THREE.MeshStandardMaterial({ color: 0x6e7a71, roughness: .55, metalness: .3 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x373933, roughness: .45, metalness: .65 }),
    chain: new THREE.MeshStandardMaterial({ color: 0x2c2e2b, roughness: .52, metalness: .7 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: .48, metalness: .6 }),
    steel: baseMats.steel,
    brass: baseMats.brass,
    bronze: baseMats.bronze,
    rubber: baseMats.rubber,
    rope: baseMats.rope,
    ropeDark: baseMats.ropeDark,
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x0a1113,
      roughness: .14,
      metalness: .3,
      transparent: true,
      opacity: .84,
      envMapIntensity: 1.2,
      clearcoat: 1,
      clearcoatRoughness: .08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    glassGlow: new THREE.MeshStandardMaterial({
      color: 0x2a2620,
      emissive: 0xff9550,
      emissiveIntensity: .35,
      roughness: .4,
      transparent: true,
      opacity: .34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    interior: new THREE.MeshStandardMaterial({ color: 0x8f8874, roughness: .8, side: THREE.DoubleSide }),
    interiorDark: new THREE.MeshStandardMaterial({ color: 0x4c4638, roughness: .82 }),
    console: new THREE.MeshStandardMaterial({ color: 0x45372a, roughness: .55, metalness: .1 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x5a3d32, roughness: .9 }),
    lampGlass: baseMats.lampGlass,
    fender: new THREE.MeshStandardMaterial({
      color: 0xeceee8, roughness: .58, metalness: .02, bumpMap: bump, bumpScale: .02,
    }),
    fenderHole: new THREE.MeshStandardMaterial({ color: 0x0d1011, roughness: .9 }),
    portGlass: new THREE.MeshStandardMaterial({
      color: 0x3a4b52, roughness: .22, metalness: .22, envMapIntensity: 1.3,
    }),
    white: new THREE.MeshStandardMaterial({ color: 0xd9d8cb, roughness: .5, metalness: .04 }),
  };
}

// ---------------------------------------------------------------------------
// boat assembly
// ---------------------------------------------------------------------------

export function createBoat(materials) {
  const baseMats = materials.boat;
  const M = createBoatMaterials(baseMats);
  const rng = new RNG(8721);

  const root = new THREE.Group();
  root.name = 'M.V. Mangrove';
  const body = new THREE.Group();
  body.name = 'Boat body';
  root.add(body);

  // hull --------------------------------------------------------------------
  const hull = new THREE.Mesh(makeHullGeometry(), M.hull);
  hull.name = 'Tier V trawler hull';
  hull.castShadow = true;
  hull.receiveShadow = true;
  body.add(hull);

  const sternFace = new THREE.Mesh(makeEndFace(0, -1), M.hull);
  sternFace.name = 'Transom paint';
  body.add(sternFace);
  const bowFace = new THREE.Mesh(makeEndFace(1, 1), M.hull);
  bowFace.name = 'Bow paint';
  body.add(bowFace);

  // upper strakes -----------------------------------------------------------
  for (const side of [-1, 1]) {
    const S = sheerAt;
    const bands = [
      [t => S(t) - .250, t => S(t) - .234, .011, M.olive],
      [t => S(t) - .236, t => S(t) - .128, .008, M.seafoam],
      [t => S(t) - .130, t => S(t) - .058, .012, M.olive],
      [t => S(t) - .060, t => S(t) - .012, .009, M.seafoam],
    ];
    for (const [y0, y1, out, mat] of bands) {
      const mesh = new THREE.Mesh(makeBulwarkBand(y0, y1, out, side), mat);
      mesh.name = 'Upper hull strake';
      body.add(mesh);
    }
    const cap = new THREE.Mesh(makeBulwarkCap(side), M.creamLight);
    cap.name = 'Cream cap rail';
    body.add(cap);
  }

  const sStern = sheerAt(0);
  const wStern = hullHalfWidthTop(0);
  addRounded(body, 2 * (wStern + .050), .070, .18, .020, M.creamLight, 0, sStern + .020, STERN_Z - .028);

  const sBow = sheerAt(1);
  const wBow = hullHalfWidthTop(1);
  addRounded(body, 2 * (wBow + .044), .070, .16, .020, M.creamLight, 0, sBow + .020, BOW_Z + .028);
  addRounded(body, .060, 1.00, .048, .018, M.maroon, 0, .83, BOW_Z + .012);

  // deck --------------------------------------------------------------------
  const deck = new THREE.Mesh(makeDeckGeometry(), M.deck);
  deck.name = 'Working deck';
  deck.receiveShadow = true;
  body.add(deck);

  // deck scuppers along the cap
  for (const side of [-1, 1]) {
    for (const z of [-2.9, -1.6, -.2, 1.2]) {
      const t = zToT(z);
      addBox(body, .09, .05, .16, M.blackPaint, side * (hullHalfWidthTop(t) - .06), sheerAt(t) + .012, z);
    }
  }

  // portholes ---------------------------------------------------------------
  for (const side of [-1, 1]) {
    for (const z of [-1.85, -.68, .50]) {
      const t = zToT(z);
      const y = blackBottomAt(t) - .205;
      const h = yToH(t, y);
      const normal = hullNormalAt(t, h, side);
      const p = hullPoint(t, h, side).addScaledVector(normal, .004);
      const group = new THREE.Group();
      group.position.copy(p);
      group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      group.name = 'Porthole';
      addCylinder(group, .100, .100, .030, M.blackPaint, 0, 0, -.004, 20, Math.PI / 2);
      addTorus(group, .140, .018, M.creamLight, 0, 0, .002, 0, 0, 0, 22, 8);
      addTorus(group, .112, .028, M.blackPaint, 0, 0, .010, 0, 0, 0, 22, 8);
      const shine = new THREE.Mesh(new THREE.CircleGeometry(.088, 20), M.portGlass);
      shine.position.z = .018;
      group.add(shine);
      body.add(group);
    }
  }

  // ---------------------------------------------------------------------------
// wheelhouse layout
// ---------------------------------------------------------------------------

const CABIN = {
  hw: .90,
  front: 1.56,
  back: -.80,
  chamfer: .34,
  floor: 1.10,
  wallBottom: 1.44,
  sill: 1.58,
  header: 2.34,
  top: 2.46,
  centerZ: .38,
};

function cabinOutline(expand = 0) {
  const hw = CABIN.hw + expand;
  const hf = CABIN.front + expand;
  const hb = CABIN.back - expand;
  const c = Math.max(.14, CABIN.chamfer + expand * .4);
  return [
    { x: hw - c, z: hf },
    { x: hw, z: hf - c },
    { x: hw, z: hb + c },
    { x: hw - c, z: hb },
    { x: -hw + c, z: hb },
    { x: -hw, z: hb + c },
    { x: -hw, z: hf - c },
    { x: -hw + c, z: hf },
  ];
}

function segmentFrame(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  let nx = uz;
  let nz = -ux;
  const mx = (a.x + b.x) * .5;
  const mz = (a.z + b.z) * .5 - CABIN.centerZ;
  if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
  return { dx, dz, len, ux, uz, nx, nz, ang: Math.atan2(dx, dz), nAng: Math.atan2(nx, nz) };
}

function addOctRing(parent, y0, y1, expand, thickness, material, extraLength = .06) {
  const pts = cabinOutline(expand);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const f = segmentFrame(a, b);
    addBox(parent, thickness, y1 - y0, f.len + extraLength, material,
      (a.x + b.x) * .5, (y0 + y1) * .5, (a.z + b.z) * .5, 0, f.ang, 0);
  }
}

function addOctRoundedRing(parent, y0, y1, expand, thickness, material, radius, extraLength = .07) {
  const pts = cabinOutline(expand);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const f = segmentFrame(a, b);
    addRounded(parent, thickness, y1 - y0, f.len + extraLength, radius, material,
      (a.x + b.x) * .5, (y0 + y1) * .5, (a.z + b.z) * .5, 0, f.ang, 0);
  }
}

function addOctPrism(parent, y0, y1, expand, material) {
  const pts = cabinOutline(expand);
  const shape = new THREE.Shape();
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i].x;
    const y = -pts[i].z;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

function addOctFloor(parent, y, expand, material) {
  const pts = cabinOutline(expand);
  const shape = new THREE.Shape();
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i].x;
    const yy = -pts[i].z;
    if (i === 0) shape.moveTo(x, yy); else shape.lineTo(x, yy);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

function addWindowFace(parent, a, b, panes, M, paneH) {
  const f = segmentFrame(a, b);
  const yMid = (CABIN.sill + CABIN.header) * .5;
  const postInset = .045;
  const usable = f.len - postInset * 2;
  const mullion = .048;
  const paneW = (usable - (panes - 1) * mullion) / panes;
  for (let k = 0; k < panes; k++) {
    const s0 = postInset + k * (paneW + mullion);
    const sc = s0 + paneW * .5;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(paneW - .004, paneH), M.glass);
    glass.position.set(a.x + f.ux * sc, yMid, a.z + f.uz * sc);
    glass.rotation.y = f.nAng;
    glass.renderOrder = 2;
    parent.add(glass);
    if (k > 0) {
      const ms = s0 - mullion * .5;
      addBox(parent, .075, paneH + .01, mullion, M.cream,
        a.x + f.ux * ms, yMid, a.z + f.uz * ms, 0, f.ang, 0);
    }
  }
  addBox(parent, .085, .022, f.len + .02, M.creamLight,
    (a.x + b.x) * .5, CABIN.sill + .018, (a.z + b.z) * .5, 0, f.ang, 0);
  addBox(parent, .085, .022, f.len + .02, M.creamLight,
    (a.x + b.x) * .5, CABIN.header - .012, (a.z + b.z) * .5, 0, f.ang, 0);
}

  // wheelhouse --------------------------------------------------------------
  addOctRing(body, 1.07, 1.11, .095, .115, M.cream, .04);
  addOctRing(body, 1.075, 1.455, .075, .11, M.maroon);
  addOctRoundedRing(body, 1.40, 1.492, .108, .105, M.maroon, .026, .05);

  addOctRing(body, CABIN.wallBottom, CABIN.sill, 0, .085, M.cream);
  addOctRing(body, CABIN.header, CABIN.top, 0, .085, M.cream);

  const outline = cabinOutline(0);
  const paneCounts = [1, 3, 1, 2, 1, 3, 1, 4];
  const paneHeight = CABIN.header - CABIN.sill;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    addWindowFace(body, a, b, paneCounts[i], M, paneHeight);
    addBox(body, .115, CABIN.top - CABIN.wallBottom, .115, M.creamLight, a.x, (CABIN.top + CABIN.wallBottom) * .5, a.z);
  }

  // interior ----------------------------------------------------------------
  addOctFloor(body, CABIN.floor, -.03, M.interiorDark);
  addOctFloor(body, CABIN.top - .015, -.03, M.interior);

  addBox(body, 1.32, .40, .32, M.console, 0, CABIN.floor + .2, 1.27);
  addBox(body, 1.30, .045, .30, M.cream, 0, CABIN.floor + .41, 1.24, -.22);
  addBox(body, .86, .24, .025, M.blackPaint, 0, CABIN.floor + .24, 1.095);
  for (let i = 0; i < 3; i++) {
    const gx = -.2 + i * .2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(.048, 16), M.interiorDark);
    face.position.set(gx, CABIN.floor + .27, 1.079);
    face.rotation.y = Math.PI;
    body.add(face);
    addTorus(body, .05, .009, M.brass, gx, CABIN.floor + .27, 1.077, 0, 0, 0, 18, 6);
  }
  for (let i = 0; i < 4; i++) {
    addBox(body, .028, .038, .02, M.brass, .26 + i * .06, CABIN.floor + .33, 1.08);
  }

  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(-.28, 1.74, 1.08);
  wheelPivot.rotation.x = .2;
  wheelPivot.name = 'Helm wheel';
  body.add(wheelPivot);
  addTorus(wheelPivot, .195, .021, M.console, 0, 0, 0, 0, 0, 0, 26, 8);
  addCylinder(wheelPivot, .058, .058, .06, M.brass, 0, 0, 0, 14, Math.PI / 2, 0, 0);
  for (let i = 0; i < 6; i++) {
    const ang = i / 6 * Math.PI * 2;
    addStrut(wheelPivot,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(ang) * .18, Math.sin(ang) * .18, 0),
      .012, M.brass, 5);
  }
  addStrut(body, new THREE.Vector3(-.28, CABIN.floor + .4, 1.22), new THREE.Vector3(-.28, 1.73, 1.10), .032, M.darkMetal, 6);

  const throttlePivot = new THREE.Group();
  throttlePivot.position.set(.33, CABIN.floor + .44, 1.13);
  throttlePivot.name = 'Throttle';
  body.add(throttlePivot);
  addBox(throttlePivot, .16, .05, .16, M.darkMetal, 0, 0, 0);
  addCylinder(throttlePivot, .016, .022, .26, M.steel, 0, .14, .01, 7, -.25);
  const throttleKnob = new THREE.Mesh(new THREE.SphereGeometry(.038, 10, 8), M.brass);
  throttleKnob.position.set(0, .29, -.035);
  throttlePivot.add(throttleKnob);

  addCylinder(body, .055, .062, .11, M.brass, .02, CABIN.floor + .45, 1.09, 12);
  const compass = new THREE.Mesh(new THREE.SphereGeometry(.056, 12, 8, 0, Math.PI * 2, 0, Math.PI * .55), M.glass);
  compass.position.set(.02, CABIN.floor + .52, 1.09);
  compass.material = M.glass;
  body.add(compass);

  addBox(body, 1.16, .12, .32, M.seat, 0, CABIN.floor + .34, -.56);
  addBox(body, 1.16, .46, .10, M.seat, 0, CABIN.floor + .56, -.72, .12);
  for (const sx of [-.42, .42]) {
    addCylinder(body, .022, .026, .34, M.darkMetal, sx, CABIN.floor + .17, -.56, 6);
  }

  addBox(body, .26, .025, .26, M.brass, 0, CABIN.top - .02, .42);
  const cabinBulb = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 8), M.lampGlass);
  cabinBulb.position.set(0, CABIN.top - .055, .42);
  body.add(cabinBulb);
  const cabinLight = new THREE.PointLight(0xffb16b, 1.1, 3.2, 2);
  cabinLight.position.set(0, CABIN.top - .1, .3);
  body.add(cabinLight);

  const windowGlow = new THREE.Mesh(new THREE.PlaneGeometry(.86, .07), M.glassGlow);
  windowGlow.position.set(0, CABIN.header - .055, CABIN.front - .07);
  windowGlow.rotation.y = Math.PI;
  body.add(windowGlow);
  addBox(body, .95, .04, .04, M.darkMetal, 0, CABIN.header - .02, CABIN.front - .09);

  // roof --------------------------------------------------------------------
  addOctPrism(body, CABIN.top, CABIN.top + .07, .050, M.cream);
  addOctPrism(body, CABIN.top + .071, CABIN.top + .09, .004, M.deck);

  addOctRing(body, CABIN.top + .09, CABIN.top + .36, .050, .075, M.seafoam);
  addOctRing(body, CABIN.top + .165, CABIN.top + .285, .057, .080, M.olive);
  addOctRoundedRing(body, CABIN.top + .35, CABIN.top + .415, .048, .105, M.creamLight, .022, .07);

  addRounded(body, .3, .17, .24, .03, M.seafoam, .46, CABIN.top + .165, -.42);
  addCylinder(body, .05, .06, .1, M.darkMetal, .46, CABIN.top + .27, -.42, 10);
  addCylinder(body, .09, .11, .04, M.darkMetal, .46, CABIN.top + .33, -.42, 10);
  addRounded(body, .24, .06, .18, .02, M.olive, -.42, CABIN.top + .12, -.38);
  addCylinder(body, .03, .035, .16, M.darkMetal, -.42, CABIN.top + .21, -.38, 8);
  addTorus(body, .06, .012, M.brass, -.42, CABIN.top + .29, -.38, Math.PI / 2, 0, 0, 16, 6);

  addCylinder(body, .075, .075, .66, M.creamLight, -.93, CABIN.top + .485, .28, 12, Math.PI / 2, 0, 0);
  for (const dz of [-.34, .34]) {
    addCylinder(body, .078, .078, .02, M.darkMetal, -.93, CABIN.top + .485, .28 + dz, 12, Math.PI / 2, 0, 0);
  }
  for (const z of [.05, .51]) {
    addRounded(body, .10, .05, .07, .012, M.cream, -.90, CABIN.top + .423, z);
  }

  // engine casing -----------------------------------------------------------
  const casingBase = 1.02;
  addRounded(body, 1.62, .07, 1.66, .02, M.maroon, 0, casingBase + .035, -1.62);
  addRounded(body, 1.56, .40, 1.60, .035, M.maroon, 0, casingBase + .26, -1.62);
  addRounded(body, 1.62, .07, 1.66, .025, M.maroon, 0, casingBase + .475, -1.62);
  addBox(body, 1.50, .035, 1.54, M.cream, 0, casingBase + .09, -1.62);
  for (const side of [-1, 1]) {
    for (const z of [-1.30, -1.90]) {
      addBox(body, .022, .22, .34, M.blackPaint, side * .787, casingBase + .30, z);
      addBox(body, .018, .02, .40, M.olive, side * .79, casingBase + .43, z);
      addBox(body, .018, .02, .40, M.olive, side * .79, casingBase + .17, z);
    }
    addCylinder(body, .05, .05, .12, M.rustDark, side * .55, casingBase + .54, -2.18, 8);
    addCylinder(body, .11, .13, .035, M.rustDark, side * .55, casingBase + .60, -2.18, 10);
  }
  addBox(body, .62, .30, .022, M.blackPaint, .22, casingBase + .26, -2.435);
  addBox(body, .05, .05, .05, M.brass, .44, casingBase + .26, -2.45);
  addBox(body, .40, .30, .02, M.maroonDark, -.42, casingBase + .26, -2.437);

  // funnel (squat twin stacks, as on the reference trawler) -------------------
  addRounded(body, .96, .14, .70, .03, M.maroon, -.10, 1.592, -1.36);
  addRounded(body, .84, .54, .58, .035, M.maroon, -.10, 1.90, -1.36);
  addBox(body, .88, .045, .62, M.maroonDark, -.10, 2.185, -1.36);

  const stacks = [[-.31, .40], [.11, .36]];
  for (const [fx, redH] of stacks) {
    const redTop = 2.15 + redH;
    addCylinder(body, .155, .160, redH, M.funnelRed, fx, 2.15 + redH * .5, -1.36, 14);
    addCylinder(body, .160, .160, .17, M.funnelBlack, fx, redTop + .085, -1.36, 14);
    addCylinder(body, .168, .168, .022, M.funnelBlack, fx, redTop + .181, -1.36, 14);
    addCylinder(body, .128, .128, .014, M.funnelBlack, fx, redTop + .194, -1.36, 14);
    addTorus(body, .158, .013, M.rustDark, fx, 2.165, -1.36, 0, 0, 0, 20, 6);
  }

  addCylinder(body, .062, .066, .40, M.winchPale, -.52, 1.80, -1.80, 10);
  addCylinder(body, .10, .10, .035, M.mast, -.52, 2.015, -1.80, 10);
  addTorus(body, .069, .010, M.rust, -.52, 1.66, -1.80, 0, 0, 0, 14, 5);

  // casing top details ------------------------------------------------------
  addRounded(body, .42, .05, .34, .015, M.blackPaint, .02, casingBase + .50, -2.12);
  addRounded(body, .22, .16, .22, .025, M.mast, .48, casingBase + .58, -2.10);
  addCylinder(body, .045, .045, .08, M.mast, .48, casingBase + .68, -2.10, 8);
  for (const z of [-2.44, -2.15]) {
    addCylinder(body, .014, .014, .2, M.blackPaint, .68, casingBase + .58, z, 5);
  }
  addStrut(body, new THREE.Vector3(.68, casingBase + .68, -2.44), new THREE.Vector3(.68, casingBase + .68, -2.15), .014, M.blackPaint, 5);

  // mast + boom -------------------------------------------------------------
  const mastX = .10;
  const mastZ = -2.08;
  addCylinder(body, .18, .20, .24, M.mast, mastX, casingBase + .60, mastZ, 12);
  const mastPole = addCylinder(body, .038, .085, 2.57, M.mast, mastX, 2.765, mastZ, 12);
  mastPole.name = 'Mast';
  addCylinder(body, .09, .09, .10, M.rust, mastX, casingBase + .82, mastZ, 12);
  addCylinder(body, .048, .055, .18, M.darkMetal, mastX, 3.97, mastZ, 10);
  addBeam(body, new THREE.Vector3(-.52, 3.42, mastZ), new THREE.Vector3(.68, 3.42, mastZ), .038, .038, M.mast);
  for (const side of [-1, 1]) {
    addStrut(body,
      new THREE.Vector3(mastX + side * .09, 3.60, mastZ),
      new THREE.Vector3(mastX + side * .40, 3.42, mastZ),
      .013, M.mast, 5);
  }

  const boomA = new THREE.Vector3(.10, 3.35, -2.02);
  const boomB = new THREE.Vector3(-.22, 3.09, 4.72);
  addStrut(body, boomA, boomB, .021, M.mast, 8, .031);
  addRounded(body, .10, .085, .14, .020, M.mast, .10, 3.33, -2.04);
  const boomDir = new THREE.Vector3().subVectors(boomB, boomA);
  const boomAt = (f) => boomA.clone().addScaledVector(boomDir, f);
  addTube(body, [boomAt(.015), new THREE.Vector3(.12, 3.62, -1.5), new THREE.Vector3(mastX, 3.94, mastZ)], .008, M.cable, 4, 18);
  addStrut(body, new THREE.Vector3(mastX, 3.95, mastZ), boomB.clone(), .0065, M.cable, 4);
  addStrut(body, new THREE.Vector3(mastX, 3.95, mastZ), boomAt(.55), .006, M.cable, 4);
  addStrut(body, new THREE.Vector3(mastX, 3.94, mastZ), new THREE.Vector3(.72, 1.12, -3.55), .005, M.cable, 4);
  addStrut(body, new THREE.Vector3(mastX, 3.94, mastZ), new THREE.Vector3(-.45, 1.12, -3.55), .005, M.cable, 4);
  addStrut(body, new THREE.Vector3(mastX, 3.94, mastZ), new THREE.Vector3(.08, 1.66, -2.16), .005, M.cable, 4);
  addCylinder(body, .05, .05, .12, M.darkMetal, .10, 3.96, mastZ, 8);

  // stern gantry ------------------------------------------------------------
  const apexY = 2.82;
  const apexZ = -3.72;
  const gantrySides = [];
  for (const side of [-1, 1]) {
    const foreBase = new THREE.Vector3(side * .68, deckAt(-2.04) + .015, -2.04);
    const aftBase = new THREE.Vector3(side * .62, deckAt(-3.56) + .015, -3.56);
    const apex = new THREE.Vector3(side * .38, apexY, apexZ);
    gantrySides.push({ side, foreBase, aftBase, apex });
    addRounded(body, .27, .06, .36, .018, M.gantry, foreBase.x, foreBase.y, foreBase.z);
    addRounded(body, .27, .06, .36, .018, M.gantry, aftBase.x, aftBase.y, aftBase.z);
    addBeam(body, foreBase, apex, .125, .150, M.gantry);
    addBeam(body, aftBase, apex, .112, .135, M.gantry);
    addBeam(body, foreBase, aftBase, .070, .085, M.gantry);
    addRounded(body, .185, .150, .185, .022, M.gantry, apex.x, apex.y, apex.z);
    addBeam(body,
      new THREE.Vector3(side * .69, deckAt(-3.36) + .12, -3.36),
      new THREE.Vector3(side * .435, 1.76, -2.76), .070, .070, M.rust);
    addStrut(body,
      new THREE.Vector3(side * .67, deckAt(-3.34) + .20, -3.34),
      new THREE.Vector3(side * .445, 1.62, -2.82), .026, M.steel, 7);
    addTube(body, [
      new THREE.Vector3(side * .56, 2.56, -3.10),
      new THREE.Vector3(side * .51, 2.22, -2.84),
      new THREE.Vector3(side * .47, 1.72, -2.52),
    ], .030, M.rust, 6, 16);
    addStrut(body,
      new THREE.Vector3(side * .39, 2.74, -3.70),
      new THREE.Vector3(side * .34, 1.82, -3.56), .048, M.rust, 7);
    addCylinder(body, .024, .024, .12, M.steel, side * .38, apexY + .01, apexZ, 8, 0, 0, Math.PI / 2);
  }
  addBeam(body,
    new THREE.Vector3(-.38, apexY + .01, apexZ),
    new THREE.Vector3(.38, apexY + .01, apexZ), .13, .13, M.gantry);
  addRounded(body, .22, .17, .19, .02, M.darkMetal, 0, apexY - .05, apexZ);
  addCylinder(body, .065, .065, .14, M.steel, 0, apexY - .17, apexZ, 12);
  addBeam(body,
    new THREE.Vector3(-.52, 1.80, -2.93),
    new THREE.Vector3(.52, 1.80, -2.93), .06, .06, M.gantry);
  addTube(body, [
    new THREE.Vector3(-.44, 2.44, -3.42),
    new THREE.Vector3(0, 2.36, -3.34),
    new THREE.Vector3(.44, 2.44, -3.42),
  ], .022, M.rust, 5, 14);
  addTube(body, [
    new THREE.Vector3(0, 2.74, apexZ),
    new THREE.Vector3(.05, 1.35, -3.76),
    new THREE.Vector3(.03, .78, -3.84),
  ], .011, M.cable, 4, 16);

  // winches -----------------------------------------------------------------
  const winchY = deckAt(-2.55);
  addRounded(body, .54, .32, .46, .025, M.winchPale, -.42, winchY + .16, -2.55);
  addBox(body, .36, .16, .012, M.olive, -.42, winchY + .16, -2.318);
  addBox(body, .36, .04, .30, M.olive, -.42, winchY + .30, -2.55);
  addCylinder(body, .115, .115, .46, M.darkMetal, -.42, winchY + .38, -2.55, 14, 0, 0, Math.PI / 2);
  for (const x of [-.56, -.42, -.28]) {
    addTorus(body, .117, .012, M.cable, x, winchY + .38, -2.55, 0, Math.PI / 2, 0, 16, 5);
  }
  for (const x of [-.64, -.20]) {
    addBox(body, .05, .16, .14, M.gantry, x, winchY + .35, -2.55);
  }

  addRounded(body, .46, .30, .42, .022, M.winchPale, .43, winchY + .15, -2.62, 0, .28, 0);
  addCylinder(body, .105, .105, .06, M.rust, .66, winchY + .20, -2.58, 10, 0, 0, Math.PI / 2);
  addCylinder(body, .048, .048, .07, M.cream, .665, winchY + .20, -2.58, 10, 0, 0, Math.PI / 2);
  addBox(body, .30, .018, .03, M.blackPaint, .40, winchY + .305, -2.62, 0, .28, 0);

  addRounded(body, .36, .24, .30, .02, M.winchPale, .02, winchY + .12, -2.28);
  addBox(body, .26, .035, .20, M.darkMetal, .02, winchY + .25, -2.28);
  addCylinder(body, .018, .022, .22, M.steel, .18, winchY + .33, -2.22, 6, 0, 0, -.5);
  addTorus(body, .035, .01, M.rustDark, .21, winchY + .43, -2.17, 0, 0, 0, 12, 5);

  addCylinder(body, .026, .026, .5, M.railPale, -.68, winchY + .25, -2.5, 7);
  addCylinder(body, .026, .026, .5, M.railPale, .68, winchY + .25, -2.5, 7);
  addStrut(body, new THREE.Vector3(-.70, winchY + .50, -2.5), new THREE.Vector3(.70, winchY + .50, -2.5), .028, M.railPale, 7);

  addTorus(body, .17, .018, M.ropeDark, .12, deckAt(-2.0) + .03, -2.0, Math.PI / 2, 0, 0, 22, 6);
  addTorus(body, .13, .016, M.rope, .12, deckAt(-2.0) + .055, -2.0, Math.PI / 2, 0, 0, 22, 6);
  addCylinder(body, .13, .16, .46, M.winchPale, -.05, deckAt(-3.05) + .155, -3.1, 12, 0, 0, Math.PI / 2);
  for (const x of [-.22, .0, .18]) {
    addTorus(body, .145, .013, M.ropeDark, x, deckAt(-3.05) + .155, -3.1, 0, Math.PI / 2, 0, 16, 5);
  }

  addRounded(body, .5, .035, .38, .012, M.darkMetal, 0, deckAt(-2.8) + .01, -2.8);
  addBox(body, .44, .012, .32, M.blackPaint, 0, deckAt(-2.8) + .032, -2.8);

  // stern sheaves + chain ---------------------------------------------------
  const sheaveY = .46;
  const sheaveZ = -3.885;
  addCylinder(body, .034, .034, .72, M.steel, 0, sheaveY, sheaveZ, 10, 0, 0, Math.PI / 2);
  for (const x of [-.15, .17]) {
    addCylinder(body, .150, .150, .085, M.darkMetal, x, sheaveY, sheaveZ, 8, 0, 0, Math.PI / 2);
    addCylinder(body, .054, .054, .092, M.steel, x, sheaveY, sheaveZ, 8, 0, 0, Math.PI / 2);
    addCylinder(body, .066, .066, .098, M.creamLight, x, sheaveY, sheaveZ, 8, 0, 0, Math.PI / 2);
    addTorus(body, .128, .014, M.rust, x, sheaveY, sheaveZ - .048, 0, 0, 0, 16, 5);
  }
  for (const x of [-.32, .34]) {
    addRounded(body, .075, .26, .11, .014, M.winchPale, x, sheaveY + .10, sheaveZ + .01);
    addCylinder(body, .026, .026, .05, M.steel, x, sheaveY + .23, sheaveZ + .01, 6);
  }
  addRounded(body, .24, .18, .16, .018, M.winchPale, .01, .64, sheaveZ + .02);
  addBox(body, .15, .045, .12, M.steel, .01, .57, sheaveZ + .02);
  addTorus(body, .07, .011, M.maroon, 0, .73, sheaveZ - .03, Math.PI / 2, 0, 0, 16, 5);

  for (let i = 0; i < 3; i++) {
    const y = sheaveY - .10 - i * .055;
    addTorus(body, .022, .006, M.chain, .01, y, sheaveZ, i % 2 === 0 ? 0 : Math.PI / 2, 0, Math.PI / 2, 10, 5);
  }
  addTube(body, [
    new THREE.Vector3(.01, .255, sheaveZ),
    new THREE.Vector3(.042, .225, sheaveZ - .01),
    new THREE.Vector3(.01, .198, sheaveZ - .025),
  ], .012, M.rustDark, 6, 12);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(.042, .013, 6, 14, Math.PI * 1.3), M.rustDark);
  hook.position.set(-.022, .168, sheaveZ - .025);
  hook.rotation.z = -.5;
  body.add(hook);
  addCylinder(body, .015, .008, .055, M.rustDark, .032, .138, sheaveZ - .028, 6, 0, 0, .4);

  // guard rails -------------------------------------------------------------
  for (const side of [-1, 1]) {
    const pts = [
      new THREE.Vector3(side * .86, deckAt(-2.52) + .46, -2.52),
      new THREE.Vector3(side * .86, deckAt(-3.0) + .46, -3.0),
      new THREE.Vector3(side * .82, deckAt(-3.55) + .46, -3.55),
    ];
    for (const p of pts) {
      addCylinder(body, .02, .024, .46, M.railPale, p.x, p.y - .23, p.z, 6);
    }
    addTube(body, [
      new THREE.Vector3(side * .86, deckAt(-2.4) + .46, -2.4),
      ...pts,
    ], .023, M.railPale, 6, 18);
  }
  addTube(body, [
    new THREE.Vector3(-.82, deckAt(-3.55) + .46, -3.55),
    new THREE.Vector3(0, deckAt(-3.7) + .46, -3.66),
    new THREE.Vector3(.82, deckAt(-3.55) + .46, -3.55),
  ], .023, M.railPale, 6, 18);
  for (const x of [-.5, .5]) {
    addCylinder(body, .02, .024, .44, M.railPale, x, deckAt(-3.68) + .22, -3.66, 6);
  }

  // bow details -------------------------------------------------------------
  const fenderGroups = [];
  const fenderZ = 2.72;
  const fenderT = zToT(fenderZ);
  const fenderW = hullHalfWidthTop(fenderT);
  const fenderS = sheerAt(fenderT);
  for (const side of [-1, 1]) {
    addRounded(body, .06, .22, .30, .02, M.cream, side * (fenderW + .030), fenderS + .02, fenderZ);
    addTorus(body, .05, .012, M.ropeDark, side * (fenderW + .035), fenderS + .10, fenderZ, 0, Math.PI / 2, 0, 14, 5);
    addTube(body, [
      new THREE.Vector3(side * (fenderW + .045), fenderS + .13, fenderZ),
      new THREE.Vector3(side * (fenderW + .085), fenderS + .05, fenderZ),
    ], .014, M.ropeDark, 5, 8);
    for (let i = 0; i < 2; i++) {
      const cy = fenderS - .22 - i * .50;
      const group = new THREE.Group();
      group.position.set(side * (fenderW + .085), cy, fenderZ + (i ? .015 : -.01));
      group.name = 'Bow fender';
      body.add(group);
      addCylinder(group, .205, .205, .024, M.creamLight, side * -.030, 0, 0, 16, 0, 0, Math.PI / 2);
      addTorus(group, .190, .072, M.fender, 0, 0, 0, 0, Math.PI / 2, 0, 10, 6);
      addTorus(group, .190, .012, M.creamLight, side * .055, 0, 0, 0, Math.PI / 2, 0, 10, 5);
      addCylinder(group, .100, .100, .080, M.fenderHole, 0, 0, 0, 14, 0, 0, Math.PI / 2);
      group.userData.baseZ = group.rotation.z;
      fenderGroups.push(group);
    }
  }

  addRounded(body, .46, .16, .34, .03, M.winchPale, .16, deckAt(2.5) + .09, 2.5);
  addCylinder(body, .095, .095, .34, M.rust, .16, deckAt(2.5) + .19, 2.5, 12, 0, 0, Math.PI / 2);
  addCylinder(body, .05, .05, .36, M.darkMetal, .16, deckAt(2.5) + .19, 2.5, 10, 0, 0, Math.PI / 2);
  addBox(body, .30, .05, .22, M.cream, .16, deckAt(2.5) + .015, 2.5);
  addCylinder(body, .05, .05, .18, M.darkMetal, 0, sheerAt(1) + .015, BOW_Z - .10, 10, 0, 0, Math.PI / 2);
  addTube(body, [
    new THREE.Vector3(.16, deckAt(2.5) + .2, 2.72),
    new THREE.Vector3(.10, deckAt(2.8) + .1, 3.1),
    new THREE.Vector3(0, sheerAt(1) + .03, BOW_Z - .06),
    new THREE.Vector3(-.02, 1.08, BOW_Z + .02),
  ], .012, M.chain, 5, 20);
  addRounded(body, .54, .03, .42, .015, M.darkMetal, .05, deckAt(2.2) + .02, 2.2);
  for (let i = 0; i < 5; i++) {
    addBox(body, .44, .012, .03, M.blackPaint, .05, deckAt(2.2) + .04, 2.06 + i * .075);
  }
  addTorus(body, .20, .017, M.rope, -.45, deckAt(2.8) + .03, 2.8, Math.PI / 2, 0, 0, 22, 6);
  addTorus(body, .145, .014, M.rope, -.45, deckAt(2.8) + .055, 2.8, Math.PI / 2, 0, 0, 22, 6);

  for (const z of [2.25, .1, -2.35]) {
    const t = zToT(z);
    for (const side of [-1, 1]) {
      const x = side * (hullHalfWidthTop(t) - .085);
      const y = sheerAt(t) + .055;
      addBox(body, .18, .032, .05, M.darkMetal, x, y, z);
      addCylinder(body, .018, .026, .07, M.darkMetal, x, y - .035, z, 6);
    }
  }

  // navigation lights -------------------------------------------------------
  for (const [side, lensMat] of [[-1, baseMats.greenLight], [1, baseMats.redLight]]) {
    const px = side * .56;
    addRounded(body, .072, .115, .085, .015, M.darkMetal, px, CABIN.header - .035, CABIN.front - .012);
    addBox(body, .048, .026, .04, M.cream, px, CABIN.header - .012, CABIN.front + .012);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(.031, 10, 8), lensMat);
    lens.position.set(px, CABIN.header - .012, CABIN.front + .045);
    lens.scale.set(.75, 1, .6);
    body.add(lens);
  }

  // roof searchlight --------------------------------------------------------
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(-.54, CABIN.top + .10, 1.16);
  lanternGroup.name = 'Searchlight';
  body.add(lanternGroup);
  addCylinder(lanternGroup, .06, .085, .12, M.darkMetal, 0, .06, 0, 10);
  const lampSwing = new THREE.Group();
  lampSwing.position.set(0, .16, 0);
  lanternGroup.add(lampSwing);
  addCylinder(lampSwing, .10, .10, .30, M.darkMetal, 0, 0, .06, 14, Math.PI / 2, 0, 0);
  addCylinder(lampSwing, .112, .10, .04, M.cream, 0, 0, .21, 14, Math.PI / 2, 0, 0);
  addTorus(lampSwing, .10, .014, M.brass, 0, 0, .23, 0, 0, 0, 16, 6);
  const lanternGlow = new THREE.Mesh(new THREE.CircleGeometry(.088, 16), M.lampGlass);
  lanternGlow.position.set(0, 0, .235);
  lampSwing.add(lanternGlow);
  addTorus(lampSwing, .05, .012, M.darkMetal, 0, .11, 0, Math.PI / 2, 0, 0, 12, 5);
  addBox(lampSwing, .03, .04, .18, M.darkMetal, .100, 0, .06);
  const lanternLight = new THREE.PointLight(0xffa25d, 1.25, 5, 2);
  lanternLight.position.set(0, -.02, .35);
  lampSwing.add(lanternLight);
  const glowCanvas = makeRadialCanvas([
    [0, 'rgba(255,205,140,.95)'],
    [.35, 'rgba(255,160,80,.45)'],
    [1, 'rgba(255,120,40,0)'],
  ]);
  const lanternSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: canvasTexture(glowCanvas, { repeat: [1, 1] }),
    color: 0xffbd7c,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: .28,
  }));
  lanternSprite.scale.set(.72, .72, 1);
  lanternSprite.position.set(0, 0, .34);
  lampSwing.add(lanternSprite);
  addCylinder(lanternGroup, .012, .012, .28, M.darkMetal, .13, -.03, -.12, 5, .5);

  // propeller / rudder ------------------------------------------------------
  const propGroup = new THREE.Group();
  propGroup.position.set(0, -.36, -3.70);
  propGroup.name = 'Propeller';
  body.add(propGroup);
  addCylinder(propGroup, .05, .06, .16, M.bronze, 0, 0, 0, 12, Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const ang = i / 4 * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), M.bronze);
    blade.scale.set(.25, .85, .38);
    blade.position.set(Math.cos(ang) * .12, Math.sin(ang) * .12, -.03);
    blade.rotation.z = ang - Math.PI / 2;
    blade.rotation.y = .32;
    propGroup.add(blade);
  }
  addStrut(body, new THREE.Vector3(0, -.22, -3.1), new THREE.Vector3(0, -.34, -3.62), .028, M.darkMetal, 7);
  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, -.24, -3.82);
  rudderPivot.name = 'Rudder';
  body.add(rudderPivot);
  addRounded(rudderPivot, .05, .46, .30, .015, M.bronze, 0, -.20, -.08);
  addCylinder(rudderPivot, .04, .04, .34, M.bronze, 0, -.05, 0, 8);

  // smoke -------------------------------------------------------------------
  const smokeCanvas = makeRadialCanvas([
    [0, 'rgba(210,205,196,.55)'],
    [.45, 'rgba(150,146,138,.22)'],
    [1, 'rgba(90,90,86,0)'],
  ]);
  const smokeTex = canvasTexture(smokeCanvas, { repeat: [1, 1] });
  const smokeGroup = new THREE.Group();
  smokeGroup.position.set(-.10, 2.76, -1.36);
  body.add(smokeGroup);
  const smokePuffs = [];
  for (let i = 0; i < 7; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, depthWrite: false, opacity: .14,
    }));
    sprite.scale.set(.2, .2, 1);
    smokeGroup.add(sprite);
    smokePuffs.push({ sprite, phase: i / 7 });
  }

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
    mast: mastPole,
    wheel: wheelPivot,
    throttle: throttlePivot,
    lantern: lanternGroup,
    lanternLight,
    lanternGlow,
    prop: propGroup,
    rudder: rudderPivot,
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
      lanternLight.intensity = 1.25 * flicker;
      M.lampGlass.emissiveIntensity = 1.8 * flicker;
      M.lampGlass.opacity = .82 + flicker * .08;
      lanternSprite.material.opacity = .17 + flicker * .07;
      lanternSprite.scale.setScalar(.58 + flicker * .16);
      cabinLight.intensity = .6 + Math.sin(time * 1.7 + .4) * .04 + Math.sin(time * 9.1) * .018;
      M.glassGlow.emissiveIntensity = .35 + Math.sin(time * 3.3) * .05;

      lampSwing.rotation.z = Math.sin(time * 1.22 + 1.3) * .03 + Math.sin(time * 2.7) * .01;
      lampSwing.rotation.x = Math.sin(time * .9 + .2) * .018;

      for (let i = 0; i < fenderGroups.length; i++) {
        const fg = fenderGroups[i];
        fg.rotation.z = fg.userData.baseZ + Math.sin(time * 1.31 + i * 1.73) * .03 + Math.sin(time * .57 + i * .9) * .014;
        fg.rotation.x = Math.sin(time * .83 + i * 1.2) * .024;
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
