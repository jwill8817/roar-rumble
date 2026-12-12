// Screens, input, networking and the render loop.
{
'use strict';
const $ = id => document.getElementById(id), { SPECIES } = SIM, { clamp, mix, TAU } = ART;
const esc = s => String(s).replace(/[&<>"']/g, m => '&#' + m.charCodeAt(0) + ';');
const SP = Object.keys(SPECIES), TEAM = ['Orange', 'Blue'], TCOL = ['#ff7a1c', '#1c9be6'];
const ICON = [
  '<path d="M5 3c2 6 2 12-1 18M12 2c2 7 2 13-1 20M19 3c2 6 2 12-1 18"/>',
  '<path d="M2 5c6 4 14 4 20 0l-3 7-3-4-4 5-4-5-3 4zM4 20l3-4 3 4 2-4 2 4 3-4 3 4"/>',
  '<path d="M3 19c10 2 17-3 15-9-1-4-7-4-7 0 0 3 5 4 10-2M18 3l3 5-6 1"/>',
  '<path d="M3 9v6l5 1 5 4V4L8 8zM16 9c1.5 2 1.5 4 0 6M19 6c3 4 3 8 0 12"/>',
  '<path d="M4 8h14l-4-5M20 16H6l4 5"/>'];
const BNAME = ['Claw', 'Bite', 'Tail', 'Roar', 'Tag'];
const K1 = { KeyF: 0, KeyG: 1, KeyH: 2, KeyT: 3, KeyR: 4 }, K2 = { KeyJ: 0, KeyK: 1, KeyL: 2, KeyI: 3, KeyU: 4, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad5: 3, Numpad0: 4 };
const M1 = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] }, M2 = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

let screen = 'title', L, M = null, V = null, demo = true, paused = false, acc = 0, time = 0;
let net = null, pend = [], lastSend = 0, touchOn = matchMedia('(pointer:coarse)').matches, urls = null;
const orphans = [];

// ---------- Lobby: which dino is in each slot and who steers it ----------
const devName = () => /iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Tablet' : 'Computer';
const isClient = () => net && net.role === 'join';
const mySeats = () => isClient() ? [`r${net.id}a`, `r${net.id}b`] : ['h1', 'h2'];
function newLobby(two) {
  const keep = L || { style: 'tag', diff: 'easy', arena: 'jungle', slots: ['spino', 'goliath', 'bary', 'venom'].map(sp => ({ sp })) };
  return { style: keep.style, diff: keep.diff, arena: keep.arena, slots: keep.slots.map(s => ({ sp: s.sp, ctl: 'cpu' })), seats: [{ id: 'h1', dev: 0, name: devName() }].concat(two ? [{ id: 'h2', dev: 0, name: devName() }] : []) };
}
// "versus" deals players to alternate teams; "team" fills the orange team first.
function deal(mode) {
  const s = L.seats, t = [[], []];
  s.forEach((x, i) => t[mode === 'versus' ? i % 2 : i < 2 ? 0 : 1].push(x.id));
  L.slots.forEach((q, i) => { const g = t[i >> 1]; q.ctl = g.length ? g[(i & 1) % g.length] : 'cpu'; }); L.mode = mode;
}
function seatName(id) { const i = L.seats.findIndex(s => s.id === id); if (i < 0) return 'Computer plays'; const s = L.seats[i]; return `Player ${i + 1}` + (net ? ` (${s.name})` : ''); }

function act(o) { if (isClient()) tell(Object.assign({ t: 'lobby' }, o)); else apply(o, 0); }
function apply(o, dev) {
  const s = L.slots[o.i], own = (k, x) => Object.prototype.hasOwnProperty.call(k, x);
  if (o.a === 'sp' && s && own(SPECIES, o.v)) s.sp = o.v;
  else if (o.a === 'ctl' && s && (o.v === 'cpu' || L.seats.some(q => q.id === o.v))) { s.ctl = o.v; L.mode = ''; }
  else if (o.a === 'opt' && ((o.k === 'style' && /^(tag|brawl)$/.test(o.v)) || (o.k === 'diff' && own(SIM.DIFF, o.v)) || (o.k === 'arena' && own(ART.ARENAS, o.v)))) L[o.k] = o.v;
  else if (o.a === 'deal' && /^(versus|team)$/.test(o.v)) deal(o.v);
  else if (o.a === 'rand') for (const q of L.slots) q.sp = SP[Math.random() * SP.length | 0];
  else if (o.a === 'seat') {
    const mine = L.seats.filter(q => q.dev === dev);
    if (mine.length > 1) { L.seats = L.seats.filter(q => q !== mine[1]); L.slots.forEach(q => { if (q.ctl === mine[1].id) q.ctl = 'cpu'; }); }
    else if (mine.length && L.seats.length < 4) { L.seats.push({ id: dev ? `r${dev}b` : 'h2', dev, name: mine[0].name }); deal(L.mode || 'versus'); }
  } else if (o.a === 'start') { begin(); return; }
  else if (o.a === 'setup') { toSetup(); return; }
  if (screen === 'setup') drawSetup();
  tell({ t: 'lobby', L });
}

// ---------- Screens ----------
function show(name) {
  screen = name; $('title').hidden = name !== 'title'; $('setup').hidden = name !== 'setup';
  const play = name === 'play'; $('hud').hidden = $('top').hidden = !play; $('over').hidden = $('pause').hidden = true; $('big').textContent = '';
  $('touch').hidden = !(play && touchOn); $('help').hidden = !play || touchOn;
}
function toTitle() { if (net) { const n = net; net = null; n.ws.onclose = null; n.ws.close(); } M = null; V = null; paused = false; startDemo(); show('title'); }
function toSetup() { M = null; V = null; paused = false; show('setup'); drawSetup(); tell({ t: 'setup', L }); }
function message(t) { $('mtext').textContent = t; $('msg').hidden = false; }

const cardCv = [];
function drawSetup() {
  const opt = (label, k, list) => `<div class="opt"><b>${label}</b>${list.map(([v, n]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${L[k] === v}">${n}</button>`).join('')}</div>`;
  $('cards').innerHTML = L.slots.map((s, i) => { const S = SPECIES[s.sp]; return (i === 2 ? '<div class="vs">VS</div>' : '') + `<div class="card t${i >> 1}"><canvas width="390" height="270"></canvas><div class="in">
    <div class="pick"><button data-i="${i}" data-d="-1" aria-label="Previous dino">&lt;</button><h3>${S.name}</h3><button data-i="${i}" data-d="1" aria-label="Next dino">&gt;</button></div><p>${S.blurb}</p>
    <div class="st">${['Tough', 'Fast', 'Strong'].map((n, k) => `<span>${n}</span><i style="--v:${S.bars[k] * 20}%"></i>`).join('')}</div>
    <button class="who" data-who="${i}">${esc(seatName(s.ctl))}</button></div></div>`; }).join('');
  [...$('cards').querySelectorAll('canvas')].forEach((c, i) => cardCv[i] = c);
  $('opts').innerHTML = opt('Style', 'style', [['tag', 'Tag team'], ['brawl', 'All 4 fight']]) + opt('Computer', 'diff', [['easy', 'Easy'], ['normal', 'Medium'], ['hard', 'Hard']]) + opt('Place', 'arena', [['jungle', 'Jungle'], ['volcano', 'Volcano'], ['night', 'Canyon']])
    + (L.seats.length > 1 ? `<div class="opt"><b>Players</b><button data-deal="versus" aria-pressed="${L.mode === 'versus'}">Battle each other</button><button data-deal="team" aria-pressed="${L.mode === 'team'}">Team up</button></div>` : '')
    + (net ? `<div class="opt"><button data-seat="1">${L.seats.filter(s => s.id === mySeats()[0] || s.id === mySeats()[1]).length > 1 ? 'Remove 2nd player here' : 'Add 2nd player on this device'}</button></div>` : '');
  const n = $('net'); n.hidden = !net;
  if (net) {
    const joined = L.seats.some(s => s.dev); n.innerHTML = '';
    if (isClient()) n.textContent = `Connected. You are ${seatName(mySeats()[0])}. Tap the arrows to pick your dinos.`;
    else if (joined) n.textContent = 'The other device is connected. Pick your dinos and press Fight!';
    else {
      const u = !net.code && urls && urls[0]; const d = document.createElement('div');
      d.innerHTML = net.code ? `Room code<b>${esc(net.code)}</b>Your friend opens this same page, taps "Play online" and types the code.` : u ? `Waiting for the other device. On the same Wi-Fi, scan this or open<b>${esc(u)}</b>then tap "Two devices".` : 'No Wi-Fi network was found on this computer.';
      if (u) { const c = qr(u); if (c) n.append(c); } n.append(d);
    }
  }
}
$('setup').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; SND.unlock(); SND.ui(); const d = b.dataset;
  if (d.d) { const i = +d.i; act({ a: 'sp', i, v: SP[(SP.indexOf(L.slots[i].sp) + +d.d + SP.length) % SP.length] }); }
  else if (d.who) { const i = +d.who, all = ['cpu', ...L.seats.map(s => s.id)]; act({ a: 'ctl', i, v: all[(all.indexOf(L.slots[i].ctl) + 1) % all.length] }); }
  else if (d.k) act({ a: 'opt', k: d.k, v: d.v });
  else if (d.deal) act({ a: 'deal', v: d.deal });
  else if (d.seat) act({ a: 'seat' });
  else if (b.id === 'bback') toTitle(); else if (b.id === 'brand') act({ a: 'rand' }); else if (b.id === 'start') act({ a: 'start' });
});
$('title').addEventListener('click', e => {
  const b = e.target.closest('[data-mode]'); if (!b) return; SND.unlock(); SND.roar('spino'); const m = b.dataset.mode;
  if (m === 'net') { connect(); return; }
  if (m === 'online') { $('rerr').textContent = ''; $('room').hidden = false; return; }
  L = newLobby(m !== 'solo'); deal(m === 'versus' ? 'versus' : 'team'); toSetup();
});
$('bhow').onclick = $('bhow2').onclick = () => { SND.unlock(); $('how').hidden = false; }; $('bhowx').onclick = () => $('how').hidden = true; $('bmsg').onclick = () => $('msg').hidden = true;
$('bagain').onclick = () => act({ a: 'start' }); $('bchange').onclick = $('bchange2').onclick = () => act({ a: 'setup' }); $('bquit').onclick = $('bquit2').onclick = toTitle;
$('bsnd').onclick = () => $('bsnd').textContent = SND.toggle() ? 'Sound on' : 'Sound off';
function pause(on, quiet) { if (screen !== 'play' || (V && V.phase === 'over')) return; paused = on; $('pause').hidden = !on; if (!quiet) tell({ t: 'pause', on }); }
$('bpause').onclick = () => pause(true); $('bresume').onclick = () => pause(false);
document.addEventListener('visibilitychange', () => { if (document.hidden && !isClient()) pause(true); });

// ---------- Starting a match ----------
function begin() { M = SIM.newMatch(L); demo = false; enterMatch(); V = SIM.snapshot(M); tell({ t: 'start', L }); }
function enterMatch() { V = null; paused = false; resetView(); buildHud(); show('play'); buildTouch(); SND.unlock(); }
function startDemo() { demo = true; const p = SP.slice().sort(() => Math.random() - .5); M = SIM.newMatch({ slots: p.map(sp => ({ sp, ctl: 'cpu' })), style: 'brawl', diff: 'easy', arena: ['jungle', 'volcano', 'night'][Math.random() * 3 | 0] }); M.phase = 'fight'; V = SIM.snapshot(M); resetView(); }

// ---------- Network ----------
function tell(o) { if (net && net.ws.readyState === 1) net.ws.send(JSON.stringify(o)); }
fetch('info').then(r => r.ok ? r.json() : null).then(j => { urls = j && Array.isArray(j.urls) ? j.urls : null; }).catch(() => {}).then(() => {
  if (urls || !/^http/.test(location.protocol)) return;
  menuButton('net', false);                       // not the home server, so this is a website
  if (!window.claude && !/claude/.test(location.hostname)) { direct = true; menuButton('online', true); }
});
function menuButton(mode, on) { const m = document.querySelector('.menu'); m.querySelector(`[data-mode=${mode}]`).hidden = !on; m.style.setProperty('--n', m.querySelectorAll('button:not([hidden])').length); }
let online = null, direct = false;         // Claude page rooms, or browser-to-browser on its own website
const codeLen = () => direct ? 6 : 4;
if (window.claude && window.claude.use) window.claude.use('room').then(r => { online = r; if (r) menuButton('online', true); }).catch(() => {});
async function goOnline(code, host) {
  const err = t => { $('rerr').textContent = t; $('rmake').disabled = $('rjoin').disabled = false; };
  $('rmake').disabled = $('rjoin').disabled = true; $('rerr').textContent = host ? 'Making a room...' : 'Looking for that room...';
  let sock = null; const early = [];
  const got = m => {
    if (!sock) { early.push(m); return; }
    if (m.t === 'welcome') { err(''); $('room').hidden = true; net = { ws: sock, id: m.id, role: m.role, code }; if (host) { L = newLobby(); deal('versus'); toSetup(); } }
    else if (m.t === 'nohost' && m.never) err('No one is in that room. Check the code and try again.');
    else if (net && net.ws === sock) onNet(m);
  };
  try {
    const open = direct ? DIRECT.open : ONLINE.open.bind(null, online);
    sock = await open(code, host, devName(), got, () => { if (net && net.ws === sock) { toTitle(); message('The online connection was lost.'); } else err('Could not connect. Try again.'); });
    roomSock = sock; early.forEach(got);
  } catch (e) { err(e && e.type === 'peer-unavailable' ? 'No one is in that room. Check the code and try again.' : e && e.code === 'not_permitted' ? 'Online play is not available for this account.' : 'Could not connect. Try again.'); }
}
let roomSock = null;
$('rmake').onclick = () => { SND.unlock(); goOnline(ONLINE.makeCode(codeLen()), true); };
$('rjoin').onclick = () => { SND.unlock(); const c = $('rcode').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length !== codeLen()) $('rerr').textContent = `The code is ${codeLen()} letters.`; else goOnline(c, false); };
$('rcode').onkeydown = e => { if (e.key === 'Enter') $('rjoin').click(); };
$('rback').onclick = () => { if (roomSock && !net) roomSock.close(); $('rmake').disabled = $('rjoin').disabled = false; $('room').hidden = true; };
function connect(want) {
  if (!urls) { message('To link a computer with a phone or iPad, start the game on the computer with "Play Dino Battle". Then open the address it shows on the phone or iPad. Both need to be on the same Wi-Fi.'); return; }
  const ws = new WebSocket(`ws://${location.host}/ws`); let up = false;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name: devName(), want }));
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'welcome') { up = true; net = { ws, id: m.id, role: m.role }; if (m.role === 'host') { L = newLobby(); deal('versus'); toSetup(); } } else onNet(m); };
  ws.onclose = () => {
    if (!up && !want) { message('Could not reach the game on the computer. Is the "Play Dino Battle" window still open?'); return; }
    const was = net && net.role; net = null;
    if (was === 'join' || want) { $('big').textContent = 'Reconnecting'; ws.tries = 0; setTimeout(() => connect('join'), 1500); }
    else if (was === 'host') { for (const s of L.seats.filter(q => q.dev)) drop(s.dev); if (screen === 'setup') drawSetup(); message('The connection to the other device was lost.'); }
  };
}
function drop(dev) {
  const gone = L.seats.filter(s => s.dev === dev).map(s => s.id); L.seats = L.seats.filter(s => s.dev !== dev);
  L.slots.forEach((s, i) => { if (gone.includes(s.ctl)) { s.ctl = 'cpu'; if (M && !demo) { M.slots[i].ctl = 'cpu'; if (!orphans.includes(i)) orphans.push(i); } } });
}
function onNet(m) {
  if (m.t === 'nohost' || m.t === 'hostleft') { toTitle(); message('The other device left the game.'); return; }
  if (net && net.role === 'host') {
    if (m.t === 'peer' && m.ev === 'join') {
      if (L.seats.length >= 4) return;
      L.seats.push({ id: `r${m.id}a`, dev: m.id, name: String(m.name).slice(0, 20) });
      if (screen === 'play') { for (const i of orphans) L.slots[i].ctl = M.slots[i].ctl = `r${m.id}a`; orphans.length = 0; tell({ t: 'start', L, to: m.id }); }
      else { deal(L.mode || 'versus'); tell({ t: 'setup', L }); drawSetup(); }
    } else if (m.t === 'peer') { drop(m.id); tell({ t: 'lobby', L }); if (screen === 'setup') drawSetup(); }
    else if (m.t === 'in' && M && !demo && (m.seat === `r${m.from}a` || m.seat === `r${m.from}b`)) SIM.press(M, m.seat, m.x, m.y, m.p);
    else if (m.t === 'lobby') apply(m, m.from);
    else if (m.t === 'pause') pause(!!m.on);
  } else if (net) {
    if (m.L) L = m.L;
    if (m.t === 'setup') { M = null; V = null; paused = false; show('setup'); drawSetup(); }
    else if (m.t === 'lobby') { if (screen === 'setup') drawSetup(); }
    else if (m.t === 'start') { M = null; demo = false; enterMatch(); }
    else if (m.t === 's' && screen === 'play') { V = m.s; for (const e of m.ev || []) onEvent(e); }
    else if (m.t === 'pause') pause(!!m.on, true);
  }
}
// Small QR code (version 2, low error correction, up to 32 characters).
function qr(text) {
  const by = [...new TextEncoder().encode(text)]; if (by.length > 32) return null;
  let bits = '0100' + by.length.toString(2).padStart(8, '0') + by.map(b => b.toString(2).padStart(8, '0')).join('') + '0000'; bits = bits.slice(0, 272); while (bits.length % 8) bits += '0';
  const d = bits.match(/.{8}/g).map(b => parseInt(b, 2)); for (let i = 0; d.length < 34; i++) d.push(i % 2 ? 17 : 236);
  const ex = [], lg = []; for (let i = 0, x = 1; i < 255; i++) { ex[i] = x; lg[x] = i; x <<= 1; if (x > 255) x ^= 285; } const mul = (a, b) => a && b ? ex[(lg[a] + lg[b]) % 255] : 0;
  let gen = [1]; for (let i = 0; i < 10; i++) { const g = Array(gen.length + 1).fill(0); gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, ex[i]); }); gen = g; }
  const rem = d.concat(Array(10).fill(0)); for (let i = 0; i < 34; i++) { const f = rem[i]; gen.forEach((c, j) => rem[i + j] ^= mul(c, f)); }
  const all = d.concat(rem.slice(34)).map(b => b.toString(2).padStart(8, '0')).join(''), N = 25, g = Array.from({ length: N }, () => Array(N).fill(null));
  const ring = (r, c, n) => { for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) if (g[r + y] && r + y >= 0 && c + x >= 0 && c + x < N) { const m = Math.max(Math.abs(x), Math.abs(y)); g[r + y][c + x] = n === 4 ? +(m < 2 || m === 3) : +(m !== 1); } };
  ring(3, 3, 4); ring(3, 21, 4); ring(21, 3, 4); ring(18, 18, 2);
  for (let i = 8; i < 17; i++) g[6][i] = g[i][6] = +(i % 2 === 0); g[17][8] = 1;
  const F = [...'111011111000100'].map(Number);
  F.forEach((b, i) => { if (i < 6) g[8][i] = b; else if (i === 6) g[8][7] = b; else if (i === 7) g[8][8] = b; else if (i === 8) g[7][8] = b; else g[14 - i][8] = b; if (i < 7) g[24 - i][8] = b; else g[8][10 + i] = b; });
  let k = 0, up = true; for (let c = 24; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = up ? 24 - i : i; for (const x of [c, c - 1]) if (g[r][x] === null) g[r][x] = +(all[k++] || 0) ^ +((r + x) % 2 === 0); } up = !up; }
  const cv = document.createElement('canvas'); cv.width = cv.height = 99; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 99, 99); c.fillStyle = '#000'; g.forEach((row, r) => row.forEach((b, x) => b && c.fillRect((x + 4) * 3, (r + 4) * 3, 3, 3))); return cv;
}

// ---------- Input ----------
const keys = new Set(), queued = [[], []], pads = [{ x: 0, y: 0 }, { x: 0, y: 0 }], gpWas = {}; let sent = {};
const live = () => V ? mySeats().filter(s => V.ctl.includes(s)) : [];
addEventListener('keydown', e => {
  if (e.code === 'Escape' && screen === 'play') { pause(!paused); return; }
  if (screen !== 'play' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code in M2 || e.code in M1 || e.code === 'Space') e.preventDefault(); if (e.repeat) return; keys.add(e.code); SND.unlock();
  if (e.code in K1) queued[0].push(K1[e.code]); else if (e.code in K2) queued[live().length > 1 ? 1 : 0].push(K2[e.code]);
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
for (const n of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(n, e => e.preventDefault());
addEventListener('touchstart', () => { if (!touchOn) { touchOn = true; if (screen === 'play') { $('touch').hidden = false; $('help').hidden = true; buildTouch(); } } }, { passive: true });
let tbs = [];
function buildTouch() {
  const seats = mySeats().filter(s => L.slots.some(q => q.ctl === s)), n = Math.max(1, seats.length), T = $('touch'); T.className = n > 1 ? 'dual' : ''; T.innerHTML = ''; tbs = []; keys.clear();
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div'); p.className = 'pad'; pads[i] = { x: 0, y: 0 };
    p.innerHTML = '<div class="stick"><u></u></div><div class="btns">' + BNAME.map((b, k) => `<button class="tb b${k}"><svg viewBox="0 0 24 24">${ICON[k]}</svg>${b}</button>`).join('') + '</div>'; T.append(p);
    const st = p.firstChild, u = st.firstChild; let id = null;
    const mv = e => { const r = u.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } pads[i] = l < .18 ? { x: 0, y: 0 } : { x, y }; u.style.setProperty('--x', x * R * .6 + 'px'); u.style.setProperty('--y', y * R * .6 + 'px'); };
    const end = e => { if (e.pointerId !== id) return; id = null; pads[i] = { x: 0, y: 0 }; u.style.setProperty('--x', '0px'); u.style.setProperty('--y', '0px'); };
    st.onpointerdown = e => { id = e.pointerId; st.setPointerCapture(id); mv(e); SND.unlock(); }; st.onpointermove = e => { if (e.pointerId === id) mv(e); }; st.onpointerup = st.onpointercancel = end;
    const bs = [...p.querySelectorAll('.tb')]; bs.forEach((b, k) => b.onpointerdown = e => { e.preventDefault(); queued[i].push(k); SND.unlock(); }); tbs.push(bs);
  }
  const two = n > 1; $('help').innerHTML = (two ? 'Player 1' : 'Move') + '<kbd>W A S D</kbd>' + ['F', 'G', 'H', 'T', 'R'].map((k, i) => `<kbd>${k}</kbd>${BNAME[i]}`).join('') + (two ? '<br>Player 2<kbd>Arrows</kbd>' + ['J', 'K', 'L', 'I', 'U'].map((k, i) => `<kbd>${k}</kbd>${BNAME[i]}`).join('') : '');
}
function readInput(now) {
  const seats = live(); if (!seats.length) { queued[0].length = queued[1].length = 0; return; }
  const ax = [pads[0], pads[1]].map(p => ({ x: p.x, y: p.y })); const add = (map, i) => { for (const k in map) if (keys.has(k)) { ax[i].x += map[k][0]; ax[i].y += map[k][1]; } };
  add(M1, 0); add(M2, seats.length > 1 ? 1 : 0);
  const gp = navigator.getGamepads ? navigator.getGamepads() : []; let gi = 0;
  for (const g of gp) { if (!g || !g.connected) continue; const s = Math.min(gi++, seats.length - 1); if (s > 1) break;
    const bt = i => g.buttons[i] && g.buttons[i].pressed, dz = v => Math.abs(v) > .25 ? v : 0; ax[s].x += dz(g.axes[0] || 0) + (bt(15) ? 1 : 0) - (bt(14) ? 1 : 0); ax[s].y += dz(g.axes[1] || 0) + (bt(13) ? 1 : 0) - (bt(12) ? 1 : 0);
    [[2, 0], [0, 1], [1, 2], [3, 3], [5, 4], [4, 4]].forEach(([b, a]) => { const k = g.index + ':' + b, on = bt(b); if (on && !gpWas[k]) queued[s].push(a); gpWas[k] = on; }); }
  seats.forEach((seat, i) => {
    const x = clamp(ax[i].x, -1, 1), y = clamp(ax[i].y, -1, 1), p = queued[i].splice(0);
    if (!isClient()) { SIM.press(M, seat, x, y, p); return; }
    const key = x.toFixed(1) + y.toFixed(1), was = sent[seat] || {};
    if (p.length || (key !== was.key && now - was.t > 25) || now - (was.t || 0) > 250) { tell({ t: 'in', seat, x: +x.toFixed(2), y: +y.toFixed(2), p }); sent[seat] = { key, t: now }; }
  });
}

// ---------- Display ----------
const cv = $('cv'), c = cv.getContext('2d', { alpha: false }); let vw = 1280, vh = 720, px = 1;
function size() { const d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight, k = Math.min(d, 1800 / w); cv.width = Math.round(w * k); cv.height = Math.round(h * k); vh = 720; vw = vh * w / h; if (vw < 900) { vw = 900; vh = vw * h / w; } px = cv.width / vw; }
addEventListener('resize', size); size();
let R = [], fx = [], cam = { x: 850, zoom: .9, gy: 470 }, shake = 0, hudEls = [];
function resetView() { R = [0, 1, 2, 3].map(() => ({ x: null, pose: ART.rest(), ph: 0, show: 1, ghost: 1 })); fx = []; shake = 0; }
function buildHud() {
  hudEls = []; $('tl').innerHTML = $('tr').innerHTML = '';
  L.slots.forEach((s, i) => {
    const d = document.createElement('div'); d.className = 'fb'; d.innerHTML = `<canvas width="124" height="124"></canvas><div><span></span><div class="hp"><i class="g"></i><i class="h"></i></div><div class="rg"><i></i></div></div>`;
    $(i < 2 ? 'tl' : 'tr').append(d); const q = d.querySelector('canvas').getContext('2d'); q.translate(62, 62); q.scale(.78, .78); const D = ART.DINOS[s.sp];
    const p = ART.rest(); p.jaw = .5; q.translate(-(-52 + D.body + D.neck * .8 + D.head * .5) * D.scale, (D.hip + D.body * .18 + D.neck * .55) * D.scale); ART.dino(q, s.sp, p, 0, 0);
    hudEls.push({ d, hp: d.querySelector('.hp'), h: d.querySelector('.h'), g: d.querySelector('.g'), rg: d.querySelector('.rg'), r: d.querySelector('.rg i'), n: d.querySelector('span') });
  });
}
function hud(dt) {
  V.f.forEach((f, i) => {
    const e = hudEls[i], r = R[i], q = f.hp / f.max; r.ghost = r.ghost > q ? Math.max(q, r.ghost - dt * .35) : q;
    e.h.style.transform = `scaleX(${q})`; e.g.style.transform = `scaleX(${r.ghost})`; e.r.style.transform = `scaleX(${f.rage / 100})`;
    const cls = 'hp' + (q < .25 ? ' low' : q < .5 ? ' mid' : ''); if (e.hp.className !== cls) e.hp.className = cls;
    const rc = 'rg' + (f.rage >= 100 ? ' full' : ''); if (e.rg.className !== rc) e.rg.className = rc;
    const k = 'fb' + (f.act === 'ko' ? ' ko' : '') + (f.role === 'bench' || f.role === 'out' ? ' bench' : ''); if (e.d.className !== k) e.d.className = k;
    const nm = SPECIES[f.sp].name + ' - ' + (f.ai ? 'Computer' : seatName(V.ctl[i]).replace(/ \(.*/, '')); if (e.t !== nm) e.n.textContent = e.t = nm;
  });
  if (touchOn) live().forEach((s, i) => {
    const b = tbs[i]; if (!b) return; const f = mine(s); if (!f) return;
    b.forEach((el, k) => { const full = k < 4 ? SIM.MOVES[SIM.ATK[k]].dur + SPECIES[f.sp].cd[k] * .7 : 5, v = k < 4 ? f.cd[k] : V.tagCd[f.team], sp = k === 3 && f.rage >= 100; el.style.setProperty('--c', (sp ? 0 : clamp(v / full, 0, 1) * 100) + '%'); if (el.classList.contains('full') !== sp) el.classList.toggle('full', sp); });
  });
}
const mine = s => V.f.find(f => V.ctl[f.id] === s && !f.ai && f.role !== 'bench' && f.role !== 'out' && f.act !== 'ko') || V.f.find(f => V.ctl[f.id] === s);

const pop = (type, x, z, h, o) => { if (fx.length < 220) fx.push(Object.assign({ type, x, z, h, t: 0, life: .6 }, o)); };
function burst(x, z, h, n, col, v, o) { for (let i = 0; i < n; i++) { const g = Math.random() * TAU, s = v * (.4 + Math.random()); pop('bit', x, z, h, Object.assign({ vx: Math.cos(g) * s, vh: Math.abs(Math.sin(g)) * s + 60, col, r: 3 + Math.random() * 6, life: .5 + Math.random() * .5 }, o)); } }
const WORD = { claw: 'SLASH!', bite: 'CHOMP!', tail: 'WHAP!', special: 'KA-BOOM!', stomp: 'STOMP!' };
const pick = a => a[Math.random() * a.length | 0];
function onEvent(e) {
  const f = V.f[e.id], snd = !demo, dust = ART.ARENAS[demo ? M.arena : L.arena].dust; if (e.id >= 0 && !f) return;
  switch (e.k) {
    case 'hit': {
      const big = e.a === 'special', h = 130; if (snd) { SND.hit(e.a); if (Math.random() < .5) SND.yelp(f.sp); }
      if (e.a === 'roar') { pop('text', e.x, e.z, 235, { s: 'SCARED!', col: '#c9a2ff', size: 30, life: .9 }); break; }
      shake = Math.max(shake, big ? 16 : e.a === 'claw' ? 4 : 9); pop('star', e.x - e.dir * 60, e.z, h, { size: big ? 92 : 40 + e.d * 2, life: .22, rot: Math.random() * 3 });
      if (e.a === 'claw' || (big && V.f[e.by].sp === 'bary')) pop('slash', e.x - e.dir * 45, e.z, h, { dir: e.dir, life: .28 });
      burst(e.x - e.dir * 50, e.z, h, big ? 12 : 6, '#ffe27a', 260); pop('text', e.x + (Math.random() - .5) * 50, e.z, 215 + Math.random() * 40, { s: WORD[e.a], col: '#ffcf33', size: big ? 52 : 34, life: .75 }); pop('text', e.x, e.z, 170, { s: '-' + e.d, col: '#fff', size: 26, life: .9 }); break; }
    case 'swing': if (snd) SND.swing(); if (e.a === 'tail') { pop('swoosh', e.x, e.z, 90, { life: .42, t: -.14, id: e.id }); burst(e.x, e.z, 4, 6, dust, 130, { puff: 1 }); } break;
    case 'roar': if (snd) SND.roar(f.sp); for (let i = 0; i < 4; i++) pop('ring', 0, 0, 0, { id: e.id, t: -.28 - i * .12, life: .55 }); if (e.a !== 'intro') shake = Math.max(shake, 5); pop('text', e.x, e.z, 285, { s: pick(['ROAAAR!', 'RAAAWR!', 'GRAAAH!']), col: '#fff', size: 46, life: 1 }); break;
    case 'growl': if (snd) SND.growl(f.sp); pop('text', e.x + f.face * 110, e.z, 225, { s: pick(f.sp === 'venom' ? ['HSSSS...', 'Skreee...'] : ['Grrrr...', 'Rrrrrr...', 'Snarl!']), col: '#ffe9c0', size: 25, life: 1.3 }); break;
    case 'special': if (snd) SND.roar(f.sp); pop('text', e.x, e.z, 310, { s: SPECIES[f.sp].special.toUpperCase() + '!', col: '#ffcf33', size: 54, life: 1.4 });
      if (f.sp === 'spino') pop('wave', e.x, e.z, 0, { dir: f.face, t: -.48, life: .75, boom: 1 }); if (f.sp === 'goliath') pop('quake', e.x, e.z, 0, { t: -.48, life: .9, boom: 1 }); if (f.sp === 'venom') pop('trail', 0, e.z, 0, { id: e.id, t: -.28, life: .5 }); if (f.sp === 'bary') for (let i = 0; i < 5; i++) pop('slash', e.x + f.face * 190, e.z, 110 + Math.random() * 60, { id: e.id, dir: i % 2 ? 1 : -1, t: -.2 - i * .18, life: .25 }); break;
    case 'tag': if (snd) { SND.tag(); SND.roar(f.sp); } pop('text', e.x + (f.team ? -190 : 190), 40, 290, { s: 'TAG!', col: TCOL[f.team], size: 58, life: 1 }); break;
    case 'swap': if (snd) SND.tag(); pop('text', e.x, e.z, 270, { s: 'SWAP!', col: TCOL[f.team], size: 38, life: .8 }); break;
    case 'stomp': shake = Math.max(shake, 10); if (snd) SND.boom(); burst(e.x, e.z, 3, 14, dust, 260, { puff: 1 }); break;
    case 'ko': shake = 20; if (snd) { SND.boom(); SND.yelp(f.sp); } pop('text', e.x, e.z, 300, { s: 'K.O.!', col: '#ff4530', size: 90, life: 1.6 }); burst(e.x, e.z, 10, 16, dust, 250, { puff: 1 }); break;
    case 'fight': if (!demo) { $('big').textContent = 'Fight!'; SND.boom(); setTimeout(() => { if ($('big').textContent === 'Fight!') $('big').textContent = ''; }, 900); } break;
    case 'over': if (!demo) setTimeout(() => { if (V && V.phase === 'over') { const us = live(), team = us.length ? [...new Set(us.map(s => V.ctl.indexOf(s) >> 1))] : []; $('otext').textContent = team.length === 1 ? (team[0] === e.w ? 'You win!' : `Team ${TEAM[e.w]} wins! Try again?`) : `Team ${TEAM[e.w]} wins!`; $('over').hidden = false; } }, 1700); break;
  }
}
function drawFx(dt, hold) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const p = fx[i]; if (!hold) p.t += dt; if (p.t < 0) continue; if (p.t > p.life) { fx.splice(i, 1); continue; }
    if (p.boom) { p.boom = 0; shake = 20; if (!demo) p.type === 'wave' ? SND.splash() : SND.boom(); }
    const u = p.t / p.life, f = p.id != null && V.f[p.id], r = p.id != null && R[p.id]; let x = p.x, y = p.z - p.h; c.save(); c.globalAlpha = 1 - u * u;
    if (p.type === 'text') { c.translate(x, y - u * 45); const s = Math.min(1, .5 + p.t * 6) * p.size / Math.max(.75, cam.zoom); c.font = `${s}px 'Lilita One',Impact,'Arial Black',sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = s * .2; c.strokeStyle = '#1b1410'; c.strokeText(p.s, 0, 0); c.fillStyle = p.col; c.fillText(p.s, 0, 0); }
    else if (p.type === 'bit') { if (!hold) { p.x += p.vx * dt; p.h = Math.max(0, p.h + p.vh * dt); p.vh -= 700 * dt; } c.fillStyle = p.col; if (p.puff) c.globalAlpha *= .6; c.beginPath(); c.arc(x, y, p.r * (p.puff ? 1.5 + u * 3 : 1 - u * .5), 0, TAU); c.fill(); }
    else if (p.type === 'star') { c.translate(x, y); c.rotate(p.rot); const s = p.size * (.6 + u * .7); for (const [k, col] of [[1, '#fff'], [.62, '#ff9a1c']]) { c.fillStyle = col; c.beginPath(); for (let j = 0; j < 16; j++) { const g = j / 16 * TAU, q = s * k * (j % 2 ? .45 : 1); c.lineTo(Math.cos(g) * q, Math.sin(g) * q); } c.fill(); } }
    else if (p.type === 'slash') { if (r) x = r.x + f.face * 200; c.translate(x, y); c.scale(p.dir, 1); c.fillStyle = '#fff'; c.strokeStyle = '#e8472b'; c.lineWidth = 3; const q = Math.min(1, u * 3); for (let j = -1; j < 2; j++) { c.beginPath(); c.moveTo(-40 + j * 30, -75); c.quadraticCurveTo(25 + j * 30, -20, (-10 + j * 30) * q, -75 + 150 * q); c.quadraticCurveTo(8 + j * 30, -20, -40 + j * 30, -75); c.fill(); c.stroke(); } }
    else if (p.type === 'ring' && r && r.x != null) { const S = ART.DINOS[f.sp]; c.translate(r.x + r.sx * (S.body + S.neck + S.head * .6) * S.scale * .9, r.z - (S.hip + 85) * S.scale); c.scale(r.sx, 1); c.strokeStyle = '#fff'; c.lineWidth = 9 * (1 - u) + 2; c.beginPath(); c.arc(0, 0, 25 + u * 230, -.62, .62); c.stroke(); }
    else if (p.type === 'swoosh' && r && r.x != null) { c.translate(r.x, r.z - 80); c.strokeStyle = '#fff'; c.lineCap = 'round'; for (let j = 0; j < 3; j++) { c.lineWidth = 12 - j * 3; c.globalAlpha = (1 - u) * .7; c.beginPath(); c.ellipse(0, 0, 250 - j * 26, 58 - j * 8, 0, u * TAU - 1.9, u * TAU); c.stroke(); } }
    else if (p.type === 'wave') { x += p.dir * (140 + u * 430); c.translate(x, p.z + 20); c.scale(p.dir, 1); const h = 220 * Math.sin(Math.min(1, u * 1.5 + .25) * 2.6); c.fillStyle = '#2aa3c9'; c.strokeStyle = '#0d4a66'; c.lineWidth = 5; c.beginPath(); c.moveTo(-190, 0); c.quadraticCurveTo(-60, -h * .35, -20, -h * .85); c.quadraticCurveTo(30, -h * 1.2, 90, -h * .75); c.quadraticCurveTo(35, -h * .75, 45, -h * .3); c.quadraticCurveTo(55, -8, 120, 0); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = '#e9fbff'; c.lineWidth = 11; c.lineCap = 'round'; c.beginPath(); c.moveTo(-20, -h * .85); c.quadraticCurveTo(30, -h * 1.2, 90, -h * .75); c.stroke(); if (!hold && Math.random() < .7) burst(x + p.dir * 60, p.z, h * .8, 2, '#bdf0ff', 240); }
    else if (p.type === 'quake') { c.translate(x, p.z + 10); c.strokeStyle = '#1b1410'; c.lineWidth = 9 * (1 - u) + 3; for (let j = 0; j < 12; j++) { const g = j / 12 * TAU; c.beginPath(); c.moveTo(0, 0); for (let k = 1; k < 5; k++) { const q = Math.min(1, u * 3) * k * 105, w = g + Math.sin(j * 7 + k * 5) * .16; c.lineTo(Math.cos(w) * q, Math.sin(w) * q * .28); } c.stroke(); } c.strokeStyle = '#ffd08a'; c.lineWidth = 14 * (1 - u); c.beginPath(); c.ellipse(0, 0, 60 + u * 420, 18 + u * 110, 0, 0, TAU); c.stroke(); if (!hold && u < .45) burst(x + (Math.random() - .5) * 640, p.z, 4, 2, '#8a6a4a', 330); }
    else if (p.type === 'trail' && r && r.x != null && !hold) { burst(r.x - f.face * 60 + (Math.random() - .5) * 180, r.z, 40 + Math.random() * 130, 4, pick(['#9be22d', '#c8ff3d', '#7a48b8']), 150, { r: 6 + Math.random() * 9 }); }
    c.restore();
  }
}
function draw(dt) {
  const hold = paused, A = demo && M ? M.arena : L.arena, act = V.f.filter(f => f.role === 'active' && !(f.act === 'ko' && f.at > 1.3));
  if (act.length) {
    let a = 1e9, b = -1e9; for (const f of act) { a = Math.min(a, f.x); b = Math.max(b, f.x); }
    const z = clamp(vw / (b - a + 660), .58, 1.06), k = 1 - Math.exp(-4 * dt), half = vw / 2 / z; let x = (a + b) / 2; x = half > 950 ? 850 : clamp(x, half - 100, 1800 - half); cam.x += (x - cam.x) * k; cam.zoom += (z - cam.zoom) * k;
  }
  cam.gy = vh - (screen === 'title' ? 290 : touchOn ? 285 : 225) * Math.max(.8, vh / 900) - (1 - cam.zoom) * 40; shake = Math.max(0, shake - dt * 45);
  c.setTransform(px, 0, 0, px, 0, 0); const sx = (Math.random() - .5) * shake, sy = (Math.random() - .5) * shake; c.translate(sx, sy);
  ART.backdrop(c, A, cam, vw, vh); c.translate(vw / 2, cam.gy); c.scale(cam.zoom, cam.zoom); c.translate(-cam.x, 0);
  V.f.forEach((f, i) => {
    const r = R[i]; if (r.x == null) { r.x = f.x; r.z = f.z; r.sx = f.face; } if (hold) return;
    const k = 1 - Math.exp(-(isClient() ? 20 : 45) * dt); r.x += (f.x - r.x) * k; r.z += (f.z - r.z) * k;
    const was = r.ph; r.ph += (f.vx * f.face + Math.abs(f.vz) * .8) * dt * .021; if (!demo && Math.abs(f.vx) > 120 && Math.floor(was / Math.PI) !== Math.floor(r.ph / Math.PI)) SND.step(f.sp === 'goliath' ? .4 : .13);
    const u = f.dur ? f.at / f.dur : 0; let face = f.face; if (f.act === 'tail') { const s = clamp((u - .12) / .62, 0, 1); face = f.face * Math.cos(s * s * (3 - 2 * s) * TAU); } r.sx += (face - r.sx) * (1 - Math.exp(-(f.act === 'tail' ? 60 : 16) * dt));
    const t = ART.target(f, time), q = 1 - Math.exp(-t.k * dt); for (const n in r.pose) r.pose[n] += (t[n] - r.pose[n]) * q; r.show = f.act === 'ko' ? (f.role === 'out' || f.at > 2.2 ? Math.max(.0, r.show - dt * .9) : 1) : 1;
  });
  const order = V.f.slice().sort((a, b) => a.z - b.z);
  for (const f of order) { const r = R[f.id]; if (r.show <= 0) continue; c.globalAlpha = .35 * r.show; c.fillStyle = '#000'; c.beginPath(); c.ellipse(r.x, r.z + 2, 165 * ART.DINOS[f.sp].scale, 22, 0, 0, TAU); c.fill(); }
  c.globalAlpha = 1;
  for (const f of order) {
    const r = R[f.id]; if (r.show <= 0) continue; let s = r.sx; if (Math.abs(s) < .12) s = s < 0 ? -.12 : .12;
    c.save(); c.globalAlpha = r.show * (f.inv && f.act !== 'special' && f.act !== 'ko' && Math.sin(time * 40) > .3 ? .6 : 1); c.translate(r.x, r.z); const d = .92 + r.z / 150 * .12; c.scale(s * d, d); ART.dino(c, f.sp, r.pose, r.ph, time + f.id, { rage: f.rage >= 100 }); c.restore();
    if (!demo && f.act !== 'ko' && f.role === 'active') { const y = r.z - (f.sp === 'spino' ? 285 : 265), human = !f.ai, me = human && mySeats().includes(V.ctl[f.id]), s1 = human ? 'P' + (L.seats.findIndex(q => q.id === V.ctl[f.id]) + 1) : '', w = human ? 26 : 9; c.fillStyle = TCOL[f.team]; c.strokeStyle = me ? '#fff' : '#1b1410'; c.lineWidth = 4; c.beginPath(); c.moveTo(r.x - w, y - 16); c.lineTo(r.x + w, y - 16); c.lineTo(r.x + w, y + 12); c.lineTo(r.x + 9, y + 12); c.lineTo(r.x, y + 26); c.lineTo(r.x - 9, y + 12); c.lineTo(r.x - w, y + 12); c.closePath(); c.stroke(); c.fill(); if (human) { c.fillStyle = '#fff'; c.font = "23px 'Lilita One',Impact,sans-serif"; c.textAlign = 'center'; c.fillText(s1, r.x, y + 6); } }
  }
  drawFx(dt, hold);
}
function drawCards() {
  cardCv.forEach((k, i) => { if (!k.isConnected) return; const q = k.getContext('2d'), s = L.slots[i]; q.setTransform(1, 0, 0, 1, 0, 0); q.fillStyle = '#ffe6b0'; q.fillRect(0, 0, 390, 270); q.fillStyle = '#d9b36a'; q.beginPath(); q.ellipse(195, 250, 260, 46, 0, 0, TAU); q.fill();
    q.translate(i > 1 ? 190 : 200, 244); q.scale(i > 1 ? -.71 : .71, .71); const u = (time * .22 + i * .25) % 1, f = { id: i, sp: s.sp, vx: 0, vz: 0, act: u < .24 ? 'roar' : 'idle', at: u / .24, dur: 1 }, t = ART.target(f, time), p = k.p || (k.p = ART.rest()); for (const n in p) p[n] += (t[n] - p[n]) * .2; ART.dino(q, s.sp, p, 0, time + i); });
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
  if (V && !paused && screen !== 'setup') {
    if (screen === 'play') readInput(now);
    if (M) {
      acc += dt; while (acc >= 1 / 60) { SIM.step(M, 1 / 60); acc -= 1 / 60; }
      V = SIM.snapshot(M); const ev = M.ev; M.ev = []; for (const e of ev) onEvent(e);
      if (demo && M.phase === 'over' && M.t > 4) startDemo();
      if (net && !demo) { pend.push(...ev); if (now - lastSend > 30) { lastSend = now; tell({ t: 's', s: V, ev: pend.length ? pend : undefined }); pend = []; } }
    } else if (!V.frozen) for (const f of V.f) f.at += dt;
  }
  if (V && screen !== 'setup') { draw(dt); if (screen === 'play') { hud(dt); if (V.phase === 'intro' && !$('big').textContent) $('big').textContent = 'Get ready'; } }
  if (screen === 'setup') drawCards();
}
L = newLobby(); startDemo(); show('title'); requestAnimationFrame(frame);
}
