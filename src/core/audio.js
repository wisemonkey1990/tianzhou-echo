// 天轴回响 — original open-world adventure. All content original.
import { dayNight } from './state.js';

// ---------- audio (procedural) ----------
const audio = (() => {
  const A = { ctx: null, vol: 0.6, mood: null };
  let master, musicG, sfxG, rev, nextNote = 0, step = 0, padT = 0;
  A.init = () => {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
    const c = A.ctx; master = c.createGain(); master.gain.value = A.vol; master.connect(c.destination);
    musicG = c.createGain(); musicG.gain.value = 0.32; sfxG = c.createGain(); sfxG.gain.value = 0.7;
    rev = c.createConvolver(); const len = c.sampleRate * 2.6, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    rev.buffer = buf; const rg = c.createGain(); rg.gain.value = 0.45; rev.connect(rg); rg.connect(master);
    musicG.connect(master); musicG.connect(rev); sfxG.connect(master); sfxG.connect(rev);
    nextNote = c.currentTime + 0.3;
  };
  A.setVol = (v) => { A.vol = v; if (master) master.gain.value = v; };
  const tone = (f, t, dur, type = 'sine', g = 0.2, dest = musicG, attack = 0.01) => {
    const c = A.ctx, o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.value = f;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + attack); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(dest); o.start(t); o.stop(t + dur + 0.05); return o;
  };
  const noise = (t, dur, g = 0.3, fq = 1200, type = 'bandpass', dest = sfxG) => {
    const c = A.ctx, n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; n.buffer = b;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = fq; const e = c.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(e); e.connect(dest); n.start(t); n.stop(t + dur);
  };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const SCALES = { day: [62, 64, 66, 69, 71, 74, 76, 78, 81], night: [57, 60, 62, 64, 67, 69, 72, 74], shrine: [60, 62, 64, 66, 68, 70, 72, 76], boss: [50, 53, 55, 56, 58, 62, 65], combat: [57, 60, 62, 63, 64, 67, 69] };
  A.tick = () => {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const c = A.ctx; const m = A.mood || (A.combat ? 'combat' : dayNight.night > 0.5 ? 'night' : 'day');
    const bpm = { day: 84, night: 60, shrine: 52, boss: 132, combat: 118 }[m]; const spb = 60 / bpm / 2;
    while (nextNote < c.currentTime + 0.2) {
      const sc = SCALES[m]; const t = nextNote;
      if (m === 'boss' || m === 'combat') {
        if (step % 2 === 0) tone(mtof(sc[0] - 12 + (step % 16 > 11 ? 3 : 0)), t, spb * 1.8, 'sawtooth', 0.07);
        if (step % 4 === 0) noise(t, 0.12, 0.25, 140, 'lowpass', musicG);
        if (step % 8 === 4) noise(t, 0.1, 0.15, 2500, 'bandpass', musicG);
        if (Math.random() < 0.35) tone(mtof(sc[(Math.random() * sc.length) | 0] + 12), t, spb * 2, 'square', 0.025);
      } else {
        const p = m === 'shrine' ? 0.28 : m === 'night' ? 0.3 : 0.45;
        if (Math.random() < p) { const n = sc[(Math.random() * sc.length) | 0]; tone(mtof(n), t, 2.2, 'triangle', 0.09); if (Math.random() < 0.3) tone(mtof(n + 12), t + spb, 1.6, 'sine', 0.05); }
        if (step % 16 === 0) { const root = sc[0] - 12 + [0, 5, -3, 7][(step / 16) % 4 | 0]; [0, 7, 12].forEach((iv) => tone(mtof(root + iv), t, spb * 16, 'sine', 0.035, musicG, 1.2)); }
      }
      nextNote += spb; step++;
    }
  };
  A.sfx = (k) => {
    if (!A.ctx || A.ctx.state !== 'running') return; const t = A.ctx.currentTime, S = sfxG;
    switch (k) {
      case 'swing': noise(t, 0.16, 0.25, 2200); break;
      case 'hit': noise(t, 0.08, 0.5, 800); tone(180, t, 0.12, 'square', 0.08, S); break;
      case 'jump': tone(420, t, 0.12, 'sine', 0.06, S); break;
      case 'land': noise(t, 0.1, 0.2, 300, 'lowpass'); break;
      case 'step': noise(t, 0.05, 0.06, 500, 'lowpass'); break;
      case 'stepRun': noise(t, 0.06, 0.1, 650, 'lowpass'); break;
      case 'glide': noise(t, 0.4, 0.2, 900); tone(660, t, 0.2, 'sine', 0.05, S); break;
      case 'fold': noise(t, 0.15, 0.15, 700); break;
      case 'roll': noise(t, 0.25, 0.15, 500); break;
      case 'hurt': tone(220, t, 0.25, 'sawtooth', 0.1, S); tone(160, t + 0.08, 0.25, 'sawtooth', 0.08, S); break;
      case 'pickup': tone(880, t, 0.15, 'sine', 0.1, S); tone(1320, t + 0.07, 0.25, 'sine', 0.08, S); break;
      case 'coin': tone(1046, t, 0.1, 'square', 0.05, S); tone(1568, t + 0.06, 0.2, 'square', 0.05, S); break;
      case 'tick': tone(1200, t, 0.05, 'sine', 0.05, S); break;
      case 'door': noise(t, 0.35, 0.12, 380, 'lowpass'); tone(140, t + 0.25, 0.12, 'triangle', 0.06, S); break;
      case 'shatter': noise(t, 0.35, 0.3, 2600); tone(1900, t, 0.08, 'triangle', 0.05, S); tone(2500, t + 0.05, 0.1, 'triangle', 0.04, S); break;
      case 'splinter': noise(t, 0.3, 0.3, 900, 'lowpass'); tone(110, t, 0.15, 'square', 0.05, S); break;
      case 'bow': noise(t, 0.12, 0.3, 1600); tone(300, t, 0.1, 'triangle', 0.08, S); break;
      case 'thunk': noise(t, 0.06, 0.3, 400); break;
      case 'ignite': noise(t, 0.8, 0.32, 700, 'lowpass'); noise(t + 0.05, 0.4, 0.12, 2200); break;
      case 'freeze': tone(1600, t, 0.5, 'sine', 0.05, S); tone(2400, t + 0.06, 0.4, 'sine', 0.03, S); noise(t, 0.3, 0.2, 4200); break;
      case 'zap': tone(180, t, 0.3, 'sawtooth', 0.07, S); noise(t, 0.25, 0.3, 3200); break;
      case 'steam': noise(t, 0.6, 0.22, 2800); break;
      case 'zip': tone(600, t, 0.3, 'sawtooth', 0.04, S).frequency.exponentialRampToValueAtTime(1800, t + 0.3); break;
      case 'build': [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.05, 0.4, 'triangle', 0.07, S)); break;
      case 'wind': noise(t, 1.2, 0.3, 500); tone(880, t, 1, 'sine', 0.04, S); break;
      case 'alert': tone(990, t, 0.1, 'square', 0.05, S); tone(1320, t + 0.1, 0.15, 'square', 0.05, S); break;
      case 'poof': noise(t, 0.4, 0.3, 600); break;
      case 'slam': noise(t, 0.5, 0.6, 120, 'lowpass'); break;
      case 'boom': noise(t, 0.6, 0.4, 200, 'lowpass'); break;
      case 'splash': noise(t, 0.5, 0.35, 1500); break;
      case 'chest': [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.1, 0.6, 'triangle', 0.08, S)); break;
      case 'gate': tone(196, t, 1.2, 'sine', 0.15, S); tone(294, t + 0.2, 1, 'sine', 0.1, S); break;
      case 'stun': tone(1400, t, 0.4, 'square', 0.06, S); noise(t, 0.3, 0.4, 3000); break;
      case 'eat': noise(t, 0.08, 0.2, 900); noise(t + 0.15, 0.08, 0.2, 900); break;
      case 'cook': [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.08, 0.5, 'triangle', 0.07, S)); break;
      case 'fanfare': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, t + i * 0.13, 0.8, 'triangle', 0.09, S)); break;
    }
  };
  return A;
})();

export { audio };
