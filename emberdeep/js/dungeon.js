/* EMBERDEEP — dungeon.js
   Procedural cave generator. Pure data in, pure data out (no DOM, no three.js)
   so it can be unit-tested and stress-tested in Node.
   Tile (x, z) covers world space [x, x+1] x [z, z+1]; its centre is (x+.5, z+.5). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else { root.ED = root.ED || {}; root.ED.dungeon = factory(root.ED.util); }
})(typeof window !== 'undefined' ? window : globalThis, function (U) {
  'use strict';

  const W = 64, H = 64, N = W * H;

  /* light colours are linear RGB */
  const C_TORCH = [1.0, 0.52, 0.2], C_SHROOM = [0.45, 1.0, 0.72], C_LAVA = [1.0, 0.36, 0.09];
  const C_SHAFT = [0.6, 0.74, 1.0];
  const C_CRYSTAL = [[0.3, 0.95, 0.9], [0.25, 0.85, 1.0], [0.35, 1.0, 0.75], [1.0, 0.45, 0.12], [0.7, 0.4, 1.0]];

  const EARLY = { 1: [['bat', 5], ['slime', 5]], 2: [['bat', 3], ['slime', 4], ['spider', 3]],
                  3: [['bat', 2], ['slime', 3], ['spider', 3], ['golem', 2]] };
  const LATE = [['bat', 2], ['slime', 2.5], ['spider', 2.5], ['golem', 3]];

  function generate(seed, depth) {
    const rng = new U.RNG((U.hash2(seed | 0, depth | 0, 1337) * 4294967296) | 0);
    const isBoss = depth % 5 === 0;
    const pi = (depth - 1) % 5;                       // palette index
    const T = new Uint8Array(N);                      // 1 = floor
    const solid = new Uint8Array(N);                  // tile blocked by scenery
    const occ = new Uint8Array(N);                    // tile already used by something
    const I = (x, z) => z * W + x;
    const isFloor = (x, z) => x >= 0 && z >= 0 && x < W && z < H && T[I(x, z)] === 1;
    const open = (x, z) => { if (x > 0 && z > 0 && x < W - 1 && z < H - 1) T[I(x, z)] = 1; };
    const disc = (cx, cz, r) => {
      for (let z = Math.floor(cz - r - 1); z <= cz + r + 1; z++)
        for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++)
          if ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= r * r) open(x, z);
    };
    const line = (ax, az, bx, bz, r) => {
      const d = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(d / 0.5));
      for (let k = 0; k <= steps; k++) { const t = k / steps; disc(ax + (bx - ax) * t, az + (bz - az) * t, r); }
    };

    function bfs(sx, sz, blocked) {
      const d = new Int32Array(N).fill(-1), q = new Int32Array(N);
      let qh = 0, qt = 0;
      const s = I(sx, sz);
      if (T[s] !== 1 || (blocked && blocked[s])) return d;
      d[s] = 0; q[qt++] = s;
      while (qh < qt) {
        const c = q[qh++], cx = c % W, dc = d[c] + 1;
        if (cx > 0) { const j = c - 1; if (d[j] < 0 && T[j] === 1 && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
        if (cx < W - 1) { const j = c + 1; if (d[j] < 0 && T[j] === 1 && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
        if (c >= W) { const j = c - W; if (d[j] < 0 && T[j] === 1 && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
        if (c < N - W) { const j = c + W; if (d[j] < 0 && T[j] === 1 && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
      }
      return d;
    }
    function nearestFloor(cx, cz) {
      cx = Math.round(cx - 0.5); cz = Math.round(cz - 0.5);
      for (let r = 0; r < 10; r++)
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++)
          if (Math.max(Math.abs(dx), Math.abs(dz)) === r && isFloor(cx + dx, cz + dz)) return [cx + dx, cz + dz];
      return [cx, cz];
    }

    /* ---------- 1. chambers ---------- */
    const rooms = [];
    const corner = rng.int(0, 3), pad = 10;
    const ent = { cx: (corner & 1) ? W - pad - rng.range(0, 3) : pad + rng.range(0, 3),
                  cz: (corner & 2) ? H - pad - rng.range(0, 3) : pad + rng.range(0, 3),
                  rx: rng.range(5, 6.5), rz: rng.range(5, 6.5), type: 'entrance', seed: rng.int(1, 99991) };
    rooms.push(ent);
    const want = 13 + Math.min(depth, 3);
    for (let i = 1; i < want; i++) {
      for (let t = 0; t < 80; t++) {
        const rx = rng.range(3.2, 6.4), rz = rng.range(3.2, 6.4);
        const cx = rng.range(8, W - 8), cz = rng.range(8, H - 8);
        let ok = true;
        for (const r of rooms)
          if (Math.hypot(r.cx - cx, r.cz - cz) < Math.max(r.rx, r.rz) + Math.max(rx, rz) + 3) { ok = false; break; }
        if (ok) { rooms.push({ cx, cz, rx, rz, type: 'cave', seed: rng.int(1, 99991) }); break; }
      }
    }
    function carveRoom(r, grow) {
      grow = grow || 0;
      const rx = r.rx + grow, rz = r.rz + grow, R = Math.ceil(Math.max(rx, rz)) + 2;
      for (let z = Math.round(r.cz - R); z <= r.cz + R; z++)
        for (let x = Math.round(r.cx - R); x <= r.cx + R; x++) {
          const dx = (x + 0.5 - r.cx) / rx, dz = (z + 0.5 - r.cz) / rz;
          const n = U.fbm2(x * 0.2 + r.seed * 0.37, z * 0.2, r.seed, 2);
          if (dx * dx + dz * dz + (n - 0.5) * 0.8 < 1) open(x, z);
        }
    }
    for (const r of rooms) carveRoom(r);

    /* ---------- 2. winding tunnels (minimum spanning tree + a few loops) ---------- */
    function corridor(a, b) {
      let pts = [[a.cx, a.cz], [b.cx, b.cz]];
      for (let it = 0; it < 4; it++) {
        const out = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const p = out[out.length - 1], q = pts[i];
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const ang = rng.range(0, U.TAU), mag = len * rng.range(0.1, 0.28);
          out.push([(p[0] + q[0]) / 2 + Math.cos(ang) * mag, (p[1] + q[1]) / 2 + Math.sin(ang) * mag]);
        }
        out.push(pts[pts.length - 1]);
        pts = out;
      }
      const w0 = rng.range(1.15, 1.55), wf = rng.range(0.12, 0.3), ph = rng.range(0, U.TAU), amp = rng.range(0.15, 0.4);
      let s = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1], segLen = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const steps = Math.max(1, Math.ceil(segLen / 0.5));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          disc(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, w0 + Math.sin((s + t * segLen) * wf + ph) * amp);
        }
        s += segLen;
      }
    }
    const linked = new Uint8Array(rooms.length); linked[0] = 1;
    for (let k = 1; k < rooms.length; k++) {
      let bi = 0, bj = -1, bd = 1e9;
      for (let i = 0; i < rooms.length; i++) if (linked[i])
        for (let j = 0; j < rooms.length; j++) if (!linked[j]) {
          const d = Math.hypot(rooms[i].cx - rooms[j].cx, rooms[i].cz - rooms[j].cz);
          if (d < bd) { bd = d; bi = i; bj = j; }
        }
      if (bj < 0) break;
      corridor(rooms[bi], rooms[bj]); linked[bj] = 1;
    }
    for (let i = 1; i < rooms.length; i++) if (rng.chance(0.32)) {
      let bj = -1, bd = 1e9;
      for (let j = 1; j < rooms.length; j++) if (j !== i) {
        const d = Math.hypot(rooms[i].cx - rooms[j].cx, rooms[i].cz - rooms[j].cz);
        if (d < bd) { bd = d; bj = j; }
      }
      if (bj >= 0) corridor(rooms[i], rooms[bj]);
    }

    /* ---------- 3. organic edges (cellular smoothing) + connectivity ---------- */
    for (let p = 0; p < 2; p++) {
      const next = new Uint8Array(T);
      for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
        let n = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) n += T[I(x + dx, z + dz)];
        next[I(x, z)] = n >= 5 ? 1 : 0;
      }
      T.set(next);
    }
    for (const r of rooms) disc(r.cx, r.cz, 1.7);
    const s0 = nearestFloor(ent.cx, ent.cz);

    /* Every chamber must connect. Flood-fill the components; anything that is
       not part of the entrance's component gets a tunnel to its nearest
       neighbour, and only tiny slivers are filled in. */
    const connectAll = () => {
      for (let guard = 0; guard < 80; guard++) {
        const comp = new Int32Array(N).fill(-1), sizes = [], q = new Int32Array(N);
        let nc = 0;
        for (let i = 0; i < N; i++) if (T[i] === 1 && comp[i] < 0) {
          let qh = 0, qt = 0; comp[i] = nc; q[qt++] = i;
          while (qh < qt) {
            const c = q[qh++], cx = c % W;
            if (cx > 0 && T[c - 1] === 1 && comp[c - 1] < 0) { comp[c - 1] = nc; q[qt++] = c - 1; }
            if (cx < W - 1 && T[c + 1] === 1 && comp[c + 1] < 0) { comp[c + 1] = nc; q[qt++] = c + 1; }
            if (c >= W && T[c - W] === 1 && comp[c - W] < 0) { comp[c - W] = nc; q[qt++] = c - W; }
            if (c < N - W && T[c + W] === 1 && comp[c + W] < 0) { comp[c + W] = nc; q[qt++] = c + W; }
          }
          sizes.push(qt); nc++;
        }
        if (nc <= 1) return;
        const main = comp[I(s0[0], s0[1])];
        let pick = -1;
        for (let c = 0; c < nc; c++) if (c !== main && (pick < 0 || sizes[c] < sizes[pick])) pick = c;
        if (sizes[pick] < 5) { for (let i = 0; i < N; i++) if (comp[i] === pick) T[i] = 0; continue; }
        /* wave outward from the isolated component (through rock) until we touch other floor */
        const from = new Int32Array(N).fill(-2);
        let qh = 0, qt = 0, hit = -1;
        for (let i = 0; i < N; i++) if (comp[i] === pick) { from[i] = -1; q[qt++] = i; }
        while (qh < qt && hit < 0) {
          const c = q[qh++], cx = c % W;
          const test = (j) => { if (from[j] !== -2) return false; from[j] = c; if (T[j] === 1) { hit = j; return true; } q[qt++] = j; return false; };
          if (cx > 0 && test(c - 1)) break;
          if (cx < W - 1 && test(c + 1)) break;
          if (c >= W && test(c - W)) break;
          if (c < N - W && test(c + W)) break;
        }
        if (hit < 0) { for (let i = 0; i < N; i++) if (comp[i] === pick) T[i] = 0; continue; }
        let a = hit;
        while (comp[a] !== pick) a = from[a];
        line(a % W + 0.5, ((a / W) | 0) + 0.5, hit % W + 0.5, ((hit / W) | 0) + 0.5, 1.25);
      }
    };
    connectAll();
    let dist = bfs(s0[0], s0[1]);

    /* ---------- 4. points of interest ---------- */
    for (const r of rooms) {
      r.maxDist = 0;
      const R = Math.ceil(Math.max(r.rx, r.rz)) + 2;
      for (let z = Math.round(r.cz - R); z <= r.cz + R; z++) for (let x = Math.round(r.cx - R); x <= r.cx + R; x++)
        if (isFloor(x, z) && dist[I(x, z)] > r.maxDist) r.maxDist = dist[I(x, z)];
    }
    const others = rooms.slice(1);
    others.sort((a, b) => b.maxDist - a.maxDist);
    const exitRoom = others[0];
    let wardenRoom = null, vaultRoom = null;
    if (exitRoom) {
      exitRoom.type = isBoss ? 'arena' : 'exit';
      const rest = others.slice(1);
      if (!isBoss && rest.length) { wardenRoom = rest.splice(rng.int(0, Math.min(1, rest.length - 1)), 1)[0]; wardenRoom.type = 'warden'; }
      if (rest.length) { vaultRoom = rest.splice(rng.int(0, Math.min(2, rest.length - 1)), 1)[0]; vaultRoom.type = 'vault'; }
    }
    const kinds = [['crystal', 3], ['grove', 2.5], ['camp', 2], ['lair', 2], ['pool', depth >= 2 ? 2.5 : 1],
                   ['ember', pi === 3 ? 8 : (pi >= 2 ? 3 : 0)]];
    for (const r of rooms) if (r.type === 'cave') r.type = rng.weighted(kinds);

    const sx = s0[0], sz = s0[1];
    disc(sx + 0.5, sz + 0.5, 2.4);
    let gate = null, wardenPos = null, bossPos = null, arena = null, vaultPos = null;
    if (exitRoom) {
      const c = nearestFloor(exitRoom.cx, exitRoom.cz);
      if (isBoss) {
        carveRoom(exitRoom, 1.8);
        disc(c[0] + 0.5, c[1] + 0.5, 3.6);
        bossPos = { x: c[0] + 0.5, z: c[1] + 0.5 };
        arena = { x: c[0] + 0.5, z: c[1] + 0.5, r: Math.min(exitRoom.rx, exitRoom.rz) + 1.2 };
      } else {
        disc(c[0] + 0.5, c[1] + 0.5, 2.0);
        gate = { x: c[0] + 0.5, z: c[1] + 0.5 };
      }
    }
    if (wardenRoom) {
      const c = nearestFloor(wardenRoom.cx, wardenRoom.cz);
      disc(c[0] + 0.5, c[1] + 0.5, 1.8);
      wardenPos = { x: c[0] + 0.5, z: c[1] + 0.5 };
    }
    if (vaultRoom) {
      const c = nearestFloor(vaultRoom.cx, vaultRoom.cz);
      disc(c[0] + 0.5, c[1] + 0.5, 1.5);
      vaultPos = { x: c[0] + 0.5, z: c[1] + 0.5 };
    }
    for (const r of rooms) r.tiles = [];
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (!isFloor(x, z)) continue;
      for (const r of rooms) {
        const dx = (x + 0.5 - r.cx) / r.rx, dz = (z + 0.5 - r.cz) / r.rz;
        if (dx * dx + dz * dz < 1.3) { r.tiles.push(I(x, z)); break; }
      }
    }

    /* distance of each rock tile from open floor: drives wall height tiers */
    const wd = new Uint8Array(N).fill(255);
    for (let i = 0; i < N; i++) if (T[i] === 1) wd[i] = 0;
    for (let d = 1; d <= 4; d++) {
      const prev = new Uint8Array(wd);
      for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
        const i = I(x, z);
        if (prev[i] !== 255) continue;
        outer: for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++)
          if (prev[I(x + dx, z + dz)] === d - 1) { wd[i] = d; break outer; }
      }
    }

    /* ---------- 5. contents ---------- */
    const props = [], lights = [], enemies = [], pickups = [], hazards = [];
    const light = (x, y, z, r, i, c, g, up) => lights.push({ x, y, z, r, i, c, g, up: !!up });
    const cCry = C_CRYSTAL[pi];
    const hasWall = (i) => {
      const x = i % W, z = (i / W) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && !isFloor(x + dx, z + dz)) return true;
      return false;
    };
    const roomy = (i) => {                         // enough open floor around for a solid prop
      const x = i % W, z = (i / W) | 0; let n = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && isFloor(x + dx, z + dz)) n++;
      return n >= 6;
    };
    const reserve = (wx, wz, rad) => {
      for (let z = Math.floor(wz - rad); z <= wz + rad; z++) for (let x = Math.floor(wx - rad); x <= wx + rad; x++)
        if (isFloor(x, z) && Math.hypot(x + 0.5 - wx, z + 0.5 - wz) <= rad) occ[I(x, z)] = 1;
    };
    /* Adds scenery. Solid scenery (radius > 0) never sits directly beside other
       solid scenery, so it can never fence off a passage on its own. */
    const addProp = (p, radius, force) => {
      const tx = Math.floor(p.x), tz = Math.floor(p.z), i = I(tx, tz);
      if (radius && !force) {
        const wide = radius >= 0.3 ? 1 : 0;
        for (let dz = -wide; dz <= wide; dz++) for (let dx = -1; dx <= 1; dx++)
          if (Math.abs(dx) + Math.abs(dz) <= 1 + wide && solid[i + dz * W + dx]) return null;
      }
      occ[i] = 1;
      if (radius) { p.r = radius; solid[i] = 1; }
      props.push(p);
      return p;
    };
    const jitter = (i) => { const x = i % W; return [x + rng.range(0.28, 0.72), ((i / W) | 0) + rng.range(0.28, 0.72)]; };
    const take = (list, pred) => {                 // random free tile from a list, or -1
      for (let tries = 0; tries < 14; tries++) {
        const i = rng.pick(list);
        if (!occ[i] && !solid[i] && (!pred || pred(i))) return i;
      }
      return -1;
    };
    const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    function torches(r, n) {
      const edge = r.tiles.filter((i) => !occ[i] && D4.some((d) => !isFloor(i % W + d[0], ((i / W) | 0) + d[1])));
      const placed = [];
      for (let k = 0; k < n && edge.length; k++) {
        let bi = -1;
        for (let t = 0; t < 16; t++) {
          const i = rng.pick(edge), x = i % W + 0.5, z = ((i / W) | 0) + 0.5;
          if (placed.every((p) => Math.hypot(p[0] - x, p[1] - z) > 3.6)) { bi = i; break; }
        }
        if (bi < 0) continue;
        const tx = bi % W, tz = (bi / W) | 0;
        const dirs = D4.filter((d) => !isFloor(tx + d[0], tz + d[1]));
        const d = rng.pick(dirs);
        addProp({ k: 'torch', x: tx + 0.5 + d[0] * 0.5, z: tz + 0.5 + d[1] * 0.5, dx: d[0], dz: d[1], seed: rng.int(1, 9999) });
        light(tx + 0.5 - d[0] * 0.25, 1.3, tz + 0.5 - d[1] * 0.25, 5, 16, C_TORCH, 0);
        placed.push([tx + 0.5, tz + 0.5]);
      }
    }
    function stalag(i, s) { const p = jitter(i); addProp({ k: 'stalag', x: p[0], z: p[1], s, seed: rng.int(1, 99999) }, 0.2 * s); }
    function rocks(i) { const p = jitter(i); addProp({ k: 'rock', x: p[0], z: p[1], s: rng.range(0.7, 1.3), seed: rng.int(1, 99999) }); }
    function bones(i) { const p = jitter(i); addProp({ k: 'bone', x: p[0], z: p[1], rot: rng.range(0, U.TAU), kind: rng.int(0, 2), seed: rng.int(1, 9999) }); }
    function shrooms(i, n, glow) {
      const p = jitter(i); const pr = addProp({ k: 'shroom', x: p[0], z: p[1], n, s: rng.range(0.8, 1.25), seed: rng.int(1, 99999) });
      if (glow) light(p[0], 0.4, p[1], 2.4, 3, C_SHROOM, 1);
      return pr;
    }
    function crystals(x, z, s) {
      addProp({ k: 'crystal', x, z, s, rot: rng.range(0, U.TAU), seed: rng.int(1, 99999) }, 0.3 * s);
      light(x, 0.7 * s + 0.2, z, 4 * Math.sqrt(s), 5 * Math.sqrt(s), cCry, 1);
    }
    function pool(r, kind, rad) {
      const i = take(r.tiles, (i) => !hasWall(i));
      if (i < 0) return;
      const p = jitter(i), rr = rad * rng.range(0.85, 1.15);
      addProp({ k: kind, x: p[0], z: p[1], r: rr, seed: rng.int(1, 9999) });
      hazards.push({ x: p[0], z: p[1], r: rr * 0.9, kind });
      reserve(p[0], p[1], rr + 0.9);
      const n = kind === 'lava' ? (rr > 1.8 ? 3 : 2) : 0;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * U.TAU + rng.range(0, 1);
        light(p[0] + Math.cos(a) * rr * 0.45, 0.55, p[1] + Math.sin(a) * rr * 0.45, 7, 22, C_LAVA, 0);
      }
    }
    function urns(r, n) {
      for (let k = 0; k < n; k++) { const i = take(r.tiles); if (i < 0) return; const p = jitter(i); addProp({ k: 'urn', x: p[0], z: p[1], seed: rng.int(1, 9999) }); }
    }
    function chest(r, kind) {
      const i = take(r.tiles, (i) => !occ[i] && !solid[i]);
      if (i < 0) return null;
      const c = { k: 'chest', kind, x: i % W + 0.5, z: ((i / W) | 0) + 0.5, rot: rng.range(0, U.TAU) };
      props.push(c); occ[i] = 1; solid[i] = 1;
      return c;
    }
    function foe(r, type, keepOut) {
      for (let t = 0; t < 16; t++) {
        const i = rng.pick(r.tiles);
        if (occ[i] || solid[i] || !isFloor(i % W, (i / W) | 0)) continue;
        const x = i % W + 0.5, z = ((i / W) | 0) + 0.5;
        if (keepOut && Math.hypot(keepOut.x - x, keepOut.z - z) < keepOut.r) continue;
        occ[i] = 1;
        enemies.push({ type, x, z });
        return enemies[enemies.length - 1];
      }
      return null;
    }
    function scatter(r, edgeP, innerP, fn) {
      for (const i of r.tiles) {
        if (occ[i] || solid[i]) continue;
        const p = hasWall(i) ? edgeP : innerP;
        if (rng.chance(p)) fn(i);
      }
    }
    const pickType = () => (depth <= 3 ? rng.weighted(EARLY[depth]) : rng.weighted(LATE));

    reserve(sx + 0.5, sz + 0.5, 1.6);
    for (const r of rooms) {
      const area = r.tiles.length;
      if (!area) continue;
      /* landmarks first, so scenery keeps its distance */
      if (r.type === 'entrance') {
        props.push({ k: 'shaft', x: sx + 0.5, z: sz + 0.5, r: 2.5 });
        light(sx + 0.5, 6.5, sz + 0.5, 11, 15, C_SHAFT, 1, true);
      }
      if (r.type === 'exit') reserve(gate.x, gate.z, 2.2);
      if (r.type === 'arena') { reserve(bossPos.x, bossPos.z, 3.2); }
      if (r.type === 'warden') reserve(wardenPos.x, wardenPos.z, 2.2);
      if (r.type === 'vault') reserve(vaultPos.x, vaultPos.z, 1.4);
      if (r.type === 'pool') pool(r, 'water', Math.min(r.rx, r.rz) * 0.52);
      if (r.type === 'ember') { pool(r, 'lava', rng.range(1.7, 2.8)); if (rng.chance(0.5)) pool(r, 'lava', rng.range(1.1, 1.7)); }

      /* scenery */
      scatter(r, 0.17, 0.012, (i) => { if (roomy(i)) stalag(i, rng.range(0.55, 1.2)); });
      scatter(r, 0.05, 0.05, rocks);
      if (r.type === 'crystal') {
        const edge = r.tiles.filter((i) => hasWall(i) && !occ[i] && roomy(i));
        const n = rng.int(4, 7);
        for (let k = 0; k < n && edge.length; k++) { const i = rng.pick(edge); if (occ[i]) continue; const p = jitter(i); crystals(p[0], p[1], rng.range(0.7, 1.35)); occ[i] = 1; }
      } else scatter(r, pi === 4 ? 0.05 : 0.025, 0, (i) => { if (roomy(i)) { const p = jitter(i); crystals(p[0], p[1], rng.range(0.45, 0.8)); } });
      if (r.type === 'grove') {
        for (let k = 0; k < 15; k++) { const i = take(r.tiles); if (i >= 0) shrooms(i, rng.int(3, 6), k < 7); }
      } else scatter(r, 0.035, 0.012, (i) => shrooms(i, rng.int(1, 3), false));
      if (r.type === 'lair') { for (let k = 0; k < 10; k++) { const i = take(r.tiles); if (i >= 0) bones(i); } }
      else scatter(r, 0.02, 0.012, bones);
      if (r.type !== 'pool' && rng.chance(0.4)) pool(r, 'water', rng.range(0.8, 1.4));
      if (pi >= 2 && r.type !== 'ember' && r.type !== 'arena' && rng.chance(0.18)) pool(r, 'lava', rng.range(0.8, 1.2));

      /* furniture */
      torches(r, r.type === 'camp' ? 3 : r.type === 'exit' ? 3 : rng.int(1, 2));
      if (r.type === 'camp') urns(r, rng.int(7, 10));
      else if (r.type === 'entrance') urns(r, 3);
      else urns(r, rng.int(1, 4));
      if (r.type === 'camp' || (r.type === 'lair' && rng.chance(0.6))) chest(r, 'gold');
      if (r.type === 'vault') {
        chest({ tiles: [I(Math.floor(vaultPos.x), Math.floor(vaultPos.z))], }, 'upgrade');
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + k * Math.PI / 2;
          const px = vaultPos.x + Math.cos(a) * 2.3, pz = vaultPos.z + Math.sin(a) * 2.3;
          const pi2 = Math.floor(pz) * W + Math.floor(px);
          if (isFloor(Math.floor(px), Math.floor(pz)) && !occ[pi2] && !solid[pi2]) addProp({ k: 'pillar', x: px, z: pz, s: rng.range(0.55, 0.8), seed: rng.int(1, 9999) }, 0.34, true);
        }
      }
      if (r.type === 'arena') {
        const away = Math.atan2(bossPos.z - (sz + 0.5), bossPos.x - (sx + 0.5));
        const nr = Math.min(r.rx, r.rz) + 0.4;
        const tx = bossPos.x + Math.cos(away) * nr, tz = bossPos.z + Math.sin(away) * nr;
        const ti = Math.floor(tz) * W + Math.floor(tx);
        if (isFloor(Math.floor(tx), Math.floor(tz)) && !occ[ti] && !solid[ti]) addProp({ k: 'throne', x: tx, z: tz, rot: away + Math.PI, seed: 7 }, 0.5, true);
        for (let k = 0; k < 6; k++) {
          const a = k * (U.TAU / 6) + 0.3;
          const px = bossPos.x + Math.cos(a) * nr, pz = bossPos.z + Math.sin(a) * nr;
          if (!isFloor(Math.floor(px), Math.floor(pz)) || occ[I(Math.floor(px), Math.floor(pz))]) continue;
          if (!addProp({ k: 'pillar', x: px, z: pz, s: rng.range(0.7, 1.0), seed: rng.int(1, 9999), brazier: true }, 0.34, true)) continue;
          light(px, 2.3, pz, 8, 40, C_TORCH, 0);
        }
        for (let k = 0; k < 4; k++) { const i = take(r.tiles, (i) => hasWall(i) && roomy(i)); if (i >= 0) { const p = jitter(i); crystals(p[0], p[1], rng.range(0.8, 1.2)); occ[i] = 1; } }
      }

      /* inhabitants */
      const far = 0.7 + r.maxDist / 80;
      let n = Math.round((area / 40) * (0.8 + 0.18 * Math.min(depth, 12)) * far);
      if (r.type === 'entrance') n = 0;
      if (r.type === 'warden') { enemies.push({ type: 'warden', x: wardenPos.x, z: wardenPos.z }); n = Math.min(n, 2); }
      if (r.type === 'arena') { enemies.push({ type: 'king', x: bossPos.x, z: bossPos.z }); n = 0; }
      n = U.clamp(n, 0, 6);
      for (let k = 0; k < n; k++) {
        const keep = r.type === 'exit' ? { x: gate.x, z: gate.z, r: 4.5 } : r.type === 'vault' ? { x: vaultPos.x, z: vaultPos.z, r: 3.5 } : null;
        foe(r, pickType(), keep);
      }
    }

    /* loose treasure + a first chest by the entrance */
    const withTiles = rooms.filter((r) => r.tiles.length);
    for (let k = 0; k < 9 + Math.min(depth, 6); k++) {
      const r = rng.pick(withTiles), i = take(r.tiles);
      if (i < 0) continue;
      const cx = i % W + rng.range(0.3, 0.7), cz = ((i / W) | 0) + rng.range(0.3, 0.7);
      for (let c = 0; c < rng.int(2, 5); c++) pickups.push({ k: 'coin', x: cx + rng.range(-0.45, 0.45), z: cz + rng.range(-0.45, 0.45) });
    }
    for (let k = 0; k < 5; k++) { const r = rng.pick(withTiles), i = take(r.tiles); if (i >= 0) pickups.push({ k: 'gem', x: i % W + 0.5, z: ((i / W) | 0) + 0.5 }); }
    for (let k = 0; k < (depth === 1 ? 2 : 1); k++) { const r = rng.pick(withTiles), i = take(r.tiles); if (i >= 0) pickups.push({ k: 'heart', x: i % W + 0.5, z: ((i / W) | 0) + 0.5 }); }
    for (let k = 0; k < (depth === 1 ? 2 : 1); k++) { const r = rng.pick(withTiles), i = take(r.tiles); if (i >= 0) pickups.push({ k: 'potion', x: i % W + 0.5, z: ((i / W) | 0) + 0.5 }); }
    for (let k = 0; k < 2; k++) { const r = rng.pick(withTiles); if (r.type !== 'entrance' && r.type !== 'arena' && r.type !== 'vault') chest(r, 'gold'); }
    if (ent.tiles.length) chest({ tiles: ent.tiles }, 'gold');

    /* spike traps in the tunnels and on chamber rims (not on the first floor) */
    if (depth >= 2) {
      const corridor = [];
      for (let i = 0; i < N; i++) if (T[i] === 1 && dist[i] > 14 && !occ[i] && !solid[i]) corridor.push(i);
      for (let k = 0; k < Math.min(3 + depth, 9) && corridor.length; k++) {
        const i = rng.pick(corridor);
        if (occ[i]) continue;
        occ[i] = 1;
        props.push({ k: 'spike', x: i % W + 0.5, z: ((i / W) | 0) + 0.5 });
      }
      for (let k = 0; k < 5 + depth * 2 && corridor.length; k++) {   // things that lurk in tunnels
        const i = rng.pick(corridor);
        if (occ[i] || solid[i]) continue;
        occ[i] = 1;
        enemies.push({ type: rng.chance(0.6) ? 'bat' : 'slime', x: i % W + 0.5, z: ((i / W) | 0) + 0.5 });
      }
    }

    /* ---------- 6. everything important must be reachable ---------- */
    const must = [gate, wardenPos, vaultPos, bossPos].filter(Boolean);
    const reached = (p) => reach[I(Math.floor(p.x), Math.floor(p.z))] >= 0;
    let reach = bfs(sx, sz, solid);
    for (let guard = 0; guard < 16; guard++) {
      if (must.every(reached)) break;
      let cleared = false;
      /* knock over the blockers that form the rim of the reachable area */
      for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
        const i = I(x, z);
        if (!solid[i]) continue;
        const a = [i - 1, i + 1, i - W, i + W];
        if (!a.some((j) => reach[j] >= 0)) continue;
        if (!a.some((j) => T[j] === 1 && reach[j] < 0)) continue;
        solid[i] = 0; cleared = true;
        for (let k = props.length - 1; k >= 0; k--) {
          const q = props[k];
          if ((q.r || q.k === 'chest') && Math.floor(q.x) === x && Math.floor(q.z) === z) props.splice(k, 1);
        }
      }
      if (!cleared) break;
      reach = bfs(sx, sz, solid);
    }
    reach = bfs(sx, sz, solid);
    const ok = reached;
    connectAll();                                   // clearing blockers re-opens nothing; this guards the clearings
    dist = bfs(sx, sz);
    for (const r of rooms) r.tiles = r.tiles.filter((i) => T[i] === 1 && dist[i] >= 0);

    /* ---------- 7. the Wickwright's stall: camped in the first chamber of every floor ---------- */
    let merchant = null;
    const camp = rooms.find((r) => r.type === 'entrance'), spots = [];
    if (camp) for (const i of camp.tiles) {
      const x = i % W, z = (i / W) | 0, dd = Math.hypot(x - sx, z - sz);
      if (solid[i] || occ[i] || dd < 2.5 || dd > 9) continue;
      const w = D4.find(([ax, az]) => !isFloor(x + ax, z + az));          // backed against rock, open floor in front
      if (!w || !isFloor(x - w[0], z - w[1]) || solid[I(x - w[0], z - w[1])]) continue;
      spots.push({ x, z, w, score: Math.abs(dd - 4.2) + rng.range(0, 2.5) });
    }
    spots.sort((a, b) => a.score - b.score);
    for (const s of spots) {
      const i = I(s.x, s.z);
      solid[i] = 1;
      reach = bfs(sx, sz, solid);                    // the stall must never cut anything off
      if (!must.every((q) => reach[I(Math.floor(q.x), Math.floor(q.z))] >= 0)) { solid[i] = 0; continue; }
      const rot = Math.atan2(-s.w[0], -s.w[1]), sf = Math.sin(rot), cf = Math.cos(rot);
      props.push({ k: 'stall', x: s.x + 0.5, z: s.z + 0.5, rot, seed: rng.int(1, 99999), r: 0.72 });
      merchant = { x: s.x + 0.5 - sf * 0.05, z: s.z + 0.5 - cf * 0.05, rot, stallX: s.x + 0.5, stallZ: s.z + 0.5 };
      light(s.x + 0.5 + sf * 0.9, 1.7, s.z + 0.5 + cf * 0.9, 7, 15, C_TORCH, 0);
      for (let k = enemies.length - 1; k >= 0; k--) if (Math.hypot(enemies[k].x - merchant.x, enemies[k].z - merchant.z) < 3.2) enemies.splice(k, 1);
      break;
    }

    return {
      w: W, h: H, seed, depth, isBoss, pi, tiles: T, solid, wallDist: wd, dist, rooms,
      start: { x: sx + 0.5, z: sz + 0.5 }, gate, wardenPos, bossPos, arena, vaultPos, merchant,
      enemies: enemies.filter(ok), props, lights, hazards,
      pickups: pickups.filter((p) => reach[I(Math.floor(p.x), Math.floor(p.z))] >= 0)
    };
  }

  /* ---------- runtime queries (used every frame) ---------- */
  function isWalkable(lvl, x, z) {
    return x >= 0 && z >= 0 && x < lvl.w && z < lvl.h && lvl.tiles[z * lvl.w + x] === 1;
  }
  /* true when no rock sits between two world-space points */
  function los(lvl, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    const n = Math.ceil(d / 0.35);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (!isWalkable(lvl, Math.floor(ax + dx * t), Math.floor(az + dz * t))) return false;
    }
    return true;
  }
  /* push a circle out of the rock tiles around it; returns [x, z] */
  function collideCircle(lvl, px, pz, r) {
    const tx = Math.floor(px), tz = Math.floor(pz);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const X = tx + dx, Z = tz + dz;
      if (isWalkable(lvl, X, Z)) continue;
      const cx = U.clamp(px, X, X + 1), cz = U.clamp(pz, Z, Z + 1);
      const ex = px - cx, ez = pz - cz, d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      if (d2 < 1e-9) {                        // the centre is inside the rock: send it out through the nearest edge
        const l = px - X, rt = X + 1 - px, tp = pz - Z, bt = Z + 1 - pz, m = Math.min(l, rt, tp, bt);
        if (m === l) px = X - r; else if (m === rt) px = X + 1 + r; else if (m === tp) pz = Z - r; else pz = Z + 1 + r;
        continue;
      }
      const d = Math.sqrt(d2), push = r - d;
      px += (ex / d) * push; pz += (ez / d) * push;
    }
    return [px, pz];
  }
  /* push a circle away from scenery circles [{x, z, r}] */
  function collideProps(px, pz, r, list) {
    for (let i = 0; i < list.length; i++) {
      const s = list[i], ex = px - s.x, ez = pz - s.z, rr = r + s.r, d2 = ex * ex + ez * ez;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 0.001, push = rr - d;
      px += (ex / d) * push; pz += (ez / d) * push;
    }
    return [px, pz];
  }
  /* breadth-first distance field from a tile: enemies walk downhill toward the player */
  function flowField(lvl, sx, sz) {
    const w = lvl.w, n = lvl.w * lvl.h, T = lvl.tiles, S = lvl.solid;
    const d = new Int16Array(n).fill(-1), q = new Int32Array(n);
    let qh = 0, qt = 0;
    if (sx < 0 || sz < 0 || sx >= w || sz >= lvl.h) return d;
    const s = sz * w + sx;
    if (T[s] !== 1 || S[s]) return d;
    d[s] = 0; q[qt++] = s;
    while (qh < qt) {
      const c = q[qh++], cx = c % w, dc = d[c] + 1;
      if (cx > 0) { const j = c - 1; if (d[j] < 0 && T[j] === 1 && !S[j]) { d[j] = dc; q[qt++] = j; } }
      if (cx < w - 1) { const j = c + 1; if (d[j] < 0 && T[j] === 1 && !S[j]) { d[j] = dc; q[qt++] = j; } }
      if (c >= w) { const j = c - w; if (d[j] < 0 && T[j] === 1 && !S[j]) { d[j] = dc; q[qt++] = j; } }
      if (c < n - w) { const j = c + w; if (d[j] < 0 && T[j] === 1 && !S[j]) { d[j] = dc; q[qt++] = j; } }
    }
    return d;
  }

  return { generate, isWalkable, los, collideCircle, collideProps, flowField, C_CRYSTAL, C_TORCH, C_SHROOM };
});
