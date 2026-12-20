import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));
export const dampAngle = (current, target, lambda, dt) => {
  let delta = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
};
export const randRange = (rng, a, b) => a + (b - a) * rng();
export const chance = (rng, p) => rng() < p;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed = 1) { this.random = mulberry32(seed); }
  next() { return this.random(); }
  range(a, b) { return a + (b - a) * this.random(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.random() * arr.length)]; }
  sign() { return this.random() < .5 ? -1 : 1; }
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, y, octaves = 4, lacunarity = 2.02, gain = .5) {
  let amp = .5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq) * amp;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

export function seededTurbulence(x, y, octaves = 3) {
  return fbm(x + 13.7, y - 8.1, octaves) * 2 - 1;
}

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

export function canvasTexture(canvas, { repeat = [1, 1], colorSpace = THREE.SRGBColorSpace, anisotropy = 4 } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.colorSpace = colorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function rgba(r, g, b, a = 1) {
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

export function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return { r: c.r * 255, g: c.g * 255, b: c.b * 255 };
}

/**
 * Small deterministic geometry accumulator. Used for tree archetypes and
 * other organic forms where hundreds of individual meshes would be wasteful.
 */
export class GeoBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
    this.vertexCount = 0;
  }

  vertex(p, n, uv, color) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.uvs.push(uv.x, uv.y);
    this.colors.push(color.r, color.g, color.b);
    return this.vertexCount++;
  }

  addQuad(a, b, c, d, normal, color, uvs) {
    const base = this.vertexCount;
    const n = normal || new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
    const uvA = uvs?.[0] || new THREE.Vector2(0, 0);
    const uvB = uvs?.[1] || new THREE.Vector2(1, 0);
    const uvC = uvs?.[2] || new THREE.Vector2(1, 1);
    const uvD = uvs?.[3] || new THREE.Vector2(0, 1);
    this.vertex(a, n, uvA, color);
    this.vertex(b, n, uvB, color);
    this.vertex(c, n, uvC, color);
    this.vertex(d, n, uvD, color);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  addCard(center, width, height, rotation, color, tilt = 0, uvScale = 1) {
    const w = new THREE.Vector3(Math.cos(rotation), 0, Math.sin(rotation)).normalize();
    const forward = new THREE.Vector3(Math.cos(rotation + Math.PI / 2), 0, Math.sin(rotation + Math.PI / 2));
    const h = new THREE.Vector3(0, Math.cos(tilt), 0).addScaledVector(forward, Math.sin(tilt)).normalize();
    const a = center.clone().addScaledVector(w, -width / 2).addScaledVector(h, -height / 2);
    const b = center.clone().addScaledVector(w, width / 2).addScaledVector(h, -height / 2);
    const c = center.clone().addScaledVector(w, width / 2).addScaledVector(h, height / 2);
    const d = center.clone().addScaledVector(w, -width / 2).addScaledVector(h, height / 2);
    const normal = new THREE.Vector3().crossVectors(w, h).normalize();
    const uvs = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(uvScale, 0),
      new THREE.Vector2(uvScale, uvScale),
      new THREE.Vector2(0, uvScale),
    ];
    this.addQuad(a, b, c, d, normal, color, uvs);
  }

  addTube(points, radii, radialSegments = 6, colorStart = new THREE.Color(0x4a3a2c), colorEnd = colorStart) {
    if (points.length < 2) return;
    const tangent = new THREE.Vector3();
    const normalRef = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const tangentRef = new THREE.Vector3(0, 1, 0);
    const tmp = new THREE.Vector3();
    const start = this.vertexCount;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      tangent.subVectors(next, prev).normalize();
      const ref = Math.abs(tangent.y) > .92 ? new THREE.Vector3(1, 0, 0) : tangentRef;
      normalRef.crossVectors(tangent, ref).normalize();
      binormal.crossVectors(tangent, normalRef).normalize();
      const radius = Array.isArray(radii) ? radii[Math.min(i, radii.length - 1)] : radii;
      const color = colorStart.clone().lerp(colorEnd, i / Math.max(1, points.length - 1));

      for (let j = 0; j < radialSegments; j++) {
        const a = (j / radialSegments) * Math.PI * 2;
        const nx = Math.cos(a) * normalRef.x + Math.sin(a) * binormal.x;
        const ny = Math.cos(a) * normalRef.y + Math.sin(a) * binormal.y;
        const nz = Math.cos(a) * normalRef.z + Math.sin(a) * binormal.z;
        tmp.set(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
        this.vertex(
          tmp,
          new THREE.Vector3(nx, ny, nz),
          new THREE.Vector2(j / radialSegments, (i / Math.max(1, points.length - 1)) * 3),
          color
        );
      }
    }

    for (let i = 0; i < points.length - 1; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const j2 = (j + 1) % radialSegments;
        const a = start + i * radialSegments + j;
        const b = start + i * radialSegments + j2;
        const c = start + (i + 1) * radialSegments + j2;
        const d = start + (i + 1) * radialSegments + j;
        this.indices.push(a, b, c, a, c, d);
      }
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export function mergeGeometries(geometries) {
  const builder = new GeoBuilder();
  for (const g of geometries) {
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const col = g.getAttribute('color');
    const index = g.getIndex();
    const base = builder.vertexCount;
    for (let i = 0; i < pos.count; i++) {
      builder.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      builder.normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      builder.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      builder.colors.push(col ? col.getX(i) : 1, col ? col.getY(i) : 1, col ? col.getZ(i) : 1);
      builder.vertexCount++;
    }
    if (index) {
      for (let i = 0; i < index.count; i++) builder.indices.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) builder.indices.push(base + i);
    }
    g.dispose();
  }
  return builder.build();
}

export function catmullRom(points, t) {
  const n = points.length;
  const p = clamp(t, 0, 1) * (n - 1);
  const i = Math.min(Math.floor(p), n - 2);
  const f = p - i;
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(n - 1, i + 2)];
  const f2 = f * f, f3 = f2 * f;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * f +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * f3
  );
}

export function createRoundedBox(width, height, depth, radius = .04, segments = 2) {
  const shape = new THREE.Shape();
  const w = width / 2 - radius;
  const h = height / 2 - radius;
  shape.moveTo(-w, -height / 2);
  shape.lineTo(w, -height / 2);
  shape.quadraticCurveTo(width / 2, -height / 2, width / 2, -h);
  shape.lineTo(width / 2, h);
  shape.quadraticCurveTo(width / 2, height / 2, w, height / 2);
  shape.lineTo(-w, height / 2);
  shape.quadraticCurveTo(-width / 2, height / 2, -width / 2, h);
  shape.lineTo(-width / 2, -h);
  shape.quadraticCurveTo(-width / 2, -height / 2, -w, -height / 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: segments,
    steps: 1,
    bevelSize: radius * .55,
    bevelThickness: radius * .55,
    curveSegments: 5,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(0);
  return geometry;
}

export function disposeObject(object) {
  object.traverse(child => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach(m => {
        Object.values(m).forEach(v => { if (v?.isTexture) v.dispose(); });
        m.dispose();
      });
    }
  });
}
