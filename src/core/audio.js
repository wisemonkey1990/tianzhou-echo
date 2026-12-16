// 天轴回响 — original open-world adventure. All content original.
import { dayNight } from './state.js';
import { PIECES } from '../sim/weather.js';

// ---------- audio (procedural) ----------
const audio = (() => {
  const A = { ctx: null, vol: 0.6, music: 1, fx: 1, mood: null, piece: null, playing: null };
  let master, musicG, sfxG, rev, nextNote = 0, step = 0, fadeG, swapAt = 0, beds = null;
  A.init = () => {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
    const c = A.ctx; master = c.createGain(); master.gain.value = A.vol; master.connect(c.destination);
    musicG = c.createGain(); musicG.gain.value = 0.32 * A.music; sfxG = c.createGain(); sfxG.gain.value = 0.7 * A.fx; fadeG = c.createGain(); fadeG.gain.value = 1;
    rev = c.createConvolver(); const len = c.sampleRate * 2.6, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    rev.buffer = buf; const rg = c.createGain(); rg.gain.value = 0.45; rev.connect(rg); rg.connect(master);
    musicG.connect(fadeG); fadeG.connect(master); fadeG.connect(rev); sfxG.connect(master); sfxG.connect(rev);
    beds = makeBeds(c);
    nextNote = c.currentTime + 0.3;
  };
  A.setVol = (v) => { A.vol = v; if (master) master.gain.value = v; };
  A.setMusic = (v) => { A.music = v; if (musicG) musicG.gain.value = 0.32 * v; };
  A.setFx = (v) => { A.fx = v; if (sfxG) sfxG.gain.value = 0.7 * v; if (beds) beds.out.gain.value = v; };
  // ambient beds (stage 4): looping filtered noise for rain and wind, plus birds by day and crickets by night
  function makeBeds(c) {
    const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const out = c.createGain(); out.gain.value = A.fx; out.connect(master);
    const bed = (type, fq, q) => { const n = c.createBufferSource(); n.buffer = b; n.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = fq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(out); n.start(); return { g, f }; };
    return { out, rain: bed('lowpass', 2400, 0.4), hiss: bed('highpass', 5200, 0.3), wind: bed('bandpass', 420, 0.8), next: 0 };
  }
  A.amb = (a) => {
    if (!beds || !A.ctx || A.ctx.state !== 'running') return;
    const c = A.ctx, t = c.currentTime, set = (n, v) => n.g.gain.setTargetAtTime(v, t, 0.6);
    set(beds.rain, a.rain * 0.22); set(beds.hiss, a.rain * 0.05); set(beds.wind, a.wind * 0.16);
    beds.wind.f.frequency.setTargetAtTime(300 + a.wind * 500 + Math.sin(t * 0.7) * 120, t, 0.8);
    if (t < beds.next) return;
    beds.next = t + 0.4 + Math.random() * 1.6;
    if (a.calm > 0.3 && a.night < 0.4 && Math.random() < a.calm * 0.5) { // a bird: two or three quick falling chirps
      const f0 = 2200 + Math.random() * 1600, n = 2 + (Math.random() * 2 | 0);
      for (let i = 0; i < n; i++) { const o = tone(f0, t + i * 0.11, 0.09, 'sine', 0.025, sfxG, 0.005); o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + i * 0.11 + 0.08); }
    } else if (a.calm > 0.3 && a.night > 0.6 && Math.random() < 0.6) { // crickets
      for (let i = 0; i < 4; i++) tone(4400, t + i * 0.05, 0.03, 'square', 0.006, sfxG, 0.004);
    } else if (a.dark && Math.random() < 0.25) tone(110 + Math.random() * 60, t, 2.5, 'sine', 0.03, sfxG, 0.6); // a low rumble underground
  };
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
  // pieces come from sim/weather.js pickPiece (set each frame by game/weather.js); a change of piece fades the old one
  // out, swaps on the silence and fades the new one in
  const OLD = { day: 'field', night: 'night', shrine: 'shrine', boss: 'boss', combat: 'combat' };
  A.tick = () => {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const c = A.ctx; const want = A.mood === 'boss' || A.mood === 'shrine' ? A.mood : A.piece || OLD[A.combat ? 'combat' : dayNight.night > 0.5 ? 'night' : 'day'];
    if (want !== A.playing && !swapAt) { const fast = want === 'boss' || want === 'combat'; swapAt = c.currentTime + (fast ? 0.35 : 1.6); fadeG.gain.setTargetAtTime(0.0001, c.currentTime, fast ? 0.1 : 0.45); }
    if (swapAt && c.currentTime >= swapAt) { swapAt = 0; A.playing = want; step = 0; nextNote = Math.max(nextNote, c.currentTime + 0.05); fadeG.gain.cancelScheduledValues(c.currentTime); fadeG.gain.setTargetAtTime(1, c.currentTime, 0.5); }
    const P = PIECES[A.playing] || PIECES.field; const L = P.layers, sc = P.scale, spb = 60 / P.bpm / 2;
    while (nextNote < c.currentTime + 0.2) {
      const t = nextNote, hi = P.energy > 0.7;
      if (L.includes('pad') && step % 16 === 0) { const root = sc[0] - 12 + [0, 5, -3, 7][(step / 16) % 4 | 0]; [0, 7, 12].forEach((iv) => tone(mtof(root + iv), t, spb * 16, hi ? 'sawtooth' : 'sine', hi ? 0.02 : 0.035, musicG, 1.2)); }
      if (L.includes('bass') && step % (hi ? 2 : 8) === 0) tone(mtof(sc[0] - 12 + (step % 16 > 11 ? 3 : 0)), t, spb * (hi ? 1.8 : 7), hi ? 'sawtooth' : 'triangle', hi ? 0.07 : 0.06);
      if (L.includes('perc')) { if (step % 4 === 0) noise(t, 0.12, hi ? 0.25 : 0.14, 140, 'lowpass', musicG); if (step % 8 === 4) noise(t, 0.1, hi ? 0.15 : 0.08, 2500, 'bandpass', musicG); if (!hi && step % 2 === 1 && Math.random() < 0.4) noise(t, 0.04, 0.04, 6000, 'highpass', musicG); }
      if (L.includes('mel') && Math.random() < (hi ? 0.35 : P.energy * 0.8 + 0.1)) { const n = sc[(Math.random() * sc.length) | 0]; if (hi) tone(mtof(n + 12), t, spb * 2, 'square', 0.025); else { tone(mtof(n), t, 2.2, 'triangle', 0.09); if (Math.random() < 0.3) tone(mtof(n + 12), t + spb, 1.6, 'sine', 0.05); } }
      if (L.includes('arp') && step % 2 === 0) tone(mtof(sc[[0, 2, 4, 6, 4, 2][(step / 2) % 6 | 0] % sc.length] + 12), t, spb * 1.6, 'sine', 0.03);
      if (L.includes('bell') && step % 8 === 0 && Math.random() < 0.6) { const n = sc[(Math.random() * sc.length) | 0] + 12; tone(mtof(n), t, 3, 'sine', 0.05, musicG, 0.005); tone(mtof(n) * 2.76, t, 1.2, 'sine', 0.015, musicG, 0.005); }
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
      case 'thunder': noise(t, 0.25, 0.5, 2600); noise(t + 0.05, 2.8, 0.55, 160, 'lowpass'); noise(t + 0.6, 2.2, 0.3, 90, 'lowpass'); break;
      case 'crackle': for (let i = 0; i < 6; i++) noise(t + i * 0.12, 0.05, 0.12, 4200); break;
      case 'discover': [587, 740, 880, 1175].forEach((f, i) => tone(f, t + i * 0.18, 1.4, 'sine', 0.06, S, 0.02)); break;
      case 'pin': tone(1320, t, 0.12, 'sine', 0.06, S); break;
      case 'fanfare': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, t + i * 0.13, 0.8, 'triangle', 0.09, S)); break;
    }
  };
  return A;
})();

export { audio };
