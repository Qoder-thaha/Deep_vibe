/* EMBERDEEP — content.js
   What the descent is made of, as plain data: the five strata and what grows in each,
   the creatures and the depth that first wakes them, every item and the depth that
   first uncovers it, and how hard a depth is. No DOM, no three.js: it runs in Node
   for the generator tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else { root.ED = root.ED || {}; root.ED.content = factory(root.ED.util); }
})(typeof window !== 'undefined' ? window : globalThis, function (U) {
  'use strict';

  /* ---------- numerals ---------- */
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
  const roman = (n) => ROMAN[n - 1] || String(n);

  /* ================================================================
     The five strata. Depth 1 is The Mouth, depth 5 The Hollow Throne, and the
     order repeats below that with the "deep" names. `cave` and `hall` list the
     locations that natural chambers and rectangular halls can turn into.
     ================================================================ */
  const BIOMES = [
    { id: 'mouth', name: 'The Mouth', deep: 'The Rootway',
      line: 'Roots pry the cave mouth open, and daylight still reaches this far down.',
      floor: 0x5d564b, wall: 0x4d463d, top: 0x5f7a3c, crystal: 0x5fe6dc, water: 0x0c1b22, moss: 0x5f8a3e, pave: 0x6b645a, stone: 0x6a6258,
      fog: 0x04050a, fogDensity: 0.011, sky: 0x4a5c82, ground: 0x0e0d12, hemi: 2.6, gloss: 0.93, jag: 1.0, hallChance: 0.14,
      traps: ['spike'], beam: [0.62, 0.74, 1.0],
      cave: [['grove', 3], ['camp', 2.5], ['lair', 2], ['pool', 1.6], ['mine', 2.6], ['island', 1.3], ['plain', 1.2]],
      hall: [['hall', 2], ['crypt', 1], ['camp', 1.5]],
      drift: [{ r: 0.75, g: 1.0, b: 0.35, size: 0.09, vy: 0.12, vx: 0.5, life: 3.5, rate: 1.6 },
              { r: 0.55, g: 0.42, b: 0.2, size: 0.06, vy: -0.25, vx: 0.25, life: 4, rate: 1.2 }],
      pit: [0.03, 0.05, 0.09] },

    { id: 'crystal', name: 'The Crystal Veins', deep: 'The Glacier Heart',
      line: 'The rock rings like glass underfoot, and everything is edged in frost.',
      floor: 0x5a6a7c, wall: 0x46566a, top: 0x8aa6c4, crystal: 0x4fd2ff, water: 0x0a1726, moss: 0x6a8a9a, pave: 0x7c8aa0, stone: 0x6c7c94,
      fog: 0x050810, fogDensity: 0.0095, sky: 0x6a8ac2, ground: 0x0e1220, hemi: 3.0, gloss: 0.5, jag: 1.35, hallChance: 0.16,
      traps: ['spike'], beam: [0.6, 0.85, 1.0],
      cave: [['crystal', 4], ['geode', 2.5], ['lake', 2.2], ['grove', 1.2], ['lair', 1.5], ['camp', 1.5], ['island', 1.6], ['plain', 1]],
      hall: [['hall', 2], ['ruin', 2], ['camp', 1]],
      drift: [{ r: 0.8, g: 0.9, b: 1.0, size: 0.05, vy: -0.35, vx: 0.3, life: 5, rate: 4 },
              { r: 0.4, g: 0.85, b: 1.0, size: 0.06, vy: 0.15, vx: 0.1, life: 3, rate: 0.8 }],
      pit: [0.05, 0.14, 0.26] },

    { id: 'flooded', name: 'The Flooded Halls', deep: 'The Drowned Vault',
      line: 'Someone built these halls, and the water found them anyway.',
      floor: 0x4a5a52, wall: 0x3a4a46, top: 0x52705c, crystal: 0x5cffc4, water: 0x0c2422, moss: 0x3f7a5a, pave: 0x7a8272, stone: 0x767d70,
      fog: 0x04090a, fogDensity: 0.013, sky: 0x5a8a8c, ground: 0x0a1210, hemi: 2.8, gloss: 0.7, jag: 0.8, hallChance: 0.34,
      traps: ['spike', 'rune'], beam: [0.5, 0.95, 0.85],
      cave: [['falls', 2.5], ['pool', 2.2], ['camp', 1.5], ['lair', 1.5], ['grove', 1], ['island', 2], ['plain', 0.8]],
      hall: [['ruin', 4], ['crypt', 1.5], ['hall', 1.5]],
      drift: [{ r: 0.5, g: 0.95, b: 0.85, size: 0.1, vy: 0.1, vx: 0.3, life: 4, rate: 1.2 },
              { r: 0.6, g: 0.75, b: 0.8, size: 0.14, vy: 0.05, vx: 0.15, life: 5, rate: 0.6 }],
      pit: [0.02, 0.1, 0.12] },

    { id: 'ember', name: 'The Ember Reach', deep: 'The Ashen Deeps',
      line: 'The rock is warm here. Below it, something is still burning.',
      floor: 0x4a3a34, wall: 0x362a26, top: 0x5a3024, crystal: 0xff8a3a, water: 0x140d0b, moss: 0x4a2e22, pave: 0x5c4a42, stone: 0x54423a,
      fog: 0x070405, fogDensity: 0.014, sky: 0x8a4a34, ground: 0x140806, hemi: 2.4, gloss: 0.9, jag: 1.55, hallChance: 0.14,
      traps: ['vent', 'spike'], beam: [1.0, 0.5, 0.2],
      cave: [['ember', 5], ['basalt', 3], ['camp', 1.5], ['lair', 2], ['crystal', 1.5], ['island', 1.6], ['mine', 1], ['plain', 0.5]],
      hall: [['hall', 2], ['crypt', 1.5], ['camp', 1]],
      drift: [{ r: 1.0, g: 0.45, b: 0.08, size: 0.05, vy: 0.9, vx: 0.4, life: 3.5, rate: 5 },
              { r: 0.25, g: 0.2, b: 0.18, size: 0.08, vy: -0.3, vx: 0.3, life: 5, rate: 1.5 }],
      pit: [0.75, 0.2, 0.03], pitWarm: true },

    { id: 'throne', name: 'The Hollow Throne', deep: 'The Crownless Court',
      line: 'The halls of whatever ruled here before it had a name.',
      floor: 0x463c5c, wall: 0x302844, top: 0x4a3d66, crystal: 0xb48cff, water: 0x0c0a1c, moss: 0x4a3a6a, pave: 0x5e5478, stone: 0x584e70,
      fog: 0x06040c, fogDensity: 0.0145, sky: 0x6a4a9a, ground: 0x0e0a16, hemi: 2.5, gloss: 0.85, jag: 1.2, hallChance: 0.36,
      traps: ['rune'], beam: [0.7, 0.45, 1.0],
      cave: [['crystal', 2.5], ['lair', 2], ['island', 2], ['basalt', 2], ['camp', 1.5], ['pool', 1], ['plain', 1]],
      hall: [['crypt', 3], ['hall', 3], ['ruin', 1.5]],
      drift: [{ r: 0.7, g: 0.45, b: 1.0, size: 0.06, vy: 0.25, vx: 0.2, life: 4, rate: 2.5 },
              { r: 0.5, g: 0.45, b: 0.5, size: 0.07, vy: -0.2, vx: 0.25, life: 5, rate: 1.2 }],
      pit: [0.28, 0.1, 0.6] }
  ];

  /* ---------- how hard each depth is ---------- */
  function depthInfo(depth) {
    depth = Math.max(1, Math.floor(depth || 1));
    const pi = (depth - 1) % 5, cycle = Math.floor((depth - 1) / 5), bio = BIOMES[pi];
    return {
      depth, pi, cycle, bio, isBoss: depth % 5 === 0,
      hpMul: 1 + 0.15 * Math.min(depth - 1, 4) + (depth > 5 ? 0.06 * (depth - 5) : 0),     // depth 5: 1.6x
      bossMul: 1 + 0.2 * cycle,
      countMul: 0.85 + 0.1 * Math.min(depth, 10),                                            // depth 1: 0.95x, depth 5: 1.35x
      elder: depth > 5 ? Math.min(0.5, 0.15 * (depth - 5)) : 0,                             // elders only below the first court
      traps: Math.min(3 + depth, 10),
      name: cycle === 0 ? bio.name : bio.deep + (cycle > 1 ? ' ' + roman(cycle) : '')
    };
  }

  /* ================================================================
     Creatures. `tier` is the depth that first wakes them; MIX says who
     haunts each depth. Every attack is telegraphed and every blow can be
     dodged, dashed through or side-stepped.
     ================================================================ */
  const FOES = {
    rat:      { name: 'Gloom Rat',       tier: 1, hp: 1,   speed: 5.0, radius: 0.22, dmg: 1, aggro: 8,   gold: [0, 1],  col: [0.5, 0.4, 0.3],
                habit: 'Quick and timid. It crouches, then lunges — one good hit ends one.' },
    bat:      { name: 'Ember Bat',       tier: 1, hp: 2,   speed: 4.3, radius: 0.24, dmg: 1, aggro: 7.5, gold: [0, 2],  col: [0.45, 0.3, 0.7],
                habit: 'Flits in out of the dark and nips. Fragile.' },
    slime:    { name: 'Cave Slime',      tier: 1, hp: 5,   speed: 1.0, radius: 0.36, dmg: 1, aggro: 8.5, gold: [1, 4],  col: [0.3, 1, 0.5],
                habit: 'Lunges in hops, and splits in two when cut down.' },
    spider:   { name: 'Crystal Spider',  tier: 2, hp: 4,   speed: 2.4, radius: 0.34, dmg: 1, aggro: 9.5, gold: [1, 3],  col: [0.5, 0.9, 1],
                habit: 'Keeps its distance and spits a venom that slows you.' },
    sporeling:{ name: 'Sporeling',       tier: 2, hp: 6,   speed: 1.4, radius: 0.33, dmg: 1, aggro: 8,   gold: [1, 4],  col: [0.8, 0.55, 0.9],
                habit: 'A walking toadstool. It bursts into spores when slain, so step back.' },
    wraith:   { name: 'Drowned Wraith',  tier: 3, hp: 5,   speed: 2.6, radius: 0.3,  dmg: 1, aggro: 11,  gold: [2, 5],  col: [0.55, 1, 0.95],
                habit: 'Drifts through rock and fades from sight. Cut it while it shows itself.' },
    beetle:   { name: 'Shellback',       tier: 3, hp: 9,   speed: 1.7, radius: 0.42, dmg: 1, aggro: 8,   gold: [2, 5],  col: [0.3, 0.7, 0.65],
                habit: 'Its shell turns the blade. Strike it from behind, or with the heavy swing.' },
    golem:    { name: 'Stone Golem',     tier: 3, hp: 14,  speed: 1.5, radius: 0.46, dmg: 2, aggro: 6.5, gold: [3, 7],  col: [0.8, 0.72, 0.58],
                habit: 'Slow and heavy, and its slam shakes the floor.' },
    imp:      { name: 'Ember Imp',       tier: 4, hp: 4,   speed: 3.2, radius: 0.26, dmg: 1, aggro: 10,  gold: [2, 4],  col: [1, 0.4, 0.15],
                habit: 'Shrieks, then charges in a straight line. Step aside.' },
    magma:    { name: 'Magma Golem',     tier: 4, hp: 18,  speed: 1.45,radius: 0.48, dmg: 2, aggro: 7,   gold: [4, 8],  col: [1, 0.45, 0.1],
                habit: 'A golem with a furnace inside. Its slam leaves fire burning.' },
    knight:   { name: 'Hollow Knight',   tier: 5, hp: 12,  speed: 2.2, radius: 0.4,  dmg: 2, aggro: 10,  gold: [4, 8],  col: [0.75, 0.7, 1],
                habit: 'Armoured bones. It waits for you to come close, then slashes.' },
    acolyte:  { name: 'Void Acolyte',    tier: 5, hp: 8,   speed: 2.0, radius: 0.3,  dmg: 1, aggro: 12,  gold: [4, 7],  col: [0.75, 0.5, 1.5],
                habit: 'Hurls orbs of the void, and slips away when you get near.' },
    warden:   { name: 'The Ember Warden', tier: 1, hp: 34, speed: 2.0, radius: 0.6,  dmg: 2, aggro: 11,  gold: [10, 16], scale: 1, elite: true,
                col: [1, 0.5, 0.15], habit: 'Keeper of the Ember Key. It charges, it slams, and it calls the dark.' },
    king:     { name: 'The Hollow King',  tier: 5, hp: 130,speed: 2.4, radius: 0.62, dmg: 2, aggro: 99,  gold: [40, 60], scale: 1, elite: true, boss: true,
                col: [0.75, 0.5, 1.5], habit: 'What sits at the bottom of the mountain, on every fifth depth.' }
  };
  /* every creature is the size its model was built at, unless its data says otherwise: a creature without a size cannot be placed or drawn */
  for (const id of Object.keys(FOES)) FOES[id].scale = FOES[id].scale || 1;
  const MIX = {
    1: [['rat', 4], ['bat', 4], ['slime', 4]],
    2: [['rat', 2], ['bat', 3], ['slime', 3], ['spider', 3], ['sporeling', 2.5]],
    3: [['bat', 2], ['slime', 2], ['spider', 2.5], ['sporeling', 2], ['wraith', 2.5], ['beetle', 2], ['golem', 2]],
    4: [['slime', 1.5], ['spider', 2], ['wraith', 2], ['beetle', 2], ['golem', 2.5], ['imp', 3], ['magma', 2]],
    5: [['spider', 1.5], ['wraith', 2], ['beetle', 2], ['golem', 2], ['imp', 2.5], ['magma', 2], ['knight', 2.5], ['acolyte', 2.5]],
    6: [['rat', 3], ['bat', 2], ['spider', 2], ['wraith', 2], ['beetle', 2], ['imp', 2.5], ['knight', 2], ['acolyte', 1.5], ['magma', 2]],
    7: [['spider', 2], ['wraith', 2.5], ['beetle', 2.5], ['golem', 1.5], ['imp', 3], ['magma', 2.5], ['knight', 3], ['acolyte', 2.5], ['sporeling', 1.5]]
  };
  const mixFor = (depth) => MIX[U.clamp(depth, 1, 7)];

  /* ================================================================
     Items. `tier` is the depth that first uncovers an item: before that the
     Wickwright does not stock it and no chest holds it. Gear and relics are
     kept in player.up[id] as a level count.
     ================================================================ */
  const ITEMS = [
    /* provisions: coin, used on the spot */
    { id: 'stew',  kind: 'provision', tier: 1, name: 'Marrow Stew',  desc: 'A hot bowl of marrow stew. Eat it on the spot to restore two hearts, up to your maximum.', gold: 10 },
    { id: 'flask', kind: 'provision', tier: 1, name: 'Ember Potion', desc: 'Refills one of your Ember Potion flasks, up to the number your satchel can hold.', gold: 14 },
    /* what you carry and use with a key */
    { id: 'potion', kind: 'consumable', tier: 1, name: 'Ember Potion', desc: 'Press F to drink it in a gulp and restore two hearts. You start with room for two flasks.', key: 'F' },
    { id: 'fire',  kind: 'consumable', tier: 2, name: 'Fire Flask', key: 'G', max: 3, gold: 16,
      desc: 'Press G to hurl it. It bursts where it lands and leaves burning ground that hurts every foe standing in it. You can carry three.' },
    { id: 'frost', kind: 'consumable', tier: 3, name: 'Frost Vial', key: 'H', max: 3, gold: 18,
      desc: 'Press H to hurl it. It shatters and freezes every foe nearby solid for a few seconds, so they cannot move or strike. You can carry three.' },
    /* gear: bought with coin, found in chests; each level costs more */
    { id: 'oil',     kind: 'gear', tier: 1, name: 'Lantern Oil',    max: 3, gold: [15, 25, 35], desc: 'Your lantern throws its light about 17% further with each level, so you spot foes, traps and loot sooner.' },
    { id: 'whet',    kind: 'gear', tier: 1, name: 'Whetstone',      max: 2, gold: [30, 55],      desc: 'Each level makes every swing of your blade cut one point deeper (+1 damage).' },
    { id: 'heart',   kind: 'gear', tier: 1, name: 'Heart Crystal',  max: 2, gold: [25, 45],      desc: 'Adds one full heart to your health for good, and fills it at once.' },
    { id: 'boots',   kind: 'gear', tier: 1, name: 'Swift Boots',    max: 2, gold: [20, 40],      desc: 'You walk and run 12% faster with each level.' },
    { id: 'satchel', kind: 'gear', tier: 1, name: 'Potion Satchel', max: 2, gold: [20, 35],      desc: 'Each level lets you carry one more Ember Potion flask, and gives you one to start.' },
    { id: 'flicker', kind: 'gear', tier: 1, name: 'Flicker Feather', max: 2, gold: [18, 32],     desc: 'Your dash recharges 20% faster with each level, so you can dash again sooner.' },
    { id: 'ward',    kind: 'gear', tier: 1, name: 'Warded Lining',  max: 1, gold: [50],          desc: 'Heavy blows that would cost you a full heart (golem slams, knight slashes, charges) cost only half a heart.' },
    { id: 'ember',   kind: 'gear', tier: 2, name: 'Ember Charm',    max: 1, gold: [45],          desc: 'Your strikes set foes smouldering: they keep taking damage for about two seconds after each hit.' },
    { id: 'quick',   kind: 'gear', tier: 2, name: 'Quick Hands',    max: 2, gold: [28, 48],      desc: 'You swing your blade 12% faster with each level.' },
    { id: 'hilt',    kind: 'gear', tier: 2, name: 'Long Hilt',      max: 2, gold: [26, 46],      desc: 'Your blade reaches a little further with each level (about 0.12 of a tile).' },
    { id: 'lode',    kind: 'gear', tier: 2, name: 'Lodestone',      max: 1, gold: [30],          desc: 'Coins and white shards are drawn to you from twice as far away.' },
    { id: 'bramble', kind: 'gear', tier: 2, name: 'Bramble Mail',   max: 1, gold: [40],          desc: 'Whenever a foe hurts you in close combat, it is cut in return. Spit and orbs from afar do not count.' },
    { id: 'keen',    kind: 'gear', tier: 3, name: 'Keen Edge',      max: 1, gold: [60],          desc: 'The third, heavy swing of your combo cuts two points deeper instead of one, and reaches further.' },
    { id: 'pockets', kind: 'gear', tier: 3, name: 'Deep Pockets',   max: 1, gold: [45],          desc: 'Every coin you pick up counts twice.' },
    { id: 'wind',    kind: 'gear', tier: 3, name: 'Second Wind',    max: 1, gold: [55],          desc: 'Drinking an Ember Potion also makes you 30% faster for four seconds and untouchable for two.' },
    { id: 'ghost',   kind: 'gear', tier: 4, name: 'Ghost Step',     max: 1, gold: [70],          desc: 'Every foe you slay gives back half of your dash recharge.' },
    { id: 'core',    kind: 'gear', tier: 4, name: "Warden's Core",  max: 1, gold: [75],          desc: 'Your lantern sears: foes that come close to you start smouldering and take damage over time.' },
    { id: 'titan',   kind: 'gear', tier: 5, name: 'Titan Grip',     max: 1, gold: [90],          desc: 'Your blows send foes tumbling twice as far, which buys you room to breathe.' },
    /* relics: white shards only, never found in a chest */
    { id: 'sight',  kind: 'relic', tier: 1, name: 'Sight Stone',     shards: 2,  desc: 'Every creature on the current floor shows on your map, so nothing can surprise you.' },
    { id: 'thirst', kind: 'relic', tier: 1, name: 'Thirsting Blade', shards: 3,  desc: 'Every sixth foe you slay drops a heart for you to pick up.' },
    { id: 'cinder', kind: 'relic', tier: 1, name: 'Cinder Trail',    shards: 4,  desc: 'Your dash leaves a trail of fire behind you that scorches any foe it passes through.' },
    { id: 'draught',kind: 'relic', tier: 2, name: 'Ember Draught',   shards: 5,  desc: 'Drinking an Ember Potion also unleashes a ring of fire around you that burns nearby foes.' },
    { id: 'echo',   kind: 'relic', tier: 2, name: 'Echo Strike',     shards: 6,  desc: 'The third, heavy swing of your combo looses a cutting wave that flies on and hurts every foe in its path.' },
    { id: 'undying',kind: 'relic', tier: 2, name: 'Undying Wick',    shards: 7,  desc: 'Once on each floor, a blow that would kill you leaves you with one heart instead, and a burst of fire scorches the foes around you.' },
    { id: 'wisp',   kind: 'relic', tier: 3, name: 'Cinder Wisp',     shards: 8,  desc: 'A wisp circles you and looses a spark at the nearest foe every so often, even while you are busy elsewhere.' },
    { id: 'phase',  kind: 'relic', tier: 3, name: 'Phase Cloak',     shards: 9,  desc: 'For about half a second after each dash, nothing can hurt you.' },
    { id: 'miser',  kind: 'relic', tier: 4, name: "Miser's Charm",   shards: 7,  desc: 'A quarter of the coins you pick up are doubled, on top of any other bonus.' },
    { id: 'storm',  kind: 'relic', tier: 4, name: 'Storm Thread',    shards: 10, desc: 'Every fourth strike arcs lightning from the foe you hit through up to three other foes nearby.' },
    { id: 'crown',  kind: 'relic', tier: 5, name: 'Hollow Crown',    shards: 12, desc: 'You gain one more heart for every relic you carry, the Crown itself included, and each one comes filled.' }
  ];
  const BY_ID = {};
  for (const it of ITEMS) { it.max = it.max || 1; BY_ID[it.id] = it; }
  const item = (id) => BY_ID[id] || null;
  /* what the Wickwright stocks on a depth, in the order it is shown */
  const stockFor = (depth) => ITEMS.filter((it) => it.tier <= depth && (it.kind === 'gear' || it.kind === 'relic' || it.gold !== undefined));

  /* Everything a satchel and a set of gear add up to. `up` is the only thing
     saved; these numbers are worked out again from it every time. */
  function stats(up) {
    const lv = (id) => up[id] || 0;
    const relics = ITEMS.reduce((n, it) => n + (it.kind === 'relic' && lv(it.id) ? 1 : 0), 0);
    return {
      maxHp: 6 + 2 * lv('heart') + (up.crown ? 2 * relics : 0),
      maxPotions: 2 + lv('satchel'),
      speed: 4.7 * Math.pow(1.12, lv('boots')),
      dmg: 1 + lv('whet'),
      lightR: Math.pow(1.17, lv('oil')),
      dashMax: 0.8 * Math.pow(0.8, lv('flicker')),
      atkMul: Math.pow(0.88, lv('quick')),
      reach: 0.12 * lv('hilt'),
      magnet: lv('lode') ? 2 : 1,
      relics
    };
  }
  /* gear a chest may grant on this depth: never a relic, never one already at its limit */
  const chestPool = (up, depth) => ITEMS.filter((it) => it.kind === 'gear' && it.tier <= depth && (up[it.id] || 0) < it.max).map((it) => it.id);

  return { ROMAN, roman, BIOMES, depthInfo, FOES, mixFor, ITEMS, item, stockFor, stats, chestPool };
});
