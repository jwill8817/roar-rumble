// Play between houses, on the published web page only.
// Two pages join a room by code. Each side keeps one shared "presence" object up to date;
// this file turns that into the same send/receive messages the home Wi-Fi server uses.
(function (G) {
'use strict';
const FROM_JOINER = { in: 1, lobby: 1, pause: 1 };
const CODE = 'BCDFGHJKMNPQRSTVWXYZ', LIMIT = 3900;
const bytes = o => new TextEncoder().encode(JSON.stringify(o)).length;
const makeCode = len => Array.from(crypto.getRandomValues(new Uint32Array(len)), n => CODE[n % CODE.length]).join('');

// onMessage gets the same messages as the Wi-Fi socket, starting with "welcome".
async function open(lobby, code, host, name, onMessage, onClose) {
  const room = await lobby.join('rr-' + code.toLowerCase());
  const sock = { readyState: 1, code, onclose: onClose };
  let n = 0, queue = [], nextId = 1, me = null, myHost = null, myId = null, lost = 0;
  const known = new Map();                        // peer label -> { id, seen, stick }

  function flush(extra) {
    const now = Date.now(); queue = queue.filter(q => now - q.at < (q.m.t === 'welcome' ? 8000 : 2500));
    const patch = Object.assign({}, extra, { q: queue.map(q => ({ n: q.n, m: q.m })) });
    // Drop the oldest effects first if the update would be too big to send.
    while (bytes(Object.assign({}, state, patch)) > LIMIT && queue.length > 1) { const i = queue.findIndex(q => q.m.t === 'ev'); queue.splice(i < 0 ? 0 : i, 1); patch.q = queue.map(q => ({ n: q.n, m: q.m })); }
    Object.assign(state, patch); room.presence(patch).catch(() => {});
  }
  const state = { role: host ? 'host' : 'join', name };
  const push = m => queue.push({ n: ++n, m, at: Date.now() });

  sock.send = text => {
    const m = JSON.parse(text);
    if (m.t === 's') { if (m.ev && m.ev.length) push({ t: 'ev', ev: m.ev.slice(-12) }); flush({ s: m.s }); }
    else if (m.t === 'in') { if (m.p && m.p.length) push(m); flush({ i: Object.assign({}, state.i, { [m.seat]: [m.x, m.y] }) }); }
    else { push(m); flush(m.t === 'start' || m.t === 'setup' ? { s: null } : {}); }
  };
  sock.close = () => { if (sock.readyState !== 1) return; sock.readyState = 3; clearInterval(timer); stop(); room.leave().catch(() => {}); };
  const end = () => { if (sock.readyState !== 1) return; sock.close(); if (sock.onclose) sock.onclose(); };

  // Everything in here was typed or sent by someone else, so only known shapes get through.
  const fresh = (p, k) => (Array.isArray(p.presence.q) ? p.presence.q : []).filter(q => q && q.n > k.seen && q.m && typeof q.m === 'object').sort((a, b) => a.n - b.n);
  function hostReads(p) {
    let k = known.get(p.peer);
    if (!k) {
      k = { id: nextId++, seen: Math.max(0, ...fresh(p, { seen: 0 }).map(q => +q.n || 0)), stick: '' }; known.set(p.peer, k);
      push({ t: 'welcome', to: p.peer, id: k.id, role: 'join' }); flush();
      onMessage({ t: 'peer', ev: 'join', id: k.id, name: String(p.presence.name || 'Friend') });
    }
    const i = p.presence.i;
    if (i && typeof i === 'object' && JSON.stringify(i) !== k.stick) { k.stick = JSON.stringify(i); for (const seat of Object.keys(i).slice(0, 2)) if (Array.isArray(i[seat])) onMessage({ t: 'in', seat, x: i[seat][0], y: i[seat][1], p: [], from: k.id }); }
    for (const q of fresh(p, k)) { k.seen = q.n; if (FROM_JOINER[q.m.t]) onMessage(Object.assign({}, q.m, { from: k.id })); }
  }
  function joinerReads(p) {
    const k = known.get(p.peer) || { seen: 0 }; known.set(p.peer, k);
    for (const q of fresh(p, k)) {
      k.seen = q.n; const m = q.m;
      if (m.t === 'welcome') { if (m.to === me) { myId = m.id; onMessage({ t: 'welcome', id: m.id, role: 'join' }); } continue; }
      if (myId === null || (m.to != null && m.to !== myId)) continue;
      if (m.t === 'ev') onMessage({ t: 's', s: p.presence.s, ev: m.ev }); else onMessage(m);
    }
    if (myId !== null && p.presence.s && p.presence.s !== k.s) { k.s = p.presence.s; onMessage({ t: 's', s: k.s }); }
  }
  function read(peers) {
    const self = peers.find(p => p.sameTab); if (self) me = self.peer;
    if (host) {
      for (const [label, k] of known) if (!peers.some(p => p.peer === label)) { known.delete(label); onMessage({ t: 'peer', ev: 'leave', id: k.id }); }
      for (const p of peers) if (!p.sameTab && p.kind === 'viewer' && p.presence.role === 'join' && (known.has(p.peer) || known.size < 3)) hostReads(p);
    } else if (me) {
      const h = peers.find(p => p.peer === myHost) || (myHost ? null : peers.find(p => !p.sameTab && p.kind === 'viewer' && p.presence.role === 'host'));
      if (h) { myHost = h.peer; lost = 0; joinerReads(h); }
    }
  }
  const stop = room.onPeers(c => { if (sock.readyState === 1) read(c.peers); }, end);
  const timer = setInterval(() => {               // has the host been gone for a while?
    if (!host && !room.peers().some(p => p.presence.role === 'host' && (!myHost || p.peer === myHost)) && ++lost > 5) { const f = onMessage; sock.close(); f({ t: 'nohost', never: myId === null }); }
  }, 1000);
  flush({ role: state.role, name });
  if (host) onMessage({ t: 'welcome', id: 0, role: 'host' });
  return sock;
}
G.ONLINE = { open, makeCode };
})(window);
