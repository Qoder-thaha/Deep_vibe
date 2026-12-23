/* EMBERDEEP — vfx.js
   Fire, frost and potion effects drawn as real shaders instead of tiny dots.

   What is in here
   - a pool of flame / glow / sparkle / shard / mist / snow sprites (one draw call), where a
     "flame" is a procedurally shaped, flickering tongue of fire and not a round blob
   - ground surfaces: the Cinder Trail ribbon, burning and frozen patches, magic circles
   - volumes: the fireball and ice dome, the column of healing light, ice spikes
   - what a burning creature looks like: flames on its body, a heat shader on its skin that
     makes glowing seams crawl over it, and a small health bar that drains as it burns
   - the potions: drinking (cork, gulp, glow, rising spiral, light pillar), the Ember Draught's
     ring of fire, Second Wind's slipstream, the Fire Flask and the Frost Vial in flight and on impact

   Nothing here touches the rules of the game. The game calls in (see game.js) and this module
   only draws. THREE is read lazily, in V.init, because the scripts load before three.js does. */
(function (global) {
  'use strict';
  const ED = global.ED, U = ED.util, TAU = U.TAU;
  const V = ED.vfx = { ready: false };
  const rnd = Math.random;
  const rr = (a, b) => a + (b - a) * rnd();
  const clamp = U.clamp;
  const sstep = U.smoothstep;
  /* the camera looks down at 0.96 rad. A flame sprite is drawn upright on the screen, so to make its
     foot stand on the ground its centre has to sit half its height above it, measured along the
     vertical the camera sees: 0.5 / cos(0.96). */
  const LIFT = 0.5 / Math.cos(0.96);
  const easeOutBack = (x) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  /* ================================================================
     Shaders
     ================================================================ */
  const GLSL = V.GLSL = {};

  GLSL.common = `
float fxHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fxNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), u.x), mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fxNoiseP(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(fxHash(vec2(x0, i.y)), fxHash(vec2(x1, i.y)), u.x), mix(fxHash(vec2(x0, i.y + 1.0)), fxHash(vec2(x1, i.y + 1.0)), u.x), u.y);
}
float fxFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * fxNoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
vec3 fxFire(float h) {
  vec3 c = mix(vec3(0.30, 0.015, 0.0), vec3(1.0, 0.26, 0.02), smoothstep(0.05, 0.45, h));
  c = mix(c, vec3(1.0, 0.70, 0.10), smoothstep(0.40, 0.78, h));
  c = mix(c, vec3(1.0, 0.96, 0.75), smoothstep(0.75, 1.0, h));
  return c * smoothstep(0.0, 0.1, h);
}
`;

  /* ---- sprites: one point per particle, the fragment shader draws what the kind says ----
     aData = (age 0..1, size in world units, seed, kind), aColor = (tint rgb, alpha)
     kinds: 0 flame tongue, 1 soft glow, 2 sparkle, 3 glass shard, 4 ember, 5 mist, 6 healing plus, 7 snowflake */
  GLSL.pointVS = `
attribute vec4 aData; attribute vec4 aColor;
uniform float uScale; uniform float uBias;
varying vec4 vD; varying vec4 vC;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float sz = aData.y * uScale / max(0.2, -mv.z);
  mv.z += uBias;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(sz, 1.0, 480.0);
  vD = aData; vC = aColor;
}`;
  GLSL.pointFS = `
uniform float uTime;
varying vec4 vD; varying vec4 vC;
void main() {
  vec2 q = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y * 2.0);
  float age = vD.x, seed = vD.z, kind = vD.w;
  float r = length(q);
  float rim = 1.0 - smoothstep(0.72, 1.0, r);
  vec3 col = vec3(0.0);
  if (kind < 0.5) {
    /* a tongue of fire: wide at the foot, narrowing, swaying, with a torn tip */
    float h = q.y * 0.5 + 0.5;
    float t = uTime * (1.6 + seed * 1.2) + seed * 40.0;
    float n1 = fxNoise(vec2(q.x * 1.6 + seed * 13.0, h * 2.4 - t * 1.7));
    float n2 = fxNoise(vec2(q.x * 3.4 - seed * 7.0, h * 5.2 - t * 2.7));
    float sway = (n1 - 0.5) * 0.9 * h * h + sin(t * 2.3 + h * 3.0) * 0.07 * h;
    float x = q.x - sway;
    float w = (0.66 - 0.58 * pow(h, 0.8)) * (1.0 - 0.4 * age);
    float body = 1.0 - smoothstep(w * 0.4, w, abs(x));
    float top = 0.66 + 0.34 * n2 - 0.45 * age;
    float env = (1.0 - smoothstep(top - 0.35, top, h)) * smoothstep(0.0, 0.06, h);
    float f = body * env;
    float core = smoothstep(0.55, 0.0, abs(x) / max(w, 0.05)) * (1.0 - h);
    float heat = clamp(0.34 + 0.5 * core * f - h * 0.28 + (n2 - 0.5) * 0.34, 0.0, 1.0);
    col = fxFire(heat) * vC.rgb * f * 1.35;
  } else if (kind < 1.5) {
    float g = max(0.0, 1.0 - r); g *= g;
    col = vC.rgb * g * 1.25;
  } else if (kind < 2.5) {
    float arm = max(exp(-abs(q.x) * 15.0) * exp(-abs(q.y) * 2.4), exp(-abs(q.y) * 15.0) * exp(-abs(q.x) * 2.4));
    float core = exp(-r * r * 16.0);
    float tw = 0.75 + 0.25 * sin(uTime * 22.0 + seed * 60.0);
    col = vC.rgb * (arm * 0.95 + core * 1.3) * tw * rim;
  } else if (kind < 3.5) {
    float ang = seed * 6.2831853 + age * 5.0;
    float c = cos(ang), s = sin(ang);
    vec2 p = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    float d = abs(p.x) * 0.95 + abs(p.y) * 4.2;
    float m = 1.0 - smoothstep(0.5, 0.8, d);
    float glint = pow(max(0.0, 1.0 - abs(p.y) * 9.0), 3.0) * (1.0 - smoothstep(0.3, 0.9, abs(p.x)));
    col = vC.rgb * (m * 0.75 + glint * 0.9);
  } else if (kind < 4.5) {
    float g = exp(-r * r * 8.0);
    float fl = 0.8 + 0.5 * sin(uTime * 31.0 + seed * 50.0);
    col = vC.rgb * g * fl * rim * 1.3;
  } else if (kind < 5.5) {
    float g = 1.0 - smoothstep(0.0, 1.0, r); g *= g;
    float n = fxFbm(q * 1.5 + seed * 31.0 + vec2(uTime * 0.25, 0.0));
    col = vC.rgb * g * (0.3 + 0.95 * n);
  } else if (kind < 6.5) {
    float arm = max(smoothstep(0.10, 0.05, abs(q.x)) * smoothstep(0.62, 0.48, abs(q.y)),
                    smoothstep(0.10, 0.05, abs(q.y)) * smoothstep(0.62, 0.48, abs(q.x)));
    float halo = exp(-r * r * 4.5) * 0.55;
    col = vC.rgb * (arm * 1.15 + halo) * rim;
  } else {
    float a2 = atan(q.y, q.x) + seed * 6.2831853 + age * 2.0;
    float arms = pow(abs(cos(a2 * 3.0)), 20.0) * (1.0 - smoothstep(0.1, 0.95, r));
    float core = exp(-r * r * 20.0);
    col = vC.rgb * (arms * 1.15 + core * 0.9) * rim;
  }
  gl_FragColor = vec4(col * vC.a, 1.0);
}`;

  /* ---- surfaces and volumes ---- */
  GLSL.meshVS = `
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

  /* the Cinder Trail: fire that ignites behind the player, in the order the dash passed over it */
  GLSL.ribbonFS = `
uniform float uTime, uT, uSpeed, uLife, uFade;
varying vec2 vUv; varying vec3 vW;
void main() {
  float age = uT - vUv.x / uSpeed;
  if (age < 0.0) discard;
  float across = abs(vUv.y);
  vec2 wp = vW.xz;
  float n = fxFbm(wp * 3.2 + vec2(0.0, uTime * 1.9));
  float n2 = fxNoise(wp * 9.0 + vec2(uTime * 2.3, -uTime * 3.1));
  float edge = 1.0 - smoothstep(0.30, 1.0, across + (n - 0.5) * 0.6);
  float ignite = smoothstep(0.0, 0.05, age);
  float dying = smoothstep(uLife * 0.35, uLife, age);
  float f = edge * (0.5 + 0.85 * n) * ignite;
  f = max(0.0, f - dying * 0.85);
  float flashK = exp(-age * 7.0) * edge;
  float heat = clamp(f * 1.15 + flashK * 0.55 + (n2 - 0.5) * 0.18 - dying * 0.25, 0.0, 1.0);
  vec3 col = fxFire(heat) * clamp(f * 1.7, 0.0, 1.0);
  col += vec3(1.0, 0.78, 0.4) * flashK * 0.55;
  gl_FragColor = vec4(col * uFade, 1.0);
}`;

  /* a patch of burning ground: grows, burns, then dwindles to embers */
  GLSL.firePatchFS = `
uniform float uTime, uP, uI;
varying vec2 vUv; varying vec3 vW;
void main() {
  vec2 q = vUv * 2.0 - 1.0; float r = length(q);
  if (r > 1.0) discard;
  float grow = smoothstep(0.0, 0.10, uP);
  float die = smoothstep(0.55, 1.0, uP);
  float R = mix(1.0, 0.25, die) * (0.35 + 0.65 * grow);
  float n = fxFbm(vW.xz * 2.6 + vec2(0.0, uTime * 1.7));
  float n2 = fxNoise(vW.xz * 8.0 + vec2(uTime * 2.0, -uTime * 3.0));
  float rd = r / max(R, 0.05) + (n - 0.5) * 0.55;
  float edge = 1.0 - smoothstep(0.55, 1.0, rd);
  float f = edge * (0.45 + 0.9 * n) * uI * (1.0 - die * 0.6);
  float heat = clamp(f * 1.1 + (1.0 - r) * 0.18 + (n2 - 0.5) * 0.2, 0.0, 1.0);
  vec3 col = fxFire(heat) * clamp(f * 1.6, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`;
  GLSL.scorchFS = `
uniform float uA;
varying vec2 vUv; varying vec3 vW;
void main() {
  vec2 q = vUv * 2.0 - 1.0; float r = length(q);
  if (r > 1.0) discard;
  float n = fxFbm(vW.xz * 3.0);
  float m = 1.0 - smoothstep(0.35, 1.0, r + (n - 0.5) * 0.5);
  gl_FragColor = vec4(0.015, 0.01, 0.008, m * uA * 0.8);
}`;
  /* frost spreading over the floor: a crazing of cracks and a few glints */
  GLSL.frostPatchFS = `
uniform float uTime, uP, uI;
varying vec2 vUv; varying vec3 vW;
void main() {
  vec2 q = vUv * 2.0 - 1.0; float r = length(q);
  if (r > 1.0) discard;
  float grow = smoothstep(0.0, 0.18, uP);
  float die = smoothstep(0.6, 1.0, uP);
  float n = fxFbm(vW.xz * 2.2);
  float R = grow * (1.0 - die * 0.35);
  float edge = 1.0 - smoothstep(R - 0.28, R, r + (n - 0.5) * 0.35);
  float ridge = 1.0 - abs(fxNoise(vW.xz * 3.6) * 2.0 - 1.0);
  float crack = pow(ridge, 9.0) + 0.7 * pow(1.0 - abs(fxNoise(vW.xz * 8.5 + 4.1) * 2.0 - 1.0), 12.0);
  vec2 cell = floor(vW.xz * 26.0);
  float sp = step(0.975, fxHash(cell)) * (0.5 + 0.5 * sin(uTime * 7.0 + fxHash(cell + 3.1) * 40.0));
  vec3 base = mix(vec3(0.05, 0.18, 0.38), vec3(0.32, 0.62, 0.95), n);
  vec3 col = (base * 0.75 + vec3(0.75, 0.93, 1.0) * (crack * 0.8 + sp * 1.2)) * edge * (1.0 - die) * uI;
  col += vec3(0.4, 0.8, 1.0) * 0.18 * (1.0 - smoothstep(0.0, 0.5, r)) * edge * (1.0 - die);
  gl_FragColor = vec4(col, 1.0);
}`;
  /* a magic circle drawn on the ground: rings, a tick band and two interlaced polygons */
  GLSL.sigilFS = `
uniform float uTime, uP, uRot, uN, uTicks;
uniform vec3 uCol, uCol2;
varying vec2 vUv; varying vec3 vW;
void main() {
  vec2 q = vUv * 2.0 - 1.0; float r = length(q);
  if (r > 1.0) discard;
  float a = atan(q.y, q.x);
  float line = smoothstep(0.035, 0.0, abs(r - 0.94));
  line += 0.8 * smoothstep(0.02, 0.0, abs(r - 0.82));
  line += 0.6 * smoothstep(0.02, 0.0, abs(r - 0.30));
  float tk = abs(fract((a + uRot) / 6.2831853 * uTicks) - 0.5);
  line += smoothstep(0.14, 0.05, tk) * step(0.85, r) * step(r, 0.92) * 0.9;
  float sec = 6.2831853 / uN;
  float apo = 0.74 * cos(sec * 0.5);
  float a1 = mod(a + uRot, sec) - sec * 0.5;
  float a2 = mod(a + uRot + sec * 0.5, sec) - sec * 0.5;
  float d1 = abs(r * cos(a1) - apo), d2 = abs(r * cos(a2) - apo);
  float poly = (smoothstep(0.022, 0.0, d1) + smoothstep(0.022, 0.0, d2)) * step(r, 0.8);
  float I = clamp(line + poly, 0.0, 1.4);
  float reveal = smoothstep(0.0, 0.25, uP * 1.25 - r * 0.6);
  float env = smoothstep(0.0, 0.1, uP) * (1.0 - smoothstep(0.6, 1.0, uP));
  float flick = 0.86 + 0.14 * sin(uTime * 12.0 + a * 3.0);
  vec3 col = mix(uCol, uCol2, r) * I * 1.25 + uCol * exp(-r * r * 4.0) * 0.2;
  gl_FragColor = vec4(col * reveal * env * flick, 1.0);
}`;
  /* the fireball and the ice dome: a hollow half-sphere that swells and fades */
  GLSL.domeFS = `
uniform float uTime, uP, uMode;
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
void main() {
  vec3 N = normalize(vN); vec3 Vd = normalize(cameraPosition - vW);
  float fres = pow(1.0 - abs(dot(N, Vd)), 1.5);
  float fade = pow(1.0 - uP, 1.25) * smoothstep(0.0, 0.06, uP);
  vec3 col;
  if (uMode < 0.5) {
    float n = fxFbm(vW.xz * 1.7 + vec2(vW.y * 1.3, -uTime * 3.2));
    float I = (0.22 + fres * 1.15) * (0.35 + 1.25 * n);
    col = fxFire(clamp(I * 1.05, 0.0, 1.0)) * I * 1.4;
  } else {
    float n = fxNoise(vW.xz * 2.6 + vec2(vW.y * 2.0, 0.0));
    float facet = step(0.8, fxNoise(vW.xz * 4.2 + vec2(vW.y * 3.1, 0.0)));
    float I = 0.16 + fres * 1.25;
    col = vec3(0.45, 0.82, 1.0) * I + vec3(0.8, 0.95, 1.0) * facet * 0.6 * (0.4 + fres) + vec3(0.2, 0.5, 1.0) * n * 0.25;
  }
  gl_FragColor = vec4(col * fade, 1.0);
}`;
  /* the column of light that stands over the player after a potion */
  GLSL.pillarFS = `
uniform float uTime, uP;
uniform vec3 uColA, uColB;
varying vec2 vUv; varying vec3 vW;
void main() {
  float h = vUv.y;
  float s1 = fxNoiseP(vec2(vUv.x * 12.0, h * 2.2 - uTime * 2.6), 12.0);
  float s2 = fxNoiseP(vec2(vUv.x * 24.0 + 3.0, h * 4.5 - uTime * 4.1), 24.0);
  float streak = smoothstep(0.30, 0.95, s1 * 0.6 + s2 * 0.5);
  float vfade = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.45, 1.0, h));
  float env = smoothstep(0.0, 0.12, uP) * (1.0 - smoothstep(0.55, 1.0, uP));
  vec3 col = mix(uColA, uColB, h) * (0.18 + 1.05 * streak) * vfade * env * 1.2;
  gl_FragColor = vec4(col, 1.0);
}`;

  /* ================================================================
     The sprite pool
     ================================================================ */
  class FlamePool {
    constructor(T, max) {
      this.max = max; this.free = [];
      const f = () => new Float32Array(max);
      this.x = f(); this.y = f(); this.z = f(); this.vx = f(); this.vy = f(); this.vz = f();
      this.life = f(); this.maxLife = f(); this.s0 = f(); this.s1 = f(); this.drag = f(); this.grav = f();
      this.seed = f(); this.kind = f(); this.a0 = f(); this.cr = f(); this.cg = f(); this.cb = f();
      this.pos = new Float32Array(max * 3); this.data = new Float32Array(max * 4); this.col = new Float32Array(max * 4);
      for (let i = 0; i < max; i++) { this.free.push(max - 1 - i); this.pos[i * 3 + 1] = -999; }
      const g = this.geometry = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('aData', new T.BufferAttribute(this.data, 4).setUsage(T.DynamicDrawUsage));
      g.setAttribute('aColor', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage));
      this.uniforms = { uScale: { value: 800 }, uBias: { value: 0.7 }, uTime: ED.shared.uTime };
      this.material = new T.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: GLSL.pointVS, fragmentShader: GLSL.common + GLSL.pointFS,
        transparent: true, depthWrite: false, depthTest: true,
        blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor
      });
      this.points = new T.Points(g, this.material);
      this.points.frustumCulled = false; this.points.renderOrder = 8;
    }
    /* o: x y z [vx vy vz] life size [sizeEnd] kind [r g b] [a] [drag] [grav (positive falls)] */
    emit(o) {
      const sum = o.x + o.y + o.z + (o.vx || 0) + (o.vy || 0) + (o.vz || 0) + o.life + o.size;
      if (!isFinite(sum)) return -1;
      const i = this.free.pop();
      if (i === undefined) return -1;
      this.x[i] = o.x; this.y[i] = o.y; this.z[i] = o.z;
      this.vx[i] = o.vx || 0; this.vy[i] = o.vy || 0; this.vz[i] = o.vz || 0;
      this.life[i] = this.maxLife[i] = o.life;
      this.s0[i] = o.size; this.s1[i] = o.sizeEnd === undefined ? o.size * 0.5 : o.sizeEnd;
      this.drag[i] = o.drag || 0; this.grav[i] = o.grav || 0;
      this.seed[i] = rnd(); this.kind[i] = o.kind || 0; this.a0[i] = o.a === undefined ? 1 : o.a;
      this.cr[i] = o.r === undefined ? 1 : o.r; this.cg[i] = o.g === undefined ? 1 : o.g; this.cb[i] = o.b === undefined ? 1 : o.b;
      return i;
    }
    kill(i) {
      if (i < 0 || this.life[i] <= 0) return;
      this.life[i] = 0; this.pos[i * 3 + 1] = -999; this.data[i * 4 + 1] = 0; this.col[i * 4 + 3] = 0; this.free.push(i);
    }
    clear() { for (let i = 0; i < this.max; i++) this.kill(i); }
    update(dt) {
      const { x, y, z, vx, vy, vz, life, maxLife, s0, s1, drag, grav, seed, kind, a0, cr, cg, cb, pos, data, col } = this;
      for (let i = 0; i < this.max; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { life[i] = 1e-9; this.kill(i); continue; }
        const t = 1 - life[i] / maxLife[i], k = drag[i] ? Math.exp(-drag[i] * dt) : 1;
        vx[i] *= k; vy[i] = vy[i] * k - grav[i] * dt; vz[i] *= k;
        x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
        const env = sstep(0, 0.1, t) * (1 - Math.pow(t, 2.2));
        const p = i * 3, d = i * 4;
        pos[p] = x[i]; pos[p + 1] = y[i]; pos[p + 2] = z[i];
        data[d] = t; data[d + 1] = s0[i] + (s1[i] - s0[i]) * t; data[d + 2] = seed[i]; data[d + 3] = kind[i];
        col[d] = cr[i]; col[d + 1] = cg[i]; col[d + 2] = cb[i]; col[d + 3] = a0[i] * env;
      }
      const g = this.geometry.attributes;
      g.position.needsUpdate = true; g.aData.needsUpdate = true; g.aColor.needsUpdate = true;
    }
  }
  V.FlamePool = FlamePool;

  /* ================================================================
     Set-up
     ================================================================ */
  let T = null, ctx = null, scene = null, camera = null;
  let pool = null, light = null, tv = null;
  const trails = [], patches = [], domes = [], pillars = [], sigils = [], spikes = [], corks = [];
  const cands = [];                                    // sustained light sources this frame; the strongest one lights the floor
  const bars = [], barFree = [];
  let barBox = null, healEl = null, healT = 0;

  function mkMat(fs, uni, o) {
    o = o || {};
    const prm = {
      uniforms: Object.assign({ uTime: ED.shared.uTime }, uni),
      vertexShader: GLSL.meshVS, fragmentShader: GLSL.common + fs,
      transparent: true, depthWrite: false, depthTest: true, side: T.DoubleSide,
      polygonOffset: !!o.offset, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    };
    if (o.normal) prm.blending = T.NormalBlending;
    else { prm.blending = T.CustomBlending; prm.blendSrc = T.OneFactor; prm.blendDst = T.OneFactor; }
    return new T.ShaderMaterial(prm);
  }
  function addMesh(geo, mat, order) {
    const m = new T.Mesh(geo, mat);
    m.frustumCulled = false; m.visible = false; m.renderOrder = order;
    scene.add(m);
    return m;
  }

  V.init = function (c) {
    T = global.THREE; ctx = c; scene = c.scene; camera = c.camera;
    tv = new T.Vector3();
    V.warm = new T.Color(0, 0, 0);                     // light added to the adventurer's own skin (read in animatePlayer)
    pool = V.pool = new FlamePool(T, 1100);
    scene.add(pool.points);
    light = V.light = new T.PointLight(0xff9040, 0, 13, 2);
    scene.add(light);

    /* the Cinder Trail ribbons */
    const MAXP = 48;
    for (let k = 0; k < 4; k++) {
      const g = new T.BufferGeometry();
      const pos = new Float32Array(MAXP * 2 * 3), uv = new Float32Array(MAXP * 2 * 2), idx = [];
      for (let i = 0; i < MAXP - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      g.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
      g.setAttribute('uv', new T.BufferAttribute(uv, 2).setUsage(T.DynamicDrawUsage));
      g.setDrawRange(0, 0);
      const mat = mkMat(GLSL.ribbonFS, { uT: { value: 0 }, uSpeed: { value: 15 }, uLife: { value: 1.5 }, uFade: { value: 1 } }, { offset: true });
      trails.push({ on: false, mesh: addMesh(g, mat, 5), g, pos, uv, mat, px: new Float32Array(MAXP), pz: new Float32Array(MAXP), ps: new Float32Array(MAXP), n: 0, t: 0, life: 1.5, dashing: false, lastStep: 0, acc: 0, carry: 0, MAXP });
    }
    /* patches: burning ground, frozen ground */
    const disc = () => { const g = new T.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); return g; };
    const discGeo = disc();
    for (let k = 0; k < 8; k++) {
      const fm = mkMat(GLSL.firePatchFS, { uP: { value: 0 }, uI: { value: 1 } }, { offset: true });
      const im = mkMat(GLSL.frostPatchFS, { uP: { value: 0 }, uI: { value: 1 } }, { offset: true });
      const sm = mkMat(GLSL.scorchFS, { uA: { value: 0 } }, { normal: true, offset: true });
      patches.push({ on: false, fire: addMesh(discGeo, fm, 5), frost: addMesh(discGeo, im, 5), scorch: addMesh(discGeo, sm, 4), fm, im, sm, t: 0, dur: 1, kind: 'fire', x: 0, z: 0, R: 1, acc: 0, acc2: 0, delay: 0, hostile: false });
    }
    /* domes */
    const domeGeo = new T.SphereGeometry(1, 28, 14, 0, TAU, 0, Math.PI / 2);
    for (let k = 0; k < 4; k++) {
      const mat = mkMat(GLSL.domeFS, { uP: { value: 0 }, uMode: { value: 0 } });
      domes.push({ on: false, mesh: addMesh(domeGeo, mat, 6), mat, t: 0, dur: 0.5, R: 1 });
    }
    /* pillars of light */
    const pilGeo = new T.CylinderGeometry(1, 1, 1, 28, 1, true); pilGeo.translate(0, 0.5, 0);
    for (let k = 0; k < 3; k++) {
      const mat = mkMat(GLSL.pillarFS, { uP: { value: 0 }, uColA: { value: new T.Color(1, 0.2, 0.3) }, uColB: { value: new T.Color(1, 0.8, 0.5) } });
      pillars.push({ on: false, mesh: addMesh(pilGeo, mat, 6), mat, t: 0, dur: 1, R: 0.6, H: 2.2 });
    }
    /* magic circles */
    for (let k = 0; k < 6; k++) {
      const mat = mkMat(GLSL.sigilFS, { uP: { value: 0 }, uRot: { value: 0 }, uN: { value: 3 }, uTicks: { value: 24 }, uCol: { value: new T.Color(1, 0.3, 0.3) }, uCol2: { value: new T.Color(1, 0.8, 0.5) } }, { offset: true });
      sigils.push({ on: false, mesh: addMesh(discGeo, mat, 5), mat, t: 0, dur: 1, R: 1, spin: 1, r0: 0.3, r1: 1 });
    }
    /* ice spikes and the cork share the lit kit, so they take the cave's light like everything else */
    const MB = ED.MB, M = ED.models;
    const spikeGeo = (() => { const b = new MB(); b.tube([0, 0, 0], [0, 1, 0], 0.2, 0.0, 5, [0.62, 0.88, 1.0], null, [0.25, 0.6, 1.1]); return b.geometry(); })();
    const spikeMat = M.material({ roughness: 0.16 });
    spikeMat.userData.uCool.value.setRGB(0.25, 0.6, 1.1);
    for (let k = 0; k < 56; k++) {
      const m = new T.Mesh(spikeGeo, spikeMat); m.visible = false; m.castShadow = false; m.rotation.order = 'YXZ'; m.frustumCulled = false;
      scene.add(m);
      spikes.push({ on: false, mesh: m, t: 0, delay: 0, hold: 1, w: 0.2, h: 1, owner: null });
    }
    V.spikeMat = spikeMat;
    const corkGeo = (() => { const b = new MB(); b.cyl(0, 0, 0, 0.022, 0.02, 0.045, 6, ED.LIN.wood); return b.geometry(); })();
    const corkMat = M.material({ roughness: 0.8 });
    for (let k = 0; k < 3; k++) {
      const m = new T.Mesh(corkGeo, corkMat); m.visible = false; m.castShadow = false; scene.add(m);
      corks.push({ on: false, mesh: m, t: 0, vx: 0, vy: 0, vz: 0, sx: 0, sz: 0 });
    }
    /* the little health bar over a burning creature, and the glow at the screen's edge when you heal */
    barBox = document.createElement('div'); barBox.id = 'foefx';
    const vig = document.getElementById('vignette');
    if (vig && vig.parentNode) vig.parentNode.insertBefore(barBox, vig); else document.body.appendChild(barBox);
    for (let k = 0; k < 12; k++) {
      const el = document.createElement('div'); el.className = 'fbar';
      el.innerHTML = '<div class="tr"><i class="gh"></i><i class="hp"></i></div>';
      barBox.appendChild(el);
      const b = { el, gh: el.querySelector('.gh'), hp: el.querySelector('.hp'), owner: null, on: false, sx: 0, sy: 0, sc: 1 };
      bars.push(b); barFree.push(b);
    }
    healEl = document.createElement('div'); healEl.id = 'healfx';
    if (vig && vig.parentNode) vig.parentNode.insertBefore(healEl, vig); else document.body.appendChild(healEl);
    V.ready = true;
  };
  V.setScale = function (s) { if (pool) pool.uniforms.uScale.value = s; };

  /* ================================================================
     Small helpers
     ================================================================ */
  const emit = (o) => pool.emit(o);
  const floorY = (x, z) => ctx.floorY(x, z);
  /* a tongue of fire standing on the ground at (x, gy, z): size is its height on screen */
  function flame(x, gy, z, size, life, vy, o) {
    o = o || {};
    emit({ x, y: gy + size * LIFT, z, vx: o.vx || 0, vy, vz: o.vz || 0, life, size, sizeEnd: size * (o.end === undefined ? 0.5 : o.end), kind: 0,
      r: o.r === undefined ? 1 : o.r, g: o.g === undefined ? 1 : o.g, b: o.b === undefined ? 1 : o.b, a: o.a === undefined ? 1 : o.a, drag: o.drag === undefined ? 0.7 : o.drag });
  }
  function ember(x, y, z, vx, vy, vz, life, size, col, grav) {
    emit({ x, y, z, vx, vy, vz, life, size, sizeEnd: size * 0.3, kind: 4, r: col ? col[0] : 1.5, g: col ? col[1] : 0.55, b: col ? col[2] : 0.1, a: 1, drag: 0.8, grav: grav === undefined ? 2.5 : grav });
  }
  function glint(kind, x, y, z, size, life, col, o) {
    o = o || {};
    emit({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life, size, sizeEnd: o.end === undefined ? size * 0.4 : o.end, kind, r: col[0], g: col[1], b: col[2], a: o.a === undefined ? 1 : o.a, drag: o.drag || 0, grav: o.grav || 0 });
  }
  function shards(x, y, z, n, col, speed, up) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = speed * (0.4 + rnd() * 0.6);
      emit({ x, y, z, vx: Math.cos(a) * s, vy: up * (0.4 + rnd() * 0.8), vz: Math.sin(a) * s, life: rr(0.55, 1.0), size: rr(0.12, 0.22), sizeEnd: 0.05, kind: 3, r: col[0], g: col[1], b: col[2], a: 1, drag: 0.6, grav: 9 });
    }
  }
  const cand = (x, y, z, r, g, b, i) => { if (i > 0.05) cands.push({ x, y, z, r, g, b, i }); };
  function applyLight() {
    let best = null;
    for (const c of cands) if (!best || c.i > best.i) best = c;
    if (!best) { light.intensity = 0; return; }
    light.position.set(best.x, best.y, best.z); light.color.setRGB(best.r, best.g, best.b); light.intensity = best.i;
  }
  const sample = (tr, s, out) => {                      // a point along the trail's polyline, s world units from its start
    const n = tr.n;
    if (n < 2) { out[0] = tr.px[0]; out[1] = tr.pz[0]; return; }
    let i = 1; while (i < n - 1 && tr.ps[i] < s) i++;
    const s0 = tr.ps[i - 1], s1 = tr.ps[i], k = s1 > s0 ? clamp((s - s0) / (s1 - s0), 0, 1) : 0;
    out[0] = tr.px[i - 1] + (tr.px[i] - tr.px[i - 1]) * k; out[1] = tr.pz[i - 1] + (tr.pz[i] - tr.pz[i - 1]) * k;
  };
  const SMP = [0, 0];

  /* ================================================================
     Cinder Trail
     ================================================================ */
  const TRAIL_LIFE = 1.5, DASH_SPEED = 15;
  function writeRibbon(tr) {
    const n = tr.n, half = 0.54;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = tr.px[b] - tr.px[a], dz = tr.pz[b] - tr.pz[a];
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const nx = -dz, nz = dx, w = half * (0.55 + 0.45 * Math.min(1, tr.ps[i] / 0.5));
      for (let sd = 0; sd < 2; sd++) {
        const side = sd ? 1 : -1, X = tr.px[i] + nx * w * side, Z = tr.pz[i] + nz * w * side, k = i * 2 + sd;
        tr.pos[k * 3] = X; tr.pos[k * 3 + 1] = floorY(X, Z) + 0.06; tr.pos[k * 3 + 2] = Z;
        tr.uv[k * 2] = tr.ps[i]; tr.uv[k * 2 + 1] = side;
      }
    }
    tr.g.attributes.position.needsUpdate = true; tr.g.attributes.uv.needsUpdate = true;
    tr.g.setDrawRange(0, Math.max(0, n - 1) * 6);
  }
  function addPoint(tr, x, z) {
    if (tr.n >= tr.MAXP) return false;
    if (tr.n > 0) {
      const dx = x - tr.px[tr.n - 1], dz = z - tr.pz[tr.n - 1], d = Math.hypot(dx, dz);
      if (d < 0.02) return false;
      tr.ps[tr.n] = tr.ps[tr.n - 1] + d;
    } else tr.ps[0] = 0;
    tr.px[tr.n] = x; tr.pz[tr.n] = z; tr.n++;
    return true;
  }
  V.cinder = {
    /* the dash has begun: take a ribbon, light the heel */
    begin(x, z) {
      let tr = trails.find((q) => !q.on);
      if (!tr) { tr = trails.reduce((a, b) => (a.t > b.t ? a : b)); }
      tr.on = true; tr.t = 0; tr.n = 0; tr.dashing = true; tr.lastStep = 0; tr.acc = 0; tr.carry = 0; tr.life = TRAIL_LIFE;
      tr.mat.uniforms.uLife.value = TRAIL_LIFE; tr.mat.uniforms.uSpeed.value = DASH_SPEED; tr.mat.uniforms.uFade.value = 1; tr.mat.uniforms.uT.value = 0;
      tr.mesh.visible = true; tr.g.setDrawRange(0, 0);
      addPoint(tr, x, z);
      V.curTrail = tr;
      const gy = floorY(x, z);
      for (let i = 0; i < 6; i++) flame(x + rr(-0.2, 0.2), gy, z + rr(-0.2, 0.2), rr(0.8, 1.3), rr(0.4, 0.6), rr(0.5, 1.1), { drag: 1.2 });
      for (let i = 0; i < 10; i++) { const a = rnd() * TAU, s = rr(1.5, 3.5); ember(x, gy + 0.2, z, Math.cos(a) * s, rr(1.5, 3.5), Math.sin(a) * s, rr(0.4, 0.8), rr(0.09, 0.15)); }
      ctx.audio.ignite();
    },
    /* every frame of the dash, with where the player was and where they are now */
    step(x0, z0, x1, z1) {
      const tr = V.curTrail; if (!tr || !tr.on || !tr.dashing) return;
      tr.lastStep = tr.t;
      addPoint(tr, x1, z1);
      writeRibbon(tr);
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
      if (len < 1e-4) return;
      const ux = dx / len, uz = dz / len;
      tr.carry += len;
      const sp = 0.15;
      let guard = 0;
      while (tr.carry >= sp && guard++ < 12) {
        tr.carry -= sp;
        const k = 1 - tr.carry / len, x = x0 + dx * k, z = z0 + dz * k, gy = floorY(x, z);
        flame(x + rr(-0.12, 0.12), gy, z + rr(-0.12, 0.12), rr(0.7, 1.15), rr(0.45, 0.8), rr(0.6, 1.3), { vx: -ux * rr(0, 0.7), vz: -uz * rr(0, 0.7), drag: 1.1 });
        if (rnd() < 0.55) ember(x, gy + 0.15, z, -ux * rr(0.3, 1.2) + rr(-0.6, 0.6), rr(1.0, 2.8), -uz * rr(0.3, 1.2) + rr(-0.6, 0.6), rr(0.5, 1.0), rr(0.06, 0.11));
        if (rnd() < 0.18) glint(2, x, gy + 0.35, z, rr(0.2, 0.34), rr(0.25, 0.45), [1.6, 0.9, 0.35], { vy: rr(0.3, 0.9) });
      }
      /* the heel: a bigger tongue that rides with the player, dragged backwards by the speed of the dash */
      const gy = floorY(x1, z1);
      flame(x1, gy, z1, rr(0.95, 1.4), 0.4, 0.8, { vx: -ux * 2.2, vz: -uz * 2.2, drag: 2.0 });
      cands.push({ x: x1, y: 0.5, z: z1, r: 1.0, g: 0.42, b: 0.1, i: 34 });
    },
    /* a creature has been caught in it */
    ignite(e, hpBefore) {
      const gy = rootY(e), h = bodyH(e);
      for (let i = 0; i < 9; i++) {
        const a = rnd() * TAU, s = rr(0.6, 1.6);
        flame(e.x + Math.cos(a) * e.r * 0.5, gy + rr(0, h * 0.6), e.z + Math.sin(a) * e.r * 0.5, rr(0.7, 1.3) + e.r * 0.5, rr(0.4, 0.7), rr(0.8, 1.8), { vx: Math.cos(a) * s, vz: Math.sin(a) * s });
      }
      for (let i = 0; i < 16; i++) { const a = rnd() * TAU, s = rr(1.5, 4.5); ember(e.x, gy + h * 0.5, e.z, Math.cos(a) * s, rr(1.0, 4), Math.sin(a) * s, rr(0.5, 1.0), rr(0.07, 0.13)); }
      const st = fxOf(e); st.pulse = 1.4; st.show = 1.3;
      if (hpBefore !== undefined) { st.ghost = Math.max(st.ghost, clamp(hpBefore / e.maxHp, 0, 1)); st.hold = 0.45; }
      st.lastHp = e.hp;
      ctx.audio.sizzle();
    }
  };
  function updateTrails(dt) {
    for (const tr of trails) {
      if (!tr.on) continue;
      tr.t += dt;
      if (tr.dashing && tr.t - tr.lastStep > 0.07) tr.dashing = false;
      const u = tr.mat.uniforms;
      u.uT.value = tr.t;
      const endT = tr.life + 0.35;
      if (tr.t >= endT) { tr.on = false; tr.mesh.visible = false; if (V.curTrail === tr) V.curTrail = null; continue; }
      u.uFade.value = 1 - sstep(tr.life, endT, tr.t);
      const total = tr.n ? tr.ps[tr.n - 1] : 0;
      if (tr.n < 2 || total < 0.05) continue;
      /* tongues keep rising out of the part of the line that is burning right now */
      const env = Math.min(1, tr.t / 0.08) * (1 - sstep(tr.life * 0.5, tr.life, tr.t));
      tr.acc += dt * 52 * env;
      let guard = 0;
      while (tr.acc >= 1 && guard++ < 10) {
        tr.acc -= 1;
        const s = rnd() * total, age = tr.t - s / DASH_SPEED;
        if (age < 0.03 || age > tr.life * 0.8) continue;
        sample(tr, s, SMP);
        const k = 1 - age / tr.life * 0.55, a = rnd() * TAU, off = rnd() * 0.32;
        const x = SMP[0] + Math.cos(a) * off, z = SMP[1] + Math.sin(a) * off;
        flame(x, floorY(x, z), z, rr(0.5, 0.95) * k, rr(0.32, 0.62), rr(0.35, 0.9), { vx: rr(-0.2, 0.2), vz: rr(-0.2, 0.2), a: 0.95 });
        if (rnd() < 0.22) ember(x, floorY(x, z) + 0.2, z, rr(-0.5, 0.5), rr(0.8, 2.2), rr(-0.5, 0.5), rr(0.6, 1.2), rr(0.05, 0.09));
      }
      sample(tr, total * 0.5, SMP);
      cand(SMP[0], 0.6, SMP[1], 1.0, 0.42, 0.1, 30 * env);
    }
  }

  /* ================================================================
     A creature on fire
     ================================================================ */
  const rootY = (e) => (e.m && e.m.root ? e.m.root.position.y : 0);
  const bodyH = (e) => 0.45 + e.r * 1.5;
  function fxOf(e) {
    return e._fx || (e._fx = { k: 0, acc: 0, pulse: 0, bar: null, show: 0, ghost: clamp(e.hp / e.maxHp, 0, 1), hold: 0, lastHp: e.hp, ice: null });
  }
  function takeBar(e, st) {
    if (st.bar) return st.bar;
    const b = barFree.pop(); if (!b) return null;
    b.owner = e; b.on = true; st.bar = b;
    b.sc = 1;
    b.el.style.width = Math.round(34 + clamp(e.r, 0.2, 1.4) * 34) + 'px';
    return b;
  }
  function freeBar(st) {
    const b = st.bar; if (!b) return;
    b.el.style.opacity = '0'; b.el.style.visibility = 'hidden'; b.owner = null; b.on = false; st.bar = null; barFree.push(b);
  }
  /* each damaging tick of the fire: a little eruption, and the bar flinches */
  V.foeTick = function (e) {
    const st = fxOf(e), gy = rootY(e), h = bodyH(e);
    st.pulse = 1;
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU;
      flame(e.x + Math.cos(a) * e.r * 0.6, gy + rr(0, h * 0.7), e.z + Math.sin(a) * e.r * 0.6, rr(0.55, 0.95) + e.r * 0.5, rr(0.3, 0.5), rr(1.2, 2.2), { vx: Math.cos(a) * 0.6, vz: Math.sin(a) * 0.6 });
    }
    for (let i = 0; i < 9; i++) { const a = rnd() * TAU, s = rr(0.8, 2.6); ember(e.x, gy + h * 0.6, e.z, Math.cos(a) * s, rr(1.5, 3.6), Math.sin(a) * s, rr(0.4, 0.8), rr(0.05, 0.1)); }
    ctx.audio.crackle();
  };
  V.foeDeath = function (e) {
    const st = e._fx;
    if (st) { st.show = 0; freeBar(st); }
    if (!(e.cinderBurn > 0)) return;
    const gy = rootY(e), h = bodyH(e);
    for (let i = 0; i < 10; i++) {
      const a = rnd() * TAU, s = rr(0.3, 1.2);
      flame(e.x + Math.cos(a) * e.r * 0.6, gy + rr(0, h * 0.5), e.z + Math.sin(a) * e.r * 0.6, rr(0.9, 1.6) + e.r * 0.6, rr(0.5, 0.9), rr(0.8, 2.0), { vx: Math.cos(a) * s, vz: Math.sin(a) * s });
    }
    for (let i = 0; i < 28; i++) { const a = rnd() * TAU, s = rr(0.6, 3.2); ember(e.x, gy + h * 0.5, e.z, Math.cos(a) * s, rr(1.5, 5), Math.sin(a) * s, rr(0.7, 1.4), rr(0.05, 0.11), null, 1.6); }
    for (let i = 0; i < 6; i++) emit({ x: e.x + rr(-0.2, 0.2), y: gy + h * 0.6, z: e.z + rr(-0.2, 0.2), vx: rr(-0.3, 0.3), vy: rr(0.5, 1.1), vz: rr(-0.3, 0.3), life: rr(0.7, 1.1), size: rr(0.5, 0.8) + e.r * 0.5, sizeEnd: 1.4 + e.r, kind: 5, r: 0.3, g: 0.14, b: 0.05, a: 0.5, drag: 1.1 });
    cand(e.x, 0.8, e.z, 1.0, 0.45, 0.12, 22);
  };
  function foesUpdate(dt, enemies) {
    const t = ED.shared.uTime.value;
    for (const e of enemies) {
      if (e.dead) { if (e._fx && e._fx.ice) releaseShell(e); continue; }
      const burning = e.cinderBurn > 0;
      const frozen = e.frozen > 0;
      if (!burning && !e._fx) {
        if (frozen) shellUpdate(e);
        continue;
      }
      const st = fxOf(e);
      /* skin: heat seams crawl over it while it burns, and fade back as it cools */
      st.k = U.damp(st.k, burning ? Math.min(1, e.cinderBurn / 0.7) : 0, burning ? 9 : 4, dt);
      st.pulse = Math.max(0, st.pulse - dt * 2.8);
      const ud = e.m && e.m.mat && e.m.mat.userData;
      if (ud && ud.uBurn) ud.uBurn.value = st.k < 0.01 && st.pulse < 0.01 ? 0 : Math.min(1.5, st.k * (0.82 + 0.18 * Math.sin(t * 15 + e.phase)) + st.pulse * 0.7);
      if (burning) {
        const gy = rootY(e), h = bodyH(e), sz = 0.55 + e.r * 0.85;
        st.acc += dt * (14 + 30 * e.r) * st.k;
        let guard = 0;
        while (st.acc >= 1 && guard++ < 6) {
          st.acc -= 1;
          const a = rnd() * TAU, rad = Math.sqrt(rnd()) * e.r * 0.8;
          flame(e.x + Math.cos(a) * rad, gy + rr(0.02, h * 0.85), e.z + Math.sin(a) * rad, sz * rr(0.65, 1.15), rr(0.32, 0.58), rr(0.7, 1.5), { vx: e.kx * 0.2, vz: e.kz * 0.2, a: 0.95 });
          if (rnd() < 0.28) ember(e.x + Math.cos(a) * rad, gy + h * rr(0.3, 1.0), e.z + Math.sin(a) * rad, rr(-0.4, 0.4), rr(0.9, 2.4), rr(-0.4, 0.4), rr(0.5, 1.0), rr(0.04, 0.08));
          if (rnd() < 0.12) emit({ x: e.x + Math.cos(a) * rad, y: gy + h * 0.95, z: e.z + Math.sin(a) * rad, vx: rr(-0.15, 0.15), vy: rr(0.5, 0.9), vz: rr(-0.15, 0.15), life: rr(0.7, 1.1), size: rr(0.3, 0.45), sizeEnd: 0.9, kind: 5, r: 0.22, g: 0.12, b: 0.06, a: 0.42, drag: 1.0 });
        }
        cand(e.x, gy + h * 0.5, e.z, 1.0, 0.42, 0.1, 9 * st.k + 7 * st.pulse);
        st.show = 1.3;
      } else if (st.show > 0) st.show -= dt;
      /* the bar: hp now, and a pale chip that lingers where it used to be and then drains */
      if (st.show > 0) {
        const b = takeBar(e, st);
        if (b) {
          const frac = clamp(e.hp / e.maxHp, 0, 1);
          if (e.hp < st.lastHp - 1e-4) st.hold = 0.42;
          st.lastHp = e.hp;
          if (st.hold > 0) st.hold -= dt; else if (st.ghost > frac) st.ghost = Math.max(frac, st.ghost - dt * 0.8);
          if (st.ghost < frac) st.ghost = frac;
          b.hp.style.transform = 'scaleX(' + frac.toFixed(3) + ')';
          b.gh.style.transform = 'scaleX(' + clamp(st.ghost, 0, 1).toFixed(3) + ')';
          b.sc = 1 + 0.32 * st.pulse;
          b.el.style.opacity = String(Math.min(1, st.show / 0.3));
        }
      } else if (st.bar) freeBar(st);
      if (frozen) shellUpdate(e);
      else if (st.ice) releaseShell(e);
    }
  }
  /* bars follow their creature on the screen; called after the camera has moved this frame */
  V.late = function () {
    if (!V.ready) return;
    const w = global.innerWidth, h = global.innerHeight;
    for (const b of bars) {
      if (!b.on || !b.owner) continue;
      const e = b.owner;
      tv.set(e.x, rootY(e) + bodyH(e) + 0.4, e.z).project(camera);
      if (tv.z > 1 || Math.abs(tv.x) > 1.15 || Math.abs(tv.y) > 1.15) { b.el.style.visibility = 'hidden'; continue; }
      b.el.style.visibility = 'visible';
      b.el.style.transform = 'translate(' + ((tv.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tv.y * 0.5 + 0.5) * h).toFixed(1) + 'px) translate(-50%,-50%) scale(' + b.sc.toFixed(3) + ')';
    }
    if (healEl) healEl.style.opacity = healT > 0 ? String(Math.min(1, healT) * 0.9) : '0';
  };

  /* ================================================================
     Frost on a creature: a ring of ice that grows around it and breaks when it thaws
     ================================================================ */
  function takeSpike() { return spikes.find((s) => !s.on) || null; }
  function placeSpike(s, x, z, h, w, tilt, yaw, delay, hold, owner) {
    s.on = true; s.t = 0; s.delay = delay; s.hold = hold; s.w = w; s.h = h; s.owner = owner || null;
    s.mesh.position.set(x, floorY(x, z) - 0.02, z);
    s.mesh.rotation.set(tilt, yaw, 0, 'YXZ');
    s.mesh.scale.set(0.001, 0.001, 0.001); s.mesh.visible = false;
  }
  function shatterSpike(s) {
    const p = s.mesh.position;
    shards(p.x, p.y + s.h * 0.4, p.z, 4, [0.7, 0.92, 1.1], 2.2, 3.2);
    glint(7, p.x, p.y + s.h * 0.5, p.z, 0.3, 0.5, [0.8, 0.95, 1.2], { vy: 0.4, grav: 1 });
  }
  function shellUpdate(e) {
    const st = fxOf(e);
    if (!st.ice) {
      st.ice = [];
      const n = 5 + Math.round(e.r * 5), h = bodyH(e);
      for (let i = 0; i < n; i++) {
        const s = takeSpike(); if (!s) break;
        const a = (i / n) * TAU + rr(-0.2, 0.2), rad = e.r * rr(0.85, 1.15);
        placeSpike(s, e.x + Math.cos(a) * rad, e.z + Math.sin(a) * rad, h * rr(0.7, 1.25), 0.1 + e.r * 0.22 + rr(0, 0.05), rr(0.18, 0.42), Math.atan2(Math.cos(a), Math.sin(a)), i * 0.025, Infinity, e);
        st.ice.push(s);
      }
      const gy = rootY(e);
      for (let i = 0; i < 7; i++) glint(7, e.x + rr(-e.r, e.r), gy + rr(0.2, h), e.z + rr(-e.r, e.r), rr(0.14, 0.24), rr(0.5, 0.9), [0.8, 0.95, 1.3], { vy: rr(0.1, 0.4), grav: 0.5 });
    }
    /* a cold breath rolls off it, and now and then a glint runs along the ice */
    if (rnd() < 0.09) {
      const gy = rootY(e);
      emit({ x: e.x + rr(-e.r, e.r), y: gy + 0.15, z: e.z + rr(-e.r, e.r), vx: rr(-0.3, 0.3), vy: rr(0.1, 0.35), vz: rr(-0.3, 0.3), life: rr(0.9, 1.4), size: rr(0.4, 0.6), sizeEnd: 1.1, kind: 5, r: 0.45, g: 0.7, b: 1.0, a: 0.28, drag: 0.8 });
    }
    if (rnd() < 0.05) glint(2, e.x + rr(-e.r, e.r), rootY(e) + rr(0.2, bodyH(e)), e.z + rr(-e.r, e.r), rr(0.22, 0.36), 0.4, [0.8, 0.95, 1.4]);
  }
  function releaseShell(e) {
    const st = e._fx; if (!st || !st.ice) return;
    for (const s of st.ice) { if (s.on && s.owner === e) { s.hold = 0; s.t = Math.min(s.t, s.delay + 0.2); } }
    st.ice = null;
  }
  function updateSpikes(dt) {
    for (const s of spikes) {
      if (!s.on) continue;
      s.t += dt;
      if (s.t < s.delay) continue;
      s.mesh.visible = true;
      const g = clamp((s.t - s.delay) / 0.2, 0, 1);
      let sc = easeOutBack(g);
      if (s.hold !== Infinity) {
        const over = s.t - s.delay - 0.2 - s.hold;
        if (over > 0) {
          const d = over / 0.22;
          if (d >= 1) { shatterSpike(s); s.on = false; s.mesh.visible = false; continue; }
          sc *= 1 - d * d;
        }
      }
      s.mesh.scale.set(s.w * sc, s.h * sc, s.w * sc);
    }
  }

  /* ================================================================
     Ground patches, domes, pillars, circles
     ================================================================ */
  function takeOf(list) { return list.find((q) => !q.on) || list.reduce((a, b) => (a.t > b.t ? a : b)); }

  /* burning or frozen ground; `delay` is how long a hostile one only smoulders before it can hurt */
  V.patch = function (kind, x, z, R, dur, hostile, delay) {
    if (!V.ready) return;
    const p = takeOf(patches);
    p.on = true; p.t = 0; p.dur = dur; p.kind = kind; p.x = x; p.z = z; p.R = R; p.acc = 0; p.acc2 = 0; p.delay = delay || 0; p.hostile = !!hostile;
    const y = floorY(x, z) + 0.055;
    for (const m of [p.fire, p.frost, p.scorch]) { m.position.set(x, y, z); m.scale.set(R * 1.18, 1, R * 1.18); m.visible = false; }
    p.fire.visible = kind === 'fire'; p.scorch.visible = kind === 'fire'; p.frost.visible = kind === 'frost';
  };
  function updatePatches(dt) {
    for (const p of patches) {
      if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.dur + 3.2) { p.on = false; p.fire.visible = p.frost.visible = p.scorch.visible = false; continue; }
      const prog = clamp(p.t / p.dur, 0, 1.2), live = p.t >= p.delay;
      if (p.kind === 'fire') {
        const u = p.fm.uniforms; u.uP.value = Math.min(1, prog); u.uI.value = live ? 1 : 0.35;
        p.fire.visible = p.t < p.dur;
        p.sm.uniforms.uA.value = sstep(0, 0.3, p.t) * (1 - sstep(p.dur, p.dur + 3.2, p.t)) * (live ? 1 : 0.4);
        if (p.t < p.dur) {
          const k = (live ? 1 : 0.3) * (1 - sstep(0.62, 1, prog));
          p.acc += dt * 34 * p.R * p.R * 0.45 * k;
          let guard = 0;
          while (p.acc >= 1 && guard++ < 8) {
            p.acc -= 1;
            const a = rnd() * TAU, rad = Math.sqrt(rnd()) * p.R * 0.85, x = p.x + Math.cos(a) * rad, z = p.z + Math.sin(a) * rad;
            flame(x, floorY(x, z), z, rr(0.55, 1.1) * (0.55 + 0.45 * (1 - rad / p.R)) * (1 - 0.4 * sstep(0.5, 1, prog)), rr(0.35, 0.7), rr(0.4, 1.1), { vx: rr(-0.2, 0.2), vz: rr(-0.2, 0.2) });
            if (rnd() < 0.2) ember(x, floorY(x, z) + 0.2, z, rr(-0.5, 0.5), rr(1.0, 2.6), rr(-0.5, 0.5), rr(0.6, 1.2), rr(0.05, 0.09));
          }
          cand(p.x, 0.7, p.z, 1.0, 0.45, 0.12, 24 * k);
        }
      } else {
        const u = p.im.uniforms; u.uP.value = Math.min(1, prog); u.uI.value = 1;
        p.frost.visible = p.t < p.dur;
        if (p.t < p.dur) {
          const k = 1 - sstep(0.6, 1, prog);
          p.acc += dt * 5 * k; p.acc2 += dt * 11 * k;
          while (p.acc >= 1) { p.acc -= 1; const a = rnd() * TAU, rad = Math.sqrt(rnd()) * p.R * 0.8; emit({ x: p.x + Math.cos(a) * rad, y: floorY(p.x, p.z) + 0.2, z: p.z + Math.sin(a) * rad, vx: Math.cos(a) * 0.25, vy: rr(0.1, 0.3), vz: Math.sin(a) * 0.25, life: rr(1.0, 1.6), size: rr(0.8, 1.3), sizeEnd: 1.8, kind: 5, r: 0.4, g: 0.68, b: 1.0, a: 0.3, drag: 0.7 }); }
          while (p.acc2 >= 1) { p.acc2 -= 1; const a = rnd() * TAU, rad = Math.sqrt(rnd()) * p.R * 0.9; glint(7, p.x + Math.cos(a) * rad, floorY(p.x, p.z) + rr(0.7, 1.5), p.z + Math.sin(a) * rad, rr(0.14, 0.24), rr(0.9, 1.5), [0.8, 0.95, 1.3], { vy: -rr(0.2, 0.5), vx: rr(-0.1, 0.1), a: 0.9 }); }
          cand(p.x, 0.6, p.z, 0.4, 0.7, 1.0, 14 * k);
        }
      }
    }
  }
  V.dome = function (mode, x, y, z, R, dur) {
    if (!V.ready) return;
    const d = takeOf(domes);
    d.on = true; d.t = 0; d.dur = dur; d.R = R; d.mat.uniforms.uMode.value = mode === 'ice' ? 1 : 0; d.mat.uniforms.uP.value = 0;
    d.mesh.position.set(x, y, z); d.mesh.scale.setScalar(R * 0.2); d.mesh.visible = true;
  };
  function updateDomes(dt) {
    for (const d of domes) {
      if (!d.on) continue;
      d.t += dt;
      const k = d.t / d.dur;
      if (k >= 1) { d.on = false; d.mesh.visible = false; continue; }
      d.mat.uniforms.uP.value = k;
      d.mesh.scale.setScalar(d.R * (0.2 + 0.8 * (1 - Math.pow(1 - k, 3))));
    }
  }
  V.pillar = function (x, z, R, H, dur, colA, colB) {
    if (!V.ready) return;
    const p = takeOf(pillars);
    p.on = true; p.t = 0; p.dur = dur; p.R = R; p.H = H;
    p.mat.uniforms.uColA.value.setRGB(colA[0], colA[1], colA[2]); p.mat.uniforms.uColB.value.setRGB(colB[0], colB[1], colB[2]);
    p.mesh.position.set(x, floorY(x, z), z); p.mesh.visible = true;
  };
  function updatePillars(dt) {
    for (const p of pillars) {
      if (!p.on) continue;
      p.t += dt;
      const k = p.t / p.dur;
      if (k >= 1) { p.on = false; p.mesh.visible = false; continue; }
      p.mat.uniforms.uP.value = k;
      const grow = 1 - Math.pow(1 - Math.min(1, k * 4), 3);
      p.mesh.scale.set(p.R * (1.2 - 0.35 * k), p.H * (0.35 + 0.65 * grow), p.R * (1.2 - 0.35 * k));
    }
  }
  V.sigil = function (x, z, R, dur, colA, colB, n, ticks) {
    if (!V.ready) return;
    const s = takeOf(sigils);
    s.on = true; s.t = 0; s.dur = dur; s.R = R; s.spin = rnd() < 0.5 ? 1 : -1;
    const u = s.mat.uniforms; u.uN.value = n || 3; u.uTicks.value = ticks || 24; u.uP.value = 0;
    u.uCol.value.setRGB(colA[0], colA[1], colA[2]); u.uCol2.value.setRGB(colB[0], colB[1], colB[2]);
    s.mesh.position.set(x, floorY(x, z) + 0.07, z); s.mesh.scale.set(R * 0.5, 1, R * 0.5); s.mesh.visible = true;
  };
  function updateSigils(dt) {
    for (const s of sigils) {
      if (!s.on) continue;
      s.t += dt;
      const k = s.t / s.dur;
      if (k >= 1) { s.on = false; s.mesh.visible = false; continue; }
      const u = s.mat.uniforms;
      u.uP.value = k; u.uRot.value = s.spin * s.t * 1.6;
      const e = 0.5 + 0.5 * (1 - Math.pow(1 - Math.min(1, k * 2.5), 3));
      s.mesh.scale.set(s.R * e, 1, s.R * e);
    }
  }

  /* ================================================================
     The potions
     ================================================================ */
  const D = { on: false, t: 0, wind: false, draught: false, did: {}, accA: 0, accB: 0, accC: 0, px: 0, pz: 0 };
  const MOUTH = [0, 0, 0], HEAD = [0, 0, 0];
  function drinkBegin(opts) {
    D.on = true; D.t = 0; D.wind = !!(opts && opts.wind); D.did = {}; D.accA = D.accB = D.accC = 0;
  }
  V.drink = { begin: drinkBegin };
  const HEAL_A = [1.0, 0.16, 0.30], HEAL_B = [1.0, 0.78, 0.42], WIND_A = [0.25, 1.0, 0.7], WIND_B = [0.85, 1.0, 0.8];
  function launchCork(x, y, z, vx, vy, vz) {
    const c = corks.find((q) => !q.on) || corks[0];
    c.on = true; c.t = 0; c.vx = vx; c.vy = vy; c.vz = vz; c.mesh.position.set(x, y, z); c.mesh.visible = true;
  }
  function updateCorks(dt) {
    for (const c of corks) {
      if (!c.on) continue;
      c.t += dt; c.vy -= 13 * dt;
      const m = c.mesh;
      m.position.x += c.vx * dt; m.position.y += c.vy * dt; m.position.z += c.vz * dt;
      m.rotation.x += dt * 14; m.rotation.z += dt * 9;
      const gy = floorY(m.position.x, m.position.z) + 0.02;
      if (m.position.y <= gy || c.t > 1.4) {
        c.on = false; m.visible = false;
        for (let i = 0; i < 3; i++) glint(1, m.position.x, gy + 0.05, m.position.z, rr(0.12, 0.2), 0.25, [0.9, 0.7, 0.45], { vy: rr(0.2, 0.6) });
      }
    }
  }
  function drinkUpdate(dt) {
    const pm = ctx.pm();
    const bu = pm.potionBottle.material.userData;
    if (!D.on) { if (bu && bu.uWarm) bu.uWarm.value.setRGB(0, 0, 0); V.warm.setRGB(0, 0, 0); return; }
    const p = ctx.player();
    D.t += dt;
    const t = D.t, wind = D.wind, colA = wind ? WIND_A : HEAL_A, colB = wind ? WIND_B : HEAL_B;
    ctx.bottleMouth(MOUTH); ctx.headPos(HEAD);
    /* the cork leaves with a pop, and the glass gives a glint */
    if (!D.did.cork && t >= 0.03) {
      D.did.cork = true;
      launchCork(MOUTH[0], MOUTH[1], MOUTH[2], Math.sin(p.dir) * 0.8 + rr(-0.5, 0.5), 3.2, Math.cos(p.dir) * 0.8 + rr(-0.5, 0.5));
      glint(2, MOUTH[0], MOUTH[1], MOUTH[2], 0.42, 0.28, [1.3, 1.1, 0.9]);
      for (let i = 0; i < 5; i++) glint(1, MOUTH[0] + rr(-0.03, 0.03), MOUTH[1], MOUTH[2] + rr(-0.03, 0.03), 0.16, 0.35, [colA[0] * 1.2, colA[1] * 1.2, colA[2] * 1.2], { vx: rr(-0.5, 0.5), vy: rr(0.6, 1.3), vz: rr(-0.5, 0.5), drag: 2 });
      ctx.audio.cork();
    }
    /* the gulp: a thread of light runs from the neck of the bottle to the mouth */
    const gulp = t > 0.16 && t < 0.58;
    if (gulp) {
      D.accA += dt * 70;
      const dx = HEAD[0] - MOUTH[0], dy = HEAD[1] - MOUTH[1], dz = HEAD[2] - MOUTH[2];
      let guard = 0;
      while (D.accA >= 1 && guard++ < 6) {
        D.accA -= 1;
        const k = rnd() * 0.3;
        emit({ x: MOUTH[0] + dx * k, y: MOUTH[1] + dy * k, z: MOUTH[2] + dz * k, vx: dx * 3.2 + rr(-0.15, 0.15), vy: dy * 3.2 + rr(-0.1, 0.2), vz: dz * 3.2 + rr(-0.15, 0.15), life: 0.26, size: rr(0.07, 0.13), sizeEnd: 0.03, kind: 1, r: colA[0] * 1.4, g: colA[1] * 1.4, b: colA[2] * 1.4, a: 0.95 });
        if (rnd() < 0.3) glint(2, MOUTH[0] + dx * k, MOUTH[1] + dy * k, MOUTH[2] + dz * k, 0.2, 0.2, colB);
      }
      if (!D.did.gulp1 && t > 0.3) { D.did.gulp1 = true; ctx.audio.gulp(); }
    }
    const bg = t < 0.16 ? t / 0.16 * 0.3 : t < 0.62 ? 0.3 + 1.1 * Math.sin((t - 0.16) / 0.46 * Math.PI) : Math.max(0, 0.3 - (t - 0.62) * 1.5);
    if (bu && bu.uWarm) bu.uWarm.value.setRGB(colA[0] * bg * 1.3, colA[1] * bg * 1.3, colA[2] * bg * 1.3);
    /* the swallow: the circle, the pillar, a flush of light through the body */
    if (!D.did.burst && t >= 0.56) {
      D.did.burst = true;
      D.px = p.x; D.pz = p.z;
      V.sigil(p.x, p.z, wind ? 1.9 : 1.7, 1.25, colA, colB, wind ? 5 : 4, wind ? 20 : 28);
      V.pillar(p.x, p.z, 0.62, 2.4, 1.0, colA, colB);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; glint(1, p.x + Math.cos(a) * 0.3, 0.12, p.z + Math.sin(a) * 0.3, 0.18, 0.5, [colA[0] * 1.5, colA[1] * 1.5, colA[2] * 1.5], { vx: Math.cos(a) * 2.2, vz: Math.sin(a) * 2.2, vy: 0.5, drag: 3 }); }
      healT = 1;
      ctx.audio.potionUp();
    }
    const after = t - 0.56;
    if (after > 0 && after < 1.15) {
      /* three strands wind up the body, and little crosses drift off it */
      const rise = after * 1.7, spin = after * 7.5, R = 0.5 - 0.1 * (after / 1.15);
      D.accB += dt * 66;
      let guard = 0;
      while (D.accB >= 1 && guard++ < 8) {
        D.accB -= 1;
        const s = Math.floor(rnd() * 3), th = spin + s * TAU / 3 + rr(-0.15, 0.15), yy = Math.max(0.05, rise + rr(-0.08, 0.08));
        const col = rnd() < 0.6 ? colA : colB;
        glint(rnd() < 0.45 ? 6 : 1, p.x + Math.cos(th) * R, yy, p.z + Math.sin(th) * R, rr(0.1, 0.2), rr(0.4, 0.7), [col[0] * 1.4, col[1] * 1.4, col[2] * 1.4], { vy: 0.55, vx: -Math.sin(th) * 0.4, vz: Math.cos(th) * 0.4, drag: 0.6 });
      }
      D.accC += dt * 12;
      while (D.accC >= 1) { D.accC -= 1; const a = rnd() * TAU, r0 = rr(0.2, 0.65); glint(6, p.x + Math.cos(a) * r0, rr(0.2, 0.8), p.z + Math.sin(a) * r0, rr(0.2, 0.3), rr(0.8, 1.2), [colA[0] * 1.5, colA[1] * 1.5, colA[2] * 1.5], { vy: rr(0.6, 1.1), drag: 0.4 }); }
      const env = Math.sin(clamp(after / 1.15, 0, 1) * Math.PI);
      cand(p.x, 1.2, p.z, colA[0], colA[1] * 0.8 + 0.1, colA[2], 22 * env);
      const w = 1.4 * Math.max(0, 1 - after / 0.9) * Math.min(1, after / 0.08);
      V.warm.setRGB(colA[0] * w, colA[1] * w * 0.9, colA[2] * w * 0.9);
    } else V.warm.setRGB(0, 0, 0);
    if (t > 1.9) { D.on = false; V.warm.setRGB(0, 0, 0); if (bu && bu.uWarm) bu.uWarm.value.setRGB(0, 0, 0); }
  }
  /* Second Wind: a slipstream that follows you while you are swift */
  function windUpdate(dt) {
    const p = ctx.player();
    if (!(p.windT > 0) || p.dead) return;
    const sp = Math.hypot(p.vx, p.vz);
    const k = Math.min(1, p.windT / 0.6);
    D.windAcc = (D.windAcc || 0) + dt * (10 + sp * 5) * k;
    let guard = 0;
    while (D.windAcc >= 1 && guard++ < 4) {
      D.windAcc -= 1;
      const a = rnd() * TAU, ux = sp > 0.3 ? p.vx / sp : 0, uz = sp > 0.3 ? p.vz / sp : 0;
      glint(2, p.x + Math.cos(a) * 0.3, rr(0.1, 1.0), p.z + Math.sin(a) * 0.3, rr(0.16, 0.3), rr(0.35, 0.6), [0.5, 1.4, 1.0], { vx: -ux * rr(0.8, 2.2), vz: -uz * rr(0.8, 2.2), vy: rr(0.1, 0.5), drag: 1.5 });
      if (sp > 1.5 && rnd() < 0.5) glint(5, p.x - ux * 0.3, rr(0.15, 0.5), p.z - uz * 0.3, rr(0.5, 0.8), rr(0.4, 0.7), [0.25, 0.8, 0.55], { vx: -ux * 0.9, vz: -uz * 0.9, a: 0.35, end: 1.2, drag: 1.2 });
    }
  }

  /* Ember Draught: the tonic comes back up as a ring of fire */
  V.nova = function (x, z, R) {
    if (!V.ready) return;
    V.dome('fire', x, 0, z, R * 0.92, 0.55);
    V.sigil(x, z, R * 1.05, 0.9, [1.0, 0.4, 0.06], [1.0, 0.85, 0.4], 4, 32);
    const gy = floorY(x, z);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU + rr(-0.1, 0.1), s = R / 0.42 * rr(0.8, 1.1);
      flame(x + Math.cos(a) * 0.5, gy, z + Math.sin(a) * 0.5, rr(0.8, 1.35), 0.46, rr(0.3, 0.9), { vx: Math.cos(a) * s, vz: Math.sin(a) * s, drag: 3.2 });
    }
    for (let i = 0; i < 24; i++) { const a = rnd() * TAU, s = rr(3, 8); ember(x, gy + 0.3, z, Math.cos(a) * s, rr(1, 4), Math.sin(a) * s, rr(0.5, 1.0), rr(0.07, 0.13)); }
    cands.push({ x, y: 1.0, z, r: 1.0, g: 0.5, b: 0.12, i: 60 });
  };

  /* ================================================================
     Hurled flasks
     ================================================================ */
  const flaskAcc = {};
  V.flask = {
    /* every frame the flask is in the air */
    trail(kind, x, y, z, vx, vz, dt) {
      if (!V.ready) return;
      const a = flaskAcc[kind] = (flaskAcc[kind] || 0);
      const sp = Math.hypot(vx, vz) || 1, ux = vx / sp, uz = vz / sp, gy = y - 0.25;
      if (kind === 'fire') {
        flaskAcc.fire = a + dt * 75;
        let guard = 0;
        while (flaskAcc.fire >= 1 && guard++ < 6) {
          flaskAcc.fire -= 1;
          const k = rnd() * 0.8;
          emit({ x: x - ux * k * 0.5 + rr(-0.05, 0.05), y: y + rr(-0.05, 0.1) + 0.2, z: z - uz * k * 0.5 + rr(-0.05, 0.05), vx: -ux * rr(0.4, 1.6), vy: rr(0.3, 1.1), vz: -uz * rr(0.4, 1.6), life: rr(0.22, 0.4), size: rr(0.3, 0.55), sizeEnd: 0.12, kind: 0, r: 1, g: 1, b: 1, a: 1, drag: 1.4 });
          if (rnd() < 0.5) ember(x, y, z, -ux * rr(0.5, 2) + rr(-0.5, 0.5), rr(0.2, 1.4), -uz * rr(0.5, 2) + rr(-0.5, 0.5), rr(0.4, 0.8), rr(0.05, 0.09), null, 4);
        }
        glint(1, x, y, z, 0.95, 0.07, [1.5, 0.55, 0.12], { a: 0.5, end: 0.8 });
      } else {
        flaskAcc.frost = a + dt * 55;
        let guard = 0;
        while (flaskAcc.frost >= 1 && guard++ < 5) {
          flaskAcc.frost -= 1;
          glint(7, x + rr(-0.08, 0.08), y + rr(-0.05, 0.1), z + rr(-0.08, 0.08), rr(0.15, 0.26), rr(0.4, 0.7), [0.75, 0.93, 1.3], { vx: -ux * rr(0.2, 0.9), vz: -uz * rr(0.2, 0.9), vy: rr(-0.2, 0.3), drag: 1.2 });
          if (rnd() < 0.35) glint(2, x + rr(-0.1, 0.1), y + rr(0, 0.15), z + rr(-0.1, 0.1), rr(0.16, 0.28), rr(0.25, 0.4), [0.8, 1.1, 1.5]);
          if (rnd() < 0.2) glint(5, x, y, z, rr(0.35, 0.55), rr(0.4, 0.6), [0.4, 0.7, 1.0], { a: 0.35, end: 0.9, vx: -ux * 0.5, vz: -uz * 0.5, drag: 1.4 });
        }
        glint(1, x, y, z, 0.8, 0.07, [0.4, 0.8, 1.5], { a: 0.45, end: 0.7 });
      }
    },
    impact(kind, x, z, R) {
      if (!V.ready) return;
      const gy = floorY(x, z);
      if (kind === 'fire') {
        shards(x, gy + 0.4, z, 18, [1.3, 0.95, 0.6], 6, 5);
        V.dome('fire', x, gy, z, R * 0.95, 0.5);
        V.sigil(x, z, R * 0.95, 1.0, [1.0, 0.4, 0.05], [1.0, 0.82, 0.4], 3, 30);
        for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r0 = rnd() * 0.5; flame(x + Math.cos(a) * r0, gy, z + Math.sin(a) * r0, rr(1.3, 2.3), rr(0.5, 0.9), rr(1.0, 2.4), { vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.5, drag: 1.0 }); }
        for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, s = R / 0.35; flame(x + Math.cos(a) * 0.4, gy, z + Math.sin(a) * 0.4, rr(0.8, 1.2), 0.4, rr(0.3, 0.8), { vx: Math.cos(a) * s, vz: Math.sin(a) * s, drag: 3.4 }); }
        for (let i = 0; i < 30; i++) { const a = rnd() * TAU, s = rr(2, 8); ember(x, gy + 0.3, z, Math.cos(a) * s, rr(2, 6), Math.sin(a) * s, rr(0.6, 1.2), rr(0.06, 0.12)); }
        for (let i = 0; i < 6; i++) emit({ x: x + rr(-0.4, 0.4), y: gy + 0.5, z: z + rr(-0.4, 0.4), vx: rr(-0.6, 0.6), vy: rr(0.8, 1.6), vz: rr(-0.6, 0.6), life: rr(0.9, 1.4), size: rr(0.8, 1.2), sizeEnd: 2.4, kind: 5, r: 0.25, g: 0.13, b: 0.06, a: 0.5, drag: 0.8 });
      } else {
        shards(x, gy + 0.4, z, 20, [0.75, 0.93, 1.3], 6.5, 5);
        V.dome('ice', x, gy, z, R * 0.95, 0.55);
        V.sigil(x, z, R, 1.5, [0.35, 0.75, 1.0], [0.9, 1.0, 1.0], 3, 36);
        V.patch('frost', x, z, R * 0.9, 2.8, false, 0);
        const n = 11;
        for (let i = 0; i < n; i++) {
          const s = takeSpike(); if (!s) break;
          const a = (i / n) * TAU + rr(-0.25, 0.25), rad = rr(0.35, R * 0.78);
          placeSpike(s, x + Math.cos(a) * rad, z + Math.sin(a) * rad, rr(0.55, 1.35), rr(0.13, 0.22), rr(0.1, 0.4), Math.atan2(Math.cos(a), Math.sin(a)), i * 0.012 + rad * 0.05, rr(1.2, 1.7), null);
        }
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; glint(5, x + Math.cos(a) * 0.4, gy + 0.25, z + Math.sin(a) * 0.4, rr(1.1, 1.6), rr(0.8, 1.2), [0.45, 0.75, 1.0], { a: 0.35, end: 2.2, vx: Math.cos(a) * rr(2, 3.5), vz: Math.sin(a) * rr(2, 3.5), drag: 2.2 }); }
        for (let i = 0; i < 32; i++) { const a = rnd() * TAU, s = rr(0.5, 3.2); glint(7, x + Math.cos(a) * 0.3, gy + 0.3, z + Math.sin(a) * 0.3, rr(0.14, 0.28), rr(0.8, 1.4), [0.8, 0.95, 1.3], { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rr(0.8, 2.6), drag: 1.4, grav: 1.6 }); }
        cands.push({ x, y: 1.0, z, r: 0.4, g: 0.75, b: 1.0, i: 40 });
      }
    }
  };

  /* ================================================================
     What lies on the floor
     ================================================================ */
  function pickupsUpdate(dt, pickups) {
    for (const pk of pickups) {
      const k = pk.kind;
      if (k !== 'potion' && k !== 'fire' && k !== 'frost') continue;
      const gy = floorY(pk.x, pk.z) + (pk.y || 0);
      if (rnd() < dt * 3.2) {
        if (k === 'potion') glint(6, pk.x + rr(-0.12, 0.12), gy + 0.25, pk.z + rr(-0.12, 0.12), rr(0.2, 0.3), rr(0.7, 1.0), [1.5, 0.3, 0.42], { vy: rr(0.3, 0.6), a: 0.9 });
        else if (k === 'fire') flame(pk.x, gy + 0.22, pk.z, rr(0.28, 0.42), rr(0.3, 0.5), rr(0.2, 0.5), { a: 0.9 });
        else glint(7, pk.x + rr(-0.12, 0.12), gy + 0.3, pk.z + rr(-0.12, 0.12), rr(0.14, 0.22), rr(0.7, 1.1), [0.8, 0.95, 1.3], { vy: rr(0.1, 0.4), grav: 0.3 });
      }
      if (rnd() < dt * 6) glint(1, pk.x, gy + 0.18, pk.z, 0.55, 0.16, k === 'potion' ? [1.2, 0.2, 0.3] : k === 'fire' ? [1.3, 0.5, 0.1] : [0.35, 0.75, 1.3], { a: 0.32, end: 0.7 });
    }
  }

  /* ================================================================
     The frame
     ================================================================ */
  V.update = function (dt, playing, enemies, pickups) {
    if (!V.ready) return;
    updateTrails(dt); updatePatches(dt); updateDomes(dt); updatePillars(dt); updateSigils(dt); updateSpikes(dt); updateCorks(dt);
    drinkUpdate(dt);
    if (healT > 0) healT = Math.max(0, healT - dt * 1.6);
    if (playing) { foesUpdate(dt, enemies); pickupsUpdate(dt, pickups); windUpdate(dt); }
    pool.update(dt);
    applyLight();
    cands.length = 0;
  };
  /* a new floor, or a new run: nothing that was burning belongs to this one */
  V.clear = function () {
    if (!V.ready) return;
    pool.clear();
    for (const tr of trails) { tr.on = false; tr.mesh.visible = false; }
    V.curTrail = null;
    for (const p of patches) { p.on = false; p.fire.visible = p.frost.visible = p.scorch.visible = false; }
    for (const d of domes) { d.on = false; d.mesh.visible = false; }
    for (const p of pillars) { p.on = false; p.mesh.visible = false; }
    for (const s of sigils) { s.on = false; s.mesh.visible = false; }
    for (const s of spikes) { s.on = false; s.mesh.visible = false; s.owner = null; }
    for (const c of corks) { c.on = false; c.mesh.visible = false; }
    for (const b of bars) { b.el.style.opacity = '0'; b.el.style.visibility = 'hidden'; b.owner = null; b.on = false; }
    for (const k in flaskAcc) flaskAcc[k] = 0;
    barFree.length = 0; for (const b of bars) barFree.push(b);
    D.on = false; healT = 0; V.warm.setRGB(0, 0, 0);
    light.intensity = 0; cands.length = 0;
  };
  /* a pulse on the row of the satchel that was just used */
  V.hudPulse = function (id) {
    const el = document.getElementById(id); if (!el) return;
    const row = el.closest ? el.closest('.row') : el.parentNode; if (!row) return;
    row.classList.remove('use'); void row.offsetWidth; row.classList.add('use');
    setTimeout(() => row.classList.remove('use'), 520);
  };
})(window);
