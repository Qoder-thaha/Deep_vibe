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
  const C = ED.content, SV = ED.save, FX = ED.vfx;
  const TAU = U.TAU, rnd = Math.random;
  const $ = (id) => document.getElementById(id);

  /* creatures, items and wares are data: see content.js */
  const FOES = C.FOES;
  const UPG_MAX = {};
  for (const it of C.ITEMS) UPG_MAX[it.id] = it.max;
  const item = C.item;
  /* The Wickwright's stock on a depth: everything whose tier has been reached. A floor hands
     out roughly 185 to 300 coins and 13 to 18 shards, so no single price is out of reach of
     one floor's haul. Gear is priced per level; relics take shards and nothing else. */
  let stock = [];
  const DASH_SPEED = 15, DASH_TIME = 0.17, DASH_CD = 0.8, PLAYER_R = 0.3, PLAYER_PROP_R = 0.27, CAM_PITCH = 0.96, CAM_PITCH_MAX = 1.4;
  const ELDER_GLOW = [0.35, 0.16, 0.7];                    // elders below the first court carry a violet light in them

  const G = ED.game = {
    state: 'title', depth: 1, seed: 1, time: 0, fps: 60, hitstop: 0, shake: 0, victory: false,
    stats: { kills: 0, gold: 0, gems: 0, t0: 0 }, player: null, level: null, enemies: null, buildMs: 0,
    checkpoint: null,                                     // the run as it stood on arriving at this depth
    retries: 0, hints: {}                                 // how many times this depth has been retried; which hints were already given
  };

  let renderer, scene, camera, clock;
  let hemi, lantern, fill;
  const flashes = [];
  let lvl, world, flow = null, lastTile = -1;
  let enemies = [], pickups = [], projectiles = [], spikes = [], chests = [], urns = [], gate = null, timers = [];
  let thrown = [], sparks = [], zones = [], sparksFired = 0;   // hurled flasks, the wisp's sparks, patches of fire and spores
  let solidsAll = [], foeSolids = [], dynSolids = [], levelMats = [], levelGeos = [];
  let foeSolidsExtra = [];
  let descendAt = null;                                  // where the current descent started (the gate may be replaced by then)
  let urnMesh = null;
  let wisp = null;                                       // the Cinder Wisp: its model, its halo, and how long until its next spark
  let profile = null;                                    // the player's record across runs: deepest depth, creatures met, items found
  let thrownMats = {}, sparkMat = null;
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
  const cam = { yaw: Math.PI / 4, yawT: Math.PI / 4, dist: 15.5, distT: 15.5, look: null, pitch: CAM_PITCH, goal: CAM_PITCH, hold: 0, relax: 0, probeT: 0 };
  const keys = {};
  let wantAttack = false, wantDash = false, wantPotion = false, wantThrow = null;
  const mouse = { nx: 0, ny: 0, wx: 0, wz: 0, lastMove: -99 };
  let explored = null, mmBase = null, mmCtx = null, mmImg = null, mmShow = null, mmFloor = [90, 90, 90], mmWall = [20, 20, 24], mmPave = [120, 120, 126], mmPit = [3, 3, 7];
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
    bindActs();
    for (let i = 0; i < 8; i++) { const m = M.ring(0xffffff); scene.add(m); rings.push({ m, t: 0, dur: 1, r0: 0, r1: 1 }); }

    pm = M.player(); pm.root.rotation.order = 'YXZ'; scene.add(pm.root);
    bakeOut = { warm: new THREE.Color(), cool: new THREE.Color() };
    /* fire, frost and potion effects (js/vfx.js): it only draws, and asks the game for a few positions */
    FX.init({
      scene, camera, audio: A,
      floorY: (x, z) => (world && world.floorHeight ? world.floorHeight(x, z) : 0),
      player: () => G.player, pm: () => pm,
      bottleMouth: (o) => { V2.set(0, 0.29, 0); pm.potionBottle.localToWorld(V2); o[0] = V2.x; o[1] = V2.y; o[2] = V2.z; },
      headPos: (o) => { pm.head.getWorldPosition(V3); o[0] = V3.x; o[1] = V3.y - 0.04; o[2] = V3.z; }
    });

    /* treasure is drawn with instancing: one draw call per kind */
    const mk = (kind, geo, cap, mat) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.count = 0; mesh.castShadow = false; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      inst[kind] = { mesh, cap, list: [], groundOffset: pickupGroundOffset(geo, kind === 'gemv' ? 'gem' : kind) };
    };
    const lit = M.material({ roughness: 0.3 });
    mk('coin', M.coinGeo(), 320, lit); mk('gem', M.gemGeo(false), 80, lit); mk('gemv', M.gemGeo(true), 40, lit);
    mk('heart', M.heartGeo(), 40, lit); mk('potion', M.potionGeo(), 30, lit); mk('key', M.keyGeo(), 4, lit);
    mk('fire', M.fireGeo(), 12, lit); mk('frost', M.frostGeo(), 12, lit);

    /* the Cinder Wisp waits out of sight until its relic is bought */
    wisp = { m: M.wisp(), id: -1, t: 0 };
    wisp.m.root.visible = false;
    scene.add(wisp.m.root);

    buildHUD();
    bindInput();
    onResize();
    addEventListener('resize', onResize);

    const q = new URLSearchParams(location.search);
    profile = SV.loadProfile();
    /* a link with a seed or a depth is for exploring: it never reads, or overwrites, a player's checkpoint */
    const exploring = q.has('auto') || q.has('depth') || q.has('seed');
    G.exploring = exploring;
    const saved = exploring ? null : SV.loadRun();
    newPlayer();
    if (saved) {
      restoreRun(saved);                                 // the saved depth waits behind the title screen
      G.checkpoint = saved;                              // and is what the waystone brings you back to: a run continued is a run that can be retried
      loadDepth(saved.depth, false);
      showTitle(true);
    } else {
      G.seed = (parseInt(q.get('seed'), 10) || ((rnd() * 2147483647) | 0)) >>> 0;
      loadDepth(U.clamp(parseInt(q.get('depth'), 10) || 1, 1, 40));
      if (q.has('auto')) startPlay(true); else showTitle(false);
    }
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
    FX.setScale(s);
  }
  /* what the creatures in foes.js may do: a handful of verbs, and the few things they need to know to use them.
     Bound during boot, once the particle pools exist. */
  function bindActs() {
    ED.acts = {
      G, U, D, S, TAU, PLAYER_R, rnd, glow, dust, A, steer, stepFoe, face, seePlayer, hurtPlayer, shoot, ring, burst, puff, flash,
      notices, lurk, aimAngle, alertFoes,
      freeTile: (x, z) => D.isWalkable(lvl, Math.floor(x), Math.floor(z)) && !lvl.solid[Math.floor(z) * lvl.w + Math.floor(x)]
    };
  }

  /* ================================================================
     HUD
     ================================================================ */
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20.5C7 16 2.5 12.5 2.5 8.2 2.5 5.3 4.7 3.5 7.1 3.5 9 3.5 10.8 4.6 12 6.4 13.2 4.6 15 3.5 16.9 3.5 19.3 3.5 21.5 5.3 21.5 8.2 21.5 12.5 17 16 12 20.5Z"/></svg>';
  const ICON = {
    coin: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#e0a93c" stroke="#8a5f14" stroke-width="1.4"/><circle cx="10" cy="10" r="4.4" fill="none" stroke="#8a5f14" stroke-width="1.2"/></svg>',
    gem: '<svg viewBox="0 0 20 20"><path d="M10 1.5 17 7.5 10 18.5 3 7.5Z" fill="#4fd2ff" stroke="#1b6f8c" stroke-width="1.2"/><path d="M3 7.5h14M10 1.5 7 7.5l3 11 3-11-3-6" fill="none" stroke="#c8f1ff" stroke-width=".8"/></svg>',
    flask: '<svg viewBox="0 0 20 20"><path d="M8 2h4v5l4.2 7.4A2.6 2.6 0 0 1 14 18.4H6a2.6 2.6 0 0 1-2.2-4L8 7Z" fill="#cfe3ea" stroke="#5b7a86" stroke-width="1.2"/><path d="M6.3 12h7.4l1.6 2.8a1.6 1.6 0 0 1-1.3 2.6H6a1.6 1.6 0 0 1-1.3-2.6Z" fill="#e5484d"/></svg>',
    fire: '<svg viewBox="0 0 20 20"><path d="M8 2h4v5l3.6 6.3A2.7 2.7 0 0 1 13.2 17.4H6.8a2.7 2.7 0 0 1-2.4-4.1L8 7Z" fill="#cfe3ea" stroke="#5b7a86" stroke-width="1.2"/><path d="M6.2 12h7.6l1.3 2.3a1.6 1.6 0 0 1-1.4 2.6H6.3a1.6 1.6 0 0 1-1.4-2.6Z" fill="#e8702a"/><path d="M10 6.6c1 1.4.3 2-.3 2.7" fill="none" stroke="#ffd27a" stroke-width="1.1" stroke-linecap="round"/></svg>',
    frost: '<svg viewBox="0 0 20 20"><path d="M8 2h4v5l3.6 6.3A2.7 2.7 0 0 1 13.2 17.4H6.8a2.7 2.7 0 0 1-2.4-4.1L8 7Z" fill="#cfe3ea" stroke="#5b7a86" stroke-width="1.2"/><path d="M6.2 12h7.6l1.3 2.3a1.6 1.6 0 0 1-1.4 2.6H6.3a1.6 1.6 0 0 1-1.4-2.6Z" fill="#5fb8e8"/><path d="M10 12.6v3.2M8.6 13.4l2.8 1.6M11.4 13.4l-2.8 1.6" fill="none" stroke="#eaf7ff" stroke-width=".9" stroke-linecap="round"/></svg>',
    bag: '<svg viewBox="0 0 20 20"><path d="M4 8.5h12l1 8.5H3Z" fill="#c9a27a" stroke="#5b7a86" stroke-width="1.2"/><path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5M10 11.5v3M8.3 13h3.4" fill="none" stroke="#5b7a86" stroke-width="1.2" stroke-linecap="round"/></svg>',
    key: '<svg viewBox="0 0 20 20"><circle cx="6" cy="6" r="3.2" fill="none" stroke="#e8b86a" stroke-width="2"/><path d="M8.4 8.4 16.4 16.4M13 13l2.4-2.4M15.4 15.4l2-2" fill="none" stroke="#e8b86a" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  let lastHearts = '';
  function buildHUD() {
    $('stats').innerHTML =
      `<div id="hearts"></div><div id="dashbar"><i id="dashfill"></i></div>` +
      `<div class="row"><span class="ico">${ICON.coin}</span><span id="gold">0</span></div>` +
      `<div class="row"><span class="ico">${ICON.gem}</span><span id="gems">0</span></div>` +
      `<div class="row"><span class="ico">${ICON.flask}</span><span id="potions">1</span><kbd>F</kbd></div>` +
      `<div class="row" id="firerow" style="display:none"><span class="ico">${ICON.fire}</span><span id="fire">0</span><kbd>G</kbd></div>` +
      `<div class="row" id="frostrow" style="display:none"><span class="ico">${ICON.frost}</span><span id="frost">0</span><kbd>H</kbd></div>` +
      `<div class="row" id="keyrow" style="display:none"><span class="ico">${ICON.key}</span><span>Ember Key</span></div>` +
      `<div class="row" id="bagrow"><span class="ico">${ICON.bag}</span><span>Satchel</span><kbd>I</kbd></div>` +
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
  /* the chips under the purse show the newest of what is carried; the satchel (I) lists all of it */
  const HUD_CHIPS = 8;
  function renderUpgrades() {
    const names = C.ITEMS.filter((it) => (it.kind === 'gear' || it.kind === 'relic') && G.player.up[it.id]);
    const shown = names.slice(-HUD_CHIPS);
    $('upgrades').innerHTML = shown.map((it) => `<span class="chip${it.kind === 'relic' ? ' relic' : ''}">${it.name}${G.player.up[it.id] > 1 ? ' ×' + G.player.up[it.id] : ''}</span>`).join('') +
      (names.length > HUD_CHIPS ? `<span class="chip more">+${names.length - HUD_CHIPS}</span>` : '');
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
    return `Depth ${ED.roman(G.depth)} · ${lvl.info.name}`;
  }
  /* what the Wickwright only just began to stock: the items this depth uncovers */
  const newWares = () => stock.filter((it) => it.tier === G.depth && (it.kind !== 'consumable' || !G.player[it.id + 'Max']));
  function objective() {
    const p = G.player;
    if (lvl.isBoss) return bossSeen ? `Slay <b>the Hollow King</b>` : `Something waits in the dark — find <b>the Hollow King</b>`;
    if (!p.hasKey) return `Hunt down <b>the Warden</b> and take the Ember Key`;
    const fresh = newWares().filter((it) => wareState(it) === 'ok');
    if (fresh.length) return `New at <b>the Wickwright's</b> stall this depth: ${fresh[0].name}${fresh.length > 1 ? ` and ${fresh.length - 1} more` : ''} — or <b>descend</b>`;
    return canAffordAnything() ? `Trade at <b>the Wickwright's</b> stall, or <b>descend</b> through the unsealed shaft` : `The way is open — <b>descend</b> through the unsealed shaft`;
  }
  function hud(dt) {
    const p = G.player;
    renderHearts();
    $('gold').textContent = p.gold; $('gems').textContent = p.gems; $('potions').textContent = `${p.potions}/${p.maxPotions}`;
    $('firerow').style.display = p.fireMax ? 'flex' : 'none';
    $('frostrow').style.display = p.frostMax ? 'flex' : 'none';
    if (p.fireMax) $('fire').textContent = `${p.fire}/${p.fireMax}`;
    if (p.frostMax) $('frost').textContent = `${p.frost}/${p.frostMax}`;
    $('dashfill').style.transform = `scaleX(${U.clamp(1 - p.dashCd / p.dashMax, 0, 1)})`;
    $('keyrow').style.display = p.hasKey ? 'flex' : 'none';
    $('prompt').classList.toggle('on', G.state === 'play' && !!merchant && Math.hypot(merchant.x - p.x, merchant.z - p.z) < 2.6);
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.12;
    $('objective').innerHTML = objective();
    const b = bossRef && !bossRef.dead && (bossRef.type === 'king' ? bossSeen : bossRef.awake);
    $('bossbar').classList.toggle('on', !!b);
    if (b) { $('bossname').textContent = bossRef.def.name; $('bossfill').style.transform = `scaleX(${U.clamp(bossRef.hp / bossRef.maxHp, 0, 1)})`; }
    if (G.state === 'play') { hintT += 0.12; if (hintT > 14) $('hint').classList.add('faded'); }
  }

  /* ================================================================
     Input
     ================================================================ */
  function bindInput() {
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      if (G.state === 'shop') { if (k === 'escape' || k === 'e' || k === 'q' || k === 'i' || k === 'tab') closeShop(); return; }   // the world waits while you trade
      if (G.state === 'inv') { if (k === 'escape' || k === 'i' || k === 'tab') closeInventory(); return; }                     // ...and while you take stock
      keys[k] = true;
      if (k === ' ') wantAttack = true;
      else if (k === 'shift') wantDash = true;
      else if (k === 'f' || k === '1') wantPotion = true;
      else if (k === 'g') wantThrow = 'fire';
      else if (k === 'h') wantThrow = 'frost';
      else if (k === 'i' || k === 'tab') openInventory();
      else if (k === 'q') cam.yawT += Math.PI / 2;
      else if (k === 'e') { if (!openShop()) cam.yawT -= Math.PI / 2; }
      else if (k === 'm') { const m = A.toggleMute(); toast(m ? 'Sound off' : 'Sound on'); }
      else if (k === 'r' && (G.state === 'dead' || (G.state === 'end' && !G.victory))) { $('end').classList.remove('on'); retryCheckpoint(); }   // back to the waystone, from the death screen too
      else if (k === 'escape') togglePause();
      if (G.state === 'title' && (k === 'enter' || k === ' ')) startPlay();
    });
    addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
    addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
    /* a window that goes to the background takes the game with it: nothing moves while nobody is looking */
    document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') togglePause(); });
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
    /* a click anywhere on the title carries on from the checkpoint, or begins; the buttons say which */
    $('start').addEventListener('click', (e) => { if (!e.target.closest('button')) startPlay(); });
    $('btn-continue').addEventListener('click', (e) => { e.stopPropagation(); if (G.state === 'title') startPlay(); });
    $('btn-new').addEventListener('click', (e) => { e.stopPropagation(); if (G.state !== 'title') return; $('start').classList.add('hidden'); newRun(); });
    $('shopbox').addEventListener('click', (e) => { const w = e.target.closest('.ware'); if (w && G.state === 'shop') buy(w.dataset.ware); });
    $('btn-again').addEventListener('click', () => { if (G.state !== 'end') return; $('end').classList.remove('on'); newRun(); });
    $('btn-retry').addEventListener('click', () => { if (G.state !== 'end') return; $('end').classList.remove('on'); retryCheckpoint(); });
    $('btn-more').addEventListener('click', () => { if (G.state !== 'end') return; $('end').classList.remove('on'); resumePlay(); });
    $('inv').addEventListener('click', (e) => { if (e.target.id === 'inv' || e.target.closest('#inv-close')) closeInventory(); });
  }
  /* back into the dark from any screen: nothing queued on the way out may fire */
  function resumePlay() {
    flushInput();
    /* an invisible title/end button must never keep keyboard focus into play (Space would press it again) */
    const ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur();
    $('hud').classList.remove('hidden');
    $('hint').classList.remove('faded'); hintT = 0;
    G.state = 'play';
  }
  function flushInput() { for (const k in keys) keys[k] = false; wantAttack = wantDash = wantPotion = false; wantThrow = null; }
  function togglePause() {
    const f = $('fade');
    if (G.state === 'play') { G.state = 'pause'; flushInput(); $('fade-title').textContent = 'Paused'; $('fade-sub').textContent = 'Press Esc to go back into the dark · your progress is kept at each depth\'s waystone'; f.classList.remove('clear'); f.classList.add('text'); }
    else if (G.state === 'pause') { resumePlay(); f.classList.add('clear'); f.classList.remove('text'); }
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
  /* ----------------------------------------------------------------
     Keeping the adventurer in view without cutting holes in the rock.
     The camera looks down at CAM_PITCH. When rock would stand between it and the adventurer's body, the camera
     lifts toward a more top-down view -- only as far as it must -- and settles back when the way is clear.
     Rock rises with its distance from open floor (the same curve the mesh is built from), so the height of
     the rock at any point is known; a sight line from the adventurer's feet, chest and head (and a little to
     either side) toward the camera is clear if it passes over all of it.
     ---------------------------------------------------------------- */
  /* the height of the rock at a point, read from the very grid the rock mesh was built from (build.js makes lvl.rockHeights) */
  function rockTop(x, z) {
    const W = lvl.w, H = lvl.h, HH = lvl.rockHeights;
    const tx = Math.floor(x), tz = Math.floor(z);
    if (tx < 0 || tz < 0 || tx >= W || tz >= H) return 3.4;
    if (!HH || lvl.tiles[tz * W + tx] === D.FLOOR || lvl.tiles[tz * W + tx] === D.CHASM) return 0;
    const HW = 2 * W + 1, gx = x * 2, gz = z * 2, i0 = Math.min(2 * W - 1, Math.floor(gx)), j0 = Math.min(2 * H - 1, Math.floor(gz)), u = gx - i0, v = gz - j0;
    const a = HH[j0 * HW + i0], b = HH[j0 * HW + i0 + 1], c = HH[(j0 + 1) * HW + i0], d = HH[(j0 + 1) * HW + i0 + 1];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  /* The camera tilts only when the adventurer is COMPLETELY hidden from it: every part of the body -- feet to head, left to
     right -- behind rock. While any of them can be seen, it does nothing. When the whole body is hidden it lifts, only as far as
     it must for the chest and head to be seen, and then holds there (the need depends only on where the adventurer stands,
     so there is no flicker). The sight lines run from the body to where the camera would really be at each tilt. */
  function pitchNeeded(px, pz) {
    const TOL = -0.3, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), BODY = [0.15, 0.5, 0.9, 1.3, 1.6], SIDES = [-0.25, 0, 0.25];
    /* is the body point (height yb, sideways offset sd) hidden by rock when the camera is tilted to `pitch`?
       A sight line has to clear the rock by TOL's worth to count as seeing it: skimming a crest is not seeing it. */
    const hidden = (pitch, yb, sd) => {
      const hd = cam.dist * Math.cos(pitch), h = cam.dist * Math.sin(pitch);
      const vx = cam.look.x + sy * hd - px, vz = cam.look.z + cy * hd - pz, len = Math.hypot(vx, vz);
      if (len < 0.05) return false;
      const ux = vx / len, uz = vz / len, ox = px - uz * sd, oz = pz + ux * sd, tn = (h - yb) / len;
      for (let s = 0.12; s < len && yb + s * tn < 3.7; s += 0.12) if (yb + s * tn + TOL < rockTop(ox + ux * s, oz + uz * s)) return true;
      return false;
    };
    const anySeen = (pitch) => { for (const yb of BODY) for (const sd of SIDES) if (!hidden(pitch, yb, sd)) return true; return false; };
    if (anySeen(CAM_PITCH)) return CAM_PITCH;                                       // some of the adventurer shows: leave the camera alone
    for (let pitch = CAM_PITCH + 0.04; pitch < CAM_PITCH_MAX; pitch += 0.04) {
      if (!hidden(pitch, 1.3, 0) && !hidden(pitch, 0.9, 0)) return pitch;           // chest and head in view again
    }
    return CAM_PITCH_MAX;
  }
  function updateCamera(dt, snap) {
    const p = G.player;
    cam.probeT -= dt;
    if (snap || cam.probeT <= 0) {
      cam.probeT = 0.05;
      const need = pitchNeeded(p.x, p.z);
      if (snap) { cam.goal = need; cam.hold = 0; cam.relax = 0; }
      else if (need > cam.goal + 0.02) { cam.relax = 0; cam.hold += 0.05; if (cam.hold >= 0.15) cam.goal = need; }          // lifts once the body has been hidden for a moment
      else { cam.hold = 0; if (need < cam.goal - 0.02) { cam.relax += 0.05; if (cam.relax >= 0.5) cam.goal = Math.max(need, cam.goal - 0.025); } else cam.relax = 0; }   // and comes back down, gently, once it has been in view for half a second
    }
    cam.pitch = snap ? cam.goal : U.damp(cam.pitch, cam.goal, cam.goal > cam.pitch ? 6 : 2.5, dt);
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
    const hd = cam.dist * Math.cos(cam.pitch), h = cam.dist * Math.sin(cam.pitch);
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
    for (const t of thrown) { if (t.glow >= 0) glow.kill(t.glow); scene.remove(t.mesh); }      // what was in the air belongs to the floor it was thrown on
    for (const s of sparks) { if (s.glow >= 0) glow.kill(s.glow); scene.remove(s.mesh); }
    if (wisp) { if (wisp.id >= 0) glow.kill(wisp.id); wisp.id = -1; wisp.m.root.visible = false; }
    for (const k in inst) { inst[k].list.length = 0; inst[k].mesh.count = 0; }
    if (gate) { scene.remove(gate.m.root, gate.light); gate = null; }
    if (urnMesh) { scene.remove(urnMesh); urnMesh.geometry.dispose(); urnMesh.material.dispose(); urnMesh = null; }
    if (shaftMesh) { scene.remove(shaftMesh, shaftLight, shaftLight.target); shaftMesh.geometry.dispose(); shaftMesh.material.dispose(); shaftMesh = null; shaftLight = null; shaftPos = null; }
    if (world) { scene.remove(world.group); world.dispose(); world = null; }
    for (const m of levelMats) m.dispose();
    for (const g of levelGeos) g.dispose();
    levelMats = []; levelGeos = [];
    enemies = []; pickups = []; projectiles = []; spikes = []; chests = []; urns = []; timers = []; torchGlows.length = 0;
    thrown = []; sparks = []; zones = [];
    dynSolids = []; foeSolidsExtra = []; solidsAll = []; foeSolids = [];   // colliders belong to the floor that made them
    descendAt = null; flow = null; lastTile = -1;
    glow.clear(); dust.clear(); FX.clear();
    for (const r of rings) { r.t = 0; r.m.visible = false; }
    for (const f of flashes) { f.t = 0; f.l.intensity = 0; }
    bossRef = null; bossSeen = false;
    A.boss = false;
    merchant = null;
    wallSpots = null;
    if (G.state === 'shop') closeShop();
    for (const w of waves) { w.on = false; w.m.visible = false; }
  }

  /* the soft halo drawn around each kind of light source: colour, brightness, size */
  const HALO = (g, pal) => g.kind === 'torch' ? [1.0, 0.56, 0.2, 0.34, 0.85] : g.kind === 'lamp' ? [1.0, 0.6, 0.24, 0.26, 0.5]
    : g.kind === 'crystal' ? [pal.c[0] + 0.1, pal.c[1] + 0.05, pal.c[2] + 0.1, 0.2, 1.1 * g.s]
    : g.kind === 'way' ? [0.4, 1.0, 0.85, 0.3, 1.2] : g.kind === 'mist' ? [0.7, 0.85, 1.0, 0.14, 1.7 * g.s] : [1.0, 0.42, 0.1, 0.09, 2.0 * g.s];

  function loadDepth(depth, checkpoint) {
    clearLevel();
    const t0 = performance.now();
    G.depth = depth;
    lvl = D.generate(G.seed, depth);
    world = ED.buildWorld(lvl);
    G.level = lvl; G.enemies = enemies;
    scene.add(world.group);
    const pal = ED.palettes[lvl.pi], bio = C.BIOMES[lvl.pi], W = lvl.w, p = G.player;
    stock = C.stockFor(depth);

    /* the air of this stratum: what the dark is made of, and how much light reaches even unlit corners.
       Every court below the first is a little darker and a little closer. */
    const deep = 1 + 0.13 * lvl.info.cycle;
    scene.fog.color.setHex(bio.fog); scene.background.setHex(bio.fog);
    scene.fog.density = (bio.fogDensity > 0 ? bio.fogDensity : 0.011) * deep;   // a fog that is not a number blacks out every lit pixel: never trust the data blindly
    hemi.color.setHex(bio.sky); hemi.groundColor.setHex(bio.ground); hemi.intensity = bio.hemi / deep;
    if (A.setStratum) A.setStratum(lvl.pi, lvl.info.cycle);

    /* soft halos around every light source (one draw call for all of them) */
    for (const g of world.glows) {
      const c = HALO(g, pal);
      const id = glow.emit({ x: g.x, y: g.y, z: g.z, r: c[0], g: c[1], b: c[2], alpha: c[3], size: c[4], sizeEnd: c[4], life: 1e9, hold: true });
      if (g.kind === 'torch' || g.kind === 'lamp') torchGlows.push({ id, a: c[3], ph: rnd() * 20 });
    }

    /* the Wickwright is always camped in the first chamber, however deep you go */
    if (lvl.merchant) {
      if (!merchM) { merchM = M.merchant(); scene.add(merchM.root); }
      merchM.root.position.set(lvl.merchant.x, MERCH_Y, lvl.merchant.z); merchM.root.rotation.set(0, lvl.merchant.rot, 0); merchM.root.visible = true;
      merchant = { m: merchM, x: lvl.merchant.x, z: lvl.merchant.z, rot: lvl.merchant.rot };
    } else if (merchM) merchM.root.visible = false;

    /* the light that falls from the way you came: daylight at the Mouth, something else below */
    const sp = lvl.props.find((x) => x.k === 'shaft');
    if (sp) {
      shaftPos = sp;
      shaftMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.8, 16, 28, 1, true), ED.makeShaft(bio.beam));
      shaftMesh.position.set(sp.x, 8, sp.z); shaftMesh.renderOrder = 8;
      shaftLight = new THREE.SpotLight(new THREE.Color(bio.beam[0], bio.beam[1], bio.beam[2]), 90, 24, 0.34, 0.75, 2);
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
        dynSolids.push(solid); foeSolidsExtra.push(solid);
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
      } else if (q.k === 'spike' || q.k === 'vent' || q.k === 'rune') {
        /* three kinds of trap: bone spikes that spring underfoot, fire vents that breathe on their own, and rune plates that wake */
        const m = q.k === 'spike' ? M.spikes() : q.k === 'vent' ? M.vent() : M.rune();
        m.root.position.set(q.x, q.k === 'spike' ? -0.62 : 0, q.z);
        scene.add(m.root); levelMats.push(m.mat);
        spikes.push({ x: q.x, z: q.z, kind: q.k, state: 'idle', t: q.k === 'vent' ? q.t : rnd() * 0.5, m });
      }
    }
    /* Pickups must be placed against the complete set of map and dynamic obstacles. */
    solidsAll = world.solids.concat(dynSolids);
    for (const pk of lvl.pickups) addPickup(pk.k, pk.x, pk.z, false);
    for (const en of lvl.enemies) addFoe(en.type, en.x, en.z, undefined, { elder: en.elder, homeTiles: en.homeTiles });
    foeSolids = world.solids.concat(foeSolidsExtra);
    foeSolidsExtra = [];

    /* the adventurer arrives */
    p.x = lvl.start.x; p.z = lvl.start.z; p.vx = p.vz = 0; p.lastX = p.x; p.lastZ = p.z;
    p.atkT = 0; p.dashT = 0; p.dashCd = 0; p.hurtT = 0; p.dead = false; p.hasKey = false; p.descT = 0; p.y = 0;
    p.safeT = 0; p.windT = 0; p.slowT = 0; p.combo = 0; p.comboT = 0; p.wispT = 1.5;
    p.dropT = G.arriveDrop ? 0.45 : 0;                 // arriving from above: fall the last stretch
    G.arriveDrop = false;
    p.wardUsed = false;                                // the Undying Wick is spent once per floor
    /* the checkpoint: the run exactly as it stands on this flagstone. A retry does not write one, so
       the player always comes back to how they arrived, never to the middle of the attempt that failed. */
    if (checkpoint !== false) { saveCheckpoint(); G.retries = 0; }
    if (merchant) after(2.8, () => toast('The Wickwright', depth === 1 ? 'a pedlar camped by the way in — stand at his stall and press E' : 'already down here, of course. His lanterns are lit'));
    after(1.4, () => toast(`Checkpoint · Depth ${ED.roman(depth)}`, checkpoint === false ? 'the waystone remembers you' : SV.persistent() ? 'your progress is kept from here' : 'kept for this visit — this browser will not let the game save'));
    const fresh = newWares();
    if (depth > 1 && fresh.length) after(4.8, () => toast('Uncovered on this depth', fresh.slice(0, 3).map((it) => it.name).join(' · ') + (fresh.length > 3 ? ` · and ${fresh.length - 3} more` : '') + ' — at the Wickwright\'s stall'));
    pm.root.visible = true; pm.root.scale.setScalar(1); pm.root.rotation.set(0, p.dir, 0);
    cam.look.set(p.x, 0.45, p.z);
    updateCamera(0.016, true);

    explored = new Uint8Array(W * lvl.h);
    mmBase.width = W; mmBase.height = lvl.h;
    mmImg = mmCtx.createImageData(W, lvl.h);
    const fc = U.hexToRgb(pal.floor), wc = U.hexToRgb(pal.wall), pc = U.hexToRgb(pal.pave);
    mmFloor = [fc[0] * 150, fc[1] * 150, fc[2] * 158]; mmWall = [wc[0] * 46, wc[1] * 46, wc[2] * 58];
    mmPave = [pc[0] * 190, pc[1] * 190, pc[2] * 196]; mmPit = [3, 3, 7];
    revealMap(true);
    $('depth').textContent = depthLabel();
    hudT = 0; renderUpgrades();
    G.buildMs = performance.now() - t0;
  }

  /* the checkpoint of the current depth, kept for the session and, if the browser allows, written down */
  function saveCheckpoint() {
    const p = G.player;
    G.checkpoint = { seed: G.seed, depth: G.depth, time: G.time, stats: Object.assign({}, G.stats),
      player: { hp: p.hp, gold: p.gold, gems: p.gems, potions: p.potions, fire: p.fire, frost: p.frost, fireMax: p.fireMax, frostMax: p.frostMax, up: Object.assign({}, p.up) } };
    profile.best = Math.max(profile.best, G.depth);
    if (G.exploring) return;                           // an exploring link leaves the player's own record alone
    SV.saveRun(G.checkpoint);
    SV.saveProfile(profile);
  }
  /* put a saved adventurer back together: every derived number is worked out again from the gear */
  function restoreRun(run) {
    const p = newPlayer(), pl = run.player;
    G.seed = run.seed;
    Object.assign(p, { hp: pl.hp, gold: pl.gold, gems: pl.gems, potions: pl.potions, fire: pl.fire, frost: pl.frost, fireMax: pl.fireMax, frostMax: pl.frostMax, up: Object.assign({}, pl.up) });
    recalc(p);
    p.hp = U.clamp(pl.hp, 1, p.maxHp);
    G.stats = Object.assign({ kills: 0, gold: 0, gems: 0, t0: 0 }, run.stats);
    G.stats.t0 = G.time;                               // the clock of the run starts again where the page was left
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
      const c = lvl.tiles[i] === D.CHASM ? mmPit : lvl.tiles[i] ? (lvl.pave[i] ? mmPave : mmFloor) : mmWall, o = i * 4;   // paving reads lighter, a chasm reads black
      mmImg.data[o] = c[0]; mmImg.data[o + 1] = c[1]; mmImg.data[o + 2] = c[2]; mmImg.data[o + 3] = lvl.tiles[i] === D.FLOOR ? 255 : 235;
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
    if (lvl.waystone && seen(lvl.waystone.x, lvl.waystone.z)) {     // the waystone: where this depth's checkpoint stands
      c.fillStyle = '#5ff0cf'; c.fillRect(lvl.waystone.x * k - 2, lvl.waystone.z * k - 2, 4, 4);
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
      fire: 0, frost: 0, fireMax: 0, frostMax: 0,          // what can be hurled, and whether its kind has been found yet
      speed: 4.7, dmg: 1, lightR: 1, up: {}, atkMul: 1, reach: 0, magnet: 1, relics: 0,
      dashMax: DASH_CD, killN: 0, wardUsed: false, dashId: 0, swingN: 0,
      atkT: 0, atkDur: 0.24, atkHit: false, combo: 0, comboN: 0, comboT: 0, twist: 0,
      drinkT: 0, drinkDur: 0.82, throwT: 0, throwDur: 0.42, throwKind: null,
      dashT: 0, dashCd: 0, dashX: 0, dashZ: 0, hurtT: 0, slowT: 0, safeT: 0, windT: 0, wispT: 1.5,
      dead: false, deadT: 0, walkT: 0, stepT: 0, dropT: 0, descT: 0
    };
    return G.player;
  }
  /* every number the satchel adds up to, worked out again from the gear: the only place they come from */
  function recalc(p) {
    const s = C.stats(p.up);
    p.maxHp = s.maxHp; p.maxPotions = s.maxPotions; p.speed = s.speed; p.dmg = s.dmg; p.lightR = s.lightR; p.dashMax = s.dashMax;
    p.atkMul = s.atkMul; p.reach = s.reach; p.magnet = s.magnet; p.relics = s.relics;
    p.hp = U.clamp(p.hp, 1, p.maxHp);
    p.potions = U.clamp(p.potions, 0, p.maxPotions);
  }
  function showTitle(canContinue) {
    G.state = 'title';
    const parts = [], runs = profile.runs;
    if (runs) {
      parts.push(`Deepest descent ${ED.roman(profile.best)}`, `richest haul ${profile.gold} gold`);
      if (profile.wins) parts.push(`${profile.wins} king${profile.wins === 1 ? '' : 's'} felled`);
      parts.push(`${runs} run${runs === 1 ? '' : 's'}`);
    }
    $('best').textContent = parts.join('  ·  ');
    $('title-sub').textContent = canContinue ? `Depth ${ED.roman(G.depth)} · ${lvl.info.name} is where your lantern was left.` : 'The mountain is hollow, and something far below keeps the embers lit.';
    $('btn-continue').textContent = canContinue ? `Continue from Depth ${ED.roman(G.depth)}` : 'Begin the descent';
    $('btn-new').classList.toggle('hidden-btn', !canContinue);
  }
  function startPlay(silent) {
    if (G.state !== 'title') return;
    if (!silent) A.start();
    $('start').classList.add('hidden');
    resumePlay();
    G.stats.t0 = G.time;                               // time spent on the title screen is not part of the run
    profile.runs++;
    if (!G.exploring) SV.saveProfile(profile);
  }
  function newRun() {
    G.seed = (rnd() * 2147483647) | 0;
    G.victory = false; G.hitstop = 0; G.shake = 0; G.retries = 0;
    G.stats = { kills: 0, gold: 0, gems: 0, t0: G.time };
    newPlayer();
    lastHearts = '';
    loadDepth(1);                                      // writes the first checkpoint, which replaces any older one
    resumePlay();
    G.stats.t0 = G.time;
  }
  /* back to the waystone: the depth exactly as it was on arrival. The Wickwright takes pity on
     repeated attempts: you come back with at least half your hearts, and he leaves a flask by the stone. */
  function retryCheckpoint() {
    const cp = G.checkpoint;
    if (!cp) { newRun(); return; }
    G.retries++;
    restoreRun(cp);
    const p = G.player;
    p.hp = Math.max(p.hp, Math.ceil(p.maxHp / 2));
    if (p.potions < p.maxPotions) p.potions++;
    G.victory = false; G.hitstop = 0; G.shake = 0;
    lastHearts = '';
    loadDepth(cp.depth, false);
    resumePlay();
  }
  function showEnd(win) {
    G.state = 'end';
    $('hud').classList.add('hidden');           // the veil carries the screen: no HUD showing through
    const s = G.stats, p = G.player, secs = Math.max(0, Math.floor(G.time - s.t0));
    $('end-title').textContent = win ? 'The Hollow King Falls' : 'The Dark Takes You';
    $('end-title').className = win ? 'glory' : 'doom';
    $('end-sub').textContent = win
      ? 'The embers go dark and the mountain is quiet. Below the empty throne, the shaft goes deeper still.'
      : `Your lantern went out on Depth ${ED.roman(G.depth)}. The waystone at the top of this depth remembers how you arrived.`;
    $('end-stats').innerHTML =
      `<div><b>${ED.roman(G.depth)}</b><span>depth</span></div><div><b>${p.gold}</b><span>gold</span></div>` +
      `<div><b>${s.kills}</b><span>slain</span></div><div><b>${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</b><span>time</span></div>`;
    $('btn-more').classList.toggle('hidden-btn', !win);
    $('btn-retry').classList.toggle('hidden-btn', !!win || !G.checkpoint);
    $('end').classList.add('on');
    profile.gold = Math.max(profile.gold, p.gold);
    if (win) profile.wins++;
    if (!G.exploring) SV.saveProfile(profile);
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
    p.atkT -= dt; p.comboT -= dt; p.dashCd -= dt; p.hurtT -= dt; p.slowT -= dt; p.safeT -= dt; p.windT -= dt;
    p.drinkT = Math.max(0, p.drinkT - dt); p.throwT = Math.max(0, p.throwT - dt);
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
    if (wantThrow) { const what = wantThrow; wantThrow = null; throwThing(what, aimMouse); }
    if (p.atkT <= 0 && p.dashT <= 0) {
      if (aimMouse) p.dir = U.dampAngle(p.dir, Math.atan2(mouse.wx - p.x, mouse.wz - p.z), 18, dt);
      else if (inp) p.dir = U.dampAngle(p.dir, Math.atan2(inp[0], inp[1]), 14, dt);
    }
    const haz = hazardAt(p.x, p.z);
    const cinderDashFrame = p.dashT > 0 && !!p.up.cinder;
    const dashFromX = p.x, dashFromZ = p.z;
    const speed = p.speed * (p.slowT > 0 ? 0.62 : 1) * (p.atkT > 0 ? 0.42 : 1) * (haz === 'water' ? 0.9 : 1) * (p.windT > 0 ? 1.3 : 1);
    const grip = haz === 'ice' ? [6, 3.2] : [15, 18];                 // on a frozen lake you keep the momentum you have built up
    if (p.drinkT > 0) {
      p.vx = 0; p.vz = 0;                         // stand still for the full drinking gesture
    } else if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = p.dashX * DASH_SPEED; p.vz = p.dashZ * DASH_SPEED;
      if (rnd() < dt * 50) glow.emit({ x: p.x, y: 0.25, z: p.z, vx: rnd() - 0.5, vy: 0.3, vz: rnd() - 0.5, life: 0.3, size: 0.1, sizeEnd: 0.01, r: 0.6, g: 1, b: 0.9, alpha: 0.5 });
      if (rnd() < dt * 40) puff(p.x, p.z, 1, [0.5, 0.48, 0.42], 0.12);
      if (p.dashT <= 0) {                            // the dash is over
        if (p.up.phase) p.safeT = Math.max(p.safeT, 0.55);               // Phase Cloak: for a breath after each dash, nothing can hurt you
        if (haz === 'ice') { p.vx *= 0.5; p.vz *= 0.5; }                  // and you do not skid halfway across the ice
      }
    } else if (inp) {
      p.vx = U.damp(p.vx, inp[0] * speed, grip[0], dt); p.vz = U.damp(p.vz, inp[1] * speed, grip[0], dt);
    } else {
      p.vx = U.damp(p.vx, 0, grip[1], dt); p.vz = U.damp(p.vz, 0, grip[1], dt);
    }
    /* Rock and scenery are settled together, in short steps (D.moveCircle): a dash on a slow machine cannot jump a
       prop or a wall, sliding along a surface comes out of the settling, and being pushed off a prop can no
       longer leave the adventurer inside the rock. If the body still ends up in rock, it goes back to where it last stood clear. */
    const mvx = p.vx * dt, mvz = p.vz * dt;
    { const c = D.moveCircle(lvl, p.x, p.z, mvx, mvz, PLAYER_R, solidsAll, PLAYER_PROP_R); p.x = c[0]; p.z = c[1]; }
    if (!isFinite(p.x) || !isFinite(p.z) || D.hitsRock(lvl, p.x, p.z, PLAYER_R * 0.85)) { if (isFinite(p.lastX)) { p.x = p.lastX; p.z = p.lastZ; p.vx = p.vz = 0; } }
    else { p.lastX = p.x; p.lastZ = p.z; }
    if (cinderDashFrame) cinderTrail(dt, dashFromX, dashFromZ, p.x, p.z);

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
    const drinking = !dead && p.drinkT > 0;
    const throwing = !dead && p.throwT > 0;
    pm.potionBottle.visible = drinking;
    pm.sword.visible = !drinking && !throwing;
    if (dead) { bob = 0; }
    else if (dashing) {                               // stretched out low, knees trailing, cape flat behind
      D8(pm.legL.rotation, 'x', -0.9); D8(pm.legR.rotation, 'x', 0.55); D8(pm.kneeL.rotation, 'x', 0.5); D8(pm.kneeR.rotation, 'x', 0.9);
      D8(pm.armLan.rotation, 'x', -1.3); D8(pm.armLan.rotation, 'y', 0);
      D8(pm.armSword.rotation, 'x', -0.2); D8(pm.armSword.rotation, 'y', 0.9); lean = 0.55;
    } else if (drinking) {
      const progress = 1 - p.drinkT / p.drinkDur;
      const lift = progress < 0.22 ? progress / 0.22 : progress > 0.78 ? (1 - progress) / 0.22 : 1;
      const ease = Math.max(0, Math.min(1, lift));
      D8(pm.armSword.rotation, 'x', -0.5 - 1.75 * ease);
      D8(pm.armSword.rotation, 'y', 0.08);
      D8(pm.potionBottle.rotation, 'x', 0.12 + 0.62 * Math.sin(Math.min(1, progress / 0.62) * Math.PI));
      D8(pm.potionBottle.rotation, 'z', -0.08);
      D8(pm.armLan.rotation, 'x', -0.18);
      D8(pm.armLan.rotation, 'y', 0);
      pm.head.rotation.x = U.damp(pm.head.rotation.x, -0.13, 10, dt);
      bob = Math.sin(progress * Math.PI) * 0.012;
    } else if (throwing) {
      const progress = 1 - p.throwT / p.throwDur;
      const windup = progress < 0.28 ? progress / 0.28 : 1;
      const follow = progress > 0.28 ? (progress - 0.28) / 0.72 : 0;
      const armX = progress < 0.28 ? -0.5 + 0.85 * windup : 0.35 - 2.4 * Math.min(1, follow);
      D8(pm.armSword.rotation, 'x', armX);
      D8(pm.armSword.rotation, 'y', progress < 0.28 ? -0.18 : 0.2);
      D8(pm.armLan.rotation, 'x', -0.12);
      D8(pm.armLan.rotation, 'y', 0);
      p.twist = U.damp(p.twist, -0.08, 9, dt);
      lean = 0.06;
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
    if (!dashing && !drinking && !throwing && p.atkT <= 0) { D8(pm.armLan.rotation, 'x', -0.2 - armSwing + Math.sin(t * 2.2) * 0.03); D8(pm.armLan.rotation, 'y', 0); }
    if (p.atkT > 0 && !drinking && !throwing) {
      const k = 1 - p.atkT / p.atkDur, heavy = p.comboN === 2, side = p.comboN === 1 ? -1 : 1;
      const e = 1 - Math.pow(1 - Math.min(1, k / 0.75), 3);
      if (heavy) { pm.armSword.rotation.y = 0; pm.armSword.rotation.x = -2.7 + 2.35 * e; p.twist = 0.15 - 0.3 * e; }
      else { pm.armSword.rotation.y = side * (1.6 - 3.2 * e); pm.armSword.rotation.x = -1.35 + 0.2 * Math.sin(e * Math.PI); p.twist = side * (0.45 - 0.9 * e); }
      pm.trailPivot.rotation.y = (heavy ? 0 : side * (1.0 - 2.0 * e)) - p.twist;
      pm.trail.material.opacity = Math.sin(Math.min(1, k / 0.62) * Math.PI) * (heavy ? 1.1 : 0.8);
    } else if (!drinking && !throwing) {
      D8(pm.armSword.rotation, 'y', 0); if (!dashing) D8(pm.armSword.rotation, 'x', -0.5);
      D8(pm.potionBottle.rotation, 'x', 0); D8(pm.potionBottle.rotation, 'z', 0);
      p.twist = U.damp(p.twist, 0, 12, dt);
      pm.trail.material.opacity = U.damp(pm.trail.material.opacity, 0, 22, dt);
    } else {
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
    pm.head.rotation.x = drinking ? -0.13 : -lean * 0.5; pm.head.rotation.y = U.damp(pm.head.rotation.y, -p.twist * 0.6, 14, dt);
    pm.cape.rotation.x = U.damp(pm.cape.rotation.x, 0.1 + Math.min(0.5, sp * 0.055) + (dashing ? 0.75 : 0) + Math.abs(p.twist) * 0.4, 5, dt);
    pm.cape.rotation.z = Math.sin(p.walkT * 0.5) * 0.07 * Math.min(1, sp / 4);
    /* blink while you cannot be hit */
    pm.root.visible = p.dead || !(p.hurtT > 0 && Math.floor(G.time * 16) % 2 === 0);
    ED.sampleBake(lvl, p.x, 0.6, p.z, bakeOut);
    pm.mat.userData.uWarm.value.copy(bakeOut.warm); pm.mat.userData.uCool.value.copy(bakeOut.cool);
    if (FX.ready) pm.mat.userData.uWarm.value.add(FX.warm);
  }

  function tryAttack(inp, aimMouse) {
    const p = G.player;
    if (p.atkT > 0 || p.dashT > 0 || p.drinkT > 0 || p.throwT > 0 || G.state !== 'play' || p.dropT > 0) return;
    if (p.comboT <= 0) p.combo = 0;
    p.comboN = p.combo; p.combo = (p.combo + 1) % 3;
    const heavy = p.comboN === 2;
    p.atkDur = (heavy ? 0.34 : 0.24) * p.atkMul; p.atkT = p.atkDur; p.atkHit = false; p.comboT = p.atkDur + 0.34;
    if (aimMouse) p.dir = Math.atan2(mouse.wx - p.x, mouse.wz - p.z);
    else if (inp) p.dir = Math.atan2(inp[0], inp[1]);
    p.vx *= 0.4; p.vz *= 0.4;
    A.swing(heavy ? 0.7 : 1 + p.comboN * 0.12);
    alertFoes(p.x, p.z, 4.5, 1.5);                       // the sound of a fight carries a little way
  }
  function doHit(heavy) {
    const p = G.player;
    p.atkHit = true;
    const keen = heavy && p.up.keen;                                    // Keen Edge: the heavy swing cuts deeper and reaches further
    const range = (heavy ? 1.8 : 1.45) + p.reach + (keen ? 0.3 : 0), arc = heavy ? 1.8 : 1.2, dmg = p.dmg + (heavy ? (keen ? 2 : 1) : 0);
    const kb = (p.up.titan ? 2 : 1) * (heavy ? 8 : 4.5);                // Titan Grip: twice the knockback
    let any = false, first = null;
    for (const e of enemies.slice()) {                 // slice: slimes split on death and add new foes mid-loop
      if (e.dead || e.state === 'dormant' || e.phased) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > range + e.r) continue;
      if (d > 0.6 && Math.abs(U.wrapPi(Math.atan2(dx, dz) - p.dir)) > arc) continue;
      hurtFoe(e, dmg, dx / (d || 1), dz / (d || 1), kb, heavy);
      any = true;
      if (!first) first = e;
    }
    for (const u of urns) {
      if (!u.alive) continue;
      const dx = u.x - p.x, dz = u.z - p.z, d = Math.hypot(dx, dz);
      if (d < range + 0.15 && (d < 0.6 || Math.abs(U.wrapPi(Math.atan2(dx, dz) - p.dir)) < arc + 0.25)) breakUrn(u);
    }
    if (heavy && p.up.echo) launchWave();            // Echo Strike: the heavy swing looses a crescent
    if (any) {
      G.hitstop = heavy ? 0.085 : 0.045; G.shake = Math.max(G.shake, heavy ? 0.32 : 0.15);
      if (p.up.storm && ++p.swingN % 4 === 0 && first) stormThread(first);     // Storm Thread: every fourth strike calls the lightning down
    }
  }
  /* Storm Thread: lightning leaps from the foe that was struck to as many as three others near it */
  function stormThread(from) {
    let n = 0;
    for (const e of enemies.slice()) {
      if (n >= 3) break;
      if (e === from || e.dead || e.state === 'dormant' || e.phased) continue;
      const dx = e.x - from.x, dz = e.z - from.z, d = Math.hypot(dx, dz);
      if (d > 4) continue;
      n++;
      hurtFoe(e, 2, dx / (d || 1), dz / (d || 1), 2, true, true);
      for (let k = 0; k < 9; k++) {                    // the arc: a jagged line of white sparks between them
        const t = k / 8, j = (rnd() - 0.5) * 0.5;
        glow.emit({ x: from.x + dx * t + j, y: 0.6 + (rnd() - 0.5) * 0.5 + Math.sin(t * Math.PI) * 0.3, z: from.z + dz * t + j, vx: 0, vy: 0.6, life: 0.28, size: 0.16, sizeEnd: 0.02, r: 0.7, g: 0.9, b: 1.6, alpha: 0.95 });
      }
      flash(e.x, 1, e.z, [0.7, 0.9, 1.6], 40, 0.16);
    }
    if (n) { A.zap(); G.shake = Math.max(G.shake, 0.25); }
  }
  function tryDash(inp) {
    const p = G.player;
    if (p.dashCd > 0 || p.dashT > 0 || p.drinkT > 0 || p.throwT > 0 || G.state !== 'play' || p.dropT > 0) return;
    let dx, dz;
    if (inp) { dx = inp[0]; dz = inp[1]; } else { dx = Math.sin(p.dir); dz = Math.cos(p.dir); }
    p.dashT = DASH_TIME; p.dashCd = p.dashMax; p.dashX = dx; p.dashZ = dz; p.dashId++;
    p.dir = Math.atan2(dx, dz); p.atkT = 0; p.comboT = 0;
    A.dash();
    puff(p.x, p.z, 7, [0.5, 0.48, 0.42], 0.16);
    if (p.up.cinder) FX.cinder.begin(p.x, p.z);          // Cinder Trail: the heel catches light
  }
  function drinkPotion() {
    const p = G.player;
    if (G.state !== 'play' || p.dead || p.dashT > 0 || p.dropT > 0 || p.atkT > 0 || p.drinkT > 0 || p.throwT > 0) return;
    if (p.potions <= 0 || p.hp >= p.maxHp) { A.nope(); return; }
    p.potions--; p.hp = Math.min(p.maxHp, p.hp + 4);
    p.drinkDur = 0.82; p.drinkT = p.drinkDur; p.atkT = 0; p.comboT = 0;
    if (p.up.wind) { p.safeT = Math.max(p.safeT, 2); p.windT = 4; }     // Second Wind: swift, and untouchable for a moment
    if (p.up.draught) fireNova();                    // Ember Draught: the tonic goes up in a ring of fire
    A.potion();
    FX.drink.begin({ wind: !!p.up.wind });            // cork, gulp, glow, rising spiral, column of light (vfx.js)
    FX.hudPulse('potions');
  }
  let hurtFlashT = null;
  function hurtPlayer(amount, sx, sz) {
    const p = G.player;
    if (p.dead || p.hurtT > 0 || p.dashT > 0 || p.safeT > 0 || G.state !== 'play' || p.dropT > 0) return false;
    if (p.up.ward && amount >= 2) amount = 1;                            // Warded Lining
    G.stats.taken = (G.stats.taken || 0) + amount;                      // every point of damage ever taken, for the tally
    if (p.up.undying && !p.wardUsed && p.hp - amount <= 0) {             // the Undying Wick burns in your place, once a floor
      p.wardUsed = true; p.hp = Math.min(p.maxHp, 2); amount = 0;     // one full heart, even if only half of one was left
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
    if (p.up.bramble) {                               // Bramble Mail: whatever struck you in passing is cut in return (a spit from afar is not)
      for (const e of enemies.slice()) {
        if (e.dead || e.phased || e.state === 'dormant' || Math.hypot(e.x - sx, e.z - sz) > 1.3) continue;
        const ex = e.x - p.x, ez = e.z - p.z, ed = Math.hypot(ex, ez) || 1;
        hurtFoe(e, 1, ex / ed, ez / ed, 5, false, true);
      }
    }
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
      const bio = C.BIOMES[(next - 1) % 5];
      $('fade-title').textContent = `Depth ${ED.roman(next)}`;
      $('fade-sub').textContent = `${C.depthInfo(next).name} — ${bio.line}`;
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
  function addFoe(type, x, z, scale, opts) {
    const def = FOES[type];
    if (!def) throw new Error('EMBERDEEP knows no creature called ' + type);
    opts = opts || {};
    const elder = !!opts.elder && !def.elite;          // an elder: one of the old ones from below the first court, bigger and tougher
    scale = scale || def.scale || 1;                    // never undefined: it becomes the creature's reach and its model's size
    if (elder) scale *= 1.22;
    const info = C.depthInfo(G.depth);
    const m = M[type]();
    const e = {
      type, def, m, x, z, y: 0, r: def.radius * scale, scale, elder, state: def.boss ? 'dormant' : 'idle',
      t: rnd() * 1.2, cd: 0.7 + rnd(), dir: rnd() * TAU, homeX: x, homeZ: z, tx: x, tz: z,
      hitT: 0, kx: 0, kz: 0, dead: false, deathT: 0, awake: false, burn: 0, burnT: 0, phase: rnd() * TAU,
      aggroT: 0, side: 1, sx: x, sz: z, jx: 0, jz: 0, jd: 0, jumpDur: 0.4, landT: 0, chargeCd: 4, cx: 0, cz: 0, did: false, ph2: false,
      frozen: 0, thawT: 0, phased: false, blinkCd: 0, waveId: 0, trailId: 0,
      homeTiles: type === 'warden' && Array.isArray(opts.homeTiles) ? new Set(opts.homeTiles) : null,
      cinderBurn: 0, cinderBurnT: 0,
      /* how it gets about and what it knows: see 'How creatures get about' */
      alert: 0, noticeAt: 0, navNext: 0, wx: x, wz: z, wDirect: false, slide: rnd() < 0.5 ? -1 : 1, forceFlowT: 0,
      stuckClock: 0.45 + rnd() * 0.3, stuckX: x, stuckZ: z, wantMove: 0, engage: true, sideT: rnd() * 2, pd: 99
    };
    e.side = rnd() < 0.5 ? -1 : 1;
    e.hp = e.maxHp = Math.max(1, Math.round(def.hp * (def.elite ? info.bossMul : info.hpMul) * (elder ? 1.5 : 1)));
    if (scale !== 1) { if (m.inner) m.inner.scale.setScalar(scale); else m.root.scale.setScalar(scale); }
    if (m.inner) m.inner.rotation.order = 'YXZ';
    m.root.position.set(x, 0, z);
    m.root.visible = false;
    scene.add(m.root);
    enemies.push(e);
    if (type === 'king' || type === 'warden') bossRef = e;
    return e;
  }
  /* ================================================================
     How creatures get about

     A creature knows four things beyond its own state machine:
       - the way: steer() answers "which way is the adventurer, for someone who has walls and furniture
         to get round?". The straight line is used when it is open for the creature's whole width;
         otherwise it follows the flow field and aims at the furthest tile along it that it can walk to
         in a straight line, so it takes corners smoothly instead of hopping from tile centre to centre.
       - the ground: stepFoe() looks a little way ahead and turns to the nearest open heading when
         something is in the way, so it slides along a wall or a pillar rather than pushing into it.
         A creature that wanted to move and did not is noticed (see updateEnemies) and sent round the other way.
       - who else is awake: noticing the adventurer, being struck, or hearing the fight alerts the ones near it.
       - how many may attack: only a few of the close-in fighters press the attack at once; the rest
         circle at a distance (lurk) and wait their turn, so a pack surrounds you instead of stacking up.
     ================================================================ */
  const MELEE = { rat: 1, bat: 1, sporeling: 1, beetle: 1, golem: 1, magma: 1, knight: 1, imp: 1 };
  const COMMITTED = { crouch: 1, pounce: 1, windup: 1, tele: 1, charge: 1, tell: 1, dive: 1, telegraph: 1 };   // already mid-attack: keeps its place
  const clearFor = (e, x, z) => D.clearPath(lvl, foeSolids, e.x, e.z, x, z, e.r * 0.9);
  const walkTile = (x, z) => D.isWalkable(lvl, x, z);

  function pickWaypoint(e) {
    const p = G.player;
    e.navNext = G.time + 0.14 + rnd() * 0.1;
    if (G.time >= e.forceFlowT && clearFor(e, p.x, p.z)) { e.wDirect = true; e.wx = p.x; e.wz = p.z; return; }
    e.wDirect = false;
    e.wx = p.x; e.wz = p.z;
    if (!flow) return;
    const W = lvl.w;
    let cx = Math.floor(e.x), cz = Math.floor(e.z), here = flow[cx + cz * W], bx = null, bz = null, fx = null, fz = null;
    for (let k = 0; k < 9; k++) {
      let best = here >= 0 ? here : -1, nx = -1, nz = -1;
      for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oz) continue;
        const x = cx + ox, z = cz + oz;
        if (!walkTile(x, z)) continue;
        if (ox && oz && (!walkTile(x, cz) || !walkTile(cx, z))) continue;             // never cut a corner
        const f = flow[x + z * W];
        if (f >= 0 && (best < 0 || f < best)) { best = f; nx = x; nz = z; }
      }
      if (nx < 0) break;
      cx = nx; cz = nz; here = best;
      const px = cx + 0.5, pz = cz + 0.5;
      if (fx === null) { fx = px; fz = pz; }
      if (clearFor(e, px, pz)) { bx = px; bz = pz; } else if (bx !== null) break;
      if (best === 0) break;
    }
    if (bx === null) { bx = fx; bz = fz; }
    if (bx !== null) { e.wx = bx; e.wz = bz; }
  }
  /* which way to walk to reach the adventurer */
  function steer(e, dx, dz, dist) {
    if (dist < 0.01) return [Math.sin(e.dir), Math.cos(e.dir)];
    if (dist < 1.0) return [dx / dist, dz / dist];                                    // on top of them: just go
    if (G.time >= e.navNext) pickWaypoint(e);
    if (e.wDirect) return [dx / dist, dz / dist];
    let gx = e.wx - e.x, gz = e.wz - e.z, gl = Math.hypot(gx, gz);
    if (gl < 0.2) { pickWaypoint(e); gx = e.wx - e.x; gz = e.wz - e.z; gl = Math.hypot(gx, gz); }
    return gl > 1e-4 ? [gx / gl, gz / gl] : [dx / dist, dz / dist];
  }
  const blockedAhead = (e, x, z) => D.hitsRock(lvl, x, z, e.r * 0.85) || D.hitsProps(x, z, e.r * 0.85, foeSolids);
  /* walk (ux, uz) at a speed; round whatever is in the way. keepDir leaves the creature's facing to its own behaviour. */
  function stepFoe(e, ux, uz, speed, dt, keepDir) {
    let ox = ux, oz = uz;
    const len = Math.hypot(ux, uz);
    if (len > 1e-6 && speed > 0.05) {
      ux /= len; uz /= len; ox = ux; oz = uz;
      if (speed > 0.3 && e.type !== 'wraith') {
        const look = e.r + 0.2 + speed * 0.07;
        if (blockedAhead(e, e.x + ux * look, e.z + uz * look)) {
          const side = e.slide || 1;
          search: for (const a of [0.5, 1.0, 1.6, 2.3]) for (const sg of [side, -side]) {
            const c = Math.cos(a * sg), sn = Math.sin(a * sg), rx = ux * c - uz * sn, rz = ux * sn + uz * c;
            if (!blockedAhead(e, e.x + rx * look, e.z + rz * look)) { ox = rx; oz = rz; e.slide = sg; break search; }
          }
        }
      }
      e.wantMove += speed * dt;
      e.x += ox * speed * dt; e.z += oz * speed * dt;
      if (!keepDir) e.dir = U.dampAngle(e.dir, Math.atan2(ox, oz), 12, dt);
    }
  }
  /* the creatures without a slot to attack from keep their distance and circle, then step in when one frees */
  function lurk(e, dx, dz, dist, dt, speed, ring) {
    e.sideT -= dt;
    if (e.sideT <= 0) { e.sideT = 1.4 + rnd() * 2; if (rnd() < 0.6) e.side = -e.side; }
    ring = (ring || 3.4) + (e.phase % 1) * 0.9;
    const s = steer(e, dx, dz, dist);
    let mx, mz;
    if (dist > ring + 0.7) { mx = s[0]; mz = s[1]; }
    else if (dist < ring - 0.5) { mx = -dx / dist; mz = -dz / dist; }
    else { mx = -s[1] * e.side; mz = s[0] * e.side; }
    stepFoe(e, mx, mz, speed * 0.8, dt);
    face(e, dx, dz, dt, 8);
  }
  /* the creature has noticed the adventurer: it sees them, or is close enough to smell them, or has been told */
  function notices(e, dist, near) {
    if (e.alert > 0) return dist < e.def.aggro * 1.7;
    const yes = dist < e.def.aggro && (dist < (near === undefined ? 2.5 : near) || seePlayer(e));
    if (yes && G.time > e.noticeAt) { e.noticeAt = G.time + 6; alertFoes(e.x, e.z, 5.5, 2.5, e); }
    return yes;
  }
  /* a fight, a shout, a blow: whatever is within earshot looks up */
  function alertFoes(x, z, radius, secs, except) {
    for (const o of enemies) {
      if (o.dead || o === except || o.def.elite || o.state === 'dormant') continue;
      if (Math.hypot(o.x - x, o.z - z) > radius) continue;
      o.alert = Math.max(o.alert, secs);
      if (!o.awake) { o.awake = true; meetFoe(o); }
    }
  }
  /* where to aim a shot or a lunge of the given speed so that it meets a moving adventurer: they are led, not tracked */
  function aimAngle(e, speed, lead) {
    const p = G.player, k = lead === undefined ? 0.85 : lead, vm = Math.hypot(p.vx, p.vz), cap = Math.min(vm, p.speed || 4.7) / (vm || 1);
    let tx = p.x, tz = p.z;
    for (let i = 0; i < 2; i++) {
      const t = Math.min(0.7, Math.hypot(tx - e.x, tz - e.z) / Math.max(0.5, speed));
      tx = p.x + p.vx * cap * t * k; tz = p.z + p.vz * cap * t * k;
    }
    return Math.atan2(tx - e.x, tz - e.z);
  }
  const face = (e, dx, dz, dt, k) => { e.dir = U.dampAngle(e.dir, Math.atan2(dx, dz), k || 11, dt); };
  const seePlayer = (e) => D.los(lvl, e.x, e.z, G.player.x, G.player.z);

  /* The Warden is bound to the chamber that spawned it. A room's tile set is
     * captured by dungeon.js before the level is returned; this is stricter than
     * a circular leash because it follows the actual cave/hall outline. */
  function wardenHomeContains(e, x, z) {
    if (!e.homeTiles || !e.homeTiles.size) return Math.hypot(x - e.homeX, z - e.homeZ) <= 6.0;
    const tx = Math.floor(x), tz = Math.floor(z);
    return tx >= 0 && tz >= 0 && tx < lvl.w && tz < lvl.h && e.homeTiles.has(tz * lvl.w + tx);
  }
  function keepWardenInsideHome(e) {
    if (e.type !== 'warden' || !e.homeTiles || !e.homeTiles.size || wardenHomeContains(e, e.x, e.z)) return false;
    const inset = Math.min(0.47, Math.max(0.40, e.r * 0.72));
    let bestD = Infinity, bestX = e.homeX, bestZ = e.homeZ;
    for (const id of e.homeTiles) {
      const tx = id % lvl.w, tz = Math.floor(id / lvl.w);
      const x = U.clamp(e.x, tx + inset, tx + 1 - inset);
      const z = U.clamp(e.z, tz + inset, tz + 1 - inset);
      const d = (x - e.x) * (x - e.x) + (z - e.z) * (z - e.z);
      if (d < bestD) { bestD = d; bestX = x; bestZ = z; }
    }
    e.x = bestX; e.z = bestZ;
    e.kx = 0; e.kz = 0;
    if (e.state === 'charge') { e.state = 'recover'; e.t = Math.max(e.t, 0.35); e.chargeCd = Math.max(e.chargeCd, 2.5); }
    return true;
  }

  function updateEnemies(dt) {
    const p = G.player;
    /* who may press the attack: the nearest few of the close-in fighters (those already mid-attack keep their place) */
    const crowd = [];
    for (const e of enemies) {
      e.engage = true;
      if (e.dead || !e.awake || !MELEE[e.type] || e.def.elite || e.frozen > 0) continue;
      e.pd = Math.hypot(p.x - e.x, p.z - e.z);
      if (e.pd < 14) crowd.push(e);
    }
    if (crowd.length > 1) {
      const rank = (e) => e.pd - (COMMITTED[e.state] ? 6 : 0) - (e.wasEngaged ? 1.2 : 0), slots = G.depth >= 6 ? 3 : 2;
      crowd.sort((a, b) => rank(a) - rank(b));
      crowd.forEach((e, k) => { e.engage = k < slots; });
    }
    for (const e of crowd) e.wasEngaged = e.engage;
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
        const insideWardenRoom = e.type !== 'warden' || wardenHomeContains(e, p.x, p.z);
        if ((dist < 15 || e.alert > 0) && insideWardenRoom) { e.awake = true; meetFoe(e); }
        else { e.m.root.visible = dist < 26; continue; }
      }
      e.m.root.visible = true;
      if (e.alert > 0) e.alert -= dt;
      if (e.type !== 'king' && dist > 30) { e.awake = false; continue; }
      if (e.frozen > 0) {                                     // a Frost Vial has hold of it: it can do nothing until it thaws
        e.frozen -= dt;
        if (rnd() < dt * 22) {
          const a = S.uTime.value * 3.4 + e.phase, r = e.r * (0.75 + rnd() * 0.45);
          glow.emit({ x: e.x + Math.cos(a) * r, y: 0.24 + rnd() * Math.max(0.7, e.r * 1.2), z: e.z + Math.sin(a) * r,
            vx: Math.cos(a + 1.2) * 0.22, vy: 0.25 + rnd() * 0.48, vz: Math.sin(a + 1.2) * 0.22,
            life: 0.42 + rnd() * 0.24, size: 0.075 + rnd() * 0.045, sizeEnd: 0.008,
            r: 0.38, g: 0.78 + rnd() * 0.18, b: 1.55, alpha: 0.82 });
        }
        if (e.frozen <= 0) { e.thawT = 2; burst(e.x, 0.5, e.z, 16, [0.6, 0.85, 1], 3.1, 0.1, 0.48, 1.5); ring(e.x, e.z, [0.55, 0.86, 1.5], 1.1, 0.36, 0.08); }
      }
      e.thawT -= dt;
      if (e.burn > 0) {                                     // struck by the Ember Charm
        e.burn -= dt; e.burnT -= dt;
        if (rnd() < dt * 14) glow.emit({ x: e.x + (rnd() - 0.5) * e.r * 1.6, y: 0.25 + rnd() * 0.5, z: e.z + (rnd() - 0.5) * e.r * 1.6, vy: 0.7, life: 0.5, size: 0.07, sizeEnd: 0.01, r: 1, g: 0.45, b: 0.08, alpha: 0.85 });
        if (e.burnT <= 0) { e.burnT = 0.5; e.hp -= 0.5; e.hitT = 0.08; if (e.hp <= 0) { killFoe(e); continue; } }
      }
      if (e.cinderBurn > 0) {                              // Cinder Trail: fire clings to the foe after the dash passes
        e.cinderBurn = Math.max(0, e.cinderBurn - dt);
        e.cinderBurnT -= dt;
        /* the flames, the glowing skin, the health bar and the smoke are drawn by vfx.js (foesUpdate) */
        if (e.cinderBurn > 0 && e.cinderBurnT <= 0) {
          e.cinderBurnT += 0.42;
          e.hp -= 0.75;
          e.hitT = Math.max(e.hitT, 0.035);
          FX.foeTick(e);
          if (e.hp <= 0) { killFoe(e); continue; }
        }
      }
      e.x += e.kx * dt; e.z += e.kz * dt;
      const kd = Math.exp(-9 * dt); e.kx *= kd; e.kz *= kd;
      if (e.hitT > 0) { e.hitT -= dt; e.m.mat.userData.uFlash.value = Math.max(0, e.hitT / 0.12); }
      /* baked light first: the AI adds its own telegraph glows (charging spider, Warden windup, King cast) on top */
      ED.sampleBake(lvl, e.x, 0.6, e.z, bakeOut);
      const skin = e.m.mat.userData;
      skin.uWarm.value.copy(bakeOut.warm); skin.uCool.value.copy(bakeOut.cool);
      if (e.cinderBurn > 0) {                              // molten orange light visibly crawls over the foe's surface
        const heat = 0.72 + 0.28 * Math.sin(S.uTime.value * 18 + e.phase);
        skin.uWarm.value.r += 1.15 * heat;
        skin.uWarm.value.g += 0.42 * heat;
        skin.uWarm.value.b += 0.055 * heat;
      }
      if (e.elder) { const k = 0.55 + 0.25 * Math.sin(S.uTime.value * 2.2 + e.phase); skin.uCool.value.r += ELDER_GLOW[0] * k; skin.uCool.value.g += ELDER_GLOW[1] * k; skin.uCool.value.b += ELDER_GLOW[2] * k; }
      if (e.frozen > 0) { skin.uCool.value.r += 0.25; skin.uCool.value.g += 0.7; skin.uCool.value.b += 1.2; e.kx *= 0.86; e.kz *= 0.86; }
      else {
        switch (e.type) {
          case 'bat': aiBat(e, dx, dz, dist, dt); break;
          case 'slime': aiSlime(e, dx, dz, dist, dt); break;
          case 'spider': aiSpider(e, dx, dz, dist, dt); break;
          case 'golem': aiGolem(e, dx, dz, dist, dt, 'golem'); break;
          case 'warden': aiGolem(e, dx, dz, dist, dt, 'warden'); break;
          case 'magma': aiGolem(e, dx, dz, dist, dt, 'magma'); break;
          case 'king': aiKing(e, dx, dz, dist, dt); break;
          default: { const ai = ED.foes[e.type]; if (ai) ai(e, dx, dz, dist, dt); }
        }
      }
      if (e.dead) continue;
      /* a creature that has lost its position (a value that is not a real number, from wherever it came)
         would drift off the world for good, and take the particle pool's bounds with it: stand it back up, and say so once */
      if (!isFinite(e.x) || !isFinite(e.z)) {
        if (!G.hints.lostFoe) { G.hints.lostFoe = true; console.warn('EMBERDEEP: a creature lost its position and was stood back up  ' + JSON.stringify({ type: e.type, state: e.state, t: e.t, jd: e.jd, jumpDur: e.jumpDur, sx: e.sx, sz: e.sz, kx: e.kx, kz: e.kz, r: e.r, dist, frozen: e.frozen })); }
        e.x = isFinite(e.homeX) ? e.homeX : lvl.start.x; e.z = isFinite(e.homeZ) ? e.homeZ : lvl.start.z;
        e.sx = e.x; e.sz = e.z; e.kx = e.kz = 0; e.jd = 0; e.state = e.def.boss ? 'dormant' : 'idle';
        continue;
      }
      /* walls and furniture hold everyone but the wraith, which drifts through both, and the King while he is between two places.
         A charging creature settles against scenery only: the wall is the charge's own business. */
      const passes = e.type === 'wraith' || (e.type === 'king' && (e.state === 'blinkout' || e.state === 'blinkin'));
      if (!passes) {
        const c = e.state === 'charge' ? D.collideProps(e.x, e.z, e.r * 0.9, foeSolids) : D.resolve(lvl, e.x, e.z, e.r, foeSolids, e.r * 0.9);
        e.x = c[0]; e.z = c[1];
      }
      /* a creature that meant to walk and did not has met something it cannot get through: it goes round the other way, by the flow field */
      e.stuckClock -= dt;
      if (e.stuckClock <= 0) {
        e.stuckClock = 0.45;
        if (e.wantMove > 0.3 && Math.hypot(e.x - e.stuckX, e.z - e.stuckZ) < e.wantMove * 0.25) { e.slide = -(e.slide || 1); e.forceFlowT = G.time + 1.5; e.navNext = 0; if (rnd() < 0.5) e.side = -e.side; }
        e.stuckX = e.x; e.stuckZ = e.z; e.wantMove = 0;
      }
      keepWardenInsideHome(e);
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
    for (const e of enemies) if (!e.dead && e.type === 'warden') {
      keepWardenInsideHome(e);
      e.m.root.position.x = e.x; e.m.root.position.z = e.z;
    }
  }

  /* Ember Bat: it comes in, circles you at a distance (the pack of them weaving round), and when it has a slot to
     attack from it flares, folds its wings and dives -- at where you are going, not where you are -- then flutters off. */
  function aiBat(e, dx, dz, dist, dt) {
    const t = G.time, m = e.m;
    e.t -= dt; e.cd -= dt; e.sideT -= dt;
    let flapK = 0.55, lean = 0.1;
    if (e.state === 'idle') {
      if (notices(e, dist, 3.2)) e.state = 'chase';
      else {
        if (e.t <= 0) { e.t = 0.9 + rnd() * 1.6; const a = rnd() * TAU, rr = rnd() * 2.2; e.tx = e.homeX + Math.cos(a) * rr; e.tz = e.homeZ + Math.sin(a) * rr; }
        const gx = e.tx - e.x, gz = e.tz - e.z, gl = Math.hypot(gx, gz);
        if (gl > 0.2) stepFoe(e, gx / gl, gz / gl, 1.5, dt);
      }
    } else if (e.state === 'chase') {
      flapK = 0.8; lean = 0.4;
      if (dist > 13 && e.alert <= 0) e.state = 'idle';
      else {
        const s = steer(e, dx, dz, dist), w = Math.sin(t * 7 + e.phase) * 0.85, orbit = 2.7 + (e.phase % 1) * 0.9;
        if (e.sideT <= 0) { e.sideT = 1.2 + rnd() * 1.8; if (rnd() < 0.5) e.side = -e.side; }
        if (dist > orbit + 1.6) stepFoe(e, s[0] - s[1] * w, s[1] + s[0] * w, e.def.speed, dt);          // the swooping approach
        else {                                                                                       // weave round you at a distance
          const rad = U.clamp((dist - orbit) * 0.9, -1, 1);
          stepFoe(e, -s[1] * e.side + s[0] * rad - s[1] * w * 0.3, s[0] * e.side + s[1] * rad + s[0] * w * 0.3, e.def.speed * 0.95, dt);
          if (e.cd <= 0 && e.engage && dist < 5 && seePlayer(e)) { e.state = 'tell'; e.t = 0.3; A.charge(); }
        }
        face(e, dx, dz, dt, 10);
        if (dist < e.r + PLAYER_R + 0.1 && e.cd <= 0) { if (hurtPlayer(1, e.x, e.z)) e.cd = 1.3; else e.cd = 0.4; }      // it was in the way
      }
    } else if (e.state === 'tell') {                                                                   // the warning: it flares and hangs back
      flapK = 0.3; lean = -0.2;
      face(e, dx, dz, dt, 14);
      m.mat.userData.uWarm.value.r += 0.9; m.mat.userData.uWarm.value.g += 0.25;
      stepFoe(e, -dx / (dist || 1), -dz / (dist || 1), 1.2, dt);
      if (e.t <= 0) {
        const a = aimAngle(e, 8, 0.6);
        e.cx = Math.sin(a); e.cz = Math.cos(a); e.state = 'dive'; e.t = 0.55; A.dash();
      }
    } else if (e.state === 'dive') {
      flapK = 0.15; lean = 0.9;
      const c = D.moveCircle(lvl, e.x, e.z, e.cx * 8 * dt, e.cz * 8 * dt, e.r, foeSolids, e.r * 0.9);
      const blocked = Math.hypot(c[0] - (e.x + e.cx * 8 * dt), c[1] - (e.z + e.cz * 8 * dt)) > 0.02;
      e.x = c[0]; e.z = c[1]; e.dir = Math.atan2(e.cx, e.cz);
      if (dist < e.r + PLAYER_R + 0.12 && hurtPlayer(1, e.x - e.cx, e.z - e.cz)) { e.state = 'retreat'; e.t = 0.6; e.cd = 1.5 + rnd() * 0.8; }
      else if (e.t <= 0 || blocked) { e.state = 'retreat'; e.t = 0.5; e.cd = 0.9 + rnd() * 0.7; }
    } else {                                                                                           // retreat: off and away, to come round again
      flapK = 0.9; lean = -0.1;
      const s = steer(e, dx, dz, dist);
      stepFoe(e, -s[0] - s[1] * e.side * 0.5, -s[1] + s[0] * e.side * 0.5, e.def.speed * 0.9, dt);
      if (e.t <= 0) e.state = 'chase';
    }
    m.inner.position.y = 0.85 + Math.sin(t * 5 + e.phase) * 0.1 - (e.state === 'dive' ? 0.3 : 0);
    m.root.rotation.y = e.dir;
    m.inner.rotation.x = U.damp(m.inner.rotation.x, lean, 6, dt);
    const flap = Math.sin(t * 19 + e.phase) * flapK;
    m.wingL.rotation.z = flap; m.wingR.rotation.z = -flap;
  }

  function aiSlime(e, dx, dz, dist, dt) {
    const m = e.m;
    e.landT -= dt;
    if (e.state === 'rest') {
      e.t -= dt; e.y = 0;
      if (e.t <= 0) {
        const aggro = notices(e, dist, 2.5);
        if (aggro || rnd() < 0.45) {
          let a;
          if (aggro) { const st = steer(e, dx, dz, dist); a = (e.wDirect || dist < 1.5 ? aimAngle(e, 3.2, 0.5) : Math.atan2(st[0], st[1])) + (rnd() - 0.5) * 0.4; }   // hops round a corner, and at a runner it hops ahead
          else a = rnd() * TAU;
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
    e.aggroT = (seen || e.alert > 0) ? 3 : e.aggroT - dt;
    if (seen && G.time > e.noticeAt) { e.noticeAt = G.time + 6; alertFoes(e.x, e.z, 5.5, 2.5, e); }
    let moving = 0;
    if (e.state === 'aim') {
      face(e, dx, dz, dt, 15);
      m.mat.userData.uCool.value.r += 0.5; m.mat.userData.uCool.value.g += 0.9; m.mat.userData.uCool.value.b += 0.9;   // the crystal on its back charges up
      if (e.t <= 0) { shoot(e, aimAngle(e, 7.6), false); e.state = 'combat'; e.cd = 2.0 + rnd() * 0.9; }      // the spit leads a moving target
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

  /* the first time a kind of creature stirs on a run, it introduces itself */
  function meetFoe(e) {
    if (e.summoned || e.def.elite || profile.met[e.type]) return;
    profile.met[e.type] = true;
    toast(`A new creature · ${e.def.name}`, e.def.habit);
    if (!G.exploring) SV.saveProfile(profile);
  }

  function aiGolem(e, dx, dz, dist, dt, kind) {       // kind: 'golem' | 'warden' (it charges, and calls the dark) | 'magma' (its slam leaves fire)
    const elite = kind === 'warden', m = e.m, t = G.time;
    const playerInHome = !elite || wardenHomeContains(e, G.player.x, G.player.z);
    e.t -= dt; e.cd -= dt; e.chargeCd -= dt;
    if (elite && !e.did && e.hp <= e.maxHp * 0.5) { e.did = true; e.state = 'summon'; e.t = 0.9; A.roar(); toast('The Warden calls the dark'); }
    if (elite && !playerInHome && (e.state === 'idle' || e.state === 'walk')) e.state = 'idle';
    let ax = 0, az = 0, lean = 0;
    switch (e.state) {
      case 'idle':
        if (playerInHome && (elite ? (dist < e.def.aggro && seePlayer(e)) : notices(e, dist, 2.5))) e.state = 'walk';
        ax = Math.sin(t * 1.5 + e.phase) * 0.05; break;
      case 'walk':
        if ((elite && !playerInHome) || dist > (elite ? 19 : 14) || (!elite && dist > 7 && e.alert <= 0 && !seePlayer(e))) { e.state = 'idle'; break; }
        if (elite && e.chargeCd <= 0 && dist > 3.2 && dist < 9.5 && seePlayer(e)) { e.state = 'telegraph'; e.t = 0.62; A.charge(); break; }
        if (dist < 2.0 + e.r && (elite || e.engage)) { e.state = 'windup'; e.t = elite ? 0.6 : 0.74; break; }
        if (!elite && !e.engage && dist < 4.6) lurk(e, dx, dz, dist, dt, e.def.speed, 3.4);          // a golem waits its turn
        else { const s = steer(e, dx, dz, dist); stepFoe(e, s[0], s[1], dist < 1.1 + e.r * 0.5 ? 0 : e.def.speed, dt); }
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
        const blockedByWall = Math.hypot(c[0] - nx, c[1] - nz) > 0.02;
        const blockedByHome = elite && !wardenHomeContains(e, nx, nz);
        const blocked = blockedByWall || blockedByHome;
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
          if (kind === 'magma') addZone(e.x, e.z, rr + 0.2, 2.8, 'fire', true);      // the ground it struck keeps burning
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

  /* pierce: the blow gets through a Shellback's shell (the heavy swing, fire, lightning).
     quiet: damage that ticks away (burning ground) makes no show of itself. */
  function hurtFoe(e, dmg, nx, nz, kb, pierce, quiet) {
    if (e.dead || e.state === 'dormant' || e.phased) return false;
    if (e.type === 'beetle' && !e.frozen && !pierce && dmg > 1) {      // its shell turns a blade that meets it head-on
      if (-nx * Math.sin(e.dir) - nz * Math.cos(e.dir) > 0.15) {
        dmg = 1;
        burst(e.x - nx * e.r, 0.35, e.z - nz * e.r, 6, [0.8, 0.85, 0.9], 4, 0.06, 0.25, 2);
        A.clink();
        if (!G.hints.shell) { G.hints.shell = true; toast('The Shellback\'s shell', 'it turns the blade. Strike it from behind, or with the heavy swing'); }
      }
    }
    e.hp -= dmg; e.hitT = 0.12;
    e.kx += nx * kb; e.kz += nz * kb;
    if (G.player.up.ember) { if (!(e.burn > 0)) e.burnT = 0.5; e.burn = Math.max(e.burn, 2.2); }   // a new hit feeds the fire; it does not restart the wait for the next burn
    if (quiet) burst(e.x, 0.4, e.z, 2, [1, 0.6, 0.2], 2, 0.07, 0.3);
    else {
      burst(e.x - nx * 0.2, 0.45 + e.r * 0.3, e.z - nz * 0.2, 7, [1, 0.85, 0.5], 4.5, 0.09, 0.35);
      flash(e.x, 0.9, e.z, [1, 0.8, 0.5], 25, 0.14);
      A.hit();
    }
    e.awake = true; e.alert = Math.max(e.alert, 4);
    if (!quiet) alertFoes(e.x, e.z, 6, 3.5, e);
    if (e.hp <= 0) killFoe(e);
    return true;
  }
  function killFoe(e) {
    if (e.dead) return;
    e.dead = true; e.deathT = 0.35; e.m.mat.userData.uFlash.value = 1;
    G.stats.kills++;
    const p = G.player;
    if (p.up.thirst && ++p.killN % 6 === 0) addPickup('heart', e.x + 0.3, e.z, true);   // Thirsting Blade
    if (p.up.ghost) p.dashCd = Math.max(0, p.dashCd - p.dashMax * 0.5);                  // Ghost Step: a kill gives back half the dash
    const elite = !!e.def.elite;
    A.die(elite);
    FX.foeDeath(e);
    const col = e.def.col;
    burst(e.x, 0.4 + e.r * 0.5, e.z, elite ? 46 : 11, col, elite ? 7 : 4, elite ? 0.16 : 0.11, 0.65);
    puff(e.x, e.z, elite ? 16 : 5, col, elite ? 0.3 : 0.18);
    if (e.type === 'sporeling') addZone(e.x, e.z, 1.75, 3.6, 'spore', true, 0.5);      // it bursts: the cloud takes a moment to become deadly
    const g = e.def.gold;
    let coins = g[0] + Math.floor(rnd() * (g[1] - g[0] + 1));
    if (e.elder) coins *= 2;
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
    /* a pooled projectile is reused whichever kind it was made for, so its kind's material must exist before it is given one:
       a spit that reused an orb's mesh used to fly with no material at all, and the renderer threw on every frame of its flight */
    projMats[key] = projMats[key] || new THREE.MeshBasicMaterial({ vertexColors: true });
    if (!pr) {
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
      const wall = !D.isWalkable(lvl, Math.floor(pr.x), Math.floor(pr.z)) || D.hitsProps(pr.x, pr.z, pr.r * 0.5, foeSolids);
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
  const PICKUP_RADIUS = 0.18;       // keep the full collectible silhouette clear of walls and props
  const PICKUP_GAP = 0.32;          // lowest point of every collectible stays this far above the floor: they visibly float
  const PICKUP_REST = 0.42;         // a collectible comes to rest at least this far from rock and scenery

  /* Each model has a different local origin. Work out its lowest point after the rotations
     used in play, so a gem or key cannot be placed with part of its geometry below ground. */
  function pickupGroundOffset(geometry, kind) {
    const pos = geometry && geometry.getAttribute('position');
    if (!pos || !pos.count) return PICKUP_GAP;
    const rx = kind === 'coin' ? Math.PI / 2 : 0;          // coins stand on edge; everything else stands upright
    const c = Math.cos(rx), s = Math.sin(rx);
    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {                 // spinning about the upright axis does not change its height
      const y = c * pos.getY(i) - s * pos.getZ(i);
      if (y < minY) minY = y;
    }
    return PICKUP_GAP - minY + 0.015; // small margin for interpolation and vertex precision
  }

  function pickupPositionClear(x, z, radius) {
    radius = radius || PICKUP_RADIUS;
    if (!lvl || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    const tx = Math.floor(x), tz = Math.floor(z);
    if (!D.isWalkable(lvl, tx, tz)) return false;
    const ti = tz * lvl.w + tx;
    if (lvl.solid && lvl.solid[ti]) return false;

    // Reject locations where the pickup's footprint would be pushed out of rock or scenery.
    const rockPos = D.collideCircle(lvl, x, z, radius);
    if (Math.hypot(rockPos[0] - x, rockPos[1] - z) > 0.002) return false;
    const propPos = D.collideProps(x, z, radius, solidsAll);
    if (Math.hypot(propPos[0] - x, propPos[1] - z) > 0.002) return false;
    return true;
  }

  /* from how many of the four camera turns (Q / E) a floating collectible here can be seen over the rock */
  function sidesSeen(x, z) {
    const tn = Math.tan(CAM_PITCH);
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2, sx = Math.sin(a), cz = Math.cos(a);
      let clear = true;
      for (let s = 0.12; clear && 0.42 + s * tn < 3.7; s += 0.12) if (0.42 + s * tn < rockTop(x + sx * s, z + cz * s)) clear = false;
      if (clear) n++;
    }
    return n;
  }

  /* Drops can originate inside a defeated creature, chest, urn or near a wall. Relocate them
     to the nearest clear floor point before they become visible. */
  function findPickupPosition(x, z) {
    /* first choice: well clear of the walls, on the same open floor, and not behind rock however the camera is turned */
    const open = D.isWalkable(lvl, Math.floor(x), Math.floor(z));
    let best0 = null, seen0 = -1;
    const consider = (px, pz) => {
      if (!pickupPositionClear(px, pz, PICKUP_REST) || (open && !D.los(lvl, x, z, px, pz))) return false;
      const n = sidesSeen(px, pz);
      if (n > seen0) { seen0 = n; best0 = { x: px, z: pz }; }
      return n === 4;
    };
    if (consider(x, z)) return best0;
    for (let r = 0.14; r <= 1.7; r += 0.14) for (let j = 0; j < 24; j++) if (consider(x + Math.cos((j / 24) * TAU) * r, z + Math.sin((j / 24) * TAU) * r)) return best0;
    if (best0) return best0;                              // a narrow passage: the most visible of the clear spots
    if (pickupPositionClear(x, z)) return { x, z };       // tighter still: merely clear of rock and scenery
    const rays = 24, step = 0.14, maxRadius = 2.8;
    for (let r = step; r <= maxRadius; r += step) {
      for (let j = 0; j < rays; j++) {
        const a = (j / rays) * TAU;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (pickupPositionClear(px, pz)) return { x: px, z: pz };
      }
    }

    // A deterministic fallback checks nearby tile centres if the source is inside a large prop.
    let best = null, bestD2 = Infinity;
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const px = cx + dx + 0.5, pz = cz + dz + 0.5;
      const d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d2 < bestD2 && pickupPositionClear(px, pz)) { best = { x: px, z: pz }; bestD2 = d2; }
    }
    return best;
  }

  function addPickup(kind, x, z, pop) {
    const I = inst[kind === 'gem' ? (rnd() < 0.25 ? 'gemv' : 'gem') : kind];
    if (!I || I.list.length >= I.cap) return null;
    const safe = findPickupPosition(x, z);
    if (!safe) return null;
    x = safe.x; z = safe.z;
    const a = rnd() * TAU, sp = pop ? 1.5 + rnd() * 2.4 : 0;
    const pk = { kind, I, idx: I.list.length, x, z, groundOffset: I.groundOffset, y: pop ? 0.35 : 0, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: pop ? 3.6 + rnd() * 2.6 : 0, pop: !!pop, ph: rnd() * TAU, spin: rnd() * TAU };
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
    if (pk.kind === 'coin') {
      const n = (p.up.pockets ? 2 : 1) * (p.up.miser && rnd() < 0.25 ? 2 : 1);         // Deep Pockets doubles every coin; the Miser's Charm a quarter of them again
      p.gold += n; G.stats.gold += n; A.coin(); burst(p.x, 0.5, p.z, 3, [1, 0.85, 0.4], 1.6, 0.08, 0.35, 2);
    } else if (pk.kind === 'gem') { p.gems++; G.stats.gems++; A.gem(); burst(p.x, 0.5, p.z, 6, [0.5, 0.95, 1.2], 2, 0.1, 0.4, 2); }
    else if (pk.kind === 'heart') { if (p.hp >= p.maxHp) return; p.hp = Math.min(p.maxHp, p.hp + 2); A.heart(); burst(p.x, 0.6, p.z, 8, [1, 0.25, 0.3], 2, 0.1, 0.5, 2); }
    else if (pk.kind === 'potion') { if (p.potions >= p.maxPotions) return; p.potions++; A.gem(); }
    else if (pk.kind === 'fire' || pk.kind === 'frost') {
      const cap = pk.kind + 'Max', it = item(pk.kind);             // the first one found is what teaches you to carry it
      if (!p[cap]) { p[cap] = 3; discover(pk.kind); toast(it.name, `${it.desc}  Press ${it.key} to hurl it`); }
      else if (p[pk.kind] >= p[cap]) return;
      p[pk.kind]++;
      A.buy(); burst(p.x, 0.6, p.z, 8, pk.kind === 'fire' ? [1, 0.5, 0.12] : [0.5, 0.85, 1.2], 2.2, 0.1, 0.5, 2);
    }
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
        if (!pickupPositionClear(nx, nz)) { pk.vx *= -0.4; pk.vz *= -0.4; }
        else { pk.x = nx; pk.z = nz; }
        pk.y += pk.vy * dt;
        if (pk.y <= 0) {
          pk.y = 0; pk.vy *= -0.42; pk.vx *= 0.55; pk.vz *= 0.55;
          if (Math.abs(pk.vy) < 1.2) {
            pk.pop = false; pk.vx = pk.vz = 0;
            const rest = findPickupPosition(pk.x, pk.z);     // it drifts off the foot of a wall to where it can be seen
            if (rest) { pk.rx = rest.x; pk.rz = rest.z; }
          }
        }
      } else {
        const dx = p.x - pk.x, dz = p.z - pk.z, d = Math.hypot(dx, dz);
        const want = pk.kind === 'heart' ? p.hp < p.maxHp : pk.kind === 'potion' ? p.potions < p.maxPotions
          : pk.kind === 'fire' ? (!p.fireMax || p.fire < p.fireMax) : pk.kind === 'frost' ? (!p.frostMax || p.frost < p.frostMax) : true;
        const range = pk.kind === 'coin' || pk.kind === 'gem' ? 3 * p.magnet : pk.kind === 'key' ? 4 : (pk.kind === 'fire' || pk.kind === 'frost') ? 2 : 1.5;
        if (pk.rx !== undefined) {                        // settling into its resting place
          pk.x = U.damp(pk.x, pk.rx, 8, dt); pk.z = U.damp(pk.z, pk.rz, 8, dt);
          if ((want && d < range) || Math.hypot(pk.x - pk.rx, pk.z - pk.rz) < 0.02) pk.rx = undefined;
        }
        if (!p.dead && want && d < range) {                 // drawn to the lantern, but never through a wall or solid prop
          const sp = 5 + (range - d) * 5, step = sp * dt;
          const nx = pk.x + (dx / (d || 1)) * step;
          const nz = pk.z + (dz / (d || 1)) * step;
          // Axis-separated checks let a pickup slide around an obstruction without crossing it.
          if (pickupPositionClear(nx, pk.z)) pk.x = nx;
          if (pickupPositionClear(pk.x, nz)) pk.z = nz;
        }
        if (!p.dead && want && d < 0.5) { collect(pk); continue; }
        pk.spin += dt * (pk.kind === 'key' ? 3 : 5);
      }
      const bob = pk.pop ? 0 : Math.sin(t * 3 + pk.ph) * 0.05;
      /* upright, spinning about the vertical (order YXZ: stand it, then turn it), so it never leans whichever way the camera faces */
      E.set(pk.kind === 'coin' ? Math.PI / 2 : 0, pk.spin, 0, 'YXZ');
      Q.setFromEuler(E);
      const floorY = Math.max(0, world && world.floorHeight ? world.floorHeight(pk.x, pk.z) : 0);   // over a pool it floats above the water
      MT.compose(V.set(pk.x, floorY + pk.y + pk.groundOffset + bob, pk.z), Q, ONE);
      pk.I.mesh.setMatrixAt(pk.idx, MT);
      dirty[pk.I.mesh.id] = pk.I.mesh;
    }
    for (const id in dirty) dirty[id].instanceMatrix.needsUpdate = true;
  }
  function applyUpgrade() {                            // what a chest grants: gear this depth has uncovered, never a relic (those are the Wickwright's)
    const p = G.player, pool = C.chestPool(p.up, G.depth);
    if (!pool.length) {
      for (let k = 0; k < 20; k++) addPickup('coin', p.x + (rnd() - 0.5) * 0.8, p.z + (rnd() - 0.5) * 0.8, true);
      toast('An old hoard', 'nothing left to improve — take gold instead');
      return;
    }
    grantUpgrade(pool[(rnd() * pool.length) | 0]);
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
    potion: svg('<path d="M10 2h4M11 2v5l-3.4 7.9A2.5 2.5 0 0 0 9.9 19h4.2a2.5 2.5 0 0 0 2.3-4.1L13 7V2"/><path d="M8.5 14.5h7" stroke="#e5484d"/>'),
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
    undying: svg('<path d="M9 11h6v10H9zM12 11V8"/><path d="M12 2c-2.2 2.4-1 4 0 4.8C13 6 14.2 4.4 12 2Z" fill="#e8b86a" stroke="none"/><path d="M7 14.5h10" stroke="#e8b86a"/>'),
    fire: svg('<path d="M9 2h6M10 2v5l-3.6 6.3A2.7 2.7 0 0 0 8.8 17.4h6.4a2.7 2.7 0 0 0 2.4-4.1L14 7V2"/><path d="M7 12.5h10M9.5 15c1-1.2 2.2-1 2.5 0" stroke="#e88050"/>'),
    frost: svg('<path d="M9 2h6M10 2v5l-3.6 6.3A2.7 2.7 0 0 0 8.8 17.4h6.4a2.7 2.7 0 0 0 2.4-4.1L14 7V2"/><path d="M7 12.5h10M12 11v6M9.4 12.5l5.2 3M14.6 12.5l-5.2 3" stroke="#5fb8e8"/>'),
    ember: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" stroke="#e88050"/>'),
    quick: svg('<path d="M13 2 5 14h6l-1 8 9-13h-6Z"/>'),
    hilt: svg('<path d="M4 20l12-12M16 8l3-3M3 17l4 4M9 15l-2 2"/>'),
    lode: svg('<path d="M6 4v7a6 6 0 0 0 12 0V4M6 4h4M14 4h4M9 20h6"/><path d="M6 9h4M14 9h4" stroke="#4fd2ff"/>'),
    bramble: svg('<path d="M4 20C8 16 9 10 8 4M9 17c4-1 7-4 8-9M7 12C5 10 4 8 4 5"/><path d="M8.5 9.5l2-1M10 14l2 .5M12 12.5l.5-2" stroke="#8fd14f"/>'),
    keen: svg('<path d="M4 20 15 9M15 9l4-6 1 1-4 6-1 1M4 20l-1 1"/><path d="M13 4l1.5 1.5" stroke="#e8b86a"/>'),
    pockets: svg('<path d="M3 8h18l-2 12H5Z"/><path d="M3 8l3-5h12l3 5M9 13h6"/>'),
    wind: svg('<path d="M9 11h6v10H9zM12 11V8"/><path d="M16 5c3 0 4 2 3 4M8 4C5 4 4 6 5 8" stroke="#6fe0d0"/>'),
    ghost: svg('<path d="M6 20c0-6 0-13 6-13s6 7 6 13l-2-1.5L14 20l-2-1.5L10 20l-2-1.5Z"/><circle cx="10" cy="11" r=".8" fill="#4fd2ff" stroke="none"/><circle cx="14" cy="11" r=".8" fill="#4fd2ff" stroke="none"/>'),
    core: svg('<path d="M12 3l7 4v6c0 4.5-3 7.5-7 8.5-4-1-7-4-7-8.5V7Z"/><circle cx="12" cy="11" r="3" stroke="#e88050"/><path d="M12 5v2M12 15v2" stroke="#e88050"/>'),
    titan: svg('<path d="M7 20V9l5-6 5 6v11M4 20h16"/><path d="M9.5 13v4M14.5 13v4"/>'),
    wisp: svg('<circle cx="12" cy="11" r="4.5" stroke="#e8b86a"/><path d="M12 15.5c-1 2-1 3.5 0 5.5M5 9l-2-1M19 9l2-1M6 15l-2 1M18 15l2 1" stroke="#e8b86a"/>'),
    phase: svg('<path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a5 5 0 1 0 5 5" stroke="#4fd2ff"/><path d="M17 3v4h4" stroke="#4fd2ff"/>'),
    miser: svg('<circle cx="10" cy="11" r="6"/><path d="M10 8v6M8.5 9.5h2.2a1.2 1.2 0 0 1 0 2.4H9.3a1.2 1.2 0 0 0 0 2.4h2.2" stroke="#e8b86a"/><circle cx="17" cy="16" r="4" fill="#0b0c12" stroke="#e8b86a"/>'),
    storm: svg('<path d="M13 2 6 13h5l-1 9 8-12h-5Z" stroke="#a6e8ff"/>'),
    crown: svg('<path d="M4 18l-1-9 5 4 4-7 4 7 5-4-1 9Z"/><path d="M4 18h16"/><circle cx="12" cy="14" r="1" fill="#b48cff" stroke="none"/>')
  };
  const levelOf = (id) => G.player.up[id] || 0;
  const priceOf = (it) => (Array.isArray(it.gold) ? it.gold[Math.min(levelOf(it.id), it.gold.length - 1)] : it.gold);
  /* 'ok' it can be bought now · 'poor' the purse is short · 'full' a provision with no room for it · 'done' nothing more to gain */
  function wareState(it) {
    const p = G.player;
    if (it.kind === 'provision') {
      if (it.id === 'stew' ? p.hp >= p.maxHp : p.potions >= p.maxPotions) return 'full';
      return p.gold >= it.gold ? 'ok' : 'poor';
    }
    if (it.kind === 'consumable') {
      if (p[it.id + 'Max'] && p[it.id] >= p[it.id + 'Max']) return 'full';
      return p.gold >= it.gold ? 'ok' : 'poor';
    }
    if (levelOf(it.id) >= UPG_MAX[it.id]) return 'done';
    return it.kind === 'relic' ? (p.gems >= it.shards ? 'ok' : 'poor') : (p.gold >= priceOf(it) ? 'ok' : 'poor');
  }
  function canAffordAnything() {
    return !!merchant && stock.some((it) => wareState(it) === 'ok');
  }
  /* first time an item is held: it is known from then on, and shows by name in the satchel */
  function discover(id) {
    if (profile.found[id]) return;
    profile.found[id] = true;
    if (!G.exploring) SV.saveProfile(profile);
  }
  function grantUpgrade(id) {                           // one place where every piece of gear and every relic takes effect
    const p = G.player, u = item(id);
    if (!u || (u.kind !== 'gear' && u.kind !== 'relic')) return null;
    const before = p.relics || 0;
    p.up[id] = (p.up[id] || 0) + 1;
    recalc(p);                                          // every number is worked out again from the gear
    if (id === 'heart') p.hp = Math.min(p.maxHp, p.hp + 2);                        // a new heart comes filled
    else if (id === 'satchel') p.potions = Math.min(p.maxPotions, p.potions + 1);
    else if (id === 'crown') p.hp = Math.min(p.maxHp, p.hp + 2 * p.relics);        // the Hollow Crown: a filled heart for every relic carried, those already held included
    else if (p.up.crown && p.relics > before) p.hp = Math.min(p.maxHp, p.hp + 2 * (p.relics - before));
    if (id === 'wisp') p.wispT = 1.2;                   // the Cinder Wisp wakes at once
    discover(id);
    toast(u.name, u.desc);
    renderUpgrades();
    return u;
  }
  function renderShop() {
    const p = G.player;
    $('shop-gold').textContent = p.gold; $('shop-gems').textContent = p.gems;
    const ware = (it) => {
      const st = wareState(it), lv = levelOf(it.id), max = UPG_MAX[it.id] || 0, shard = it.kind === 'relic';
      const pips = max > 1 ? `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>` : '';
      const isNew = it.tier === G.depth && st !== 'done' ? '<em class="new">New</em>' : '';          // what this depth uncovered, tagged on the icon's corner
      const price = st === 'done' ? '<em>Owned</em>' : st === 'full' ? `<em>${it.id === 'stew' ? 'Hale' : it.id === 'flask' ? 'Flasks full' : 'Satchel full'}</em>`
        : `${shard ? it.shards : priceOf(it)}<span class="ico">${shard ? ICON.gem : ICON.coin}</span>`;
      return `<div class="ware ${it.kind} ${st === 'ok' ? 'ok' : st}" data-ware="${it.id}" title="${(it.name + ' — ' + it.desc).replace(/"/g, '')}">` +
        `<div class="pic">${WARE_ICONS[it.id] || ''}${isNew}</div><div class="txt"><b><span class="nm">${it.name}</span>${pips}</b><span>${it.desc}</span></div><div class="price${shard ? ' shard' : ''}">${price}</div></div>`;
    };
    $('shop-provisions').innerHTML = stock.filter((it) => it.kind === 'provision' || it.kind === 'consumable').map(ware).join('');   // what can be hurled sits on his provisions shelf
    $('shop-gear').innerHTML = stock.filter((it) => it.kind === 'gear').map(ware).join('');
    $('shop-relics').innerHTML = stock.filter((it) => it.kind === 'relic').map(ware).join('');
  }
  function shopSay(text) {
    const m = $('shop-msg');
    m.style.opacity = 0;
    requestAnimationFrame(() => { m.textContent = text; m.style.opacity = 1; });
  }
  function openShop() {
    const p = G.player;
    if (G.state !== 'play' || !merchant || Math.hypot(merchant.x - p.x, merchant.z - p.z) > 2.6) return false;
    flushInput();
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
    flushInput();
    G.state = 'play'; $('shop').classList.remove('on');
  }
  function buy(id) {
    const p = G.player, it = stock.find((w) => w.id === id);
    if (G.state !== 'shop' || !it) return false;
    const st = wareState(it);
    if (st !== 'ok') {                                  // he says why, and it is always about the money
      A.nope();
      shopSay(st === 'done' ? `“${it.name}? You already have all there is of it.”`
        : st === 'full' ? `“${it.id === 'stew' ? 'You are already whole. Save your coin.' : it.id === 'flask' ? 'Your flasks are full.' : 'You have no room for another of those.'}”`
        : it.kind === 'relic' ? `“${it.name} is not for coin. ${it.shards} white shards, and not one fewer.”`
        : `“${it.name}? Come back with ${priceOf(it) - p.gold} more coin.”`);
      return false;
    }
    merchant.m.hop = 0.5;
    if (it.kind === 'provision') {
      p.gold -= it.gold;
      if (it.id === 'stew') { p.hp = Math.min(p.maxHp, p.hp + 4); A.heart(); burst(p.x, 0.7, p.z, 14, [1, 0.5, 0.3], 2.5, 0.1, 0.6, 2); shopSay('“Marrow stew. Eat it while it is hot.”'); }
      else { p.potions++; A.potion(); burst(p.x, 0.7, p.z, 12, [0.4, 1, 0.9], 2.5, 0.1, 0.6, 2); shopSay('“An ember potion. Do not drink it all at once.”'); }
      A.buy();
    } else if (it.kind === 'consumable') {              // one more of what can be hurled; the first one is what teaches you to carry it
      p.gold -= it.gold;
      const first = !p[it.id + 'Max'];
      if (first) { p[it.id + 'Max'] = 3; discover(it.id); }
      p[it.id]++;
      A.buy();
      burst(p.x, 0.7, p.z, 12, it.id === 'fire' ? [1, 0.5, 0.12] : [0.5, 0.85, 1.2], 2.5, 0.1, 0.6, 2);
      shopSay(`“${it.name}. ${first ? `Press ${it.key} when you want it thrown. ` : ''}Mind where it lands: the mountain does not give things back.”`);
    } else if (it.kind === 'relic') {                   // shards only: a relic is a thing the mountain remembered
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
  function cinderTrail(dt, x0, z0, x1, z1) {       // Cinder Trail: leave a bright, continuous line of fire behind the dash
    const p = G.player, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    FX.cinder.step(x0, z0, x1, z1);                   // the ribbon, the tongues of fire and the light (vfx.js)

    // Test the complete dash segment, not just the player's final position, so fast dashes cannot skip foes.
    const seg2 = Math.max(0.0001, dx * dx + dz * dz);
    if (len > 0.015) for (const e of enemies.slice()) {
      if (e.dead || e.trailId === p.dashId || e.state === 'dormant' || e.phased) continue;
      const t = U.clamp(((e.x - x0) * dx + (e.z - z0) * dz) / seg2, 0, 1);
      const cx = x0 + dx * t, cz = z0 + dz * t;
      const ox = e.x - cx, oz = e.z - cz, d = Math.hypot(ox, oz);
      if (d >= 0.48 + e.r) continue;
      e.trailId = p.dashId;
      const hpBefore = e.hp;
      if (hurtFoe(e, 5, ox / (d || 1), oz / (d || 1), 6, true) && !e.dead) {
        e.cinderBurn = Math.max(e.cinderBurn, 2.2);
        e.cinderBurnT = Math.min(e.cinderBurnT > 0 ? e.cinderBurnT : 0.28, 0.28);
        burst(e.x, 0.65 + e.r * 0.35, e.z, 18, [1.55, 0.38, 0.035], 3.8, 0.13, 0.58, 1.8);
        flash(e.x, 0.9 + e.r * 0.25, e.z, [1.0, 0.28, 0.035], 36, 0.24);
        FX.cinder.ignite(e, hpBefore);                  // it catches: flames, glowing skin, a health bar that drains
      }
    }
  }
  function fireNova() {                                 // Ember Draught: the tonic comes back up as a ring of fire
    const p = G.player, R = 3.3;
    novaN++;
    ring(p.x, p.z, [1, 0.55, 0.15], R, 0.55); flash(p.x, 1.1, p.z, [1, 0.5, 0.15], 70, 0.5);
    FX.nova(p.x, p.z, R);
    burst(p.x, 0.4, p.z, 46, [1, 0.5, 0.12], 6.5, 0.14, 0.6, 2.5);
    for (const e of enemies.slice()) {
      if (e.dead) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d < R + e.r) hurtFoe(e, p.dmg + 2, dx / (d || 1), dz / (d || 1), 12);
    }
    A.nova();
  }

  /* ---------- what is hurled, and what it leaves behind ---------- */
  /* A patch of ground that does something for a while: fire that scorches foes, or spores that
     choke you. `hostile` says who it hurts; `delay` is how long before it can hurt anyone. */
  function addZone(x, z, r, dur, kind, hostile, delay) {
    if (zones.length >= 12) zones.shift();
    zones.push({ x, z, r, t: 0, dur, kind, hostile: !!hostile, delay: delay || 0, tick: 0 });
    if (kind === 'fire') FX.patch('fire', x, z, r, dur, hostile, delay);
    ring(x, z, kind === 'fire' ? [1, 0.5, 0.12] : [0.8, 0.6, 0.9], r, 0.5);
  }
  function updateZones(dt) {
    const p = G.player;
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      z.t += dt;
      if (z.t >= z.dur) { zones.splice(i, 1); continue; }
      const live = z.t > z.delay, k = 1 - z.t / z.dur;
      /* the look of it: a scatter of embers, or a low drifting haze */
      if (rnd() < dt * (z.kind === 'fire' ? 26 : 9) * k) {
        if (z.kind === 'fire') glow.emit({ x: z.x + (rnd() - 0.5) * z.r * 1.7, y: 0.05, z: z.z + (rnd() - 0.5) * z.r * 1.7, vx: (rnd() - 0.5) * 0.4, vy: 0.8 + rnd() * 1.2, vz: (rnd() - 0.5) * 0.4, life: 0.35 + rnd() * 0.3, size: 0.14, sizeEnd: 0.02, r: 1, g: 0.45, b: 0.08, alpha: 0.85 });
        else dust.emit({ x: z.x + (rnd() - 0.5) * z.r * 1.9, y: 0.1 + rnd() * 0.5, z: z.z + (rnd() - 0.5) * z.r * 1.9, vx: (rnd() - 0.5) * 0.25, vy: 0.12 + rnd() * 0.15, vz: (rnd() - 0.5) * 0.25, life: 1.1, size: 0.3, sizeEnd: 0.7, r: 0.75, g: 0.55, b: 0.85, alpha: 0.5 });
      }
      if (!live) continue;
      if (z.hostile) {
        if (Math.hypot(p.x - z.x, p.z - z.z) < z.r) hurtPlayer(1, z.x + (rnd() - 0.5), z.z + (rnd() - 0.5));     // the grace after a blow is what spaces these out
      } else {
        z.tick -= dt;
        if (z.tick <= 0) {
          z.tick = 0.45;
          for (const e of enemies.slice()) if (!e.dead && !e.phased && e.state !== 'dormant' && Math.hypot(e.x - z.x, e.z - z.z) < z.r + e.r) hurtFoe(e, 1, 0, 0, 0, true, true);
        }
      }
    }
  }
  /* Hurl a Fire Flask or a Frost Vial at wherever you are aiming. */
  function throwThing(what, aimMouse) {
    const p = G.player;
    if (G.state !== 'play' || p.dead || p.dropT > 0 || p.dashT > 0 || p.atkT > 0 || p.drinkT > 0 || p.throwT > 0) return false;
    if (!(p[what] > 0)) { A.nope(); return false; }
    p[what]--;
    /* where it is meant to land: the pointer's place in the world, not too far, or straight ahead */
    let tx = p.x + Math.sin(p.dir) * 4, tz = p.z + Math.cos(p.dir) * 4;
    if (aimMouse) {
      const dx = mouse.wx - p.x, dz = mouse.wz - p.z, d = Math.hypot(dx, dz);
      if (d > 0.01) { const k = U.clamp(d, 1.5, 7) / d; tx = p.x + dx * k; tz = p.z + dz * k; }
    }
    p.dir = Math.atan2(tx - p.x, tz - p.z);
    const T = 0.55, y0 = 0.95, g = 14;
    const mat = thrownMats[what] || (thrownMats[what] = M.material({ roughness: 0.3 }));
    const mesh = new THREE.Mesh(what === 'fire' ? M.fireGeo() : M.frostGeo(), mat);
    const x0 = p.x + Math.sin(p.dir) * 0.4, z0 = p.z + Math.cos(p.dir) * 0.4;
    mesh.position.set(x0, y0, z0);
    scene.add(mesh);
    thrown.push({ kind: what, mesh, x: x0, y: y0, z: z0, vx: (tx - x0) / T, vz: (tz - z0) / T, vy: -y0 / T + 0.5 * g * T, g, t: 0, fxT: 0,
      glow: glow.emit({ x: x0, y: y0, z: z0, size: what === 'fire' ? 0.72 : 0.62, sizeEnd: what === 'fire' ? 0.72 : 0.62, life: 1e9, hold: true, r: what === 'fire' ? 1.5 : 0.45, g: what === 'fire' ? 0.48 : 0.85, b: what === 'fire' ? 0.06 : 1.55, alpha: 0.78 }) });
    p.throwDur = 0.42; p.throwT = p.throwDur; p.throwKind = what;
    p.atkT = 0; p.atkHit = true;                         // use the dedicated throw pose, not a sword strike
    A.swing(what === 'fire' ? 1.05 : 0.9);
    FX.hudPulse(what);
    return true;
  }
  function updateThrown(dt) {
    for (let i = thrown.length - 1; i >= 0; i--) {
      const t = thrown[i];
      t.t += dt;
      t.vy -= t.g * dt;
      const nx = t.x + t.vx * dt, nz = t.z + t.vz * dt;
      const wall = !D.isWalkable(lvl, Math.floor(nx), Math.floor(nz));
      if (!wall) { t.x = nx; t.z = nz; }                  // it drops at the foot of the rock it strikes
      t.y += t.vy * dt;
      t.mesh.position.set(t.x, t.y, t.z); t.mesh.rotation.x += dt * (t.kind === 'fire' ? 12 : 9); t.mesh.rotation.z += dt * (t.kind === 'fire' ? 8 : 6);
      glow.set(t.glow, { x: t.x, y: t.y, z: t.z });
      FX.flask.trail(t.kind, t.x, t.y, t.z, t.vx, t.vz, dt);   // a comet of flame, or a drift of snowflakes (vfx.js)
      if (t.y > 0.05 && !wall && t.t < 2.5) continue;
      scene.remove(t.mesh); glow.kill(t.glow); thrown.splice(i, 1);
      if (t.kind === 'fire') {
        const R = 2.4;
        flash(t.x, 0.8, t.z, [1, 0.5, 0.12], 85, 0.46);
        ring(t.x, t.z, [1, 0.5, 0.12], R + 0.4, 0.52, 0.08);
        ring(t.x, t.z, [1.0, 0.82, 0.32], R * 0.62, 0.38, 0.11);
        burst(t.x, 0.4, t.z, 52, [1, 0.5, 0.1], 7.2, 0.16, 0.72, 2.8);
        puff(t.x, t.z, 12, [0.3, 0.2, 0.15], 0.34);
        for (let j = 0; j < 18; j++) {
          const a = rnd() * TAU, r = 0.25 + rnd() * 1.15;
          glow.emit({ x: t.x + Math.cos(a) * r, y: 0.08, z: t.z + Math.sin(a) * r,
            vx: Math.cos(a) * (0.5 + rnd() * 1.2), vy: 1.0 + rnd() * 1.8, vz: Math.sin(a) * (0.5 + rnd() * 1.2),
            life: 0.45 + rnd() * 0.35, size: 0.13 + rnd() * 0.08, sizeEnd: 0.015, r: 1.0, g: 0.34 + rnd() * 0.3, b: 0.025, alpha: 0.92 });
        }
        for (const e of enemies.slice()) {
          if (e.dead || e.phased || e.state === 'dormant' || Math.hypot(e.x - t.x, e.z - t.z) > R + e.r) continue;
          const dx = e.x - t.x, dz = e.z - t.z, d = Math.hypot(dx, dz) || 1;
          hurtFoe(e, 4, dx / d, dz / d, 7, true);
        }
        FX.flask.impact('fire', t.x, t.z, R);                   // glass, fireball, column of flame, circle of fire
        addZone(t.x, t.z, R * 0.8, 2.6, 'fire', false, 0);      // and the ground keeps burning
        G.shake = Math.max(G.shake, 0.5); A.blast();
      } else {
        const R = 3.2;
        flash(t.x, 1.0, t.z, [0.6, 0.85, 1.4], 75, 0.42);
        ring(t.x, t.z, [0.55, 0.86, 1.5], R, 0.58, 0.09);
        ring(t.x, t.z, [0.82, 0.96, 1.6], R * 0.56, 0.42, 0.12);
        burst(t.x, 0.5, t.z, 56, [0.7, 0.9, 1.3], 6.8, 0.14, 0.72, 2.2);
        for (let j = 0; j < 18; j++) {
          const a = rnd() * TAU, r = 0.4 + rnd() * 1.1;
          glow.emit({ x: t.x + Math.cos(a) * r, y: 0.12 + rnd() * 0.18, z: t.z + Math.sin(a) * r,
            vx: Math.cos(a) * (0.75 + rnd() * 1.25), vy: 0.35 + rnd() * 0.9, vz: Math.sin(a) * (0.75 + rnd() * 1.25),
            life: 0.5 + rnd() * 0.35, size: 0.1 + rnd() * 0.08, sizeEnd: 0.01, r: 0.42, g: 0.82, b: 1.5, alpha: 0.9 });
        }
        for (const e of enemies.slice()) {
          if (e.dead || e.phased || e.state === 'dormant' || Math.hypot(e.x - t.x, e.z - t.z) > R + e.r) continue;
          if (e.def.elite) { burst(e.x, 0.6, e.z, 6, [0.6, 0.85, 1.3], 2, 0.08, 0.3); continue; }      // the Warden and the King are too full of fire to freeze
          if (e.thawT > 0) continue;                                 // nor twice running: a moment's grace after thawing
          e.frozen = 3; e.kx = e.kz = 0;
          flash(e.x, 0.75, e.z, [0.55, 0.85, 1.5], 24, 0.22);
          ring(e.x, e.z, [0.6, 0.9, 1.5], 0.95, 0.34, 0.08);
          burst(e.x, 0.5, e.z, 16, [0.7, 0.95, 1.4], 3.1, 0.11, 0.58, 1.8);
        }
        FX.flask.impact('frost', t.x, t.z, R);                  // glass, ice dome, spikes, frozen ground
        A.freeze();
      }
    }
  }

  /* Cinder Wisp: a mote of living fire that circles its bearer and looses a spark at the nearest creature in sight */
  function updateWisp(dt) {
    const p = G.player, on = !!p.up.wisp && !p.dead && G.state === 'play';
    if (!on) {
      if (wisp.m.root.visible) { wisp.m.root.visible = false; if (wisp.id >= 0) { glow.kill(wisp.id); wisp.id = -1; } }
      return;
    }
    const t = S.uTime.value, a = t * 2.1, x = p.x + Math.cos(a) * 0.95, y = 1.25 + Math.sin(t * 3.3) * 0.12, z = p.z + Math.sin(a) * 0.95, u = wisp.m.mat.userData;
    wisp.m.root.visible = true;
    wisp.m.root.position.set(x, y, z);
    ED.sampleBake(lvl, x, y, z, bakeOut);
    u.uWarm.value.copy(bakeOut.warm); u.uWarm.value.r += 0.5; u.uWarm.value.g += 0.25;
    u.uCool.value.copy(bakeOut.cool);
    if (wisp.id < 0) wisp.id = glow.emit({ size: 0.9, sizeEnd: 0.9, life: 1e9, hold: true, r: 1, g: 0.6, b: 0.2, alpha: 0.5 });
    glow.set(wisp.id, { x, y, z });
    if (rnd() < dt * 18) glow.emit({ x: x + (rnd() - 0.5) * 0.2, y: y + (rnd() - 0.5) * 0.2, z: z + (rnd() - 0.5) * 0.2, vy: -0.2, life: 0.5, size: 0.07, sizeEnd: 0.01, r: 1, g: 0.6, b: 0.2, alpha: 0.6 });
    p.wispT -= dt;
    if (p.wispT > 0) return;
    let best = null, bd = 8.5;
    for (const e of enemies) {
      if (e.dead || e.phased || e.state === 'dormant' || !e.awake) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bd && d > 0.3 && D.los(lvl, x, z, e.x, e.z)) { bd = d; best = e; }
    }
    if (!best) { p.wispT = 0.35; return; }              // nothing in reach: look again shortly
    p.wispT = 2.4;
    const d = Math.hypot(best.x - x, best.z - z) || 1;
    sparkMat = sparkMat || new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(M.sparkGeo(), sparkMat);
    mesh.position.set(x, y - 0.1, z);
    scene.add(mesh);
    sparksFired++;
    sparks.push({ mesh, x, y: y - 0.1, z, vx: ((best.x - x) / d) * 12, vz: ((best.z - z) / d) * 12, life: 1.2,
      glow: glow.emit({ x, y: y - 0.1, z, size: 0.55, sizeEnd: 0.55, life: 1e9, hold: true, r: 1, g: 0.65, b: 0.2, alpha: 0.7 }) });
    A.spit();
  }
  function updateSparks(dt) {
    const p = G.player;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      s.x += s.vx * dt; s.z += s.vz * dt;
      let hit = s.life <= 0 || !D.isWalkable(lvl, Math.floor(s.x), Math.floor(s.z));
      for (const e of enemies) {
        if (e.dead || e.phased || e.state === 'dormant') continue;
        if (Math.hypot(e.x - s.x, e.z - s.z) < e.r + 0.3) {
          const d = Math.hypot(e.x - p.x, e.z - p.z) || 1;
          hurtFoe(e, p.dmg, (e.x - p.x) / d, (e.z - p.z) / d, 2);
          hit = true; break;
        }
      }
      if (hit) { burst(s.x, s.y, s.z, 6, [1, 0.7, 0.25], 3, 0.08, 0.3); scene.remove(s.mesh); glow.kill(s.glow); sparks.splice(i, 1); continue; }
      s.mesh.position.set(s.x, s.y, s.z);
      glow.set(s.glow, { x: s.x, y: s.y, z: s.z });
    }
  }
  let coreT = 0;
  function updateCore(dt) {                             // Warden's Core: the lantern itself sears whatever comes close
    const p = G.player;
    if (!p.up.core || p.dead) return;
    coreT -= dt;
    if (coreT > 0) return;
    coreT = 2.5;
    for (const e of enemies) if (!e.dead && !e.phased && e.state !== 'dormant' && Math.hypot(e.x - p.x, e.z - p.z) < 2.3 + e.r) { if (!(e.burn > 0)) e.burnT = 0.35; e.burn = 2.4; e.awake = true; }
  }

  /* ---------- the satchel: everything carried, and what this depth has yet to show ---------- */
  function openInventory() {
    if (G.state !== 'play' && G.state !== 'pause') return false;
    if (G.state === 'pause') { $('fade').classList.add('clear'); $('fade').classList.remove('text'); }
    flushInput();
    G.state = 'inv';
    renderInventory();
    $('inv').classList.add('on');
    A.open();
    return true;
  }
  function closeInventory() {
    if (G.state !== 'inv') return;
    $('inv').classList.remove('on');
    resumePlay();
  }
  function renderInventory() {
    const p = G.player, run = Math.max(0, G.time - G.stats.t0), mm = Math.floor(run / 60), ss = Math.floor(run % 60);
    $('inv-head').textContent = `Depth ${ED.roman(G.depth)} · ${lvl.info.name}`;
    $('inv-stats').textContent = `${p.gold} gold · ${p.gems} white shards · ${G.stats.kills} slain · ${mm}:${String(ss).padStart(2, '0')}`;
    const pips = (it) => { const max = UPG_MAX[it.id], n = p.up[it.id]; return max > 1 ? `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>` : ''; };
    const row = (it, cls, title, text) => `<div class="ware ${it.kind} ${cls}" title="${title.replace(/"/g, '')}"><div class="pic">${WARE_ICONS[it.id] || ''}</div><div class="txt"><b><span class="nm">${title}</span></b><span>${text}</span></div></div>`;
    /* what is carried and used by hand. A kind shows as a mystery once its depth has been reached, and by name once found. */
    const carried = C.ITEMS.filter((it) => it.kind === 'consumable' && (it.id === 'potion' || it.tier <= G.depth || p[it.id + 'Max']));
    $('inv-carry').innerHTML = carried.map((it) => {
      const held = it.id === 'potion' ? p.potions : p[it.id], cap = it.id === 'potion' ? p.maxPotions : p[it.id + 'Max'];
      return cap ? row(it, 'have', `${it.name} · ${held} of ${cap} · ${it.key}`, it.desc) : row(it, 'mystery', 'Not yet found', 'Something new to carry, somewhere on this depth.');
    }).join('');
    const gear = C.ITEMS.filter((it) => it.kind === 'gear' && (p.up[it.id] || it.tier <= G.depth));
    $('inv-gear').innerHTML = gear.map((it) => p.up[it.id] ? row(it, 'have', `${it.name}${pips(it)}`, it.desc) : row(it, 'mystery', 'Not yet found', 'The Wickwright stocks it on this depth, or a chest may hold it.')).join('');
    const relics = C.ITEMS.filter((it) => it.kind === 'relic' && (p.up[it.id] || it.tier <= G.depth));
    $('inv-relics').innerHTML = relics.map((it) => p.up[it.id] ? row(it, 'have', it.name, it.desc) : row(it, 'mystery', 'Not yet found', `A relic for ${it.shards} white shards, at his stall.`)).join('');
    const deeper = C.ITEMS.filter((it) => it.kind !== 'provision' && it.tier > G.depth && !(it.kind === 'consumable' && it.id === 'potion')).length;
    $('inv-deeper').textContent = deeper ? `${deeper} thing${deeper === 1 ? '' : 's'} still lie hidden on deeper depths.` : 'Everything the mountain keeps has been uncovered.';
    const known = Object.keys(C.FOES).filter((id) => C.FOES[id].tier <= G.depth || profile.met[id]);
    $('inv-creatures').innerHTML = known.map((id) => `<span class="chip foe${profile.met[id] ? '' : ' mystery'}">${profile.met[id] ? C.FOES[id].name : '???'}</span>`).join('');
    $('inv-counts').textContent = `${p.relics} of ${C.ITEMS.filter((it) => it.kind === 'relic').length} relics · ${C.ITEMS.filter((it) => it.kind === 'gear' && p.up[it.id]).length} pieces of gear`;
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
  /* Three kinds of trap. Spikes and rune plates wake when you step near: a warning first, then
     the strike. A fire vent keeps its own time, and only while you are near enough to see it coming.
     warn: how long it shows itself · out: how long the strike lasts · rest: before it can wake again
     arm: how close you must come · reach: how far the strike carries */
  const TRAP = {
    spike: { warn: 0.42, out: 1.0, rest: 0.8, arm: 0.8, reach: 0.66 },
    rune: { warn: 0.75, out: 0.55, rest: 0.9, arm: 1.05, reach: 1.0 },
    vent: { warn: 0.9, out: 0.75, rest: 2.4, arm: 18, reach: 0.72 }
  };
  function updateTrap(s, dt) {
    const p = G.player, u = s.m.mat.userData, near = Math.hypot(s.x - p.x, s.z - p.z), cfg = TRAP[s.kind];
    ED.sampleBake(lvl, s.x, 0.2, s.z, bakeOut);
    u.uWarm.value.copy(bakeOut.warm); u.uCool.value.copy(bakeOut.cool);
    s.t -= dt;
    const wake = !p.dead && p.dropT <= 0;               // nothing springs under a body, or under someone still falling
    if (s.kind === 'spike') {
      if (s.state === 'idle' && wake && near < cfg.arm && s.t <= 0) { s.state = 'warn'; s.t = cfg.warn; A.trap(); }
      else if (s.state === 'warn' && s.t <= 0) { s.state = 'out'; s.t = cfg.out; A.trap(); if (near < cfg.reach) hurtPlayer(1, s.x, s.z); }
      else if (s.state === 'out' && s.t <= 0) { s.state = 'in'; s.t = 0.3; }
      else if (s.state === 'in' && s.t <= 0) { s.state = 'idle'; s.t = cfg.rest; }
      const y = s.state === 'warn' ? -0.56 : s.state === 'out' ? 0 : s.state === 'in' ? -0.62 * (s.t / 0.3) : -0.62;
      s.m.root.position.y = U.damp(s.m.root.position.y, y, s.state === 'out' ? 60 : 22, dt);
      if (s.state === 'warn') { u.uWarm.value.r += 0.5; u.uWarm.value.g += 0.1; u.uWarm.value.b += 0.05; }
      return;
    }
    if (s.kind === 'rune') {
      if (s.state === 'idle' && wake && near < cfg.arm && s.t <= 0) { s.state = 'warn'; s.t = cfg.warn; A.charge(); }
      else if (s.state === 'warn' && s.t <= 0) {
        s.state = 'out'; s.t = cfg.out; A.trap();
        if (near < cfg.reach) hurtPlayer(1, s.x, s.z);
        flash(s.x, 0.6, s.z, [0.7, 0.4, 1.4], 50, 0.3); burst(s.x, 0.3, s.z, 14, [0.8, 0.5, 1.5], 3.5, 0.1, 0.5, 2);
      }
      else if (s.state === 'out' && s.t <= 0) { s.state = 'idle'; s.t = cfg.rest; }
      const k = s.state === 'warn' ? 1 - s.t / cfg.warn : s.state === 'out' ? 1 : 0.25;
      u.uCool.value.r += 0.7 * k; u.uCool.value.g += 0.3 * k; u.uCool.value.b += 1.8 * k;
      s.m.root.rotation.y += dt * (s.state === 'warn' ? 3 : 0.4);
      return;
    }
    /* a vent */
    if (near > cfg.arm) return;
    if (s.state === 'idle' && s.t <= 0) { s.state = 'warn'; s.t = cfg.warn; if (near < 11) A.charge(); }
    else if (s.state === 'warn' && s.t <= 0) {
      s.state = 'out'; s.t = cfg.out; s.m.flame.visible = true; A.slam();
      burst(s.x, 0.3, s.z, 12, [1, 0.5, 0.1], 4, 0.1, 0.5, 3);
    }
    else if (s.state === 'out' && s.t <= 0) { s.state = 'idle'; s.t = cfg.rest + rnd() * 1.6; s.m.flame.visible = false; }
    if (s.state === 'out' && wake && near < cfg.reach) hurtPlayer(1, s.x, s.z);        // it burns the whole time it is up
    const k = s.state === 'warn' ? 0.5 + 0.5 * (1 - s.t / cfg.warn) : s.state === 'out' ? 1 : 0.35;
    u.uWarm.value.r += 1.2 * k; u.uWarm.value.g += 0.45 * k; u.uWarm.value.b += 0.08 * k;
    if (s.m.flame.visible) {
      const g = s.state === 'out' ? Math.min(1, (cfg.out - s.t) / 0.1) : 0.01;
      s.m.flame.scale.set(g, g * (0.75 + 0.25 * Math.sin(S.uTime.value * 23)), g);
    } else if (s.state === 'warn' && rnd() < dt * 30) {
      glow.emit({ x: s.x + (rnd() - 0.5) * 0.4, y: 0.1, z: s.z + (rnd() - 0.5) * 0.4, vy: 1.5 + rnd() * 2, life: 0.4, size: 0.07, sizeEnd: 0.01, r: 1, g: 0.5, b: 0.1, alpha: 0.9 });
    }
  }
  function updateInteract(dt) {
    const p = G.player, t = S.uTime.value;
    if (!p.dead && p.dropT <= 0) {
      for (const c of chests) if (!c.open && Math.hypot(c.x - p.x, c.z - p.z) < 1.05) openChest(c);
      for (const s of spikes) updateTrap(s, dt);
      if (gate && gate.open && G.state === 'play' && Math.hypot(gate.x - p.x, gate.z - p.z) < 0.85) startDescend();
    }
    for (const c of chests) {
      if (c.open && c.t < 0.6) { c.t += dt; c.m.lid.rotation.x = -1.9 * (1 - Math.pow(1 - Math.min(1, c.t / 0.5), 3)); }
      ED.sampleBake(lvl, c.x, 0.3, c.z, bakeOut);
      c.m.mat.userData.uWarm.value.copy(bakeOut.warm); c.m.mat.userData.uCool.value.copy(bakeOut.cool);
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
    const p = G.player, t = S.uTime.value, bio = C.BIOMES[lvl.pi];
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
      } else if (g.kind === 'way') {                      // motes of the waystone's own light, rising off it
        if (rnd() < 0.12) glow.emit({ x: g.x + (rnd() - 0.5) * 0.5, y: 0.2, z: g.z + (rnd() - 0.5) * 0.5, vy: 0.3 + rnd() * 0.3, life: 1.6, size: 0.05, sizeEnd: 0.01, r: 0.4, g: 1, b: 0.85, alpha: 0.7 });
      } else if (g.kind === 'mist') {                     // the spray of a fall is thrown where it lands, below
      } else if (rnd() < 0.22) {
        glow.emit({ x: g.x + (rnd() - 0.5) * g.s * 1.6, y: 0.05, z: g.z + (rnd() - 0.5) * g.s * 1.6, vx: (rnd() - 0.5) * 0.3, vy: 0.5 + rnd() * 0.7, vz: (rnd() - 0.5) * 0.3, life: 1 + rnd() * 0.8, size: 0.05, sizeEnd: 0.01, r: 1, g: 0.45, b: 0.08, alpha: 0.9 });
      }
    }
    /* what drifts in the air of this stratum: fireflies and leaf litter, snow, marsh lights and mist, embers and ash, void motes */
    for (const d of bio.drift) {
      if (rnd() > d.rate * 0.3) continue;
      const x = p.x + (rnd() - 0.5) * 16, z = p.z + (rnd() - 0.5) * 16;
      if (!D.isWalkable(lvl, Math.floor(x), Math.floor(z))) continue;
      glow.emit({ x, y: 0.3 + rnd() * 3.4, z, vx: (rnd() - 0.5) * d.vx, vy: d.vy * (0.6 + rnd() * 0.8), vz: (rnd() - 0.5) * d.vx, life: d.life * (0.7 + rnd() * 0.6), size: d.size, sizeEnd: d.size * 0.4, r: d.r, g: d.g, b: d.b, alpha: 0.5, drag: 0.2 });
    }
    for (const f of world.falls) {                        // spray where a waterfall lands
      if (Math.abs(f.x - p.x) > 20 || Math.abs(f.z - p.z) > 20) continue;
      for (let k = 0; k < 2; k++) glow.emit({ x: f.x + (rnd() - 0.5) * f.w * 1.6, y: 0.1 + rnd() * 0.3, z: f.z + (rnd() - 0.5) * f.w * 1.6, vx: (rnd() - 0.5) * 1.2, vy: 0.8 + rnd() * 1.4, vz: (rnd() - 0.5) * 1.2, life: 0.5 + rnd() * 0.4, size: 0.06, sizeEnd: 0.02, r: 0.75, g: 0.88, b: 1, alpha: 0.7, grav: 4 });
      if (rnd() < 0.1) dust.emit({ x: f.x + (rnd() - 0.5) * f.w * 2, y: 0.3, z: f.z + (rnd() - 0.5) * f.w * 2, vx: (rnd() - 0.5) * 0.5, vy: 0.25 + rnd() * 0.2, vz: (rnd() - 0.5) * 0.5, life: 1.4, size: 0.2, sizeEnd: 0.7, r: 0.7, g: 0.85, b: 0.95, alpha: 0.22 });
    }
    /* what rises out of a chasm near you: a slow drift in the stratum's own colour, so the pit has depth */
    for (let k = 0; k < 3; k++) {
      const x = p.x + (rnd() - 0.5) * 14, z = p.z + (rnd() - 0.5) * 14, tx = Math.floor(x), tz = Math.floor(z);
      if (tx < 0 || tz < 0 || tx >= lvl.w || tz >= lvl.h || lvl.tiles[tz * lvl.w + tx] !== D.CHASM) continue;
      glow.emit({ x, y: -6.5 + rnd() * 3, z, vy: 0.45 + rnd() * 0.4, life: 5 + rnd() * 2, size: 0.16, sizeEnd: 0.05, r: bio.pit[0] * 4, g: bio.pit[1] * 4, b: bio.pit[2] * 4, alpha: 0.45 });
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
      updateThrown(dt);                                  // what was hurled keeps flying, whoever threw it and whatever became of them
      updateZones(dt);
      updateSparks(dt);
      if (st === 'play') { updateWisp(dt); updateCore(dt); }
    } else if (st === 'title') {
      animatePlayer(dt, false);
    }
    animateMerchant(dt);
    updateAmbient(dt, playing);
    FX.update(dt, playing, enemies, pickups);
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
    FX.late();                                    // health bars follow their creatures once the camera has settled
    if (world && world.rockMat) {                // dissolve only cave rock that stands between the camera and the player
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
      return { state: G.state, depth: G.depth, seed: G.seed, x: +p.x.toFixed(2), z: +p.z.toFixed(2), hp: p.hp, maxHp: p.maxHp, potions: p.potions, maxPotions: p.maxPotions, gold: p.gold, gems: p.gems, key: p.hasKey, up: Object.assign({}, p.up),
        dmg: p.dmg, speed: +p.speed.toFixed(2), dashMax: +p.dashMax.toFixed(2), wick: p.wardUsed, waves: waves.filter((w) => w.on).length, waveTotal: waveId, novas: novaN, hearts: pickups.filter((k) => k.kind === 'heart').length,
        biome: lvl.bio, name: lvl.info.name, fire: p.fire, frost: p.frost, fireMax: p.fireMax, frostMax: p.frostMax, thrown: thrown.length, zones: zones.map((z) => z.kind + (z.hostile ? '!' : '')), sparks: sparks.length, sparksFired, wisp: !!(wisp && wisp.m.root.visible),
        atk: +Math.max(0, p.atkT).toFixed(2), safe: +Math.max(0, p.safeT).toFixed(2), wind: +Math.max(0, p.windT).toFixed(2), dashCd: +Math.max(0, p.dashCd).toFixed(2), reach: +p.reach.toFixed(2), atkMul: +p.atkMul.toFixed(3), magnet: p.magnet, relics: p.relics,
        drop: +Math.max(0, p.dropT).toFixed(2), hurt: +Math.max(0, p.hurtT).toFixed(2), dir: +p.dir.toFixed(4), taken: G.stats.taken || 0,
        frozen: enemies.filter((e) => !e.dead && e.frozen > 0).length, cinderBurning: enemies.filter((e) => !e.dead && e.cinderBurn > 0).length, elders: enemies.filter((e) => !e.dead && e.elder).length, traps: spikes.map((s) => s.kind).reduce((a, k) => { a[k] = (a[k] || 0) + 1; return a; }, {}),
        checkpoint: G.checkpoint ? { depth: G.checkpoint.depth, hp: G.checkpoint.player.hp, gold: G.checkpoint.player.gold, stored: !!SV.loadRun() } : null, persistent: SV.persistent(), retries: G.retries, exploring: !!G.exploring,
        fog: +scene.fog.density.toFixed(4), hemi: +hemi.intensity.toFixed(2), lamp: +lantern.intensity.toFixed(1),
        stock: stock.length, newWares: newWares().length,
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
    /* which drawn thing is hiding the adventurer where they stand? Hides each mesh of the world in turn,
       and any other drawn thing near them, and reports the ones that uncover them. (automated checks) */
    hiders() {
      const p = G.player, u = world.rockMat.userData, grab = heroPixels(), out = [];
      const ax = u.uCutA.value.x, az = u.uCutA.value.z;
      const hidden = () => heroShows(grab).filter((v, k) => !v && k !== 4).length;
      if (hidden() === 0) return out;
      u.uCutA.value.set(1e6, 0, 1e6);
      const byRock = hidden();
      u.uCutA.value.set(ax, 0, az);
      out.push('with the cut-out switched off, ' + byRock + ' points are hidden; with it on, ' + hidden());
      world.group.children.forEach((m, i) => {
        const was = m.visible;
        m.visible = false;
        const n = hidden();
        m.visible = was;
        if (n === 0) out.push('uncovered by hiding world mesh ' + i + ' (' + m.geometry.attributes.position.count + ' verts, material ' + (m.material.type || 'shader') + ')');
      });
      scene.traverse((o) => {
        if (!o.isMesh || o.parent !== scene || world.group === o || !o.visible) return;
        o.visible = false;
        const n = hidden();
        o.visible = true;
        if (n === 0) out.push('uncovered by hiding a scene mesh (' + o.geometry.attributes.position.count + ' verts at ' + o.position.toArray().map((v) => Math.round(v * 10) / 10).join(',') + ')');
      });
      /* things that stand in groups: a chest, a creature, a trap, the gate. Only those near the adventurer. */
      scene.traverse((o) => {
        if (!o.isMesh || !o.visible || o.parent === scene || o.parent === world.group) return;
        let a = o; while (a && a !== pm.root) a = a.parent;
        if (a === pm.root) return;                                         // never the adventurer's own parts
        o.getWorldPosition(V2);
        if (Math.hypot(V2.x - p.x, V2.z - p.z) > 4) return;
        o.visible = false;
        const n = hidden();
        o.visible = true;
        if (n === 0) out.push('uncovered by hiding ' + (o.parent && o.parent.parent && o.parent.parent.type === 'Scene' ? 'a part of a scene group' : 'a grouped thing') + ' (' + o.geometry.attributes.position.count + ' verts at ' + V2.toArray().map((v) => Math.round(v * 10) / 10).join(',') + ')');
      });
      return out;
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
      /* the places of the deeper strata */
      else if (place === 'island' && lvl.rooms.find((r) => r.type === 'island')) { const is = lvl.rooms.find((r) => r.type === 'island').island; x = is.x; z = is.z; }
      else if (place === 'lake' && haz('ice')) { x = haz('ice').x; z = haz('ice').z + haz('ice').r + 1.2; }
      else if (place === 'ruin' && first('column')) { x = first('column').x + 1.6; z = first('column').z + 1.6; }
      else if (place === 'falls' && first('falls')) { x = first('falls').x; z = first('falls').z + 2.6; }
      else if (place === 'mine' && first('cart')) { x = first('cart').x; z = first('cart').z + 2.4; }
      else if (place === 'mine' && first('beam')) { x = first('beam').x; z = first('beam').z + 2.4; }
      else if (place === 'vent' && spikes.find((s) => s.kind === 'vent')) { const s = spikes.find((q) => q.kind === 'vent'); x = s.x; z = s.z + 2.2; }
      else if (place === 'rune' && spikes.find((s) => s.kind === 'rune')) { const s = spikes.find((q) => q.kind === 'rune'); x = s.x; z = s.z + 2.2; }
      else if (place === 'waystone' && lvl.waystone) { x = lvl.waystone.x; z = lvl.waystone.z + 1.6; }
      else if (place === 'basalt' && first('basalt')) { x = first('basalt').x + 2; z = first('basalt').z + 2; }
      else if (place === 'crypt' && first('sarc')) { x = first('sarc').x + 2; z = first('sarc').z + 2; }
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
    purse(g, s) { const p = G.player; p.gold = Math.max(0, g | 0); p.gems = Math.max(0, s | 0); if (G.state === 'shop') renderShop(); return [p.gold, p.gems]; },
    open() { return openShop(); },
    shop() { return stock.map((it) => ({ id: it.id, kind: it.kind, tier: it.tier, price: it.kind === 'relic' ? it.shards + ' shards' : priceOf(it) + ' coins', state: wareState(it) })); },
    buy(id) { return buy(stock.some((it) => it.id === id) ? id : ''); },
    /* the checkpoint, the satchel and the hurled things, for the automated checks */
    checkpoint() { return G.checkpoint ? JSON.parse(JSON.stringify(G.checkpoint)) : null; },
    saved() { return SV.loadRun(); },
    retry() { $('end').classList.remove('on'); retryCheckpoint(); return G.state; },
    fresh() { $('end').classList.remove('on'); $('start').classList.add('hidden'); newRun(); return G.state; },
    inv() { return openInventory(); },
    invDom() {
      return { state: G.state, on: $('inv').classList.contains('on'), head: $('inv-head').textContent, stats: $('inv-stats').textContent,
        carry: document.querySelectorAll('#inv-carry .ware').length, gear: document.querySelectorAll('#inv-gear .ware').length, relics: document.querySelectorAll('#inv-relics .ware').length,
        mystery: Array.from(document.querySelectorAll('#inv .ware.mystery b')).map((b) => b.textContent), foes: Array.from(document.querySelectorAll('#inv-creatures .chip')).map((c) => c.textContent),
        deeper: $('inv-deeper').textContent, counts: $('inv-counts').textContent };
    },
    title() { return { sub: $('title-sub').textContent, go: $('btn-continue').textContent, again: !$('btn-new').classList.contains('hidden-btn'), best: $('best').textContent }; },
    hurl(what) { return throwThing(what || 'fire', false); },
    give(id, n) { for (let k = 0; k < (n || 1); k++) grantUpgrade(id); return (G.player.up[id] || 0); },
    carry(what, n) { const p = G.player; p[what + 'Max'] = p[what + 'Max'] || 3; p[what] = n === undefined ? 3 : n; return p[what]; },
    stock() { return stock.map((it) => ({ id: it.id, kind: it.kind, tier: it.tier, name: it.name })); },
    traps() { return spikes.map((s) => ({ kind: s.kind, x: s.x, z: s.z, state: s.state })); },
    kinds() { const out = {}; for (const q of lvl.props) out[q.k] = (out[q.k] || 0) + 1; return out; },
    rooms() { return lvl.rooms.map((r) => r.type); },
    foesOf(type) { return enemies.filter((e) => e.type === type && !e.dead).map((e) => ({ x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: e.hp, maxHp: e.maxHp, state: e.state, frozen: +e.frozen.toFixed(2), phased: !!e.phased, elder: e.elder })); },
    foeTypes() { const out = {}; for (const e of enemies) if (!e.dead) out[e.type] = (out[e.type] || 0) + 1; return out; },
    wakeAll() { for (const e of enemies) if (!e.dead && !e.def.elite) e.awake = true; return enemies.filter((e) => !e.dead).length; },
    /* living creatures within reach of the adventurer (automated checks: to tell a trap's bite from a creature's) */
    nearFoes(r) { const p = G.player; return enemies.filter((e) => !e.dead && e.awake && Math.hypot(e.x - p.x, e.z - p.z) < r).length; },
    /* where on screen the first creature of this kind is, in CSS pixels (automated checks aim real clicks at it) */
    foeScreen(type) {
      const e = enemies.find((q) => !q.dead && q.type === type);
      if (!e) return null;
      camera.updateMatrixWorld();
      V.set(e.x, 0.5, e.z).project(camera);
      return [Math.round((V.x * 0.5 + 0.5) * innerWidth), Math.round((0.5 - V.y * 0.5) * innerHeight)];
    },
    /* stand the adventurer on open floor a given distance from the first creature of this kind, in sight of it (automated checks) */
    postNear(type, dist) {
      const e = enemies.find((q) => !q.dead && q.type === type);
      if (!e) return null;
      let best = null;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU, x = e.x + Math.cos(a) * dist, z = e.z + Math.sin(a) * dist, tx = Math.floor(x), tz = Math.floor(z);
        if (!D.isWalkable(lvl, tx, tz) || lvl.solid[tz * lvl.w + tx]) continue;
        const c = D.collideCircle(lvl, x, z, PLAYER_R), c2 = D.collideProps(c[0], c[1], PLAYER_PROP_R, solidsAll);
        if (Math.hypot(c2[0] - x, c2[1] - z) > 0.05 || !D.los(lvl, c2[0], c2[1], e.x, e.z)) continue;
        if (!best || k % 6 === 0) best = [c2[0], c2[1]];
      }
      if (!best) return null;
      G.debug.warp(best[0], best[1]);
      return [Math.round(best[0] * 100) / 100, Math.round(best[1] * 100) / 100];
    },
    /* every creature's reach and size must be real numbers (automated checks) */
    foeHealth() {
      const out = [];
      for (const e of enemies) if (!e.dead && (!(e.r > 0) || !isFinite(e.r) || !isFinite(e.scale) || !isFinite(e.x) || !isFinite(e.z) || !e.m.root.matrixWorld.elements.every(isFinite))) out.push(e.type + ' r ' + e.r + ' scale ' + e.scale);
      return out;
    },
    /* is a creature of this kind actually drawn? Stands the adventurer beside the first one, renders
       with it and without, and compares the pixels over it. */
    foeTypeShows(type) {
      const idx = enemies.findIndex((e) => !e.dead && e.type === type && !e.phased);
      if (idx < 0) return null;
      const e = enemies[idx], gl = renderer.getContext(), w = renderer.domElement.width, h = renderer.domElement.height;
      const keep = { x: G.player.x, z: G.player.z, look: cam.look.clone(), lamp: lantern.position.clone() };
      G.player.x = e.x + 2.2; G.player.z = e.z + 1.6; pm.root.position.set(G.player.x, 0, G.player.z);
      lantern.position.set(e.x + 0.5, 1.0, e.z + 0.3); fill.position.set(G.player.x, 1.4, G.player.z);
      cam.look.set(e.x, 0.45, e.z); updateCamera(0.016, true);
      camera.updateMatrixWorld();
      const pts = [0.2, 0.45, 0.7, 0.95, 1.25].map((y) => { V.set(e.x, y, e.z).project(camera); return [U.clamp(Math.floor((V.x * 0.5 + 0.5) * w), 0, w - 1), U.clamp(Math.floor((0.5 - V.y * 0.5) * h), 0, h - 1)]; });
      const grab = () => { renderer.render(scene, camera); return pts.map(([x, y]) => { const b = new Uint8Array(4); gl.readPixels(x, h - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return b[0] + ',' + b[1] + ',' + b[2]; }); };
      const was = e.m.root.visible;
      e.m.root.visible = true;
      const a = grab();
      e.m.root.visible = false;
      const b = grab();
      e.m.root.visible = was;
      let n = 0;
      for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) n++;
      G.player.x = keep.x; G.player.z = keep.z; pm.root.position.set(keep.x, 0, keep.z); lantern.position.copy(keep.lamp); cam.look.copy(keep.look); updateCamera(0.016, true);
      return { type, differing: n, of: a.length, r: +e.r.toFixed(3), scale: e.scale };
    },
    /* every drawn thing whose positions, or bounding sphere, are not finite (automated checks) */
    badGeometry() {
      const out = [];
      scene.traverse((o) => {
        if ((o.isMesh || o.isPoints) && !o.material) out.push(o.type + ' WITHOUT A MATERIAL under ' + (o.parent ? o.parent.type + '/' + o.parent.children.indexOf(o) : '-') + ' verts ' + (o.geometry && o.geometry.attributes.position ? o.geometry.attributes.position.count : '?') + ' at ' + o.position.toArray().map((v) => Math.round(v * 10) / 10).join(',') + ' visible ' + o.visible + ' children ' + o.children.length +
          ' | projectiles ' + projectiles.length + ' [' + projectiles.map((q) => (q.on ? 'on' : 'off') + (q.mesh && q.mesh.material ? '+mat' : '-MAT') + (q.mesh && q.mesh.parent ? '+scene' : '-scene')).join(' ') + '] mats ' + Object.keys(projMats).join(',') + ' built ' + (o.material === undefined ? 'undefined' : o.material));
        const g = o.geometry;
        if (!g || !g.attributes || !g.attributes.position) return;
        const a = g.attributes.position.array;
        let bad = 0, first = -1;
        for (let i = 0; i < a.length; i++) if (!isFinite(a[i])) { bad++; if (first < 0) first = i; }
        const r = g.boundingSphere ? g.boundingSphere.radius : null;
        if (bad || (r !== null && !isFinite(r))) out.push(o.type + ' verts ' + a.length / 3 + ' bad ' + bad + ' first ' + first + ' under ' + (o.parent ? o.parent.type + '/' + (o.parent.children.indexOf(o)) : '-') + ' sphere ' + r);
      });
      return out;
    },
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
