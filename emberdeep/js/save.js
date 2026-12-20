/* EMBERDEEP — save.js
   The checkpoint and the player's record, as pure functions over a key-value
   store. Nothing here touches the page, so it runs in Node for its tests.
   A checkpoint is written each time a depth is reached and holds the adventurer
   exactly as they arrived: the seed, the depth, purse, flasks, hearts and gear.
   Everything read back is checked and clamped: a damaged record can never
   reach the game, and a browser that refuses to store (private mode, a full
   quota, a locked-down file:// page) only loses the checkpoint on reload. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./content.js'));
  else { root.ED = root.ED || {}; root.ED.save = factory(root.ED.content); }
})(typeof window !== 'undefined' ? window : globalThis, function (C) {
  'use strict';

  const VERSION = 2;
  const KEYS = { run: 'emberdeep.run.v2', profile: 'emberdeep.profile.v2', legacy: 'emberdeep-best' };
  const MAX_DEPTH = 40, MAX_SEED = 2147483647;

  /* ---------- storage that never throws ---------- */
  const memory = {};
  let store = null;
  try {
    if (typeof localStorage !== 'undefined') { const probe = '__emberdeep__'; localStorage.setItem(probe, '1'); localStorage.removeItem(probe); store = localStorage; }
  } catch (e) { store = null; }
  /* the session's copy is the authority when the store has nothing (or an older copy): a write the store refused still counts */
  const read = (key) => {
    let text = null;
    try { text = store ? store.getItem(key) : null; } catch (e) { text = null; }
    return text !== null && text !== undefined ? text : (key in memory ? memory[key] : null);
  };
  const write = (key, text) => {
    memory[key] = text;
    if (!store) return false;
    try { store.setItem(key, text); return true; } catch (e) { return false; }
  };
  const remove = (key) => {
    delete memory[key];
    if (store) { try { store.removeItem(key); } catch (e) { /* nothing was stored */ } }
  };

  /* ---------- checking what comes back ---------- */
  const num = (v, lo, hi, dflt) => (typeof v === 'number' && isFinite(v)) ? Math.min(hi, Math.max(lo, v)) : dflt;
  const int = (v, lo, hi, dflt) => Math.round(num(v, lo, hi, dflt));
  function cleanPlayer(raw) {
    const p = raw && typeof raw === 'object' ? raw : {}, up = {};
    if (p.up && typeof p.up === 'object') for (const it of C.ITEMS) {
      const v = p.up[it.id];
      if (it.kind === 'gear') { const n = int(v, 0, it.max, 0); if (n > 0) up[it.id] = n; }
      else if (it.kind === 'relic' && typeof v === 'number' && v >= 1) up[it.id] = 1;      // a relic is owned or not; there are no levels of it
    }
    /* a thing can only be carried once its kind has been found: three flasks in a purse that never held one is a damaged record */
    const fireMax = p.fireMax === 3, frostMax = p.frostMax === 3;
    return {
      hp: int(p.hp, 1, 40, 6), gold: int(p.gold, 0, 999999, 0), gems: int(p.gems, 0, 9999, 0), potions: int(p.potions, 0, 8, 1),
      fire: fireMax ? int(p.fire, 0, 3, 0) : 0, frost: frostMax ? int(p.frost, 0, 3, 0) : 0, fireMax: fireMax ? 3 : 0, frostMax: frostMax ? 3 : 0, up
    };
  }
  function cleanRun(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== VERSION) return null;
    /* no seed, no run: the same depth can only be rebuilt from the seed it was cut with. A depth out of range is pulled back inside it. */
    if (typeof raw.seed !== 'number' || !isFinite(raw.seed) || raw.seed < 0) return null;
    const seed = Math.min(MAX_SEED, Math.round(raw.seed)), depth = int(raw.depth, 1, MAX_DEPTH, 1);
    const s = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
    return { v: VERSION, seed: Math.round(seed), depth: Math.round(depth), time: num(raw.time, 0, 1e9, 0), player: cleanPlayer(raw.player),
      stats: { kills: int(s.kills, 0, 1e7, 0), gold: int(s.gold, 0, 1e7, 0), gems: int(s.gems, 0, 1e6, 0), t0: num(s.t0, 0, 1e9, 0) } };
  }
  function cleanProfile(raw, legacyText) {
    const p = raw && typeof raw === 'object' ? raw : {}, met = {}, found = {};
    if (p.met && typeof p.met === 'object') for (const k of Object.keys(p.met)) if (C.FOES[k] && p.met[k] === true) met[k] = true;
    if (p.found && typeof p.found === 'object') for (const k of Object.keys(p.found)) if (C.item(k) && p.found[k] === true) found[k] = true;
    /* before checkpoints the game kept one line, deepest descent and richest haul: it is folded in when it is there */
    let legacy = null;
    if (legacyText) { try { legacy = JSON.parse(legacyText); } catch (e) { legacy = null; } }
    const old = legacy && typeof legacy === 'object' ? legacy : {};
    return { v: VERSION, best: Math.max(int(p.best, 0, MAX_DEPTH, 1), int(old.depth, 0, MAX_DEPTH, 1)), gold: Math.max(int(p.gold, 0, 999999, 0), int(old.gold, 0, 999999, 0)),
      kills: int(p.kills, 0, 1e8, 0), runs: int(p.runs, 0, 1e6, 0), wins: int(p.wins, 0, 1e6, 0), met, found };
  }
  const parse = (text) => { try { return JSON.parse(text); } catch (e) { return null; } };

  return {
    VERSION,
    /* false when the browser would not let us store: the checkpoint then lasts only until the page closes */
    persistent: () => !!store,
    loadRun() { return cleanRun(parse(read(KEYS.run))); },
    saveRun(run) { return write(KEYS.run, JSON.stringify(cleanRun(Object.assign({ v: VERSION }, run)))); },
    clearRun() { remove(KEYS.run); },
    loadProfile() { return cleanProfile(parse(read(KEYS.profile)), read(KEYS.legacy)); },
    saveProfile(profile) { return write(KEYS.profile, JSON.stringify(cleanProfile(profile, null))); },
    /* tests only: point the module at another store, or at none */
    _use(s) { store = s || null; for (const k of Object.keys(memory)) delete memory[k]; }
  };
});
