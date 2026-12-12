// All sound is synthesised: roars, growls, hits and a drum track.
(function (G) {
'use strict';
let ac, out, noise, drive, muted = false, next = 0, stepN = 0, bus;
const VOICE = { spino: 62, bary: 88, goliath: 46, venom: 150 };
function unlock() {
  if (!ac) {
    const K = window.AudioContext || window.webkitAudioContext; if (!K) return;
    ac = new K(); out = ac.createDynamicsCompressor(); const v = ac.createGain(); v.gain.value = .85; out.connect(v); v.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    drive = new Float32Array(1024); for (let i = 0; i < 1024; i++) drive[i] = Math.tanh((i / 512 - 1) * 4);
    bus = ac.createGain(); bus.gain.value = .3; bus.connect(out); setInterval(drums, 90);
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
}
const ok = () => ac && !muted && ac.state === 'running';
function env(t, dur, v, rise) { const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + dur); return g; }
function hiss(t, dur, f, q, v, type, dest) {
  const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = env(t, dur, v, .008);
  s.buffer = noise; s.loop = true; b.type = type || 'bandpass'; b.frequency.value = f; b.Q.value = q;
  s.connect(b); b.connect(g); g.connect(dest || out); s.start(t, Math.random()); s.stop(t + dur + .05); return b;
}
function thump(f, dur, v, dest, when) {
  const t = when || ac.currentTime, o = ac.createOscillator(), g = env(t, dur, v, .004);
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .35, t + dur); o.connect(g); g.connect(dest || out); o.start(t); o.stop(t + dur + .02);
}
// A rough throat: detuned saws, a fast wobble, distortion and moving formants.
function voice(sp, dur, vol, low) {
  if (!ok()) return;
  const t = ac.currentTime, f = VOICE[sp] * (low ? .72 : 1) * (.94 + Math.random() * .12), g = env(t, dur, vol, low ? dur * .3 : .09);
  const sh = ac.createWaveShaper(), am = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
  sh.curve = drive; am.gain.value = .6; lfo.type = 'sawtooth'; lfo.frequency.value = low ? 21 : 33; lg.gain.value = low ? .6 : .4;
  lfo.connect(lg); lg.connect(am.gain); lfo.start(t); lfo.stop(t + dur);
  for (const d of [1, 1.012, 1.49]) {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * d * .85, t);
    o.frequency.linearRampToValueAtTime(f * d * (low ? 1.05 : 1.5), t + dur * .25); o.frequency.exponentialRampToValueAtTime(f * d * .6, t + dur);
    o.connect(am); o.start(t); o.stop(t + dur);
  }
  const n = ac.createBufferSource(), ng = ac.createGain(); n.buffer = noise; n.loop = true; ng.gain.value = low ? .35 : .75; n.connect(ng); ng.connect(am); n.start(t); n.stop(t + dur);
  am.connect(sh);
  for (const [k, q, v] of [[6, 1.6, 1], [13, 2.5, .6], [2, 1, .9]]) {
    const b = ac.createBiquadFilter(), bg = ac.createGain(); b.type = 'bandpass'; b.Q.value = q; bg.gain.value = v;
    b.frequency.setValueAtTime(f * k * .6, t); b.frequency.linearRampToValueAtTime(f * k * (low ? .8 : 1.35), t + dur * .3); b.frequency.linearRampToValueAtTime(f * k * .5, t + dur);
    sh.connect(b); b.connect(bg); bg.connect(g);
  }
  g.connect(out);
}
const S = {
  roar: sp => voice(sp, 1.35, .55), growl: sp => voice(sp, 1.2, .2, true), yelp: sp => voice(sp, .28, .22),
  swing() { if (ok()) hiss(ac.currentTime, .2, 500, 1.2, .25).frequency.linearRampToValueAtTime(2200, ac.currentTime + .13); },
  hit(a) { if (!ok()) return; const t = ac.currentTime; thump(a === 'claw' ? 190 : 120, .22, .7); hiss(t, a === 'claw' ? .1 : .16, a === 'bite' ? 1500 : 800, .8, .5); if (a === 'bite') hiss(t + .03, .05, 3000, 2, .5); },
  boom() { if (!ok()) return; thump(95, .9, 1); hiss(ac.currentTime, .8, 220, .6, .8, 'lowpass'); },
  splash() { if (!ok()) return; S.boom(); hiss(ac.currentTime, 1, 1400, .4, .4); },
  tag() { if (ok()) [300, 420].forEach((f, i) => thump(f, .2, .3, out, ac.currentTime + i * .09)); },
  ui() { if (ok()) thump(260, .09, .25); },
  step(v) { if (ok()) thump(70, .12, v); },
};
function drums() {
  if (!ok() || document.hidden) { next = 0; return; }
  if (!next || next < ac.currentTime) next = ac.currentTime + .05;
  while (next < ac.currentTime + .25) {
    const s = stepN++ % 32, f = [110, 0, 0, 80, 0, 0, 110, 0, 0, 0, 80, 0, 110, 0, 150, 130][s % 16];
    if (f) thump(f, .32, f === 110 ? .9 : .6, bus, next);
    if (s % 2 === 0) hiss(next, .05, 6000, 1, s % 8 === 4 ? .22 : .08, 'highpass', bus);
    if (s === 28 || s > 29) thump(190, .16, .5, bus, next);
    if (s % 16 === 0) { const o = ac.createOscillator(), b = ac.createBiquadFilter(), g = env(next, 2.1, .22, .3); o.type = 'sawtooth'; o.frequency.value = s ? 49 : 55; b.type = 'lowpass'; b.frequency.value = 240; o.connect(b); b.connect(g); g.connect(bus); o.start(next); o.stop(next + 2.2); }
    next += 60 / 112 / 4;
  }
}
G.SND = Object.assign(S, { unlock, toggle() { muted = !muted; return !muted; } });
})(window);
