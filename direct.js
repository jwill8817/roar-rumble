// Online play for the game's own website: the two browsers connect straight to each other.
// PeerJS (a free public service) only introduces them by room code; the match itself
// does not pass through it.
(function (G) {
'use strict';
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const FROM_JOINER = { in: 1, lobby: 1, pause: 1 }, QUIET = 14000, MAX_FRIENDS = 3;
let loading = null;
function library() {
  return loading || (loading = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = LIB; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => { loading = null; no(new Error('library')); }; document.head.append(s);
  }));
}
// Resolves to a socket-like object. onMessage starts with "welcome", as on the home server.
async function direct(code, host, name, onMessage, onClose) {
  await library();
  const id = 'roar-rumble-' + code.toLowerCase(), peer = host ? new Peer(id) : new Peer();
  const friends = new Map(), sock = { readyState: 1, code, onclose: onClose };
  let nextId = 1, hostConn = null, heard = Date.now(), welcomed = false;
  const put = (c, m) => { if (c.open) c.send(m); };
  const object = m => m && typeof m === 'object' && !Array.isArray(m);

  sock.close = () => { if (sock.readyState !== 1) return; sock.readyState = 3; clearInterval(beat); peer.destroy(); };
  const lostHost = () => { if (sock.readyState === 1) { sock.close(); onMessage({ t: 'nohost', never: !welcomed }); } };
  sock.send = text => {
    const m = JSON.parse(text);
    if (!host) { put(hostConn, m); return; }
    for (const [c, f] of friends) {
      if (m.to != null && m.to !== f.id) continue;
      // A slow connection skips old positions instead of falling behind.
      if (m.t === 's' && !m.ev && c.dataChannel && c.dataChannel.bufferedAmount > 40000) continue;
      put(c, m);
    }
  };
  function dropFriend(c) { const f = friends.get(c); if (!f) return; friends.delete(c); c.close(); if (sock.readyState === 1) onMessage({ t: 'peer', ev: 'leave', id: f.id }); }
  if (host) peer.on('connection', c => {
    c.on('open', () => {
      if (friends.size >= MAX_FRIENDS) { c.close(); return; }
      const f = { id: nextId++, heard: Date.now() }; friends.set(c, f);
      put(c, { t: 'welcome', id: f.id, role: 'join' });
      onMessage({ t: 'peer', ev: 'join', id: f.id, name: String((c.metadata && c.metadata.name) || 'Friend').slice(0, 20) });
    });
    c.on('data', m => { const f = friends.get(c); if (!f || !object(m)) return; f.heard = Date.now(); if (FROM_JOINER[m.t]) onMessage(Object.assign({}, m, { from: f.id })); });
    c.on('close', () => dropFriend(c)); c.on('error', () => dropFriend(c));
  });
  const beat = setInterval(() => {
    const now = Date.now();
    if (host) { for (const [c, f] of [...friends]) { if (now - f.heard > QUIET) dropFriend(c); else put(c, { t: 'ping' }); } }
    else if (welcomed) { if (now - heard > QUIET) lostHost(); else put(hostConn, { t: 'ping' }); }
  }, 3000);

  await new Promise((ok, no) => {
    const fail = e => { sock.close(); no(e); }, slow = setTimeout(() => fail(new Error('timeout')), 15000);
    peer.on('open', () => {
      if (host) { clearTimeout(slow); ok(); return; }
      hostConn = peer.connect(id, { reliable: true, serialization: 'json', metadata: { name } });
      hostConn.on('data', m => {
        if (!object(m)) return; heard = Date.now();
        if (m.t === 'welcome') { welcomed = true; clearTimeout(slow); ok(); }
        if (m.t !== 'ping' && m.t !== 'nohost') onMessage(m);
      });
      hostConn.on('close', lostHost);
    });
    peer.on('error', e => { if (e.type === 'peer-unavailable' || !(host || welcomed)) { clearTimeout(slow); fail(e); } else if (e.type === 'unavailable-id') { clearTimeout(slow); fail(e); } });
    // Losing the introduction service does not stop a match; reconnect so friends can still find the room.
    peer.on('disconnected', () => { if (sock.readyState === 1) setTimeout(() => { if (sock.readyState === 1 && peer.disconnected && !peer.destroyed) peer.reconnect(); }, 2000); });
  });
  if (host) onMessage({ t: 'welcome', id: 0, role: 'host' });
  return sock;
}
G.DIRECT = { open: direct };
})(window);
