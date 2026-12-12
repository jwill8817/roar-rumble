// The fight itself: no drawing, no input devices. Runs on the host device only.
(function (G) {
'use strict';
const W = 1700, D = 150;                       // arena width and depth
const ATK = ['claw', 'bite', 'tail', 'roar', 'tag'];

// front = centre to snout. bars are the 1-5 ratings shown on the pick screen.
const SPECIES = {
  spino: { name: 'Spinosaurus', hp: 196, spd: 270, pow: 1.03, front: 195, special: 'Tidal Slam', bars: [4, 3, 4],
    blurb: 'River giant with a huge sail', cd: [.5, 1.05, 1.5, 5] },
  bary: { name: 'Baryonyx', hp: 182, spd: 310, pow: 1.02, front: 182, special: 'Hook Claw Fury', bars: [3, 4, 3],
    blurb: 'Giant thumb claws, quick hands', cd: [.34, .95, 1.5, 5] },
  goliath: { name: 'Goliath Rex', hp: 204, spd: 230, pow: 1.07, front: 190, special: 'Club Quake', bars: [5, 2, 5],
    blurb: 'Lab-made giant: horns, armor, club tail', cd: [.6, 1.1, 1.6, 5] },
  venom: { name: 'Venom Raptor', hp: 178, spd: 365, pow: 1.08, front: 160, special: 'Venom Pounce', bars: [2, 5, 3],
    blurb: 'Lab-made hunter: frill, crests, sickle claws', cd: [.36, .8, 1.25, 4.5] },
};
const MOVES = {
  claw: { dur: .4, a: .13, b: .24, range: 60, dmg: 6.5, kb: 130, stun: .24, poise: 9, lunge: 130 },
  bite: { dur: .62, a: .24, b: .37, range: 95, dmg: 13, kb: 230, stun: .36, poise: 16, lunge: 300 },
  tail: { dur: .7, a: .2, b: .48, range: 95, dmg: 10, kb: 560, stun: .42, poise: 22, lunge: 0, both: true },
  roar: { dur: 1.05, a: .28, b: .7, range: 340, dmg: 2, kb: 260, stun: .3, poise: 4, lunge: 0, zr: 120, scare: 3 },
};
const SPECIALS = {
  spino: { dur: 1.25, a: .5, b: .8, range: 430, dmg: 28, kb: 700, stun: .5, poise: 99, lunge: 0, zr: 130 },
  bary: { dur: 1.3, a: .2, b: 1.15, range: 110, dmg: 6.2, kb: 110, stun: .3, poise: 8, lunge: 190, zr: 90, multi: .17 },
  goliath: { dur: 1.25, a: .5, b: .75, range: 390, dmg: 27, kb: 600, stun: .5, poise: 99, lunge: 0, zr: 150, both: true },
  venom: { dur: .95, a: .3, b: .68, range: 60, dmg: 27, kb: 420, stun: .5, poise: 99, lunge: 1500, zr: 80, both: true },
};
const DIFF = {
  easy: { think: .6, aggr: .4, dmg: .55, spd: .82 },
  normal: { think: .34, aggr: .68, dmg: .8, spd: .95 },
  hard: { think: .17, aggr: .92, dmg: 1.05, spd: 1 },
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const FREE = { idle: 1, taunt: 1 };
const benchX = team => team ? W - 50 : 50;

function newMatch(cfg) {
  const m = { slots: cfg.slots.map(s => ({ sp: s.sp, ctl: s.ctl })), style: cfg.style, diff: cfg.diff, arena: cfg.arena,
    phase: 'intro', t: 0, stop: 0, winner: -1, ev: [], inp: {}, tagCd: [0, 0], lead: [0, 2], f: [] };
  m.slots.forEach((s, i) => {
    const team = i >> 1, second = i & 1, S = SPECIES[s.sp], bench = m.style === 'tag' && second;
    m.f.push({ id: i, team, sp: s.sp, x: team ? W - (bench ? 50 : second ? 330 : 520) : (bench ? 50 : second ? 330 : 520),
      z: bench ? 4 : m.style === 'brawl' ? (second ? 25 : 115) : 75, vx: 0, vz: 0, kx: 0, face: team ? -1 : 1,
      hp: S.hp, max: S.hp, rage: 0, act: 'idle', at: 0, dur: 0, cd: [0, 0, 0, 0], role: bench ? 'bench' : 'active',
      inv: 0, scared: 0, poise: 0, quiet: i * .5, nextGrowl: rnd(1.5, 3), hit: {}, buf: null, bufT: 0, ai: { x: 0, y: 0, t: 0, mode: 'go' }, tx: 0, tz: 0 });
  });
  return m;
}
const meet = (a, b) => (SPECIES[a.sp].front + SPECIES[b.sp].front) * .74;
const mate = (m, f) => m.f[f.id ^ 1];
const alive = f => f.act !== 'ko';
function foes(m, f) { return m.f.filter(e => e.team !== f.team && e.role === 'active' && alive(e)); }
function nearest(m, f) {
  let best = null, bd = 1e9;
  for (const e of foes(m, f)) { const d = Math.abs(e.x - f.x) + Math.abs(e.z - f.z) * 1.5; if (d < bd) { bd = d; best = e; } }
  return best;
}
// Who is steering this dino right now: a player seat id or 'cpu'.
function pilot(m, f) {
  const c = m.slots[f.id].ctl;
  if (c !== 'cpu' && m.style === 'brawl' && m.slots[f.id ^ 1].ctl === c && m.lead[f.team] !== f.id && alive(mate(m, f))) return 'cpu';
  return c;
}
function ev(m, k, f, o) { m.ev.push(Object.assign({ k, id: f ? f.id : -1, x: f ? Math.round(f.x) : 0, z: f ? Math.round(f.z) : 0 }, o)); }
function setAct(f, act, dur) { f.act = act; f.at = 0; f.dur = dur; f.hit = {}; }

function tryTag(m, team) {
  const a = m.f.find(f => f.team === team && f.role === 'active' && alive(f));
  if (!a) return false;
  const b = mate(m, a);
  if (m.style !== 'tag' || !alive(b) || b.role !== 'bench' || m.tagCd[team] > 0 || a.act === 'down' || a.act === 'hurt') return false;
  a.role = 'leaving'; setAct(a, 'leave', .85); a.tx = benchX(team); a.tz = 4;
  enter(m, b, a.x);
  m.tagCd[team] = 5; ev(m, 'tag', b);
  return true;
}
function enter(m, b, x) {
  b.role = 'active'; setAct(b, 'enter', .6); b.inv = .9; b.tz = 75; b.quiet = 0;
  b.tx = clamp(x, 220, W - 220);
}
function startMove(m, f, i) {
  const full = i === 3 && f.rage >= 100, name = full ? 'special' : ATK[i], e = nearest(m, f);
  if (!full && f.cd[i] > 0) return false;
  if (e) f.face = e.x >= f.x ? 1 : -1;
  const mv = full ? SPECIALS[f.sp] : MOVES[name];
  setAct(f, name, mv.dur); f.quiet = 0;
  f.cd[i] = mv.dur + SPECIES[f.sp].cd[i] * .7;
  if (full) { f.rage = 0; f.inv = Math.max(f.inv, f.sp === 'venom' ? .95 : .5); }
  ev(m, full ? 'special' : name === 'roar' ? 'roar' : 'swing', f, { a: name });
  return true;
}
function strike(m, f, e, mv, name) {
  const cpu = pilot(m, f) === 'cpu';
  const dmg = mv.dmg * SPECIES[f.sp].pow * (f.scared > 0 ? .75 : 1) * (cpu ? DIFF[m.diff].dmg : 1) * rnd(.9, 1.1);
  e.hp = Math.max(0, e.hp - dmg); e.quiet = 0;
  const dir = mv.both ? (e.x >= f.x ? 1 : -1) : f.face;
  e.kx = dir * mv.kb * (e.sp === 'goliath' ? .75 : 1);
  f.rage = clamp(f.rage + (name === 'special' ? 0 : dmg * 1.25 + (name === 'roar' ? 6 : 0)), 0, 100);
  e.rage = clamp(e.rage + dmg * .8, 0, 100);
  if (mv.scare) e.scared = mv.scare;
  e.poise += mv.poise;
  if (name !== 'roar') m.stop = name === 'claw' ? .035 : name === 'special' ? .1 : .07;
  if (e.hp <= 0) { setAct(e, 'ko', 1e9); e.kx = dir * 420; m.stop = .18; ev(m, 'ko', e); }
  else if (e.poise >= 48) { setAct(e, 'down', 1.05); e.inv = 1.7; e.poise = 0; }
  else if (!(e.act === 'special')) setAct(e, 'hurt', mv.stun);
  ev(m, 'hit', e, { a: name, d: Math.max(1, Math.round(dmg)), by: f.id, dir });
}

function think(m, f, dt) {
  const a = f.ai, d = DIFF[m.diff], S = SPECIES[f.sp], e = nearest(m, f);
  a.t -= dt; a.press = null;
  if (!e) { a.x = a.y = 0; return a; }
  const dx = e.x - f.x, dz = e.z - f.z, ad = Math.abs(dx), close = meet(f, e) + 45;
  if (a.t <= 0) {
    a.t = d.think * rnd(.7, 1.4);
    const b = mate(m, f), r = Math.random();
    if (m.style === 'tag' && f.hp < f.max * .35 && b.hp > f.hp + 15 && m.tagCd[f.team] <= 0 && m.slots[f.id ^ 1].ctl === 'cpu' && r < .35) a.press = 4;
    else if (f.rage >= 100 && ad < (f.sp === 'bary' ? close : 400) && Math.abs(dz) < 70 && r < d.aggr) a.press = 3;
    else if (ad < close && Math.abs(dz) < 50) {
      if (r < d.aggr) {
        const pick = Math.random();
        const order = pick < .4 ? [0, 1, 2] : pick < .75 ? [1, 0, 2] : [2, 1, 0];
        a.press = order.find(i => f.cd[i] <= 0) ?? null;
        a.mode = 'go';
      } else a.mode = Math.random() < .5 ? 'back' : 'circle';
    } else if (ad < 430 && f.cd[3] <= 0 && Math.random() < .18) a.press = 3;
    else { const q = Math.random(); a.mode = q < .25 + d.aggr * .7 ? 'go' : q < .9 ? 'circle' : 'wait'; }
    if (a.mode === 'circle') a.cz = Math.random() < .5 ? -1 : 1;
    if (m.diff === 'hard' && e.act === 'bite' && e.at < .2 && ad < close + 30 && Math.random() < .5) a.mode = 'back';
  }
  const sx = Math.sign(dx);
  if (a.mode === 'go') { a.x = ad > close - 25 ? sx : 0; a.y = Math.abs(dz) > 18 ? Math.sign(dz) : 0; }
  else if (a.mode === 'back') { a.x = -sx; a.y = 0; }
  else if (a.mode === 'circle') { a.x = ad > 420 ? sx * .7 : ad < 260 ? -sx * .6 : 0; a.y = a.cz * .7; }
  else { a.x = a.y = 0; }
  return a;
}

function update(m, f, dt) {
  const S = SPECIES[f.sp];
  f.at += dt; f.inv = Math.max(0, f.inv - dt); f.scared = Math.max(0, f.scared - dt);
  f.poise = Math.max(0, f.poise - dt * 11); f.bufT -= dt;
  for (let i = 0; i < 4; i++) f.cd[i] = Math.max(0, f.cd[i] - dt);
  if (f.act === 'ko') { f.x = clamp(f.x + f.kx * dt, 60, W - 60); f.kx *= Math.exp(-5 * dt); f.vx = f.vz = 0; return; }
  f.quiet += dt;

  // Downtime: growl and posture at the other team.
  const growlOK = m.phase === 'fight' && FREE[f.act] && f.act !== 'taunt';
  if (growlOK && f.quiet > f.nextGrowl && Math.hypot(f.vx, f.vz) < 20) {
    setAct(f, 'taunt', 1.7); f.quiet = 0; f.nextGrowl = rnd(1.2, 3.2); ev(m, 'growl', f);
  }
  if (f.act === 'taunt' && f.role === 'active') f.rage = clamp(f.rage + dt * 4, 0, 100);

  if (f.role === 'bench') {
    f.vx = f.vz = 0; f.face = f.team ? -1 : 1;
    if (m.phase === 'fight') f.hp = Math.min(f.max, f.hp + dt * .5);
    if (f.act !== 'idle' && f.at >= f.dur) setAct(f, 'idle', 0);
    return;
  }
  if (f.act === 'enter' || f.act === 'leave') {
    const left = Math.max(dt, f.dur - f.at);
    f.vx = (f.tx - f.x) / left; f.vz = (f.tz - f.z) / left;
    f.x += f.vx * Math.min(dt, left); f.z += f.vz * Math.min(dt, left); f.face = f.vx >= 0 ? 1 : -1;
    if (f.at >= f.dur) {
      if (f.act === 'leave') { f.role = 'bench'; f.face = f.team ? -1 : 1; f.quiet = 0; }
      else {
        ev(m, 'stomp', f);
        for (const e of foes(m, f)) if (Math.abs(e.x - f.x) < 260 && e.inv <= 0) strike(m, f, e, { dmg: 5, kb: 420, stun: .35, poise: 10, both: true }, 'stomp');
      }
      setAct(f, 'idle', 0); f.vx = f.vz = 0;
    }
    return;
  }

  let ix = 0, iy = 0;
  if (m.phase === 'fight') {
    const who = pilot(m, f); let press = null;
    if (who === 'cpu') { const a = think(m, f, dt); ix = a.x; iy = a.y; press = a.press; }
    else { const inp = m.inp[who]; if (inp) { ix = inp.x; iy = inp.y; if (inp.q.length) press = inp.q.shift(); } }
    if (press === 4) {
      if (m.style === 'tag') tryTag(m, f.team);
      else if (who !== 'cpu' && m.slots[f.id ^ 1].ctl === who && alive(mate(m, f))) { m.lead[f.team] = f.id ^ 1; ev(m, 'swap', mate(m, f)); }
    } else if (press != null) { f.buf = press; f.bufT = .28; }
  }
  const n = Math.hypot(ix, iy); if (n > 1) { ix /= n; iy /= n; }
  if (f.buf != null && f.bufT > 0 && (FREE[f.act] || (f.act === 'claw' && f.at > .26))) { if (startMove(m, f, f.buf)) f.buf = null; }

  const cpuS = pilot(m, f) === 'cpu' ? DIFF[m.diff].spd : 1;
  const sp = S.spd * cpuS * (f.scared > 0 ? .72 : 1);
  let wx = 0, wz = 0;
  if (FREE[f.act]) {
    wx = ix * sp; wz = iy * sp * .62;
    if (f.act === 'taunt' && n > .2) setAct(f, 'idle', 0);
    if (f.act === 'taunt' && f.at >= f.dur) setAct(f, 'idle', 0);
    const e = nearest(m, f);
    if (e && Math.abs(e.x - f.x) < 620) f.face = e.x >= f.x ? 1 : -1; else if (Math.abs(ix) > .2) f.face = Math.sign(ix);
  } else if (MOVES[f.act] || f.act === 'special') {
    const mv = f.act === 'special' ? SPECIALS[f.sp] : MOVES[f.act], e = nearest(m, f);
    if (f.at >= mv.a * .6 && f.at <= mv.b) {
      wx = f.face * mv.lunge;
      // Stop at the target instead of running through it, except for the dash.
      if (e && mv.lunge < 1000 && Math.abs(e.x - f.x) < meet(f, e) + 10) wx *= .15;
    }
    if (f.act === 'tail') wx = ix * sp * .5;
    if (e && Math.abs(e.x - f.x) < 420) wz = clamp((e.z - f.z) * 6, -150, 150);
    if (f.at >= mv.a && f.at <= mv.b) {
      const key = mv.multi ? Math.floor((f.at - mv.a) / mv.multi) : 0;
      for (const t of foes(m, f)) {
        const tag = t.id + ':' + key; if (f.hit[tag] || t.inv > 0) continue;
        const dx = (t.x - f.x) * f.face;
        if (Math.abs(t.z - f.z) < (mv.zr || 58) && dx < meet(f, t) + mv.range && dx > (mv.both ? -(meet(f, t) + mv.range) : -40)) {
          f.hit[tag] = 1; strike(m, f, t, mv, f.act);
        }
      }
    }
    if (f.at >= f.dur) setAct(f, 'idle', 0);
  } else if (f.act === 'hurt' || f.act === 'down') { if (f.at >= f.dur) setAct(f, 'idle', 0); }
  else if (f.act === 'win') { if (f.at >= f.dur) { setAct(f, 'win', 1.9); ev(m, 'roar', f, { a: 'win' }); } }

  const k = 1 - Math.exp(-(f.act === 'special' || f.act === 'bite' ? 22 : 12) * dt);
  f.vx += (wx - f.vx) * k; f.vz += (wz - f.vz) * k;
  f.kx *= Math.exp(-6 * dt);
  f.x = clamp(f.x + (f.vx + f.kx) * dt, 90, W - 90);
  f.z = clamp(f.z + f.vz * dt, 0, D);
}

function step(m, dt) {
  m.t += dt;
  if (m.stop > 0) { m.stop -= dt; return; }
  if (m.phase === 'intro') {
    for (const f of m.f) {
      const when = .35 + f.team * .75 + (f.id & 1) * .25;
      if (m.t > when && !f.did) { f.did = 1; setAct(f, 'roar', 1.2); ev(m, 'roar', f, { a: 'intro' }); }
    }
    if (m.t > 2.9) { m.phase = 'fight'; for (const f of m.f) { setAct(f, 'idle', 0); f.quiet = 0; } ev(m, 'fight', null); }
  }
  m.tagCd[0] = Math.max(0, m.tagCd[0] - dt); m.tagCd[1] = Math.max(0, m.tagCd[1] - dt);

  // A resting partner's own player can call for the tag or cheer with a roar.
  if (m.phase === 'fight' && m.style === 'tag') for (const f of m.f) {
    if (f.role !== 'bench' || !alive(f)) continue;
    const c = m.slots[f.id].ctl, inp = m.inp[c];
    if (c === 'cpu' || !inp || m.slots[f.id ^ 1].ctl === c || !inp.q.length) continue;
    const p = inp.q.shift();
    if (p === 4) tryTag(m, f.team);
    else if (f.cd[3] <= 0) {
      setAct(f, 'roar', 1.05); f.cd[3] = 6; f.quiet = 0;
      const b = mate(m, f); b.rage = clamp(b.rage + 10, 0, 100); ev(m, 'roar', f, { a: 'cheer' });
    }
  }
  for (const f of m.f) if (m.phase !== 'intro') update(m, f, dt); else f.at += dt;

  // Keep bodies from standing inside each other.
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const a = m.f[i], b = m.f[j];
    if (a.role !== 'active' || b.role !== 'active' || !alive(a) || !alive(b)) continue;
    if (a.act === 'enter' || b.act === 'enter' || (a.act === 'special' && a.sp === 'venom') || (b.act === 'special' && b.sp === 'venom')) continue;
    const dz = Math.abs(a.z - b.z); if (dz > 42) continue;
    const min = (SPECIES[a.sp].front + SPECIES[b.sp].front) * (a.team === b.team ? .45 : .74);
    const dx = b.x - a.x, o = min - Math.abs(dx);
    if (o > 0) { const s = dx >= 0 ? 1 : -1, p = Math.min(o / 2, 320 * dt); a.x = clamp(a.x - s * p, 90, W - 90); b.x = clamp(b.x + s * p, 90, W - 90); }
  }

  for (let team = 0; team < 2 && m.phase === 'fight'; team++) {
    const pair = m.f.filter(f => f.team === team);
    if (pair.every(f => !alive(f))) {
      m.phase = 'over'; m.winner = 1 - team; m.t = 0;
      for (const f of m.f) if (f.team !== team && alive(f)) setAct(f, 'win', .9);
      ev(m, 'over', null, { w: m.winner });
      break;
    }
    const ko = pair.find(f => !alive(f) && f.role === 'active');
    if (ko && ko.at > 1.3) {
      ko.role = 'out'; const b = mate(m, ko);
      if (m.style === 'tag' && alive(b)) { enter(m, b, ko.x); ev(m, 'tag', b); }
      else if (m.slots[b.id].ctl === m.slots[ko.id].ctl) m.lead[team] = b.id;
    }
  }
}

function press(m, seat, x, y, list) {
  const i = m.inp[seat] || (m.inp[seat] = { x: 0, y: 0, q: [] });
  i.x = clamp(+x || 0, -1, 1); i.y = clamp(+y || 0, -1, 1);
  if (Array.isArray(list)) for (const b of list) if (b >= 0 && b <= 4 && i.q.length < 3) i.q.push(b | 0);
}
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
function snapshot(m) {
  return { phase: m.phase, mt: r2(m.t), winner: m.winner, lead: m.lead, tagCd: m.tagCd.map(r1), frozen: m.stop > 0,
    ctl: m.slots.map(s => s.ctl),
    f: m.f.map(f => ({ id: f.id, team: f.team, sp: f.sp, x: r1(f.x), z: r1(f.z), vx: Math.round(f.vx), vz: Math.round(f.vz), face: f.face, hp: r1(f.hp), max: f.max,
      rage: Math.round(f.rage), act: f.act, at: r2(f.at), dur: r2(Math.min(f.dur, 99)), cd: f.cd.map(r2), role: f.role, scared: f.scared > 0 ? 1 : 0, inv: f.inv > 0 ? 1 : 0, ai: pilot(m, f) === 'cpu' ? 1 : 0 })) };
}
G.SIM = { W, D, ATK, SPECIES, MOVES, SPECIALS, DIFF, newMatch, step, press, snapshot, pilot };
})(typeof window !== 'undefined' ? window : globalThis);
