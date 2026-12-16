const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createAudio() {
  let ctx = null;
  let master = null;
  let started = false;
  let muted = false;
  let available = true;

  let engineOscA = null;
  let engineOscB = null;
  let engineFilter = null;
  let engineGain = null;
  let engineNoiseGain = null;
  let rushGain = null;
  let rushFilter = null;
  let lapGain = null;
  let birdSend = null;
  let birdTimer = 6;
  let creakTimer = 17;
  let lastSpeed = 0;
  let lastImpact = 0;

  function makeNoise(seconds = 6) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let brown = 0;
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + .02 * white) / 1.02;
        const filtered = brown * 3.2 + white * .22;
        last = last * .86 + filtered * .14;
        data[i] = last;
      }
    }
    return buffer;
  }

  function build() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) {
      available = false;
      return false;
    }
    ctx = new AudioCtor();

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = .01;
    compressor.release.value = .3;

    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    const noiseBuffer = makeNoise(7);
    const noiseA = ctx.createBufferSource();
    noiseA.buffer = noiseBuffer;
    noiseA.loop = true;
    const noiseB = ctx.createBufferSource();
    noiseB.buffer = noiseBuffer;
    noiseB.loop = true;
    const noiseC = ctx.createBufferSource();
    noiseC.buffer = noiseBuffer;
    noiseC.loop = true;
    const noiseD = ctx.createBufferSource();
    noiseD.buffer = noiseBuffer;
    noiseD.loop = true;

    // Deep water bed.
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 260;
    bedFilter.Q.value = .4;
    const bedGain = ctx.createGain();
    bedGain.gain.value = .045;
    noiseA.connect(bedFilter).connect(bedGain).connect(master);

    // Lapping against the hull and roots.
    const lapFilter = ctx.createBiquadFilter();
    lapFilter.type = 'bandpass';
    lapFilter.frequency.value = 620;
    lapFilter.Q.value = .7;
    lapGain = ctx.createGain();
    lapGain.gain.value = .036;
    noiseB.connect(lapFilter).connect(lapGain).connect(master);

    const lapLfo = ctx.createOscillator();
    lapLfo.frequency.value = .13;
    const lapLfoGain = ctx.createGain();
    lapLfoGain.gain.value = .022;
    lapLfo.connect(lapLfoGain).connect(lapGain.gain);
    lapLfo.start();

    const lapLfo2 = ctx.createOscillator();
    lapLfo2.frequency.value = .31;
    const lapLfo2Gain = ctx.createGain();
    lapLfo2Gain.gain.value = .011;
    lapLfo2.connect(lapLfo2Gain).connect(lapGain.gain);
    lapLfo2.start();

    // Wind in the canopy.
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 480;
    const windGain = ctx.createGain();
    windGain.gain.value = .018;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = .047;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = .011;
    windLfo.connect(windLfoGain).connect(windGain.gain);
    windLfo.start();
    noiseC.connect(windFilter).connect(windGain).connect(master);

    // Engine: a soft marine four-cylinder, heard through wood.
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 3.2;
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    engineOscA = ctx.createOscillator();
    engineOscA.type = 'sawtooth';
    engineOscA.frequency.value = 38;
    const engineA = ctx.createGain();
    engineA.gain.value = .32;
    engineOscA.connect(engineA).connect(engineFilter);
    engineOscA.start();

    engineOscB = ctx.createOscillator();
    engineOscB.type = 'triangle';
    engineOscB.frequency.value = 57;
    const engineB = ctx.createGain();
    engineB.gain.value = .36;
    engineOscB.connect(engineB).connect(engineFilter);
    engineOscB.start();

    const putter = ctx.createOscillator();
    putter.type = 'sine';
    putter.frequency.value = 8.2;
    const putterGain = ctx.createGain();
    putterGain.gain.value = .014;
    putter.connect(putterGain).connect(engineGain.gain);
    putter.start();

    const engineNoiseFilter = ctx.createBiquadFilter();
    engineNoiseFilter.type = 'bandpass';
    engineNoiseFilter.frequency.value = 150;
    engineNoiseFilter.Q.value = 1.4;
    engineNoiseGain = ctx.createGain();
    engineNoiseGain.gain.value = 0;
    noiseD.connect(engineNoiseFilter).connect(engineNoiseGain).connect(master);

    // Bow wave and hull rush.
    rushFilter = ctx.createBiquadFilter();
    rushFilter.type = 'bandpass';
    rushFilter.frequency.value = 1100;
    rushFilter.Q.value = .55;
    rushGain = ctx.createGain();
    rushGain.gain.value = 0;
    const rushSource = ctx.createBufferSource();
    rushSource.buffer = noiseBuffer;
    rushSource.loop = true;
    rushSource.connect(rushFilter).connect(rushGain).connect(master);

    // A damp echo for bird calls across the estuary.
    const birdBus = ctx.createGain();
    birdBus.gain.value = 1;
    birdBus.connect(master);
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = .34;
    const feedback = ctx.createGain();
    feedback.gain.value = .22;
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2400;
    birdBus.connect(delay);
    delay.connect(delayTone);
    delayTone.connect(feedback);
    feedback.connect(delay);
    delayTone.connect(master);
    birdSend = birdBus;

    noiseA.start();
    noiseB.start();
    noiseC.start();
    noiseD.start();
    rushSource.start();
    return true;
  }

  function birdCall() {
    if (!ctx || muted) return;
    const now = ctx.currentTime + .05;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - .8;
    const level = ctx.createGain();
    level.gain.value = .03 + Math.random() * .025;
    pan.connect(level).connect(birdSend);

    const notes = 1 + Math.floor(Math.random() * 3);
    const base = 1500 + Math.random() * 1300;
    for (let i = 0; i < notes; i++) {
      const start = now + i * (.18 + Math.random() * .12);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const gain = ctx.createGain();
      const rise = i === 0 ? base * 1.15 : base * (.8 + Math.random() * .5);
      const fall = rise * (.62 + Math.random() * .35);
      osc.frequency.setValueAtTime(rise * .82, start);
      osc.frequency.exponentialRampToValueAtTime(rise, start + .045);
      osc.frequency.exponentialRampToValueAtTime(fall, start + .2 + Math.random() * .16);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(.5, start + .02);
      gain.gain.exponentialRampToValueAtTime(.001, start + .28 + Math.random() * .2);
      osc.connect(gain).connect(pan);
      osc.start(start);
      osc.stop(start + .6);
    }
  }

  function creak() {
    if (!ctx || muted) return;
    const now = ctx.currentTime + .02;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    osc.frequency.setValueAtTime(110 + Math.random() * 55, now);
    osc.frequency.linearRampToValueAtTime(78 + Math.random() * 30, now + .5);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(.018, now + .05);
    gain.gain.exponentialRampToValueAtTime(.0008, now + .65);
    osc.connect(filter).connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + .8);
  }

  function impact(strength = .3) {
    if (!ctx || !started) return;
    const now = ctx.currentTime;
    const amount = clamp(strength, 0, 1);
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .3), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / data.length * 9);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240 + amount * 400;
    const gain = ctx.createGain();
    gain.gain.value = .05 + amount * .1;
    source.connect(filter).connect(gain).connect(master);
    source.start(now);

    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(85, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + .25);
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(.0001, now);
    thudGain.gain.linearRampToValueAtTime(.11 * (0.4 + amount), now + .012);
    thudGain.gain.exponentialRampToValueAtTime(.0001, now + .38);
    thud.connect(thudGain).connect(master);
    thud.start(now);
    thud.stop(now + .42);
  }

  function start() {
    if (!available) return Promise.resolve(false);
    if (!ctx && !build()) return Promise.resolve(false);
    const resume = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();
    return resume.then(() => {
      started = true;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(muted ? 0 : .85, now + 2.4);
      birdTimer = 3.5;
      creakTimer = 11;
      // A single soft ignition puff.
      if (started) {
        const source = ctx.createBufferSource();
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .4), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          const t = i / data.length;
          data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 12) * .6;
        }
        source.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 300;
        const gain = ctx.createGain();
        gain.gain.value = .05;
        source.connect(filter).connect(gain).connect(master);
        source.start(now);
      }
      return true;
    }).catch(() => {
      available = false;
      return false;
    });
  }

  function update(dt, time, physics) {
    if (!ctx || !started || !physics) return;
    const now = ctx.currentTime;
    const speed = Math.abs(physics.speed);
    const throttle = Math.abs(physics.throttle);
    const accelerating = clamp(throttle * .8 + speed / 8 * .2, 0, 1);

    const engineFreq = 34 + throttle * 27 + speed * 1.7 + (physics.throttle < -.05 ? 6 : 0);
    engineOscA.frequency.setTargetAtTime(engineFreq, now, .18);
    engineOscB.frequency.setTargetAtTime(engineFreq * 1.51, now, .18);
    engineFilter.frequency.setTargetAtTime(210 + throttle * 380 + speed * 55, now, .15);
    engineGain.gain.setTargetAtTime(.028 + accelerating * .052 + speed * .0016, now, .2);
    engineNoiseGain.gain.setTargetAtTime(.002 + throttle * .012 + speed * .002, now, .2);

    rushGain.gain.setTargetAtTime(clamp(speed * speed * .0021, 0, .085), now, .3);
    rushFilter.frequency.setTargetAtTime(720 + speed * 130, now, .3);
    lapGain.gain.setTargetAtTime(.03 + Math.min(speed, 4) * .0035, now, .5);

    birdTimer -= dt;
    if (birdTimer <= 0) {
      birdCall();
      birdTimer = 9 + Math.random() * 21;
    }
    creakTimer -= dt;
    if (creakTimer <= 0) {
      creak();
      creakTimer = 14 + Math.random() * 26;
    }

    if (physics.impact > lastImpact + .12) {
      impact(Math.min(1, physics.impact * 1.7));
    }
    lastImpact = physics.impact;
    lastSpeed = speed;
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(muted ? 0 : .85, now, .12);
    }
    return muted;
  }

  function toggleMuted() {
    return setMuted(!muted);
  }

  function setPaused(paused) {
    if (!ctx || !started) return;
    if (paused) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  }

  return {
    start,
    update,
    impact,
    setMuted,
    toggleMuted,
    setPaused,
    isMuted: () => muted,
    isStarted: () => started,
    isAvailable: () => available,
  };
}
