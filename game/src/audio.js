// WORDFORGE sounds: tiny WebAudio synth — anvil clinks, hammer strikes, quench hiss.
// No audio files; everything is oscillators and filtered noise. Mutable from the header.
let ctx = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}

export function isMuted() {
  return muted;
}

function ensureContext() {
  if (ctx === null) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, { type = 'sine', gain = 0.15, dur = 0.18, delay = 0, slideTo = null } = {}) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise({ gain = 0.12, dur = 0.3, delay = 0, freq = 3000, q = 0.8 } = {}) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
}

// A bright anvil clink when a word is forged; pitch climbs as the ladder grows.
export function playClink(step = 0) {
  const base = 880 + Math.min(step, 8) * 60;
  tone(base, { type: 'triangle', gain: 0.16, dur: 0.16 });
  tone(base * 2.76, { type: 'sine', gain: 0.05, dur: 0.1 });
  noise({ gain: 0.03, dur: 0.05, freq: 6000, q: 1.2 });
}

// A heavy strike when a hammer move lands.
export function playHammer() {
  tone(140, { type: 'sine', gain: 0.3, dur: 0.22, slideTo: 70 });
  tone(523, { type: 'triangle', gain: 0.12, dur: 0.2 });
  tone(1568, { type: 'sine', gain: 0.06, dur: 0.14 });
  noise({ gain: 0.06, dur: 0.08, freq: 2500, q: 0.7 });
}

// Steam hiss for a quench hint.
export function playQuench() {
  noise({ gain: 0.14, dur: 0.45, freq: 4200, q: 0.5 });
  tone(660, { type: 'sine', gain: 0.05, dur: 0.3, slideTo: 990 });
}

// A dull thud for a rejected word.
export function playError() {
  tone(160, { type: 'square', gain: 0.07, dur: 0.14, slideTo: 110 });
}

// A short rising arpeggio on a solve.
export function playWin() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, { type: 'triangle', gain: 0.14, dur: 0.22, delay: i * 0.07 }));
  tone(2093, { type: 'sine', gain: 0.05, dur: 0.3, delay: 0.28 });
}

// Soft tick for buttons and tile selection.
export function playClick() {
  tone(1200, { type: 'sine', gain: 0.04, dur: 0.05 });
}
