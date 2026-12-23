import * as THREE from 'three';
import { RNG, makeCanvas, canvasTexture, fbm, clamp } from './utils.js';

function grainLine(ctx, rng, x, height, strength) {
  const wobble = rng.range(2, 13);
  const phase = rng.range(0, Math.PI * 2);
  const freq = rng.range(.003, .012);
  ctx.beginPath();
  for (let y = -10; y <= height + 10; y += 8) {
    const xx = x + Math.sin(y * freq + phase) * wobble + Math.sin(y * .05 + phase) * .8;
    if (y === -10) ctx.moveTo(xx, y);
    else ctx.lineTo(xx, y);
  }
  ctx.strokeStyle = strength;
  ctx.lineWidth = rng.range(.4, 2.3);
  ctx.stroke();
}

function addKnot(ctx, x, y, r, colors) {
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.ellipse(x, y, r * (1 + i * .14), r * .38 * (1 + i * .1), .2, 0, Math.PI * 2);
    ctx.strokeStyle = colors[i % colors.length];
    ctx.lineWidth = .8;
    ctx.stroke();
  }
}

function makeWood({ base = '#4b2117', dark = '#2b100c', light = '#7d402b', size = 1024, seed = 9, knots = 3 } = {}) {
  const rng = new RNG(seed);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createLinearGradient(0, 0, size, size * .8);
  grad.addColorStop(0, 'rgba(255,180,120,.09)');
  grad.addColorStop(.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(20,4,2,.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 76; i++) {
    const x = rng.range(-30, size + 30);
    ctx.globalAlpha = rng.range(.16, .5);
    grainLine(ctx, rng, x, size, rng.pick([dark, base, light, '#5d2c1d']));
  }

  for (let i = 0; i < 5; i++) {
    const y = rng.range(0, size);
    const grad2 = ctx.createLinearGradient(0, y, 0, y + rng.range(20, 100));
    grad2.addColorStop(0, 'rgba(255,180,130,0)');
    grad2.addColorStop(.5, 'rgba(255,170,115,.06)');
    grad2.addColorStop(1, 'rgba(255,180,130,0)');
    ctx.fillStyle = grad2;
    ctx.fillRect(0, y, size, 90);
  }

  ctx.globalAlpha = 1;
  for (let i = 0; i < knots; i++) {
    addKnot(ctx, rng.range(80, size - 80), rng.range(80, size - 80), rng.range(10, 25), [
      'rgba(25,7,4,.4)', 'rgba(255,170,105,.08)', 'rgba(20,6,4,.25)'
    ]);
  }

  const fine = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < fine.data.length; i += 4) {
    const n = (rng.next() - .5) * 10;
    fine.data[i] += n;
    fine.data[i + 1] += n * .8;
    fine.data[i + 2] += n * .6;
  }
  ctx.putImageData(fine, 0, 0);
  return canvas;
}

function makeDeckWood() {
  const size = 1024;
  const rng = new RNG(33);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#8b5e39';
  ctx.fillRect(0, 0, size, size);
  const planks = 8;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const offset = rng.range(-30, 30);
    ctx.fillStyle = `rgba(${rng.range(130, 170) | 0},${rng.range(85, 115) | 0},${rng.range(50, 70) | 0},.12)`;
    ctx.fillRect(p * pw, 0, pw, size);
    for (let i = 0; i < 32; i++) {
      const x = p * pw + rng.range(3, pw - 3);
      ctx.globalAlpha = rng.range(.12, .35);
      grainLine(ctx, rng, x, size, rng.pick(['#5b3922', '#c08b59', '#74482c', '#a46e45']));
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(18,12,8,.72)';
    ctx.fillRect(p * pw, 0, 3, size);
    ctx.fillStyle = 'rgba(238,199,150,.12)';
    ctx.fillRect(p * pw + 3, 0, 1, size);
    ctx.save();
    ctx.translate(p * pw + pw * .5 + offset, 0);
    ctx.fillStyle = 'rgba(28,18,11,.3)';
    for (let y = 40; y < size; y += 128) ctx.fillRect(-1, y, 2, 9);
    ctx.restore();
  }
  const v = ctx.createLinearGradient(0, 0, 0, size);
  v.addColorStop(0, 'rgba(255,214,163,.12)');
  v.addColorStop(.6, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(20,10,5,.18)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function makeBark() {
  const w = 512, h = 1024;
  const rng = new RNG(44);
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = '#3e352a';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) {
    const x = rng.range(0, w);
    ctx.beginPath();
    for (let y = -20; y < h + 20; y += 20) {
      const xx = x + Math.sin(y * .013 + i) * rng.range(2, 9);
      if (y < 0) ctx.moveTo(xx, y);
      else ctx.lineTo(xx, y);
    }
    ctx.strokeStyle = rng.pick(['rgba(15,13,10,.45)', 'rgba(85,74,55,.4)', 'rgba(55,59,43,.36)', 'rgba(150,130,97,.14)']);
    ctx.lineWidth = rng.range(.5, 3.5);
    ctx.stroke();
  }
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = rng.pick(['rgba(107,107,66,.16)', 'rgba(135,122,82,.12)', 'rgba(25,28,19,.2)']);
    ctx.beginPath();
    ctx.ellipse(rng.range(0, w), rng.range(0, h), rng.range(3, 19), rng.range(24, 100), rng.range(-.2, .2), 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

function makeLeafCluster() {
  const s = 640;
  const rng = new RNG(761);
  const { canvas, ctx } = makeCanvas(s, s);
  ctx.clearRect(0, 0, s, s);
  const cx = s * .5, cy = s * .52;

  // A few branchlets behind the leaves.
  ctx.lineCap = 'round';
  for (let b = 0; b < 9; b++) {
    const a = rng.range(0, Math.PI * 2);
    const len = rng.range(s * .12, s * .35);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(cx + Math.cos(a - .35) * len * .55, cy + Math.sin(a - .35) * len * .55, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.strokeStyle = 'rgba(61,47,32,.56)';
    ctx.lineWidth = rng.range(2, 5);
    ctx.stroke();
  }

  const palette = [
    ['#1d4329', '#39683e'], ['#234b2c', '#4d824b'], ['#2e5831', '#6d8f51'],
    ['#355d30', '#859c5e'], ['#405f2e', '#a6ac68'], ['#5c6732', '#bdaa68'],
  ];
  const count = 240;
  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const radius = Math.pow(rng.next(), .55) * s * .37;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius * .76;
    const rot = angle + Math.PI * .5 + rng.range(-1.1, 1.1);
    const length = rng.range(s * .032, s * .082);
    const width = length * rng.range(.24, .44);
    const pal = palette[Math.min(palette.length - 1, Math.floor(rng.range(0, palette.length)))];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const grad = ctx.createLinearGradient(0, -length, 0, length * .1);
    grad.addColorStop(0, pal[1]);
    grad.addColorStop(.7, pal[0]);
    grad.addColorStop(1, '#12291a');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(width, -length * .32, width * .72, -length * .8, 0, -length);
    ctx.bezierCurveTo(-width * .72, -length * .8, -width, -length * .32, 0, 0);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(192,192,130,.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -length * .05);
    ctx.lineTo(rng.range(-1, 1), -length * .92);
    ctx.strokeStyle = 'rgba(216,210,158,.22)';
    ctx.lineWidth = rng.range(.7, 1.4);
    ctx.stroke();
    ctx.restore();
  }

  // Golden rim-light accents.
  for (let i = 0; i < 14; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(s * .18, s * .34);
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r * .7, rng.range(5, 18), rng.range(2, 6), a, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,193,123,.12)';
    ctx.fill();
  }
  return canvas;
}

function makeFern() {
  const s = 512;
  const { canvas, ctx } = makeCanvas(s, s);
  const rng = new RNG(311);
  const cx = s * .5, cy = s;
  ctx.lineCap = 'round';
  for (let stem = 0; stem < 9; stem++) {
    const a = -Math.PI * .5 + rng.range(-.95, .95);
    const len = rng.range(s * .5, s * .92);
    const segs = 11;
    ctx.beginPath();
    ctx.moveTo(cx + rng.range(-12, 12), cy);
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const x = cx + Math.cos(a) * len * t + Math.sin(t * 5 + stem) * 8 * t;
      const y = cy + Math.sin(a) * len * t;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(50,66,33,.68)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 2; i < segs; i++) {
      const t = i / segs;
      const x = cx + Math.cos(a) * len * t + Math.sin(t * 5 + stem) * 8 * t;
      const y = cy + Math.sin(a) * len * t;
      const ll = (1 - t) * rng.range(18, 40) + 5;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a + side * 1.18) * ll * .75, y + Math.sin(a + side * 1.18) * ll * .5, ll * .5, ll * .12, a + side * 1.4, 0, Math.PI * 2);
        ctx.fillStyle = rng.pick(['rgba(71,96,48,.82)', 'rgba(82,108,55,.78)', 'rgba(104,120,62,.7)']);
        ctx.fill();
      }
    }
  }
  return canvas;
}

function makeCushion() {
  const s = 256;
  const { canvas, ctx } = makeCanvas(s, s);
  const rng = new RNG(6);
  ctx.fillStyle = '#6e2b2b';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 5000; i++) {
    const x = rng.range(0, s), y = rng.range(0, s);
    ctx.fillStyle = rng.next() > .5 ? 'rgba(255,186,150,.035)' : 'rgba(35,8,8,.05)';
    ctx.fillRect(x, y, rng.range(1, 3), rng.range(1, 2));
  }
  ctx.strokeStyle = 'rgba(255,204,170,.055)';
  ctx.lineWidth = 1;
  for (let i = 0; i < s; i += 7) {
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
  }
  return canvas;
}

function makeFoam() {
  const s = 512;
  const { canvas, ctx } = makeCanvas(s, s);
  const img = ctx.createImageData(s, s);
  const rng = new RNG(87);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const n = fbm(x * .035, y * .035, 5) * .85 + fbm(x * .15, y * .15, 3) * .3;
      const v = Math.pow(clamp(n - .28, 0, 1), 1.15) * 255;
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 3000; i++) {
    const x = rng.range(0, s), y = rng.range(0, s);
    ctx.fillStyle = `rgba(255,255,255,${rng.range(.04, .17)})`;
    ctx.beginPath();
    ctx.arc(x, y, rng.range(.4, 2.1), 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

export function makeRadialTexture(size = 128, stops = [[0, 'rgba(255,255,255,1)'], [.22, 'rgba(255,255,255,.75)'], [1, 'rgba(255,255,255,0)']]) {
  const { canvas, ctx } = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(canvas, { repeat: [1, 1] });
}

function makeBoatName() {
  const { canvas, ctx } = makeCanvas(768, 192);
  ctx.clearRect(0, 0, 768, 192);
  ctx.font = '400 76px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '18px';
  const grad = ctx.createLinearGradient(0, 45, 0, 150);
  grad.addColorStop(0, '#f9dfb1');
  grad.addColorStop(.45, '#c79754');
  grad.addColorStop(1, '#7a5128');
  ctx.fillStyle = grad;
  ctx.fillText('MANGROVE', 350, 98);
  ctx.strokeStyle = 'rgba(60,36,16,.5)';
  ctx.lineWidth = 1;
  ctx.font = 'italic 25px Georgia, serif';
  ctx.fillStyle = 'rgba(238,203,149,.6)';
  ctx.fillText('— ESTUARY No. 7 —', 380, 156);
  return canvasTexture(canvas, { repeat: [1, 1], anisotropy: 8 });
}

function makeGaugeFace() {
  const s = 256;
  const { canvas, ctx } = makeCanvas(s, s);
  ctx.clearRect(0, 0, s, s);
  const cx = s / 2, cy = s / 2;
  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, s * .46);
  grad.addColorStop(0, '#e9dfc7');
  grad.addColorStop(.72, '#d6c7a8');
  grad.addColorStop(1, '#9f8b6b');
  ctx.beginPath(); ctx.arc(cx, cy, s * .46, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(50,40,26,.8)'; ctx.lineWidth = 5; ctx.stroke();
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI * .75 + i / 40 * Math.PI * 1.5;
    const r1 = i % 5 === 0 ? s * .33 : s * .38;
    const r2 = s * .4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.strokeStyle = i > 32 ? 'rgba(122,42,24,.9)' : 'rgba(45,35,24,.8)';
    ctx.lineWidth = i % 5 === 0 ? 2.5 : 1;
    ctx.stroke();
  }
  ctx.font = '600 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(51,41,26,.8)';
  ctx.fillText('RPM ×100', cx, cy + 31);
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillText('MANGROVE', cx, cy - 23);
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#53422d'; ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#e9dfc7'; ctx.fill();
  return canvasTexture(canvas, { repeat: [1, 1], anisotropy: 8 });
}

export function createMaterials(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const hullCanvas = makeWood({ base: '#4b2117', dark: '#24100b', light: '#8a4d31', seed: 13, knots: 2 });
  const hullMap = canvasTexture(hullCanvas, { repeat: [1.2, 1], anisotropy: aniso });
  const hullBump = canvasTexture(hullCanvas, { repeat: [1.2, 1], colorSpace: THREE.NoColorSpace, anisotropy: aniso });
  const deckCanvas = makeDeckWood();
  const deckMap = canvasTexture(deckCanvas, { repeat: [1, 3], anisotropy: aniso });
  const teakCanvas = makeWood({ base: '#7b4f2c', dark: '#4c2d18', light: '#b98650', seed: 62, knots: 1 });
  const teakMap = canvasTexture(teakCanvas, { repeat: [1, 1.6], anisotropy: aniso });
  const barkCanvas = makeBark();
  const barkMap = canvasTexture(barkCanvas, { repeat: [1.8, 2.5], anisotropy: aniso });
  const barkBump = canvasTexture(barkCanvas, { repeat: [1.8, 2.5], colorSpace: THREE.NoColorSpace, anisotropy: aniso });
  const leafMap = canvasTexture(makeLeafCluster(), { repeat: [1, 1], anisotropy: aniso });
  leafMap.wrapS = leafMap.wrapT = THREE.ClampToEdgeWrapping;
  const fernMap = canvasTexture(makeFern(), { repeat: [1, 1], anisotropy: aniso });
  fernMap.wrapS = fernMap.wrapT = THREE.ClampToEdgeWrapping;
  const cushionMap = canvasTexture(makeCushion(), { repeat: [3, 3], anisotropy: aniso });
  const foamMap = canvasTexture(makeFoam(), { repeat: [2, 2], colorSpace: THREE.NoColorSpace, anisotropy: aniso });
  const nameMap = makeBoatName();
  const gaugeMap = makeGaugeFace();

  const standard = (opts) => new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, ...opts });

  const boat = {
    hull: standard({
      map: hullMap,
      bumpMap: hullBump,
      bumpScale: .022,
      vertexColors: true,
      roughness: .38,
      metalness: .04,
      envMapIntensity: .85,
    }),
    hullInner: standard({ color: 0x4a2a1d, map: teakMap, roughness: .65, side: THREE.BackSide, bumpMap: hullBump, bumpScale: .01 }),
    teak: standard({ color: 0xd5b28a, map: teakMap, roughness: .5, bumpMap: hullBump, bumpScale: .012 }),
    deck: standard({ map: deckMap, color: 0xc7a77d, roughness: .58, metalness: .02 }),
    mahogany: standard({ map: hullMap, color: 0xb98b66, roughness: .33, metalness: .05, envMapIntensity: 1 }),
    darkWood: standard({ map: hullMap, color: 0x6e4b37, roughness: .45 }),
    creamPaint: standard({ color: 0xd9ccb2, roughness: .55, metalness: .05 }),
    creamGloss: standard({ color: 0xe7dcc4, roughness: .24, metalness: .08, envMapIntensity: 1 }),
    brass: standard({ color: 0xb1864e, roughness: .24, metalness: .95, envMapIntensity: 1.35 }),
    bronze: standard({ color: 0x6d4c2f, roughness: .35, metalness: .9 }),
    chrome: standard({ color: 0xcbd1cd, roughness: .11, metalness: 1, envMapIntensity: 1.6 }),
    steel: standard({ color: 0x6a706b, roughness: .4, metalness: .8 }),
    rubber: standard({ color: 0x171918, roughness: .86 }),
    cushion: standard({ map: cushionMap, color: 0xb87368, roughness: .93 }),
    cushionLight: standard({ map: cushionMap, color: 0xd1b99b, roughness: .95 }),
    canvasCloth: standard({ color: 0xbda98a, roughness: .98, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xbdd2ca,
      roughness: .08,
      metalness: .05,
      transparent: true,
      opacity: .24,
      side: THREE.DoubleSide,
      depthWrite: false,
      envMapIntensity: 1.8,
      clearcoat: 1,
      clearcoatRoughness: .06,
    }),
    glassDark: new THREE.MeshPhysicalMaterial({
      color: 0x233d38,
      roughness: .1,
      transparent: true,
      opacity: .52,
      depthWrite: false,
      envMapIntensity: 1,
      clearcoat: 1,
    }),
    lampGlass: new THREE.MeshStandardMaterial({
      color: 0xffb96b,
      emissive: 0xff8f3d,
      emissiveIntensity: 7,
      roughness: .25,
      transparent: true,
      opacity: .8,
    }),
    rope: standard({ color: 0x9d8660, roughness: .95 }),
    ropeDark: standard({ color: 0x64533c, roughness: .95 }),
    gauge: new THREE.MeshBasicMaterial({ map: gaugeMap, transparent: true, color: 0xffffff }),
    name: new THREE.MeshBasicMaterial({ map: nameMap, transparent: true, depthWrite: false, toneMapped: false }),
    redLight: new THREE.MeshStandardMaterial({ color: 0x8e2820, emissive: 0xff3b1a, emissiveIntensity: 1.5, roughness: .3 }),
    greenLight: new THREE.MeshStandardMaterial({ color: 0x1d5a33, emissive: 0x38ff80, emissiveIntensity: 1.2, roughness: .3 }),
    flag: standard({ color: 0xb44d35, roughness: .9, side: THREE.DoubleSide }),
  };

  const world = {
    mud: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96, metalness: 0 }),
    bark: standard({
      map: barkMap, bumpMap: barkBump, bumpScale: .035, vertexColors: true, roughness: .94,
      emissive: 0x2b2118, emissiveIntensity: .7,
    }),
    leaf: standard({
      map: leafMap,
      alphaTest: .28,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: .87,
      metalness: 0,
      envMapIntensity: .55,
      emissive: 0x142a18,
      emissiveIntensity: .85,
    }),
    leafFar: standard({
      map: leafMap,
      alphaTest: .3,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: .95,
      envMapIntensity: .35,
      emissive: 0x142a18,
      emissiveIntensity: .8,
    }),
    fern: standard({ map: fernMap, alphaTest: .3, side: THREE.DoubleSide, vertexColors: true, roughness: .95 }),
    pneumatophore: standard({ color: 0x554b36, roughness: .95 }),
    deadwood: standard({ color: 0x5b4b38, roughness: .98 }),
    rock: standard({ color: 0x5f5a49, roughness: .92 }),
    shade: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .18, depthWrite: false }),
    lanternGlow: new THREE.MeshBasicMaterial({ color: 0xffb76b, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false }),
  };

  return {
    boat,
    world,
    textures: { hullMap, hullBump, deckMap, teakMap, barkMap, leafMap, fernMap, foamMap, nameMap, gaugeMap, cushionMap },
  };
}
