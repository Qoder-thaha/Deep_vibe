/* EMBERDEEP — build.js
   Turns a generated level into geometry. Everything is hand-built from
   triangles (no models, no textures): a tiny mesh kit (boxes, prisms, lathe
   shapes, icospheres), one lighting material, and a build-time "bake" that
   pre-computes the glow of every torch, crystal and lava pool into vertex
   attributes so the scene needs only one real shadow-casting light: the
   player's lantern. */
(function (global) {
  'use strict';
  const ED = global.ED, U = ED.util, D = ED.dungeon, TAU = U.TAU;

  /* ---------- one mood per stratum ---------- */
  const PAL = [
    { name: 'The Mouth', floor: 0x5d564b, wall: 0x4d463d, top: 0x5f7a3c, crystal: 0x5fe6dc, water: 0x0c1b22, moss: 0x5f8a3e },
    { name: 'The Crystal Veins', floor: 0x474f5c, wall: 0x38404d, top: 0x4d5a72, crystal: 0x4fd2ff, water: 0x0a1726, moss: 0x4a6a6a },
    { name: 'The Flooded Halls', floor: 0x3d514d, wall: 0x2f403e, top: 0x42705c, crystal: 0x5cffc4, water: 0x0a201f, moss: 0x3f7a5a },
    { name: 'The Ember Reach', floor: 0x463833, wall: 0x342925, top: 0x5a3024, crystal: 0xff8a3a, water: 0x140d0b, moss: 0x3a2a22 },
    { name: 'The Hollow Throne', floor: 0x3e3652, wall: 0x2d2740, top: 0x4a3d66, crystal: 0xb48cff, water: 0x0c0a1c, moss: 0x4a3a6a }
  ];
  for (const p of PAL) { p.f = U.hexToLinear(p.floor); p.w = U.hexToLinear(p.wall); p.t = U.hexToLinear(p.top); p.c = U.hexToLinear(p.crystal); p.u = U.hexToLinear(p.water); p.m = U.hexToLinear(p.moss); }
  ED.palettes = PAL;
  ED.roman = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'][n - 1] || String(n);

  /* uniforms shared by every material: written once per frame */
  const S = ED.shared = { uFlicker: { value: 1 }, uPulse: { value: 1 }, uTime: { value: 0 } };

  const UP = [0, 1, 0], DOWN = [0, -1, 0];
  const LIN = {
    wood: U.hexToLinear(0x4a3220), woodDark: U.hexToLinear(0x2e1f14), iron: U.hexToLinear(0x4a4c52),
    bone: U.hexToLinear(0xd8d0b8), boneDark: U.hexToLinear(0x8a8068), gold: U.hexToLinear(0xe0a93c), goldDark: U.hexToLinear(0x9a7430),
    clay: U.hexToLinear(0xa8663f), clayPale: U.hexToLinear(0xc9a27a), ember: [1.0, 0.45, 0.1]
  };

  /* ================================================================
     Mesh kit — flat-shaded primitives that append to plain arrays
     ================================================================ */
  class MB {
    constructor() { this.p = []; this.n = []; this.c = []; this.w = []; this.k = []; this.idx = []; this.cur = null; this.attrs = null; }
    /* one flat triangle. col: linear albedo [r,g,b]; ref: which side is "outside";
       warm/cool: self-glow added to the flickering / pulsing light channel */
    tri(a, b, c, col, ref, warm, cool) {
      let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-10) return;
      nx /= l; ny /= l; nz /= l;
      if (nx * ref[0] + ny * ref[1] + nz * ref[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; if (this.cur) for (const key in this.cur) { const v = this.cur[key]; if (v.length) this.cur[key] = [v[0], v[2], v[1]]; } }
      const r = col[0], g = col[1], bl = col[2];
      const wr = warm ? warm[0] : 0, wg = warm ? warm[1] : 0, wb = warm ? warm[2] : 0;
      const kr = cool ? cool[0] : 0, kg = cool ? cool[1] : 0, kb = cool ? cool[2] : 0;
      this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      this.c.push(r, g, bl, r, g, bl, r, g, bl);
      this.w.push(wr, wg, wb, wr, wg, wb, wr, wg, wb);
      this.k.push(kr, kg, kb, kr, kg, kb, kr, kg, kb);
      if (this.cur) for (const key in this.cur) { const v = this.cur[key], arr = this.attrs[key]; if (v.length) arr.push(v[0], v[1], v[2]); else arr.push(v, v, v); }
    }
    quad(a, b, c, d, col, ref, warm, cool) {
      /* keep quads convex-looking: split along the shorter diagonal */
      const d1 = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), d2 = Math.hypot(b[0] - d[0], b[1] - d[1], b[2] - d[2]);
      if (d1 <= d2) { this.tri(a, b, c, col, ref, warm, cool); this.tri(a, c, d, col, ref, warm, cool); }
      else { this.tri(a, b, d, col, ref, warm, cool); this.tri(b, c, d, col, ref, warm, cool); }
    }
    /* fan; ref = desired normal (verts re-wound if needed) */
    poly(pts, col, ref, warm, cool) {
      for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], col, ref, warm, cool);
    }
    /* smooth vertex + indexed triangle (used by the floor) */
    vert(x, y, z, nx, ny, nz, col, ao) {
      const i = this.p.length / 3;
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0] * ao, col[1] * ao, col[2] * ao);
      this.w.push(0, 0, 0); this.k.push(0, 0, 0);
      return i;
    }
    trii(a, b, c) { this.idx.push(a, b, c); }
    /* box, centre (x,y,z), full size (sx,sy,sz), rotated about Y by yaw */
    box(x, y, z, sx, sy, sz, col, yaw, warm, cool) {
      if (typeof yaw !== 'number') { cool = warm; warm = yaw; yaw = 0; }          // glow passed without a rotation
      const hx = sx / 2, hy = sy / 2, hz = sz / 2, c = yaw ? Math.cos(yaw) : 1, s = yaw ? Math.sin(yaw) : 0;
      const P = (px, py, pz) => [x + px * c + pz * s, y + py, z - px * s + pz * c];
      const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), P(-hx, hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), P(-hx, hy, hz)];
      const R = (px, pz) => [px * c + pz * s, 0, -px * s + pz * c];
      this.quad(v[0], v[3], v[7], v[4], col, R(-1, 0), warm, cool);
      this.quad(v[1], v[5], v[6], v[2], col, R(1, 0), warm, cool);
      this.quad(v[0], v[4], v[5], v[1], col, R(0, -1), warm, cool);
      this.quad(v[3], v[2], v[6], v[7], col, R(0, 1), warm, cool);
      this.quad(v[4], v[7], v[6], v[5], col, UP, warm, cool);
      this.quad(v[0], v[1], v[2], v[3], col, DOWN, warm, cool);
    }
    /* cylinder / cone along Y: centre (x,y,z), height h, radius bottom r0 / top r1 */
    cyl(x, y, z, r0, r1, h, n, col, yaw, warm, cool) {
      const y0 = y - h / 2, y1 = y + h / 2, a = yaw || 0;
      for (let i = 0; i < n; i++) {
        const a0 = a + (i / n) * TAU, a1 = a + ((i + 1) / n) * TAU;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b0 = [x + c0 * r0, y0, z + s0 * r0], b1 = [x + c1 * r0, y0, z + s1 * r0];
        const t0 = [x + c0 * r1, y1, z + s0 * r1], t1 = [x + c1 * r1, y1, z + s1 * r1];
        const ref = [c0 + c1, 0, s0 + s1];
        if (r1 > 1e-5) this.quad(b0, b1, t1, t0, col, ref, warm, cool); else this.tri(b0, b1, t0, col, ref, warm, cool);
        if (r1 > 1e-5) this.tri([x, y1, z], t1, t0, col, UP, warm, cool);
        if (r0 > 1e-5) this.tri([x, y0, z], b0, b1, col, DOWN, warm, cool);
      }
    }
    /* tapered prism between two arbitrary points; n sides; flat squashes the section */
    tube(p0, p1, r0, r1, n, col, warm, cool, caps, flat) {
      let ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      /* basis u,v perpendicular to the axis */
      let ux, uy, uz;
      if (Math.abs(ay) < 0.9) { ux = -az; uy = 0; uz = ax; } else { ux = 1; uy = 0; uz = 0; }
      let ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
      const f = flat === undefined ? 1 : flat;
      const ring = (p, r, i) => {
        const an = (i / n) * TAU, ca = Math.cos(an) * r, sa = Math.sin(an) * r * f;
        return [p[0] + ux * ca + vx * sa, p[1] + uy * ca + vy * sa, p[2] + uz * ca + vz * sa];
      };
      for (let i = 0; i < n; i++) {
        const b0 = ring(p0, r0, i), b1 = ring(p0, r0, i + 1), t0 = ring(p1, r1, i), t1 = ring(p1, r1, i + 1);
        const ref = [(b0[0] + b1[0]) / 2 - p0[0] + (t1[0] + t0[0]) / 2 - p1[0], (b0[1] + b1[1]) / 2 - p0[1] + (t1[1] + t0[1]) / 2 - p1[1], (b0[2] + b1[2]) / 2 - p0[2] + (t1[2] + t0[2]) / 2 - p1[2]];
        if (r1 > 1e-5) this.quad(b0, b1, t1, t0, col, ref, warm, cool); else this.tri(b0, b1, t0, col, ref, warm, cool);
        if (caps) {
          if (r1 > 1e-5) this.tri(p1, t1, t0, col, [ax, ay, az], warm, cool);
          if (r0 > 1e-5) this.tri(p0, b0, b1, col, [-ax, -ay, -az], warm, cool);
        }
      }
    }
    /* lumpy sphere; jitter and seed give every rock its own shape */
    ico(x, y, z, r, col, detail, jitter, seed, warm, cool, sx, sy, sz) {
      const L = ICO[Math.min(detail, 2)], vs = L.v, fs = L.f;
      sx = sx || 1; sy = sy || 1; sz = sz || 1;
      const pts = new Array(vs.length);
      for (let i = 0; i < vs.length; i++) {
        const v = vs[i], j = jitter ? 1 + (U.hash2(i, seed, 61) - 0.5) * jitter : 1;
        pts[i] = [x + v[0] * r * j * sx, y + v[1] * r * j * sy, z + v[2] * r * j * sz];
      }
      for (const f of fs) {
        const a = pts[f[0]], b = pts[f[1]], c = pts[f[2]];
        this.tri(a, b, c, col, [(a[0] + b[0] + c[0]) / 3 - x, (a[1] + b[1] + c[1]) / 3 - y, (a[2] + b[2] + c[2]) / 3 - z], warm, cool);
      }
    }
    /* surface of revolution: profile [[radius, height], ...] bottom to top.
       With `phase`, per-vertex flame attributes are written (aH = height fraction). */
    lathe(x, y, z, profile, n, colFn, jitter, seed, warm, cool, phase) {
      if (jitter === undefined) jitter = 0;
      if (seed === undefined) seed = 0;
      const top = profile[profile.length - 1][1];
      const ring = (j, i) => {
        const an = (i / n) * TAU, r = profile[j][0] * (j === profile.length - 1 ? 1 : 1 + (U.hash2(i * 7 + j, seed, 71) - 0.5) * jitter);
        return [x + Math.cos(an) * r, y + profile[j][1], z + Math.sin(an) * r];
      };
      const set = (h0, h1, h2) => { this.cur = phase === undefined ? null : { aPhase: phase, aH: [h0, h1, h2] }; };
      for (let j = 0; j < profile.length - 1; j++) {
        const c0 = colFn(j / (profile.length - 1)), c1 = colFn((j + 1) / (profile.length - 1));
        const h0 = profile[j][1] / top, h1 = profile[j + 1][1] / top;
        const dr = profile[j + 1][0] - profile[j][0], dy = profile[j + 1][1] - profile[j][1];
        const len = Math.hypot(dr, dy) || 1;
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * TAU + Math.PI / n, ref = [Math.cos(a0) * dy / len, -dr / len, Math.sin(a0) * dy / len];
          const b0 = ring(j, i), b1 = ring(j, i + 1), t0 = ring(j + 1, i), t1 = ring(j + 1, i + 1);
          if (profile[j + 1][0] < 1e-5) { set(h0, h0, h1); this.tri(b0, b1, t0, c0, ref, warm, cool); }
          else if (profile[j][0] < 1e-5) { set(h0, h1, h1); this.tri(b0, t1, t0, c1, ref, warm, cool); }
          else { set(h0, h0, h1); this.tri(b0, b1, t1, c0, ref, warm, cool); set(h0, h1, h1); this.tri(b0, t1, t0, c1, ref, warm, cool); }
        }
      }
      this.cur = null;
    }
    /* flat disc facing up; rf(angle) returns the radius */
    disc(x, y, z, rf, n, col, warm, cool) {
      const pts = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r = rf(a); pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]); }
      this.poly(pts, col, UP, warm, cool);
    }
    geometry() {
      if (this.p.includes(NaN)) console.warn('EMBERDEEP: a mesh builder produced NaN coordinates\n' + new Error().stack.split('\n').slice(2, 5).join('\n'));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
      g.setAttribute('aWarm', new THREE.BufferAttribute(new Float32Array(this.w), 3));
      g.setAttribute('aCool', new THREE.BufferAttribute(new Float32Array(this.k), 3));
      if (this.attrs) for (const key in this.attrs) g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(this.attrs[key]), 1));
      if (this.idx.length) g.setIndex(this.idx);
      g.computeBoundingSphere();
      return g;
    }
  }
  /* unit icospheres at three resolutions, built once */
  const ICO = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const norm = (p) => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; };
    const levels = [{ v: [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm),
      f: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] }];
    for (let d = 0; d < 2; d++) {
      const prev = levels[d], v = prev.v.slice(), f = [], cache = new Map();
      const mid = (a, b) => {
        const key = a < b ? a * 4096 + b : b * 4096 + a;
        if (cache.has(key)) return cache.get(key);
        v.push(norm([(prev.v[a][0] + prev.v[b][0]) / 2, (prev.v[a][1] + prev.v[b][1]) / 2, (prev.v[a][2] + prev.v[b][2]) / 2]));
        cache.set(key, v.length - 1);
        return v.length - 1;
      };
      for (const [a, b, c] of prev.f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); f.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      levels.push({ v, f });
    }
    return levels;
  })();
  ED.MB = MB;
  ED.LIN = LIN;

  /* ================================================================
     Materials
     ================================================================ */
  const GLSL_NOISE = `
float edHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float edNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(edHash(i), edHash(i + vec2(1.0, 0.0)), u.x), mix(edHash(i + vec2(0.0, 1.0)), edHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
/* ordered 8x8 dither, 0..1: used to dissolve rock that hides the player */
float edBayer2(vec2 p) { return p.x * 2.0 + p.y * 3.0 - p.x * p.y * 4.0; }
float edBayer8(vec2 p) {
  vec2 q = floor(p);
  return (4.0 * (4.0 * edBayer2(mod(floor(q * 0.25), 2.0)) + edBayer2(mod(floor(q * 0.5), 2.0))) + edBayer2(mod(q, 2.0))) / 64.0 + 0.0078125;
}`;
/* Rock between the camera and the player is dissolved: only what actually covers them on screen.
   That region is the cone from the camera through the player's silhouette, so it narrows toward
   the camera (perspective) instead of widening, and its thickness scales with the distance to the
   camera. Its rim is ragged with world-space noise and cut with a crisp one-pixel anti-aliased
   edge, so walls lose a player-shaped window instead of a huge void or a halftone grid. */
const CUT_GLSL = `{
  vec2 edPa = vWPos.xz - uCutA.xz, edBa = uCutB.xz - uCutA.xz;
  float edLen2 = max(dot(edBa, edBa), 0.01), edRaw = dot(edPa, edBa) / edLen2, edH = clamp(edRaw, 0.0, 1.0);
  vec2 edOff = edPa - edBa * edH;
  float edDist = length(edOff), edNear = 1.0 - edH;      // 1 at the player, 0 at the camera
  float edFoot = edH * uCutB.y;                    // the ray from the camera to the player's feet, at this point
  /* half-width and height of the player's silhouette, converging on the camera */
  float edR = 0.58 * edNear;
  float edY0 = edFoot - 0.24 * edNear, edY1 = edFoot + 1.72 * edNear;
  float edRag = (edNoise(vWPos.xz * 2.1 + vWPos.y * 1.3) - 0.5) * 0.26
              + (edNoise(vWPos.zx * 5.3 + vWPos.y * 3.1) - 0.5) * 0.12;
  /* margin to the rim of the opening: positive means the rock here is dissolved */
  float edM = edR - edDist + edRag * edNear;
  edM = min(edM, vWPos.y - edY0 + edRag * edNear);
  edM = min(edM, edY1 - vWPos.y + edRag * edNear);
  edM = min(edM, edRaw * 12.0);                    // never cut the rock behind the player
  /* only the pixel-wide boundary uses the dither pattern (anti-aliasing); everything deeper is gone */
  float edW = max(fwidth(edM), 0.002);
  float edCov = clamp(0.5 + edM / edW, 0.0, 1.0);
  if (edCov > 0.0 && edBayer8(gl_FragCoord.xy) < edCov) discard;
}`;
/* the same dissolve for the lantern's shadow pass, so removed rock stops casting shadow too */
function cutShadow(mat, ud) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCutA: ud.uCutA, uCutB: ud.uCutB });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = ('varying vec3 vCutW; uniform vec3 uCutA; uniform vec3 uCutB;\n' + GLSL_NOISE + '\n') + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${CUT_GLSL.replace(/vWPos/g, 'vCutW')}`);
  };
  mat.customProgramCacheKey = () => 'edcutshadow';
  return mat;
}
  /* three.js writes the function with a brace in column 0; the lazy match stops there */
  const ATTEN_OLD = /float getDistanceAttenuation\([^)]*\)\s*\{[\s\S]*?\n\}/;
  const ATTEN_NEW = `float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / ( lightDistance * lightDistance + 2.2 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}`;
  let attenWarned = false;

  /* The one lit material. On top of three's standard shading it adds:
     - baked + self-emissive light channels (warm flicker / cool pulse)
     - world-space grain so flat rock does not look like plastic
     - a lantern falloff of 1 / (d^2 + 2.2): a bright pool that sinks into darkness
     - the same curve is used for the baked light and for real lights, so they match */
  ED.makeLit = function (o) {
    o = Object.assign({}, o || {});
    const detail = o.detail !== false; delete o.detail;
    const cut = !!o.cut; delete o.cut;
    const m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.88, metalness: 0 }, o));
    const ud = m.userData;
    /* black, not the Color default (white): these are added to the baked glow every frame */
    ud.uWarm = { value: new THREE.Color(0, 0, 0) }; ud.uCool = { value: new THREE.Color(0, 0, 0) }; ud.uFlash = { value: 0 };
    ud.uCutA = { value: new THREE.Vector3() }; ud.uCutB = { value: new THREE.Vector3(0, 10, 0) };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uWarm: ud.uWarm, uCool: ud.uCool, uFlash: ud.uFlash, uFlicker: S.uFlicker, uPulse: S.uPulse, uCutA: ud.uCutA, uCutB: ud.uCutB });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec3 aWarm; attribute vec3 aCool; uniform vec3 uWarm; uniform vec3 uCool;
varying vec3 vWarm; varying vec3 vCool; varying vec3 vWPos; varying vec3 vWNrm;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vWarm = aWarm + uWarm; vCool = aCool + uCool;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
vec4 edWP = vec4(transformed, 1.0); vec3 edN = normal;
#ifdef USE_INSTANCING
edWP = instanceMatrix * edWP; edN = mat3(instanceMatrix) * edN;
#endif
edWP = modelMatrix * edWP; vWPos = edWP.xyz; vWNrm = normalize(mat3(modelMatrix) * edN);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWarm; varying vec3 vCool; varying vec3 vWPos; varying vec3 vWNrm;
uniform float uFlicker; uniform float uPulse; uniform float uFlash; uniform vec3 uCutA; uniform vec3 uCutB;
${GLSL_NOISE}`)
        .replace('#include <lights_pars_begin>', (() => {
          const src = THREE.ShaderChunk.lights_pars_begin, out = src.replace(ATTEN_OLD, ATTEN_NEW);
          if ((out.match(/return distanceFalloff/g) || []).length !== 1 && !attenWarned) { attenWarned = true; console.warn('EMBERDEEP: light falloff patch did not apply'); }
          return out;
        })())
        .replace('#include <map_fragment>', `#include <map_fragment>
${detail ? `{
  vec3 edW = abs(normalize(vWNrm)); edW /= (edW.x + edW.y + edW.z);
  float edG = edNoise(vWPos.zy * 2.6) * edW.x + edNoise(vWPos.xz * 2.6) * edW.y + edNoise(vWPos.xy * 2.6) * edW.z;
  float edG2 = edNoise(vWPos.zx * 0.55 + 7.3) * edW.x + edNoise(vWPos.xz * 0.55 + 7.3) * edW.y + edNoise(vWPos.yz * 0.55 + 7.3) * edW.z;
  diffuseColor.rgb *= (0.74 + 0.52 * edG) * (0.84 + 0.32 * edG2);
}` : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), uFlash);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * (vWarm * uFlicker + vCool * uPulse) + vec3(uFlash * 0.35);`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${cut ? CUT_GLSL : ''}`);
    };
    m.customProgramCacheKey = () => 'edlit' + (detail ? 'd' : 'p') + (cut ? 'c' : '');
    return m;
  };

  /* water: same material plus animated surface ripples */
  ED.makeWater = function (o) {
    const m = ED.makeLit(Object.assign({ detail: false, roughness: 0.12, metalness: 0.25 }, o || {}));
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh) => {
      base(sh);
      sh.uniforms.uTime = S.uTime;
      sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 edRp = vWPos.xz * 2.1; float edT = uTime;
  float edA = edNoise(edRp + vec2(edT * 0.32, edT * 0.11)) - edNoise(edRp - vec2(edT * 0.09, edT * 0.27));
  float edB = edNoise(edRp.yx * 1.3 + vec2(-edT * 0.14, edT * 0.24)) - 0.5;
  normal = normalize(normal + vec3(edA, 0.0, edB) * 0.17);
}`);
    };
    m.customProgramCacheKey = () => 'edlitwater';
    return m;
  };

  /* torch flames: unlit, wobbling */
  ED.makeFlame = function () {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true });
    m.color.setRGB(1.6, 1.5, 1.35);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = S.uTime;
      sh.vertexShader = 'uniform float uTime;\nattribute float aPhase;\nattribute float aH;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float edW = sin(uTime * 13.0 + aPhase * 6.2832) * 0.5 + sin(uTime * 21.0 + aPhase * 3.1) * 0.3;
transformed.xz += vec2(edW, cos(uTime * 11.0 + aPhase * 5.0) * 0.6) * 0.05 * aH * aH;
transformed.y *= 1.0 + 0.16 * sin(uTime * 17.0 + aPhase * 9.0);`);
    };
    m.customProgramCacheKey = () => 'edflame';
    return m;
  };

  const FOG_U = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  const FOG_VERT = `
#include <fog_pars_vertex>
varying vec3 vW;
void main() {
  vec4 edWP = modelMatrix * vec4(position, 1.0); vW = edWP.xyz;
  vec4 mvPosition = viewMatrix * edWP;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

  /* molten rock: warped noise veins, slowly crawling */
  ED.makeLava = function () {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(FOG_U(), { uTime: S.uTime }),
      vertexShader: FOG_VERT,
      fragmentShader: `
#include <fog_pars_fragment>
uniform float uTime; varying vec3 vW;
${GLSL_NOISE}
float edFbm(vec2 p) { return edNoise(p) * 0.55 + edNoise(p * 2.1 + 3.7) * 0.3 + edNoise(p * 4.3 + 9.1) * 0.15; }
void main() {
  vec2 p = vW.xz * 0.85; float t = uTime * 0.05;
  float a = edFbm(p + vec2(t, -t * 0.7));
  float b = edFbm(p * 1.6 - vec2(t * 0.8, t * 0.5) + a * 1.6);
  float vein = smoothstep(0.4, 0.52, b);
  float crack = smoothstep(0.52, 0.6, edFbm(p * 3.0 + a * 2.0 + t));
  /* dark crust split by glowing seams: the hot colour stays orange instead of clipping to cream */
  vec3 col = mix(vec3(1.35, 0.36, 0.045), vec3(0.13, 0.016, 0.004), vein);
  col = mix(col, vec3(1.7, 0.82, 0.22), crack * 0.4);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
      fog: true
    });
  };

  /* the column of daylight falling through the cave mouth */
  ED.makeShaft = function () {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: S.uTime, uColor: { value: new THREE.Color(0.62, 0.74, 1.0) } },
      vertexShader: `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      fragmentShader: `
uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
${GLSL_NOISE}
void main() {
  float body = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
  float n = edNoise(vec2(vUv.x * 7.0 + uTime * 0.04, vUv.y * 3.0 - uTime * 0.1)) * 0.6 + edNoise(vec2(vUv.x * 15.0 - uTime * 0.03, vUv.y * 7.0 - uTime * 0.22)) * 0.4;
  float fade = smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.3, vUv.y);
  float a = body * fade * (0.5 + 0.9 * n) * 0.055;
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    });
  };

  /* ================================================================
     Baked light
     ================================================================ */
  const INV_PI = 0.3183;
  function lightAt(l, x, y, z, nx, ny, nz) {
    const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > l.r * l.r) return 0;
    const d = Math.sqrt(d2) || 0.001, q = d / l.r, win = 1 - Math.min(1, q * q * q * q);
    const ndl = l.up ? 0.35 + 0.65 * Math.max(0, ny) : 0.3 + 0.7 * Math.max(0, (dx * nx + dy * ny + dz * nz) / d);
    return l.i * win * win / (d2 + 2.2) * ndl * INV_PI;
  }
  /* occlusion for baking: ignores the last stretch so wall faces do not self-shadow */
  function losBake(lvl, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    const s = 0.4 / d, e = (d - 0.7) / d;
    if (e <= s) return true;
    const n = Math.ceil((e - s) * d / 0.3);
    for (let i = 0; i <= n; i++) {
      const t = s + ((i / n) * (e - s));
      if (!D.isWalkable(lvl, Math.floor(ax + dx * t), Math.floor(az + dz * t))) return false;
    }
    return true;
  }
  function bakeMesh(mb, lvl, grid) {
    const W = lvl.w, nv = mb.p.length / 3;
    for (let v = 0; v < nv; v++) {
      const x = mb.p[v * 3], y = mb.p[v * 3 + 1], z = mb.p[v * 3 + 2];
      const cands = grid[Math.floor(z) * W + Math.floor(x)];
      if (!cands) continue;
      const nx = mb.n[v * 3], ny = mb.n[v * 3 + 1], nz = mb.n[v * 3 + 2];
      let wr = 0, wg = 0, wb = 0, kr = 0, kg = 0, kb = 0;
      for (let i = 0; i < cands.length; i++) {
        const l = cands[i];
        const e = lightAt(l, x, y, z, nx, ny, nz);
        if (e < 0.002 || !losBake(lvl, l.x, l.z, x, z)) continue;
        if (l.g === 0) { wr += l.c[0] * e; wg += l.c[1] * e; wb += l.c[2] * e; }
        else { kr += l.c[0] * e; kg += l.c[1] * e; kb += l.c[2] * e; }
      }
      mb.w[v * 3] += wr; mb.w[v * 3 + 1] += wg; mb.w[v * 3 + 2] += wb;
      mb.k[v * 3] += kr; mb.k[v * 3 + 1] += kg; mb.k[v * 3 + 2] += kb;
    }
  }
  /* per-frame query for things that move: out = { warm: Color, cool: Color } */
  ED.sampleBake = function (lvl, x, y, z, out) {
    let wr = 0, wg = 0, wb = 0, kr = 0, kg = 0, kb = 0;
    const L = lvl.lights;
    for (let i = 0; i < L.length; i++) {
      const l = L[i], e = lightAt(l, x, y, z, 0, 1, 0);
      if (e < 0.002) continue;
      if (l.g === 0) { wr += l.c[0] * e; wg += l.c[1] * e; wb += l.c[2] * e; }
      else { kr += l.c[0] * e; kg += l.c[1] * e; kb += l.c[2] * e; }
    }
    out.warm.setRGB(wr, wg, wb); out.cool.setRGB(kr, kg, kb);
  };

  /* ================================================================
     World
     ================================================================ */
  const CS = [[0, 0], [1, 0], [1, 1], [0, 1]], NB = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const poolR = (p, a) => { const s = p.seed % 10; return p.r * (1 + 0.13 * Math.sin(3 * a + s) + 0.08 * Math.sin(5 * a + 1.7 * s) + 0.05 * Math.sin(7 * a + 0.3 * s)); };
  ED.poolR = poolR;
  const pillarH = (s) => 1.5 + s * 1.2;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

  ED.buildWorld = function (lvl) {
    const pal = PAL[lvl.pi], W = lvl.w, H = lvl.h, T = lvl.tiles, WD = lvl.wallDist;
    const isF = (x, z) => x >= 0 && z >= 0 && x < W && z < H && T[z * W + x] === 1;
    const rock = new MB(), prop = new MB(), floor = new MB(), glow = new MB(), water = new MB(), lava = new MB();
    const flame = new MB(); flame.attrs = { aPhase: [], aH: [] };
    const braziers = [];                 // pillar tops that carry fire
    const stallGlows = [];               // lanterns hanging at the Wickwright's stall

    /* ---- candidate lights per tile ---- */
    const grid = new Array(W * H);
    for (const l of lvl.lights) {
      const R = l.r + 1.5;
      for (let z = Math.max(0, Math.floor(l.z - R)); z <= Math.min(H - 1, Math.ceil(l.z + R)); z++)
        for (let x = Math.max(0, Math.floor(l.x - R)); x <= Math.min(W - 1, Math.ceil(l.x + R)); x++) {
          const i = z * W + x;
          (grid[i] || (grid[i] = [])).push(l);
        }
    }

    /* ---- floor: a gently rumpled surface, dished under pools, dark at the walls ---- */
    const pools = lvl.props.filter((p) => p.k === 'water' || p.k === 'lava');
    const fh = (wx, wz) => {
      let h = 0.05 * (U.noise2(wx * 0.9, wz * 0.9, 5) - 0.5) + 0.024 * (U.noise2(wx * 3.1, wz * 3.1, 6) - 0.5) - 0.01;
      for (const p of pools) {
        const dx = wx - p.x, dz = wz - p.z, d = Math.hypot(dx, dz);
        if (d > p.r * 1.3 + 0.7) continue;
        const R = poolR(p, Math.atan2(dz, dx));
        if (d < R + 0.6) h -= (p.k === 'lava' ? 0.1 : 0.07) * U.smoothstep(R + 0.6, R * 0.5, d);
      }
      return h;
    };
    const wallDist = (wx, wz) => {
      let best = 9;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const X = Math.floor(wx) + dx, Z = Math.floor(wz) + dz;
        if (isF(X, Z)) continue;
        best = Math.min(best, Math.hypot(Math.max(X - wx, 0, wx - X - 1), Math.max(Z - wz, 0, wz - Z - 1)));
      }
      return best;
    };
    const SUB = 3, mossAmt = 0.35;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (!isF(x, z)) continue;
      const base = floor.p.length / 3;
      for (let j = 0; j <= SUB; j++) for (let i = 0; i <= SUB; i++) {
        const wx = x + i / SUB, wz = z + j / SUB, h = fh(wx, wz);
        const e = 0.09;
        let nx = fh(wx - e, wz) - fh(wx + e, wz), nz = fh(wx, wz - e) - fh(wx, wz + e);
        const nl = Math.hypot(nx, 2 * e, nz);
        /* shade and moss drift continuously across tile borders: no visible grid */
        let col = mul(pal.f, 0.84 + 0.26 * U.noise2(wx * 0.7 + 5, wz * 0.7 + 2, 31));
        const m = U.fbm2(wx * 0.16, wz * 0.16, 77, 2);
        if (m > 0.6) col = mix(col, pal.m, Math.min(1, (m - 0.6) / 0.2) * mossAmt);
        for (const p of pools) {                            // wet or scorched rim
          const d = Math.hypot(wx - p.x, wz - p.z);
          if (d > p.r * 1.3 + 1) continue;
          const R = poolR(p, Math.atan2(wz - p.z, wx - p.x));
          const t = U.smoothstep(R + 0.9, R + 0.15, d);
          if (t > 0) col = p.k === 'water' ? mul(col, 1 - 0.45 * t) : mix(col, [0.02, 0.012, 0.01], 0.7 * t);
        }
        floor.vert(wx, h, wz, nx / nl, 2 * e / nl, nz / nl, col, 0.4 + 0.6 * U.smoothstep(0, 1.35, wallDist(wx, wz)));
      }
      const st = SUB + 1;
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const a = base + j * st + i, b = a + 1, c = a + st, d = c + 1;
        floor.trii(a, d, b); floor.trii(a, c, d);
      }
    }

    /* ---- rock: one continuous heightfield. Heights live on the grid corners and rise with the
       corner's distance from open floor, so neighbouring tiles share an edge and the wall reads
       as a single craggy surface instead of a row of blocks. ---- */
    const TIER = [0.62, 1.25, 1.95, 2.6, 3.1, 3.25, 3.4];
    const wdAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= H) ? 6 : Math.min(6, WD[z * W + x]);
    const cornerD = (ix, iz) => Math.min(wdAt(ix - 1, iz - 1), wdAt(ix, iz - 1), wdAt(ix - 1, iz), wdAt(ix, iz));
    const rockD = (fx, fz) => {                 // wall distance, blended between the four corners
      const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
      const a = cornerD(ix, iz), b = cornerD(ix + 1, iz), c = cornerD(ix, iz + 1), d = cornerD(ix + 1, iz + 1);
      return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    };
    const rockH = (fx, fz) => {
      const dm = rockD(fx, fz), k = Math.min(5, Math.floor(dm));
      const n1 = U.noise2(fx * 0.33 + 7, fz * 0.33 + 3, 91), n2 = U.noise2(fx, fz, 92), n3 = U.noise2(fx * 0.95 + 13, fz * 0.95 + 5, 93);
      return TIER[k] + (TIER[k + 1] - TIER[k]) * U.smoothstep(0, 0.6, dm - k)
        + (n1 - 0.5) * (0.3 + 0.25 * dm) + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.3 * Math.min(1, dm);
    };
    const rockCol = (fx, fz, d) => {            // albedo of the rock at a point: shade drifts; moss gathers where it does on the floor
      const tv = mul(pal.w, 0.88 + 0.24 * U.noise2(fx * 0.45 + 3, fz * 0.45 + 9, 29));
      return mix(tv, pal.m, (d <= 1 ? 0.4 : 0.15) * U.smoothstep(0.58, 0.82, U.fbm2(fx * 0.16, fz * 0.16, 77, 2)));
    };
    /* the surface is sampled on a half-tile grid and every point is nudged, so the facets of the
       near rock are small and never line up into a grid */
    const pX = (gx, gz) => gx * 0.5 + (U.hash2(gx, gz, 11) - 0.5) * 0.26, pZ = (gx, gz) => gz * 0.5 + (U.hash2(gx, gz, 12) - 0.5) * 0.26;
    const HW = 2 * W + 1, HH = new Float32Array(HW * (2 * H + 1));
    for (let j = 0; j <= 2 * H; j++) for (let i = 0; i <= 2 * W; i++) HH[j * HW + i] = rockH(i * 0.5, j * 0.5);
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (isF(x, z)) continue;
      const d = WD[z * W + x];
      const cx = [], cz = [], hy = [], pt = [];
      for (let i = 0; i < 4; i++) {
        const gx = 2 * (x + CS[i][0]), gz = 2 * (z + CS[i][1]);
        cx.push(pX(gx, gz)); cz.push(pZ(gx, gz)); hy.push(HH[gz * HW + gx]);
      }
      const mx = (cx[0] + cx[1] + cx[2] + cx[3]) / 4, mz = (cz[0] + cz[1] + cz[2] + cz[3]) / 4;
      const avg = (hy[0] + hy[1] + hy[2] + hy[3]) / 4;
      if (d <= 2) {                             // near the floor: four cells, each a small facet fan
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const gx = 2 * x + i, gz = 2 * z + j; pt.push([pX(gx, gz), HH[gz * HW + gx], pZ(gx, gz)]); }
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
          const a = pt[j * 3 + i], b = pt[j * 3 + i + 1], c = pt[(j + 1) * 3 + i + 1], e = pt[(j + 1) * 3 + i];
          const fx = (a[0] + b[0] + c[0] + e[0]) / 4, fz = (a[2] + b[2] + c[2] + e[2]) / 4;
          const mid = [fx, (a[1] + b[1] + c[1] + e[1]) / 4 + 0.18 * (U.noise2(fx * 1.7 + 21, fz * 1.7 + 4, 94) - 0.5), fz];
          for (const [u, v] of [[a, b], [b, c], [c, e], [e, a]]) rock.tri(u, v, mid, rockCol((u[0] + v[0] + fx) / 3, (u[2] + v[2] + fz) / 3, d), UP);
        }
      } else {                                  // further back: two triangles per tile are enough
        rock.quad([cx[0], hy[0], cz[0]], [cx[1], hy[1], cz[1]], [cx[2], hy[2], cz[2]], [cx[3], hy[3], cz[3]], rockCol(mx, mz, d), UP);
      }
      for (let i = 0; i < 4; i++) {             // a face only where the rock meets open floor
        const j = (i + 1) % 4, nx = x + NB[i][0], nz = z + NB[i][1];
        if (!isF(nx, nz)) continue;
        const yLow = -0.35, ref = [NB[i][0], 0, NB[i][1]], tv = mul(rockCol((cx[i] + cx[j]) / 2, (cz[i] + cz[j]) / 2, 1), 0.78);
        const m = pt.length ? pt[[3, 5, 7, 1][i]] : null;       // follows the top surface's own edge point
        if (m) {
          rock.quad([cx[i], yLow, cz[i]], [m[0], yLow, m[2]], m, [cx[i], hy[i], cz[i]], tv, ref);
          rock.quad([m[0], yLow, m[2]], [cx[j], yLow, cz[j]], [cx[j], hy[j], cz[j]], m, mul(tv, 0.92), ref);
        } else {
          rock.quad([cx[i], yLow, cz[i]], [cx[j], yLow, cz[j]], [cx[j], hy[j], cz[j]], [cx[i], hy[i], cz[i]], tv, ref);
        }
      }
      if (d >= 2 && d <= 4 && U.hash2(x, z, 41) < 0.14) {   // crags standing out of the high rock
        const ox = (U.hash2(x, z, 43) - 0.5) * 0.5, oz = (U.hash2(x, z, 44) - 0.5) * 0.5, ch = 0.4 + U.hash2(x, z, 45) * 0.8;
        rock.tube([x + 0.5 + ox, avg * 0.92, z + 0.5 + oz], [x + 0.5 + ox * 1.6, avg * 0.92 + ch, z + 0.5 + oz * 1.6], 0.16 + ch * 0.14, 0.02, 5, mul(rockCol(x + 0.5, z + 0.5, d), 1.05));
      }
    }

    /* ---- scenery ---- */
    const solids = [];
    const spike = (mb, x, z, rb, h, colFn, seed) => {
      mb.lathe(x, -0.04, z, [[rb * 1.15, 0], [rb, h * 0.26], [rb * 0.68, h * 0.55], [rb * 0.38, h * 0.8], [0.006, h]], 6, colFn, 0.3, seed);
    };
    /* Scenery props (stall, pillars, thrones, stalagmites, bones, torches...) are solid objects, not
       cave wall: they go into their own buffer and are drawn without the player-dissolve cut, so a
       stall or pillar between the camera and the player is never sliced open. */
    for (const p of lvl.props) {
      const rock = prop;
      const r = new U.RNG(p.seed || 3);
      if (p.k === 'stalag') {
        const n = 1 + Math.floor(r.next() * 3);
        for (let i = 0; i < n; i++) {
          const s = p.s * (i === 0 ? 1 : r.range(0.4, 0.75)), ox = i ? r.range(-0.3, 0.3) : 0, oz = i ? r.range(-0.3, 0.3) : 0;
          const col = mix(pal.w, pal.f, 0.35);
          spike(rock, p.x + ox, p.z + oz, 0.2 * s * r.range(0.8, 1.2), s * r.range(0.85, 1.3),
            (t) => mix(mul(col, 0.62), [col[0] * 1.25 + 0.03, col[1] * 1.18 + 0.02, col[2] * 1.05], Math.pow(t, 0.7)), p.seed + i * 13);
        }
      } else if (p.k === 'rock') {
        const n = 1 + Math.floor(r.next() * 3);
        for (let i = 0; i < n; i++) rock.ico(p.x + r.range(-0.22, 0.22), 0.02, p.z + r.range(-0.22, 0.22), r.range(0.06, 0.16) * p.s, mul(mix(pal.w, pal.f, 0.3), r.range(0.8, 1.15)), 0, 0.25, p.seed + i, null, null, 1.2, 0.55, 1.1);
      } else if (p.k === 'crystal') {
        glow.ico(p.x, 0.0, p.z, 0.24 * p.s, mul(pal.w, 0.85), 0, 0.3, p.seed, null, null, 1.3, 0.45, 1.3);
        const n = 3 + Math.floor(r.next() * 4), tall = Math.floor(r.next() * n);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + r.range(-0.4, 0.4), L = p.s * (i === tall ? 1.25 : r.range(0.5, 1.0)), rr = 0.085 * Math.sqrt(L) * r.range(0.8, 1.25) * p.s;
          const ox = Math.cos(a) * 0.16 * p.s, oz = Math.sin(a) * 0.16 * p.s, tilt = i === tall ? 0.12 : r.range(0.3, 0.75);
          const b = [p.x + ox, -0.06, p.z + oz], t = [b[0] + Math.cos(a) * Math.sin(tilt) * L * 0.8, Math.cos(tilt) * L * 0.8, b[2] + Math.sin(a) * Math.sin(tilt) * L * 0.8];
          const tip = [t[0] + Math.cos(a) * Math.sin(tilt) * L * 0.3, t[1] + Math.cos(tilt) * L * 0.3, t[2] + Math.sin(a) * Math.sin(tilt) * L * 0.3];
          const cc = mix(D.C_CRYSTAL[lvl.pi], pal.c, 0.5);
          const shade = (t2) => mul(cc, 0.5 + 0.75 * t2), emit = (t2) => mul(cc, 0.35 + 1.5 * t2 * t2);
          glow.tube(b, t, rr, rr * 0.82, 6, shade(0.1), null, emit(0.1));
          glow.tube(t, tip, rr * 0.82, 0.0, 6, shade(1), null, emit(1));
        }
      } else if (p.k === 'shroom') {
        for (let i = 0; i < p.n; i++) {
          const ox = r.range(-0.28, 0.28), oz = r.range(-0.28, 0.28), s = p.s * r.range(0.6, 1.25), hh = r.range(0.1, 0.26) * s;
          glow.cyl(p.x + ox, hh / 2 - 0.01, p.z + oz, 0.02 * s, 0.016 * s, hh, 5, [0.5, 0.48, 0.38]);
          glow.ico(p.x + ox, hh - 0.01, p.z + oz, r.range(0.07, 0.12) * s, [0.1, 0.42, 0.3], 0, 0.1, p.seed + i, null, mul(D.C_SHROOM, 1.0), 1, 0.55, 1);
        }
      } else if (p.k === 'bone') {
        const rot = p.rot, c = Math.cos(rot), s = Math.sin(rot), y = 0.045;
        const at = (dx, dz) => [p.x + dx * c + dz * s, 0, p.z - dx * s + dz * c];
        if (p.kind !== 1) {
          rock.ico(p.x, y + 0.03, p.z, 0.085, LIN.bone, 1, 0.05, p.seed);
          const e1 = at(-0.035, 0.075), e2 = at(0.035, 0.075);
          rock.box(e1[0], y + 0.045, e1[2], 0.03, 0.03, 0.02, LIN.boneDark, rot); rock.box(e2[0], y + 0.045, e2[2], 0.03, 0.03, 0.02, LIN.boneDark, rot);
        }
        const nb = p.kind === 2 ? 5 : p.kind === 1 ? 4 : 2;
        for (let i = 0; i < nb; i++) {
          const a = rot + r.range(-0.9, 0.9), l = r.range(0.14, 0.3), ox = r.range(-0.16, 0.16), oz = r.range(-0.16, 0.16);
          const a0 = at(ox, oz), a1 = [a0[0] + Math.cos(a) * l, 0, a0[2] + Math.sin(a) * l];
          rock.tube([a0[0], y, a0[2]], [a1[0], y + 0.01, a1[2]], 0.016, 0.014, 4, mix(LIN.bone, LIN.boneDark, r.next() * 0.6), null, null, true);
        }
      } else if (p.k === 'torch') {
        const bx = p.x, bz = p.z, fx = bx - p.dx * 0.2, fz = bz - p.dz * 0.2;       // leans away from the rock
        rock.tube([bx + p.dx * 0.06, 0.5, bz + p.dz * 0.06], [fx, 0.9, fz], 0.028, 0.02, 5, LIN.woodDark);
        rock.box(bx - p.dx * 0.02, 0.6, bz - p.dz * 0.02, 0.09, 0.05, 0.09, LIN.iron, Math.atan2(p.dx, p.dz));
        flame.lathe(fx, 0.88, fz, [[0.001, 0], [0.05, 0.025], [0.062, 0.085], [0.036, 0.17], [0.004, 0.27]], 6, (t) => t < 0.2 ? [1.0, 0.92, 0.6] : t < 0.55 ? [1.0, 0.6, 0.16] : [0.95, 0.22, 0.03], 0, 0, null, null, r.next());
      } else if (p.k === 'pillar') {
        const rr = 0.3 * p.s + 0.14, hh = pillarH(p.s), flat = !!p.brazier;
        const prof = flat ? [[rr * 1.2, 0], [rr, hh * 0.2], [rr * 1.06, hh * 0.45], [rr * 0.9, hh * 0.7], [rr * 1.0, hh * 0.93], [rr * 1.05, hh]]
                          : [[rr * 1.2, 0], [rr, hh * 0.2], [rr * 1.06, hh * 0.45], [rr * 0.9, hh * 0.7], [rr * 0.62, hh * 0.9], [0.01, hh]];
        const pc = mix(pal.w, pal.f, 0.4);
        rock.lathe(p.x, -0.05, p.z, prof, 8, (t) => mul(pc, (0.7 + 0.4 * t) * (t > 0.4 && t < 0.48 ? 0.82 : 1)), 0.1, p.seed);
        if (flat) {
          rock.cyl(p.x, hh - 0.05 + 0.06, p.z, 0.24, 0.3, 0.13, 8, mul(pal.w, 0.7));
          flame.lathe(p.x, hh + 0.05, p.z, [[0.001, 0], [0.1, 0.05], [0.12, 0.16], [0.07, 0.32], [0.005, 0.5]], 7, (t) => t < 0.2 ? [1.0, 0.92, 0.6] : t < 0.55 ? [1.0, 0.6, 0.16] : [0.95, 0.22, 0.03], 0, 0, null, null, r.next());
          braziers.push({ x: p.x, y: hh + 0.3, z: p.z });
        }
      } else if (p.k === 'throne') {
        const c = Math.cos(p.rot), s = Math.sin(p.rot), at = (dx, dz) => [p.x + dx * c + dz * s, 0, p.z - dx * s + dz * c];
        for (let i = 0; i < 4; i++) { const q = at(r.range(-0.35, 0.35), r.range(-0.3, 0.3)); rock.ico(q[0], 0.05, q[2], r.range(0.26, 0.4), mul(pal.w, r.range(0.8, 1.1)), 1, 0.25, p.seed + i, null, null, 1.3, 0.6, 1.2); }
        const back = at(0, -0.45), sk = [back[0], 0.78, back[2]];
        rock.ico(sk[0], sk[1], sk[2], 0.36, LIN.bone, 1, 0.05, p.seed + 9, null, null, 1, 0.95, 1.05);
        for (const sgn of [-1, 1]) {
          const hb = [sk[0] + sgn * 0.26 * c, sk[1] + 0.22, sk[2] - sgn * 0.26 * s], hm = [hb[0] + sgn * 0.3 * c, hb[1] + 0.3, hb[2] - sgn * 0.3 * s], ht = [hm[0] + sgn * 0.12 * c, hm[1] + 0.42, hm[2] - sgn * 0.12 * s];
          rock.tube(hb, hm, 0.06, 0.045, 5, LIN.bone, null, null, false); rock.tube(hm, ht, 0.045, 0.005, 5, LIN.bone);
          const e = at(sgn * 0.13, 0.31); rock.ico(e[0], 0.8, e[2], 0.05, mul(pal.c, 2.2), 0, 0, p.seed, mul(pal.c, 3.0));
        }
        for (let i = 0; i < 5; i++) { const a = at(0, -0.1 - i * 0.05), b = at(0.5 - i * 0.03, 0.15), cc = at(0.5 - i * 0.03, -0.2); rock.tube([a[0], 1.2 - i * 0.1, a[2]], [b[0], 0.95 - i * 0.12, b[2]], 0.035, 0.03, 4, LIN.boneDark); rock.tube([a[0], 1.2 - i * 0.1, a[2]], [cc[0], 0.95 - i * 0.12, cc[2]], 0.035, 0.03, 4, LIN.boneDark); }
      } else if (p.k === 'water' || p.k === 'lava') {
        const mb = p.k === 'water' ? water : lava, lum = p.k === 'water' && lvl.pi === 2;
        mb.disc(p.x, p.k === 'water' ? -0.018 : -0.025, p.z, (a) => poolR(p, a) + 0.5, 30, lum ? mix(pal.u, [0.02, 0.2, 0.17], 0.35) : pal.u, lum ? [0, 0.1, 0.085] : null);
      } else if (p.k === 'stall') {
        /* the Wickwright's stall: a plank counter under a striped awning, a rack of wares against
           the rock and lanterns to trade by. Local frame: +z faces the customer. */
        const cf = Math.cos(p.rot), sf = Math.sin(p.rot), fwd = [sf, 0, cf];
        const L = (dx, y, dz) => [p.x + dx * cf + dz * sf, y, p.z - dx * sf + dz * cf];
        const wd = LIN.woodDark, wax = U.hexToLinear(0xe6d6a8);
        const clothA = U.hexToLinear(0x7a2b2b), clothB = U.hexToLinear(0xb39b70);
        const box = (dx, y, dz, sx, sy, sz, col) => rock.box(...L(dx, y, dz), sx, sy, sz, col, p.rot);
        const flameAt = (dx, y, dz, s) => flame.lathe(...L(dx, y, dz), [[0.001, 0], [0.02 * s, 0.012 * s], [0.024 * s, 0.04 * s], [0.013 * s, 0.075 * s], [0.002, 0.11 * s]], 5,
          (t) => (t < 0.2 ? [1.0, 0.92, 0.6] : t < 0.55 ? [1.0, 0.6, 0.16] : [0.95, 0.22, 0.03]), 0, 0, null, null, r.next());
        /* rug for customers, reaching into the tile in front */
        const rug = (x0, z0, x1, z1, col) => rock.quad(L(x0, 0.06, z0), L(x1, 0.06, z0), L(x1, 0.06, z1), L(x0, 0.06, z1), col, UP);
        rug(-0.62, 0.68, 0.62, 1.84, U.hexToLinear(0x5a1c1e)); rug(-0.52, 0.77, 0.52, 1.74, U.hexToLinear(0x2c1420)); rug(-0.26, 1.05, 0.26, 1.44, U.hexToLinear(0x6a4a1c));
        /* counter */
        box(0, 0.93, 0.38, 1.1, 0.07, 0.48, LIN.wood);
        box(0, 0.968, 0.3, 1.1, 0.006, 0.012, wd); box(0, 0.968, 0.46, 1.1, 0.006, 0.012, wd);
        for (const sx of [-1, 1]) { box(sx * 0.5, 0.46, 0.58, 0.08, 0.92, 0.08, wd); box(sx * 0.5, 0.46, 0.2, 0.08, 0.92, 0.08, wd); }
        box(0, 0.6, 0.6, 1.0, 0.58, 0.05, wd);
        box(-0.25, 0.6, 0.63, 0.44, 0.5, 0.012, LIN.wood); box(0.25, 0.6, 0.63, 0.44, 0.5, 0.012, LIN.wood);
        box(0, 0.86, 0.635, 1.0, 0.06, 0.016, LIN.wood);
        /* the crate he stands on: it lifts him far enough that his coat, his hands and his pipe show over the counter */
        box(0, 0.13, -0.06, 0.74, 0.26, 0.6, wd); box(0, 0.269, -0.06, 0.78, 0.018, 0.64, LIN.wood);
        for (const sz of [-0.26, 0.14]) box(0, 0.13, sz, 0.76, 0.03, 0.03, LIN.wood);
        for (const sx of [-1, 1]) box(sx * 0.365, 0.13, -0.06, 0.03, 0.03, 0.62, LIN.wood);
        box(0.36, 1.02, 0.4, 0.2, 0.07, 0.14, wd); box(0.36, 1.062, 0.4, 0.16, 0.014, 0.1, LIN.wood);   // a small crate of wares
        rock.cyl(...L(-0.42, 1.015, 0.42), 0.022, 0.02, 0.1, 5, wax); flameAt(-0.42, 1.065, 0.42, 1);
        glow.lathe(...L(-0.24, 0.965, 0.3), [[0.03, 0], [0.034, 0.03], [0.026, 0.07], [0.011, 0.09], [0.011, 0.11], [0.016, 0.118]], 6, () => [0.55, 0.34, 0.12], 0.03, 3, [0.5, 0.3, 0.1]);
        for (let k = 0; k < 5; k++) rock.cyl(...L(0.08 + (k % 3) * 0.05, 0.975 + Math.floor(k / 3) * 0.022, 0.44 - Math.floor(k / 3) * 0.02), 0.028, 0.028, 0.02, 7, LIN.gold);
        /* rack of wares against the rock */
        for (const sx of [-1, 1]) box(sx * 0.46, 0.95, -0.47, 0.055, 1.9, 0.055, wd);
        box(0, 1.08, -0.46, 0.98, 0.035, 0.2, LIN.wood); box(0, 1.42, -0.46, 0.98, 0.035, 0.2, LIN.wood); box(0, 1.76, -0.46, 1.0, 0.04, 0.22, LIN.wood);
        [[0.25, 0.8, 0.4], [1.0, 0.62, 0.22], [0.35, 0.8, 0.95], [0.7, 0.45, 1.0]].forEach((bc, i) => {
          const h = 0.1 + r.range(0, 0.05), dim = mul(bc, 0.55), glowC = mul(bc, i === 1 ? 0.5 : 0.3);
          glow.lathe(...L(-0.33 + i * 0.22, 1.0975, -0.46), [[0.03, 0], [0.034, 0.03], [0.026, h * 0.6], [0.011, h * 0.8], [0.011, h], [0.016, h + 0.008]], 6, () => dim, 0.03, i + 3, i === 1 ? glowC : null, i === 1 ? null : glowC);
        });
        for (let k = 0; k < 3; k++) { const cx = -0.36 + k * 0.14, ch = 0.09 + r.range(0, 0.08); rock.cyl(...L(cx, 1.4375 + ch / 2, -0.46), 0.02, 0.018, ch, 5, wax); flameAt(cx, 1.4375 + ch, -0.46, 0.8); }
        box(0.24, 1.47, -0.46, 0.16, 0.06, 0.1, wax); box(0.3, 1.525, -0.46, 0.13, 0.05, 0.09, mul(wax, 0.86));
        for (const sx of [-1, 1]) {                                 // lanterns on the top shelf
          box(sx * 0.3, 1.83, -0.46, 0.1, 0.016, 0.1, LIN.goldDark);
          for (const ex of [-1, 1]) for (const ez of [-1, 1]) box(sx * 0.3 + ex * 0.04, 1.895, -0.46 + ez * 0.04, 0.011, 0.12, 0.011, LIN.goldDark);
          box(sx * 0.3, 1.955, -0.46, 0.1, 0.016, 0.1, LIN.goldDark);
          glow.box(...L(sx * 0.3, 1.895, -0.46), 0.062, 0.1, 0.062, [1.0, 0.8, 0.45], p.rot, [2.8, 2.0, 0.9]);
        }
        rock.ico(...L(0, 1.83, -0.46), 0.05, LIN.bone, 1, 0.05, 7, null, null, 1, 0.9, 1.1);   // a skull, for atmosphere
        /* awning on two posts, in seven sagging strips */
        for (const sx of [-1, 1]) box(sx * 0.56, 1.1, 0.5, 0.06, 2.2, 0.06, wd);
        box(0, 2.19, 0.5, 1.2, 0.06, 0.06, wd); box(0, 2.02, -0.47, 0.98, 0.05, 0.05, wd);
        const N = 7, X0 = -0.62, XW = 1.24;
        for (let i = 0; i < N; i++) {
          const x0 = X0 + (XW * i) / N, x1 = X0 + (XW * (i + 1)) / N, xm = (x0 + x1) / 2, col = i % 2 ? clothB : clothA;
          const A = (x, t) => L(x, 2.045 + t * 0.15 - Math.sin(t * Math.PI) * 0.045, -0.5 + t * 1.04);
          for (const [ta, tb] of [[0, 0.5], [0.5, 1]]) {
            rock.quad(A(x0, ta), A(x1, ta), A(x1, tb), A(x0, tb), mul(col, ta ? 0.9 : 1), UP);
            rock.quad(A(x0, ta), A(x1, ta), A(x1, tb), A(x0, tb), mul(col, 0.45), DOWN);
          }
          rock.quad(L(x0, 2.195, 0.54), L(x1, 2.195, 0.54), L(x1, 2.085, 0.54), L(x0, 2.085, 0.54), col, fwd);   // valance
          rock.tri(L(x0, 2.085, 0.54), L(x1, 2.085, 0.54), L(xm, 2.005, 0.54), mul(col, 0.85), fwd);
        }
        for (const sx of [-1, 1]) {                                 // a lantern hanging from each end of the beam
          const ax = sx * 0.42;
          rock.tube(L(ax, 2.16, 0.5), L(ax, 2.02, 0.5), 0.008, 0.008, 4, LIN.iron);
          box(ax, 2.0, 0.5, 0.11, 0.02, 0.11, LIN.goldDark); box(ax, 1.93, 0.5, 0.11, 0.02, 0.11, LIN.goldDark);
          for (const ex of [-1, 1]) for (const ez of [-1, 1]) box(ax + ex * 0.046, 1.965, 0.5 + ez * 0.046, 0.012, 0.13, 0.012, LIN.goldDark);
          glow.box(...L(ax, 1.965, 0.5), 0.07, 0.11, 0.07, [1.0, 0.8, 0.45], p.rot, [2.8, 2.0, 0.9]);
          stallGlows.push({ x: L(ax, 1.965, 0.5)[0], y: 1.965, z: L(ax, 1.965, 0.5)[2], kind: 'lamp' });
        }
        box(0, 1.9, 0.56, 0.4, 0.18, 0.02, wd);                     // the sign: a burning wick in brass
        rock.tube(L(-0.14, 1.99, 0.56), L(-0.14, 2.03, 0.54), 0.006, 0.006, 4, LIN.iron); rock.tube(L(0.14, 1.99, 0.56), L(0.14, 2.03, 0.54), 0.006, 0.006, 4, LIN.iron);
        glow.ico(...L(0, 1.9, 0.575), 0.045, LIN.gold, 1, 0.1, 9, [2.2, 1.1, 0.35]);
      } else if (p.k === 'spike') {
        rock.box(p.x, 0.012, p.z, 0.9, 0.03, 0.9, mul(pal.w, 0.75), 0.785);
      }
    }

    /* ---- bake static light into vertices ---- */
    bakeMesh(floor, lvl, grid); bakeMesh(rock, lvl, grid); bakeMesh(prop, lvl, grid); bakeMesh(glow, lvl, grid); bakeMesh(water, lvl, grid);

    const group = new THREE.Group();
    const add = (mb, mat, cast, recv) => { if (!mb.p.length) return null; const m = new THREE.Mesh(mb.geometry(), mat); m.castShadow = !!cast; m.receiveShadow = !!recv; m.matrixAutoUpdate = false; group.add(m); return m; };
    add(floor, ED.makeLit({ roughness: 0.93 }), false, true);
    const rockMesh = add(rock, ED.makeLit({ cut: true }), true, true);
    if (rockMesh) {
      rockMesh.customDepthMaterial = cutShadow(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), rockMesh.material.userData);
      rockMesh.customDistanceMaterial = cutShadow(new THREE.MeshDistanceMaterial(), rockMesh.material.userData);
    }
    add(prop, ED.makeLit({ roughness: 0.78 }), true, true);
    add(glow, ED.makeLit({ roughness: 0.38 }), true, true);
    add(water, ED.makeWater(), false, true);
    add(lava, ED.makeLava(), false, false);
    add(flame, ED.makeFlame(), false, false);
    /* Only scenery that is actually drawn as a solid obstacle blocks movement. Pools (water and
       lava) are hazards you can wade into, and the cave-mouth shaft is just a column of light:
       neither may leave an invisible collider behind. */
    const SOLID_KIND = { stalag: 1, crystal: 1, pillar: 1, throne: 1, stall: 1 };
    const solidsList = lvl.props.filter((p) => p.r && SOLID_KIND[p.k]).map((p) => ({ x: p.x, z: p.z, r: p.r * 0.9 }));

    return {
      group, braziers, pools, solids: solidsList, rockMat: rockMesh.material, rock: rockMesh,
      glows: lvl.props.filter((p) => p.k === 'torch').map((p) => ({ x: p.x - p.dx * 0.2, y: 1.02, z: p.z - p.dz * 0.2, kind: 'torch' }))
        .concat(braziers.map((b) => ({ x: b.x, y: b.y, z: b.z, kind: 'torch' })))
        .concat(lvl.props.filter((p) => p.k === 'crystal').map((p) => ({ x: p.x, y: 0.55 * p.s + 0.15, z: p.z, kind: 'crystal', s: p.s })))
        .concat(lvl.props.filter((p) => p.k === 'lava').map((p) => ({ x: p.x, y: 0.1, z: p.z, kind: 'lava', s: p.r })))
        .concat(stallGlows),
      dispose: () => { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    };
  };
})(window);
