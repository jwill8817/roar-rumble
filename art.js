// Everything drawn on the canvas: dinosaurs, arenas and effects. No image files.
(function (G) {
'use strict';
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t), seg = (u, a, b) => ease(clamp((u - a) / (b - a), 0, 1));

const DINOS = {
  spino: { scale: .8, hip: 132, body: 138, pitch: .1, neckUp: .5, neck: 88, head: 128, tail: 250, rHip: 45, rMid: 55, rChest: 43, rNeck: 21,
    thigh: 74, shin: 70, meta: 46, legR: 30, arm: 1.05, claw: 17,
    base: '#2f8c8c', back: '#14505c', belly: '#e6d6a0', mark: '#114450', sail: ['#ffb13d', '#e8472b'], eye: '#ffd23d' },
  bary: { scale: .78, hip: 138, body: 124, pitch: .12, neckUp: .55, neck: 92, head: 122, tail: 235, rHip: 40, rMid: 45, rChest: 37, rNeck: 19,
    thigh: 74, shin: 74, meta: 50, legR: 27, arm: 1.2, claw: 30,
    base: '#dca043', back: '#8a4a1c', belly: '#f7e8b8', mark: '#7a3b14', eye: '#9dff6a' },
  goliath: { scale: .86, hip: 146, body: 126, pitch: .06, neckUp: .62, neck: 74, head: 124, tail: 235, rHip: 52, rMid: 58, rChest: 49, rNeck: 33,
    thigh: 80, shin: 74, meta: 48, legR: 37, arm: .68, claw: 14,
    base: '#b2432f', back: '#54191c', belly: '#eec39a', mark: '#3d1016', eye: '#fff07a' },
  venom: { scale: .78, hip: 128, body: 96, pitch: .2, neckUp: .75, neck: 82, head: 92, tail: 215, rHip: 35, rMid: 38, rChest: 33, rNeck: 19,
    thigh: 66, shin: 74, meta: 54, legR: 26, arm: 1.15, claw: 18,
    base: '#7a48b8', back: '#34195f', belly: '#d9f59a', mark: '#27104a', quill: ['#4a2490', '#9be22d'], eye: '#c8ff3d' },
};
// Head outlines as fractions of head length. x runs to the snout, y runs down.
const LONG = { skull: [[-.14, .02], [-.1, -.2], [.06, -.3], [.2, -.31], [.3, -.34], [.4, -.24], [.6, -.17], [.8, -.16], [.93, -.19], [1.02, -.11], [1, 0], [.9, .035], [.8, -.015], [.62, .03], [.3, .04], [0, .12]],
  jaw: [[-.1, 0], [.15, .03], [.4, .03], [.65, .015], [.86, 0], [.97, 0], [.99, .07], [.9, .12], [.7, .095], [.4, .13], [.1, .2], [-.1, .14]], eye: [.2, -.17], nose: [.5, -.13] };
const DEEP = { skull: [[-.16, .04], [-.14, -.26], [.02, -.4], [.2, -.43], [.36, -.4], [.6, -.36], [.82, -.3], [.97, -.19], [1, -.04], [.9, .03], [.6, 0], [.3, .05], [0, .15]],
  jaw: [[-.12, 0], [.2, .05], [.5, .015], [.8, .02], [.94, 0], [.95, .12], [.82, .18], [.5, .16], [.15, .26], [-.1, .18]], eye: [.24, -.26], nose: [.86, -.2] };
const RAPTOR = { skull: [[-.16, .04], [-.12, -.22], [.04, -.36], [.22, -.38], [.4, -.29], [.65, -.22], [.88, -.19], [1.01, -.1], [1, .01], [.8, .015], [.5, 0], [.25, .04], [0, .12]],
  jaw: [[-.1, 0], [.2, .04], [.5, .01], [.8, .015], [.96, .01], [.95, .08], [.7, .11], [.3, .15], [0, .18], [-.1, .12]], eye: [.24, -.2], nose: [.86, -.12] };
const HEADS = { spino: LONG, bary: LONG, goliath: DEEP, venom: RAPTOR };
const INK = '#12100f';

function smooth(c, p) {
  const n = p.length;
  c.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
  for (let i = 0; i < n; i++) { const q = p[(i + 1) % n]; c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + q[0]) / 2, (p[i][1] + q[1]) / 2); }
  c.closePath();
}
function cap(c, a, ra, b, rb) {                  // tapered limb piece
  const g = Math.atan2(b[1] - a[1], b[0] - a[0]);
  c.moveTo(a[0] + Math.cos(g + PI / 2) * ra, a[1] + Math.sin(g + PI / 2) * ra);
  c.arc(a[0], a[1], ra, g + PI / 2, g + PI * 1.5); c.arc(b[0], b[1], rb, g - PI / 2, g + PI / 2); c.closePath();
}
function spike(c, x, y, g, len, w, curl) {       // claw, tooth or feather pointing along angle g
  const px = Math.cos(g + PI / 2) * w, py = Math.sin(g + PI / 2) * w, tx = x + Math.cos(g) * len, ty = y + Math.sin(g) * len;
  const k = (curl || 0) * len, mx = (x + tx) / 2 + Math.cos(g + PI / 2) * k, my = (y + ty) / 2 + Math.sin(g + PI / 2) * k;
  c.moveTo(x + px, y + py); c.quadraticCurveTo(mx + px * .5, my + py * .5, tx, ty); c.quadraticCurveTo(mx - px * .5, my - py * .5, x - px, y - py); c.closePath();
}
function limb(c, parts, col, claws, shade) {
  c.beginPath(); for (const [a, ra, b, rb] of parts) cap(c, a, ra + 3, b, rb + 3); c.fillStyle = INK; c.fill();
  c.beginPath(); for (const q of claws) spike(c, ...q); c.fillStyle = '#f4ead2'; c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); c.fill();
  c.beginPath(); for (const [a, ra, b, rb] of parts) cap(c, a, ra, b, rb); c.fillStyle = col; c.fill();
  if (shade) { c.beginPath(); for (const [a, ra, b, rb] of parts) cap(c, [a[0] + ra * .28, a[1] - ra * .12], ra * .5, [b[0] + rb * .28, b[1]], rb * .45); c.fillStyle = shade; c.fill(); }
}

function rest() { return { lean: 0, drop: 0, pitch: 0, neck: 0, head: 0, jaw: .06, tail: 0, arm: 0, amp: 0, sway: 1, shut: 0, shake: 0, kick: 0 }; }
// The pose a dinosaur is heading for; drawn poses ease towards it.
function target(f, t) {
  const p = rest(), u = f.dur ? clamp(f.at / f.dur, 0, 1) : 0, sp = Math.hypot(f.vx, f.vz * 1.4), br = Math.sin(t * 2.1 + f.id * 1.7);
  p.drop = br * 2.5; p.neck = br * .04; p.head = -br * .03; p.k = 9;
  p.amp = clamp(sp / 170, 0, 1);
  if (p.amp > .3) { p.pitch = -.05; p.neck -= .12; p.tail = .12; }
  if (f.scared) { p.drop += 10; p.neck -= .2; p.tail -= .25; p.jaw = .18; }
  switch (f.act) {
    case 'claw': { const s = seg(u, .25, .5); p.k = 30; p.arm = u < .28 ? 1 : mix(1, -.55, s); p.lean = mix(-14, 44, s) * (1 - seg(u, .7, 1)); p.pitch = mix(.16, -.1, s); p.jaw = .45; break; }
    case 'bite': { const s = seg(u, .28, .46), e = 1 - seg(u, .72, 1); p.k = 30; p.lean = mix(-30, 62, s) * e; p.neck = mix(.35, -.42, s) * e; p.head = mix(.25, -.05, s); p.jaw = u < .44 ? 1 : .02; p.pitch = mix(.1, -.12, s) * e; p.drop = 8; break; }
    case 'tail': p.k = 24; p.tail = .2; p.sway = .2; p.pitch = -.08; p.drop = 14; p.jaw = .4; break;
    case 'roar': case 'win': { const s = seg(u, .06, .28), e = 1 - seg(u, .84, 1); p.k = 16; p.pitch = mix(-.08, .2, s) * e; p.neck = mix(-.25, .26, s) * e; p.head = mix(-.1, .24, s) * e; p.jaw = mix(.1, 1.08, s) * e; p.arm = .55 * s * e; p.tail = .25 * s; p.shake = s * e; break; }
    case 'special': { p.k = 24; const s = seg(u, .38, .5);
      if (f.sp === 'bary') { p.arm = Math.sin(f.at * 37) > 0 ? 1 : -.6; p.jaw = .8; p.lean = 34; p.pitch = .05; }
      else if (f.sp === 'venom') { p.drop = u < .3 ? 30 : -66 * Math.sin(clamp((u - .3) / .45, 0, 1) * PI); p.lean = u < .3 ? -24 : 24; p.pitch = u < .3 ? -.2 : .25; p.arm = 1; p.jaw = 1; p.kick = u > .3 && u < .78 ? 1 : 0; }
      else { p.pitch = mix(.42, -.16, s); p.neck = mix(.3, -.3, s); p.jaw = 1; p.drop = mix(-14, 22, s) * (1 - seg(u, .8, 1)); p.arm = mix(1, -.4, s); p.shake = s; p.tail = mix(-.2, .35, s); } break; }
    case 'taunt': { const s = Math.sin(f.at * 9); p.k = 10; p.pitch = -.12; p.neck = -.36; p.head = .2; p.jaw = .42 + s * .1; p.drop = 13; p.tail = .28; p.lean = 12 + Math.sin(f.at * 4) * 9; p.arm = .25; p.shake = .4; break; }
    case 'hurt': p.k = 30; p.lean = -30; p.pitch = .16; p.neck = .34; p.head = .25; p.jaw = .7; p.arm = .5; p.shut = 1; break;
    case 'down': { const e = seg(u, .68, 1); p.k = 14; p.drop = mix(84, 0, e); p.neck = mix(-.65, 0, e); p.pitch = mix(-.12, 0, e); p.head = .2; p.jaw = .3; p.shut = e < .5 ? 1 : 0; p.sway = .2; break; }
    case 'ko': p.k = 7; p.drop = 92; p.neck = -.85; p.pitch = -.13; p.head = .25; p.jaw = .4; p.tail = -.1; p.shut = 1; p.sway = 0; break;
    case 'enter': case 'leave': p.amp = 1; p.jaw = f.act === 'enter' ? .8 : .2; p.lean = 12; p.neck = -.12; break;
  }
  return p;
}

// Draws a dinosaur facing right with its feet at y = 0.
function dino(c, sp, p, ph, t, opt) {
  opt = opt || {};
  const S = DINOS[sp], shakeA = p.shake ? Math.sin(t * 70) * .022 * p.shake : 0;
  c.save(); c.scale(S.scale, S.scale); c.lineJoin = 'round'; c.lineCap = 'round';
  const bob = p.amp * Math.abs(Math.sin(ph)) * -7;
  const H = [-52 + p.lean, Math.min(-S.rHip - 3, -S.hip + p.drop + bob)];
  const a = S.pitch + p.pitch + shakeA, C = [H[0] + Math.cos(a) * S.body, H[1] - Math.sin(a) * S.body];

  // Backbone from tail tip to head: [x, y, radius].
  const bone = [], n = 9; let x = H[0], y = H[1], g0 = .1 + p.tail - p.pitch * .6;
  for (let i = 1; i <= n; i++) {
    g0 += Math.sin(t * 2.3 - i * .55 + ph * .5) * .065 * p.sway + .016;
    x -= Math.cos(g0) * S.tail / n; y = Math.min(-5, y - Math.sin(g0) * S.tail / n);
    bone.unshift([x, y, Math.max(2.5, S.rHip * Math.pow(1 - i / (n + .4), 1.15))]);
  }
  const hipI = bone.length;
  bone.push([H[0], H[1], S.rHip], [mix(H[0], C[0], .5), mix(H[1], C[1], .5) + 3, S.rMid], [C[0], C[1], S.rChest]);
  let nx = C[0], ny = C[1]; const n0 = a + S.neckUp + p.neck + .25, n1 = a * .4 + .12 + p.neck * .9;
  for (let i = 1; i <= 4; i++) { const g = mix(n0, n1, (i - 1) / 3); nx += Math.cos(g) * S.neck / 4; ny = Math.min(-24, ny - Math.sin(g) * S.neck / 4); bone.push([nx, ny, mix(S.rChest * .85, S.rNeck, Math.pow(i / 4, .7))]); }
  const hA = -(p.head + shakeA * 2 - .07 + p.neck * .25), up = [], lo = [];
  bone.forEach((q, i) => { const A = bone[Math.max(0, i - 1)], B = bone[Math.min(bone.length - 1, i + 1)], g = Math.atan2(B[1] - A[1], B[0] - A[0]), X = Math.sin(g) * q[2], Y = -Math.cos(g) * q[2]; up.push([q[0] + X, q[1] + Y]); lo.push([q[0] - X, q[1] - Y]); });

  // Legs: two-bone reach from hip to ankle, knee forward.
  const leg = far => {
    const q = ph + (far ? PI : 0), str = 46 * p.amp, sw = Math.max(0, Math.sin(q));
    let fx = (far ? -78 : -36) + p.lean * .25 + Math.cos(q) * str, fy = -sw * 30 * p.amp, tip = 0;
    if (p.drop > 60) fx += far ? 10 : 26;
    if (p.kick > .3) { if (far) { fx = H[0] - 40; fy = H[1] + 105; } else { fx = H[0] + 110; fy = H[1] + 40; tip = -.9; } }
    const F = [fx, fy - 7], A = [fx - S.meta * (.42 + sw * .3), Math.max(H[1] + 12, fy - S.meta * .92)], h = [H[0] + (far ? -6 : 4), H[1] + 8];
    const dx = A[0] - h[0], dy = A[1] - h[1], d = clamp(Math.hypot(dx, dy), 8, S.thigh + S.shin - 2);
    const base = Math.atan2(dy, dx), k = Math.acos(clamp((S.thigh ** 2 + d * d - S.shin ** 2) / (2 * S.thigh * d), -1, 1));
    const N = [h[0] + Math.cos(base - k) * S.thigh, Math.min(-12, h[1] + Math.sin(base - k) * S.thigh)];
    const r = S.legR, toe = [F[0] + 24 * Math.cos(tip), F[1] + 3 + 24 * Math.sin(tip)];
    const claws = [[toe[0] + 3, toe[1], tip + .15, 15, 5, 0], [toe[0] - 8, toe[1] + 3, tip + .25, 14, 4.5, 0]];
    if (sp === 'venom') claws.push([F[0] + 8, F[1] - 6, tip - .75, 27, 5.5, .28]);
    limb(c, [[h, r, N, r * .52], [N, r * .55, A, r * .27], [A, r * .3, F, r * .25], [F, r * .29, toe, 6]], far ? S.back : S.base, claws, far ? null : 'rgba(255,255,255,.1)');
    if (!far) { c.strokeStyle = S.mark; c.globalAlpha *= .5; c.lineWidth = 5; c.beginPath(); for (let i = 0; i < 3; i++) { const u = .25 + i * .2, X = mix(h[0], N[0], u), Y = mix(h[1], N[1], u); c.moveTo(X - r * .55, Y - 3); c.quadraticCurveTo(X - r * .1, Y + 5, X + r * .2, Y + 1); } c.stroke(); c.globalAlpha *= 2; }
  };
  const arm = far => {
    const s = S.arm, A = [C[0] + (far ? 12 : 2), C[1] + S.rChest * .45], lift = p.arm * (far ? .8 : 1);
    const g1 = 1.75 - lift * 1.35, g2 = g1 - 1.25 + lift * .35, g3 = g2 + .45 - lift * .3;
    const E = [A[0] + Math.cos(g1) * 38 * s, A[1] + Math.sin(g1) * 38 * s], Q = [E[0] + Math.cos(g2) * 36 * s, E[1] + Math.sin(g2) * 36 * s];
    if (S.quill) for (let i = 0; i < 6; i++) {    // arm feathers
      const u = i / 5, g = g2 + PI - .75 + u * .2 - lift * .3; c.beginPath(); spike(c, mix(E[0], Q[0], u), mix(E[1], Q[1], u), g, 58 - u * 14, 7, .1);
      c.fillStyle = far ? S.back : S.quill[i % 2]; c.strokeStyle = INK; c.lineWidth = 2; c.fill(); c.stroke();
    }
    const R = [Q[0] + Math.cos(g3) * 12 * s, Q[1] + Math.sin(g3) * 12 * s], cl = [];
    for (let i = 0; i < 3; i++) cl.push([R[0], R[1], g3 - .5 + i * .45, i ? Math.min(S.claw, 19) : S.claw * 1.15, !i && sp === 'bary' ? 6 : 4, .2]);
    limb(c, [[A, 15 * s, E, 9.5 * s], [E, 10 * s, Q, 6.5 * s], [Q, 7 * s, R, 6 * s]], far ? S.back : S.base, cl, far ? null : 'rgba(255,255,255,.1)');
  };

  leg(true); arm(true);

  if (S.sail) {                                   // Spinosaurus sail, behind the body
    const pts = up.slice(hipI - 3, hipI + 4), m = pts.length, top = [];
    const at = u => { const f = clamp(u, 0, .999) * (m - 1), i = Math.floor(f); return [mix(pts[i][0], pts[i + 1][0], f - i), mix(pts[i][1], pts[i + 1][1], f - i) + 8]; };
    for (let i = 0; i <= 12; i++) { const u = i / 12, b = at(u), h = 112 * Math.pow(Math.sin(PI * clamp(u * .94 + .03, 0, 1)), .62); top.push([b[0] - h * .16 + Math.sin(t * 2 + i * .5) * 2.5, b[1] - h]); }
    c.beginPath(); const s0 = at(0), s1 = at(1); c.moveTo(s0[0], s0[1]); for (const q of top) c.lineTo(q[0], q[1]); c.lineTo(s1[0], s1[1]);
    for (let i = m - 1; i >= 0; i--) c.lineTo(pts[i][0], pts[i][1] + 14); c.closePath();
    const g = c.createLinearGradient(0, H[1] - 160, 0, H[1] - 30); g.addColorStop(0, S.sail[1]); g.addColorStop(.6, S.sail[0]); g.addColorStop(1, S.base);
    c.fillStyle = g; c.fill(); c.strokeStyle = INK; c.lineWidth = 3.5; c.stroke();
    c.strokeStyle = 'rgba(90,20,15,.55)'; c.lineWidth = 3; c.beginPath(); for (let i = 1; i < 12; i++) { const b = at(i / 12); c.moveTo(b[0], b[1]); c.lineTo(top[i][0], top[i][1] + 3); } c.stroke();
    c.fillStyle = 'rgba(110,20,25,.5)'; for (let i = 3; i < 11; i += 2) { const b = at((i + .5) / 12), q = top[i]; c.beginPath(); c.ellipse(mix(b[0], q[0], .6) + 6, mix(b[1], q[1], .62), 6, 13, .15, 0, TAU); c.fill(); }
  } else {                                        // ridges or feathers along the back
    c.beginPath(); for (let i = 3; i < up.length - 1; i++) for (let k = 0; k < 2; k++) { const A = up[i], B = up[i + 1], g = Math.atan2(B[1] - A[1], B[0] - A[0]) - PI / 2 - .55; spike(c, mix(A[0], B[0], k / 2), mix(A[1], B[1], k / 2) + 4, S.quill ? g - .5 : g, sp === 'goliath' ? (k ? 20 : 34) : S.quill ? 22 : 13, sp === 'goliath' ? 11 : S.quill ? 4 : 6, 0); }
    c.fillStyle = S.quill ? S.quill[1] : sp === 'goliath' ? '#d9b27c' : S.back; c.strokeStyle = INK; c.lineWidth = 2.5; c.fill(); c.stroke();
  }
  if (sp === 'goliath') {                         // spiked club on the tail
    const q = bone[0]; c.beginPath(); for (let i = 0; i < 7; i++) spike(c, q[0] - 8, q[1], i / 7 * TAU + .3, 38, 8, 0); c.fillStyle = '#f0dfb8'; c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); c.fill();
    c.beginPath(); c.ellipse(q[0] - 8, q[1], 27, 21, 0, 0, TAU); c.fillStyle = S.back; c.lineWidth = 4; c.fill(); c.stroke();
  }

  // Body
  const body = new Path2D(); smooth(body, up.concat(lo.slice().reverse()));
  const bg = c.createLinearGradient(0, H[1] - S.rMid * 1.5, 0, H[1] + S.rMid * 1.15); bg.addColorStop(0, S.back); bg.addColorStop(.45, S.base); bg.addColorStop(.8, S.base); bg.addColorStop(1, S.belly);
  c.strokeStyle = INK; c.lineWidth = 7; c.stroke(body); c.fillStyle = bg; c.fill(body);
  c.save(); c.clip(body); const ga = c.globalAlpha;
  c.beginPath(); lo.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.strokeStyle = S.belly; c.globalAlpha = ga * .85; c.lineWidth = 26; c.stroke();
  c.fillStyle = S.mark; c.globalAlpha = ga * .62; c.beginPath();
  for (let i = 1; i < up.length - 1; i++) for (let k = 0; k < 2; k++) { const u = k / 2, A = [mix(up[i][0], up[i + 1][0], u), mix(up[i][1], up[i + 1][1], u)], M = [mix(bone[i][0], bone[i + 1][0], u), mix(bone[i][1], bone[i + 1][1], u)], r = mix(bone[i][2], bone[i + 1][2], u); spike(c, A[0], A[1] - 2, Math.atan2(M[1] - A[1], M[0] - A[0]) + .22, r * ((i + k) % 2 ? .95 : 1.3), Math.max(2, r * .15), .1); }
  c.fill(); c.globalAlpha = ga * .13; c.fillStyle = '#fff'; c.beginPath();
  for (let i = 0; i < 46; i++) { const q = bone[3 + i % (bone.length - 4)], s = Math.sin(i * 12.9) * 43.7, s2 = Math.sin(i * 7.3) * 91.3, X = q[0] + ((s - Math.floor(s)) * 2 - 1) * 26, Y = q[1] + ((s2 - Math.floor(s2)) * 2 - 1) * q[2] * .7; c.moveTo(X + 3, Y); c.arc(X, Y, 2.4, 0, TAU); } c.fill();
  c.globalAlpha = ga * .22; c.beginPath(); up.forEach((q, i) => i ? c.lineTo(q[0], q[1] + 7) : c.moveTo(q[0], q[1] + 7)); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke();
  c.restore();

  // Head
  const M = HEADS[sp], L = S.head, P = l => l.map(q => [q[0] * L, q[1] * L]); c.save(); c.translate(nx + 2, ny); c.rotate(hA);
  if (sp === 'venom') {                           // frill opens as the mouth opens
    const o = .3 + p.jaw * .75, ribs = []; for (let i = 0; i <= 8; i++) { const g = PI + (i / 8 - .5) * 2.1 * o * 1.25 + .05, r = L * (.52 + o * .42) * (i % 2 ? .9 : 1.04); ribs.push([Math.cos(g) * r - 4, Math.sin(g) * r - 6]); }
    c.beginPath(); c.moveTo(6, -14); for (const q of ribs) c.lineTo(q[0], q[1]); c.lineTo(4, 14); c.closePath(); c.fillStyle = S.quill[1]; c.strokeStyle = INK; c.lineWidth = 5; c.stroke(); c.fill();
    c.strokeStyle = S.quill[0]; c.lineWidth = 4; c.beginPath(); for (const q of ribs) { c.moveTo(0, -2); c.lineTo(q[0] * .92, q[1] * .92); } c.stroke();
    c.beginPath(); for (const q of ribs) { c.moveTo(q[0] * .72 + 5, q[1] * .72); c.arc(q[0] * .72, q[1] * .72, 5, 0, TAU); } c.fillStyle = '#ff5aa8'; c.fill();
    for (const k of [0, 1]) { c.beginPath(); c.moveTo((.08 + k * .07) * L, -.28 * L); c.quadraticCurveTo((.12 + k * .09) * L, -.74 * L, (.5 + k * .1) * L, -.66 * L + k * 7); c.quadraticCurveTo((.56 + k * .08) * L, -.4 * L, (.62 + k * .06) * L, -.18 * L); c.closePath(); c.fillStyle = k ? S.quill[1] : S.quill[0]; c.strokeStyle = INK; c.lineWidth = 3; c.fill(); c.stroke(); }
  }
  const J = p.jaw * .62, cs = Math.cos(J), sn = Math.sin(J);
  if (p.jaw > .12) { c.fillStyle = '#6d1420'; c.beginPath(); c.moveTo(-.08 * L, -.04 * L); c.lineTo(.62 * L, 0); c.lineTo(.62 * L * cs, .62 * L * sn + 3); c.lineTo(0, .14 * L); c.fill();
    c.strokeStyle = '#e0606c'; c.lineWidth = L * .07; c.beginPath(); c.moveTo(.08 * L, .08 * L); c.quadraticCurveTo(.3 * L * cs, .3 * L * sn - 4, .55 * L * Math.cos(J * .75), .55 * L * Math.sin(J * .75)); c.stroke(); }
  c.save(); c.rotate(J);
  c.fillStyle = '#fffbe8'; c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); for (let q = .3; q < .95; q += M === LONG ? .075 : .085) spike(c, q * L, .035 * L, -PI / 2 - .1, L * (M === LONG ? .085 : .075), 3.1, 0); c.stroke(); c.fill();
  let b = new Path2D(); smooth(b, P(M.jaw)); c.strokeStyle = INK; c.lineWidth = 6; c.stroke(b); c.fillStyle = S.belly; c.fill(b); c.save(); c.clip(b); c.globalAlpha = ga * .45; c.fillStyle = S.base; c.fillRect(-L, -L, L * 2.2, L * 1.075); c.restore(); c.restore();
  c.fillStyle = '#fffbe8'; c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); for (let q = .22; q < .99; q += M === LONG ? .07 : .08) { const big = M === LONG ? (q > .84 ? 1.35 : 1) : 1 + Math.sin(q * 9) * .3; spike(c, q * L, -.02 * L, PI / 2 + .08, L * (M === DEEP ? .15 : .11) * big, 3.6, 0); } c.stroke(); c.fill();
  b = new Path2D(); smooth(b, P(M.skull)); c.strokeStyle = INK; c.lineWidth = 6; c.stroke(b);
  const hg = c.createLinearGradient(0, -.42 * L, 0, .1 * L); hg.addColorStop(0, S.back); hg.addColorStop(.5, S.base); c.fillStyle = hg; c.fill(b);
  c.save(); c.clip(b); c.fillStyle = S.mark; c.globalAlpha = ga * .55; c.beginPath(); for (let i = 0; i < 5; i++) spike(c, (.36 + i * .13) * L, -.42 * L, PI / 2 + .2, (.22 + (i % 2) * .07) * L, 4.5, 0); c.fill();
  c.globalAlpha = ga * .3; c.beginPath(); c.ellipse(M.eye[0] * L + 2, M.eye[1] * L, L * .12, L * .1, 0, 0, TAU); c.fill(); c.restore();
  if (sp === 'goliath') { c.fillStyle = '#f0dfb8'; c.strokeStyle = INK; c.lineWidth = 5; for (const k of [1, 0]) { c.beginPath(); spike(c, (.14 + k * .13) * L, -.36 * L, -1.15 + k * .12, 62 - k * 8, 12, .3); c.stroke(); c.fill(); }
    c.beginPath(); spike(c, .84 * L, -.28 * L, -1.35, 24, 8, .15); c.stroke(); c.fill(); }
  const ex = M.eye[0] * L, ey = M.eye[1] * L, er = L * (sp === 'venom' ? .075 : .058);
  if (p.shut > .5) { c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.arc(ex, ey - 2, er, .3, PI - .3); c.stroke(); }
  else { c.fillStyle = opt.rage ? '#ff5a3c' : S.eye; c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); c.arc(ex, ey, er, 0, TAU); c.fill(); c.stroke(); c.fillStyle = INK; c.beginPath(); c.ellipse(ex + 1.5, ey, er * .3, er * .8, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + 2.5, ey - er * .4, er * .22, 0, TAU); c.fill(); c.lineWidth = 5.5; c.beginPath(); c.moveTo(ex - er * 1.4, ey - er * 1.35); c.lineTo(ex + er * 1.6, ey - er * .55); c.stroke(); }
  c.fillStyle = INK; c.beginPath(); c.ellipse(M.nose[0] * L, M.nose[1] * L, 4.5, 2.6, -.3, 0, TAU); c.fill();
  c.restore();

  leg(false); arm(false);
  c.restore();
}

// ---------- Arenas ----------
function rand(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const ARENAS = {
  jungle: { name: 'Jungle River', sky: ['#1d6f8f', '#8fd0b8', '#ffe9a8'], sun: ['#fff6cf', .68, .3, 60], hill: ['#6fb39a', '#3f8a72'], tree: '#1c5a48', dark: '#0f3a32', ground: ['#8aa84a', '#5d7a32', '#34501f'], grass: '#a9c95a', dust: '#c9c98a' },
  volcano: { name: 'Volcano Ridge', sky: ['#2b0f22', '#8e2b2a', '#ff9a45'], sun: ['#ffd27a', .3, .42, 44], hill: ['#6e2a30', '#46202b'], tree: '#2b151e', dark: '#1a0d14', ground: ['#80564a', '#553731', '#2c1d1f'], grass: '#b06a3c', dust: '#d0a080', lava: 1 },
  night: { name: 'Moonlit Canyon', sky: ['#0b1437', '#27407f', '#8a7fc0'], sun: ['#f4f1da', .72, .24, 48], hill: ['#3b4a86', '#2a3768'], tree: '#16224a', dark: '#0d1633', ground: ['#5f6a9a', '#434d7c', '#252c52'], grass: '#8d9bd0', dust: '#a9b2dc', stars: 1 },
};
const LW = 2600, HZ = 520;                       // layer width; horizon row in the far layers
function canvas(w, h) { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; }
const built = {};
function arena(id) {
  if (built[id]) return built[id];
  for (const k in built) delete built[k];        // keep one arena in memory
  const A = ARENAS[id], r = rand(id.length * 977 + 13), L = {};
  L.sky = canvas(1600, 900); let c = L.sky.getContext('2d');
  let g = c.createLinearGradient(0, 0, 0, 620); g.addColorStop(0, A.sky[0]); g.addColorStop(.6, A.sky[1]); g.addColorStop(1, A.sky[2]); c.fillStyle = g; c.fillRect(0, 0, 1600, 900);
  if (A.stars) { c.fillStyle = '#fff'; for (let i = 0; i < 170; i++) { c.globalAlpha = r(); c.fillRect(r() * 1600, r() * 420, 2 + r() * 1.5, 2 + r()); } c.globalAlpha = 1; }
  const [sc, sx, sy, sr] = A.sun; g = c.createRadialGradient(sx * 1600, sy * 900, sr * .6, sx * 1600, sy * 900, sr * 6); g.addColorStop(0, sc); g.addColorStop(.18, sc + '66'); g.addColorStop(1, sc + '00'); c.fillStyle = g; c.fillRect(0, 0, 1600, 900); c.fillStyle = sc; c.beginPath(); c.arc(sx * 1600, sy * 900, sr, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 8; i++) { const x = r() * 1600, y = 60 + r() * 260; c.beginPath(); for (let k = 0; k < 6; k++) { const Y = y + r() * 14; c.moveTo(x + k * 34 + 50, Y); c.ellipse(x + k * 34, Y, 50, 13, 0, 0, TAU); } c.fill(); }

  L.far = canvas(LW, 560); c = L.far.getContext('2d');
  for (let lay = 0; lay < 2; lay++) {
    if (lay === 0 && A.lava) { const vx = 1420; c.fillStyle = '#4b1d28'; c.beginPath(); c.moveTo(vx - 480, 560); c.quadraticCurveTo(vx - 150, 360, vx - 75, 90); c.lineTo(vx + 75, 90); c.quadraticCurveTo(vx + 150, 360, vx + 480, 560); c.fill();
      g = c.createRadialGradient(vx, 80, 5, vx, 80, 210); g.addColorStop(0, '#ffd35a'); g.addColorStop(.3, '#ff6a2688'); g.addColorStop(1, '#ff6a2600'); c.fillStyle = g; c.fillRect(vx - 220, 0, 440, 300);
      c.strokeStyle = '#ff7a2a'; c.lineWidth = 13; c.lineCap = 'round'; for (const d of [-1, .15, 1]) { c.beginPath(); let X = vx + d * 40, Y = 92; c.moveTo(X, Y); while (Y < 420) { Y += 34; X += d * 17 + (r() - .5) * 34; c.lineTo(X, Y); } c.stroke(); } }
    c.fillStyle = A.hill[lay]; c.beginPath(); c.moveTo(0, 560); let x = 0, up = 1; const low = A.lava ? 90 : 0;
    while (x < LW + 120) { const y = up ? HZ - 150 - r() * 210 + lay * 105 + low : HZ - 40 - r() * 70 + lay * 20; c.lineTo(x, y); if (id === 'night') c.lineTo(x + 70 + r() * 80, y + 8); x += 90 + r() * 110; up ^= 1; }
    c.lineTo(LW, 560); c.fill();
  }
  L.mid = canvas(LW, 560); c = L.mid.getContext('2d'); c.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = r() * LW, h = 170 + r() * 230, w = 9 + r() * 10; c.fillStyle = c.strokeStyle = i > 24 ? A.dark : A.tree;
    if (id === 'night') { const ww = 45 + r() * 90, hh = h * .62; c.beginPath(); c.moveTo(x - ww, 560); c.lineTo(x - ww * .7, HZ - hh); c.lineTo(x + ww * .6, HZ - hh - 12 + r() * 24); c.lineTo(x + ww, 560); c.fill(); continue; }
    const b = (r() - .5) * 70; c.lineWidth = w; c.beginPath(); c.moveTo(x, 560); c.quadraticCurveTo(x, HZ - h * .5, x + b, HZ - h); c.stroke();
    if (A.lava) { c.lineWidth = w * .45; for (let k = 0; k < 5; k++) { const y = HZ - h * (.45 + k * .12); c.beginPath(); c.moveTo(x + b * .5, y); c.lineTo(x + b * .5 + (k % 2 ? 1 : -1) * (30 + r() * 45), y - 35 - r() * 30); c.stroke(); } }
    else for (let k = 0; k < 11; k++) { const q = PI + k / 10 * PI, l = 80 + r() * 50; c.lineWidth = 9; c.beginPath(); c.moveTo(x + b, HZ - h); c.quadraticCurveTo(x + b + Math.cos(q) * l * .7, HZ - h + Math.sin(q) * l * .75 - 16, x + b + Math.cos(q) * l, HZ - h + Math.sin(q) * l * .35 + 32); c.stroke(); }
  }
  c.fillStyle = A.dark; c.beginPath(); c.moveTo(0, 560); c.lineTo(0, HZ - 20); for (let x = 0; x <= LW; x += 26) c.quadraticCurveTo(x + 13, HZ - 62 - r() * 34, x + 26, HZ - 12 - r() * 16); c.lineTo(LW, 560); c.fill();

  L.ground = canvas(LW, 560); c = L.ground.getContext('2d'); c.lineCap = 'round';
  g = c.createLinearGradient(0, 0, 0, 420); g.addColorStop(0, A.ground[0]); g.addColorStop(.4, A.ground[1]); g.addColorStop(1, A.ground[2]); c.fillStyle = g; c.fillRect(0, 0, LW, 560);
  if (id === 'jungle') { c.fillStyle = '#4fa7b5'; c.fillRect(0, 8, LW, 30); c.fillStyle = 'rgba(255,255,255,.5)'; for (let i = 0; i < 90; i++) c.fillRect(r() * LW, 11 + r() * 23, 18 + r() * 50, 2.5); }
  for (let i = 0; i < 420; i++) { const y = 45 + r() * 500, s = .4 + y / 300; c.globalAlpha = .12 + r() * .2; c.fillStyle = r() < .5 ? A.ground[2] : A.ground[0]; c.beginPath(); c.ellipse(r() * LW, y, 34 * s * r() + 6, 6 * s * r() + 2, 0, 0, TAU); c.fill(); } c.globalAlpha = 1;
  if (A.lava) for (let i = 0; i < 20; i++) { let x = r() * LW, y = 60 + r() * 420; c.strokeStyle = '#ff7a2a'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 4; k++) c.lineTo(x += 18 + r() * 34, y += (r() - .5) * 22); c.stroke(); c.strokeStyle = '#ffd35a'; c.lineWidth = 1.5; c.stroke(); }
  for (let i = 0; i < 190; i++) { const x = r() * LW, y = 44 + Math.pow(r(), 1.2) * 480, s = .5 + y / 330; c.strokeStyle = A.grass; c.globalAlpha = .75; c.lineWidth = 2.6 * s; c.beginPath(); for (let k = -2; k < 3; k++) { c.moveTo(x + k * 4 * s, y); c.quadraticCurveTo(x + k * 5 * s, y - 10 * s, x + k * 9 * s, y - (15 + r() * 10) * s); } c.stroke(); } c.globalAlpha = 1;
  for (let i = 0; i < 26; i++) { const x = r() * LW, y = i % 2 ? 46 + r() * 14 : 330 + r() * 160, s = 14 + r() * 26; c.fillStyle = A.ground[2]; c.beginPath(); c.ellipse(x, y, s * 1.35, s * .8, 0, PI, TAU); c.fill(); c.fillStyle = A.ground[0]; c.beginPath(); c.ellipse(x - s * .2, y - s * .18, s * .85, s * .42, 0, PI, TAU); c.fill(); }
  return built[id] = L;
}
// cam: {x, zoom, gy}; gy is the screen row of the back edge of the fighting area.
function backdrop(c, id, cam, vw, vh) {
  const L = arena(id), hz = cam.gy - 62 * cam.zoom, k = Math.max(vw / 1600, vh / 900, hz / 560), off = cam.x - 850;
  c.drawImage(L.sky, (vw - 1600 * k) / 2, Math.min(0, hz - 560 * k), 1600 * k, 900 * k);
  const z1 = .75 + cam.zoom * .3, z2 = .5 + cam.zoom * .55;
  c.drawImage(L.far, vw / 2 - LW * z1 / 2 - off * .16, hz - HZ * z1 + 6, LW * z1, 560 * z1);
  c.drawImage(L.mid, vw / 2 - LW * z2 / 2 - off * .42 * cam.zoom, hz - HZ * z2 + 8, LW * z2, 560 * z2);
  c.drawImage(L.ground, vw / 2 - (LW / 2 + off) * cam.zoom, hz, LW * cam.zoom, Math.max(560 * cam.zoom, vh - hz));
}
G.ART = { DINOS, ARENAS, dino, rest, target, backdrop, spike, clamp, mix, TAU };
})(window);
