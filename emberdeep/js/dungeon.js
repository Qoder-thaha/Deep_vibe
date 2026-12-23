/* EMBERDEEP — dungeon.js
   Procedural cave generator. Pure data in, pure data out (no DOM, no three.js)
   so it can be unit-tested and stress-tested in Node.
   Tile (x, z) covers world space [x, x+1] x [z, z+1]; its centre is (x+.5, z+.5).
   A tile is rock (0), floor (1) or chasm (2). Only floor can be walked on; a chasm
   is a pit with sides, crossed by causeways. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./content.js'));
  else { root.ED = root.ED || {}; root.ED.dungeon = factory(root.ED.util, root.ED.content); }
})(typeof window !== 'undefined' ? window : globalThis, function (U, C) {
  'use strict';

  const W = 64, H = 64, N = W * H, TAU = U.TAU;
  const FLOOR = 1, CHASM = 2;
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const D8 = D4.concat([[1, 1], [-1, 1], [1, -1], [-1, -1]]);

  /* light colours are linear RGB */
  const C_TORCH = [1.0, 0.52, 0.2], C_SHROOM = [0.45, 1.0, 0.72], C_LAVA = [1.0, 0.36, 0.09];
  const C_SHAFT = [0.6, 0.74, 1.0], C_FIRE = [1.0, 0.5, 0.14], C_CANDLE = [1.0, 0.64, 0.3], C_WAY = [0.4, 1.0, 0.85];
  const C_ICE = [0.5, 0.8, 1.0];
  const C_CRYSTAL = [[0.3, 0.95, 0.9], [0.25, 0.85, 1.0], [0.35, 1.0, 0.75], [1.0, 0.45, 0.12], [0.7, 0.4, 1.0]];

  function generate(seed, depth) {
    depth = Math.max(1, Math.floor(depth || 1));
    const info = C.depthInfo(depth), bio = info.bio, isBoss = info.isBoss, pi = info.pi;
    const rng = new U.RNG((U.hash2(seed | 0, depth | 0, 1337) * 4294967296) | 0);
    const T = new Uint8Array(N);                      // 0 rock, 1 floor, 2 chasm
    const solid = new Uint8Array(N);                  // tile blocked by scenery
    const occ = new Uint8Array(N);                    // tile already used by something
    const pave = new Uint8Array(N);                   // floor tile inside a built hall
    const flood = new Uint8Array(N);                  // floor tile under standing water
    const I = (x, z) => z * W + x;
    const isFloor = (x, z) => x >= 0 && z >= 0 && x < W && z < H && T[I(x, z)] === FLOOR;
    const open = (x, z) => { if (x > 0 && z > 0 && x < W - 1 && z < H - 1) T[I(x, z)] = FLOOR; };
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
      if (T[s] !== FLOOR || (blocked && blocked[s])) return d;
      d[s] = 0; q[qt++] = s;
      while (qh < qt) {
        const c = q[qh++], cx = c % W, dc = d[c] + 1;
        if (cx > 0) { const j = c - 1; if (d[j] < 0 && T[j] === FLOOR && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
        if (cx < W - 1) { const j = c + 1; if (d[j] < 0 && T[j] === FLOOR && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
        if (c >= W) { const j = c - W; if (d[j] < 0 && T[j] === FLOOR && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
        if (c < N - W) { const j = c + W; if (d[j] < 0 && T[j] === FLOOR && !(blocked && blocked[j])) { d[j] = dc; q[qt++] = j; } }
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
                  rx: rng.range(5, 6.5), rz: rng.range(5, 6.5), type: 'entrance', shape: 'cave', seed: rng.int(1, 99991) };
    rooms.push(ent);
    const want = 13 + Math.min(depth, 3);
    for (let i = 1; i < want; i++) {
      for (let t = 0; t < 80; t++) {
        /* a share of the chambers are halls somebody built: straight walls, flat floor */
        const shape = rng.chance(bio.hallChance) ? 'hall' : 'cave';
        const lo = shape === 'hall' ? 4.2 : 3.2, hi = shape === 'hall' ? 6.6 : 6.4;
        const rx = rng.range(lo, hi), rz = rng.range(lo, hi);
        const cx = rng.range(8, W - 8), cz = rng.range(8, H - 8);
        let ok = true;
        for (const r of rooms)
          if (Math.hypot(r.cx - cx, r.cz - cz) < Math.max(r.rx, r.rz) + Math.max(rx, rz) + 3) { ok = false; break; }
        if (ok) { rooms.push({ cx, cz, rx, rz, shape, type: 'cave', seed: rng.int(1, 99991) }); break; }
      }
    }
    /* a rectangle with the corners nibbled away and its rim broken up, so it reads as a ruin */
    function carveHall(r, grow) {
      grow = Math.round(grow || 0);
      const hx = r.hx = Math.max(3, Math.round(r.rx * 0.8)) + grow, hz = r.hz = Math.max(3, Math.round(r.rz * 0.8)) + grow;
      const x0 = Math.round(r.cx - hx), x1 = Math.round(r.cx + hx) - 1, z0 = Math.round(r.cz - hz), z1 = Math.round(r.cz + hz) - 1;
      r.x0 = x0; r.x1 = x1; r.z0 = z0; r.z1 = z1;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const ex = 1 - Math.min(x - x0, x1 - x), ez = 1 - Math.min(z - z0, z1 - z);     // 0 on a straight edge, 1 in a corner
        if (ex + ez > 2.2) continue;
        if ((ex > 0 || ez > 0) && U.fbm2(x * 0.45, z * 0.45, r.seed, 2) < 0.36) continue;
        open(x, z);
      }
    }
    function carveRoom(r, grow) {
      grow = grow || 0;
      if (r.shape === 'hall') { carveHall(r, grow); return; }
      const rx = r.rx + grow, rz = r.rz + grow, R = Math.ceil(Math.max(rx, rz)) + 2;
      for (let z = Math.round(r.cz - R); z <= r.cz + R; z++)
        for (let x = Math.round(r.cx - R); x <= r.cx + R; x++) {
          const dx = (x + 0.5 - r.cx) / rx, dz = (z + 0.5 - r.cz) / rz;
          const n = U.fbm2(x * 0.2 + r.seed * 0.37, z * 0.2, r.seed, 2);
          if (dx * dx + dz * dz + (n - 0.5) * 0.8 < 1) open(x, z);
        }
    }
    const inRoom = (r, x, z) => r.hx
      ? Math.abs(x + 0.5 - r.cx) <= r.hx + 0.6 && Math.abs(z + 0.5 - r.cz) <= r.hz + 0.6
      : ((x + 0.5 - r.cx) / r.rx) ** 2 + ((z + 0.5 - r.cz) / r.rz) ** 2 < 1.3;
    for (const r of rooms) carveRoom(r);

    /* ---------- 2. winding tunnels (minimum spanning tree + a few loops) ---------- */
    function corridor(a, b) {
      let pts = [[a.cx, a.cz], [b.cx, b.cz]];
      for (let it = 0; it < 4; it++) {
        const out = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const p = out[out.length - 1], q = pts[i];
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const ang = rng.range(0, TAU), mag = len * rng.range(0.1, 0.28);
          out.push([(p[0] + q[0]) / 2 + Math.cos(ang) * mag, (p[1] + q[1]) / 2 + Math.sin(ang) * mag]);
        }
        out.push(pts[pts.length - 1]);
        pts = out;
      }
      const w0 = rng.range(1.15, 1.55), wf = rng.range(0.12, 0.3), ph = rng.range(0, TAU), amp = rng.range(0.15, 0.4);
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
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) n += T[I(x + dx, z + dz)] ? 1 : 0;
        next[I(x, z)] = n >= 5 ? FLOOR : 0;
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
        for (let i = 0; i < N; i++) if (T[i] === FLOOR && comp[i] < 0) {
          let qh = 0, qt = 0; comp[i] = nc; q[qt++] = i;
          while (qh < qt) {
            const c = q[qh++], cx = c % W;
            if (cx > 0 && T[c - 1] === FLOOR && comp[c - 1] < 0) { comp[c - 1] = nc; q[qt++] = c - 1; }
            if (cx < W - 1 && T[c + 1] === FLOOR && comp[c + 1] < 0) { comp[c + 1] = nc; q[qt++] = c + 1; }
            if (c >= W && T[c - W] === FLOOR && comp[c - W] < 0) { comp[c - W] = nc; q[qt++] = c - W; }
            if (c < N - W && T[c + W] === FLOOR && comp[c + W] < 0) { comp[c + W] = nc; q[qt++] = c + W; }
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
          const test = (j) => { if (from[j] !== -2) return false; from[j] = c; if (T[j] === FLOOR) { hit = j; return true; } q[qt++] = j; return false; };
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
    for (const r of rooms) if (r.type === 'cave') {
      r.type = rng.weighted(r.shape === 'hall' ? bio.hall : bio.cave);
      if (r.type === 'island' && Math.min(r.rx, r.rz) < 4.2) r.type = 'plain';     // a chasm needs room to ring an island
    }
    const BUILT = { hall: 1, ruin: 1, crypt: 1, vault: 1, arena: 1 };
    for (const r of rooms) r.pave = r.shape === 'hall' || !!BUILT[r.type];

    /* chasms: a ring of nothing around an island, crossed by one causeway */
    for (const r of rooms) if (r.type === 'island') {
      const c = nearestFloor(r.cx, r.cz), ix = c[0] + 0.5, iz = c[1] + 0.5;
      const rIn = 1.75, rOut = Math.max(3.6, Math.min(r.rx, r.rz) * 0.66), a = rng.range(0, TAU);
      r.island = { x: ix, z: iz, rIn, rOut, a };
      const R = Math.ceil(rOut) + 2;
      for (let z = Math.round(iz - R); z <= iz + R; z++) for (let x = Math.round(ix - R); x <= ix + R; x++) {
        if (!isFloor(x, z)) continue;
        const px = x + 0.5 - ix, pz = z + 0.5 - iz, d = Math.hypot(px, pz);
        const wob = 0.35 * (U.noise2(x * 0.5 + r.seed, z * 0.5, 5) - 0.5);
        if (d < rIn + wob || d > rOut + wob) continue;
        const along = px * Math.cos(a) + pz * Math.sin(a), side = Math.abs(pz * Math.cos(a) - px * Math.sin(a));
        if (side < 0.95 && along > -rOut - 2) continue;         // the causeway stays
        T[I(x, z)] = CHASM;
      }
      disc(ix, iz, rIn - 0.4);
    }
    connectAll();                                      // a chasm may have cut a tunnel: bridge it again
    dist = bfs(s0[0], s0[1]);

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
    connectAll();                                      // the arena may have grown: settle the floor plan before anything is placed on it
    for (const r of rooms) r.tiles = [];
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (!isFloor(x, z)) continue;
      for (const r of rooms) if (inRoom(r, x, z)) {
        r.tiles.push(I(x, z));
        if (r.pave) pave[I(x, z)] = 1;
        break;
      }
    }
    for (const r of rooms) if (r.type === 'island') {           // nothing may stand on the causeway
      const is = r.island, R = Math.ceil(is.rOut) + 2, ca = Math.cos(is.a), sa = Math.sin(is.a);
      for (let z = Math.round(is.z - R); z <= is.z + R; z++) for (let x = Math.round(is.x - R); x <= is.x + R; x++) {
        const px = x + 0.5 - is.x, pz = z + 0.5 - is.z;
        if (isFloor(x, z) && Math.abs(pz * ca - px * sa) < 0.95 && px * ca + pz * sa > -is.rIn && Math.hypot(px, pz) < is.rOut + 1.2) occ[I(x, z)] = 1;
      }
    }

    /* distance of each rock tile from open floor: drives wall height tiers */
    const wd = new Uint8Array(N).fill(255);
    for (let i = 0; i < N; i++) if (T[i] === FLOOR) wd[i] = 0;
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
    let waystone = null;
    const light = (x, y, z, r, i, c, g, up) => lights.push({ x, y, z, r, i, c, g, up: !!up });
    const cCry = C_CRYSTAL[pi];
    const mouth = bio.id === 'mouth', icy = bio.id === 'crystal', wet = bio.id === 'flooded', hot = bio.id === 'ember', dark = bio.id === 'throne';
    const hasWall = (i) => {
      const x = i % W, z = (i / W) | 0;
      for (const d of D4) if (!isFloor(x + d[0], z + d[1])) return true;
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
    const free = (x, z) => isFloor(x, z) && !occ[I(x, z)] && !solid[I(x, z)];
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
    const wallDir = (i) => { const x = i % W, z = (i / W) | 0; const d = D4.filter((q) => !isFloor(x + q[0], z + q[1])); return d.length ? rng.pick(d) : null; };
    const inHaz = (x, z, kind) => hazards.some((h) => h.kind === kind && Math.hypot(h.x - x, h.z - z) < h.r);
    const tileC = (i) => [i % W + 0.5, ((i / W) | 0) + 0.5];

    function torches(r, n) {
      const edge = r.tiles.filter((i) => !occ[i] && hasWall(i));
      const placed = [];
      for (let k = 0; k < n && edge.length; k++) {
        let bi = -1;
        for (let t = 0; t < 16; t++) {
          const i = rng.pick(edge), x = i % W + 0.5, z = ((i / W) | 0) + 0.5;
          if (placed.every((p) => Math.hypot(p[0] - x, p[1] - z) > 3.6)) { bi = i; break; }
        }
        if (bi < 0) continue;
        const tx = bi % W, tz = (bi / W) | 0, d = wallDir(bi);
        if (!d) continue;
        addProp({ k: 'torch', x: tx + 0.5 + d[0] * 0.5, z: tz + 0.5 + d[1] * 0.5, dx: d[0], dz: d[1], seed: rng.int(1, 9999) });
        light(tx + 0.5 - d[0] * 0.25, 1.3, tz + 0.5 - d[1] * 0.25, 5, 16, C_TORCH, 0);
        placed.push([tx + 0.5, tz + 0.5]);
      }
    }
    function stalag(i, s) { const p = jitter(i); addProp({ k: 'stalag', x: p[0], z: p[1], s, seed: rng.int(1, 99999) }, 0.2 * s); }
    function rocks(i) { const p = jitter(i); addProp({ k: 'rock', x: p[0], z: p[1], s: rng.range(0.7, 1.3), seed: rng.int(1, 99999) }); }
    function bones(i) { const p = jitter(i); addProp({ k: 'bone', x: p[0], z: p[1], rot: rng.range(0, TAU), kind: rng.int(0, 2), seed: rng.int(1, 9999) }); }
    function shrooms(i, n, glow) {
      const p = jitter(i); const pr = addProp({ k: 'shroom', x: p[0], z: p[1], n, s: rng.range(0.8, 1.25), seed: rng.int(1, 99999) });
      if (pr && glow) light(p[0], 0.4, p[1], 2.4, 3, C_SHROOM, 1);
      return pr;
    }
    function crystals(x, z, s) {
      if (!addProp({ k: 'crystal', x, z, s, rot: rng.range(0, TAU), seed: rng.int(1, 99999) }, 0.3 * s)) return null;
      light(x, 0.7 * s + 0.2, z, 4 * Math.sqrt(s), 5 * Math.sqrt(s), cCry, 1);
      return true;
    }
    function poolAt(x, z, rad, kind) {
      if (!isFloor(Math.floor(x), Math.floor(z))) return null;
      const rr = rad * rng.range(0.9, 1.1);
      addProp({ k: kind, x, z, r: rr, seed: rng.int(1, 9999) });
      hazards.push({ x, z, r: rr * 0.9, kind });
      reserve(x, z, rr + 0.9);
      const n = kind === 'lava' ? (rr > 1.8 ? 3 : 2) : 0;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + rng.range(0, 1);
        light(x + Math.cos(a) * rr * 0.45, 0.55, z + Math.sin(a) * rr * 0.45, 7, 22, C_LAVA, 0);
      }
      return true;
    }
    function pool(r, kind, rad) {
      const i = take(r.tiles, (i) => !hasWall(i));
      if (i < 0) return;
      const p = jitter(i);
      poolAt(p[0], p[1], rad, kind);
    }
    function urns(r, n) {
      for (let k = 0; k < n; k++) { const i = take(r.tiles); if (i < 0) return; const p = jitter(i); addProp({ k: 'urn', x: p[0], z: p[1], seed: rng.int(1, 9999) }); }
    }
    function chestAt(x, z, kind) {
      const i = I(Math.floor(x), Math.floor(z));
      if (!isFloor(Math.floor(x), Math.floor(z)) || solid[i]) return null;
      const c = { k: 'chest', kind, x, z, rot: rng.range(0, TAU) };
      props.push(c); occ[i] = 1; solid[i] = 1;
      return c;
    }
    function chest(r, kind) {
      const i = take(r.tiles);
      if (i < 0) return null;
      return chestAt(i % W + 0.5, ((i / W) | 0) + 0.5, kind);
    }
    function foe(r, type, keepOut, elder) {
      for (let t = 0; t < 16; t++) {
        const i = rng.pick(r.tiles);
        if (occ[i] || solid[i] || !isFloor(i % W, (i / W) | 0)) continue;
        const x = i % W + 0.5, z = ((i / W) | 0) + 0.5;
        if (inHaz(x, z, 'lava')) continue;
        if (keepOut && Math.hypot(keepOut.x - x, keepOut.z - z) < keepOut.r) continue;
        occ[i] = 1;
        const e = { type, x, z };
        if (elder) e.elder = true;
        enemies.push(e);
        return e;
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

    /* ---- what each kind of place is made of ---- */
    const centre = (r) => { const c = nearestFloor(r.cx, r.cz); return [c[0] + 0.5, c[1] + 0.5]; };
    const solidAt = (x, z, s) => free(Math.floor(x), Math.floor(z)) ? addProp({ k: 'pillar', x, z, s, seed: rng.int(1, 9999) }, 0.3 * s + 0.1, true) : null;

    function placeWaystone() {
      /* only on open ground: it must never stand in the one way out of the landing chamber */
      for (const d of rng.shuffle(D8.slice())) for (const k of [2, 3]) {
        const x = sx + d[0] * k, z = sz + d[1] * k;
        if (!free(x, z) || !roomy(I(x, z))) continue;
        const px = x + 0.5, pz = z + 0.5;
        addProp({ k: 'waystone', x: px, z: pz, rot: Math.atan2(sx + 0.5 - px, sz + 0.5 - pz), seed: rng.int(1, 99999) }, 0.34, true);
        light(px, 1.1, pz, 4.5, 7, C_WAY, 1);
        return { x: px, z: pz };
      }
      return null;
    }
    function islandVault(r) {
      const is = r.island;
      reserve(is.x, is.z, is.rIn - 0.15);
      chestAt(is.x, is.z, depth >= 3 && rng.chance(0.35) ? 'upgrade' : 'gold');
      for (const s of [-1, 1]) {                       // a small pillar either side of the chest
        const a = is.a + s * (Math.PI / 2), px = is.x + Math.cos(a) * 1.05, pz = is.z + Math.sin(a) * 1.05;
        if (!solidAt(px, pz, 0.5)) continue;
        light(px, 2.2, pz, 5, 12, C_TORCH, 0);
      }
      for (let k = 0; k < 3; k++) {                    // crystals growing out of the inner wall
        const a = rng.range(0, TAU), px = is.x + Math.cos(a) * (is.rIn + 0.7), pz = is.z + Math.sin(a) * (is.rIn + 0.7);
        if (isFloor(Math.floor(px), Math.floor(pz)) && !solid[I(Math.floor(px), Math.floor(pz))]) { crystals(px, pz, rng.range(0.6, 1.0)); occ[I(Math.floor(px), Math.floor(pz))] = 1; }
      }
    }
    function mine(r, cx, cz) {
      const horiz = rng.chance(0.5), len = Math.round(Math.min(r.rx, r.rz) * 0.8), rail = [];
      const ox = Math.round(cx - 0.5), oz = Math.round(cz - 0.5);
      for (let k = -len; k <= len; k++) {              // a straight run of rails through the workings
        const x = horiz ? ox + k : ox, z = horiz ? oz : oz + k;
        if (!free(x, z)) continue;
        addProp({ k: 'rail', x: x + 0.5, z: z + 0.5, horiz, seed: rng.int(1, 9999) });
        rail.push(I(x, z));
      }
      if (rail.length >= 5) {
        const i = rail[rng.chance(0.5) ? 1 : rail.length - 2];
        addProp({ k: 'cart', x: i % W + 0.5, z: ((i / W) | 0) + 0.5, horiz, seed: rng.int(1, 9999) }, 0.42, true);
      }
      for (let k = 0; k < 3; k++) {                    // pit props holding the roof up, a lamp on each
        const i = take(r.tiles, (i) => hasWall(i) && roomy(i));
        if (i < 0) break;
        const d = wallDir(i);
        if (!d) continue;
        const [x, z] = tileC(i);
        addProp({ k: 'beam', x, z, dx: d[0], dz: d[1], seed: rng.int(1, 9999) }, 0.3);
        light(x - d[0] * 0.1, 2.0, z - d[1] * 0.1, 5.5, 13, C_TORCH, 0);
      }
      for (let c = 0; c < 2; c++) {                    // crates stacked in a corner
        const i = take(r.tiles, (i) => roomy(i));
        if (i < 0) break;
        const [bx, bz] = tileC(i), cs = rng.range(0.9, 1.15);
        addProp({ k: 'crate', x: bx, z: bz, s: cs, rot: rng.range(0, TAU), seed: rng.int(1, 9999) }, 0.3 * cs, true);
        for (let k = 0; k < 2; k++) {
          if (rng.chance(0.45)) continue;
          const a = rng.range(0, TAU), px = bx + Math.cos(a) * 0.95, pz = bz + Math.sin(a) * 0.95, cs2 = rng.range(0.75, 1.0);
          if (!free(Math.floor(px), Math.floor(pz))) continue;
          addProp({ k: 'crate', x: px, z: pz, s: cs2, rot: rng.range(0, TAU), seed: rng.int(1, 9999) }, 0.3 * cs2, true);
        }
      }
    }
    function geode(r, cx, cz) {
      reserve(cx, cz, 1.3);
      crystals(cx, cz, 2.4 + rng.range(0, 0.6));
      const n = rng.int(6, 9), rad = Math.min(r.rx, r.rz) * 0.62;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + rng.range(-0.3, 0.3), px = cx + Math.cos(a) * rad, pz = cz + Math.sin(a) * rad;
        if (free(Math.floor(px), Math.floor(pz)) && crystals(px, pz, rng.range(1.2, 1.8))) occ[I(Math.floor(px), Math.floor(pz))] = 1;
      }
    }
    function lake(r, cx, cz) {
      const rad = Math.min(r.rx, r.rz) * 0.66;
      addProp({ k: 'ice', x: cx, z: cz, r: rad, seed: rng.int(1, 9999) });
      hazards.push({ x: cx, z: cz, r: rad * 0.94, kind: 'ice' });
      const n = rng.int(6, 10);
      for (let k = 0; k < n; k++) {                    // frost spikes standing in the ice and along its rim
        const a = (k / n) * TAU + rng.range(-0.3, 0.3), rr = rad * rng.range(0.74, 1.12);
        const px = cx + Math.cos(a) * rr, pz = cz + Math.sin(a) * rr, s = rng.range(0.6, 1.5);
        if (!addProp({ k: 'icespike', x: px, z: pz, s, seed: rng.int(1, 99999) }, 0.2 * s)) continue;
        light(px, 0.4 * s, pz, 2.6, 3, C_ICE, 1);
      }
    }
    function ruin(r, cx, cz) {
      const cols = rng.int(2, 3), rows = rng.int(2, 3), gx = Math.min(r.rx, 5.2) * 0.5, gz = Math.min(r.rz, 5.2) * 0.5, cell = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {   // a grid of columns: standing, broken, or gone
        const px = cx + (i - (cols - 1) / 2) * gx, pz = cz + (j - (rows - 1) / 2) * gz;
        if (!free(Math.floor(px), Math.floor(pz)) || rng.chance(0.22)) continue;
        const tall = rng.chance(0.6), h = tall ? rng.range(2.5, 3.2) : rng.range(0.45, 1.1);
        addProp({ k: 'column', x: px, z: pz, s: rng.range(0.9, 1.1), h, seed: rng.int(1, 9999) }, 0.36, true);
        cell[i + j * cols] = tall ? h : 0;
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {   // arches between the columns that still stand
        const a = cell[i + j * cols];
        if (!a) continue;
        const right = i + 1 < cols ? cell[i + 1 + j * cols] : 0, down = j + 1 < rows ? cell[i + (j + 1) * cols] : 0;
        if (right && rng.chance(0.55)) addProp({ k: 'lintel', x: cx + (i - (cols - 1) / 2 + 0.5) * gx, z: cz + (j - (rows - 1) / 2) * gz, len: gx, rot: 0, y: Math.min(a, right) });
        if (down && rng.chance(0.55)) addProp({ k: 'lintel', x: cx + (i - (cols - 1) / 2) * gx, z: cz + (j - (rows - 1) / 2 + 0.5) * gz, len: gz, rot: Math.PI / 2, y: Math.min(a, down) });
      }
      const fr = Math.min(r.rx, r.rz);
      for (const i of r.tiles) if (Math.hypot(i % W + 0.5 - cx, ((i / W) | 0) + 0.5 - cz) < fr * 0.92) flood[i] = 1;
      hazards.push({ x: cx, z: cz, r: fr * 0.85, kind: 'water' });        // the hall stands in shallow water
    }
    function crypt(r, cx, cz) {
      const rot = rng.chance(0.5), per = rng.int(2, 3);
      for (let j = 0; j < 2; j++) for (let k = 0; k < per; k++) {        // stone coffins in two rows
        const u = (k - (per - 1) / 2) * 2.3, v = (j - 0.5) * 3.2;
        const px = cx + (rot ? v : u), pz = cz + (rot ? u : v);
        if (!free(Math.floor(px), Math.floor(pz))) continue;
        const a = rot ? Math.PI / 2 : 0;                                  // rows run along z: each coffin lies across them
        addProp({ k: 'sarc', x: px, z: pz, rot: a, seed: rng.int(1, 9999) }, 0.46, true);
        const ox = Math.sin(a) * 0.55, oz = Math.cos(a) * 0.55;
        if (free(Math.floor(px + ox), Math.floor(pz + oz))) addProp({ k: 'post', x: px + ox, z: pz + oz }, 0.44, true);   // its far end
      }
      for (let k = 0; k < 6; k++) {                                       // candles left by whoever still remembers
        const i = take(r.tiles);
        if (i < 0) break;
        const p = jitter(i);
        addProp({ k: 'candle', x: p[0], z: p[1], seed: rng.int(1, 9999) });
        light(p[0], 0.5, p[1], 3.2, 4, C_CANDLE, 0);
      }
    }
    function basalt(r, cx, cz) {
      const n = rng.int(6, 10);
      for (let k = 0; k < n; k++) {                                       // a cluster of six-sided columns, each its own height
        const ring = k === 0 ? 0 : 1 + (((k - 1) / 6) | 0), a = k * 2.39996 + r.seed;   // sunflower spacing: never a neat ring
        const px = cx + Math.cos(a) * ring * 1.12, pz = cz + Math.sin(a) * ring * 1.12, s = rng.range(0.8, 1.25);
        if (!free(Math.floor(px), Math.floor(pz))) continue;
        addProp({ k: 'basalt', x: px, z: pz, s, h: rng.range(0.9, 3.4), rot: rng.range(0, TAU), seed: rng.int(1, 9999) }, 0.42 * s, true);
      }
    }
    function falls(r) {
      const edge = r.tiles.filter((i) => !occ[i] && !solid[i] && hasWall(i) && roomy(i));
      const n = r.type === 'falls' ? (rng.chance(0.4) ? 2 : 1) : 1;
      for (let k = 0; k < n && edge.length; k++) {
        const i = rng.pick(edge), d = wallDir(i);
        if (!d || occ[i] || solid[i]) continue;
        const [x, z] = tileC(i);
        addProp({ k: 'falls', x: x + d[0] * 0.42, z: z + d[1] * 0.42, dx: d[0], dz: d[1], h: 7 + rng.range(0, 2.5), w: rng.range(1.1, 1.6), seed: rng.int(1, 9999) }, 0, true);
        const px = x - d[0] * 1.3, pz = z - d[1] * 1.3;                  // the plunge pool at its foot
        if (isFloor(Math.floor(px), Math.floor(pz)) && !solid[I(Math.floor(px), Math.floor(pz))]) poolAt(px, pz, rng.range(1.5, 2.1), 'water');
        light(x - d[0] * 0.5, 1.6, z - d[1] * 0.5, 4.5, 5, C_SHAFT, 1);
      }
    }
    function arches(r, max) {
      if (!r.hx) return;
      let made = 0;
      const x0 = r.x0 + 1, x1 = r.x1 - 1, z0 = r.z0 + 1, z1 = r.z1 - 1;
      const sides = [
        { span: 'z', at: x1, lo: z0, hi: z1, out: [1, 0] }, { span: 'z', at: x0, lo: z0, hi: z1, out: [-1, 0] },
        { span: 'x', at: z1, lo: x0, hi: x1, out: [0, 1] }, { span: 'x', at: z0, lo: x0, hi: x1, out: [0, -1] }
      ];
      const build = (s, a, b) => {                     // an arch over a doorway `a`..`b` tiles wide along its side
        if (made >= max) return;
        const n = b - a + 1;
        if (n < 1 || n > 3) return;
        made++;
        const m = (a + b) / 2 + 0.5, plane = s.at + (s.out[0] + s.out[1] > 0 ? 1 : 0);   // the wall plane the opening passes through
        const x = s.span === 'z' ? plane : m, z = s.span === 'z' ? m : plane;
        addProp({ k: 'arch', x, z, span: n + 0.5, rot: s.span === 'z' ? Math.PI / 2 : 0, seed: rng.int(1, 9999) });
        for (const sg of [-1, 1]) {                    // its two jambs are solid
          const px = x + (s.span === 'x' ? sg * (n + 0.5) / 2 : 0), pz = z + (s.span === 'z' ? sg * (n + 0.5) / 2 : 0);
          if (isFloor(Math.floor(px), Math.floor(pz)) && !occ[I(Math.floor(px), Math.floor(pz))] && !solid[I(Math.floor(px), Math.floor(pz))]) addProp({ k: 'post', x: px, z: pz }, 0.2, true);
        }
      };
      for (const s of sides) {
        let a = -1;
        for (let k = s.lo; k <= s.hi + 1; k++) {
          const x = s.span === 'z' ? s.at : k, z = s.span === 'z' ? k : s.at;
          const door = k <= s.hi && isFloor(x, z) && isFloor(x + s.out[0], z + s.out[1]);
          if (door && a < 0) a = k;
          else if (!door && a >= 0) { build(s, a, k - 1); a = -1; }
        }
      }
    }
    function bigshrooms(r, n) {
      for (let k = 0; k < n; k++) {
        const i = take(r.tiles, (i) => roomy(i));
        if (i < 0) return;
        const p = jitter(i), s = rng.range(0.8, 1.3);
        if (!addProp({ k: 'bigshroom', x: p[0], z: p[1], s, seed: rng.int(1, 99999) }, 0.3 * s)) continue;
        light(p[0], 1.5 * s + 0.9, p[1], 5.5 * s, 9 * s, C_SHROOM, 1);
      }
    }
    function campfire(r, cx, cz) {
      const i = take(r.tiles, (i) => roomy(i) && !hasWall(i) && Math.hypot(i % W + 0.5 - cx, ((i / W) | 0) + 0.5 - cz) < 2.5) ;
      if (i < 0) return;
      const [x, z] = tileC(i);
      addProp({ k: 'fire', x, z, seed: rng.int(1, 9999) }, 0.48, true);
      light(x, 0.7, z, 6.5, 24, C_FIRE, 0);
      for (let k = 0; k < 2; k++) {                     // two logs to sit on
        const a = rng.range(0, TAU) + k * 2.4, px = x + Math.cos(a) * 1.25, pz = z + Math.sin(a) * 1.25;
        if (!free(Math.floor(px), Math.floor(pz))) continue;
        addProp({ k: 'log', x: px, z: pz, rot: a + Math.PI / 2, seed: rng.int(1, 9999) });
      }
    }
    /* small things that make a place feel lived in: wall-grown and floor-grown, never solid unless noted */
    function decorate(i, kind) {
      const [x, z] = tileC(i), d = wallDir(i);
      const seed = rng.int(1, 99999);
      if (kind === 'root' || kind === 'candle' || kind === 'web') {
        if (!d) return;
        addProp({ k: kind, x: x + d[0] * 0.46, z: z + d[1] * 0.46, dx: d[0], dz: d[1], seed });
        if (kind === 'candle') light(x, 0.9, z, 3, 4.5, C_CANDLE, 0);
      } else if (kind === 'fern' || kind === 'grass' || kind === 'reed') {
        const p = jitter(i);
        addProp({ k: kind, x: p[0], z: p[1], seed });
      } else if (kind === 'icespike') {
        const p = jitter(i), s = rng.range(0.5, 1.2);
        addProp({ k: 'icespike', x: p[0], z: p[1], s, seed }, 0.2 * s);
      } else if (kind === 'crystal') {
        const p = jitter(i);
        if (crystals(p[0], p[1], rng.range(0.45, 0.9))) occ[i] = 1;
      } else if (kind === 'shroom') {
        shrooms(i, rng.int(2, 4), false);
      } else if (kind === 'bone') bones(i);
      else rocks(i);
    }
    const FLAVOUR = mouth ? ['fern', 'fern', 'grass', 'root', 'shroom'] : icy ? ['icespike', 'icespike', 'crystal'] : wet ? ['fern', 'reed', 'root']
                    : hot ? ['rock', 'bone', 'rock'] : ['candle', 'crystal', 'bone'];

    reserve(sx + 0.5, sz + 0.5, 1.6);
    for (const r of rooms) {
      const area = r.tiles.length;
      if (!area) continue;
      const [cx, cz] = centre(r);
      /* landmarks first, so scenery keeps its distance */
      if (r.type === 'entrance') {
        props.push({ k: 'shaft', x: sx + 0.5, z: sz + 0.5, r: 2.5 });
        light(sx + 0.5, 6.5, sz + 0.5, 11, 15, C_SHAFT, 1, true);
        waystone = placeWaystone();                    // the waystone: where each depth's checkpoint stands
        for (const d of rng.shuffle(D4.slice())) {     // the old diggers left their gear by the way down
          const x = sx + d[0] * 3, z = sz + d[1] * 3;
          if (free(x, z) && !inHaz(x + 0.5, z + 0.5, 'lava')) { addProp({ k: 'crate', x: x + 0.5, z: z + 0.5, s: 1, rot: rng.range(0, TAU), seed: rng.int(1, 9999) }, 0.3, true); break; }
        }
      }
      if (r.type === 'exit') reserve(gate.x, gate.z, 2.2);
      if (r.type === 'arena') reserve(bossPos.x, bossPos.z, 3.2);
      if (r.type === 'warden') reserve(wardenPos.x, wardenPos.z, 2.2);
      if (r.type === 'vault') reserve(vaultPos.x, vaultPos.z, 1.4);

      switch (r.type) {
        case 'island': islandVault(r); break;
        case 'mine': mine(r, cx, cz); break;
        case 'geode': geode(r, cx, cz); break;
        case 'lake': lake(r, cx, cz); break;
        case 'ruin': ruin(r, cx, cz); break;
        case 'crypt': crypt(r, cx, cz); break;
        case 'basalt': basalt(r, cx, cz); break;
        case 'falls': falls(r); break;
        case 'hall': arches(r, 2); break;
        case 'camp': campfire(r, cx, cz); break;
        case 'grove': bigshrooms(r, rng.int(2, 4)); break;
        case 'pool': pool(r, 'water', Math.min(r.rx, r.rz) * 0.52); break;
        case 'ember': pool(r, 'lava', rng.range(1.7, 2.8)); if (rng.chance(0.5)) pool(r, 'lava', rng.range(1.1, 1.7)); break;
      }
      if (r.type === 'hall' && r.hx) {                 // a pair of pillars down the middle of the hall
        const along = r.hx >= r.hz ? 'x' : 'z', off = Math.max(1.6, (along === 'x' ? r.hx : r.hz) - 2.2);
        for (const sg of [-1, 1]) {
          const px = cx + (along === 'x' ? sg * off : 0), pz = cz + (along === 'x' ? 0 : sg * off);
          if (solidAt(px, pz, 0.8)) light(px, 2.3, pz, 5, 12, C_TORCH, 0);
        }
      }

      /* scenery */
      if (r.type !== 'ruin' && r.type !== 'lake') scatter(r, 0.17, 0.012, (i) => { if (roomy(i)) stalag(i, rng.range(0.55, 1.2)); });
      scatter(r, 0.05, 0.05, rocks);
      if (r.type === 'crystal') {
        const edge = r.tiles.filter((i) => hasWall(i) && !occ[i] && roomy(i));
        const n = rng.int(4, 7);
        for (let k = 0; k < n && edge.length; k++) { const i = rng.pick(edge); if (occ[i]) continue; const p = jitter(i); if (crystals(p[0], p[1], rng.range(0.7, 1.35))) occ[i] = 1; }
      } else scatter(r, pi === 4 ? 0.05 : 0.025, 0, (i) => { if (roomy(i)) decorate(i, 'crystal'); });
      if (r.type === 'grove') {
        for (let k = 0; k < 15; k++) { const i = take(r.tiles); if (i >= 0) shrooms(i, rng.int(3, 6), k < 7); }
      } else scatter(r, 0.035, 0.012, (i) => shrooms(i, rng.int(1, 3), false));
      if (r.type === 'lair') { for (let k = 0; k < 10; k++) { const i = take(r.tiles); if (i >= 0) bones(i); } for (let k = 0; k < 4; k++) { const i = take(r.tiles, (i) => hasWall(i)); if (i >= 0) decorate(i, 'web'); } }
      else scatter(r, 0.02, 0.012, bones);
      if (!BUILT[r.type] && r.type !== 'pool' && r.type !== 'ruin' && r.type !== 'lake' && rng.chance(0.4)) pool(r, 'water', rng.range(0.8, 1.4));
      if (pi >= 2 && ['plain', 'lair', 'basalt', 'camp', 'crystal'].includes(r.type) && rng.chance(0.18)) pool(r, 'lava', rng.range(0.8, 1.2));
      /* what grows on the walls of this stratum */
      const edgeFree = r.tiles.filter((i) => hasWall(i));
      for (let k = 0; k < Math.min(10, Math.round(area / 9)) && edgeFree.length; k++) {
        const i = rng.pick(edgeFree);
        if (occ[i] || solid[i]) continue;
        decorate(i, rng.pick(FLAVOUR));
      }

      /* furniture */
      torches(r, r.type === 'camp' || r.type === 'exit' || r.type === 'hall' ? 3 : rng.int(1, 2));
      if (r.type === 'camp') { urns(r, rng.int(5, 8)); if (rng.chance(0.6)) chest(r, 'gold'); }
      else if (r.type === 'entrance') urns(r, 3);
      else urns(r, rng.int(1, 4));
      if (r.type === 'lair' && rng.chance(0.6)) chest(r, 'gold');
      if (r.type === 'vault') {
        chestAt(vaultPos.x, vaultPos.z, 'upgrade');
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + k * Math.PI / 2;
          const px = vaultPos.x + Math.cos(a) * 2.3, pz = vaultPos.z + Math.sin(a) * 2.3;
          if (free(Math.floor(px), Math.floor(pz))) { addProp({ k: 'pillar', x: px, z: pz, s: rng.range(0.55, 0.8), seed: rng.int(1, 9999) }, 0.34, true); light(px, 2.1, pz, 5, 12, C_TORCH, 0); }
        }
      }
      if (r.type === 'arena') {
        const away = Math.atan2(bossPos.z - (sz + 0.5), bossPos.x - (sx + 0.5));
        const nr = Math.min(r.rx, r.rz) + 0.4;
        const tx = bossPos.x + Math.cos(away) * nr, tz = bossPos.z + Math.sin(away) * nr;
        if (free(Math.floor(tx), Math.floor(tz))) addProp({ k: 'throne', x: tx, z: tz, rot: away + Math.PI, seed: 7 }, 0.5, true);
        for (let k = 0; k < 6; k++) {
          const a = k * (TAU / 6) + 0.3;
          const px = bossPos.x + Math.cos(a) * nr, pz = bossPos.z + Math.sin(a) * nr;
          if (!free(Math.floor(px), Math.floor(pz))) continue;
          if (!addProp({ k: 'pillar', x: px, z: pz, s: rng.range(0.7, 1.0), seed: rng.int(1, 9999), brazier: true }, 0.34, true)) continue;
          light(px, 2.3, pz, 8, 40, C_TORCH, 0);
        }
        for (let k = 0; k < 4; k++) { const i = take(r.tiles, (i) => hasWall(i) && roomy(i)); if (i >= 0) { const p = jitter(i); if (crystals(p[0], p[1], rng.range(0.8, 1.2))) occ[i] = 1; } }
      }
      if (r.type === 'ember' || r.type === 'basalt') {  // fire vents: they breathe on their own
        for (let k = 0; k < 3; k++) {
          const i = take(r.tiles, (i) => !hasWall(i) && dist[i] > 14 && !inHaz(i % W + 0.5, ((i / W) | 0) + 0.5, 'lava'));   // never near the landing
          if (i < 0) break;
          addProp({ k: 'vent', x: i % W + 0.5, z: ((i / W) | 0) + 0.5, seed: rng.int(1, 9999), t: rng.range(0, 3.5) });
        }
      }

      /* inhabitants */
      const far = 0.7 + r.maxDist / 80;
      let n = Math.round((area / 40) * info.countMul * far);
      if (r.type === 'entrance') n = 0;
      if (r.type === 'warden') { enemies.push({ type: 'warden', x: wardenPos.x, z: wardenPos.z, homeTiles: r.tiles.slice() }); n = Math.min(n, 2); }
      if (r.type === 'arena') { enemies.push({ type: 'king', x: bossPos.x, z: bossPos.z }); n = 0; }
      if (r.type === 'lair') n += 1;
      if (r.type === 'island') n = Math.min(n, 1);
      n = U.clamp(n, 0, 6);
      for (let k = 0; k < n; k++) {
        const keep = r.type === 'exit' ? { x: gate.x, z: gate.z, r: 4.5 } : r.type === 'vault' ? { x: vaultPos.x, z: vaultPos.z, r: 3.5 } : null;
        foe(r, rng.weighted(C.mixFor(depth)), keep, rng.chance(info.elder));
      }
    }

    /* loose treasure + a first chest by the entrance */
    const withTiles = rooms.filter((r) => r.tiles.length);
    const drop = (kind, n) => { for (let k = 0; k < n; k++) { const r = rng.pick(withTiles), i = take(r.tiles, (i) => !inHaz(i % W + 0.5, ((i / W) | 0) + 0.5, 'lava')); if (i >= 0) pickups.push({ k: kind, x: i % W + 0.5, z: ((i / W) | 0) + 0.5 }); } };
    for (let k = 0; k < 9 + Math.min(depth, 6); k++) {
      const r = rng.pick(withTiles), i = take(r.tiles, (i) => !inHaz(i % W + 0.5, ((i / W) | 0) + 0.5, 'lava'));
      if (i < 0) continue;
      const cx = i % W + rng.range(0.3, 0.7), cz = ((i / W) | 0) + rng.range(0.3, 0.7);
      for (let c = 0; c < rng.int(2, 5); c++) pickups.push({ k: 'coin', x: cx + rng.range(-0.45, 0.45), z: cz + rng.range(-0.45, 0.45) });
    }
    drop('gem', 5);
    drop('heart', 1 + Math.ceil(depth / 2));
    drop('potion', depth === 1 ? 2 : 1 + (depth % 3 === 0 ? 1 : 0));
    drop('fire', depth >= 2 ? (depth >= 5 ? 2 : 1) : 0);            // new loot is uncovered as you go deeper
    drop('frost', depth >= 3 ? (depth >= 8 ? 2 : 1) : 0);
    for (let k = 0; k < 2; k++) { const r = rng.pick(withTiles); if (!BUILT[r.type] && r.type !== 'entrance') chest(r, 'gold'); }
    if (ent.tiles.length) chest(ent, 'gold');

    /* traps in the tunnels, the kind this stratum keeps; and things that lurk there */
    if (depth >= 2) {
      const corridor = [];
      for (let i = 0; i < N; i++) if (T[i] === FLOOR && dist[i] > 14 && !occ[i] && !solid[i]) corridor.push(i);
      for (let k = 0; k < info.traps && corridor.length; k++) {
        const i = rng.pick(corridor);
        if (occ[i] || solid[i]) continue;
        occ[i] = 1;
        const t = rng.pick(bio.traps);
        props.push({ k: t, x: i % W + 0.5, z: ((i / W) | 0) + 0.5, seed: rng.int(1, 9999), t: t === 'vent' ? rng.range(0, 3.5) : rng.range(0, 0.6) });
      }
      for (let k = 0; k < (depth >= 3 ? 2 + depth : 0) && corridor.length; k++) {
        const i = rng.pick(corridor);
        if (occ[i] || solid[i] || inHaz(i % W + 0.5, ((i / W) | 0) + 0.5, 'lava')) continue;
        occ[i] = 1;
        enemies.push({ type: rng.chance(0.6) ? 'bat' : 'slime', x: i % W + 0.5, z: ((i / W) | 0) + 0.5, elder: rng.chance(info.elder) });
      }
    }

    /* ---------- 6. everything important must be reachable ---------- */
    const must = [gate, wardenPos, vaultPos, bossPos].filter(Boolean).concat(props.filter((q) => q.k === 'chest').map((q) => ({ x: q.x, z: q.z })));
    /* a landmark is reached when you stand on it, or, if it is a solid thing such as a chest, beside it */
    const reached = (p) => {
      const x = Math.floor(p.x), z = Math.floor(p.z), i = I(x, z);
      if (reach[i] >= 0) return true;
      if (!solid[i]) return false;
      return D4.some(([dx, dz]) => isFloor(x + dx, z + dz) && reach[I(x + dx, z + dz)] >= 0);
    };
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
        if (!a.some((j) => T[j] === FLOOR && reach[j] < 0)) continue;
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
    if (waystone && !props.some((q) => q.k === 'waystone')) {        // the repair may have cleared it: the checkpoint's stone stays, only its collider goes
      solid[I(Math.floor(waystone.x), Math.floor(waystone.z))] = 0;
      props.push({ k: 'waystone', x: waystone.x, z: waystone.z, rot: 0, seed: 1 });
      reach = bfs(sx, sz, solid);
    }
    connectAll();                                   // clearing blockers re-opens nothing; this guards the clearings
    dist = bfs(sx, sz);
    for (const r of rooms) r.tiles = r.tiles.filter((i) => T[i] === FLOOR && dist[i] >= 0);
    pave.fill(0);                                   // paving and flood water follow the final floor plan
    for (const r of rooms) if (r.pave) for (const i of r.tiles) pave[i] = 1;
    for (let i = 0; i < N; i++) if (T[i] !== FLOOR) flood[i] = 0;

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
      if (!must.every(reached)) { solid[i] = 0; continue; }
      const rot = Math.atan2(-s.w[0], -s.w[1]), sf = Math.sin(rot), cf = Math.cos(rot);
      props.push({ k: 'stall', x: s.x + 0.5, z: s.z + 0.5, rot, seed: rng.int(1, 99999), r: 0.72 });
      merchant = { x: s.x + 0.5 - sf * 0.05, z: s.z + 0.5 - cf * 0.05, rot, stallX: s.x + 0.5, stallZ: s.z + 0.5 };
      light(s.x + 0.5 + sf * 0.9, 1.7, s.z + 0.5 + cf * 0.9, 7, 15, C_TORCH, 0);
      for (let k = enemies.length - 1; k >= 0; k--) if (Math.hypot(enemies[k].x - merchant.x, enemies[k].z - merchant.z) < 3.2) enemies.splice(k, 1);
      break;
    }

    const out = {
      w: W, h: H, seed, depth, isBoss, pi, info, bio: bio.id, tiles: T, solid, wallDist: wd, dist, rooms, pave, flood,
      start: { x: sx + 0.5, z: sz + 0.5 }, gate, wardenPos, bossPos, arena, vaultPos, merchant, waystone,
      enemies: enemies.filter(ok), props, lights, hazards,
      pickups: pickups.filter((p) => reach[I(Math.floor(p.x), Math.floor(p.z))] >= 0)
    };
    ensureClearance(out);
    return out;
  }

  /* ---------- runtime queries (used every frame) ---------- */
  function isWalkable(lvl, x, z) {
    return x >= 0 && z >= 0 && x < lvl.w && z < lvl.h && lvl.tiles[z * lvl.w + x] === FLOOR;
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
  /* push a circle out of the rock tiles around it; returns [x, z]. Two passes: a push away from one
     tile can press the circle into the next one round an inside corner, and the second pass settles it. */
  function collideCircle(lvl, px, pz, r) {
    for (let pass = 0; pass < 2; pass++) {
      const tx = Math.floor(px), tz = Math.floor(pz);
      let moved = false;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const X = tx + dx, Z = tz + dz;
        if (isWalkable(lvl, X, Z)) continue;
        const cx = U.clamp(px, X, X + 1), cz = U.clamp(pz, Z, Z + 1);
        const ex = px - cx, ez = pz - cz, d2 = ex * ex + ez * ez;
        if (d2 >= r * r) continue;
        moved = true;
        if (d2 < 1e-9) {                        // the centre is inside the rock: send it out through the nearest edge
          const l = px - X, rt = X + 1 - px, tp = pz - Z, bt = Z + 1 - pz, m = Math.min(l, rt, tp, bt);
          if (m === l) px = X - r; else if (m === rt) px = X + 1 + r; else if (m === tp) pz = Z - r; else pz = Z + 1 + r;
          continue;
        }
        const d = Math.sqrt(d2), push = r - d;
        px += (ex / d) * push; pz += (ez / d) * push;
      }
      if (!moved) break;
    }
    return [px, pz];
  }

  /* ------------------------------------------------------------------
     Scenery colliders. A collider is either a circle {x, z, r} or an oriented box made
     by box(): its half-extents are measured along its own axes, and it is turned about
     Y with the very convention the mesh builder's box() draws with, so a collider can be
     laid over the thing it stands for and fit it. Anything with r <= 0 is a broken thing
     (a smashed urn) and no longer there.
     ------------------------------------------------------------------ */
  function box(x, z, hx, hz, rot) {
    rot = rot || 0;
    return { x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), br: Math.hypot(hx, hz), r: Math.min(hx, hz) };
  }
  /* push a circle out of one collider; returns true (and writes into out) when it moved */
  const _o = [0, 0];
  function pushOut(px, pz, r, s, out) {
    out[0] = px; out[1] = pz;
    if (s.hx === undefined) {                                  // a circle
      if (!(s.r > 0)) return false;
      const ex = px - s.x, ez = pz - s.z, rr = r + s.r, d2 = ex * ex + ez * ez;
      if (d2 >= rr * rr) return false;
      if (d2 < 1e-10) { out[0] = px + rr; return true; }
      const d = Math.sqrt(d2), push = rr - d;
      out[0] = px + (ex / d) * push; out[1] = pz + (ez / d) * push;
      return true;
    }
    const ex = px - s.x, ez = pz - s.z, reach = s.br + r;      // a box: the broad test first, then in the box's own frame
    if (ex * ex + ez * ez >= reach * reach) return false;
    const lx = ex * s.c - ez * s.s, lz = ex * s.s + ez * s.c;
    const cx = U.clamp(lx, -s.hx, s.hx), cz = U.clamp(lz, -s.hz, s.hz);
    let dx = lx - cx, dz = lz - cz, nx, nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return false;
    if (d2 < 1e-10) {                                          // the centre is inside the box: leave by the nearest face
      const ox = s.hx - Math.abs(lx), oz = s.hz - Math.abs(lz);
      if (ox < oz) { nx = (lx >= 0 ? s.hx + r : -s.hx - r); nz = lz; } else { nx = lx; nz = (lz >= 0 ? s.hz + r : -s.hz - r); }
    } else {
      const d = Math.sqrt(d2), push = r - d;
      nx = lx + (dx / d) * push; nz = lz + (dz / d) * push;
    }
    out[0] = s.x + nx * s.c + nz * s.s; out[1] = s.z - nx * s.s + nz * s.c;
    return true;
  }
  /* push a circle away from scenery colliders */
  function collideProps(px, pz, r, list) {
    for (let i = 0; i < list.length; i++) {
      if (pushOut(px, pz, r, list[i], _o)) { px = _o[0]; pz = _o[1]; }
    }
    return [px, pz];
  }
  /* does a circle overlap any collider? (no allocation: used by the creatures' look-ahead) */
  function hitsProps(px, pz, r, list) {
    for (let i = 0; i < list.length; i++) if (pushOut(px, pz, r, list[i], _o)) return true;
    return false;
  }
  /* does a circle overlap rock? */
  function hitsRock(lvl, px, pz, r) {
    const tx = Math.floor(px), tz = Math.floor(pz);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const X = tx + dx, Z = tz + dz;
      if (isWalkable(lvl, X, Z)) continue;
      const ex = px - U.clamp(px, X, X + 1), ez = pz - U.clamp(pz, Z, Z + 1);
      if (ex * ex + ez * ez < r * r) return true;
    }
    return false;
  }
  /* Settle a circle against rock AND scenery together. Pushing out of a prop can shove the circle into
     rock (and out of rock, into a prop), so both are repeated until nothing moves, and rock has the
     last word: a body is never left inside the wall. rp is the radius used against scenery. */
  function resolve(lvl, px, pz, r, list, rp) {
    if (rp === undefined) rp = r;
    let c = collideCircle(lvl, px, pz, r);
    if (list && list.length) {
      for (let i = 0; i < 4; i++) {
        px = c[0]; pz = c[1];
        const p = collideProps(px, pz, rp, list);
        const moved = Math.abs(p[0] - px) + Math.abs(p[1] - pz);
        c = collideCircle(lvl, p[0], p[1], r);
        if (moved < 1e-5) break;
      }
    }
    return c;
  }
  /* Move a circle by (mx, mz) in short steps, settling after each, so that nothing thin enough to
     be crossed in one frame (a dash on a slow machine, a lunge, a knock-back) is ever stepped over.
     Sliding along a surface falls out of the settling. */
  function moveCircle(lvl, x, z, mx, mz, r, list, rp) {
    const reach = Math.min(r, rp === undefined ? r : rp) * 0.45, n = Math.min(24, Math.max(1, Math.ceil(Math.hypot(mx, mz) / reach)));
    let c = [x, z];
    for (let i = 0; i < n; i++) c = resolve(lvl, c[0] + mx / n, c[1] + mz / n, r, list, rp);
    return c;
  }
  /* can a circle of radius r walk the straight line a -> b without touching rock or scenery? */
  function clearPath(lvl, list, ax, az, bx, bz, r) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / 0.3));
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = ax + dx * t, z = az + dz * t;
      if (hitsRock(lvl, x, z, r) || (list && hitsProps(x, z, r, list))) return false;
    }
    return true;
  }
  /* The collider that fits each kind of solid scenery, as drawn by build.js: a box for the things built from boxes
     (coffins, carts, crates, the stall), turned the way the mesh is turned; a circle for the round ones; two small
     circles for the two posts of a pit prop, so the doorway between them stays open. Stalagmites are the exception:
     build.js gives each spike its own circle while the mesh is made. Returns one collider or a list of them. */
  const SOLID_KIND = { crystal: 1, pillar: 1, throne: 1, stall: 1, post: 1, waystone: 1, beam: 1, cart: 1, crate: 1, column: 1, sarc: 1, basalt: 1, bigshroom: 1, fire: 1, icespike: 1 };
  function colliderFor(p) {
    const rot = p.rot || 0, cf = Math.cos(rot), sf = Math.sin(rot), at = (dx, dz) => [p.x + dx * cf + dz * sf, p.z - dx * sf + dz * cf], s = p.s || 1;
    switch (p.k) {
      case 'sarc': return box(p.x, p.z, 0.5, 1.02, rot);
      case 'stall': { const c = at(0, 0.03); return box(c[0], c[1], 0.6, 0.62, rot); }
      case 'throne': { const c = at(0, -0.08); return box(c[0], c[1], 0.6, 0.64, rot); }
      case 'cart': return p.horiz ? box(p.x, p.z, 0.55, 0.48, 0) : box(p.x, p.z, 0.48, 0.55, 0);
      case 'crate': return box(p.x, p.z, 0.33 * s, 0.33 * s, rot);
      case 'column': return box(p.x, p.z, 0.39 * s, 0.39 * s, 0);
      case 'pillar': return { x: p.x, z: p.z, r: (0.3 * s + 0.14) * 1.08 };
      case 'waystone': return { x: p.x, z: p.z, r: 0.34 };
      case 'bigshroom': return { x: p.x, z: p.z, r: 0.24 * s + 0.08 };
      case 'fire': return { x: p.x, z: p.z, r: 0.56 };
      case 'icespike': return { x: p.x, z: p.z, r: 0.27 * s };
      case 'beam': {
        const br = Math.atan2(-p.dx, -p.dz), bc = Math.cos(br), bs = Math.sin(br);
        return [-1, 1].map((sg) => ({ x: p.x + sg * 0.6 * bc, z: p.z - sg * 0.6 * bs, r: 0.13 }));
      }
      default: return { x: p.x, z: p.z, r: p.r };
    }
  }
  /* Is everything that matters still reachable by a body of the adventurer's real size once the furniture has its true
     shape? The generator only ever checked whole tiles; a pillar or a basalt column that fills most of a tile can pinch
     a two-tile passage shut. Anything that cannot be reached is freed by taking away the loose decoration nearest the
     pinch (never a coffin, the stall, the waystone or a doorway post). */
  const LOOSE = { stalag: 1, basalt: 1, icespike: 1, crate: 1, bigshroom: 1, crystal: 1, pillar: 1, column: 1, cart: 1, fire: 1, beam: 1 };
  function clearFit(lvl, cols) {
    const S = 0.25, GW = Math.floor(lvl.w / S), GH = Math.floor(lvl.h / S), bk = new Array(lvl.w * lvl.h);
    for (const c of cols) {
      const ext = (c.br || c.r || 0) + 0.35, x0 = Math.max(0, Math.floor(c.x - ext)), x1 = Math.min(lvl.w - 1, Math.floor(c.x + ext)), z0 = Math.max(0, Math.floor(c.z - ext)), z1 = Math.min(lvl.h - 1, Math.floor(c.z + ext));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) (bk[z * lvl.w + x] || (bk[z * lvl.w + x] = [])).push(c);
    }
    const rockOk = (gx, gz) => !hitsRock(lvl, (gx + 0.5) * S, (gz + 0.5) * S, 0.3);
    const fits = (gx, gz) => {
      const x = (gx + 0.5) * S, z = (gz + 0.5) * S;
      if (hitsRock(lvl, x, z, 0.3)) return false;
      const l = bk[Math.floor(z) * lvl.w + Math.floor(x)];
      return !l || !hitsProps(x, z, 0.27, l);
    };
    const flood = (ok) => {
      const seen = new Uint8Array(GW * GH), q = [];
      let sx = Math.floor(lvl.start.x / S), sz = Math.floor(lvl.start.z / S);
      for (let r = 0; r < 6 && !ok(sx, sz); r++) { const nx = sx + (r % 2 ? 1 : -1), nz = sz + (r > 1 ? 1 : 0); if (ok(nx, nz)) { sx = nx; sz = nz; } }
      if (!ok(sx, sz)) return seen;
      seen[sz * GW + sx] = 1; q.push(sx, sz);
      while (q.length) {
        const j = q.pop(), i = q.pop();
        for (let k = 0; k < 4; k++) {
          const ni = i + (k === 0 ? 1 : k === 1 ? -1 : 0), nj = j + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (ni < 0 || nj < 0 || ni >= GW || nj >= GH || seen[nj * GW + ni] || !ok(ni, nj)) continue;
          seen[nj * GW + ni] = 1; q.push(ni, nj);
        }
      }
      return seen;
    };
    return { S, GW, GH, rockOk, fits, flood };
  }
  function ensureClearance(lvl) {
    const targets = [];
    if (lvl.gate) targets.push({ x: lvl.gate.x, z: lvl.gate.z, r: 1.7 });
    if (lvl.vaultPos) targets.push({ x: lvl.vaultPos.x, z: lvl.vaultPos.z, r: 1.7 });
    if (lvl.waystone) targets.push({ x: lvl.waystone.x, z: lvl.waystone.z, r: 1.5 });
    if (lvl.merchant) targets.push({ x: lvl.merchant.stallX + Math.sin(lvl.merchant.rot) * 1.3, z: lvl.merchant.stallZ + Math.cos(lvl.merchant.rot) * 1.3, r: 1.0 });
    for (const p of lvl.props) if (p.k === 'chest') targets.push({ x: p.x, z: p.z, r: 1.3 });
    for (const p of lvl.pickups) if (p.k === 'key') targets.push({ x: p.x, z: p.z, r: 1.2 });
    if (!targets.length) return 0;
    let removed = 0;
    for (let iter = 0; iter < 16; iter++) {
      const owner = new Map(), cols = [];
      for (const p of lvl.props) {
        if (!p.r) continue;
        let c;
        if (p.k === 'stalag') c = { x: p.x, z: p.z, r: p.r * 1.35 };            // its spikes are drawn later: this is a little more than the biggest of them
        else if (SOLID_KIND[p.k]) c = colliderFor(p); else continue;
        for (const cc of (Array.isArray(c) ? c : [c])) { cols.push(cc); owner.set(cc, p); }
      }
      for (const p of lvl.props) if (p.k === 'chest') cols.push({ x: p.x, z: p.z, r: 0.3 });
      const g = clearFit(lvl, cols), seen = g.flood(g.fits), rockSeen = g.flood(g.rockOk), S = g.S;
      const near = (map, t) => {
        const x0 = Math.floor((t.x - t.r) / S), x1 = Math.floor((t.x + t.r) / S), z0 = Math.floor((t.z - t.r) / S), z1 = Math.floor((t.z + t.r) / S);
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x >= 0 && z >= 0 && x < g.GW && z < g.GH && map[z * g.GW + x] && Math.hypot((x + 0.5) * S - t.x, (z + 0.5) * S - t.z) <= t.r) return true;
        return false;
      };
      const missed = targets.filter((t) => near(rockSeen, t) && !near(seen, t));
      if (!missed.length) return removed;
      /* the props that touch a cell the adventurer could stand in but for the furniture, next to a cell they can reach */
      const score = new Map();
      for (let z = 1; z < g.GH - 1; z++) for (let x = 1; x < g.GW - 1; x++) {
        const i = z * g.GW + x;
        if (seen[i] || !rockSeen[i] || (!seen[i - 1] && !seen[i + 1] && !seen[i - g.GW] && !seen[i + g.GW])) continue;
        const px = (x + 0.5) * S, pz = (z + 0.5) * S;
        for (const c of cols) {
          const p = owner.get(c);
          if (!p || !LOOSE[p.k] || !hitsProps(px, pz, 0.27, [c])) continue;
          const d = Math.min(...missed.map((t) => Math.hypot(t.x - p.x, t.z - p.z)));
          if (!score.has(p) || d < score.get(p)) score.set(p, d);
        }
      }
      if (!score.size) return removed;
      let best = null; for (const [p, d] of score) if (!best || d < best[1]) best = [p, d];
      const p = best[0], tx = Math.floor(p.x), tz = Math.floor(p.z);
      lvl.props.splice(lvl.props.indexOf(p), 1);
      if (lvl.solid[tz * lvl.w + tx]) lvl.solid[tz * lvl.w + tx] = 0;
      removed++;
    }
    return removed;
  }

  /* breadth-first distance field from a tile: enemies walk downhill toward the player */
  function flowField(lvl, sx, sz) {
    const w = lvl.w, n = lvl.w * lvl.h, T = lvl.tiles, S = lvl.solid;
    const d = new Int16Array(n).fill(-1), q = new Int32Array(n);
    let qh = 0, qt = 0;
    if (sx < 0 || sz < 0 || sx >= w || sz >= lvl.h) return d;
    const s = sz * w + sx;
    if (T[s] !== FLOOR || S[s]) return d;
    d[s] = 0; q[qt++] = s;
    while (qh < qt) {
      const c = q[qh++], cx = c % w, dc = d[c] + 1;
      if (cx > 0) { const j = c - 1; if (d[j] < 0 && T[j] === FLOOR && !S[j]) { d[j] = dc; q[qt++] = j; } }
      if (cx < w - 1) { const j = c + 1; if (d[j] < 0 && T[j] === FLOOR && !S[j]) { d[j] = dc; q[qt++] = j; } }
      if (c >= w) { const j = c - w; if (d[j] < 0 && T[j] === FLOOR && !S[j]) { d[j] = dc; q[qt++] = j; } }
      if (c < n - w) { const j = c + w; if (d[j] < 0 && T[j] === FLOOR && !S[j]) { d[j] = dc; q[qt++] = j; } }
    }
    return d;
  }

  return { generate, isWalkable, los, collideCircle, collideProps, box, colliderFor, SOLID_KIND, ensureClearance, hitsProps, hitsRock, resolve, moveCircle, clearPath, flowField, FLOOR, CHASM, C_CRYSTAL, C_TORCH, C_SHROOM };
});
