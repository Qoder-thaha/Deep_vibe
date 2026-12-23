/* EMBERDEEP — foes.js
   The creatures the deeper strata wake: the model of each, built from the triangle kit in
   build.js, and the way it behaves. They reach the game only through ED.acts, a handful of
   things any creature can do (walk, turn, strike the adventurer, loose a projectile, make
   a noise), so their behaviour can be driven without a browser. Models face +Z. */
(function (global) {
  'use strict';
  const ED = global.ED, U = ED.util, TAU = U.TAU, LIN = ED.LIN, M = ED.models, FLAME = ED.FLAME;
  const hx = U.hexToLinear;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const GEO = {};
  const geo = (key, build) => GEO[key] || (GEO[key] = build().geometry());
  const mesh = (g, mat) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
  const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; };
  const rnd = Math.random;
  const A = () => ED.acts;

  /* ---------------- Gloom Rat ----------------
     A long low body, a head held forward, eyes that catch the lantern, and a tail that never keeps still. */
  M.rat = function () {
    const mat = M.material({ roughness: 0.9 }), fur = hx(0x4a4038), pale = hx(0x8a6a62), root = new THREE.Group(), inner = group(root, 0, 0, 0);
    inner.add(mesh(geo('rat.body', () => {
      const b = new ED.MB();
      b.ico(0, 0.14, -0.04, 0.13, fur, 1, 0.08, 61, null, null, 1.0, 0.78, 1.55);
      b.ico(0, 0.09, -0.02, 0.09, hx(0x6e6258), 1, 0.05, 63, null, null, 1.0, 0.6, 1.4);
      b.ico(0, 0.17, 0.2, 0.085, fur, 1, 0.05, 62, null, null, 0.95, 0.85, 1.15);
      b.ico(0, 0.13, 0.3, 0.03, hx(0xd88a8a), 0);
      for (const s of [-1, 1]) {
        b.ico(s * 0.06, 0.26, 0.2, 0.04, pale, 0, 0, 0, null, null, 1, 1.1, 0.4);
        b.ico(s * 0.045, 0.19, 0.27, 0.018, [1, 0.25, 0.1], 0, 0, 0, [2.6, 0.5, 0.15]);
      }
      for (const s of [-1, 1]) for (const z of [0.1, -0.16]) b.box(s * 0.08, 0.04, z, 0.035, 0.08, 0.05, pale);
      return b;
    }), mat));
    const tail = group(inner, 0, 0.14, -0.22), tip = hx(0x9a7a70);
    tail.add(mesh(geo('rat.tail', () => {
      const b = new ED.MB();
      b.tube([0, 0, 0], [0.04, -0.02, -0.2], 0.02, 0.014, 4, tip);
      b.tube([0.04, -0.02, -0.2], [-0.03, -0.05, -0.38], 0.014, 0.009, 4, tip);
      b.tube([-0.03, -0.05, -0.38], [0.05, -0.1, -0.5], 0.009, 0.003, 4, tip);
      return b;
    }), mat));
    return { root, inner, tail, mat };
  };

  /* ---------------- Sporeling ----------------
     A walking toadstool: a squat stalk on two stubby feet under a violet cap flecked with pale spots. */
  M.sporeling = function () {
    const mat = M.material({ roughness: 0.7 }), stem = hx(0xd8ccb0), foot = hx(0xb8aa8c), cap = hx(0x7a4a7a), spot = hx(0xe8dcc0);
    const root = new THREE.Group(), inner = group(root, 0, 0, 0);
    inner.add(mesh(geo('spore.body', () => {
      const b = new ED.MB();
      b.lathe(0, 0.08, 0, [[0.13, 0], [0.12, 0.08], [0.11, 0.24], [0.12, 0.34]], 8, () => stem, 0.06, 71);
      for (const s of [-1, 1]) { b.cyl(s * 0.08, 0.05, 0, 0.05, 0.055, 0.1, 6, foot); b.ico(s * 0.05, 0.22, 0.105, 0.022, hx(0x1a1218), 0); }
      return b;
    }), mat));
    const capG = group(inner, 0, 0.33, 0);
    capG.add(mesh(geo('spore.cap', () => {
      const b = new ED.MB();
      b.lathe(0, 0, 0, [[0.3, 0], [0.28, 0.07], [0.2, 0.16], [0.09, 0.22], [0.01, 0.24]], 9, (t) => mix(mul(cap, 0.7), cap, t), 0.1, 72, null, [0.25, 0.12, 0.3]);
      for (let i = 0; i < 5; i++) { const a = i * 2.4 + 0.4; b.ico(Math.cos(a) * 0.15, 0.11 + 0.05 * Math.sin(a * 2), Math.sin(a) * 0.15, 0.03, spot, 0); }
      return b;
    }), mat));
    return { root, inner, cap: capG, mat };
  };

  /* ---------------- Drowned Wraith ----------------
     A hooded robe that trails away into a tail, two pale eyes in the dark of the hood, arms that reach. */
  M.wraith = function () {
    const mat = M.material({ roughness: 0.9, side: THREE.DoubleSide }), cloth = hx(0x6fb8b0);
    const root = new THREE.Group(), inner = group(root, 0, 0.45, 0);
    const body = mesh(geo('wraith.body', () => {
      const b = new ED.MB(), glow = mul(cloth, 0.28);
      b.lathe(0, -0.45, 0, [[0.01, 0], [0.06, 0.14], [0.16, 0.34], [0.24, 0.6], [0.26, 0.84], [0.2, 1.02], [0.03, 1.12]], 9, (t) => mix(mul(cloth, 0.45), cloth, t), 0.22, 81, null, glow);
      b.ico(0, 1.16, 0.02, 0.15, mul(cloth, 0.8), 1, 0.06, 82);
      b.ico(0, 1.13, 0.12, 0.1, [0.01, 0.01, 0.02], 1, 0, 83);
      for (const s of [-1, 1]) {
        b.ico(s * 0.05, 1.15, 0.2, 0.022, [0.5, 1, 0.95], 0, 0, 0, [0.4, 1.6, 1.4]);
        b.tube([s * 0.22, 0.86, 0.04], [s * 0.36, 0.62, 0.22], 0.05, 0.03, 5, cloth, null, glow, true);
      }
      return b;
    }), mat);
    body.castShadow = false;                                       // a ghost throws no shadow
    inner.add(body);
    return { root, inner, mat };
  };

  /* ---------------- Shellback ----------------
     A low dome of shell with a ridge down its back, a head tucked in beneath its horns, six legs. */
  M.beetle = function () {
    const mat = M.material({ roughness: 0.35 }), shell = hx(0x1f4a44), dark = hx(0x122a28), rim = hx(0x3f8a7a);
    const root = new THREE.Group(), inner = group(root, 0, 0, 0);
    inner.add(mesh(geo('beetle.body', () => {
      const b = new ED.MB();
      b.ico(0, 0.22, -0.05, 0.36, shell, 1, 0.05, 91, null, null, 1.1, 0.55, 1.3);
      b.ico(0, 0.12, -0.05, 0.3, dark, 1, 0.05, 92, null, null, 1.1, 0.3, 1.3);
      b.tube([0, 0.33, -0.42], [0, 0.415, -0.18], 0.016, 0.016, 4, rim);          // the ridge follows the curve of the shell
      b.tube([0, 0.415, -0.18], [0, 0.415, 0.08], 0.016, 0.016, 4, rim);
      b.tube([0, 0.415, 0.08], [0, 0.33, 0.3], 0.016, 0.012, 4, rim);
      b.ico(0, 0.17, 0.36, 0.11, dark, 1, 0.06, 93);
      for (const s of [-1, 1]) {
        b.tube([s * 0.05, 0.2, 0.44], [s * 0.12, 0.3, 0.56], 0.022, 0.0, 5, rim);
        b.ico(s * 0.06, 0.2, 0.45, 0.016, [1, 0.7, 0.25], 0, 0, 0, [1.6, 1.1, 0.3]);
      }
      return b;
    }), mat));
    const legGeo = (sgn) => geo('beetle.leg' + sgn, () => {
      const b = new ED.MB();
      for (let k = 0; k < 3; k++) {
        const z = -0.26 + k * 0.2, base = [sgn * 0.2, 0.18, z], knee = [sgn * 0.4, 0.24, z + (k - 1) * 0.08], foot = [sgn * 0.5, 0, z + (k - 1) * 0.14];
        b.tube(base, knee, 0.022, 0.016, 4, dark); b.tube(knee, foot, 0.016, 0.005, 4, dark);
      }
      return b;
    });
    const legL = mesh(legGeo(1), mat), legR = mesh(legGeo(-1), mat);
    root.add(legL, legR);
    return { root, inner, legL, legR, mat };
  };

  /* ---------------- Ember Imp ----------------
     A knuckle of a body, a wide muzzle, horns, leathery wings, and a tail that burns at its tip. */
  M.imp = function () {
    const mat = M.material({ roughness: 0.7, side: THREE.DoubleSide }), skin = hx(0x8a2a1c), dark = hx(0x4a140e), horn = hx(0x2a1a14);
    const root = new THREE.Group(), inner = group(root, 0, 0.3, 0);
    inner.add(mesh(geo('imp.body', () => {
      const b = new ED.MB();
      b.ico(0, 0.34, 0, 0.17, skin, 1, 0.06, 101, null, null, 1, 1.1, 0.85);
      b.ico(0, 0.62, 0.02, 0.13, skin, 1, 0.05, 102, null, null, 1, 0.95, 0.95);
      b.ico(0, 0.6, 0.13, 0.055, dark, 1, 0.1, 103, null, null, 1, 0.7, 0.8);
      for (const s of [-1, 1]) {
        b.ico(s * 0.055, 0.66, 0.115, 0.022, [1, 0.7, 0.15], 0, 0, 0, [2.6, 1.4, 0.3]);
        b.tube([s * 0.07, 0.72, 0], [s * 0.12, 0.9, -0.05], 0.03, 0.0, 5, horn);
        b.tube([s * 0.1, 0.24, 0], [s * 0.15, 0.02, 0.05], 0.045, 0.03, 4, dark);
        b.tube([s * 0.16, 0.44, 0], [s * 0.3, 0.3, 0.12], 0.04, 0.028, 4, skin);
      }
      b.tube([0, 0.2, -0.12], [0.1, 0.05, -0.34], 0.025, 0.014, 4, skin);
      b.tube([0.1, 0.05, -0.34], [-0.08, 0.16, -0.5], 0.014, 0.004, 4, skin);
      b.ico(-0.08, 0.17, -0.51, 0.035, FLAME(0.4), 0, 0, 0, [2.2, 0.9, 0.2]);
      return b;
    }), mat));
    const wing = geo('imp.wing', () => {
      const b = new ED.MB(), c = hx(0x5a2a3a);
      b.tri([0, 0, 0.06], [0.4, 0.12, -0.12], [0.22, 0.02, -0.34], c, [0, 1, 0]);
      b.tri([0, 0, 0.06], [0.22, 0.02, -0.34], [0.08, 0, -0.2], c, [0, 1, 0]);
      return b;
    });
    const wingL = mesh(wing, mat), wingR = mesh(wing, mat);
    wingL.position.set(0.12, 0.5, -0.06); wingR.position.set(-0.12, 0.5, -0.06); wingR.scale.x = -1;
    inner.add(wingL, wingR);
    return { root, inner, wingL, wingR, mat };
  };

  /* ---------------- Hollow Knight ----------------
     Bones in dark plate: a breastplate, pauldrons, a skull with violet light in the eye sockets,
     a long sword in the right hand and a round shield in the left. */
  M.knight = function () {
    const mat = M.material({ roughness: 0.5 }), steel = hx(0x5a6070), steelDark = hx(0x343846), bone = LIN.bone, vo = [0.75, 0.5, 1.5];
    const root = new THREE.Group(), inner = group(root, 0, 0, 0);
    inner.add(mesh(geo('knight.body', () => {
      const b = new ED.MB();
      b.cyl(0, 0.78, 0, 0.17, 0.2, 0.42, 8, steel);
      b.cyl(0, 0.56, 0, 0.16, 0.17, 0.08, 8, steelDark);
      b.cyl(0, 1.04, 0, 0.1, 0.12, 0.1, 8, steelDark);
      b.ico(0, 1.24, 0.01, 0.14, bone, 1, 0.03, 111, null, null, 0.95, 1.05, 0.95);
      b.box(0, 1.14, 0.08, 0.17, 0.07, 0.13, bone);
      b.cyl(0, 1.4, 0, 0.16, 0.17, 0.06, 8, steel);
      b.tube([0, 1.44, -0.1], [0, 1.2, -0.4], 0.03, 0.0, 4, vo, [0.5, 0.3, 1.3]);
      for (const s of [-1, 1]) {
        b.ico(s * 0.055, 1.25, 0.12, 0.035, vo, 0, 0, 0, [0.5, 0.3, 1.5]);
        b.ico(s * 0.24, 1.0, 0, 0.11, steel, 1, 0.05, 112 + s);
        b.cyl(s * 0.1, 0.26, 0, 0.075, 0.085, 0.52, 6, steelDark);
      }
      return b;
    }), mat));
    const armR = group(inner, 0.27, 1.0, 0), armL = group(inner, -0.27, 1.0, 0);
    armR.add(mesh(geo('knight.sword', () => {
      const b = new ED.MB();
      b.cyl(0, -0.18, 0, 0.045, 0.04, 0.36, 5, steelDark);
      b.ico(0, -0.38, 0, 0.05, bone, 0);
      b.tube([0, -0.44, 0.04], [0, -0.5, 0.04], 0.018, 0.018, 5, LIN.woodDark);
      b.box(0, -0.5, 0.04, 0.24, 0.03, 0.05, steel);
      b.tube([0, -0.52, 0.04], [0, -1.3, 0.04], 0.045, 0.0, 4, steel, null, null, true, 0.3);
      return b;
    }), mat));
    const shield = mesh(geo('knight.shield', () => {
      const b = new ED.MB();
      b.cyl(0, 0, 0, 0.3, 0.3, 0.03, 10, steelDark);
      b.cyl(0, 0.02, 0, 0.22, 0.22, 0.015, 10, steel);
      b.ico(0, 0.04, 0, 0.05, vo, 0, 0, 0, [0.4, 0.25, 1.2]);
      return b;
    }), mat);
    shield.rotation.x = Math.PI / 2;                                // a disc lying flat is stood up to face forward
    shield.position.set(0, -0.4, 0.08);
    armL.add(shield);
    return { root, inner, armR, armL, mat };
  };

  /* ---------------- Void Acolyte ----------------
     A violet robe and hood with nothing but two eyes inside it, a staff wound with brass, and three orbs it keeps. */
  M.acolyte = function () {
    const mat = M.material({ roughness: 0.8 }), robe = hx(0x3a2a6a), robeDark = hx(0x201640), vo = [0.75, 0.5, 1.5];
    const root = new THREE.Group(), inner = group(root, 0, 0, 0);
    inner.add(mesh(geo('acolyte.body', () => {
      const b = new ED.MB();
      b.lathe(0, 0, 0, [[0.3, 0], [0.26, 0.1], [0.2, 0.6], [0.17, 0.95], [0.2, 1.2], [0.14, 1.32]], 9, (t) => mix(robeDark, robe, t), 0.07, 121);
      b.ico(0, 1.38, 0.02, 0.15, robe, 1, 0.05, 122, null, null, 1, 1.05, 1);
      b.ico(0, 1.35, 0.1, 0.095, [0.01, 0.008, 0.02], 1, 0, 123);
      for (const s of [-1, 1]) b.ico(s * 0.045, 1.37, 0.18, 0.02, vo, 0, 0, 0, [0.5, 0.3, 1.6]);
      b.tube([0.17, 0.95, 0.05], [0.3, 1.1, 0.2], 0.05, 0.04, 5, robe, null, null, true);
      b.tube([-0.17, 0.95, 0.05], [-0.26, 1.05, 0.22], 0.05, 0.04, 5, robe, null, null, true);
      return b;
    }), mat));
    const staff = group(inner, 0.32, 1.12, 0.22);
    staff.add(mesh(geo('acolyte.staff', () => {
      const b = new ED.MB();
      b.tube([0, -0.8, 0], [0, 0.5, 0], 0.02, 0.016, 5, LIN.woodDark);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU; b.tube([Math.cos(a) * 0.03, 0.5, Math.sin(a) * 0.03], [Math.cos(a) * 0.1, 0.72, Math.sin(a) * 0.1], 0.012, 0.004, 4, LIN.goldDark); }
      return b;
    }), mat));
    const orbGeo = geo('acolyte.orb', () => { const b = new ED.MB(); b.ico(0, 0, 0, 0.05, vo, 1, 0, 0, [0.4, 0.25, 1.2]); return b; });
    const orbGroup = group(staff, 0, 0.8, 0), orbs = [];
    for (let k = 0; k < 3; k++) { const o = mesh(orbGeo, mat); o.castShadow = false; orbGroup.add(o); orbs.push(o); }
    return { root, inner, staff, orbs, orbGroup, mat };
  };

  /* ================================================================
     Behaviour. Each creature is a small state machine that runs once a frame with
     (dx, dz) the vector to the adventurer and `dist` its length. Every attack says
     so before it lands: the crouch, the glow, the raised weapon.
     ================================================================ */
  const foes = ED.foes = {};

  /* amble about home: the same idle walk most of the small creatures share */
  function wander(e, dt, speed) {
    const a = A();
    if (e.t <= 0) {
      e.t = 0.9 + rnd() * 1.6;
      const ang = rnd() * TAU, rr = rnd() * 2;
      e.tx = e.homeX + Math.cos(ang) * rr; e.tz = e.homeZ + Math.sin(ang) * rr;
    }
    const gx = e.tx - e.x, gz = e.tz - e.z, gl = Math.hypot(gx, gz);
    if (gl > 0.2) a.stepFoe(e, gx / gl, gz / gl, speed, dt);
  }
  /* pick an open tile a little way from the adventurer, in sight of them if there is one */
  function spotNearPlayer(near, far) {
    const a = A(), p = a.G.player;
    let x = null, z = null;
    for (let k = 0; k < 14; k++) {
      const ang = rnd() * TAU, rr = near + rnd() * (far - near), px = p.x + Math.cos(ang) * rr, pz = p.z + Math.sin(ang) * rr;
      if (!a.freeTile(px, pz)) continue;
      if (x === null) { x = px; z = pz; }
      if (a.D.los(a.G.level, px, pz, p.x, p.z)) return [px, pz];
    }
    return x === null ? null : [x, z];
  }

  /* Gloom Rat: it runs in, stops dead for a moment to gather itself, lunges, and bolts. */
  foes.rat = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt; e.cd -= dt;
    if (e.state === 'idle') {
      if (a.notices(e, dist, 3)) e.state = 'chase';
      else wander(e, dt, 1.6);
    } else if (e.state === 'chase') {
      if (dist > 13 && e.alert <= 0) e.state = 'idle';
      else if (dist < 2.4 && e.cd <= 0 && e.engage) { e.state = 'crouch'; e.t = 0.3; }           // the warning: it goes still and low
      else if (!e.engage && dist < 4.2) a.lurk(e, dx, dz, dist, dt, e.def.speed, 2.8);          // another rat has the slot: it waits and circles
      else {
        a.face(e, dx, dz, dt, 14);
        const s = a.steer(e, dx, dz, dist), w = Math.sin(t * 9 + e.phase) * 0.5;
        a.stepFoe(e, s[0] - s[1] * w, s[1] + s[0] * w, e.def.speed, dt);
      }
    } else if (e.state === 'crouch') {
      a.face(e, dx, dz, dt, 18);
      if (e.t <= 0) { const ang = a.aimAngle(e, 8.5, 0.7); e.state = 'pounce'; e.t = 0.28; e.dir = ang; e.cx = Math.sin(ang); e.cz = Math.cos(ang); }       // it springs where you are going
    } else if (e.state === 'pounce') {
      e.x += e.cx * 8.5 * dt; e.z += e.cz * 8.5 * dt;
      if (dist < e.r + a.PLAYER_R + 0.1 && a.hurtPlayer(1, e.x, e.z)) { e.cd = 1.6; e.state = 'flee'; e.t = 0.55; }
      else if (e.t <= 0) { e.cd = 0.8; e.state = dist < 2.4 ? 'chase' : 'flee'; e.t = 0.4; }
    } else {                                                                       // flee: straight out of trouble
      e.t -= dt;
      if (e.t > 0 && dist > 0.01) a.stepFoe(e, -dx / dist, -dz / dist, 4.6, dt); else e.state = 'chase';
    }
    const moving = e.state === 'chase' || e.state === 'flee' || e.state === 'pounce';
    m.inner.scale.y = e.scale * (e.state === 'crouch' ? 0.55 : 1);
    m.inner.position.y = moving ? Math.abs(Math.sin(t * 16 + e.phase)) * 0.04 : 0;
    m.tail.rotation.y = Math.sin(t * 7 + e.phase) * 0.5;
    m.root.rotation.y = e.dir;
  };

  /* Sporeling: a slow waddle toward you, a nip when it reaches you. It is what happens when it dies that hurts. */
  foes.sporeling = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt; e.cd -= dt;
    e.aggroT = a.notices(e, dist, 2) ? 2.5 : e.aggroT - dt;
    if (e.aggroT > 0) {
      if (!e.engage && dist < 3.8) a.lurk(e, dx, dz, dist, dt, e.def.speed, 2.6);
      else { const s = a.steer(e, dx, dz, dist); a.stepFoe(e, s[0], s[1], dist < 1.1 ? 0 : e.def.speed, dt); a.face(e, dx, dz, dt, 6); }
      if (dist < e.r + a.PLAYER_R + 0.05 && e.cd <= 0 && a.hurtPlayer(1, e.x, e.z)) e.cd = 1.2;
    } else wander(e, dt, 0.6);
    const mv = e.aggroT > 0 ? 1 : 0.4, ph = t * 7 * mv + e.phase;
    m.inner.rotation.z = Math.sin(ph) * 0.16 * mv;
    m.inner.position.y = Math.abs(Math.sin(ph)) * 0.03 * mv;
    m.cap.rotation.z = -m.inner.rotation.z * 0.6;
    m.root.rotation.y = e.dir;
  };

  /* Drowned Wraith: it drifts straight through the rock, hunts while it shows itself, then
     fades out and comes back somewhere near you. It can only be cut, and only hurts you, while it is visible. */
  foes.wraith = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt;
    if (e.state === 'idle') {
      if (a.notices(e, dist, 3.5)) { e.state = 'hunt'; e.t = 3.4; }
    } else if (e.state === 'hunt') {
      if (dist > 15) e.state = 'idle';
      else {
        if (dist > 0.01) a.stepFoe(e, dx / dist, dz / dist, e.def.speed, dt);
        a.face(e, dx, dz, dt, 6);
        if (dist < e.r + a.PLAYER_R + 0.1 && a.hurtPlayer(1, e.x, e.z)) { e.state = 'vanish'; e.t = 0.5; }   // hit and run
        else if (e.t <= 0) { e.state = 'vanish'; e.t = 0.5; }
      }
    } else if (e.state === 'vanish') {
      if (e.t <= 0) { e.state = 'gone'; e.t = 1.3; }
    } else if (e.state === 'gone') {
      if (e.t <= 0) {
        const s = spotNearPlayer(2.8, 5.4);
        if (s) { e.x = s[0]; e.z = s[1]; }
        e.state = 'appear'; e.t = 0.5;
        a.burst(e.x, 1.0, e.z, 10, [0.55, 1, 0.95], 2.5, 0.1, 0.5);
        a.A.blink();
      }
    } else if (e.state === 'appear') {
      a.face(e, dx, dz, dt, 10);
      if (e.t <= 0) { e.state = 'hunt'; e.t = 3.4; }
    }
    /* how much of it is there: nothing while it is gone, all of it while it hunts */
    let k = e.state === 'hunt' || e.state === 'idle' ? 1 : e.state === 'vanish' ? e.t / 0.5 : e.state === 'appear' ? 1 - e.t / 0.5 : 0;
    k = U.clamp(k, 0, 1);
    e.phased = k < 0.6;
    m.inner.scale.setScalar(Math.max(0.001, k) * e.scale);
    m.root.visible = k > 0.01;
    m.inner.position.y = 0.45 + Math.sin(t * 1.7 + e.phase) * 0.08;
    m.inner.rotation.z = Math.sin(t * 1.3 + e.phase) * 0.05;
    m.root.rotation.y = e.dir;
  };

  /* Shellback: it walks straight at you and turns slowly, so its armoured front can be walked round. */
  foes.beetle = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt; e.cd -= dt;
    e.aggroT = a.notices(e, dist, 2) ? 3 : e.aggroT - dt;
    let moving = 0.4;
    if (e.aggroT > 0) {
      if (!e.engage && dist < 3.6) a.lurk(e, dx, dz, dist, dt, e.def.speed, 2.8);
      else {
        const s = a.steer(e, dx, dz, dist);
        a.face(e, s[0], s[1], dt, 2.6);                                  // the slow turn is the whole creature...
        if (dist > 1.0) {                                                // ...and it can only walk the way it faces: circle it and it cannot keep up
          const align = Math.max(0, Math.sin(e.dir) * s[0] + Math.cos(e.dir) * s[1]);
          a.stepFoe(e, Math.sin(e.dir), Math.cos(e.dir), e.def.speed * (0.3 + 0.7 * align), dt, true);
        }
      }
      if (dist < e.r + a.PLAYER_R + 0.05 && e.cd <= 0 && a.hurtPlayer(1, e.x, e.z)) e.cd = 1.4;
      moving = 1;
    } else wander(e, dt, 0.7);
    m.root.rotation.y = e.dir;
    const sc = Math.sin(t * 13 + e.phase) * 0.16 * moving;
    m.legL.rotation.x = sc; m.legR.rotation.x = -sc;
    m.inner.position.y = Math.abs(Math.sin(t * 13 + e.phase)) * 0.015 * moving;
  };

  /* Ember Imp: it flits about at a distance, shrieks, digs in, and charges in a straight line. */
  foes.imp = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt; e.cd -= dt;
    if (e.state === 'idle') {
      if (a.notices(e, dist, 2.5)) e.state = 'chase'; else wander(e, dt, 1.2);
    } else if (e.state === 'chase') {
      if (dist > 14 && e.alert <= 0) e.state = 'idle';
      else if (e.cd <= 0 && e.engage && dist > 1.6 && dist < 8 && a.seePlayer(e)) { e.state = 'tele'; e.t = 0.6; a.A.charge(); }
      else if (!e.engage && dist < 7) a.lurk(e, dx, dz, dist, dt, e.def.speed, 4.4);           // it hovers out of reach until a charge frees up
      else {
        const s = a.steer(e, dx, dz, dist), keep = dist < 2.6 ? -1 : 1;
        a.stepFoe(e, s[0] * keep, s[1] * keep, e.def.speed, dt);
        a.face(e, dx, dz, dt, 12);
      }
    } else if (e.state === 'tele') {                                     // the warning: it glows, shivers, and aims
      a.face(e, dx, dz, dt, 10);
      m.mat.userData.uWarm.value.r += 1.2; m.mat.userData.uWarm.value.g += 0.5;
      m.inner.position.x = Math.sin(t * 55) * 0.04;
      if (e.t <= 0) { const ang = a.aimAngle(e, 12, 0.7); e.state = 'charge'; e.t = 0.46; e.dir = ang; e.cx = Math.sin(ang); e.cz = Math.cos(ang); a.A.dash(); }
    } else if (e.state === 'charge') {
      const nx = e.x + e.cx * 12 * dt, nz = e.z + e.cz * 12 * dt, c = a.D.collideCircle(a.G.level, nx, nz, e.r);
      e.x = c[0]; e.z = c[1];
      const blocked = Math.hypot(c[0] - nx, c[1] - nz) > 0.02;
      if (dist < e.r + a.PLAYER_R + 0.1 && a.hurtPlayer(1, e.x - e.cx, e.z - e.cz)) e.t = 0;
      if (e.t <= 0 || blocked) {
        e.state = 'recover'; e.t = blocked ? 1.1 : 0.7; e.cd = 2.4 + rnd();
        if (blocked) { a.puff(e.x, e.z, 5, [0.8, 0.3, 0.1], 0.16); a.A.land(); }
      }
    } else {                                                             // recover: it skids, wings buzzing
      m.inner.position.x = Math.sin(t * 40) * 0.02;
      if (e.t <= 0) e.state = 'chase';
    }
    if (e.state !== 'tele' && e.state !== 'recover') m.inner.position.x = U.damp(m.inner.position.x, 0, 14, dt);
    m.root.rotation.y = e.dir;
    m.inner.position.y = 0.3 + Math.sin(t * 5 + e.phase) * 0.05 - (e.state === 'charge' ? 0.1 : 0);
    m.inner.rotation.x = U.damp(m.inner.rotation.x, e.state === 'charge' ? 0.7 : 0.15, 10, dt);
    const flap = Math.sin(t * 26 + e.phase) * (e.state === 'charge' ? 0.5 : 0.9);
    m.wingL.rotation.z = flap; m.wingR.rotation.z = -flap;
  };

  /* Hollow Knight: it walks its ground behind the shield, waits for you to come close, and slashes. */
  foes.knight = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt; e.cd -= dt;
    let arm = -0.25;
    if (e.state === 'idle') {
      if (a.notices(e, dist, 2.5)) e.state = 'walk';
    } else if (e.state === 'walk') {
      if (dist > 17 && e.alert <= 0) e.state = 'idle';
      else if (dist < 2.3 && e.cd <= 0 && e.engage) { e.state = 'windup'; e.t = 0.52; a.A.charge(); }
      else if (!e.engage && dist < 4.6) a.lurk(e, dx, dz, dist, dt, e.def.speed, 3.6);          // the shield stays up while it waits its turn
      else { const s = a.steer(e, dx, dz, dist); a.stepFoe(e, s[0], s[1], e.def.speed, dt); a.face(e, dx, dz, dt, 8); }
    } else if (e.state === 'windup') {                                   // the warning: the sword goes back and the eyes flare
      a.face(e, dx, dz, dt, 5);
      arm = -2.6;
      m.mat.userData.uCool.value.r += 0.5; m.mat.userData.uCool.value.b += 0.9;
      if (e.t <= 0) {
        arm = 0.7;
        const rr = 2.9;
        if (dist < rr + 0.2 && Math.abs(U.wrapPi(Math.atan2(dx, dz) - e.dir)) < 1.3) a.hurtPlayer(2, e.x, e.z);
        a.ring(e.x, e.z, [0.75, 0.7, 1], rr, 0.4);
        a.burst(e.x + Math.sin(e.dir) * 1.6, 0.6, e.z + Math.cos(e.dir) * 1.6, 14, [0.8, 0.8, 1], 5, 0.1, 0.4, 1);
        a.flash(e.x, 1, e.z, [0.7, 0.7, 1], 30, 0.2);
        a.A.slam();
        e.state = 'recover'; e.t = 0.85; e.cd = 1.2;
      }
    } else {                                                             // recover: the sword hangs
      arm = 0.2;
      if (e.t <= 0) e.state = 'walk';
    }
    m.armR.rotation.x += (arm - m.armR.rotation.x) * Math.min(1, dt * (e.state === 'recover' ? 60 : 12));
    m.root.rotation.y = e.dir;
    const striding = e.state === 'walk' ? 1 : 0;
    m.inner.position.y = Math.abs(Math.sin(t * 6.5)) * 0.03 * striding;
    m.inner.rotation.z = Math.sin(t * 6.5) * 0.03 * striding;
  };

  /* Void Acolyte: it keeps its distance, looses three orbs of the void, and slips away when you close in. */
  foes.acolyte = function (e, dx, dz, dist, dt) {
    const a = A(), m = e.m, t = a.S.uTime.value;
    e.t -= dt; e.cd -= dt; e.blinkCd -= dt;
    if (e.state === 'idle') {
      if (a.notices(e, dist, 2.5)) { e.state = 'keep'; e.t = 1.2; }
    } else if (e.state === 'keep') {
      if (dist > 16 && e.alert <= 0) e.state = 'idle';
      else if (dist < 2.8 && e.blinkCd <= 0) { e.state = 'blinkout'; e.t = 0.35; a.A.charge(); }
      else {
        a.face(e, dx, dz, dt, 8);
        const s = a.steer(e, dx, dz, dist);
        let mx = 0, mz = 0;
        if (dist < 4.5) { mx = -s[0]; mz = -s[1]; }
        else if (dist > 9) { mx = s[0]; mz = s[1]; }
        else if (dist > 0.01) { mx = (-dz / dist) * e.side; mz = (dx / dist) * e.side; }
        if (mx || mz) a.stepFoe(e, mx, mz, e.def.speed, dt);
        if (e.t <= 0) {
          if (dist < 11 && a.seePlayer(e)) { e.state = 'cast'; e.t = 0.65; a.A.charge(); }      // the warning: the staff comes up
          else e.t = 0.5 + rnd() * 0.8;
        }
      }
    } else if (e.state === 'cast') {
      a.face(e, dx, dz, dt, 6);
      m.mat.userData.uCool.value.r += 0.4; m.mat.userData.uCool.value.b += 0.9;
      if (e.t <= 0) {
        const base = a.aimAngle(e, 5.3, 0.8);                               // the fan is centred where you are headed
        for (const off of [-0.32, 0, 0.32]) a.shoot(e, base + off, true);
        a.flash(e.x, 1.4, e.z, [0.7, 0.45, 1.3], 40, 0.3);
        a.A.shot();
        e.state = 'keep'; e.t = 2.6 + rnd() * 0.8;
      }
    } else if (e.state === 'blinkout') {
      m.inner.scale.setScalar(Math.max(0.01, e.t / 0.35) * e.scale);
      if (e.t <= 0) {
        const s = spotNearPlayer(5, 6.5);
        if (s) { e.x = s[0]; e.z = s[1]; }
        e.state = 'blinkin'; e.t = 0.3; e.blinkCd = 4.5;
        a.burst(e.x, 1.0, e.z, 16, [0.75, 0.5, 1.5], 3.5, 0.12, 0.5);
        a.ring(e.x, e.z, [0.75, 0.5, 1.5], 1.5, 0.4);
        a.A.blink();
      }
    } else {                                                             // blinkin: it pours back into shape
      m.inner.scale.setScalar(Math.max(0.01, 1 - e.t / 0.35) * e.scale);
      a.face(e, dx, dz, dt, 16);
      if (e.t <= 0) { m.inner.scale.setScalar(e.scale); e.state = 'keep'; e.t = 0.6; }
    }
    /* the staff rises to cast; the orbs it keeps burn back one by one while it waits */
    const raise = e.state === 'cast' ? 1 - Math.max(0, e.t) / 0.65 : 0;
    m.staff.rotation.x += ((-0.35 - raise * 1.9) - m.staff.rotation.x) * Math.min(1, dt * 8);
    m.orbGroup.rotation.y = t * 2.2;
    const charge = e.state === 'keep' ? Math.min(1, 0.2 + (2.6 - Math.min(2.6, Math.max(0, e.t))) * 0.4) : 0.3;
    for (let k = 0; k < m.orbs.length; k++) {
      const ang = t * 2.4 + k * (TAU / 3);
      m.orbs[k].position.set(Math.cos(ang) * 0.17, Math.sin(t * 3 + k) * 0.06, Math.sin(ang) * 0.17);
      m.orbs[k].scale.setScalar(charge);
    }
    m.root.rotation.y = e.dir;
    m.inner.position.y = Math.sin(t * 2 + e.phase) * 0.04;
  };
})(window);
