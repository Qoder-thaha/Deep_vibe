/* EMBERDEEP — util.js
   Dependency-free helpers shared by every module: deterministic RNG, integer
   hashing, value noise and small math functions. Runs in the browser as a
   classic script (window.ED.util) and in Node (module.exports) so the dungeon
   generator can be tested without a browser. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.ED = root.ED || {}).util = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const TAU = Math.PI * 2;

  /* ---- deterministic RNG (mulberry32) ---- */
  function RNG(seed) {
    this.s = ((seed >>> 0) || 0x1234567) >>> 0;
  }
  RNG.prototype = {
    next() {
      let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(a, b) { return a + (b - a) * this.next(); },
    int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); },
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; },
    chance(p) { return this.next() < p; },
    /* list: [[value, weight], ...] */
    weighted(list) {
      let sum = 0;
      for (const it of list) sum += it[1];
      let r = this.next() * sum;
      for (const it of list) { r -= it[1]; if (r <= 0) return it[0]; }
      return list[list.length - 1][0];
    },
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
  };

  /* ---- integer hash -> [0, 1). Same inputs always give the same value. ---- */
  function hash2(x, y, s) {
    let h = ((x | 0) * 374761393 + (y | 0) * 668265263 + (s | 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function hash3(x, y, z, s) { return hash2(x, y + (z | 0) * 7919, s + (z | 0) * 31); }

  /* ---- smooth value noise, 0..1 ---- */
  function noise2(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s);
    const c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm2(x, y, s, oct) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise2(x, y, s + i * 101);
      norm += amp;
      x *= 2.03; y *= 2.01; amp *= 0.5;
    }
    return sum / norm;
  }

  /* ---- math ---- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /* frame-rate independent exponential approach */
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
  function wrapPi(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function dampAngle(a, b, lambda, dt) { return a + wrapPi(b - a) * (1 - Math.exp(-lambda * dt)); }

  /* ---- colour: hex -> linear-space RGB triple (three.js works in linear) ---- */
  function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function hexToRgb(hex) {
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  }
  function hexToLinear(hex) {
    const c = hexToRgb(hex);
    return [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])];
  }
  function scale3(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  return { TAU, RNG, hash2, hash3, noise2, fbm2, clamp, lerp, smoothstep, damp, wrapPi, dampAngle,
    hexToRgb, hexToLinear, scale3, mix3 };
});
