/* EMBERDEEP — audio.js
   Every sound is synthesised with WebAudio at runtime; there are no audio
   files. A feedback delay stands in for cave echo, filtered brown noise for
   the deep wind, and the score is a slow generative drone in D minor that
   turns into a pulse during boss fights. Audio starts on the first click. */
(function (global) {
  'use strict';
  const ED = global.ED;

  /* Each stratum has its own score: four chords in the low register (root, fifth, minor third,
     colour tone), a scale for the sparse notes, how long each chord is held, and the pitch of
     the wind. The Mouth's is the original: Dm - Bb - F/C - Gm. */
  const STRATA = [
    { chords: [[73.42, 110.0, 174.61, 220.0], [58.27, 87.31, 146.83, 174.61], [65.41, 98.0, 130.81, 174.61], [49.0, 73.42, 116.54, 146.83]],
      scale: [293.66, 349.23, 392.0, 440.0, 523.25, 587.33], every: 12, wind: 240 },
    { chords: [[82.41, 123.47, 196.0, 246.94], [65.41, 98.0, 155.56, 196.0], [98.0, 146.83, 196.0, 246.94], [61.74, 92.5, 146.83, 185.0]],      /* glass and frost: Em - C - G - Bm, high and slow */
      scale: [659.26, 783.99, 880, 987.77, 1318.5], every: 16, wind: 520 },
    { chords: [[58.27, 87.31, 138.59, 174.61], [46.25, 69.3, 110.0, 138.59], [69.3, 103.83, 138.59, 174.61], [51.91, 77.78, 123.47, 155.56]],    /* under water: Bbm - Gb - Db - Ebm */
      scale: [233.08, 277.18, 311.13, 349.23, 466.16], every: 13, wind: 180 },
    { chords: [[65.41, 98.0, 155.56, 196.0], [51.91, 77.78, 123.47, 155.56], [77.78, 116.54, 155.56, 196.0], [58.27, 87.31, 138.59, 174.61]],    /* the furnace: Cm - Ab - Eb - Bbm, quick and low */
      scale: [261.63, 311.13, 349.23, 392.0, 523.25], every: 9, wind: 110 },
    { chords: [[46.25, 69.3, 110.0, 138.59], [36.71, 55.0, 87.31, 110.0], [55.0, 82.41, 110.0, 138.59], [69.3, 103.83, 164.81, 207.65]],      /* the court: F#m - D - A, and a tritone */
      scale: [369.99, 440, 554.37, 587.33, 622.25], every: 14, wind: 300 }
  ];

  const A = ED.audio = {
    ctx: null, muted: false, boss: false, stratumNo: 0,
    stratum() { return STRATA[this.stratumNo] || STRATA[0]; },
    /* called when a depth is loaded; before the first click it is only remembered */
    setStratum(pi, cycle) {
      this.stratumNo = (pi | 0) % STRATA.length;
      if (!this.ctx || !this.drones) return;
      this.chord = 0; this.chordT = this.stratum().every;
      this.setChord(0);
      this.windF.frequency.setTargetAtTime(this.stratum().wind, this.ctx.currentTime, 2);
    },

    start() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const master = this.master = ctx.createGain();
      master.gain.value = 0.75;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);

      /* cave echo: a filtered feedback delay that effects can send into */
      const send = this.send = ctx.createGain();
      const delay = ctx.createDelay(1); delay.delayTime.value = 0.21;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
      const fb = ctx.createGain(); fb.gain.value = 0.46;
      const wet = ctx.createGain(); wet.gain.value = 0.5;
      send.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);

      /* noise sources */
      const mk = (brown) => {
        const len = Math.floor(ctx.sampleRate * 1.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
        }
        return buf;
      };
      this.brown = mk(true); this.white = mk(false);

      /* the wind that never stops underground */
      const src = ctx.createBufferSource(); src.buffer = this.brown; src.loop = true;
      const f = this.windF = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = this.stratum().wind;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      g.gain.setTargetAtTime(0.55, ctx.currentTime, 3);
      this.startMusic();
    },

    toggleMute() {
      this.muted = !this.muted;
      if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.05);
      return this.muted;
    },

    /* ---------- raw voices ---------- */
    tone(type, f0, f1, dur, vol, when, echo, attack) {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime + (when || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(1, f0), t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      if (echo) g.connect(this.send);
      o.start(t); o.stop(t + dur + 0.05);
    },
    noise(dur, vol, type, f0, f1, q, when, echo, white) {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime + (when || 0);
      const s = ctx.createBufferSource(); s.buffer = white ? this.white : this.brown;
      const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q || 0.8;
      f.frequency.setValueAtTime(Math.max(20, f0), t);
      if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      if (echo) g.connect(this.send);
      s.start(t, Math.random() * 1.2, dur + 0.05);
    },

    /* ---------- effects ---------- */
    swing(pitch) { this.noise(0.14, 0.22, 'bandpass', 2400 * pitch, 500, 1.2, 0, false, true); },
    hit() { this.noise(0.09, 0.5, 'lowpass', 1400, 300, 0.7, 0, false, true); this.tone('sine', 170, 55, 0.13, 0.5); },
    hurt() { this.tone('square', 190, 60, 0.22, 0.16); this.noise(0.2, 0.4, 'lowpass', 700, 150, 0.8); },
    die(big) { this.tone('triangle', 320, 50, big ? 0.6 : 0.32, big ? 0.4 : 0.22, 0, true); this.noise(big ? 0.5 : 0.2, 0.3, 'lowpass', 1200, 200, 0.8); },
    coin() { this.tone('sine', 1320, 1320, 0.07, 0.14); this.tone('sine', 1760, 1760, 0.14, 0.14, 0.055, true); },
    gem() { [880, 1174.7, 1568].forEach((f, i) => this.tone('triangle', f, f, 0.2, 0.12, i * 0.06, true)); },
    heart() { [440, 554.4, 659.3].forEach((f) => this.tone('triangle', f, f, 0.4, 0.09, 0, true)); },
    potion() { [330, 262, 392].forEach((f, i) => this.tone('sine', f, f * 1.2, 0.12, 0.2, i * 0.08)); [1046.5, 1318.5].forEach((f, i) => this.tone('sine', f, f, 0.3, 0.08, 0.3 + i * 0.08, true)); },
    dash() { this.noise(0.2, 0.16, 'bandpass', 500, 2600, 1.0); },
    chest() { this.tone('sawtooth', 85, 150, 0.3, 0.07); [523.25, 659.3, 784, 1046.5].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.1, 0.22 + i * 0.08, true)); },
    upgrade() { [392, 523.25, 659.3, 784, 1046.5].forEach((f, i) => this.tone('triangle', f, f, 0.7, 0.12, i * 0.09, true)); this.tone('sine', 98, 98, 1.2, 0.25); },
    smash() { this.noise(0.2, 0.32, 'highpass', 2400, 900, 0.7, 0, true, true); [2100, 2900, 1700].forEach((f, i) => this.tone('sine', f, f * 0.6, 0.09, 0.07, i * 0.02)); },
    gate() { this.noise(1.3, 0.55, 'lowpass', 260, 90, 0.8, 0, true); this.tone('sine', 60, 34, 1.4, 0.6); [523.25, 659.3, 987.8, 1318.5].forEach((f, i) => this.tone('triangle', f, f, 1.0, 0.09, 0.9 + i * 0.12, true)); },
    descend() { this.noise(0.9, 0.3, 'lowpass', 3200, 180, 0.8); this.tone('sine', 110, 40, 0.8, 0.5); },
    land() { this.noise(0.12, 0.22, 'lowpass', 500, 120, 0.8); },
    slam() { this.tone('sine', 95, 28, 0.4, 0.85); this.noise(0.32, 0.55, 'lowpass', 520, 110, 0.8, 0, true); },
    spit() { this.noise(0.09, 0.14, 'bandpass', 1500, 700, 2.0); },
    shot() { this.tone('sine', 880, 300, 0.14, 0.07); },
    roar() { this.tone('sawtooth', 74, 44, 1.5, 0.3, 0, true, 0.12); this.tone('sawtooth', 111, 62, 1.5, 0.2, 0.05, true, 0.12); this.noise(1.4, 0.35, 'lowpass', 600, 160, 0.8, 0, true); },
    charge() { this.noise(0.55, 0.3, 'bandpass', 240, 1100, 1.2); },
    blink() { this.tone('sine', 1800, 260, 0.3, 0.1, 0, true); this.noise(0.25, 0.14, 'highpass', 1800, 3200, 0.8, 0, true, true); },
    trap() { this.noise(0.05, 0.2, 'highpass', 2600, 2600, 0.8, 0, false, true); this.noise(0.1, 0.25, 'bandpass', 900, 500, 1.5); },
    nope() { this.tone('square', 150, 120, 0.12, 0.08); },
    /* ---------- the deeper strata ---------- */
    zap() { this.noise(0.2, 0.42, 'highpass', 5200, 1600, 0.7, 0, true, true); this.tone('sawtooth', 1400, 90, 0.22, 0.11); },
    clink() { this.tone('triangle', 2600, 2100, 0.07, 0.13, 0, true); this.tone('sine', 3900, 3400, 0.05, 0.06); },
    blast() { this.noise(0.55, 0.6, 'lowpass', 2600, 160, 0.7, 0, true); this.tone('sine', 120, 34, 0.5, 0.6); },
    freeze() { [2093, 2349, 2637, 3136].forEach((f, i) => this.tone('sine', f, f * 0.97, 0.5, 0.07, i * 0.04, true)); this.noise(0.5, 0.22, 'highpass', 3600, 5200, 0.8, 0, true, true); },
    /* ---------- the Wickwright ---------- */
    open() { this.noise(0.22, 0.1, 'bandpass', 900, 300, 1.2); [523.25, 659.3].forEach((f, i) => this.tone('triangle', f, f, 0.35, 0.07, 0.05 + i * 0.07)); },
    buy() { this.noise(0.06, 0.16, 'highpass', 3200, 2400, 0.8, 0, false, true); [1318.5, 1760, 2093].forEach((f, i) => this.tone('sine', f, f, 0.3, 0.11, i * 0.05, true)); },
    relic() { this.tone('sine', 73.42, 73.42, 2.4, 0.3); [587.33, 880, 1174.7, 1760, 2349.3].forEach((f, i) => this.tone('triangle', f, f * 1.004, 1.3, 0.11, 0.1 + i * 0.11, true)); },
    nova() { this.noise(0.7, 0.5, 'lowpass', 1800, 200, 0.8, 0, true); this.tone('sine', 130, 38, 0.6, 0.5); },
    drip() { this.tone('sine', 2300 + Math.random() * 900, 800, 0.1, 0.05, 0, true); },
    step(wet) { this.noise(0.05, 0.05, 'bandpass', wet ? 900 : 380, wet ? 500 : 240, 1.2); },
    sizzle() { this.noise(0.3, 0.2, 'highpass', 3200, 2200, 0.8); },
    /* ---------- fire and potions ---------- */
    ignite() { this.noise(0.45, 0.24, 'bandpass', 700, 3200, 1.0); this.noise(0.5, 0.12, 'highpass', 3400, 2600, 0.8, 0.04, false, true); this.tone('sawtooth', 160, 70, 0.3, 0.06); },
    crackle() { this.noise(0.05, 0.08, 'highpass', 3600, 2800, 0.8, 0, false, true); this.noise(0.07, 0.06, 'highpass', 3000, 2400, 0.8, 0.05, false, true); },
    cork() { this.tone('sine', 640, 190, 0.07, 0.22); this.noise(0.05, 0.12, 'bandpass', 2000, 1000, 1.4, 0, true); },
    gulp() { this.tone('sine', 150, 90, 0.11, 0.2); this.tone('sine', 170, 100, 0.11, 0.18, 0.15); },
    potionUp() { [392, 523.25, 659.3, 784].forEach((f, i) => this.tone('sine', f, f, 0.8, 0.07, i * 0.07, true)); this.noise(0.5, 0.08, 'highpass', 4200, 5200, 0.8, 0, true, true); },
    key() { [659.3, 880, 1108.7, 1318.5, 1760].forEach((f, i) => this.tone('triangle', f, f, 0.9, 0.12, i * 0.1, true)); this.tone('sine', 73.42, 73.42, 2.2, 0.3); },
    win() { [293.66, 349.23, 440, 587.33, 698.46, 880].forEach((f, i) => this.tone('triangle', f, f, 2.0, 0.12, i * 0.16, true)); },

    /* ---------- score ---------- */
    startMusic() {
      const ctx = this.ctx;
      const bus = this.mus = ctx.createGain(); bus.gain.value = 0.0001; bus.connect(this.master);
      bus.gain.setTargetAtTime(0.55, ctx.currentTime, 3);
      const lp = this.droneLp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 0.8; lp.connect(bus);
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
      lfo.frequency.value = 0.06; lfoG.gain.value = 110; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
      this.drones = [];
      for (let i = 0; i < 4; i++) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = i < 3 ? 'triangle' : 'sawtooth'; g.gain.value = i < 3 ? 0.09 : 0.02;
        o.connect(g); g.connect(lp); o.start();
        this.drones.push(o);
      }
      this.chord = 0; this.chordT = this.stratum().every; this.pluckT = 2.5; this.drumT = 0;
      this.setChord(0);
    },
    setChord(i) {
      const st = this.stratum(), n = st.chords[((i % st.chords.length) + st.chords.length) % st.chords.length];
      this.drones.forEach((o, k) => o.frequency.setTargetAtTime(n[k], this.ctx.currentTime, 1.6));
    },
    /* called once per frame from the game loop */
    tick(dt) {
      if (!this.ctx) return;
      const st = this.stratum();
      this.chordT -= dt;
      if (this.chordT <= 0) { this.chordT = st.every; this.chord = (this.chord + 1) % st.chords.length; this.setChord(this.chord); }
      this.pluckT -= dt;
      if (this.pluckT <= 0) {
        this.pluckT = this.boss ? 0.3 + Math.random() * 0.6 : 1.8 + Math.random() * 2.8;
        if (this.boss || Math.random() < 0.75) {
          const n = st.scale[Math.floor(Math.random() * st.scale.length)] * (Math.random() < 0.3 ? 2 : 1);
          this.tone('triangle', n, n, this.boss ? 0.5 : 1.8, this.boss ? 0.06 : 0.1, 0, true);
        }
      }
      if (this.boss) {
        this.drumT -= dt;
        if (this.drumT <= 0) { this.drumT = 0.46; this.tone('sine', 72, 30, 0.24, 0.5); }
      }
    }
  };
})(window);
