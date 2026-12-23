/* EMBERDEEP — models.js
   Every moving thing, built from the triangle kit in build.js: the adventurer,
   five kinds of cave dweller, treasure, chests, urns, the sealed descent and
   the spike traps. Geometry is built once per kind and shared; each creature
   owns only its material (for its share of the baked light and hit flash).
   Models face +Z; yaw = atan2(dirX, dirZ). */
(function (global) {
  'use strict';
  const ED = global.ED, U = ED.util, TAU = U.TAU, LIN = ED.LIN;
  const hx = U.hexToLinear;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const M = ED.models = {};
  M.material = (o) => ED.makeLit(Object.assign({ roughness: 0.78, detail: false }, o || {}));

  const C = {
    teal: hx(0x3aa39c), tealDark: hx(0x25736e), skin: hx(0xe6b48e), skinDark: hx(0xc98f6c), leather: hx(0x5a3d26), leatherDark: hx(0x3a2717), pants: hx(0x39404d),
    steel: hx(0xd4d8e0), brass: hx(0xc4923e), dark: hx(0x141218),
    fur: hx(0x2c2336), wing: hx(0x4a3562), slime: hx(0x3fae6a), spider: hx(0x40294e), spiderDark: hx(0x271835),
    golem: hx(0x6e6559), golemDark: hx(0x4b443c), basalt: hx(0x332c2b), basaltDark: hx(0x211c1c),
    robe: hx(0x34255a), robeDark: hx(0x1e1535), goldDark: hx(0x9a7430)
  };
  const EMBER = [1.0, 0.42, 0.08], EMBER_GLOW = [2.6, 1.05, 0.25], CYAN = [0.3, 0.9, 0.95], CYAN_GLOW = [0.25, 1.0, 1.1];
  const VIOLET = [0.66, 0.45, 1.0], VIOLET_GLOW = [0.9, 0.45, 2.0];

  const GEO = {};
  function geo(key, build) { return GEO[key] || (GEO[key] = build().geometry()); }
  function mesh(g, mat) { const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; }
  function group(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; }

  /* ---------------- the adventurer ----------------
     A hooded delver in a layered teal cloak, built as a small rig: hips with bending knees,
     a torso that leans and twists, a head that keeps its aim, a tattered cape that trails
     behind, steel in the right hand and the lantern in the left. Faces +Z. */
  M.player = function () {
    const mat = M.material({ roughness: 0.66 });
    const wool = hx(0xc9973f), woolDark = hx(0x8a6424), wrap = hx(0x9a8f78), hood = mix(C.tealDark, C.robe, 0.45), hoodRim = mix(C.tealDark, C.dark, 0.35);
    const root = new THREE.Group();
    const part = (key, build, parent, x, y, z, shadow) => {
      const m = new THREE.Mesh(geo(key, build), mat);
      m.castShadow = shadow !== false; m.position.set(x || 0, y || 0, z || 0);
      parent.add(m);
      return m;
    };
    const hips = group(root, 0, 0.71, 0);
    /* legs: a thigh from the hip, then a knee that only bends backwards */
    const legL = part('pl.leg', () => {
      const b = new ED.MB();
      b.cyl(0, -0.13, 0, 0.064, 0.078, 0.27, 6, C.pants);
      b.cyl(0, -0.258, 0, 0.068, 0.064, 0.05, 6, C.leather);
      return b;
    }, hips, 0.095, 0, 0);
    const legR = part('pl.leg', null, hips, -0.095, 0, 0);
    const kneeL = group(legL, 0, -0.3, 0), kneeR = group(legR, 0, -0.3, 0);
    const kneeBuild = () => {                       // wrapped calf and a boot with a folded cuff
      const b = new ED.MB();
      b.cyl(0, -0.13, 0, 0.053, 0.063, 0.26, 6, wrap);
      b.cyl(0, -0.07, 0, 0.066, 0.062, 0.035, 6, C.leather);
      b.cyl(0, -0.19, 0, 0.061, 0.065, 0.03, 6, C.leather);
      b.cyl(0, -0.3, 0.005, 0.056, 0.064, 0.1, 6, C.leatherDark);
      b.cyl(0, -0.245, 0, 0.073, 0.066, 0.05, 6, C.leather);
      b.box(0, -0.362, 0.04, 0.1, 0.07, 0.19, C.leatherDark);
      b.box(0, -0.394, 0.04, 0.108, 0.016, 0.2, C.dark);
      b.box(0, -0.35, 0.126, 0.084, 0.036, 0.03, C.leather);
      return b;
    };
    part('pl.knee', kneeBuild, kneeL); part('pl.knee', kneeBuild, kneeR);
    /* torso: belt and pouches, tunic, a short mantle with a ragged hem, scarf, pack */
    const torso = part('pl.torso', () => {
      const b = new ED.MB();
      b.cyl(0, 0.05, 0, 0.15, 0.16, 0.1, 8, C.pants);
      b.cyl(0, 0.115, 0, 0.163, 0.159, 0.045, 8, C.leather);
      b.box(0, 0.115, 0.158, 0.05, 0.04, 0.016, C.brass);
      b.box(0.128, 0.045, 0.095, 0.08, 0.09, 0.05, C.leatherDark); b.box(0.128, 0.088, 0.095, 0.088, 0.022, 0.058, C.leather);
      b.box(-0.1, 0.04, -0.15, 0.1, 0.1, 0.05, C.leatherDark);
      b.cyl(0, 0.19, 0, 0.148, 0.17, 0.12, 8, C.tealDark);
      b.cyl(0, 0.29, 0, 0.17, 0.19, 0.09, 8, C.teal);
      b.cyl(0, 0.37, 0, 0.19, 0.105, 0.08, 8, C.teal);
      b.tube([0.12, 0.14, 0.152], [-0.13, 0.37, 0.165], 0.024, 0.024, 4, C.leather, null, null, false, 0.3);
      b.tube([-0.13, 0.37, 0.17], [-0.15, 0.4, -0.13], 0.024, 0.024, 4, C.leather, null, null, false, 0.3);
      b.lathe(0, 0.19, -0.005, [[0.228, 0], [0.216, 0.045], [0.2, 0.1], [0.176, 0.16], [0.132, 0.215]], 9, (t) => mix(C.tealDark, C.teal, t * 0.7), 0.05, 5);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU, d = TAU / 9, am = a + d / 2, r = 0.226, h = 0.045 + U.hash2(i, 3, 4) * 0.035;
        b.tri([Math.cos(a) * r, 0.192, Math.sin(a) * r], [Math.cos(a + d) * r, 0.192, Math.sin(a + d) * r], [Math.cos(am) * (r + 0.012), 0.192 - h, Math.sin(am) * (r + 0.012)], C.tealDark, [Math.cos(am), 0, Math.sin(am)]);
      }
      b.cyl(0, 0.425, 0, 0.1, 0.088, 0.07, 7, wool);
      b.ico(0.2, 0.365, 0, 0.078, C.tealDark, 1, 0, 14); b.ico(-0.2, 0.365, 0, 0.078, C.tealDark, 1, 0, 15);
      b.box(0, 0.21, -0.205, 0.2, 0.19, 0.1, C.leatherDark);
      b.box(0, 0.278, -0.257, 0.17, 0.08, 0.012, C.leather);
      b.box(0, 0.205, -0.26, 0.022, 0.15, 0.012, C.leather);
      b.ico(0, 0.14, -0.262, 0.014, C.brass, 0);
      b.tube([-0.13, 0.34, -0.21], [0.13, 0.34, -0.21], 0.046, 0.046, 6, woolDark, null, null, true);
      return b;
    }, hips);
    /* the cape: five tattered tails that swing behind */
    const cape = group(hips, 0, 0.4, -0.135);
    part('pl.cape', () => {
      const b = new ED.MB(), n = 5, hw = 0.17, len = [0.6, 0.66, 0.62, 0.67, 0.59];
      for (let i = 0; i < n; i++) {
        const x0 = -hw + (2 * hw * i) / n, x1 = -hw + (2 * hw * (i + 1)) / n, xm = (x0 + x1) / 2, yb = -len[i] + 0.07, zb = -0.05 - Math.abs(xm) * 0.25, col = i % 2 ? C.tealDark : C.teal;
        b.quad([x0, 0, 0], [x1, 0, 0], [x1 * 1.12, yb, zb], [x0 * 1.12, yb, zb], col, [0, 0, -1]);
        b.tri([x0 * 1.12, yb, zb], [x1 * 1.12, yb, zb], [xm * 1.12, yb - 0.07, zb - 0.004], col, [0, 0, -1]);
        b.quad([x0, 0, 0.012], [x1, 0, 0.012], [x1 * 1.12, yb, zb + 0.012], [x0 * 1.12, yb, zb + 0.012], C.robeDark, [0, 0, 1]);
      }
      return b;
    }, cape);
    /* head: a face under a deep hood, the rim of the hood framing it, a point that droops behind */
    const head = group(hips, 0, 0.44, 0.01);
    part('pl.head', () => {
      const b = new ED.MB();
      b.cyl(0, 0.02, 0, 0.052, 0.05, 0.06, 6, C.skinDark);
      b.ico(0, 0.135, 0.025, 0.108, C.skin, 1, 0, 11, null, null, 1, 1.03, 0.96);
      for (const sx of [-1, 1]) {
        b.box(sx * 0.04, 0.15, 0.124, 0.03, 0.024, 0.012, C.dark);
        b.box(sx * 0.044, 0.153, 0.13, 0.011, 0.011, 0.006, [0.9, 0.92, 0.85]);
        b.box(sx * 0.04, 0.178, 0.12, 0.042, 0.012, 0.012, hx(0x2a1c14));
        b.ico(sx * 0.1, 0.135, 0.01, 0.022, C.skinDark, 0);
      }
      b.box(0, 0.122, 0.134, 0.022, 0.036, 0.02, C.skinDark);
      b.box(0, 0.093, 0.126, 0.034, 0.008, 0.01, hx(0x8a4a44));
      b.ico(0, 0.16, -0.035, 0.138, hood, 1, 0.035, 12, null, null, 1, 1.06, 1.04);
      b.tube([0, 0.27, -0.08], [0, 0.33, -0.2], 0.062, 0.028, 5, hood);
      b.tube([0, 0.33, -0.2], [0, 0.34, -0.29], 0.028, 0.0, 5, hood);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        b.ico(Math.cos(a) * 0.118, 0.135 + Math.sin(a) * 0.128, 0.07, 0.024, hoodRim, 0);
      }
      return b;
    }, head);
    /* arms: sleeve, wool at the elbow, a leather bracer, a hand */
    const armBuild = () => {
      const b = new ED.MB();
      b.cyl(0, -0.09, 0, 0.05, 0.064, 0.19, 6, C.teal);
      b.cyl(0, -0.2, 0, 0.054, 0.05, 0.05, 6, wool);
      b.cyl(0, -0.3, 0, 0.045, 0.054, 0.15, 6, C.leather);
      b.cyl(0, -0.255, 0, 0.057, 0.054, 0.022, 6, C.leatherDark);
      b.cyl(0, -0.352, 0, 0.049, 0.045, 0.022, 6, C.leatherDark);
      b.ico(0, -0.4, 0.008, 0.05, C.skin, 1, 0, 16);
      return b;
    };
    const armSword = part('pl.arm', armBuild, hips, -0.225, 0.375, 0);
    const armLan = part('pl.arm', armBuild, hips, 0.225, 0.375, 0);
    armSword.rotation.order = 'YXZ'; armLan.rotation.order = 'YXZ';
    const sword = part('pl.sword', () => {          // grip, pommel, crossguard, a long diamond-section blade
      const b = new ED.MB(), grip = hx(0x2b1c14);
      b.tube([0, 0.07, 0], [0, -0.07, 0], 0.018, 0.018, 6, grip);
      for (const y of [0.035, 0, -0.035]) b.cyl(0, y, 0, 0.021, 0.021, 0.012, 6, C.brass);
      b.ico(0, 0.09, 0, 0.03, C.brass, 0);
      b.box(0, -0.085, 0, 0.2, 0.024, 0.036, C.brass);
      b.ico(0.1, -0.085, 0, 0.02, C.brass, 0); b.ico(-0.1, -0.085, 0, 0.02, C.brass, 0);
      b.tube([0, -0.1, 0], [0, -0.66, 0], 0.042, 0.0, 4, C.steel, null, null, true, 0.26);
      return b;
    }, armSword, 0, -0.4, 0.012);
    /* A real bottle follows the right hand during the healing animation. It is hidden at rest. */
    const potionBottle = new THREE.Mesh(M.potionGeo(), M.material({ roughness: 0.28, detail: false }));
    potionBottle.position.set(0, -0.43, 0.075);
    potionBottle.scale.setScalar(0.68);
    potionBottle.castShadow = false; potionBottle.receiveShadow = false; potionBottle.visible = false;
    armSword.add(potionBottle);
    /* the lantern hangs from a ring at the hand: cap, cage, glass, oil reservoir, flame */
    const lantern = group(armLan, 0, -0.4, 0.035);
    part('pl.lantern', () => {
      const b = new ED.MB(), arc = [];
      for (let i = 0; i <= 6; i++) { const a = Math.PI * (i / 6); arc.push([Math.cos(a) * 0.04, -0.07 + Math.sin(a) * 0.06, 0]); }
      for (let i = 0; i < 6; i++) b.tube(arc[i], arc[i + 1], 0.007, 0.007, 4, LIN.iron);
      b.cyl(0, -0.085, 0, 0.056, 0.03, 0.03, 6, C.brass);
      b.cyl(0, -0.105, 0, 0.062, 0.056, 0.012, 6, C.brass);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 0.044, -0.168, sz * 0.044, 0.013, 0.12, 0.013, C.brass);
      b.box(0, -0.168, 0, 0.074, 0.11, 0.074, [1.0, 0.8, 0.45], 0, [2.0, 1.45, 0.7]);
      b.cyl(0, -0.238, 0, 0.05, 0.06, 0.022, 6, C.brass);
      b.lathe(0, -0.315, 0, [[0.012, 0], [0.045, 0.012], [0.058, 0.045], [0.05, 0.06], [0.03, 0.062]], 6, () => C.brass);
      b.ico(0, -0.168, 0, 0.02, [1, 0.95, 0.7], 0, 0, 0, null, [4, 3, 1.6]);
      return b;
    }, lantern, 0, 0, 0, false);
    root.add(hips);

    /* the arc the blade leaves behind */
    const trailPivot = new THREE.Group(); trailPivot.position.y = 0.98; root.add(trailPivot);
    const trailGeo = geo('pl.trail', () => {
      const b = new ED.MB(), n = 14, P = (a, r) => [Math.sin(a) * r, 0, Math.cos(a) * r];
      for (let i = 0; i < n; i++) {
        const a0 = -1.05 + (2.1 * i) / n, a1 = -1.05 + (2.1 * (i + 1)) / n, fade = Math.sin((Math.PI * (i + 0.5)) / n);
        const c0 = [0.5 * fade + 0.1, 0.42 * fade + 0.06, 0.26 * fade + 0.03], c1 = [1.3 * fade, 1.15 * fade, 0.8 * fade];
        b.quad(P(a0, 0.3), P(a1, 0.3), P(a1, 0.85), P(a0, 0.85), c0, [0, 1, 0]);
        b.quad(P(a0, 0.85), P(a1, 0.85), P(a1, 1.5), P(a0, 1.5), c1, [0, 1, 0]);
      }
      return b;
    });
    const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    trail.frustumCulled = false;
    trailPivot.add(trail);
    return { root, hips, torso, head, cape, legL, legR, kneeL, kneeR, armSword, armLan, sword, potionBottle, lantern, trail, trailPivot, mat };
  };

  /* ---------------- the Wickwright ----------------
     A stout old pedlar in a patched coat, bent under a frame of wares: bottles and candles on
     shelves, lanterns on hooks, a crooked staff with a lamp, and a long pipe. Faces +Z. */
  M.merchant = function () {
    const mat = M.material({ roughness: 0.82 });     // opaque materials keep the merchant and stall visually stable
    const K = { coat: hx(0x4a2434), coatDark: hx(0x2e1620), patch: hx(0x7a5a2c), patch2: hx(0x2c4a48), rope: hx(0xa88a58), cap: hx(0x9c7c34), capDark: hx(0x5c421a),
      fur: hx(0x5a5048), beard: hx(0xd6cdbd), skin: hx(0xd9a37a), wax: hx(0xe6d6a8) };
    const part = (key, build, parent, x, y, z) => {
      const m = new THREE.Mesh(geo(key, build), mat);
      m.castShadow = true; m.position.set(x || 0, y || 0, z || 0);
      parent.add(m);
      return m;
    };
    const root = new THREE.Group();
    const body = part('mk.body', () => {
      const b = new ED.MB();
      b.box(0.1, 0.05, 0.22, 0.13, 0.1, 0.2, C.leatherDark); b.box(-0.1, 0.05, 0.22, 0.13, 0.1, 0.2, C.leatherDark);
      b.lathe(0, 0.02, 0, [[0.31, 0], [0.3, 0.05], [0.27, 0.2], [0.235, 0.4], [0.225, 0.58], [0.245, 0.74], [0.22, 0.86], [0.14, 0.95]], 9,
        (t) => (t < 0.1 ? K.coatDark : mix(K.coat, K.coatDark, t * 0.45)), 0.05, 31);
      b.box(0.17, 0.3, 0.19, 0.16, 0.14, 0.02, K.patch, 0.73);             // patches sewn onto the skirt
      b.box(-0.2, 0.5, 0.12, 0.12, 0.1, 0.02, K.patch2, -1.03);
      b.box(0.05, 0.16, 0.29, 0.18, 0.12, 0.02, K.patch2, 0.17);
      b.cyl(0, 0.6, 0, 0.233, 0.231, 0.035, 9, K.rope);
      b.tube([0.1, 0.6, 0.21], [0.13, 0.42, 0.25], 0.012, 0.01, 4, K.rope);
      b.ico(0.13, 0.4, 0.255, 0.025, C.brass, 0); b.ico(0.08, 0.47, 0.235, 0.02, LIN.bone, 0);
      b.lathe(0, 0.87, 0.01, [[0.27, 0], [0.255, 0.04], [0.2, 0.09], [0.11, 0.125]], 9, () => K.fur, 0.13, 33);
      b.tube([-0.2, 0.9, 0.05], [-0.31, 0.73, 0.14], 0.072, 0.06, 6, K.coat, null, null, true);       // right arm: elbow out, pipe in hand
      b.tube([-0.31, 0.73, 0.14], [-0.12, 0.98, 0.24], 0.06, 0.046, 6, K.coatDark, null, null, true);
      b.ico(-0.12, 0.985, 0.25, 0.046, K.skin, 1, 0, 34);
      b.tube([-0.12, 0.99, 0.25], [-0.03, 1.065, 0.215], 0.009, 0.008, 4, LIN.woodDark);
      b.lathe(-0.125, 0.995, 0.255, [[0.006, 0], [0.028, 0.012], [0.032, 0.04], [0.02, 0.052]], 5, () => LIN.woodDark);
      b.ico(-0.125, 1.05, 0.255, 0.015, EMBER, 0, 0, 0, null, EMBER_GLOW);
      b.tube([0.2, 0.9, 0.05], [0.33, 0.76, 0], 0.072, 0.06, 6, K.coat, null, null, true);            // left arm: fist on hip
      b.tube([0.33, 0.76, 0], [0.255, 0.63, 0.14], 0.06, 0.046, 6, K.coatDark, null, null, true);
      b.ico(0.25, 0.625, 0.15, 0.048, K.skin, 1, 0, 35);
      b.tube([0.43, 0, 0.2], [0.37, 1.3, 0.15], 0.028, 0.02, 5, LIN.wood);                            // the crooked staff
      b.tube([0.37, 1.3, 0.15], [0.37, 1.42, 0.21], 0.02, 0.017, 5, LIN.wood);
      b.tube([0.37, 1.42, 0.21], [0.37, 1.45, 0.3], 0.017, 0.014, 5, LIN.wood);
      b.tube([0.37, 1.45, 0.3], [0.37, 1.4, 0.37], 0.014, 0.006, 5, LIN.wood);
      b.tube([-0.2, 0.6, -0.22], [-0.16, 1.52, -0.3], 0.022, 0.016, 5, LIN.woodDark);                 // the pedlar's frame on his back
      b.tube([0.2, 0.6, -0.22], [0.16, 1.52, -0.3], 0.022, 0.016, 5, LIN.woodDark);
      b.box(0, 1.02, -0.29, 0.46, 0.03, 0.16, LIN.woodDark); b.box(0, 1.33, -0.29, 0.42, 0.03, 0.15, LIN.woodDark); b.box(0, 1.54, -0.29, 0.4, 0.035, 0.16, LIN.woodDark);
      [[0.25, 0.8, 0.4], [1.0, 0.62, 0.22], [0.35, 0.8, 0.95]].forEach((bc, i) => {
        const dim = mul(bc, 0.55), gl = mul(bc, i === 1 ? 0.5 : 0.3);
        b.lathe(-0.13 + i * 0.13, 1.035, -0.29, [[0.026, 0], [0.03, 0.025], [0.022, 0.06], [0.009, 0.08], [0.009, 0.1], [0.014, 0.108]], 6, () => dim, 0.03, i + 3, i === 1 ? gl : null, i === 1 ? null : gl);
      });
      b.box(0.12, 1.375, -0.29, 0.14, 0.06, 0.1, K.wax);
      for (let k = 0; k < 2; k++) { const cx = -0.12 + k * 0.1; b.cyl(cx, 1.39, -0.29, 0.017, 0.015, 0.09, 5, K.wax); b.ico(cx, 1.445, -0.29, 0.013, EMBER, 0, 0, 0, null, EMBER_GLOW); }
      for (const lx of [-0.1, 0]) {                                                                   // lanterns in brass cages
        b.box(lx, 1.66, -0.29, 0.092, 0.014, 0.092, C.goldDark);
        for (const ex of [-1, 1]) for (const ez of [-1, 1]) b.box(lx + ex * 0.04, 1.6, -0.29 + ez * 0.04, 0.011, 0.12, 0.011, C.goldDark);
        b.box(lx, 1.6, -0.29, 0.058, 0.08, 0.058, [1.0, 0.8, 0.45], 0, [2.4, 1.7, 0.8]);
      }
      b.ico(0.13, 1.6, -0.29, 0.045, LIN.bone, 1, 0.05, 7, null, null, 1, 0.9, 1.1);
      b.tube([-0.16, 1.52, -0.3], [-0.33, 1.75, -0.26], 0.014, 0.007, 4, LIN.woodDark);              // antlers to hang lanterns from
      b.tube([0.16, 1.52, -0.3], [0.33, 1.75, -0.26], 0.014, 0.007, 4, LIN.woodDark);
      return b;
    }, root);
    const head = group(root, 0, 1.0, 0.1);
    part('mk.head', () => {                           // a weathered face, spectacles that catch the light, a long beard, a floppy cap
      const b = new ED.MB();
      b.cyl(0, 0.0, 0, 0.06, 0.056, 0.08, 6, K.skin);
      b.ico(0, 0.095, 0.02, 0.105, K.skin, 1, 0, 21);
      b.ico(0.105, 0.095, 0.01, 0.024, K.skin, 0); b.ico(-0.105, 0.095, 0.01, 0.024, K.skin, 0);
      b.ico(0, 0.07, 0.128, 0.036, hx(0xd08a66), 0);
      for (const sx of [-1, 1]) {
        b.box(sx * 0.04, 0.14, 0.116, 0.05, 0.018, 0.02, K.beard);
        b.ico(sx * 0.04, 0.115, 0.126, 0.03, [1.0, 0.8, 0.45], 0, 0, 0, null, [1.3, 0.9, 0.4]);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          b.tube([sx * 0.04 + Math.cos(a) * 0.036, 0.115 + Math.sin(a) * 0.036, 0.132], [sx * 0.04 + Math.cos(a + TAU / 8) * 0.036, 0.115 + Math.sin(a + TAU / 8) * 0.036, 0.132], 0.005, 0.005, 4, C.brass);
        }
      }
      b.tube([-0.004, 0.115, 0.132], [0.004, 0.118, 0.136], 0.005, 0.005, 4, C.brass);
      b.tube([-0.02, 0.06, 0.125], [-0.07, 0.03, 0.1], 0.016, 0.006, 4, K.beard); b.tube([0.02, 0.06, 0.125], [0.07, 0.03, 0.1], 0.016, 0.006, 4, K.beard);
      b.lathe(0, -0.2, 0.07, [[0.012, 0], [0.032, 0.06], [0.062, 0.18], [0.088, 0.26], [0.07, 0.3]], 5, () => K.beard, 0.2, 23);
      /* a floppy wide-brimmed hat with a rope band, its tip drooping behind */
      b.lathe(0, 0.17, -0.02, [[0.215, -0.012], [0.2, 0.018], [0.15, 0.045], [0.118, 0.072], [0.1, 0.13], [0.062, 0.19], [0.018, 0.235]], 9, (t) => mix(K.cap, K.capDark, 0.25 + t * 0.55), 0.16, 29);
      b.cyl(0, 0.256, -0.02, 0.107, 0.102, 0.03, 9, K.rope);
      b.tube([0, 0.405, -0.02], [0.02, 0.44, -0.15], 0.03, 0.016, 5, K.capDark);
      b.tube([0.02, 0.44, -0.15], [0.07, 0.41, -0.26], 0.016, 0.0, 5, K.capDark);
      return b;
    }, head);
    const hang = (x, y, z) => {                       // a lamp on a cord; the group's origin is the hook
      const g = group(root, x, y, z);
      part('mk.lamp', () => {
        const b = new ED.MB();
        b.tube([0, 0, 0], [0, -0.13, 0], 0.006, 0.006, 4, LIN.iron);
        b.box(0, -0.145, 0, 0.08, 0.014, 0.08, C.goldDark);
        for (const ex of [-1, 1]) for (const ez of [-1, 1]) b.box(ex * 0.034, -0.2, ez * 0.034, 0.01, 0.1, 0.01, C.goldDark);
        b.box(0, -0.255, 0, 0.08, 0.014, 0.08, C.goldDark);
        b.box(0, -0.2, 0, 0.05, 0.085, 0.05, [1.0, 0.8, 0.45], 0, [2.4, 1.7, 0.8]);
        return b;
      }, g);
      return g;
    };
    const hangL = hang(-0.33, 1.75, -0.26), hangR = hang(0.33, 1.75, -0.26), staff = hang(0.37, 1.4, 0.37);
    return { root, body, head, hangL, hangR, staff, mat, smoke: [-0.125, 1.08, 0.255], hop: 0 };
  };

  /* the crescent of an Echo Strike: a flat arc in the XZ plane, opening forward (+Z). It is built
     outside the triangle kit because it needs an alpha per vertex: a thin bright leading edge
     and a wake that fades out behind it. */
  M.waveGeo = () => GEO.wave || (GEO.wave = (() => {
    const n = 14, pos = [], col = [], P = (a, r) => [Math.sin(a) * r, 0, Math.cos(a) * r];
    const band = (r0, r1, a0, a1) => {
      for (let i = 0; i < n; i++) {
        const b0 = -1.15 + (2.3 * i) / n, b1 = -1.15 + (2.3 * (i + 1)) / n, f = Math.sin((Math.PI * (i + 0.5)) / n), q = [P(b0, r0), P(b1, r0), P(b1, r1), P(b0, r1)], al = [a0, a0, a1, a1];
        for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); col.push(0.2 * f + 0.03 * a0, 0.95 * f + 0.05 * a0, 1.1 * f + 0.06 * a0, al[k]); }
      }
    };
    band(0.6, 0.72, 0.0, 0.22); band(0.72, 0.86, 0.22, 0.6); band(0.86, 0.98, 0.6, 1.0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 4));
    g.computeBoundingSphere();
    return g;
  })());

  /* ---------------- cave dwellers ---------------- */
  M.bat = function () {
    const mat = M.material({ roughness: 0.9, side: THREE.DoubleSide });
    const root = new THREE.Group(), inner = group(root, 0, 0.85, 0);
    inner.add(mesh(geo('bat.body', () => {
      const b = new ED.MB();
      b.ico(0, 0, 0, 0.12, C.fur, 1, 0.12, 3);
      for (const s of [-1, 1]) b.tube([s * 0.05, 0.07, 0.02], [s * 0.08, 0.15, 0], 0.03, 0.0, 4, C.fur);
      for (const s of [-1, 1]) b.ico(s * 0.045, 0.025, 0.107, 0.022, [1, 0.25, 0.1], 0, 0, 0, [2.6, 0.35, 0.1]);
      return b;
    }), mat));
    const wingGeo = geo('bat.wing', () => {
      const b = new ED.MB(), col = C.wing;
      b.tri([0, 0, 0.05], [0.44, 0.01, -0.06], [0.3, 0, -0.21], col, [0, 1, 0]);
      b.tri([0, 0, 0.05], [0.3, 0, -0.21], [0.15, 0, -0.17], col, [0, 1, 0]);
      b.tri([0, 0, 0.05], [0.15, 0, -0.17], [0, 0, -0.12], col, [0, 1, 0]);
      return b;
    });
    const wingL = mesh(wingGeo, mat), wingR = mesh(wingGeo, mat);
    wingL.position.set(0.05, 0.02, 0); wingR.position.set(-0.05, 0.02, 0); wingR.scale.x = -1;
    inner.add(wingL, wingR);
    return { root, inner, wingL, wingR, mat };
  };

  M.slime = function () {
    const mat = M.material({ roughness: 0.35 });
    const root = new THREE.Group();
    const body = mesh(geo('slime.body', () => {
      const b = new ED.MB();
      b.ico(0, 0.2, 0, 0.3, C.slime, 1, 0.05, 5, null, [0.05, 0.2, 0.1], 1, 0.78, 1);
      b.ico(0.1, 0.38, 0.15, 0.055, [0.6, 1.0, 0.72], 0, 0, 0, null, null, 1, 0.6, 1);
      for (const s of [-1, 1]) b.ico(s * 0.085, 0.24, 0.285, 0.035, C.dark, 0, 0, 0);
      b.ico(-0.12, 0.27, 0.24, 0.03, [0.6, 1.0, 0.72], 0, 0, 0); b.ico(0.16, 0.14, 0.22, 0.022, [0.6, 1.0, 0.72], 0, 0, 0);
      return b;
    }), mat);
    root.add(body);
    return { root, body, mat };
  };

  M.spider = function () {
    const mat = M.material({ roughness: 0.55 });
    const root = new THREE.Group();
    root.add(mesh(geo('spider.body', () => {
      const b = new ED.MB();
      b.ico(0, 0.24, -0.17, 0.19, C.spider, 1, 0.08, 8, null, null, 1, 0.9, 1.25);
      b.ico(0, 0.22, 0.06, 0.13, C.spiderDark, 1, 0.06, 9);
      b.ico(0, 0.2, 0.2, 0.085, C.spiderDark, 0, 0, 0);
      for (const s of [-1, 1]) { b.ico(s * 0.035, 0.228, 0.276, 0.02, [1, 0.25, 0.1], 0, 0, 0, [2.4, 0.3, 0.1]); b.ico(s * 0.018, 0.19, 0.283, 0.014, [1, 0.25, 0.1], 0, 0, 0, [2.0, 0.3, 0.1]); }
      b.tube([0, 0.36, -0.17], [0, 0.62, -0.2], 0.06, 0.045, 6, CYAN, null, CYAN_GLOW);
      b.tube([0, 0.62, -0.2], [0, 0.74, -0.21], 0.045, 0.0, 6, mix(CYAN, [1, 1, 1], 0.4), null, [0.5, 1.5, 1.6]);
      return b;
    }), mat));
    const legGeo = (sgn) => geo('spider.leg' + sgn, () => {
      const b = new ED.MB();
      for (let k = 0; k < 4; k++) {
        const zf = -0.12 + k * 0.08, spread = (k < 2 ? -1 : 1) * (0.1 + 0.04 * (k % 2));
        const base = [sgn * 0.09, 0.22, zf], knee = [sgn * 0.27, 0.35, zf + spread * 0.8], foot = [sgn * 0.43, 0.0, zf + spread * 1.7];
        b.tube(base, knee, 0.017, 0.013, 4, C.spiderDark); b.tube(knee, foot, 0.013, 0.004, 4, C.spiderDark);
      }
      return b;
    });
    const legL = mesh(legGeo(1), mat), legR = mesh(legGeo(-1), mat);
    root.add(legL, legR);
    return { root, legL, legR, mat };
  };

  function golemParts(prefix, col, colDark, ember) {
    return {
      body: geo(prefix + '.body', () => {
        const b = new ED.MB();
        b.ico(0, 0.6, 0, 0.42, col, 1, 0.1, 21, null, null, 1.15, 1.05, 0.95);
        b.cyl(0.19, 0.15, 0, 0.15, 0.18, 0.32, 6, colDark); b.cyl(-0.19, 0.15, 0, 0.15, 0.18, 0.32, 6, colDark);
        b.ico(0, 1.1, 0.08, 0.2, colDark, 1, 0.08, 22);
        for (const s of [-1, 1]) b.ico(s * 0.08, 1.13, 0.255, 0.032, ember ? EMBER : CYAN, 0, 0, 0, ember ? [2.4, 1.0, 0.2] : null, ember ? null : [0.3, 1.2, 1.2]);
        if (ember) {
          for (let i = 0; i < 6; i++) {                         // glowing fissures
            const a = i * 1.9 + 0.4, dy = -0.18 + (i % 3) * 0.17, k = Math.sqrt(Math.max(0.15, 1 - (dy / 0.44) ** 2));
            const rr = 0.97 * k / Math.sqrt((Math.cos(a) / 0.48) ** 2 + (Math.sin(a) / 0.4) ** 2);
            b.box(Math.cos(a) * rr, 0.6 + dy, Math.sin(a) * rr, 0.03, 0.16, 0.05, EMBER, a, EMBER_GLOW);
          }
          b.tube([0.11, 1.2, 0.0], [0.22, 1.52, -0.06], 0.05, 0.0, 5, EMBER, EMBER_GLOW);
          b.tube([-0.11, 1.2, 0.0], [-0.22, 1.52, -0.06], 0.05, 0.0, 5, EMBER, EMBER_GLOW);
          b.tube([0, 1.26, -0.05], [0, 1.64, -0.14], 0.045, 0.0, 5, EMBER, EMBER_GLOW);
        } else {
          b.tube([-0.1, 0.78, -0.3], [-0.17, 1.0, -0.43], 0.05, 0.03, 6, CYAN, null, CYAN_GLOW);
          b.tube([0.12, 0.72, -0.32], [0.21, 0.9, -0.47], 0.04, 0.02, 6, CYAN, null, CYAN_GLOW);
        }
        return b;
      }),
      arm: geo(prefix + '.arm', () => {
        const b = new ED.MB(), k = ember ? 1.12 : 1;
        b.ico(0, -0.24, 0, 0.2 * k, col, 1, 0.12, 23);
        b.ico(0, -0.6, 0.03, 0.25 * k, colDark, 1, 0.14, 24);
        if (ember) b.ico(0, -0.6, 0.22 * k, 0.05, EMBER, 0, 0, 0, EMBER_GLOW);
        else b.tube([0.1, -0.52, -0.12], [0.17, -0.72, -0.24], 0.04, 0.02, 5, CYAN, null, CYAN_GLOW);
        return b;
      })
    };
  }
  function golem(prefix, parts, scale) {
    const mat = M.material({ roughness: 0.96 });
    const root = new THREE.Group(), inner = group(root, 0, 0, 0);
    inner.scale.setScalar(scale);
    inner.add(mesh(parts.body, mat));
    const armL = mesh(parts.arm, mat), armR = mesh(parts.arm, mat);
    armL.position.set(0.46, 0.9, 0); armR.position.set(-0.46, 0.9, 0);
    inner.add(armL, armR);
    return { root, inner, armL, armR, mat };
  }
  M.golem = () => golem('golem', golemParts('golem', C.golem, C.golemDark, false), 1);
  M.warden = () => golem('warden', golemParts('warden', C.basalt, C.basaltDark, true), 1.3);
  M.magma = () => golem('magma', golemParts('magma', hx(0x6a3226), hx(0x3e1c16), true), 1.06);

  M.king = function () {
    const mat = M.material({ roughness: 0.55 });
    const root = new THREE.Group(), inner = group(root, 0, 0.3, 0);
    inner.add(mesh(geo('king.body', () => {
      const b = new ED.MB();
      b.lathe(0, 0, 0, [[0.5, 0.0], [0.45, 0.2], [0.36, 0.7], [0.27, 1.15], [0.3, 1.45], [0.19, 1.62]], 9, (t) => mix(C.robeDark, C.robe, t), 0.08, 31);
      for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; b.tube([Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.5], [Math.cos(a) * 0.44, -0.16, Math.sin(a) * 0.44], 0.07, 0.0, 4, C.robeDark); }
      b.ico(0, 1.55, 0.03, 0.3, LIN.bone, 1, 0.05, 32, null, null, 1.15, 1.1, 0.8);
      for (let k = 0; k < 3; k++) { const y = 1.42 + k * 0.13; b.tube([-0.26, y, 0.16 - k * 0.02], [0, y - 0.05, 0.27 - k * 0.02], 0.022, 0.022, 4, LIN.boneDark); b.tube([0, y - 0.05, 0.27 - k * 0.02], [0.26, y, 0.16 - k * 0.02], 0.022, 0.022, 4, LIN.boneDark); }
      for (const s of [-1, 1]) { b.ico(s * 0.44, 1.72, 0, 0.2, LIN.bone, 1, 0.1, 33, null, null, 1.2, 0.8, 1.1); b.tube([s * 0.5, 1.8, 0], [s * 0.63, 2.16, -0.05], 0.06, 0.0, 5, LIN.bone); }
      b.ico(0, 2.0, 0.03, 0.19, LIN.bone, 1, 0.03, 34, null, null, 0.95, 1.05, 1);
      b.box(0, 1.86, 0.09, 0.17, 0.06, 0.14, LIN.boneDark);
      for (const s of [-1, 1]) { b.ico(s * 0.07, 2.02, 0.165, 0.065, LIN.boneDark, 0, 0, 0); b.ico(s * 0.07, 2.02, 0.195, 0.04, VIOLET, 0, 0, 0, null, VIOLET_GLOW); }
      b.cyl(0, 2.2, 0.03, 0.17, 0.185, 0.09, 8, C.goldDark);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; b.tube([Math.cos(a) * 0.16, 2.24, 0.03 + Math.sin(a) * 0.16], [Math.cos(a) * 0.17, 2.42, 0.03 + Math.sin(a) * 0.17], 0.03, 0.0, 4, VIOLET, VIOLET_GLOW); }
      return b;
    }), mat));
    const armGeo = geo('king.arm', () => { const b = new ED.MB(); b.cyl(0, -0.2, 0, 0.055, 0.045, 0.4, 5, LIN.bone); b.ico(0, -0.44, 0, 0.075, LIN.boneDark, 0); return b; });
    const armL = mesh(armGeo, mat), armR = mesh(armGeo, mat);
    armL.position.set(0.46, 1.7, 0); armR.position.set(-0.46, 1.7, 0);
    armR.add(mesh(geo('king.staff', () => {
      const b = new ED.MB();
      b.tube([0, 0.45, 0.06], [0, -1.75, 0.06], 0.035, 0.03, 5, LIN.woodDark);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU; b.tube([Math.cos(a) * 0.05, 0.45, 0.06 + Math.sin(a) * 0.05], [Math.cos(a) * 0.12, 0.72, 0.06 + Math.sin(a) * 0.12], 0.02, 0.005, 4, C.goldDark); }
      b.ico(0, 0.74, 0.06, 0.1, VIOLET, 1, 0, 0, null, [1.2, 0.6, 2.4]);
      return b;
    }), mat));
    inner.add(armL, armR);
    return { root, inner, armL, armR, mat };
  };

  /* ---------------- treasure ---------------- */
  M.coinGeo = () => geo('coin', () => { const b = new ED.MB(); b.cyl(0, 0, 0, 0.13, 0.13, 0.028, 10, LIN.gold, 0, [0.55, 0.38, 0.1]); b.cyl(0, 0.016, 0, 0.085, 0.085, 0.004, 10, [0.95, 0.7, 0.22], 0, [0.6, 0.42, 0.12]); b.cyl(0, -0.016, 0, 0.085, 0.085, 0.004, 10, [0.95, 0.7, 0.22], 0, [0.6, 0.42, 0.12]); return b; });
  M.gemGeo = (violet) => geo(violet ? 'gemv' : 'gemc', () => {
    /* the flag is read first: mixing a colour with `true` gives NaN */
    const b = new ED.MB(), c = violet ? VIOLET : CYAN, g = violet ? VIOLET_GLOW : CYAN_GLOW;
    b.tube([0, 0.2, 0], [0, 0.09, 0], 0.0, 0.13, 6, mix(c, [1, 1, 1], 0.5), null, g);
    b.tube([0, 0.09, 0], [0, -0.02, 0], 0.13, 0.05, 6, c, null, g);
    b.tube([0, -0.02, 0], [0, -0.11, 0], 0.05, 0.0, 6, mix(c, [0, 0, 0], 0.4), null, g);
    return b;
  });
  /* the spark the Cinder Wisp looses: a mote of fire outside the lit kit, drawn plain and bright */
  M.sparkGeo = () => geo('spark', () => { const b = new ED.MB(); b.ico(0, 0, 0, 0.07, [1.0, 0.72, 0.25], 1, 0, 0); return b; });
  M.heartGeo = () => geo('heart', () => {
    const b = new ED.MB(), c = [0.9, 0.1, 0.16], g = [1.3, 0.14, 0.2];
    b.ico(-0.062, 0.12, 0, 0.075, c, 0, 0, 0, g); b.ico(0.062, 0.12, 0, 0.075, c, 0, 0, 0, g);
    b.tube([0, 0.15, 0], [0, -0.02, 0], 0.14, 0.0, 4, c, g, false, 0.55);
    return b;
  });
  M.potionGeo = () => geo('potion', () => {
    const b = new ED.MB();
    b.ico(0, 0.1, 0, 0.1, [0.75, 0.1, 0.14], 1, 0, 0, [1.0, 0.12, 0.16]);
    b.cyl(0, 0.2, 0, 0.032, 0.032, 0.1, 6, [0.6, 0.72, 0.75]);
    b.cyl(0, 0.26, 0, 0.038, 0.038, 0.03, 6, LIN.wood);
    return b;
  });
  M.keyGeo = () => geo('key', () => {
    /* tube() takes (warm, cool): the glow belongs in the warm channel, and the ring wants its ends left open */
    const b = new ED.MB(), g = [2.4, 1.7, 0.45];
    for (let k = 0; k < 10; k++) { const a0 = (k / 10) * TAU, a1 = ((k + 1) / 10) * TAU; b.tube([Math.cos(a0) * 0.07, 0.1 + Math.sin(a0) * 0.07, 0], [Math.cos(a1) * 0.07, 0.1 + Math.sin(a1) * 0.07, 0], 0.02, 0.02, 5, LIN.gold, g, null, false); }
    b.box(0, -0.1, 0, 0.028, 0.2, 0.028, LIN.gold, 0, g);
    b.box(0.04, -0.17, 0, 0.06, 0.026, 0.028, LIN.gold, 0, g); b.box(0.035, -0.11, 0, 0.05, 0.026, 0.028, LIN.gold, 0, g);
    return b;
  });
  /* the two things that can be hurled: a squat flask of fire and a slim vial of frost */
  M.fireGeo = () => geo('fire', () => {
    const b = new ED.MB();
    b.ico(0, 0.11, 0, 0.11, [0.9, 0.32, 0.06], 1, 0, 0, [1.3, 0.42, 0.08]);
    b.cyl(0, 0.22, 0, 0.034, 0.034, 0.09, 6, [0.6, 0.72, 0.75]);
    b.cyl(0, 0.275, 0, 0.042, 0.042, 0.03, 6, LIN.woodDark);
    return b;
  });
  M.frostGeo = () => geo('frost', () => {
    const b = new ED.MB();
    b.ico(0, 0.11, 0, 0.11, [0.5, 0.85, 1.0], 1, 0, 0, null, [0.25, 0.6, 1.1]);
    b.cyl(0, 0.22, 0, 0.034, 0.034, 0.09, 6, [0.6, 0.72, 0.75]);
    b.cyl(0, 0.275, 0, 0.042, 0.042, 0.03, 6, LIN.woodDark);
    return b;
  });

  /* clay urns (drawn as instances) */
  M.urnGeo = () => geo('urn', () => {
    const b = new ED.MB();
    b.lathe(0, 0, 0, [[0.09, 0], [0.17, 0.03], [0.22, 0.14], [0.23, 0.27], [0.18, 0.42], [0.12, 0.48], [0.14, 0.55], [0.135, 0.56]], 9,
      (t) => (t > 0.5 && t < 0.66) ? LIN.clayPale : mix(mul(LIN.clay, 0.75), LIN.clay, t), 0.05, 5);
    return b;
  });
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

  M.chest = function (kind) {
    const mat = M.material({ roughness: 0.6 });
    const root = new THREE.Group(), up = kind === 'upgrade';
    root.add(mesh(geo('chest.base', () => {
      const b = new ED.MB();
      b.box(0, 0.16, 0, 0.6, 0.3, 0.4, LIN.wood);
      b.box(-0.2, 0.16, 0, 0.05, 0.31, 0.41, LIN.iron); b.box(0.2, 0.16, 0, 0.05, 0.31, 0.41, LIN.iron);
      b.box(0, 0.3, 0.205, 0.1, 0.11, 0.03, LIN.gold, 0, up ? null : [0.7, 0.5, 0.14]);
      if (up) b.box(0, 0.3, 0.21, 0.05, 0.05, 0.03, VIOLET, 0, VIOLET_GLOW);
      return b;
    }), mat));
    const lid = group(root, 0, 0.32, -0.2);
    lid.add(mesh(geo('chest.lid', () => {
      const b = new ED.MB();
      b.box(0, 0.07, 0.2, 0.6, 0.14, 0.4, LIN.woodDark);
      b.box(-0.2, 0.07, 0.2, 0.05, 0.15, 0.41, LIN.iron); b.box(0.2, 0.07, 0.2, 0.05, 0.15, 0.41, LIN.iron);
      b.box(0, 0.145, 0.2, 0.62, 0.02, 0.42, up ? LIN.gold : LIN.iron);
      return b;
    }), mat));
    return { root, lid, mat };
  };

  /* the sealed descent: a ring of standing stones around a shaft, held shut by a ward */
  M.gate = function () {
    const mat = M.material({ roughness: 0.92, detail: true });
    const root = new THREE.Group();
    root.add(mesh(geo('gate.stones', () => {
      const b = new ED.MB(), col = hx(0x5a5348);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + 0.2, h = 0.5 + U.hash2(k, 3, 5) * 0.45;
        b.tube([Math.cos(a) * 1.12, -0.08, Math.sin(a) * 1.12], [Math.cos(a + 0.1) * 1.08, h, Math.sin(a + 0.1) * 1.08], 0.15, 0.09, 5, col);
      }
      b.cyl(0, 0.012, 0, 0.84, 0.84, 0.05, 16, hx(0x3c3730));
      return b;
    }), mat));
    const pit = new THREE.Mesh(geo('gate.pit', () => { const b = new ED.MB(); b.disc(0, 0.03, 0, () => 0.7, 20, [0, 0, 0]); return b; }),
      new THREE.ShaderMaterial({
        uniforms: { uTime: ED.shared.uTime, uOpen: { value: 0 } },
        vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime; uniform float uOpen; varying vec2 vP;
          void main() {
            float r = length(vP) / 0.7, a = atan(vP.y, vP.x);
            float swirl = 0.5 + 0.5 * sin(a * 3.0 - uTime * 2.2 + r * 9.0);
            vec3 col = mix(vec3(0.004, 0.004, 0.008), vec3(0.05, 0.75, 0.62), uOpen * swirl * (0.25 + 0.75 * r));
            col += vec3(0.35, 0.25, 0.6) * (1.0 - uOpen) * smoothstep(0.5, 1.0, r) * 0.35;
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      }));
    root.add(pit);
    const ward = new THREE.Mesh(new THREE.SphereGeometry(0.86, 24, 10, 0, TAU, 0, Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uTime: ED.shared.uTime, uOn: { value: 1 } },
      vertexShader: `varying vec3 vN; varying vec3 vP; varying vec3 vV;
        void main() { vP = position; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform float uTime; uniform float uOn; varying vec3 vN; varying vec3 vP; varying vec3 vV;
        void main() {
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
          float rune = smoothstep(0.9, 0.98, sin(atan(vP.z, vP.x) * 9.0 + vP.y * 14.0 - uTime * 1.4) * sin(vP.y * 22.0 - uTime * 2.0));
          float a = (0.1 + fres * 0.6 + rune * 0.9) * smoothstep(0.0, 0.2, vP.y) * (0.85 + 0.15 * sin(uTime * 3.0)) * uOn;
          gl_FragColor = vec4(vec3(0.5, 0.3, 1.0) * a, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    }));
    root.add(ward);
    return { root, ward, pit, mat };
  };

  /* bone spikes that burst out of a stone plate */
  M.spikes = function () {
    const mat = M.material({ roughness: 0.5 });
    const root = new THREE.Group();
    root.add(mesh(geo('spikes', () => {
      const b = new ED.MB();
      for (const [x, z] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27], [0, 0]]) b.tube([x, -0.62, z], [x, 0.02, z], 0.05, 0.05, 5, LIN.boneDark);
      for (const [x, z] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27], [0, 0]]) b.tube([x, 0.02, z], [x, 0.3, z], 0.05, 0.0, 5, LIN.bone);
      return b;
    }), mat));
    root.position.y = -0.62;
    return { root, mat };
  };

  /* the column of fire a vent breathes: hidden until the trap's state shows and stretches it */
  M.vent = function () {
    const root = new THREE.Group(), b = new ED.MB();
    b.attrs = { aPhase: [], aH: [] };
    b.lathe(0, 0, 0, [[0.001, 0], [0.3, 0.12], [0.34, 0.4], [0.2, 0.95], [0.006, 1.5]], 7, ED.FLAME, 0, 0, null, null, 0.37);
    const flame = new THREE.Mesh(b.geometry(), ED.makeFlame());
    flame.visible = false; flame.frustumCulled = false;
    root.add(flame);
    const c = new ED.MB();
    c.disc(0, 0.032, 0, () => 0.27, 10, [0.3, 0.06, 0.01], [1.6, 0.6, 0.12]);           // the coals in its throat
    const core = mesh(geo('vent.core', () => c), M.material({ roughness: 0.9 }));
    root.add(core);
    return { root, flame, mat: core.material };
  };

  /* a rune plate waking up: a ring of violet light and six spokes, cut into the stone */
  M.rune = function () {
    const mat = M.material({ roughness: 0.5 }), root = new THREE.Group(), e = [0.6, 0.3, 1.5];
    root.add(mesh(geo('rune', () => {
      const b = new ED.MB(), n = 20, P = (a, r) => [Math.cos(a) * r, 0, Math.sin(a) * r];
      for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU; b.quad(P(a0, 0.24), P(a1, 0.24), P(a1, 0.3), P(a0, 0.3), VIOLET, [0, 1, 0], null, e); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.tube([Math.cos(a) * 0.07, 0, Math.sin(a) * 0.07], [Math.cos(a + 0.45) * 0.21, 0, Math.sin(a + 0.45) * 0.21], 0.013, 0.013, 4, VIOLET, null, e); }
      return b;
    }), mat));
    root.position.y = 0.042;
    return { root, mat };
  };

  /* the Cinder Wisp: a mote of living fire that circles its bearer and throws sparks */
  M.wisp = function () {
    const mat = M.material({ roughness: 0.3 }), root = new THREE.Group();
    const m = mesh(geo('wisp', () => {
      const b = new ED.MB();
      b.ico(0, 0, 0, 0.09, [1.0, 0.75, 0.3], 1, 0, 51, null, [2.4, 1.5, 0.5]);
      b.tube([0, -0.02, 0], [0, -0.17, 0], 0.05, 0.0, 5, [1.0, 0.5, 0.1], [1.8, 0.8, 0.2]);
      return b;
    }), mat);
    m.castShadow = false;
    root.add(m);
    return { root, mat };
  };

  /* flat additive ring, used for shockwaves and ripples */
  const ringGeo = () => geo('ring', () => { const b = new ED.MB(), n = 40, P = (a, r) => [Math.cos(a) * r, 0, Math.sin(a) * r]; for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU; b.quad(P(a0, 0.82), P(a1, 0.82), P(a1, 1), P(a0, 1), [1, 1, 1], [0, 1, 0]); } return b; });
  M.ring = (color) => {
    const m = new THREE.Mesh(ringGeo(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 5;
    return m;
  };

  /* ---------------- particles & glows ---------------- */
  /* A fixed pool of GPU points with stable ids. One draw call for sparks,
     embers, dust, spores and the soft halos around flames and crystals. */
  ED.PointPool = class PointPool {
    constructor(max, additive) {
      this.max = max; this.free = [];
      this.x = new Float32Array(max); this.y = new Float32Array(max); this.z = new Float32Array(max);
      this.vx = new Float32Array(max); this.vy = new Float32Array(max); this.vz = new Float32Array(max);
      this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
      this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
      this.a0 = new Float32Array(max); this.hold = new Uint8Array(max);
      for (let i = 0; i < max; i++) { this.free.push(max - 1 - i); this.y[i] = -999; }
      const g = this.geometry = new THREE.BufferGeometry();
      this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max);
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
      g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
      g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
      this.uniform = { value: 800 };
      const mat = new THREE.ShaderMaterial({
        uniforms: { uScale: this.uniform },
        vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = aSize * uScale / max(0.2, -mv.z);
            vC = aColor; vA = aAlpha;
          }`,
        fragmentShader: `varying vec3 vC; varying float vA;
          void main() {
            vec2 d = gl_PointCoord - 0.5;
            float r = length(d) * 2.0;
            if (r > 1.0) discard;
            float a = 1.0 - r; a *= a;
            #ifdef ED_ADD
            /* glows are added straight to the finished picture, already scaled by their alpha:
               a soft tint rather than a tone-mapped disc that clips to white */
            gl_FragColor = vec4(vC * (vA * a), 1.0);
            #else
            gl_FragColor = vec4(vC, vA * a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #endif
          }`,
        transparent: true, depthWrite: false,
        defines: additive ? { ED_ADD: '' } : {},
        blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
        blendSrc: additive ? THREE.OneFactor : THREE.SrcAlphaFactor,
        blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor
      });
      this.points = new THREE.Points(g, mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = additive ? 7 : 6;
    }
    /* Add one point. o: x y z [vx vy vz] [life=1] [size] [sizeEnd] [r g b] [alpha=1] [drag=0] [grav=0] [hold].
       Returns a stable id that set()/kill() accept. */
    emit(o) {
      /* a particle that is not given real numbers would poison the pool's bounds (and the frame with it): refuse it, and say where it came from.
         A halo is created without a place and given one on the next line, so a part left out counts as zero. */
      const part = (v, dflt) => (v === undefined ? dflt : v);
      const sum = part(o.x, 0) + part(o.y, 0) + part(o.z, 0) + part(o.vx, 0) + part(o.vy, 0) + part(o.vz, 0) + part(o.life, 1) + part(o.size, 0.1);
      if (!isFinite(sum)) {
        if (!ED.poolRefused) { ED.poolRefused = (ED.poolRefused || 0) + 1; console.warn('EMBERDEEP: a particle was not given real numbers and was not drawn  ' + new Error().stack.split('\n').slice(2, 6).map((s) => s.trim()).join('  <-  ')); }
        return -1;
      }
      const i = this.free.pop();
      if (i === undefined) return -1;
      this.x[i] = o.x; this.y[i] = o.y; this.z[i] = o.z;
      this.vx[i] = o.vx || 0; this.vy[i] = o.vy || 0; this.vz[i] = o.vz || 0;
      this.life[i] = this.maxLife[i] = o.life === undefined ? 1 : o.life;
      this.s0[i] = o.size === undefined ? 0.1 : o.size; this.s1[i] = o.sizeEnd === undefined ? this.s0[i] * 0.3 : o.sizeEnd;
      this.drag[i] = o.drag || 0; this.grav[i] = o.grav || 0; this.a0[i] = o.alpha === undefined ? 1 : o.alpha;
      // held points (light halos) keep their alpha instead of fading with their lifetime
      this.hold[i] = o.hold ? 1 : 0;
      this.col[i * 3] = o.r === undefined ? 1 : o.r; this.col[i * 3 + 1] = o.g === undefined ? 1 : o.g; this.col[i * 3 + 2] = o.b === undefined ? 1 : o.b;
      return i;
    }
    set(i, o) {
      if (i < 0) return;
      if (o.x !== undefined && !isFinite(o.x + o.y + o.z)) return;
      if (o.x !== undefined) { this.x[i] = o.x; this.y[i] = o.y; this.z[i] = o.z; }
      if (o.size !== undefined) this.s0[i] = o.size;
      if (o.sizeEnd !== undefined) this.s1[i] = o.sizeEnd;
      if (o.alpha !== undefined) this.a0[i] = o.alpha;
      if (o.r !== undefined) { this.col[i * 3] = o.r; this.col[i * 3 + 1] = o.g; this.col[i * 3 + 2] = o.b; }
      if (o.life !== undefined) { this.life[i] = o.life; this.maxLife[i] = o.life; }
    }
    kill(i) { if (i < 0 || this.life[i] <= 0) return; this.life[i] = 0; this.y[i] = -999; this.size[i] = 0; this.alpha[i] = 0; this.free.push(i); }
    clear() { for (let i = 0; i < this.max; i++) this.kill(i); }
    update(dt) {
      const { x, y, z, vx, vy, vz, life, maxLife, s0, s1, drag, grav, a0, hold, pos, col, size, alpha } = this;
      for (let i = 0; i < this.max; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        /* an expired particle has to give its slot back: kill() ignores a particle whose life is already spent,
           so it is given a sliver of life first (without this the pool ran dry after about a minute of play) */
        if (life[i] <= 0) { life[i] = 1e-9; this.kill(i); continue; }
        const t = 1 - life[i] / maxLife[i], k = drag[i] ? Math.exp(-drag[i] * dt) : 1;
        vx[i] *= k; vy[i] = vy[i] * k - grav[i] * dt; vz[i] *= k;
        x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
        size[i] = s0[i] + (s1[i] - s0[i]) * t;
        alpha[i] = hold[i] ? a0[i] : a0[i] * (t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9);
        pos[i * 3] = x[i]; pos[i * 3 + 1] = y[i]; pos[i * 3 + 2] = z[i];
      }
      const g = this.geometry;
      g.attributes.position.needsUpdate = true; g.attributes.aColor.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true;
    }
  };
})(window);
