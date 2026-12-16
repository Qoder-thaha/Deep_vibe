/* EMBERDEEP — game.js
   The game itself. One screen, one lantern, five strata.

   How to play: open index.html (double-click is fine; the first run needs the
   internet to fetch three.js). WASD / arrows move relative to the screen, the
   mouse aims, click or Space attacks, Shift or right-click dashes (invulnerable),
   F drinks a potion, Q / E turn the camera, the wheel zooms, M toggles sound.

   Each floor: find the Warden, take the Ember Key, step into the unsealed
   shaft. Every fifth floor the Hollow King is waiting.

   URL options (handy for exploring): ?seed=123  ?depth=3  ?auto  (skip the title) */
(function (global) {
  'use strict';
  const ED = global.ED, U = ED.util, D = ED.dungeon, M = ED.models, A = ED.audio, S = ED.shared;
  const TAU = U.TAU, rnd = Math.random;
  const $ = (id) => document.getElementById(id);

  const FOES = {
    bat:    { hp: 2,   speed: 4.3, radius: 0.24, dmg: 1, aggro: 7.5, gold: [0, 2],   scale: 1 },
    slime:  { hp: 5,   speed: 1.0, radius: 0.36, dmg: 1, aggro: 8.5, gold: [1, 4],   scale: 1 },
    spider: { hp: 4,   speed: 2.4, radius: 0.34, dmg: 1, aggro: 9.5, gold: [1, 3],   scale: 1 },
    golem:  { hp: 14,  speed: 1.5, radius: 0.46, dmg: 2, aggro: 6.5, gold: [3, 7],   scale: 1 },
    warden: { hp: 34,  speed: 2.0, radius: 0.6,  dmg: 2, aggro: 11,  gold: [10, 16], scale: 1, elite: 'The Ember Warden' },
    king:   { hp: 130, speed: 2.4, radius: 0.62, dmg: 2, aggro: 99,  gold: [40, 60], scale: 1, elite: 'The Hollow King' }
  };
  /* Everything that can be gained in a run. A relic is bought with shards only and is never
     found in a chest. */
  const UPGRADES = [
    { id: 'oil',     name: 'Lantern Oil',    desc: 'your lantern throws light further' },
    { id: 'boots',   name: 'Swift Boots',    desc: 'you move 12% faster' },
    { id: 'whet',    name: 'Whetstone',      desc: 'your blade cuts one deeper' },
    { id: 'heart',   name: 'Heart Crystal',  desc: 'one more heart' },
    { id: 'satchel', name: 'Potion Satchel', desc: 'carry one more potion, and gain one' },
    { id: 'ember',   name: 'Ember Charm',    desc: 'your strikes set foes smouldering' },
    { id: 'flicker', name: 'Flicker Feather', desc: 'your dash recharges 20% faster' },
    { id: 'ward',    name: 'Warded Lining',  desc: 'heavy blows deal one damage instead of two' },
    { id: 'sight',   name: 'Sight Stone',    desc: 'every creature on this floor shows on your map', relic: true },
    { id: 'thirst',  name: 'Thirsting Blade', desc: 'every sixth foe you slay drops a heart', relic: true },
    { id: 'cinder',  name: 'Cinder Trail',   desc: 'your dash leaves a trail of fire that scorches foes', relic: true },
    { id: 'draught', name: 'Ember Draught',  desc: 'drinking a potion also unleashes a ring of fire', relic: true },
    { id: 'echo',    name: 'Echo Strike',    desc: 'the third swing of your combo looses a cutting wave', relic: true },
    { id: 'undying', name: 'Undying Wick',   desc: 'once each floor, a killing blow leaves you at one heart', relic: true }
  ];
  const UPG_MAX = { oil: 3, boots: 2, whet: 2, heart: 2, satchel: 2, ember: 1, flicker: 2, ward: 1, sight: 1, thirst: 1, cinder: 1, draught: 1, echo: 1, undying: 1 };
  /* The Wickwright's stock. A floor hands out roughly 185 to 300 coins and 14 to 18 shards, and
     never less than about 100 coins, so no single price is out of reach of one floor's haul.
     Gear is priced per level; relics take shards and nothing else. */
  const STOCK = [
    { id: 'stew',  group: 'provision', name: 'Marrow Stew',   desc: 'A hot bowl. Restores two hearts.', gold: 10 },
    { id: 'flask', group: 'provision', name: 'Ember Potion',  desc: 'Refills one of your potion flasks.', gold: 14 },
    { id: 'whet',    group: 'gear', name: 'Whetstone',       desc: 'Your blade cuts one deeper.', gold: [30, 55] },
    { id: 'heart',   group: 'gear', name: 'Heart Crystal',   desc: 'One more heart, and it comes filled.', gold: [25, 45] },
    { id: 'boots',   group: 'gear', name: 'Swift Boots',     desc: 'You move 12% faster.', gold: [20, 40] },
    { id: 'oil',     group: 'gear', name: 'Lantern Oil',     desc: 'Your lantern throws light further.', gold: [15, 25, 35] },
    { id: 'satchel', group: 'gear', name: 'Potion Satchel',  desc: 'Carry one more flask, and gain one.', gold: [20, 35] },
    { id: 'flicker', group: 'gear', name: 'Flicker Feather', desc: 'Your dash recharges 20% faster.', gold: [18, 32] },
    { id: 'ward',    group: 'gear', name: 'Warded Lining',   desc: 'Heavy blows deal one damage instead of two.', gold: [50] },
    { id: 'sight',   group: 'relic', name: 'Sight Stone',     desc: 'Every creature on this floor shows on your map.', shards: 2 },
    { id: 'thirst',  group: 'relic', name: 'Thirsting Blade', desc: 'Every sixth foe you slay drops a heart.', shards: 3 },
    { id: 'cinder',  group: 'relic', name: 'Cinder Trail',    desc: 'Your dash leaves a trail of fire that scorches foes.', shards: 4 },
    { id: 'draught', group: 'relic', name: 'Ember Draught',   desc: 'Drinking a potion also unleashes a ring of fire.', shards: 5 },
    { id: 'echo',    group: 'relic', name: 'Echo Strike',     desc: 'The third swing of your combo looses a cutting wave.', shards: 6 },
    { id: 'undying', group: 'relic', name: 'Undying Wick',    desc: 'Once each floor, a killing blow leaves you at one heart.', shards: 7 }
  ];
  const DASH_SPEED = 15, DASH_TIME = 0.17, DASH_CD = 0.8, PLAYER_R = 0.3, CAM_PITCH = 0.96;

  const G = ED.game = {
    state: 'title', depth: 1, seed: 1, time: 0, fps: 60, hitstop: 0, shake: 0, victory: false,
    stats: { kills: 0, gold: 0, gems: 0, t0: 0 }, player: null, level: null, enemies: null, buildMs: 0
  };

  let renderer, scene, camera, clock;
  let hemi, lantern, fill;
  const flashes = [];
  let lvl, world, flow = null, lastTile = -1;
  let enemies = [], pickups = [], projectiles = [], spikes = [], chests = [], urns = [], gate = null, timers = [];
  let solidsAll = [], foeSolids = [], dynSolids = [], levelMats = [], levelGeos = [];
  let foeSolidsExtra = [];
  let descendAt = null;                                  // where the current descent started (the gate may be replaced by then)
  let urnMesh = null;
  const inst = {};
  let shaftMesh = null, shaftLight = null, shaftPos = null;
  let glow, dust;
  const rings = [];
  let ringI = 0;
  let pm = null, bakeOut;
  let merchant = null, merchM = null;                      // the Wickwright: where he stands, and his one model
  let wallSpots = null;                                  // automated checks: where rock would hide the player on this floor
  const MERCH_Y = 0.278;                                // the top of the crate he stands on behind his counter
  const waves = []; let waveId = 0, novaN = 0;
  const torchGlows = [];
  const cam = { yaw: Math.PI / 4, yawT: Math.PI / 4, dist: 15.5, distT: 15.5, look: null };
  const keys = {};
  let wantAttack = false, wantDash = false, wantPotion = false;
  const mouse = { nx: 0, ny: 0, wx: 0, wz: 0, lastMove: -99 };
  let explored = null, mmBase = null, mmCtx = null, mmImg = null, mmShow = null, mmFloor = [90, 90, 90], mmWall = [20, 20, 24];
  let revealT = 0, mapT = 0, dripT = 2, hudT = 0, hintT = 0;
  let V, V2, V3, Q, E, MT, ONE;
  let bossRef = null, bossSeen = false, lavaT = 0;

  /* ================================================================
     Boot
     ================================================================ */
  G.boot = function () {
    V = new THREE.Vector3(); V2 = new THREE.Vector3(); V3 = new THREE.Vector3();
    Q = new THREE.Quaternion(); E = new THREE.Euler(); MT = new THREE.Matrix4(); ONE = new THREE.Vector3(1, 1, 1);
    cam.look = new THREE.Vector3();

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    $('app').appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x04050a);
    scene.fog = new THREE.FogExp2(0x04050a, 0.011);
    camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.5, 220);

    hemi = new THREE.HemisphereLight(0x4a5c82, 0x0e0d12, 2.6);
    scene.add(hemi);
    lantern = new THREE.PointLight(0xffb070, 42, 19, 2);
    lantern.castShadow = true;
    lantern.shadow.mapSize.set(1024, 1024);
    lantern.shadow.camera.near = 0.3; lantern.shadow.camera.far = 19;
    lantern.shadow.bias = -0.003; lantern.shadow.normalBias = 0.045;
    scene.add(lantern);
    fill = new THREE.PointLight(0x7f9fdc, 2.2, 7, 2);
    scene.add(fill);
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffffff, 0, 9, 2); scene.add(l); flashes.push({ l, t: 0, dur: 1, i: 0 }); }

    glow = new ED.PointPool(1500, true); dust = new ED.PointPool(700, false);
    scene.add(glow.points, dust.points);
    for (let i = 0; i < 8; i++) { const m = M.ring(0xffffff); scene.add(m); rings.push({ m, t: 0, dur: 1, r0: 0, r1: 1 }); }

    pm = M.player(); pm.root.rotation.order = 'YXZ'; scene.add(pm.root);
    bakeOut = { warm: new THREE.Color(), cool: new THREE.Color() };

    /* treasure is drawn with instancing: one draw call per kind */
    const mk = (kind, geo, cap, mat) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.count = 0; mesh.castShadow = false; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      inst[kind] = { mesh, cap, list: [] };
    };
    const lit = M.material({ roughness: 0.3 });
    mk('coin', M.coinGeo(), 320, lit); mk('gem', M.gemGeo(false), 80, lit); mk('gemv', M.gemGeo(true), 40, lit);
    mk('heart', M.heartGeo(), 40, lit); mk('potion', M.potionGeo(), 30, lit); mk('key', M.keyGeo(), 4, lit);

    buildHUD();
    bindInput();
    onResize();
    addEventListener('resize', onResize);

    const q = new URLSearchParams(location.search);
    G.seed = (parseInt(q.get('seed'), 10) || ((rnd() * 2147483647) | 0)) >>> 0;
    newPlayer();
    loadDepth(U.clamp(parseInt(q.get('depth'), 10) || 1, 1, 40));
    if (q.has('auto')) startPlay(true); else showTitle();
    requestAnimationFrame(() => $('fade').classList.add('clear'));     // reveal the first floor

    clock = new THREE.Clock();
    renderer.setAnimationLoop(loop);
  };

  function onResize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    const s = (renderer.domElement.height) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    glow.uniform.value = s; dust.uniform.value = s;
  }

  /* ================================================================
     HUD
     ================================================================ */
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20.5C7 16 2.5 12.5 2.5 8.2 2.5 5.3 4.7 3.5 7.1 3.5 9 3.5 10.8 4.6 12 6.4 13.2 4.6 15 3.5 16.9 3.5 19.3 3.5 21.5 5.3 21.5 8.2 21.5 12.5 17 16 12 20.5Z"/></svg>';
  const ICON = {
    coin: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#e0a93c" stroke="#8a5f14" stroke-width="1.4"/><circle cx="10" cy="10" r="4.4" fill="none" stroke="#8a5f14" stroke-width="1.2"/></svg>',
    gem: '<svg viewBox="0 0 20 20"><path d="M10 1.5 17 7.5 10 18.5 3 7.5Z" fill="#4fd2ff" stroke="#1b6f8c" stroke-width="1.2"/><path d="M3 7.5h14M10 1.5 7 7.5l3 11 3-11-3-6" fill="none" stroke="#c8f1ff" stroke-width=".8"/></svg>',
    flask: '<svg viewBox="0 0 20 20"><path d="M8 2h4v5l4.2 7.4A2.6 2.6 0 0 1 14 18.4H6a2.6 2.6 0 0 1-2.2-4L8 7Z" fill="#cfe3ea" stroke="#5b7a86" stroke-width="1.2"/><path d="M6.3 12h7.4l1.6 2.8a1.6 1.6 0 0 1-1.3 2.6H6a1.6 1.6 0 0 1-1.3-2.6Z" fill="#e5484d"/></svg>',
    key: '<svg viewBox="0 0 20 20"><circle cx="6" cy="6" r="3.2" fill="none" stroke="#e8b86a" stroke-width="2"/><path d="M8.4 8.4 16.4 16.4M13 13l2.4-2.4M15.4 15.4l2-2" fill="none" stroke="#e8b86a" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  let lastHearts = '';
  function buildHUD() {
    $('stats').innerHTML =
      `<div id="hearts"></div><div id="dashbar"><i id="dashfill"></i></div>` +
      `<div class="row"><span class="ico">${ICON.coin}</span><span id="gold">0</span></div>` +
      `<div class="row"><span class="ico">${ICON.gem}</span><span id="gems">0</span></div>` +
      `<div class="row"><span class="ico">${ICON.flask}</span><span id="potions">1</span><kbd>F</kbd></div>` +
      `<div class="row" id="keyrow" style="display:none"><span class="ico">${ICON.key}</span><span>Ember Key</span></div>` +
      `<div id="upgrades"></div>`;
    $('ico-coin').innerHTML = ICON.coin; $('ico-gem').innerHTML = ICON.gem;
    mmBase = document.createElement('canvas');
    mmCtx = mmBase.getContext('2d');
    mmShow = $('minimap').getContext('2d');
  }
  function renderHearts() {
    const p = G.player, n = p.maxHp / 2;
    let html = '';
    for (let i = 0; i < n; i++) {
      const w = U.clamp(p.hp - i * 2, 0, 2) * 50;
      html += `<span class="heart">${HEART}<span class="fill" style="width:${w}%">${HEART}</span></span>`;
    }
    if (html !== lastHearts) { $('hearts').innerHTML = html; lastHearts = html; }
  }
  function renderUpgrades() {
    $('upgrades').innerHTML = Object.keys(G.player.up).map((id) => {
      const n = G.player.up[id], u = UPGRADES.find((x) => x.id === id);
      return `<span class="chip">${u.name}${n > 1 ? ' ×' + n : ''}</span>`;
    }).join('');
  }
  function toast(title, sub) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`;
    const box = $('toasts');
    box.appendChild(d);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => d.remove(), 4100);
  }
  function depthLabel() {
    const pal = ED.palettes[lvl.pi];
    return `Depth ${ED.roman(G.depth)} · ${pal.name}`;
  }
  function objective() {
    const p = G.player;
    if (lvl.isBoss) return bossSeen ? `Slay <b>the Hollow King</b>` : `Something waits in the dark — find <b>the Hollow King</b>`;
    if (!p.hasKey) return `Hunt down <b>the Warden</b> and take the Ember Key`;
    return canAffordAnything() ? `Trade at <b>the Wickwright's</b> stall, or <b>descend</b> through the unsealed shaft` : `The way is open — <b>descend</b> through the unsealed shaft`;
  }
  function hud(dt) {
    const p = G.player;
    renderHearts();
    $('gold').textContent = p.gold; $('gems').textContent = p.gems; $('potions').textContent = `${p.potions}/${p.maxPotions}`;
    $('dashfill').style.transform = `scaleX(${U.clamp(1 - p.dashCd / p.dashMax, 0, 1)})`;
    $('keyrow').style.display = p.hasKey ? 'flex' : 'none';
    $('prompt').classList.toggle('on', G.state === 'play' && !!merchant && Math.hypot(merchant.x - p.x, merchant.z - p.z) < 2.6);
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.12;
    $('objective').innerHTML = objective();
    const b = bossRef && !bossRef.dead && (bossRef.type === 'king' ? bossSeen : bossRef.awake);
    $('bossbar').classList.toggle('on', !!b);
    if (b) { $('bossname').textContent = bossRef.def.elite; $('bossfill').style.transform = `scaleX(${U.clamp(bossRef.hp / bossRef.maxHp, 0, 1)})`; }
    if (G.state === 'play') { hintT += 0.12; if (hintT > 14) $('hint').classList.add('faded'); }
  }

  /* ================================================================
     Input
     ================================================================ */
  function bindInput() {
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      if (G.state === 'shop') { if (k === 'escape' || k === 'e' || k === 'q') closeShop(); return; }   // the world waits while you trade
      keys[k] = true;
      if (k === ' ') wantAttack = true;
      else if (k === 'shift') wantDash = true;
      else if (k === 'f' || k === '1') wantPotion = true;
      else if (k === 'q') cam.yawT += Math.PI / 2;
      else if (k === 'e') { if (!openShop()) cam.yawT -= Math.PI / 2; }
      else if (k === 'm') { const m = A.toggleMute(); toast(m ? 'Sound off' : 'Sound on'); }
      else if (k === 'r' && G.state === 'dead') { $('end').classList.remove('on'); newRun(); }
      else if (k === 'escape') togglePause();
      if (G.state === 'title' && (k === 'enter' || k === ' ')) startPlay();
    });
    addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
    addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
    const el = renderer.domElement;
    el.addEventListener('mousemove', (e) => {
      mouse.nx = (e.clientX / innerWidth) * 2 - 1; mouse.ny = -(e.clientY / innerHeight) * 2 + 1;
      mouse.lastMove = G.time;
    });
    el.addEventListener('mousedown', (e) => {
      if (G.state !== 'play') return;
      if (e.button === 0) wantAttack = true; else if (e.button === 2) wantDash = true;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); cam.distT = U.clamp(cam.distT + Math.sign(e.deltaY) * 1.4, 10, 24); }, { passive: false });
    $('start').addEventListener('click', () => startPlay());
    $('shopbox').addEventListener('click', (e) => { const w = e.target.closest('.ware'); if (w && G.state === 'shop') buy(w.dataset.ware); });
    $('btn-again').addEventListener('click', () => { $('end').classList.remove('on'); newRun(); });
    $('btn-more').addEventListener('click', () => {
      $('end').classList.remove('on'); $('hud').classList.remove('hidden');
      $('hint').classList.remove('faded'); hintT = 0;
      G.state = 'play';
    });
  }
  function togglePause() {
    const f = $('fade');
    if (G.state === 'play') { G.state = 'pause'; $('fade-title').textContent = 'Paused'; $('fade-sub').textContent = 'Press Esc to go back into the dark'; f.classList.remove('clear'); f.classList.add('text'); }
    else if (G.state === 'pause') { G.state = 'play'; f.classList.add('clear'); f.classList.remove('text'); }
  }
  /* keyboard direction in world space, relative to the way the camera faces */
  function moveInput() {
    const ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    const iz = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
    if (!ix && !iz) return null;
    const l = Math.hypot(ix, iz), sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    return [(ix * cy - iz * sy) / l, (-ix * sy - iz * cy) / l];
  }

  /* ================================================================
     Camera
     ================================================================ */
  /* how far ahead of the player the camera looks: toward where they are going and where they aim */
  function lookAhead() {
    const p = G.player;
    let lx = p.vx * 0.14, lz = p.vz * 0.14;
    const mdx = mouse.wx - p.x, mdz = mouse.wz - p.z, md = Math.hypot(mdx, mdz);
    if (md > 0.01) { const k = Math.min(1.5, md * 0.12) / md; lx += mdx * k; lz += mdz * k; }
    return [lx, lz];
  }
  function updateCamera(dt, snap) {
    const p = G.player;
    cam.yaw = U.dampAngle(cam.yaw, cam.yawT, 7, dt);
    cam.dist = U.damp(cam.dist, cam.distT, 6, dt);
    const [lx, lz] = lookAhead();
    const k = snap ? 1 : 1 - Math.exp(-5 * dt);
    cam.look.x += (p.x + lx - cam.look.x) * k;
    cam.look.z += (p.z + lz - cam.look.z) * k;
    /* where in the world is the mouse pointing? (plane at chest height; only when the ray actually dives) */
    V.set(mouse.nx, mouse.ny, 0.5).unproject(camera).sub(camera.position).normalize();
    if (V.y < -0.05) {
      const t = (0.45 - camera.position.y) / V.y;
      if (t > 0 && Number.isFinite(t)) { mouse.wx = camera.position.x + V.x * t; mouse.wz = camera.position.z + V.z * t; }
    }
    const hd = cam.dist * Math.cos(CAM_PITCH), h = cam.dist * Math.sin(CAM_PITCH);
    const sh = G.shake * G.shake * 0.28;
    const sx = (rnd() - 0.5) * sh, sz = (rnd() - 0.5) * sh;
    camera.position.set(cam.look.x + Math.sin(cam.yaw) * hd + sx, h + (rnd() - 0.5) * sh * 0.6, cam.look.z + Math.cos(cam.yaw) * hd + sz);
    camera.lookAt(cam.look.x + sx * 2, cam.look.y + 0.35, cam.look.z + sz * 2);
  }

  /* ================================================================
     Level lifecycle
     ================================================================ */
  function clearLevel() {
    for (const e of enemies) { scene.remove(e.m.root); if (e.m.mat) e.m.mat.dispose(); }
    for (const c of chests) scene.remove(c.m.root);
    for (const s of spikes) scene.remove(s.m.root);
    for (const pr of projectiles) { if (pr.on) glow.kill(pr.glow); pr.on = false; pr.mesh.visible = false; scene.remove(pr.mesh); }
    for (const k in inst) { inst[k].list.length = 0; inst[k].mesh.count = 0; }
    if (gate) { scene.remove(gate.m.root, gate.light); gate = null; }
    if (urnMesh) { scene.remove(urnMesh); urnMesh.geometry.dispose(); urnMesh.material.dispose(); urnMesh = null; }
    if (shaftMesh) { scene.remove(shaftMesh, shaftLight, shaftLight.target); shaftMesh.geometry.dispose(); shaftMesh.material.dispose(); shaftMesh = null; shaftLight = null; shaftPos = null; }
    if (world) { scene.remove(world.group); world.dispose(); world = null; }
    for (const m of levelMats) m.dispose();
    for (const g of levelGeos) g.dispose();
    levelMats = []; levelGeos = [];
    enemies = []; pickups = []; projectiles = []; spikes = []; chests = []; urns = []; timers = []; torchGlows.length = 0;
    dynSolids = []; foeSolidsExtra = []; solidsAll = []; foeSolids = [];   // colliders belong to the floor that made them
    descendAt = null; flow = null; lastTile = -1;
    glow.clear(); dust.clear();
    for (const r of rings) { r.t = 0; r.m.visible = false; }
    for (const f of flashes) { f.t = 0; f.l.intensity = 0; }
    bossRef = null; bossSeen = false;
    A.boss = false;
    merchant = null;
    wallSpots = null;
    if (G.state === 'shop') closeShop();
    for (const w of waves) { w.on = false; w.m.visible = false; }
  }

  function loadDepth(depth) {
    clearLevel();
    const t0 = performance.now();
    G.depth = depth;
    lvl = D.generate(G.seed, depth);
    world = ED.buildWorld(lvl);
    G.level = lvl; G.enemies = enemies;
    scene.add(world.group);
    const pal = ED.palettes[lvl.pi], W = lvl.w, p = G.player;

    /* soft halos around every light source (one draw call for all of them) */
    for (const g of world.glows) {
      const c = g.kind === 'torch' ? [1.0, 0.56, 0.2, 0.34, 0.85] : g.kind === 'lamp' ? [1.0, 0.6, 0.24, 0.26, 0.5] : g.kind === 'crystal' ? [pal.c[0] + 0.1, pal.c[1] + 0.05, pal.c[2] + 0.1, 0.2, 1.1 * g.s] : [1.0, 0.42, 0.1, 0.09, 2.0 * g.s];
      const id = glow.emit({ x: g.x, y: g.y, z: g.z, r: c[0], g: c[1], b: c[2], alpha: c[3], size: c[4], sizeEnd: c[4], life: 1e9, hold: true });
      if (g.kind === 'torch' || g.kind === 'lamp') torchGlows.push({ id, a: c[3], ph: rnd() * 20 });
    }

    /* the Wickwright is always camped in the first chamber, however deep you go */
    if (lvl.merchant) {
      if (!merchM) { merchM = M.merchant(); scene.add(merchM.root); }
      merchM.root.position.set(lvl.merchant.x, MERCH_Y, lvl.merchant.z); merchM.root.rotation.set(0, lvl.merchant.rot, 0); merchM.root.visible = true;
      merchant = { m: merchM, x: lvl.merchant.x, z: lvl.merchant.z, rot: lvl.merchant.rot };
    } else if (merchM) merchM.root.visible = false;

    /* daylight through the cave mouth */
    const sp = lvl.props.find((x) => x.k === 'shaft');
    if (sp) {
      shaftPos = sp;
      shaftMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.8, 16, 28, 1, true), ED.makeShaft());
      shaftMesh.position.set(sp.x, 8, sp.z); shaftMesh.renderOrder = 8;
      shaftLight = new THREE.SpotLight(0xcfe0ff, 90, 24, 0.34, 0.75, 2);
      shaftLight.position.set(sp.x, 13, sp.z); shaftLight.target.position.set(sp.x, 0, sp.z);
      scene.add(shaftMesh, shaftLight, shaftLight.target);
    }

    /* the sealed descent */
    if (lvl.gate) makeGate(lvl.gate.x, lvl.gate.z, false);

    /* urns */
    const up = lvl.props.filter((x) => x.k === 'urn');
    if (up.length) {
      const g = M.urnGeo().clone();
      const wArr = new Float32Array(up.length * 3), kArr = new Float32Array(up.length * 3);
      urnMesh = new THREE.InstancedMesh(g, ED.makeLit({ detail: false }), up.length);
      urnMesh.castShadow = true; urnMesh.receiveShadow = true;
      up.forEach((q, i) => {
        const s = 0.9 + U.hash2(i, 3, 9) * 0.25, yaw = U.hash2(i, 5, 9) * TAU;
        MT.makeRotationY(yaw); MT.scale(V.set(s, s, s)); MT.setPosition(q.x, -0.01, q.z);
        urnMesh.setMatrixAt(i, MT);
        ED.sampleBake(lvl, q.x, 0.3, q.z, bakeOut);
        wArr[i * 3] = bakeOut.warm.r; wArr[i * 3 + 1] = bakeOut.warm.g; wArr[i * 3 + 2] = bakeOut.warm.b;
        kArr[i * 3] = bakeOut.cool.r; kArr[i * 3 + 1] = bakeOut.cool.g; kArr[i * 3 + 2] = bakeOut.cool.b;
        const solid = { x: q.x, z: q.z, r: 0.2 };
        urns.push({ x: q.x, z: q.z, i, alive: true, solid });
        dynSolids.push(solid);
      });
      g.setAttribute('aWarm', new THREE.InstancedBufferAttribute(wArr, 3));
      g.setAttribute('aCool', new THREE.InstancedBufferAttribute(kArr, 3));
      urnMesh.instanceMatrix.needsUpdate = true;
      scene.add(urnMesh);
    }

    /* chests, traps, loot, creatures */
    for (const q of lvl.props) {
      if (q.k === 'chest') {
        const m = M.chest(q.kind);
        m.root.position.set(q.x, 0, q.z); m.root.rotation.y = q.rot;
        scene.add(m.root); levelMats.push(m.mat);
        const solid = { x: q.x, z: q.z, r: 0.3 };
        chests.push({ x: q.x, z: q.z, kind: q.kind, open: false, t: 0, m, solid });
        dynSolids.push(solid); foeSolidsExtra.push(solid);
      } else if (q.k === 'spike') {
        const m = M.spikes();
        m.root.position.set(q.x, -0.62, q.z);
        scene.add(m.root); levelMats.push(m.mat);
        spikes.push({ x: q.x, z: q.z, state: 'idle', t: rnd() * 0.5, m });
      }
    }
    for (const pk of lvl.pickups) addPickup(pk.k, pk.x, pk.z, false);
    for (const en of lvl.enemies) addFoe(en.type, en.x, en.z);
    solidsAll = world.solids.concat(dynSolids);
    foeSolids = world.solids.concat(foeSolidsExtra);
    foeSolidsExtra = [];

    /* the adventurer arrives */
    p.x = lvl.start.x; p.z = lvl.start.z; p.vx = p.vz = 0;
    p.atkT = 0; p.dashT = 0; p.dashCd = 0; p.hurtT = 0; p.dead = false; p.hasKey = false; p.descT = 0; p.y = 0;
    p.dropT = G.arriveDrop ? 0.45 : 0;                 // arriving from above: fall the last stretch
    G.arriveDrop = false;
    p.wardUsed = false;                                // the Undying Wick is spent once per floor
    if (merchant) after(2.2, () => toast('The Wickwright', depth === 1 ? 'a pedlar camped by the way in — stand at his stall and press E' : 'already down here, of course. His lanterns are lit'));
    pm.root.visible = true; pm.root.scale.setScalar(1); pm.root.rotation.set(0, p.dir, 0);
    cam.look.set(p.x, 0.45, p.z);
    updateCamera(0.016, true);

    explored = new Uint8Array(W * lvl.h);
    mmBase.width = W; mmBase.height = lvl.h;
    mmImg = mmCtx.createImageData(W, lvl.h);
    const fc = U.hexToRgb(pal.floor), wc = U.hexToRgb(pal.wall);
    mmFloor = [fc[0] * 150, fc[1] * 150, fc[2] * 158]; mmWall = [wc[0] * 46, wc[1] * 46, wc[2] * 58];
    revealMap(true);
    $('depth').textContent = depthLabel();
    hudT = 0; renderUpgrades();
    G.buildMs = performance.now() - t0;
  }

  /* ---------- minimap: the cave is drawn as the lantern reveals it ---------- */
  function revealMap(all) {
    const W = lvl.w, H = lvl.h, p = G.player, tx = Math.floor(p.x), tz = Math.floor(p.z), R = 7;
    let dirty = false;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = tx + dx, z = tz + dz;
      if (x < 0 || z < 0 || x >= W || z >= H) continue;
      const i = z * W + x;
      if (explored[i]) continue;
      const cx = x + 0.5, cz = z + 0.5, d = Math.hypot(cx - p.x, cz - p.z);
      if (d > R || (d > 1.6 && !D.los(lvl, p.x, p.z, cx, cz))) continue;
      explored[i] = 1; dirty = true;
      const c = lvl.tiles[i] ? mmFloor : mmWall, o = i * 4;
      mmImg.data[o] = c[0]; mmImg.data[o + 1] = c[1]; mmImg.data[o + 2] = c[2]; mmImg.data[o + 3] = lvl.tiles[i] ? 255 : 235;
    }
    if (dirty || all) mmCtx.putImageData(mmImg, 0, 0);
  }
  function drawMinimap() {
    const c = mmShow, s = 160, k = s / lvl.w, p = G.player, t = G.time;
    c.clearRect(0, 0, s, s);
    c.imageSmoothingEnabled = false;
    c.drawImage(mmBase, 0, 0, s, s);
    const seen = (wx, wz) => explored[Math.floor(wz) * lvl.w + Math.floor(wx)] === 1;
    const pulse = 0.65 + 0.35 * Math.sin(t * 4);
    for (const ch of chests) if (!ch.open && seen(ch.x, ch.z)) { c.fillStyle = '#e8b86a'; c.fillRect(ch.x * k - 1.5, ch.z * k - 1.5, 3, 3); }
    if (lvl.gate && (p.hasKey || seen(lvl.gate.x, lvl.gate.z))) {
      c.save(); c.translate(lvl.gate.x * k, lvl.gate.z * k); c.rotate(Math.PI / 4);
      c.fillStyle = p.hasKey ? `rgba(111,224,208,${pulse})` : '#b48cff'; c.fillRect(-3, -3, 6, 6); c.restore();
    }
    if (lvl.wardenPos && !p.hasKey) {
      c.fillStyle = `rgba(255,120,60,${pulse})`;
      c.beginPath(); c.arc(lvl.wardenPos.x * k, lvl.wardenPos.z * k, 3.4, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,120,60,.5)'; c.lineWidth = 1; c.beginPath(); c.arc(lvl.wardenPos.x * k, lvl.wardenPos.z * k, 5.5 + Math.sin(t * 4) * 1.5, 0, TAU); c.stroke();
    }
    if (lvl.bossPos && bossSeen) { c.fillStyle = `rgba(180,140,255,${pulse})`; c.beginPath(); c.arc(lvl.bossPos.x * k, lvl.bossPos.z * k, 3.6, 0, TAU); c.fill(); }
    if (p.up.sight) {                                   // Sight Stone: every living thing on the floor
      c.fillStyle = 'rgba(255,150,90,.8)';
      for (const e of enemies) if (!e.dead && e.type !== 'king') { c.beginPath(); c.arc(e.x * k, e.z * k, 1.5, 0, TAU); c.fill(); }
    }
    if (merchant && seen(merchant.x, merchant.z)) {     // the Wickwright's stall
      c.fillStyle = '#e8b86a'; c.fillRect(merchant.x * k - 2, merchant.z * k - 2, 4, 4);
      c.strokeStyle = `rgba(232,184,106,${0.35 + 0.35 * Math.sin(t * 3)})`; c.lineWidth = 1; c.strokeRect(merchant.x * k - 4, merchant.z * k - 4, 8, 8);
    }
    /* you */
    c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(p.x * k, p.z * k);
    c.lineTo(p.x * k + Math.sin(p.dir) * 5.5, p.z * k + Math.cos(p.dir) * 5.5); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x * k, p.z * k, 2.6, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 1; c.stroke();
  }

  /* ================================================================
     Run & state
     ================================================================ */
  function newPlayer() {
    G.player = {
      x: 0, z: 0, y: 0, vx: 0, vz: 0, dir: Math.PI, hp: 6, maxHp: 6, gold: 0, gems: 0, potions: 1, maxPotions: 2, hasKey: false,
      speed: 4.7, dmg: 1, lightR: 1, up: {},
      dashMax: DASH_CD, killN: 0, wardUsed: false, dashId: 0,
      atkT: 0, atkDur: 0.24, atkHit: false, combo: 0, comboN: 0, comboT: 0, twist: 0,
      dashT: 0, dashCd: 0, dashX: 0, dashZ: 0, hurtT: 0, slowT: 0,
      dead: false, deadT: 0, walkT: 0, stepT: 0, dropT: 0, descT: 0
    };
    return G.player;
  }
  function showTitle() {
    G.state = 'title';
    try {
      const b = JSON.parse(localStorage.getItem('emberdeep-best') || 'null');
      if (b) $('best').textContent = `Deepest descent ${ED.roman(b.depth)}  ·  richest haul ${b.gold} gold`;
    } catch (e) { /* storage unavailable: nothing to show */ }
  }
  function startPlay(silent) {
    if (G.state !== 'title') return;
    if (!silent) A.start();
    $('start').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('hint').classList.remove('faded'); hintT = 0;
    G.state = 'play'; G.stats.t0 = G.time;
  }
  function newRun() {
    G.seed = (rnd() * 2147483647) | 0;
    G.victory = false; G.hitstop = 0; G.shake = 0;
    G.stats = { kills: 0, gold: 0, gems: 0, t0: G.time };
    newPlayer();
    lastHearts = '';
    G.state = 'play';
    $('hud').classList.remove('hidden');            // the end screen hid it; a new run gets it back
    $('hint').classList.remove('faded'); hintT = 0;
    loadDepth(1);
  }
  function showEnd(win) {
    G.state = 'end';
    $('hud').classList.add('hidden');           // the veil carries the screen: no HUD showing through
    const s = G.stats, p = G.player, secs = Math.floor(G.time - s.t0);
    $('end-title').textContent = win ? 'The Hollow King Falls' : 'The Dark Takes You';
    $('end-title').className = win ? 'glory' : 'doom';
    $('end-sub').textContent = win
      ? 'The embers go dark and the mountain is quiet. Below the empty throne, the shaft goes deeper still.'
      : `Your lantern went out on Depth ${ED.roman(G.depth)}. The cave keeps what it is given.`;
    $('end-stats').innerHTML =
      `<div><b>${ED.roman(G.depth)}</b><span>depth</span></div><div><b>${p.gold}</b><span>gold</span></div>` +
      `<div><b>${s.kills}</b><span>slain</span></div><div><b>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</b><span>time</span></div>`;
    $('btn-more').classList.toggle('hidden-btn', !win);
    $('end').classList.add('on');
    if (!win) { try { localStorage.setItem('emberdeep-best', JSON.stringify({ depth: G.depth, gold: p.gold })); } catch (e) { /* ignore */ } }
  }
  function after(sec, fn) { timers.push({ t: sec, fn }); }
  function runTimers(dt) {
    /* collect first: a due callback may load the next floor, which replaces `timers` */
    const due = [];
    for (let i = timers.length - 1; i >= 0; i--) {
      timers[i].t -= dt;
      if (timers[i].t <= 0) { due.push(timers[i].fn); timers.splice(i, 1); }
    }
    for (const fn of due) fn();
  }
  function hazardAt(x, z) {
    const h = lvl.hazards;
    for (let i = 0; i < h.length; i++) if (Math.hypot(h[i].x - x, h[i].z - z) < h[i].r) return h[i].kind;
    return null;
  }

  /* ================================================================
     The adventurer
     ================================================================ */
  function updatePlayer(dt) {
    const p = G.player;
    if (p.dead) {
      p.deadT += dt;
      p.vx *= Math.exp(-6 * dt); p.vz *= Math.exp(-6 * dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      pm.root.rotation.x = Math.min(1.52, p.deadT * 3.4);
      animatePlayer(dt, true);
      return;
    }
    if (G.state === 'descend') { animatePlayer(dt, false); return; }
    p.atkT -= dt; p.comboT -= dt; p.dashCd -= dt; p.hurtT -= dt; p.slowT -= dt;
    if (p.atkT > 0 && !p.atkHit && p.atkT <= p.atkDur * 0.72) doHit(p.comboN === 2);

    /* falling in from the floor above */
    if (p.dropT > 0) {
      p.dropT -= dt;
      p.y = 2.4 * Math.pow(Math.max(0, p.dropT / 0.45), 2);
      if (rnd() < dt * 30) puff(p.x, p.z, 1, [0.5, 0.48, 0.42], 0.1, p.y);
      if (p.dropT <= 0) { p.y = 0; puff(p.x, p.z, 10, [0.55, 0.52, 0.45], 0.16); A.land(); G.shake = Math.max(G.shake, 0.25); }
      animatePlayer(dt, false);
      return;
    }
    p.y = 0;

    const inp = moveInput(), aimMouse = G.time - mouse.lastMove < 2.5;
    if (wantAttack) { wantAttack = false; tryAttack(inp, aimMouse); }
    if (wantDash) { wantDash = false; tryDash(inp); }
    if (wantPotion) { wantPotion = false; drinkPotion(); }
    if (p.atkT <= 0 && p.dashT <= 0) {
      if (aimMouse) p.dir = U.dampAngle(p.dir, Math.atan2(mouse.wx - p.x, mouse.wz - p.z), 18, dt);
      else if (inp) p.dir = U.dampAngle(p.dir, Math.atan2(inp[0], inp[1]), 14, dt);
    }
    const haz = hazardAt(p.x, p.z);
    const speed = p.speed * (p.slowT > 0 ? 0.62 : 1) * (p.atkT > 0 ? 0.42 : 1) * (haz === 'water' ? 0.9 : 1);
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = p.dashX * DASH_SPEED; p.vz = p.dashZ * DASH_SPEED;
      if (p.up.cinder) cinderTrail(dt);              // Cinder Trail: the dash scorches whatever it passes
      if (rnd() < dt * 50) glow.emit({ x: p.x, y: 0.25, z: p.z, vx: rnd() - 0.5, vy: 0.3, vz: rnd() - 0.5, life: 0.3, size: 0.1, sizeEnd: 0.01, r: 0.6, g: 1, b: 0.9, alpha: 0.5 });
      if (rnd() < dt * 40) puff(p.x, p.z, 1, [0.5, 0.48, 0.42], 0.12);
    } else if (inp) {
      p.vx = U.damp(p.vx, inp[0] * speed, 15, dt); p.vz = U.damp(p.vz, inp[1] * speed, 15, dt);
    } else {
      p.vx = U.damp(p.vx, 0, 18, dt); p.vz = U.damp(p.vz, 0, 18, dt);
    }
    /* move in short steps: a dash covers most of a tile in one frame on a slow machine, and a
       single step that long would jump the player's centre straight over a wall */
    const mvx = p.vx * dt, mvz = p.vz * dt, steps = Math.min(10, Math.max(1, Math.ceil(Math.hypot(mvx, mvz) / (PLAYER_R * 0.4))));
    for (let i = 0; i < steps; i++) {
      p.x += mvx / steps; p.z += mvz / steps;
      [p.x, p.z] = D.collideCircle(lvl, p.x, p.z, PLAYER_R);
    }
    [p.x, p.z] = D.collideProps(p.x, p.z, 0.24, solidsAll);

    const sp = Math.hypot(p.vx, p.vz);
    if (sp > 1.2 && p.dashT <= 0) {
      p.stepT -= dt * (sp / 4.7);
      if (p.stepT <= 0) { p.stepT = 0.31; A.step(haz === 'water'); if (haz === 'water') ring(p.x, p.z, [0.5, 0.8, 0.9], 0.5, 0.5, 0.03); }
    }
    if (haz === 'lava') {
      lavaT -= dt;
      if (lavaT <= 0) { lavaT = 0.12; A.sizzle(); burst(p.x, 0.1, p.z, 4, [1, 0.5, 0.1], 2.5, 0.08, 0.5, 2); hurtPlayer(1, p.x + rnd() - 0.5, p.z + rnd() - 0.5); }
    }
    animatePlayer(dt, false);
  }

  function animatePlayer(dt, dead) {
    const p = G.player, sp = Math.hypot(p.vx, p.vz), dashing = p.dashT > 0, t = S.uTime.value;
    let bob = 0, lean = 0, armSwing = 0;
    const D8 = (o, k, v) => { o[k] = U.damp(o[k], v, 12, dt); };
    if (dead) { bob = 0; }
    else if (dashing) {                               // stretched out low, knees trailing, cape flat behind
      D8(pm.legL.rotation, 'x', -0.9); D8(pm.legR.rotation, 'x', 0.55); D8(pm.kneeL.rotation, 'x', 0.5); D8(pm.kneeR.rotation, 'x', 0.9);
      D8(pm.armLan.rotation, 'x', -1.3); D8(pm.armLan.rotation, 'y', 0);
      D8(pm.armSword.rotation, 'x', -0.2); D8(pm.armSword.rotation, 'y', 0.9); lean = 0.55;
    } else if (sp > 0.6) {                            // a stride: each knee folds as that leg swings forward
      p.walkT += dt * (4 + sp * 1.7);
      const s = Math.sin(p.walkT), c = Math.cos(p.walkT), w = Math.min(1, sp / 4.2);
      pm.legL.rotation.x = s * 0.72 * w; pm.legR.rotation.x = -s * 0.72 * w;
      pm.kneeL.rotation.x = Math.max(0, -c) * 0.95 * w; pm.kneeR.rotation.x = Math.max(0, c) * 0.95 * w;
      armSwing = s * 0.3 * w;
      bob = Math.abs(c) * 0.035 * w; lean = 0.13 * w;
    } else {
      D8(pm.legL.rotation, 'x', 0); D8(pm.legR.rotation, 'x', 0); D8(pm.kneeL.rotation, 'x', 0.05); D8(pm.kneeR.rotation, 'x', 0.05);
      bob = Math.sin(t * 2.2) * 0.008;
    }
    if (!dashing && p.atkT <= 0) { D8(pm.armLan.rotation, 'x', -0.2 - armSwing + Math.sin(t * 2.2) * 0.03); D8(pm.armLan.rotation, 'y', 0); }
    if (p.atkT > 0) {
      const k = 1 - p.atkT / p.atkDur, heavy = p.comboN === 2, side = p.comboN === 1 ? -1 : 1;
      const e = 1 - Math.pow(1 - Math.min(1, k / 0.75), 3);
      if (heavy) { pm.armSword.rotation.y = 0; pm.armSword.rotation.x = -2.7 + 2.35 * e; p.twist = 0.15 - 0.3 * e; }
      else { pm.armSword.rotation.y = side * (1.6 - 3.2 * e); pm.armSword.rotation.x = -1.35 + 0.2 * Math.sin(e * Math.PI); p.twist = side * (0.45 - 0.9 * e); }
      pm.trailPivot.rotation.y = (heavy ? 0 : side * (1.0 - 2.0 * e)) - p.twist;
      pm.trail.material.opacity = Math.sin(Math.min(1, k / 0.62) * Math.PI) * (heavy ? 1.1 : 0.8);
    } else {
      D8(pm.armSword.rotation, 'y', 0); if (!dashing) D8(pm.armSword.rotation, 'x', -0.5);
      p.twist = U.damp(p.twist, 0, 12, dt);
      pm.trail.material.opacity = U.damp(pm.trail.material.opacity, 0, 22, dt);
    }
    pm.lantern.rotation.x = U.damp(pm.lantern.rotation.x, dashing ? -0.55 : -sp * 0.05, 8, dt);
    pm.lantern.rotation.z = Math.sin(p.walkT * 0.5) * 0.14 * Math.min(1, sp / 4);
    pm.root.position.set(p.x, p.y + bob, p.z);
    pm.root.rotation.y = p.dir + p.twist;
    pm.root.rotation.x = U.damp(pm.root.rotation.x, lean, 12, dt);
    /* the rest of the rig follows: hips bob, torso leans, head keeps its aim, cape trails */
    pm.hips.position.y = 0.71 + bob;
    pm.torso.rotation.x = U.damp(pm.torso.rotation.x, lean * 0.45 + Math.sin(t * 2.2) * 0.012 + (sp > 0.6 ? Math.sin(p.walkT * 2) * 0.02 : 0), 8, dt);
    pm.head.rotation.x = -lean * 0.5; pm.head.rotation.y = U.damp(pm.head.rotation.y, -p.twist * 0.6, 14, dt);
    pm.cape.rotation.x = U.damp(pm.cape.rotation.x, 0.1 + Math.min(0.5, sp * 0.055) + (dashing ? 0.75 : 0) + Math.abs(p.twist) * 0.4, 5, dt);
    pm.cape.rotation.z = Math.sin(p.walkT * 0.5) * 0.07 * Math.min(1, sp / 4);
    /* blink while you cannot be hit */
    pm.root.visible = p.dead || !(p.hurtT > 0 && Math.floor(G.time * 16) % 2 === 0);
    ED.sampleBake(lvl, p.x, 0.6, p.z, bakeOut);
    pm.mat.userData.uWarm.value.copy(bakeOut.warm); pm.mat.userData.uCool.value.copy(bakeOut.cool);
  }

  function tryAttack(inp, aimMouse) {
    const p = G.player;
    if (p.atkT > 0 || p.dashT > 0 || G.state !== 'play' || p.dropT > 0) return;
    if (p.comboT <= 0) p.combo = 0;
    p.comboN = p.combo; p.combo = (p.combo + 1) % 3;
    const heavy = p.comboN === 2;
    p.atkDur = heavy ? 0.34 : 0.24; p.atkT = p.atkDur; p.atkHit = false; p.comboT = p.atkDur + 0.34;
    if (aimMouse) p.dir = Math.atan2(mouse.wx - p.x, mouse.wz - p.z);
    else if (inp) p.dir = Math.atan2(inp[0], inp[1]);
    p.vx *= 0.4; p.vz *= 0.4;
    A.swing(heavy ? 0.7 : 1 + p.comboN * 0.12);
  }
  function doHit(heavy) {
    const p = G.player;
    p.atkHit = true;
    const range = heavy ? 1.8 : 1.45, arc = heavy ? 1.8 : 1.2, dmg = p.dmg + (heavy ? 1 : 0);
    let any = false;
    for (const e of enemies.slice()) {                 // slice: slimes split on death and add new foes mid-loop
      if (e.dead || e.state === 'dormant') continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > range + e.r) continue;
      if (d > 0.6 && Math.abs(U.wrapPi(Math.atan2(dx, dz) - p.dir)) > arc) continue;
      hurtFoe(e, dmg, dx / (d || 1), dz / (d || 1), heavy ? 8 : 4.5);
      any = true;
    }
    for (const u of urns) {
      if (!u.alive) continue;
      const dx = u.x - p.x, dz = u.z - p.z, d = Math.hypot(dx, dz);
      if (d < range + 0.15 && (d < 0.6 || Math.abs(U.wrapPi(Math.atan2(dx, dz) - p.dir)) < arc + 0.25)) breakUrn(u);
    }
    if (heavy && p.up.echo) launchWave();            // Echo Strike: the heavy swing looses a crescent
    if (any) { G.hitstop = heavy ? 0.085 : 0.045; G.shake = Math.max(G.shake, heavy ? 0.32 : 0.15); }
  }
  function tryDash(inp) {
    const p = G.player;
    if (p.dashCd > 0 || p.dashT > 0 || G.state !== 'play' || p.dropT > 0) return;
    let dx, dz;
    if (inp) { dx = inp[0]; dz = inp[1]; } else { dx = Math.sin(p.dir); dz = Math.cos(p.dir); }
    p.dashT = DASH_TIME; p.dashCd = p.dashMax; p.dashX = dx; p.dashZ = dz; p.dashId++;
    p.dir = Math.atan2(dx, dz); p.atkT = 0; p.comboT = 0;
    A.dash();
    puff(p.x, p.z, 7, [0.5, 0.48, 0.42], 0.16);
  }
  function drinkPotion() {
    const p = G.player;
    if (G.state !== 'play' || p.dead) return;
    if (p.potions <= 0 || p.hp >= p.maxHp) { A.nope(); return; }
    p.potions--; p.hp = Math.min(p.maxHp, p.hp + 4);
    if (p.up.draught) fireNova();                    // Ember Draught: the tonic goes up in a ring of fire
    A.potion();
    burst(p.x, 0.6, p.z, 16, [1, 0.25, 0.3], 2.2, 0.1, 0.7, 2);
    ring(p.x, p.z, [1, 0.3, 0.35], 1.3, 0.5);
  }
  let hurtFlashT = null;
  function hurtPlayer(amount, sx, sz) {
    const p = G.player;
    if (p.dead || p.hurtT > 0 || p.dashT > 0 || G.state !== 'play' || p.dropT > 0) return false;
    if (p.up.ward && amount >= 2) amount = 1;                            // Warded Lining
    if (p.up.undying && !p.wardUsed && p.hp - amount <= 0) {             // the Undying Wick burns in your place, once a floor
      p.wardUsed = true; amount = Math.max(0, p.hp - 2);
      flash(p.x, 1.2, p.z, [1, 0.7, 0.2], 110, 0.9); ring(p.x, p.z, [1, 0.7, 0.2], 3.4, 0.8); G.shake = Math.max(G.shake, 0.9);
      burst(p.x, 0.6, p.z, 40, [1, 0.7, 0.2], 6, 0.14, 0.8, 3);
      for (const e of enemies.slice()) {
        if (e.dead) continue;
        const ex = e.x - p.x, ez = e.z - p.z, ed = Math.hypot(ex, ez);
        if (ed < 4) hurtFoe(e, 3, ex / (ed || 1), ez / (ed || 1), 14);
      }
      toast('The Undying Wick', 'it burns once in your place — and is spent for this floor');
    }
    p.hp -= amount; p.hurtT = 1.0;
    const dx = p.x - sx, dz = p.z - sz, d = Math.hypot(dx, dz) || 1;
    p.vx += (dx / d) * 7.5; p.vz += (dz / d) * 7.5;
    G.shake = Math.max(G.shake, 0.55);
    burst(p.x, 0.55, p.z, 9, [1, 0.2, 0.2], 3, 0.1, 0.5);
    A.hurt();
    const h = $('hurt');
    h.classList.add('on');
    clearTimeout(hurtFlashT);
    hurtFlashT = setTimeout(() => h.classList.remove('on'), 70);
    if (p.hp <= 0) die();
    return true;
  }
  function die() {
    const p = G.player;
    p.dead = true; p.deadT = 0; p.hp = 0;
    G.state = 'dead'; G.shake = 1;
    A.boss = false;
    burst(p.x, 0.5, p.z, 30, [1, 0.6, 0.2], 3.5, 0.14, 1.1);
    after(2.1, () => showEnd(false));
  }
  function startDescend() {
    const p = G.player;
    if (!gate) return;
    G.state = 'descend'; p.descT = 0.0001; p.dashT = 0; p.atkT = 0;
    descendAt = { x: gate.x, z: gate.z };
    A.descend();
    const next = G.depth + 1;
    after(0.75, () => {
      $('fade-title').textContent = `Depth ${ED.roman(next)}`;
      $('fade-sub').textContent = ED.palettes[(next - 1) % 5].name;
      $('fade').classList.add('text'); $('fade').classList.remove('clear');
    });
    after(1.75, () => {
      G.arriveDrop = true; loadDepth(next);          // loading clears the timers, so the last step is queued on the new floor
      after(0.95, () => { $('fade').classList.add('clear'); $('fade').classList.remove('text'); G.state = 'play'; });
    });
  }

  /* ================================================================
     Creatures
     ================================================================ */
  function addFoe(type, x, z, scale) {
    const def = FOES[type];
    scale = scale || def.scale;
    const tier = 1 + 0.16 * Math.max(0, Math.min(G.depth, 5) - 1) + (G.depth > 5 ? 0.07 * (G.depth - 5) : 0);
    const m = M[type]();
    const e = {
      type, def, m, x, z, y: 0, r: def.radius * scale, scale, state: type === 'king' ? 'dormant' : 'idle',
      t: rnd() * 1.2, cd: 0.7 + rnd(), dir: rnd() * TAU, homeX: x, homeZ: z, tx: x, tz: z,
      hitT: 0, kx: 0, kz: 0, dead: false, deathT: 0, awake: false, burn: 0, burnT: 0, phase: rnd() * TAU,
      aggroT: 0, side: 1, sx: x, sz: z, jx: 0, jz: 0, jd: 0, jumpDur: 0.4, landT: 0, chargeCd: 4, cx: 0, cz: 0, did: false, ph2: false
    };
    e.hp = e.maxHp = Math.round(def.hp * (def.elite ? 1 + 0.12 * Math.floor(G.depth / 5) : tier));
    if (scale !== 1) { if (m.inner) m.inner.scale.setScalar(scale); else m.root.scale.setScalar(scale); }
    if (m.inner) m.inner.rotation.order = 'YXZ';
    m.root.position.set(x, 0, z);
    m.root.visible = false;
    scene.add(m.root);
    enemies.push(e);
    if (type === 'king' || type === 'warden') bossRef = e;
    return e;
  }
  /* which way to walk to reach the player: straight at them, or downhill on the flow field */
  function steer(e, dx, dz, dist) {
    const p = G.player;
    if (dist < 5 || dist < 0.01 || !flow || D.los(lvl, e.x, e.z, p.x, p.z)) return [dx / dist, dz / dist];
    const W = lvl.w, tx = Math.floor(e.x), tz = Math.floor(e.z);
    let best = -1, bx = tx, bz = tz;
    const here = flow[tx + tz * W];
    if (here >= 0) best = here;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      if (!ox && !oz) continue;
      const x = tx + ox, z = tz + oz;
      if (!D.isWalkable(lvl, x, z)) continue;
      if (ox && oz && (!D.isWalkable(lvl, x, tz) || !D.isWalkable(lvl, tx, z))) continue;   // never cut corners
      const f = flow[x + z * W];
      if (f >= 0 && (best < 0 || f < best)) { best = f; bx = x; bz = z; }
    }
    const gx = bx + 0.5 - e.x, gz = bz + 0.5 - e.z, gl = Math.hypot(gx, gz) || 1;
    return [gx / gl, gz / gl];
  }
  function stepFoe(e, ux, uz, speed, dt) {
    e.x += ux * speed * dt; e.z += uz * speed * dt;
    if (speed > 0.05) e.dir = U.dampAngle(e.dir, Math.atan2(ux, uz), 12, dt);
  }
  const face = (e, dx, dz, dt, k) => { e.dir = U.dampAngle(e.dir, Math.atan2(dx, dz), k || 11, dt); };
  const seePlayer = (e) => D.los(lvl, e.x, e.z, G.player.x, G.player.z);

  function updateEnemies(dt) {
    const p = G.player;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead) {
        e.deathT -= dt;
        const s = e.scale * Math.max(0, e.deathT / 0.35);
        if (e.m.inner) e.m.inner.scale.setScalar(s); else e.m.root.scale.setScalar(s);
        e.m.root.rotation.y += dt * 16;
        if (e.deathT <= 0) { scene.remove(e.m.root); e.m.mat.dispose(); enemies.splice(i, 1); }
        continue;
      }
      const dx = p.x - e.x, dz = p.z - e.z, dist = Math.hypot(dx, dz);
      if (!e.awake) {
        if (dist < 15) e.awake = true;
        else { e.m.root.visible = dist < 26; continue; }
      }
      e.m.root.visible = true;
      if (e.type !== 'king' && dist > 30) { e.awake = false; continue; }
      if (e.burn > 0) {                                     // struck by the Ember Charm
        e.burn -= dt; e.burnT -= dt;
        if (rnd() < dt * 14) glow.emit({ x: e.x + (rnd() - 0.5) * e.r * 1.6, y: 0.25 + rnd() * 0.5, z: e.z + (rnd() - 0.5) * e.r * 1.6, vy: 0.7, life: 0.5, size: 0.07, sizeEnd: 0.01, r: 1, g: 0.45, b: 0.08, alpha: 0.85 });
        if (e.burnT <= 0) { e.burnT = 0.5; e.hp -= 0.5; e.hitT = 0.08; if (e.hp <= 0) { killFoe(e); continue; } }
      }
      e.x += e.kx * dt; e.z += e.kz * dt;
      const kd = Math.exp(-9 * dt); e.kx *= kd; e.kz *= kd;
      if (e.hitT > 0) { e.hitT -= dt; e.m.mat.userData.uFlash.value = Math.max(0, e.hitT / 0.12); }
      /* baked light first: the AI adds its own telegraph glows (charging spider, Warden windup, King cast) on top */
      ED.sampleBake(lvl, e.x, 0.6, e.z, bakeOut);
      e.m.mat.userData.uWarm.value.copy(bakeOut.warm); e.m.mat.userData.uCool.value.copy(bakeOut.cool);
      switch (e.type) {
        case 'bat': aiBat(e, dx, dz, dist, dt); break;
        case 'slime': aiSlime(e, dx, dz, dist, dt); break;
        case 'spider': aiSpider(e, dx, dz, dist, dt); break;
        case 'golem': aiGolem(e, dx, dz, dist, dt, false); break;
        case 'warden': aiGolem(e, dx, dz, dist, dt, true); break;
        default: aiKing(e, dx, dz, dist, dt);
      }
      if (e.dead) continue;
      if (e.type !== 'king' && e.state !== 'charge') { const c = D.collideCircle(lvl, e.x, e.z, e.r); e.x = c[0]; e.z = c[1]; }
      const c = D.collideProps(e.x, e.z, e.r * 0.8, foeSolids);
      e.x = c[0]; e.z = c[1];
      e.m.root.position.x = e.x; e.m.root.position.z = e.z;
    }
    /* keep the pack from collapsing into one creature */
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (a.dead || !a.awake) continue;
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        if (b.dead || !b.awake) continue;
        const dx = b.x - a.x, dz = b.z - a.z, rr = a.r + b.r, d = Math.hypot(dx, dz);
        if (d >= rr || d < 1e-4) continue;
        const push = (rr - d) / 2 / d;
        if (a.type !== 'king') { a.x -= dx * push; a.z -= dz * push; }
        if (b.type !== 'king') { b.x += dx * push; b.z += dz * push; }
      }
    }
  }

  function aiBat(e, dx, dz, dist, dt) {
    const t = G.time, m = e.m;
    e.t -= dt; e.cd -= dt;
    if (e.state !== 'chase') { if (dist < e.def.aggro && (dist < 3.2 || seePlayer(e))) e.state = 'chase'; }
    else if (dist > 13) e.state = 'idle';
    if (e.state === 'chase') {
      const s = steer(e, dx, dz, dist), w = Math.sin(t * 7 + e.phase) * 0.85;
      stepFoe(e, s[0] - s[1] * w, s[1] + s[0] * w, e.def.speed, dt);
      if (dist < e.r + PLAYER_R + 0.1 && e.cd <= 0) { if (hurtPlayer(1, e.x, e.z)) e.cd = 1.3; else e.cd = 0.4; }
    } else {
      if (e.t <= 0) { e.t = 0.9 + rnd() * 1.6; const a = rnd() * TAU, rr = rnd() * 2.2; e.tx = e.homeX + Math.cos(a) * rr; e.tz = e.homeZ + Math.sin(a) * rr; }
      const gx = e.tx - e.x, gz = e.tz - e.z, gl = Math.hypot(gx, gz);
      if (gl > 0.2) stepFoe(e, gx / gl, gz / gl, 1.5, dt);
    }
    m.inner.position.y = 0.85 + Math.sin(t * 5 + e.phase) * 0.1;
    m.root.rotation.y = e.dir;
    m.inner.rotation.x = U.damp(m.inner.rotation.x, e.state === 'chase' ? 0.4 : 0.1, 6, dt);
    const flap = Math.sin(t * 19 + e.phase) * (e.state === 'chase' ? 0.8 : 0.55);
    m.wingL.rotation.z = flap; m.wingR.rotation.z = -flap;
  }

  function aiSlime(e, dx, dz, dist, dt) {
    const m = e.m;
    e.landT -= dt;
    if (e.state === 'rest') {
      e.t -= dt; e.y = 0;
      if (e.t <= 0) {
        const aggro = dist < e.def.aggro && (dist < 2.5 || seePlayer(e));
        if (aggro || rnd() < 0.45) {
          const a = aggro ? Math.atan2(dx, dz) + (rnd() - 0.5) * 0.5 : rnd() * TAU;
          e.jx = Math.sin(a); e.jz = Math.cos(a);
          e.jd = aggro ? U.clamp(dist - 0.3, 0.9, 2.4) : 0.8 + rnd() * 0.9;
          e.sx = e.x; e.sz = e.z; e.jumpDur = 0.2 + e.jd * 0.1;
          e.state = 'jump'; e.t = 0; e.dir = a;
        } else e.t = 0.4 + rnd() * 0.8;
      }
    } else {
      e.t += dt;
      const k = Math.min(1, e.t / e.jumpDur);
      const nx = e.sx + e.jx * e.jd * k, nz = e.sz + e.jz * e.jd * k;
      const cc = D.collideCircle(lvl, nx, nz, e.r), c = D.collideProps(cc[0], cc[1], e.r * 0.8, foeSolids);
      if (Math.hypot(c[0] - nx, c[1] - nz) > 0.06) { e.sx = e.x; e.sz = e.z; e.jd = 0; }
      else { e.x = c[0]; e.z = c[1]; }
      e.y = 2.5 * e.scale * k * (1 - k);
      if (k < 0.85 && e.y < 0.5 && dist < e.r + PLAYER_R) hurtPlayer(1, e.x, e.z);
      if (k >= 1) { e.state = 'rest'; e.t = (dist < e.def.aggro ? 0.28 : 0.9) + rnd() * 0.4; e.landT = 0.26; puff(e.x, e.z, 4, [0.3, 0.55, 0.38], 0.16); if (dist < 7) A.land(); }
    }
    m.root.rotation.y = e.dir;
    let sx = 1, sy = 1;
    if (e.state === 'jump') { const q = Math.sin((e.t / e.jumpDur) * Math.PI); sx = 1 - 0.2 * q; sy = 1 + 0.42 * q; }
    else if (e.landT > 0) { const q = e.landT / 0.26; sx = 1 + 0.3 * q; sy = 1 - 0.36 * q; }
    else { sy = 1 + Math.sin(S.uTime.value * 3.2 + e.phase) * 0.035; sx = 1 - (sy - 1) * 0.6; }
    m.body.scale.set(sx, sy, sx);
    m.root.position.y = e.y;
  }

  function aiSpider(e, dx, dz, dist, dt) {
    const m = e.m, t = G.time;
    e.t -= dt; e.cd -= dt;
    const seen = dist < e.def.aggro && seePlayer(e);
    e.aggroT = seen ? 3 : e.aggroT - dt;
    let moving = 0;
    if (e.state === 'aim') {
      face(e, dx, dz, dt, 15);
      m.mat.userData.uCool.value.r += 0.5; m.mat.userData.uCool.value.g += 0.9; m.mat.userData.uCool.value.b += 0.9;   // the crystal on its back charges up
      if (e.t <= 0) { shoot(e, Math.atan2(dx, dz), false); e.state = 'combat'; e.cd = 2.0 + rnd() * 0.9; }
    } else if (e.aggroT > 0) {
      if (e.t <= 0) { e.t = 0.8 + rnd() * 1.2; e.side = rnd() < 0.5 ? -1 : 1; }
      const s = steer(e, dx, dz, dist);
      let mx, mz;
      if (dist < 3.4) { mx = -s[0]; mz = -s[1]; }
      else if (dist > 7.5) { mx = s[0]; mz = s[1]; }
      else { mx = -s[1] * e.side; mz = s[0] * e.side; }
      const gl = Math.hypot(mx, mz) || 1;
      stepFoe(e, mx / gl, mz / gl, e.def.speed, dt);
      face(e, dx, dz, dt, 13);
      moving = 1;
      if (e.cd <= 0 && dist < 9.5 && seen) { e.state = 'aim'; e.t = 0.5; A.charge(); }
    } else {
      if (e.t <= 0) { e.t = 0.7 + rnd() * 1.4; const a = rnd() * TAU, rr = rnd() * 2; e.tx = e.homeX + Math.cos(a) * rr; e.tz = e.homeZ + Math.sin(a) * rr; }
      const gx = e.tx - e.x, gz = e.tz - e.z, gl = Math.hypot(gx, gz);
      if (gl > 0.15) { stepFoe(e, gx / gl, gz / gl, 1.1, dt); moving = 0.5; }
    }
    m.root.rotation.y = e.dir;
    const sc = Math.sin(t * 24 + e.phase) * 0.13 * moving;
    m.legL.rotation.x = sc; m.legR.rotation.x = -sc;
  }

  function aiGolem(e, dx, dz, dist, dt, elite) {
    const m = e.m, t = G.time;
    e.t -= dt; e.cd -= dt; e.chargeCd -= dt;
    if (elite && !e.did && e.hp <= e.maxHp * 0.5) { e.did = true; e.state = 'summon'; e.t = 0.9; A.roar(); toast('The Warden calls the dark'); }
    let ax = 0, az = 0, lean = 0;
    switch (e.state) {
      case 'idle':
        if (dist < e.def.aggro && seePlayer(e)) e.state = 'walk';
        ax = Math.sin(t * 1.5 + e.phase) * 0.05; break;
      case 'walk':
        if (dist > (elite ? 19 : 14) || (!elite && dist > 7 && !seePlayer(e))) { e.state = 'idle'; break; }
        if (elite && e.chargeCd <= 0 && dist > 3.2 && dist < 9.5 && seePlayer(e)) { e.state = 'telegraph'; e.t = 0.62; A.charge(); break; }
        if (dist < 2.0 + e.r) { e.state = 'windup'; e.t = elite ? 0.6 : 0.74; break; }
        { const s = steer(e, dx, dz, dist); stepFoe(e, s[0], s[1], e.def.speed, dt); }
        ax = Math.sin(t * 6.5) * 0.3; az = -ax;
        m.inner.rotation.z = Math.sin(t * 6.5) * 0.05;
        m.inner.position.y = Math.abs(Math.sin(t * 6.5)) * 0.04;
        break;
      case 'telegraph':                                     // the Warden is about to charge
        face(e, dx, dz, dt, 9);
        ax = -0.9; az = -0.9; lean = -0.12;
        m.inner.position.x = Math.sin(t * 60) * 0.03;
        m.mat.userData.uWarm.value.r += 1.0; m.mat.userData.uWarm.value.g += 0.4;
        if (e.t <= 0) { e.state = 'charge'; e.t = 0.55; e.cx = Math.sin(e.dir); e.cz = Math.cos(e.dir); A.dash(); }
        break;
      case 'charge': {
        const nx = e.x + e.cx * 13 * dt, nz = e.z + e.cz * 13 * dt;
        const c = D.collideCircle(lvl, nx, nz, e.r);
        const blocked = Math.hypot(c[0] - nx, c[1] - nz) > 0.02;
        e.x = c[0]; e.z = c[1];
        if (rnd() < dt * 40) puff(e.x, e.z, 1, [0.5, 0.45, 0.4], 0.2);
        if (dist < e.r + PLAYER_R + 0.2 && hurtPlayer(2, e.x - e.cx, e.z - e.cz)) { e.t = 0; G.shake = Math.max(G.shake, 0.7); }
        if (e.t <= 0 || blocked) {
          if (blocked) { G.shake = Math.max(G.shake, 0.7); A.slam(); puff(e.x + e.cx * 0.5, e.z + e.cz * 0.5, 14, [0.5, 0.45, 0.4], 0.24); }
          e.state = 'recover'; e.t = 0.7; e.chargeCd = 5.5;
        }
        lean = 0.3; ax = -0.6; az = -0.6;
        break;
      }
      case 'windup':                                        // arms up, about to slam
        face(e, dx, dz, dt, 6);
        ax = -2.3; az = -2.3; lean = -0.2;
        if (e.t <= 0) {
          e.state = 'recover'; e.t = elite ? 0.7 : 0.9;
          const rr = 2.3 + e.r;
          if (dist < rr) hurtPlayer(2, e.x, e.z);
          if (dist < rr + 0.4) G.shake = Math.max(G.shake, 0.6);
          ring(e.x, e.z, elite ? [1, 0.5, 0.15] : [0.8, 0.75, 0.6], rr + 0.5, 0.45);
          puff(e.x, e.z, elite ? 18 : 12, [0.5, 0.45, 0.38], 0.26);
          burst(e.x, 0.2, e.z, elite ? 14 : 8, elite ? [1, 0.45, 0.1] : [0.7, 0.65, 0.55], 4, 0.1, 0.5, 2);
          if (elite) flash(e.x, 0.8, e.z, [1, 0.5, 0.15], 45, 0.35);
          A.slam();
        }
        break;
      case 'summon':
        ax = -2.5; az = -2.5;
        if (e.t <= 0) {
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * TAU + rnd(), sx = e.x + Math.cos(a) * 1.7, sz = e.z + Math.sin(a) * 1.7;
            if (!D.isWalkable(lvl, Math.floor(sx), Math.floor(sz))) continue;
            const b = addFoe('bat', sx, sz);
            b.awake = true; b.state = 'chase';
            puff(sx, sz, 6, [0.3, 0.2, 0.4], 0.18); burst(sx, 0.5, sz, 6, [0.6, 0.3, 1], 2, 0.1, 0.5, 1.5);
          }
          e.state = 'recover'; e.t = 0.5;
        }
        break;
      default:                                              // recover
        ax = -0.15; az = -0.15; lean = 0.16;
        if (e.t <= 0) e.state = 'walk';
    }
    if (e.state !== 'telegraph') m.inner.position.x = U.damp(m.inner.position.x, 0, 14, dt);
    if (e.state !== 'walk') m.inner.rotation.z = U.damp(m.inner.rotation.z, 0, 10, dt);
    const k = 1 - Math.exp(-16 * dt);
    m.armL.rotation.x += (ax - m.armL.rotation.x) * k;
    m.armR.rotation.x += (az - m.armR.rotation.x) * k;
    m.inner.rotation.x += (lean - m.inner.rotation.x) * k;
    m.root.rotation.y = e.dir;
  }

  function aiKing(e, dx, dz, dist, dt) {
    const m = e.m, t = G.time, p = G.player, ph2 = e.ph2;
    e.t -= dt;
    if (e.state === 'dormant') {
      face(e, dx, dz, dt, 3);
      if (Math.hypot(p.x - lvl.arena.x, p.z - lvl.arena.z) < lvl.arena.r - 0.6) {
        e.state = 'rise'; e.t = 2.0; bossSeen = true;
        m.inner.position.y = -2.9;
        A.roar(); A.boss = true; G.shake = 0.9;
      }
      m.root.rotation.y = e.dir;
      return;
    }
    if (!e.ph2 && e.hp <= e.maxHp * 0.5) {                   // second phase
      e.ph2 = true; A.roar(); G.shake = 0.9; toast('The Hollow King is enraged');
      burst(e.x, 1.6, e.z, 50, [0.8, 0.5, 1.5], 7, 0.16, 0.9);
      ring(e.x, e.z, [0.8, 0.5, 1.5], 4, 0.7);
    }
    let al = -0.15, ar = -0.15;
    switch (e.state) {
      case 'rise':
        al = ar = -2.2;
        { const k = 1 - Math.max(0, e.t) / 2.0; m.inner.position.y = -2.9 * (1 - k) * (1 - k); }
        if (rnd() < dt * 30) puff(e.x + (rnd() - 0.5) * 1.2, e.z + (rnd() - 0.5) * 1.2, 1, [0.3, 0.25, 0.45], 0.22);
        if (e.t <= 0) { e.state = 'think'; e.t = 1.1; G.shake = Math.max(G.shake, 0.6); ring(e.x, e.z, [0.8, 0.5, 1.5], 3.4, 0.6); }
        break;
      case 'think':
        if (e.t <= 0) {
          let minions = 0;
          for (const o of enemies) if (!o.dead && o.summoned && Math.hypot(o.x - e.x, o.z - e.z) < 16) minions++;
          if (dist > 9.5) { e.state = 'blinkout'; e.t = 0.4; }
          else if (dist < 4.4 && rnd() < 0.5) { e.state = 'windup'; e.t = ph2 ? 0.5 : 0.66; A.charge(); }
          else if (minions < (ph2 ? 5 : 3) && rnd() < 0.3) { e.state = 'summon'; e.t = 0.9; A.charge(); }
          else { e.state = 'castwind'; e.t = ph2 ? 0.5 : 0.72; }
        }
        break;
      case 'blinkout':
        m.inner.scale.setScalar(Math.max(0.01, e.t / 0.4));
        burst(e.x, 1.2, e.z, 2, [0.8, 0.5, 1.5], 3, 0.12, 0.4);
        if (e.t <= 0) {
          const a = rnd() * TAU;
          let sx = p.x + Math.cos(a) * 5, sz = p.z + Math.sin(a) * 5;
          for (let k = 0; k < 12 && !D.isWalkable(lvl, Math.floor(sx), Math.floor(sz)); k++) { sx = p.x + Math.cos(a + k) * (5 - k * 0.3); sz = p.z + Math.sin(a + k) * (5 - k * 0.3); }
          e.x = sx; e.z = sz; e.state = 'blinkin'; e.t = 0.3;
          burst(sx, 1.2, sz, 20, [0.8, 0.5, 1.5], 4, 0.14, 0.5); ring(sx, sz, [0.8, 0.5, 1.5], 1.6, 0.4);
          A.blink();
        }
        break;
      case 'blinkin':
        m.inner.scale.setScalar(Math.max(0.01, 1 - e.t / 0.3));
        face(e, dx, dz, dt, 20);
        if (e.t <= 0) { m.inner.scale.setScalar(1); e.state = 'castwind'; e.t = ph2 ? 0.35 : 0.55; }
        break;
      case 'windup':                                        // slam
        face(e, dx, dz, dt, 8);
        al = ar = -2.5;
        m.mat.userData.uCool.value.r += 0.4; m.mat.userData.uCool.value.b += 0.8;
        if (e.t <= 0) {
          al = ar = 0.3;
          if (dist < 3.3) hurtPlayer(2, e.x, e.z);
          G.shake = Math.max(G.shake, 0.9);
          ring(e.x, e.z, [0.8, 0.5, 1.5], 3.9, 0.5);
          puff(e.x, e.z, 22, [0.3, 0.25, 0.45], 0.3);
          burst(e.x, 0.3, e.z, 22, [0.8, 0.5, 1.5], 5, 0.14, 0.6, 2);
          flash(e.x, 1, e.z, [0.7, 0.45, 1.3], 70, 0.4);
          A.slam();
          e.state = 'think'; e.t = ph2 ? 0.6 : 1.1;
        }
        break;
      case 'castwind':                                      // the staff comes up
        face(e, dx, dz, dt, 8);
        ar = -2.7;
        m.mat.userData.uCool.value.r += 0.3; m.mat.userData.uCool.value.b += 0.7;
        if (e.t <= 0) {
          ar = 0.2;
          const n = ph2 ? 14 : 10, off = rnd() * TAU;
          for (let k = 0; k < n; k++) shoot(e, off + (k / n) * TAU, true);
          flash(e.x, 1.6, e.z, [0.7, 0.45, 1.3], 60, 0.35);
          A.shot();
          if (ph2) after(0.28, () => { if (!e.dead) { const o2 = off + TAU / (2 * n); for (let k = 0; k < n; k++) shoot(e, o2 + (k / n) * TAU, true, 1.35); A.shot(); } });
          e.state = 'think'; e.t = ph2 ? 0.75 : 1.3;
        }
        break;
      case 'summon':
        al = ar = -2.6;
        if (e.t <= 0) {
          const kinds = ['bat', 'slime', 'spider'];
          for (let k = 0; k < (ph2 ? 3 : 2); k++) {
            const a = rnd() * TAU, sx = e.x + Math.cos(a) * 2.2, sz = e.z + Math.sin(a) * 2.2;
            if (!D.isWalkable(lvl, Math.floor(sx), Math.floor(sz))) continue;
            const o = addFoe(kinds[(rnd() * kinds.length) | 0], sx, sz);
            o.awake = true; o.summoned = true; o.homeX = e.x; o.homeZ = e.z;
            if (o.type === 'bat') o.state = 'chase';
            burst(sx, 0.5, sz, 10, [0.8, 0.5, 1.5], 3, 0.12, 0.5, 1.5); puff(sx, sz, 5, [0.3, 0.25, 0.45], 0.2);
          }
          A.blink();
          e.state = 'think'; e.t = 1.0;
        }
        break;
    }
    if (e.state !== 'blinkout' && e.state !== 'blinkin' && e.state !== 'rise') m.inner.position.y = U.damp(m.inner.position.y, Math.sin(t * 2) * 0.08, 4, dt);
    const k = 1 - Math.exp(-14 * dt);
    m.armL.rotation.x += (al - m.armL.rotation.x) * k;
    m.armR.rotation.x += (ar - m.armR.rotation.x) * k;
    m.root.rotation.y = e.dir;
  }

  function hurtFoe(e, dmg, nx, nz, kb) {
    if (e.dead) return;
    e.hp -= dmg; e.hitT = 0.12;
    e.kx += nx * kb; e.kz += nz * kb;
    if (G.player.up.ember) { e.burn = 2.2; e.burnT = 0.5; }
    burst(e.x - nx * 0.2, 0.45 + e.r * 0.3, e.z - nz * 0.2, 7, [1, 0.85, 0.5], 4.5, 0.09, 0.35);
    flash(e.x, 0.9, e.z, [1, 0.8, 0.5], 25, 0.14);
    e.awake = true;
    A.hit();
    if (e.hp <= 0) killFoe(e);
  }
  function killFoe(e) {
    if (e.dead) return;
    e.dead = true; e.deathT = 0.35; e.m.mat.userData.uFlash.value = 1;
    G.stats.kills++;
    if (G.player.up.thirst && ++G.player.killN % 6 === 0) addPickup('heart', e.x + 0.3, e.z, true);   // Thirsting Blade
    const elite = !!e.def.elite;
    A.die(elite);
    const col = e.type === 'bat' ? [0.45, 0.3, 0.7] : e.type === 'slime' ? [0.3, 1, 0.5] : e.type === 'spider' ? [0.5, 0.9, 1] : e.type === 'king' ? [0.75, 0.5, 1.5] : elite ? [1, 0.5, 0.15] : [0.8, 0.72, 0.58];
    burst(e.x, 0.4 + e.r * 0.5, e.z, elite ? 46 : 11, col, elite ? 7 : 4, elite ? 0.16 : 0.11, 0.65);
    puff(e.x, e.z, elite ? 16 : 5, col, elite ? 0.3 : 0.18);
    const g = e.def.gold;
    let coins = g[0] + Math.floor(rnd() * (g[1] - g[0] + 1));
    if (e.type === 'slime' && e.scale >= 0.9 && enemies.length < 70) {      // slimes split
      for (const s of [-1, 1]) {
        const o = addFoe('slime', e.x + s * 0.35, e.z, 0.55);
        o.hp = o.maxHp = 1; o.awake = true; o.state = 'jump'; o.t = 0; o.sx = e.x; o.sz = e.z; o.jx = s * 0.8; o.jz = (rnd() - 0.5) * 1.2; o.jd = 1.3; o.jumpDur = 0.33;
      }
    }
    if (e.type === 'warden') {
      addPickup('key', e.x, e.z, true); coins += 6;
      addPickup('heart', e.x + 0.5, e.z + 0.3, true);
      G.shake = Math.max(G.shake, 0.8); flash(e.x, 1.2, e.z, [1, 0.55, 0.15], 80, 0.7);
      ring(e.x, e.z, [1, 0.55, 0.15], 4, 0.8);
      toast('The Warden falls', 'It drops a key that burns without consuming');
    }
    if (e.type === 'king') {
      G.hitstop = 0.3; G.shake = 1.2; A.boss = false;
      flash(e.x, 1.5, e.z, [0.7, 0.45, 1.4], 110, 1.2);
      for (let k = 0; k < 4; k++) after(0.15 * k, () => { burst(e.x, 0.6 + k * 0.5, e.z, 30, [0.8, 0.5, 1.5], 7, 0.16, 1.0); ring(e.x, e.z, [0.8, 0.5, 1.5], 2 + k, 0.7); });
      after(1.0, () => A.win());
      after(3.0, () => {
        addGate(e.x, e.z);
        if (G.depth === 5 && !G.victory) { G.victory = true; showEnd(true); }
        else toast('The throne stands empty', 'A shaft has opened where the King stood');
      });
      for (let k = 0; k < 14; k++) addPickup(rnd() < 0.3 ? 'gem' : 'coin', e.x + (rnd() - 0.5) * 0.6, e.z + (rnd() - 0.5) * 0.6, true);
      return;
    }
    for (let k = 0; k < coins; k++) addPickup('coin', e.x + (rnd() - 0.5) * 0.4, e.z + (rnd() - 0.5) * 0.4, true);
    if (rnd() < (elite ? 1 : 0.1)) addPickup('gem', e.x, e.z, true);
    if (rnd() < (elite ? 1 : 0.035)) addPickup('heart', e.x + 0.3, e.z, true);
    if (rnd() < 0.025) addPickup('potion', e.x - 0.3, e.z, true);
  }

  /* ---------- spit and sorcery ---------- */
  const projMats = {};
  function shoot(e, ang, orb, speedMul) {
    if (projectiles.length >= 48) return;
    let pr = null;
    for (const q of projectiles) if (!q.on) { pr = q; break; }
    const key = orb ? 'orb' : 'spit';
    if (!pr) {
      projMats[key] = projMats[key] || new THREE.MeshBasicMaterial({ vertexColors: true });
      pr = { mesh: new THREE.Mesh(M.gemGeo(orb), projMats[key]), on: false };
      scene.add(pr.mesh); projectiles.push(pr);
    }
    const sp = (orb ? (e.ph2 ? 6.4 : 5.3) : 7.6) * (speedMul || 1);
    pr.on = true; pr.orb = !!orb; pr.life = orb ? 5 : 2.2; pr.dmg = 1; pr.r = orb ? 0.24 : 0.17;
    pr.x = e.x + Math.sin(ang) * (e.r + 0.25); pr.z = e.z + Math.cos(ang) * (e.r + 0.25); pr.y = orb ? 1.0 : 0.42;
    pr.vx = Math.sin(ang) * sp; pr.vz = Math.cos(ang) * sp;
    pr.mesh.geometry = M.gemGeo(orb); pr.mesh.material = projMats[key];
    pr.mesh.scale.setScalar(orb ? 0.75 : 0.5);
    pr.mesh.visible = true;
    pr.glow = glow.emit({ x: pr.x, y: pr.y, z: pr.z, size: orb ? 0.9 : 0.5, sizeEnd: orb ? 0.9 : 0.5, life: 1e9, hold: true, r: orb ? 0.7 : 0.3, g: orb ? 0.45 : 0.9, b: orb ? 1.5 : 1, alpha: 0.7 });
    if (!orb) A.spit();
  }
  function updateProjectiles(dt) {
    const p = G.player;
    for (const pr of projectiles) {
      if (!pr.on) continue;
      pr.life -= dt;
      pr.x += pr.vx * dt; pr.z += pr.vz * dt;
      const wall = !D.isWalkable(lvl, Math.floor(pr.x), Math.floor(pr.z));
      const d = Math.hypot(p.x - pr.x, p.z - pr.z);
      if (!wall && d < pr.r + PLAYER_R && hurtPlayer(pr.dmg, pr.x - pr.vx, pr.z - pr.vz)) { if (!pr.orb) p.slowT = 1.6; pr.life = 0; }
      if (wall || pr.life <= 0) {
        pr.on = false; pr.mesh.visible = false; glow.kill(pr.glow);
        burst(pr.x, pr.y, pr.z, pr.orb ? 10 : 5, pr.orb ? [0.7, 0.45, 1.4] : [0.3, 0.95, 1], 3, 0.1, 0.35);
        continue;
      }
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      pr.mesh.rotation.y += dt * 9; pr.mesh.rotation.x += dt * 5;
      glow.set(pr.glow, { x: pr.x, y: pr.y, z: pr.z });
    }
  }

  /* ================================================================
     Loot
     ================================================================ */
  function addPickup(kind, x, z, pop) {
    const I = inst[kind === 'gem' ? (rnd() < 0.25 ? 'gemv' : 'gem') : kind];
    if (!I || I.list.length >= I.cap) return null;
    const a = rnd() * TAU, sp = pop ? 1.5 + rnd() * 2.4 : 0;
    const pk = { kind, I, idx: I.list.length, x, z, y: pop ? 0.35 : 0, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: pop ? 3.6 + rnd() * 2.6 : 0, pop: !!pop, ph: rnd() * TAU, spin: rnd() * TAU };
    I.list.push(pk);
    I.mesh.count = I.list.length;
    pickups.push(pk);
    return pk;
  }
  function removePickup(pk) {
    const I = pk.I, j = I.list.indexOf(pk);
    if (j < 0) return;
    const last = I.list.pop();
    if (last !== pk) { I.list[j] = last; last.idx = j; }
    I.mesh.count = I.list.length;
    const k = pickups.indexOf(pk);
    if (k >= 0) pickups.splice(k, 1);
  }
  function collect(pk) {
    const p = G.player;
    if (pk.kind === 'coin') { p.gold++; G.stats.gold++; A.coin(); burst(p.x, 0.5, p.z, 3, [1, 0.85, 0.4], 1.6, 0.08, 0.35, 2); }
    else if (pk.kind === 'gem') { p.gems++; G.stats.gems++; A.gem(); burst(p.x, 0.5, p.z, 6, [0.5, 0.95, 1.2], 2, 0.1, 0.4, 2); }
    else if (pk.kind === 'heart') { if (p.hp >= p.maxHp) return; p.hp = Math.min(p.maxHp, p.hp + 2); A.heart(); burst(p.x, 0.6, p.z, 8, [1, 0.25, 0.3], 2, 0.1, 0.5, 2); }
    else if (pk.kind === 'potion') { if (p.potions >= p.maxPotions) return; p.potions++; A.gem(); }
    else if (pk.kind === 'key') { p.hasKey = true; A.key(); burst(p.x, 0.7, p.z, 26, [1, 0.85, 0.4], 4, 0.14, 0.9, 2); openGate(); toast('The Ember Key', 'Far off, the seal on the shaft shatters'); }
    removePickup(pk);
  }
  function updatePickups(dt) {
    const p = G.player, t = S.uTime.value, dirty = {};
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      if (pk.pop) {
        pk.vy -= 15 * dt;
        const nx = pk.x + pk.vx * dt, nz = pk.z + pk.vz * dt;
        if (!D.isWalkable(lvl, Math.floor(nx), Math.floor(nz))) { pk.vx *= -0.4; pk.vz *= -0.4; } else { pk.x = nx; pk.z = nz; }
        pk.y += pk.vy * dt;
        if (pk.y <= 0) {
          pk.y = 0; pk.vy *= -0.42; pk.vx *= 0.55; pk.vz *= 0.55;
          if (Math.abs(pk.vy) < 1.2) { pk.pop = false; pk.vx = pk.vz = 0; }
        }
      } else {
        const dx = p.x - pk.x, dz = p.z - pk.z, d = Math.hypot(dx, dz);
        const want = pk.kind === 'heart' ? p.hp < p.maxHp : pk.kind === 'potion' ? p.potions < p.maxPotions : true;
        const range = pk.kind === 'coin' || pk.kind === 'gem' ? 3 : pk.kind === 'key' ? 4 : 1.5;
        if (!p.dead && want && d < range) {                 // drawn to the lantern
          const sp = 5 + (range - d) * 5;
          pk.x += (dx / (d || 1)) * sp * dt; pk.z += (dz / (d || 1)) * sp * dt;
        }
        if (!p.dead && want && d < 0.5) { collect(pk); continue; }
        pk.spin += dt * (pk.kind === 'key' ? 3 : 5);
      }
      const bob = pk.pop ? 0 : Math.sin(t * 3 + pk.ph) * 0.035 + (pk.kind === 'key' ? 0.5 : 0.07);
      E.set(pk.kind === 'coin' ? 0.5 + Math.sin(pk.spin) * 0.5 : 0.2, pk.spin, 0);
      Q.setFromEuler(E);
      MT.compose(V.set(pk.x, pk.y + bob, pk.z), Q, ONE);
      pk.I.mesh.setMatrixAt(pk.idx, MT);
      dirty[pk.I.mesh.id] = pk.I.mesh;
    }
    for (const id in dirty) dirty[id].instanceMatrix.needsUpdate = true;
  }
  function applyUpgrade() {                            // what a chest grants: never a relic, those are the Wickwright's
    const p = G.player, pool = UPGRADES.filter((u) => !u.relic && (p.up[u.id] || 0) < UPG_MAX[u.id]);
    if (!pool.length) {
      for (let k = 0; k < 20; k++) addPickup('coin', p.x + (rnd() - 0.5) * 0.8, p.z + (rnd() - 0.5) * 0.8, true);
      toast('An old hoard', 'nothing left to improve — take gold instead');
      return;
    }
    grantUpgrade(pool[(rnd() * pool.length) | 0].id);
    A.upgrade();
    burst(p.x, 0.7, p.z, 24, [0.5, 1, 0.9], 3.5, 0.12, 0.8, 2);
  }

  /* ================================================================
     The Wickwright: what he sells, what it costs, and what it does
     ================================================================ */
  const LINES = [
    '“Down here, light is the only coin that never loses its value.”',
    '“You are late. I have been camped here since before the mountain was hollow.”',
    '“Coin for steel and stew. Shards for the things that should not work.”',
    '“Everything has a price. Most things have two.”',
    '“Buy the oil. You will understand on the next floor.”',
    '“The King below never shops. Pity. He would drive a hard bargain.”'
  ];
  const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const WARE_ICONS = {
    stew: svg('<path d="M3 11h18a9 9 0 0 1-18 0Z"/><path d="M8 8c0-1.5 1.4-1.5 1.4-3M12.5 8c0-1.5 1.4-1.5 1.4-3"/>'),
    flask: svg('<path d="M10 2h4M11 2v5l-3.4 7.9A2.5 2.5 0 0 0 9.9 19h4.2a2.5 2.5 0 0 0 2.3-4.1L13 7V2"/><path d="M8.5 14.5h7" stroke="#e5484d"/>'),
    whet: svg('<path d="M4 20 14 10M14 10l4.5-4.5 1 1L15 11M4 20l-1 1M7 21h12"/>'),
    heart: svg('<path d="M12 20.5C7 16 2.5 12.5 2.5 8.2 2.5 5.3 4.7 3.5 7.1 3.5 9 3.5 10.8 4.6 12 6.4 13.2 4.6 15 3.5 16.9 3.5 19.3 3.5 21.5 5.3 21.5 8.2 21.5 12.5 17 16 12 20.5Z" stroke="#e5484d"/>'),
    boots: svg('<path d="M6 3h6v8l6 4a3 3 0 0 1 1.5 2.6V19H6Z"/><path d="M6 15h7"/>'),
    oil: svg('<path d="M7 9h8v12H7zM9 9V6h4v3M15 12h3l2 3v3a1.5 1.5 0 0 1-3 0"/>'),
    satchel: svg('<path d="M4 10h16v10H4zM8 10V7a4 4 0 0 1 8 0v3M12 13v3"/>'),
    flicker: svg('<path d="M20 4c-7 0-12 4-14 12l-2 4M20 4c-1 5-4 9-9 11"/><path d="M9 12h5M7.5 16H11"/>'),
    ward: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"/><path d="M12 8v8M8 12h8"/>'),
    sight: svg('<circle cx="12" cy="12" r="3.6" stroke="#4fd2ff"/><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/>'),
    thirst: svg('<path d="M5 19l9-9M14 10l5-7 1 4-4 4M5 19l-2 2"/><path d="M16.6 15.5c-1.4 1.6-2.1 2.7-2.1 3.5a2.1 2.1 0 0 0 4.2 0c0-.8-.7-1.9-2.1-3.5Z" fill="#e5484d" stroke="none"/>'),
    cinder: svg('<path d="M3 19c4 0 4-3 8-3s4 3 8 3" stroke="#e88050"/><path d="M12 3c-2.6 2.8-1.2 4.6 0 5.6 1.2-1 2.6-2.8 0-5.6ZM6.5 8.5c-1.8 2-1 3.3 0 4 .8-.8 1.8-2 0-4ZM17.5 8.5c-1.8 2-1 3.3 0 4 .8-.8 1.8-2 0-4Z" fill="#e88050" stroke="none"/>'),
    draught: svg('<path d="M10 2h4M11 2v4.5l4 8.5a2.4 2.4 0 0 1-2.2 3.5h-1.6A2.4 2.4 0 0 1 9 15l4-8.5V2"/><circle cx="12" cy="16" r="8.5" stroke="#e88050" stroke-dasharray="2 3.4"/>'),
    echo: svg('<path d="M4 12c0-4 3-8 8-8M4 12c0 4 3 8 8 8M10 12c0-2.5 1.8-4.6 4.4-5M10 12c0 2.5 1.8 4.6 4.4 5M15.5 12c0-1.2.9-2.3 2.3-2.3M15.5 12c0 1.2.9 2.3 2.3 2.3"/>'),
    undying: svg('<path d="M9 11h6v10H9zM12 11V8"/><path d="M12 2c-2.2 2.4-1 4 0 4.8C13 6 14.2 4.4 12 2Z" fill="#e8b86a" stroke="none"/><path d="M7 14.5h10" stroke="#e8b86a"/>')
  };
  const SHOP_COLS = [['provision', 'shop-provisions'], ['gear', 'shop-gear'], ['relic', 'shop-relics']];
  const levelOf = (id) => G.player.up[id] || 0;
  const priceOf = (it) => (Array.isArray(it.gold) ? it.gold[Math.min(levelOf(it.id), it.gold.length - 1)] : it.gold);
  /* 'ok' it can be bought now · 'poor' the purse is short · 'full' a provision with no room for it · 'done' nothing more to gain */
  function wareState(it) {
    const p = G.player;
    if (it.group === 'provision') {
      if (it.id === 'stew' ? p.hp >= p.maxHp : p.potions >= p.maxPotions) return 'full';
      return p.gold >= it.gold ? 'ok' : 'poor';
    }
    if (levelOf(it.id) >= UPG_MAX[it.id]) return 'done';
    return it.group === 'relic' ? (p.gems >= it.shards ? 'ok' : 'poor') : (p.gold >= priceOf(it) ? 'ok' : 'poor');
  }
  function canAffordAnything() {
    return !!merchant && STOCK.some((it) => wareState(it) === 'ok');
  }
  function grantUpgrade(id) {                           // one place where every upgrade, bought or found, takes effect
    const p = G.player, u = UPGRADES.find((x) => x.id === id);
    p.up[id] = (p.up[id] || 0) + 1;
    if (id === 'oil') p.lightR *= 1.17;
    else if (id === 'boots') p.speed *= 1.12;
    else if (id === 'whet') p.dmg += 1;
    else if (id === 'heart') { p.maxHp += 2; p.hp += 2; }
    else if (id === 'satchel') { p.maxPotions++; p.potions++; }
    else if (id === 'flicker') p.dashMax = DASH_CD * Math.pow(0.8, p.up.flicker);
    toast(u.name, u.desc);
    renderUpgrades();
    return u;
  }
  function renderShop() {
    const p = G.player;
    $('shop-gold').textContent = p.gold; $('shop-gems').textContent = p.gems;
    for (const [group, id] of SHOP_COLS) {
      $(id).innerHTML = STOCK.filter((it) => it.group === group).map((it) => {
        const st = wareState(it), lv = levelOf(it.id), max = UPG_MAX[it.id] || 0, shard = it.group === 'relic';
        const pips = max > 1 ? `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>` : '';
        const price = st === 'done' ? '<em>Owned</em>' : st === 'full' ? `<em>${it.id === 'stew' ? 'Hale' : 'Flasks full'}</em>`
          : `${shard ? it.shards : priceOf(it)}<span class="ico">${shard ? ICON.gem : ICON.coin}</span>`;
        return `<div class="ware ${it.group} ${st === 'ok' ? 'ok' : st}" data-ware="${it.id}">` +
          `<div class="pic">${WARE_ICONS[it.id]}</div><div class="txt"><b>${it.name}${pips}</b><span>${it.desc}</span></div><div class="price${shard ? ' shard' : ''}">${price}</div></div>`;
      }).join('');
    }
  }
  function shopSay(text) {
    const m = $('shop-msg');
    m.style.opacity = 0;
    requestAnimationFrame(() => { m.textContent = text; m.style.opacity = 1; });
  }
  function openShop() {
    const p = G.player;
    if (G.state !== 'play' || !merchant || Math.hypot(merchant.x - p.x, merchant.z - p.z) > 2.6) return false;
    for (const k in keys) keys[k] = false;
    wantAttack = wantDash = wantPotion = false;
    G.state = 'shop';
    merchant.m.hop = 0.5;
    renderShop();
    $('shop-line').textContent = LINES[(rnd() * LINES.length) | 0];
    shopSay('Take what you can pay for. Click it.');
    $('shop').classList.add('on');
    A.open();
    return true;
  }
  function closeShop() {
    if (G.state !== 'shop') return;
    G.state = 'play'; $('shop').classList.remove('on');
  }
  function buy(id) {
    const p = G.player, it = STOCK.find((w) => w.id === id);
    if (G.state !== 'shop' || !it) return false;
    const st = wareState(it);
    if (st !== 'ok') {                                  // he says why, and it is always about the money
      A.nope();
      shopSay(st === 'done' ? `“${it.name}? You already have all there is of it.”`
        : st === 'full' ? `“${it.id === 'stew' ? 'You are already whole. Save your coin.' : 'Your flasks are full.'}”`
        : it.group === 'relic' ? `“${it.name} is not for coin. ${it.shards} white shards, and not one fewer.”`
        : `“${it.name}? Come back with ${priceOf(it) - p.gold} more coin.”`);
      return false;
    }
    merchant.m.hop = 0.5;
    if (it.group === 'provision') {
      p.gold -= it.gold;
      if (it.id === 'stew') { p.hp = Math.min(p.maxHp, p.hp + 4); A.heart(); burst(p.x, 0.7, p.z, 14, [1, 0.5, 0.3], 2.5, 0.1, 0.6, 2); shopSay('“Marrow stew. Eat it while it is hot.”'); }
      else { p.potions++; A.potion(); burst(p.x, 0.7, p.z, 12, [0.4, 1, 0.9], 2.5, 0.1, 0.6, 2); shopSay('“An ember potion. Do not drink it all at once.”'); }
      A.buy();
    } else if (it.group === 'relic') {                  // shards only: a relic is a thing the mountain remembered
      p.gems -= it.shards;
      const u = grantUpgrade(it.id);
      A.relic();
      flash(p.x, 1.2, p.z, [0.6, 0.9, 1.3], 90, 0.7); ring(p.x, p.z, [0.6, 0.9, 1.3], 2.6, 0.7);
      burst(p.x, 0.7, p.z, 30, [0.6, 0.95, 1.2], 4, 0.12, 0.9, 2.5);
      shopSay(`“${u.name}. A shard remembers where it came from. Be glad it is on your side.”`);
    } else {
      p.gold -= priceOf(it);
      const u = grantUpgrade(it.id);
      A.buy();
      burst(p.x, 0.7, p.z, 20, [1, 0.85, 0.45], 3, 0.11, 0.7, 2);
      shopSay(levelOf(it.id) >= UPG_MAX[it.id] ? `“${u.name}, and the last of it. You are my best customer.”` : `“${u.name}. The next one will cost you more.”`);
    }
    renderShop();
    return true;
  }

  /* ---------- what the relics do ---------- */
  function launchWave() {                               // Echo Strike: a crescent of cut air that flies on where the blade went
    const p = G.player;
    let w = waves.find((q) => !q.on);
    if (!w) {
      if (waves.length >= 3) return;
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      w = { m: new THREE.Mesh(M.waveGeo(), mat), on: false, t: 0, id: 0 };
      w.m.frustumCulled = false; w.m.visible = false;
      scene.add(w.m); waves.push(w);
    }
    w.on = true; w.t = 0; w.id = ++waveId;
    w.m.position.set(p.x + Math.sin(p.dir) * 0.6, 0.72, p.z + Math.cos(p.dir) * 0.6);
    w.m.rotation.set(0, p.dir, 0); w.m.scale.setScalar(0.8); w.m.visible = true;
    A.shot();
  }
  function updateWaves(dt) {
    for (const w of waves) {
      if (!w.on) continue;
      w.t += dt;
      const k = w.t / 0.42;
      if (k >= 1) { w.on = false; w.m.visible = false; continue; }
      w.m.translateZ(10 * dt);
      w.m.scale.setScalar(0.8 + k * 0.5);
      w.m.material.opacity = 0.9 * (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8);
      if (rnd() < 0.6) glow.emit({ x: w.m.position.x + (rnd() - 0.5) * 1.4, y: 0.5 + rnd() * 0.5, z: w.m.position.z + (rnd() - 0.5) * 1.4, vx: 0, vy: 0.5, vz: 0, life: 0.3, size: 0.06, sizeEnd: 0, r: 0.6, g: 1, b: 1, alpha: 0.5 });
      for (const e of enemies.slice()) {                 // each foe is cut once per wave
        if (e.dead || e.waveId === w.id) continue;
        const dx = e.x - w.m.position.x, dz = e.z - w.m.position.z;
        if (dx * dx + dz * dz < (1.3 + e.r) * (1.3 + e.r)) {
          e.waveId = w.id;
          const d = Math.hypot(dx, dz) || 1;
          hurtFoe(e, Math.max(1, G.player.dmg - 1), dx / d, dz / d, 9);
        }
      }
    }
  }
  function cinderTrail(dt) {                            // Cinder Trail: the dash leaves fire in its wake
    const p = G.player;
    for (let k = 0; k < 2; k++) {
      glow.emit({ x: p.x + (rnd() - 0.5) * 0.3, y: 0.08 + rnd() * 0.25, z: p.z + (rnd() - 0.5) * 0.3, vx: (rnd() - 0.5) * 0.3, vy: 0.6 + rnd() * 0.9, vz: (rnd() - 0.5) * 0.3, life: 0.45 + rnd() * 0.3, size: 0.16, sizeEnd: 0.02, r: 1, g: 0.45, b: 0.08, alpha: 0.85, grav: -1.5 });
      if (rnd() < 0.5) puff(p.x, p.z, 1, [0.4, 0.34, 0.3], 0.16);
    }
    for (const e of enemies.slice()) {
      if (e.dead || e.trailId === p.dashId) continue;
      if (Math.hypot(e.x - p.x, e.z - p.z) < 0.55 + e.r) {
        e.trailId = p.dashId;
        hurtFoe(e, 2, e.x - p.x, e.z - p.z, 7);
      }
    }
  }
  function fireNova() {                                 // Ember Draught: the tonic comes back up as a ring of fire
    const p = G.player, R = 3.3;
    novaN++;
    ring(p.x, p.z, [1, 0.55, 0.15], R, 0.55); flash(p.x, 1.1, p.z, [1, 0.5, 0.15], 70, 0.5);
    burst(p.x, 0.4, p.z, 46, [1, 0.5, 0.12], 6.5, 0.14, 0.6, 2.5);
    for (const e of enemies.slice()) {
      if (e.dead) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d < R + e.r) hurtFoe(e, p.dmg + 2, dx / (d || 1), dz / (d || 1), 12);
    }
    A.nova();
  }
  /* the Wickwright breathes, follows you with his eyes when you come close, and hops when a deal is struck */
  function animateMerchant(dt) {
    if (!merchant) return;
    const m = merchant.m, p = G.player, t = S.uTime.value;
    const dx = p.x - merchant.x, dz = p.z - merchant.z, near = dx * dx + dz * dz < 36;
    const want = near ? U.clamp(U.wrapPi(Math.atan2(dx, dz) - merchant.rot), -0.95, 0.95) : Math.sin(t * 0.7) * 0.3;
    m.head.rotation.y = U.dampAngle(m.head.rotation.y, want, 5, dt);
    m.head.rotation.x = U.damp(m.head.rotation.x, 0.04 + Math.sin(t * 2.1) * 0.03 - (near ? 0.05 : 0), 6, dt);
    const k = m.hop > 0 ? Math.sin((1 - Math.max(0, m.hop) / 0.5) * Math.PI) : 0;
    m.hop -= dt;
    m.root.position.y = MERCH_Y + k * 0.05;
    m.staff.rotation.x = Math.sin(t * 1.3) * 0.07 + k * 0.45; m.staff.rotation.z = Math.cos(t * 1.1) * 0.05;
    m.hangL.rotation.z = Math.sin(t * 1.7) * 0.09 + k * 0.4; m.hangR.rotation.x = Math.cos(t * 1.4) * 0.08 - k * 0.4;
    m.body.rotation.x = Math.sin(t * 1.05) * 0.012;
    ED.sampleBake(lvl, merchant.x, 0.9 + MERCH_Y, merchant.z, bakeOut);
    m.mat.userData.uWarm.value.copy(bakeOut.warm); m.mat.userData.uCool.value.copy(bakeOut.cool);
    if (G.state !== 'pause' && rnd() < dt * 1.6) {       // the pipe
      V.set(m.smoke[0], m.smoke[1], m.smoke[2]); m.body.localToWorld(V);
      dust.emit({ x: V.x, y: V.y, z: V.z, vx: (rnd() - 0.5) * 0.08, vy: 0.25 + rnd() * 0.1, vz: (rnd() - 0.5) * 0.08, life: 2.2 + rnd() * 1.2, size: 0.09, sizeEnd: 0.4, r: 0.45, g: 0.43, b: 0.42, alpha: 0.3, drag: 0.4 });
    }
  }

  /* ================================================================
     Urns, chests, traps, the sealed shaft
     ================================================================ */
  function breakUrn(u) {
    if (!u.alive) return;
    u.alive = false; u.solid.r = 0;
    MT.makeScale(0, 0, 0); urnMesh.setMatrixAt(u.i, MT); urnMesh.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < 9; k++) dust.emit({ x: u.x, y: 0.3, z: u.z, vx: (rnd() - 0.5) * 4, vy: 1.5 + rnd() * 3, vz: (rnd() - 0.5) * 4, life: 0.7 + rnd() * 0.3, size: 0.07 + rnd() * 0.07, sizeEnd: 0.03, r: 0.62, g: 0.36, b: 0.22, alpha: 1, grav: 11, drag: 1 });
    puff(u.x, u.z, 5, [0.6, 0.45, 0.32], 0.2);
    A.smash();
    const r = rnd();
    if (r < 0.56) { const n = 1 + ((rnd() * 3) | 0); for (let k = 0; k < n; k++) addPickup('coin', u.x, u.z, true); }
    else if (r < 0.68) addPickup('heart', u.x, u.z, true);
    else if (r < 0.76) addPickup('gem', u.x, u.z, true);
  }
  function openChest(c) {
    c.open = true; c.t = 0;
    const up = c.kind === 'upgrade', col = up ? [0.75, 0.5, 1.5] : [1, 0.85, 0.4];
    flash(c.x, 0.8, c.z, up ? [0.7, 0.45, 1.3] : [1, 0.8, 0.4], 40, 0.6);
    burst(c.x, 0.4, c.z, 20, col, 3.5, 0.12, 0.8, 2.5);
    A.chest();
    const n = up ? 5 : 9 + ((rnd() * 8) | 0);
    for (let k = 0; k < n; k++) addPickup('coin', c.x, c.z + 0.3, true);
    if (up) applyUpgrade();
    else for (let k = 0; k < 1 + ((rnd() * 2) | 0); k++) addPickup('gem', c.x, c.z + 0.3, true);
  }
  function makeGate(x, z, open) {
    const m = M.gate();
    m.root.position.set(x, 0, z);
    const light = new THREE.PointLight(open ? 0x4fffc8 : 0x8a4cff, open ? 30 : 26, 9, 2);
    light.position.set(x, 1.0, z);
    scene.add(m.root, light);
    levelMats.push(m.mat);
    gate = { x, z, open: !!open, t: open ? 1 : 0, m, light };
  }
  function openGate() {
    if (!gate || gate.open) return;
    gate.open = true; gate.t = 0;
    A.gate(); G.shake = Math.max(G.shake, 0.5);
    flash(gate.x, 1, gate.z, [0.6, 0.4, 1.2], 80, 0.9);
    burst(gate.x, 0.6, gate.z, 40, [0.7, 0.45, 1.4], 5, 0.14, 0.9);
    ring(gate.x, gate.z, [0.7, 0.45, 1.4], 3.2, 0.8);
  }
  function addGate(x, z) { makeGate(x, z, true); }
  function updateInteract(dt) {
    const p = G.player, t = S.uTime.value;
    if (!p.dead && p.dropT <= 0) {
      for (const c of chests) if (!c.open && Math.hypot(c.x - p.x, c.z - p.z) < 1.05) openChest(c);
      for (const s of spikes) {
        const d = Math.hypot(s.x - p.x, s.z - p.z);
        s.t -= dt;
        if (s.state === 'idle' && d < 0.8 && s.t <= 0) { s.state = 'warn'; s.t = 0.42; A.trap(); }
        else if (s.state === 'warn' && s.t <= 0) { s.state = 'out'; s.t = 1.0; A.trap(); if (d < 0.66) hurtPlayer(1, s.x, s.z); }
        else if (s.state === 'out' && s.t <= 0) { s.state = 'in'; s.t = 0.3; }
        else if (s.state === 'in' && s.t <= 0) { s.state = 'idle'; s.t = 0.8; }
        const y = s.state === 'warn' ? -0.56 : s.state === 'out' ? 0 : s.state === 'in' ? -0.62 * (s.t / 0.3) : -0.62;
        s.m.root.position.y = U.damp(s.m.root.position.y, y, s.state === 'out' ? 60 : 22, dt);
        if (s.state === 'warn') s.m.mat.userData.uWarm.value.setRGB(0.5, 0.1, 0.05);
      }
      if (gate && gate.open && G.state === 'play' && Math.hypot(gate.x - p.x, gate.z - p.z) < 0.85) startDescend();
    }
    for (const c of chests) {
      if (c.open && c.t < 0.6) { c.t += dt; c.m.lid.rotation.x = -1.9 * (1 - Math.pow(1 - Math.min(1, c.t / 0.5), 3)); }
      ED.sampleBake(lvl, c.x, 0.3, c.z, bakeOut);
      c.m.mat.userData.uWarm.value.copy(bakeOut.warm); c.m.mat.userData.uCool.value.copy(bakeOut.cool);
    }
    for (const s of spikes) {
      if (s.state !== 'warn') { ED.sampleBake(lvl, s.x, 0.2, s.z, bakeOut); s.m.mat.userData.uWarm.value.copy(bakeOut.warm); s.m.mat.userData.uCool.value.copy(bakeOut.cool); }
    }
    if (gate) {
      gate.t += dt;
      const k = Math.min(1, gate.t / 0.5), b = gate.m.mat.userData;
      if (gate.open) {
        gate.m.ward.material.uniforms.uOn.value = 1 - k;
        if (k >= 1) gate.m.ward.visible = false;
        gate.m.pit.material.uniforms.uOpen.value = k;
        gate.light.color.setRGB(0.54 - 0.23 * k, 0.3 + 0.7 * k, 1.0 - 0.22 * k);
        b.uCool.value.setRGB(0.02 * k, 0.3 * k, 0.22 * k);
      } else b.uCool.value.setRGB(0.16 + 0.05 * Math.sin(t * 3), 0.08, 0.34 + 0.1 * Math.sin(t * 3));
      gate.light.intensity = gate.open ? 30 * k : 26 + Math.sin(t * 3) * 6;
    }
  }
  function updateDescend(dt) {
    if (G.state !== 'descend' || !descendAt) return;
    const p = G.player;
    p.descT += dt;
    const k = Math.min(1, p.descT / 0.8);
    p.x = U.damp(p.x, descendAt.x, 8, dt); p.z = U.damp(p.z, descendAt.z, 8, dt);
    pm.root.position.set(p.x, -k * k * 1.4, p.z);
    pm.root.scale.setScalar(1 - k * 0.85);
    pm.root.rotation.y += dt * 5 * k;
  }

  /* ================================================================
     Effects
     ================================================================ */
  function burst(x, y, z, n, col, speed, size, life, up) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = speed * (0.35 + rnd() * 0.65);
      glow.emit({ x, y, z, vx: Math.cos(a) * s, vy: ((rnd() - 0.5) * 0.8 + (up || 0) * 0.5) * s, vz: Math.sin(a) * s, life: life * (0.6 + rnd() * 0.6), size: size * (0.6 + rnd() * 0.8), sizeEnd: 0.01, r: col[0], g: col[1], b: col[2], alpha: 0.9, drag: 3, grav: 4 });
    }
  }
  function puff(x, z, n, col, size, y) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = 0.4 + rnd() * 1.4;
      dust.emit({ x: x + (rnd() - 0.5) * 0.2, y: (y || 0.05) + rnd() * 0.1, z: z + (rnd() - 0.5) * 0.2, vx: Math.cos(a) * s, vy: 0.3 + rnd() * 0.6, vz: Math.sin(a) * s, life: 0.45 + rnd() * 0.45, size: size * (0.6 + rnd() * 0.7), sizeEnd: size * 2.6, r: col[0], g: col[1], b: col[2], alpha: 0.34, drag: 3.2 });
    }
  }
  function ring(x, z, col, r1, dur, y) {
    const r = rings[ringI++ % rings.length];
    r.m.position.set(x, y || 0.07, z);
    r.m.material.color.setRGB(col[0], col[1], col[2]);
    r.t = 0; r.dur = dur; r.r1 = r1;
    r.m.visible = true;
  }
  function flash(x, y, z, col, intensity, dur) {
    const f = flashes[flashes[0].t > 0 && flashes[1].t <= 0 ? 1 : 0];
    f.l.position.set(x, y, z); f.l.color.setRGB(col[0], col[1], col[2]);
    f.i = intensity; f.t = dur; f.dur = dur;
  }
  /* what the cave does when left alone: embers, spores, drips, dust in the daylight */
  let ambT = 0;
  function updateAmbient(dt, playing) {
    const p = G.player, t = S.uTime.value;
    for (const g of torchGlows) glow.set(g.id, { alpha: g.a * (0.8 + 0.2 * Math.sin(t * 11 + g.ph) * Math.sin(t * 17.3 + g.ph * 2)) });
    if (!playing) return;
    ambT -= dt;
    if (ambT > 0) return;
    ambT = 0.07;
    for (const g of world.glows) {
      if (Math.abs(g.x - p.x) > 22 || Math.abs(g.z - p.z) > 22) continue;
      if (g.kind === 'torch' || g.kind === 'lamp') {
        if (rnd() < (g.kind === 'lamp' ? 0.03 : 0.09)) glow.emit({ x: g.x + (rnd() - 0.5) * 0.08, y: g.y, z: g.z + (rnd() - 0.5) * 0.08, vx: (rnd() - 0.5) * 0.2, vy: 0.5 + rnd() * 0.4, vz: (rnd() - 0.5) * 0.2, life: 0.6 + rnd() * 0.4, size: 0.045, sizeEnd: 0.01, r: 1, g: 0.6, b: 0.2, alpha: 0.85 });
      } else if (g.kind === 'crystal') {
        if (rnd() < 0.05) glow.emit({ x: g.x + (rnd() - 0.5) * 1.2, y: 0.1, z: g.z + (rnd() - 0.5) * 1.2, vx: (rnd() - 0.5) * 0.15, vy: 0.12 + rnd() * 0.12, vz: (rnd() - 0.5) * 0.15, life: 2.5 + rnd() * 1.5, size: 0.035, sizeEnd: 0.01, r: 0.45, g: 0.95, b: 1, alpha: 0.28 });
      } else if (rnd() < 0.22) {
        glow.emit({ x: g.x + (rnd() - 0.5) * g.s * 1.6, y: 0.05, z: g.z + (rnd() - 0.5) * g.s * 1.6, vx: (rnd() - 0.5) * 0.3, vy: 0.5 + rnd() * 0.7, vz: (rnd() - 0.5) * 0.3, life: 1 + rnd() * 0.8, size: 0.05, sizeEnd: 0.01, r: 1, g: 0.45, b: 0.08, alpha: 0.9 });
      }
    }
    for (const q of lvl.props) {
      if (q.k !== 'shroom' || Math.abs(q.x - p.x) > 12 || Math.abs(q.z - p.z) > 12) continue;
      if (rnd() < 0.035) glow.emit({ x: q.x + (rnd() - 0.5) * 0.3, y: 0.2, z: q.z + (rnd() - 0.5) * 0.3, vx: (rnd() - 0.5) * 0.1, vy: 0.1, vz: (rnd() - 0.5) * 0.1, life: 2.5, size: 0.04, sizeEnd: 0.01, r: 0.5, g: 1, b: 0.75, alpha: 0.6 });
    }
    if (shaftPos && Math.hypot(shaftPos.x - p.x, shaftPos.z - p.z) < 22) {
      for (let k = 0; k < 2; k++) glow.emit({ x: shaftPos.x + (rnd() - 0.5) * 4, y: rnd() * 6, z: shaftPos.z + (rnd() - 0.5) * 4, vx: (rnd() - 0.5) * 0.08, vy: -0.1 - rnd() * 0.1, vz: (rnd() - 0.5) * 0.08, life: 7, size: 0.03 + rnd() * 0.03, sizeEnd: 0.02, r: 0.75, g: 0.85, b: 1, alpha: 0.14 });
    }
    dripT -= 0.07;
    if (dripT <= 0) {
      dripT = 1.4 + rnd() * 3.6;
      for (let k = 0; k < 10; k++) {
        const x = p.x + (rnd() - 0.5) * 13, z = p.z + (rnd() - 0.5) * 13, tx = Math.floor(x), tz = Math.floor(z);
        if (!D.isWalkable(lvl, tx, tz)) continue;
        const byWall = !D.isWalkable(lvl, tx + 1, tz) || !D.isWalkable(lvl, tx - 1, tz) || !D.isWalkable(lvl, tx, tz + 1) || !D.isWalkable(lvl, tx, tz - 1);
        if (!byWall) continue;
        const fx = tx + 0.5, fz = tz + 0.5;
        dust.emit({ x: fx, y: 2.6, z: fz, vy: 0.2, life: 0.72, size: 0.05, sizeEnd: 0.04, r: 0.7, g: 0.8, b: 1, alpha: 0.8, grav: 9.8 });
        after(0.72, () => { ring(fx, fz, [0.5, 0.7, 0.9], 0.36, 0.6, 0.05); if (Math.hypot(fx - G.player.x, fz - G.player.z) < 9) A.drip(); });
        break;
      }
    }
  }

  /* ================================================================
     Main loop
     ================================================================ */
  function loop() {
    const raw = Math.min(clock.getDelta(), 0.05);
    G.fps += (1 / Math.max(raw, 1e-4) - G.fps) * 0.05;
    let dt = raw;
    if (G.hitstop > 0) { G.hitstop -= raw; dt = raw * 0.05; }     // a breath of frozen time when steel connects
    G.shake = Math.max(0, G.shake - raw * 1.8);
    G.time += raw;
    S.uTime.value += dt;
    const t = S.uTime.value;
    S.uFlicker.value = 0.9 + 0.07 * Math.sin(t * 13.1) * Math.sin(t * 7.3) + 0.035 * Math.sin(t * 29.7);
    S.uPulse.value = 0.93 + 0.07 * Math.sin(t * 1.6);

    const st = G.state, p = G.player;
    const playing = st === 'play' || st === 'dead' || st === 'descend';
    if (playing) {
      runTimers(dt);
      if (st === 'play') updateFlow();                 // before the creatures think, so a fresh floor already has its flow field
      if (st !== 'descend') updatePlayer(dt);
      updateEnemies(dt);
      updateProjectiles(dt);
      updatePickups(dt);
      updateInteract(dt);
      updateDescend(dt);
      updateWaves(dt);
    } else if (st === 'title') {
      animatePlayer(dt, false);
    }
    animateMerchant(dt);
    updateAmbient(dt, playing);
    glow.update(dt); dust.update(dt);
    for (const r of rings) {
      if (!r.m.visible) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.m.visible = false; continue; }
      const s = 0.25 + (r.r1 - 0.25) * (1 - Math.pow(1 - k, 2));
      r.m.scale.set(s, 1, s);
      r.m.material.opacity = (1 - k) * 0.6;
    }
    for (const f of flashes) {
      if (f.t <= 0) { f.l.intensity = 0; continue; }
      f.t -= dt;
      f.l.intensity = f.i * Math.pow(Math.max(0, f.t / f.dur), 2);
    }

    /* the lantern swings in the hand that holds it; it is the one shadow-caster */
    pm.lantern.getWorldPosition(V);
    lantern.position.lerp(V, 1 - Math.exp(-24 * raw));
    const dying = p.dead ? Math.max(0, 1 - p.deadT / 1.6) : 1;
    lantern.intensity = 42 * p.lightR * S.uFlicker.value * S.uFlicker.value * dying;
    lantern.distance = 19 * p.lightR;
    fill.position.set(p.x, 1.4, p.z);
    fill.intensity = 2.1 * dying;

    updateCamera(raw, false);
    if (world && world.rockMat) {                // dissolve the rock that stands between the camera and the player
      const u = world.rockMat.userData;
      u.uCutA.value.set(p.x, 0, p.z); u.uCutB.value.copy(camera.position);
    }
    A.tick(raw);

    if (st !== 'title') {
      hud(raw);
      mapT -= raw;
      if (mapT <= 0) { mapT = 0.1; revealMap(); drawMinimap(); }
    }
    renderer.render(scene, camera);
    if (probeQueued) { probeQueued = false; G.debug.pixel = readFrame(); }
  }
  function updateFlow() {
    const p = G.player, tx = Math.floor(p.x), tz = Math.floor(p.z);
    if (!D.isWalkable(lvl, tx, tz)) return;
    const k = tz * lvl.w + tx;
    if (k === lastTile && flow) return;
    lastTile = k;
    flow = D.flowField(lvl, tx, tz);
  }

  /* ================================================================
     Exploration hooks (used by the automated checks; harmless in play)
     ================================================================ */
  G.debug = {
    warp(x, z) { const p = G.player; p.x = x; p.z = z; cam.look.set(x, 0.45, z); updateCamera(0.016, true); },
    info() {
      const p = G.player;
      return { state: G.state, depth: G.depth, seed: G.seed, x: +p.x.toFixed(2), z: +p.z.toFixed(2), hp: p.hp, maxHp: p.maxHp, potions: p.potions, gold: p.gold, gems: p.gems, key: p.hasKey, up: Object.assign({}, p.up),
        dmg: p.dmg, speed: +p.speed.toFixed(2), dashMax: +p.dashMax.toFixed(2), wick: p.wardUsed, waves: waves.filter((w) => w.on).length, waveTotal: waveId, novas: novaN, hearts: pickups.filter((k) => k.kind === 'heart').length,
        merchant: merchant ? { x: +merchant.x.toFixed(2), z: +merchant.z.toFixed(2), dist: +Math.hypot(merchant.x - p.x, merchant.z - p.z).toFixed(2), prompt: $('prompt').classList.contains('on') } : null,
        enemies: enemies.length, awake: enemies.filter((e) => e.awake && !e.dead).length, fps: Math.round(G.fps), buildMs: Math.round(G.buildMs),
        calls: renderer.info.render.calls, tris: renderer.info.render.triangles, cam: camera.position.toArray().map((v) => Math.round(v)), pixel: G.debug.pixel,
        gate: gate ? { x: gate.x, z: gate.z, open: gate.open } : null,
        warden: lvl.wardenPos, boss: lvl.bossPos, start: lvl.start, arena: lvl.arena,
        colliders: solidsAll.length, dynColliders: dynSolids.length };
    },
    key() { G.player.hasKey = true; openGate(); },
    heal() { const p = G.player; p.hp = p.maxHp; },
    hurt(n) { hurtPlayer(n || 1, G.player.x + 0.5, G.player.z); return G.player.hp; },
    foes() { return enemies.filter((e) => !e.dead).map((e) => ({ type: e.type, x: +e.x.toFixed(1), z: +e.z.toFixed(1), hp: e.hp, state: e.state, awake: e.awake })); },
    /* stand beside a landmark of the current floor */
    zoom(d) { cam.distT = U.clamp(d || 15.5, 3, 24); },
    /* stand on the i-th floor tile, nearest the way in first, where rock between it and the camera
       would really hide the player. Found by rendering each candidate with the cut-out switched off
       and comparing the pixels under them with and without them drawn; each floor is scanned once
       per camera direction. (automated checks) */
    wall(i) {
      const p = G.player, u = world.rockMat.userData;
      const yawNow = Math.round(cam.yaw * 1000);
      if (!wallSpots || wallSpots.yaw !== yawNow) {
        const keep = { x: p.x, z: p.z, ax: u.uCutA.value.x, az: u.uCutA.value.z, look: cam.look.clone(), lamp: lantern.position.clone() };
        const cx = Math.round(Math.sin(cam.yaw)), cz = Math.round(Math.cos(cam.yaw)), s = lvl.start, list = [];
        for (let z = 1; z < lvl.h - 1; z++) for (let x = 1; x < lvl.w - 1; x++) {
          if (!D.isWalkable(lvl, x, z)) continue;
          if (D.isWalkable(lvl, x + cx, z + cz) && D.isWalkable(lvl, x + cx * 2, z + cz * 2)) continue;
          if (lvl.props.some((q) => q.r && Math.hypot(q.x - x - 0.5, q.z - z - 0.5) < q.r + 0.45)) continue;
          if (enemies.some((e) => !e.dead && Math.hypot(e.x - x - 0.5, e.z - z - 0.5) < 4)) continue;   // nothing to shove the player mid-reading
          list.push({ x: x + 0.5, z: z + 0.5, d: Math.hypot(x - s.x, z - s.z) });
        }
        list.sort((a, b) => a.d - b.d);
        const found = [];
        u.uCutA.value.set(1e6, 0, 1e6);                                    // a cut centred far away dissolves nothing
        for (const t of list) {
          p.x = t.x; p.z = t.z; p.vx = 0; p.vz = 0; pm.root.position.set(t.x, 0, t.z);
          const ahead = lookAhead(); cam.look.set(t.x + ahead[0], 0.45, t.z + ahead[1]); updateCamera(0.016, true);   // the camera exactly where play would settle it
          lantern.position.set(t.x, 0.95, t.z); fill.position.set(t.x, 1.4, t.z);              // their own light travels with them
          if (heroShows(heroPixels()).filter((v) => !v).length >= 2) found.push(t);       // their screen position, for this camera
        }
        u.uCutA.value.set(keep.ax, 0, keep.az); p.x = keep.x; p.z = keep.z; pm.root.position.set(keep.x, 0, keep.z); cam.look.copy(keep.look); updateCamera(0.016, true);
        lantern.position.copy(keep.lamp); fill.position.set(keep.x, 1.4, keep.z);
        wallSpots = { yaw: yawNow, list: found };
      }
      const t = wallSpots.list[i];
      if (!t) return null;
      G.debug.warp(t.x, t.z);
      return [t.x, t.z, wallSpots.list.length];
    },
    /* is the player actually in view? Compares the pixels under their head, chest, hips and knees
       across renders with and without them drawn. "covered": the points the rock would hide with
       the camera cut-out switched off. "clear": the points where they really show. */
    seen() {
      const p = G.player, u = world.rockMat.userData, grab = heroPixels();
      p.vx = 0; p.vz = 0;
      const ax = u.uCutA.value.x, az = u.uCutA.value.z;
      u.uCutA.value.set(1e6, 0, 1e6);
      const blind = heroShows(grab);
      u.uCutA.value.set(ax, 0, az);
      const now = heroShows(grab);
      return { covered: blind.filter((v) => !v).length, clear: now.filter(Boolean).length, of: now.length, hiddenNow: now.map((v, k) => (v ? -1 : k)).filter((k) => k >= 0) };
    },
    go(place) {
      let x = lvl.start.x, z = lvl.start.z;
      const first = (k) => lvl.props.find((q) => q.k === k), haz = (k) => lvl.hazards.find((q) => q.kind === k);
      if (place === 'gate' && gate) { x = gate.x; z = gate.z + 2.2; }
      else if (place === 'warden' && lvl.wardenPos) { x = lvl.wardenPos.x + 2.4; z = lvl.wardenPos.z + 2.4; }
      else if (place === 'boss' && lvl.bossPos) { x = lvl.bossPos.x + 4.5; z = lvl.bossPos.z + 4.5; }
      else if (place === 'vault' && lvl.vaultPos) { x = lvl.vaultPos.x + 2; z = lvl.vaultPos.z + 2; }
      else if (place === 'lava' && haz('lava')) { x = haz('lava').x; z = haz('lava').z + haz('lava').r + 1.6; }
      else if (place === 'water' && haz('water')) { x = haz('water').x; z = haz('water').z + 2.2; }
      else if (place === 'crystal' && first('crystal')) { x = first('crystal').x; z = first('crystal').z + 2.4; }
      else if (place === 'urn') { const u = urns.find((q) => q.alive); if (u) { x = u.x; z = u.z + 1.3; } }
      else if (place === 'chest') { const c = chests.find((q) => !q.open); if (c) { x = c.x; z = c.z + 2.4; } }
      else if (place === 'merchant' && merchant) { x = merchant.x + Math.sin(merchant.rot) * 1.5; z = merchant.z + Math.cos(merchant.rot) * 1.5; }
      G.debug.warp(x, z);
      return [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
    },
    slay() { for (const e of enemies.slice()) if (!e.dead && e.awake) killFoe(e); return G.stats.kills; },
    /* the shop, for the automated checks: gold(30) and gems(5) fill the purse; shop() lists the wares and their state;
       buy('whet') buys through the same door a click on the menu goes through */
    gold(n) { const p = G.player; p.gold += n || 50; if (G.state === 'shop') renderShop(); return p.gold; },
    gems(n) { const p = G.player; p.gems += n || 10; if (G.state === 'shop') renderShop(); return p.gems; },
    open() { return openShop(); },
    shop() { return STOCK.map((it) => ({ id: it.id, group: it.group, price: it.group === 'relic' ? it.shards + ' shards' : priceOf(it) + ' coins', state: wareState(it) })); },
    buy(id) { return buy(STOCK.some((it) => it.id === id) ? id : ''); },
    /* read the frame back from the GPU at nine points (automated checks) */
    probe() { probeQueued = true; },
    /* what lights the scene: switch each source off in turn and read the average brightness
       (0..255) of the middle of the frame back from the GPU, HUD excluded. One extra frame each. */
    lights() {
      const list = [];
      scene.traverse((o) => { if (o.isLight && o.intensity > 0) list.push(o); });
      const fl = S.uFlicker.value, pl = S.uPulse.value;
      const gl = renderer.getContext(), w = renderer.domElement.width, h = renderer.domElement.height;
      const buf = new Uint8Array(w * h * 4);
      const read = () => {
        renderer.render(scene, camera);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        let sum = 0, n = 0;
        for (let y = Math.floor(h * 0.32); y < Math.floor(h * 0.9); y++) for (let x = Math.floor(w * 0.17); x < Math.floor(w * 0.82); x++) {
          const i = (y * w + x) * 4; sum += (buf[i] + buf[i + 1] + buf[i + 2]) / 3; n++;
        }
        return Math.round(sum / n);
      };
      const out = { full: read(), without: {} };
      for (const l of list) {
        const i = l.intensity, name = (l.isHemisphereLight ? 'hemi' : l.isSpotLight ? 'spot' : 'point') + ' (' + i.toFixed(1) + ')';
        l.intensity = 0; out.without[name] = read(); l.intensity = i;
      }
      S.uFlicker.value = 0; S.uPulse.value = 0; out.without.baked = read();
      S.uFlicker.value = fl; S.uPulse.value = pl;
      /* the baked glow actually stored in the floor mesh: median / mean / max */
      const aw = world.group.children[0].geometry.attributes.aWarm.array, ak = world.group.children[0].geometry.attributes.aCool.array, vals = [];
      let sum = 0;
      for (let v = 0; v < aw.length; v += 3) { const e = aw[v] + aw[v + 1] + aw[v + 2] + ak[v] + ak[v + 1] + ak[v + 2]; vals.push(e); sum += e; }
      vals.sort((a, b) => a - b);
      out.bakedFloor = { median: +vals[vals.length >> 1].toFixed(3), p90: +vals[Math.floor(vals.length * 0.9)].toFixed(3), mean: +(sum / vals.length).toFixed(3), flicker: +fl.toFixed(3), pulse: +pl.toFixed(3) };
      /* glow uniforms of the world meshes, and what a floor vertex carries: [r, g, b] of uWarm / uCool */
      out.worldUniforms = world.group.children.map((m) => { const u = m.material.userData; return u.uWarm ? [u.uWarm.value.r, u.uWarm.value.g, u.uWarm.value.b, u.uCool.value.r, u.uCool.value.g, u.uCool.value.b].map((v) => +v.toFixed(3)) : null; });
      const fa = world.group.children[0].geometry.attributes;
      out.floorVertex = { color: [fa.color.array[0], fa.color.array[1], fa.color.array[2]].map((v) => +v.toFixed(4)), warm: [fa.aWarm.array[0], fa.aWarm.array[1], fa.aWarm.array[2]].map((v) => +v.toFixed(3)), matColor: world.group.children[0].material.color.getHexString(), emissive: world.group.children[0].material.emissive.getHexString(), exposure: renderer.toneMappingExposure };
      return out;
    }
  };
  let probeQueued = false;
  /* the pixels under the player's head, chest, hips and knees, read back from the GPU, and whether
     the player is what shows in each (a render with them hidden, for comparison). Automated checks. */
  function heroPixels() {
    const p = G.player, gl = renderer.getContext(), w = renderer.domElement.width, h = renderer.domElement.height;
    camera.updateMatrixWorld();                                           // the camera may have moved since the last render
    const pts = [1.25, 1.0, 0.8, 0.6, 0.4].map((y) => { V.set(p.x, y, p.z).project(camera); return [U.clamp(Math.floor((V.x * 0.5 + 0.5) * w), 0, w - 1), U.clamp(Math.floor((0.5 - V.y * 0.5) * h), 0, h - 1)]; });   // [x, y from the top]
    return () => {
      renderer.render(scene, camera);
      return pts.map(([x, y]) => { const b = new Uint8Array(4); gl.readPixels(x, h - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return b[0] + ',' + b[1] + ',' + b[2]; });
    };
  }
  function heroShows(grab) {
    const a = grab();
    pm.root.visible = false; const b = grab(); pm.root.visible = true;
    return a.map((c, k) => c !== b[k]);
  }
  function readFrame() {
    const gl = renderer.getContext(), w = renderer.domElement.width, h = renderer.domElement.height, b = new Uint8Array(4), out = [];
    for (const fy of [0.25, 0.5, 0.75]) for (const fx of [0.25, 0.5, 0.75]) {
      gl.readPixels(Math.floor(w * fx), Math.floor(h * (1 - fy)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
      out.push(b[0] + ',' + b[1] + ',' + b[2]);
    }
    return { size: w + 'x' + h, rgb: out };
  }
})(window);
