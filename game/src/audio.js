// Procedural WebAudio: engine hum that follows speed, item jingles, countdown
// beeps, crash thuds and a breezy island marimba loop. Everything is synthesised,
// so the game needs no audio files. Starts on the first user gesture.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let musicTimer = null;
  let step = 0;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(master);
    engineOsc.start();
    startMusic();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol = 0.2, freq = 900) {
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start();
  }

  // A sunny C-major marimba pattern over a soft bass, 132 bpm eighth notes.
  const MELODY = [523, 0, 659, 784, 0, 659, 880, 784, 659, 0, 587, 659, 523, 0, 0, 0,
    440, 0, 523, 659, 0, 587, 659, 523, 587, 0, 494, 587, 440, 0, 0, 0];
  const BASS = [131, 0, 0, 196, 0, 0, 175, 0, 147, 0, 0, 196, 131, 0, 196, 0,
    110, 0, 0, 165, 0, 0, 147, 0, 131, 0, 0, 165, 110, 0, 131, 0];
  function startMusic() {
    if (musicTimer) return;
    musicTimer = setInterval(() => {
      if (!ctx || muted) return;
      const m = MELODY[step % MELODY.length];
      const b = BASS[step % BASS.length];
      if (m) tone(m, 0.22, 'triangle', 0.10);
      if (b) tone(b, 0.3, 'sine', 0.14);
      if (step % 4 === 2) noise(0.04, 0.03, 6000);
      step += 1;
    }, 227);
  }

  return {
    unlock() { ensure(); },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.55;
    },
    engine(speedRatio, racing) {
      if (!ctx) return;
      const target = racing ? 0.05 + speedRatio * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, ctx.currentTime, 0.06);
    },
    beep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12); },
    pickup() { tone(784, 0.12, 'triangle', 0.18); tone(1175, 0.2, 'triangle', 0.18, null, 0.09); },
    boost() { noise(0.45, 0.16, 1400); tone(320, 0.45, 'sawtooth', 0.07, 980); },
    throwItem() { tone(600, 0.25, 'sine', 0.14, 180); },
    crash() { noise(0.28, 0.3, 320); tone(140, 0.3, 'sine', 0.22, 55); },
    slip() { tone(900, 0.4, 'sine', 0.16, 220); },
    shield() { tone(1047, 0.3, 'sine', 0.14); tone(1568, 0.4, 'sine', 0.1, null, 0.1); },
    lap(final) {
      const notes = final ? [659, 784, 988, 1319] : [784, 988];
      notes.forEach((n, i) => tone(n, 0.22, 'triangle', 0.16, null, i * 0.11));
    },
    fanfare() {
      [523, 659, 784, 1047, 784, 1047].forEach((n, i) => tone(n, 0.34, 'triangle', 0.18, null, i * 0.16));
    },
    click() { tone(660, 0.07, 'triangle', 0.12); },
  };
}
