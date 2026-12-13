// Tiny WebAudio synth: no audio files, every sound is generated.
// A soft sea-wind pad under short percussive/melodic effects.
let ctx = null, master = null, muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    seaPad();
  } catch { /* sound is optional */ }
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }

function seaPad() {
  // Filtered noise swells = waves; two detuned sines = a held fifth.
  const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420;
  const gain = ctx.createGain(); gain.gain.value = 0.035;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.022;
  lfo.connect(lfoGain); lfoGain.connect(gain.gain);
  src.connect(filt); filt.connect(gain); gain.connect(master);
  src.start(); lfo.start();
  for (const freq of [196, 294]) {
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = 0.012;
    osc.connect(g); g.connect(master); osc.start();
  }
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
function noise(dur, vol = 0.18, freq = 1400, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, ctx.sampleRate * dur | 0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(filt); filt.connect(g); g.connect(master);
  src.start(t0);
}

export const sfx = {
  select: () => tone(660, 0.09, 'triangle', 0.12),
  move: () => { noise(0.16, 0.07, 700); tone(330, 0.12, 'sine', 0.05, 392); },
  swing: () => noise(0.14, 0.16, 2200),
  hit: () => { noise(0.12, 0.22, 900); tone(140, 0.16, 'square', 0.10, 70); },
  crit: () => { noise(0.2, 0.26, 2600); tone(880, 0.24, 'triangle', 0.18, 1320); tone(1760, 0.3, 'sine', 0.1, null, 0.05); },
  miss: () => noise(0.18, 0.10, 3200),
  shoot: () => { tone(1180, 0.16, 'sawtooth', 0.05, 520); noise(0.1, 0.08, 2800); },
  zap: () => { tone(1560, 0.22, 'sawtooth', 0.10, 240); noise(0.2, 0.16, 4200); },
  heal: () => { tone(523, 0.3, 'sine', 0.12); tone(659, 0.34, 'sine', 0.12, null, 0.09); tone(784, 0.42, 'sine', 0.12, null, 0.18); },
  death: () => tone(392, 0.55, 'triangle', 0.16, 98),
  stun: () => tone(1046, 0.3, 'square', 0.06, 523),
  wave: () => noise(0.8, 0.24, 500),
  turn: () => { tone(440, 0.16, 'triangle', 0.12); tone(587, 0.22, 'triangle', 0.12, null, 0.11); },
  enemyTurn: () => { tone(220, 0.24, 'triangle', 0.13); tone(185, 0.32, 'triangle', 0.13, null, 0.14); },
  victory: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.14)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, 'triangle', 0.14, null, i * 0.18)),
  click: () => tone(520, 0.06, 'triangle', 0.09),
};
