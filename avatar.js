/* Daily Voice: richer cartoon people, drawn on the phone.
   A small 3D skeleton (hands and feet are targets, elbows and knees are worked out) drawn as soft shaded shapes.
   Faces come from a "look": plain numbers and colors, so no photo is ever stored here.
   Not used by the app yet; see tests/avatar-sample.mjs for the sample video. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

  // ---------- Color ----------
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mixCache = new Map();
  function mix(a, b, k) {
    const key = a + b + k.toFixed(3);
    let v = mixCache.get(key);
    if (!v) {
      const p = rgb(a), q = rgb(b);
      v = '#' + p.map((x, i) => Math.round(clamp(lerp(x, q[i], k), 0, 255)).toString(16).padStart(2, '0')).join('');
      if (mixCache.size > 4000) mixCache.clear();
      mixCache.set(key, v);
    }
    return v;
  }
  const alpha = (h, a) => { const p = rgb(h); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; };
  const skinTone = (s) => ({ base: s, dark: mix(s, '#6b1f2a', 0.36), mid: mix(s, '#a3392f', 0.16), light: mix(s, '#fff1d6', 0.36) });
  // Pale cloth gets gentler shadows, or white shirts look striped.
  const cloth = (s) => { const p = rgb(s), k = 1 - 0.5 * Math.pow((p[0] + p[1] + p[2]) / 765, 3); return { base: s, dark: mix(s, '#140f38', 0.42 * k), mid: mix(s, '#1b1545', 0.2 * k), light: mix(s, '#dfe8ff', 0.17) }; };

  // ---------- Shapes ----------
  // A smooth curve through points. Closed shapes join up.
  function spline(c, pts, closed, k) {
    k = k == null ? 1 / 6 : k;
    const n = pts.length, at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2);
      c.bezierCurveTo(b[0] + (d[0] - a[0]) * k, b[1] + (d[1] - a[1]) * k, d[0] - (e[0] - b[0]) * k, d[1] - (e[1] - b[1]) * k, d[0], d[1]);
    }
    if (closed) c.closePath();
  }
  function shape(c, pts, fill) { c.beginPath(); spline(c, pts, true); if (fill) { c.fillStyle = fill; c.fill(); } }
  function line(c, pts, col, w) { c.beginPath(); spline(c, pts, false); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }
  function oval(c, x, y, rx, ry, fill, rot) { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU); c.fillStyle = fill; c.fill(); }
  // Older iPhones have no roundRect of their own.
  function roundRect(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  // A soft round glow or shadow.
  function soft(c, x, y, rx, ry, col, a) {
    if (a <= 0.003) return;
    c.save(); c.translate(x, y); c.scale(Math.max(0.01, rx), Math.max(0.01, ry));
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, alpha(col, a)); g.addColorStop(0.5, alpha(col, a * 0.55)); g.addColorStop(1, alpha(col, 0));
    c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
  }
  // Points along a bent limb, with the joint rounded off.
  function bend(a, b, d, n) {
    const out = [], r = 0.32;
    const p1 = [lerp(b[0], a[0], r), lerp(b[1], a[1], r)], p2 = [lerp(b[0], d[0], r), lerp(b[1], d[1], r)];
    out.push(a, [lerp(a[0], p1[0], 0.5), lerp(a[1], p1[1], 0.5)]);
    for (let i = 0; i <= n; i++) { const k = i / n, q = 1 - k; out.push([q * q * p1[0] + 2 * q * k * b[0] + k * k * p2[0], q * q * p1[1] + 2 * q * k * b[1] + k * k * p2[1]]); }
    out.push([lerp(p2[0], d[0], 0.5), lerp(p2[1], d[1], 0.5)], d);
    return out;
  }
  // A tube with a rounded, shaded look: thinner, lighter copies stacked toward the light.
  function tube(c, pts, wAt, tone, o) {
    o = o || {};
    const n = o.n || 15, m = pts.length, nor = [];
    for (let i = 0; i < m; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; nor.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]); }
    for (let k = 0; k < n; k++) {
      const f = k / (n - 1), sc = 1 - f * 0.86;
      const col = f < 0.5 ? mix(tone.dark, tone.base, f * 2) : mix(tone.base, tone.light, (f - 0.5) * 1.5);
      c.beginPath();
      const P = (i, s) => { const w = wAt(i / (m - 1)); return [pts[i][0] - w * f * 0.34 + nor[i][0] * w * sc * s, pts[i][1] - w * f * 0.22 + nor[i][1] * w * sc * s]; };
      for (let i = 0; i < m; i++) { const p = P(i, 1); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
      for (let i = m - 1; i >= 0; i--) { const p = P(i, -1); c.lineTo(p[0], p[1]); }
      c.closePath(); c.fillStyle = col; c.fill();
      [[0, o.cap0 !== false], [m - 1, o.cap1 !== false]].forEach(([i, on]) => { if (!on) return; const w = wAt(i / (m - 1)); c.beginPath(); c.arc(pts[i][0] - w * f * 0.34, pts[i][1] - w * f * 0.22, Math.max(0.01, w * sc), 0, TAU); c.fill(); });
    }
  }

  // ---------- Looks ----------
  const LOOK = {
    skin: '#d99a6c', hairColor: '#2a1d1c', eyeColor: '#5a3420', lip: '#b5564f', // lens and frame colors: glassTint, frame
    faceW: 1, jaw: 1, chin: 1, cheek: 1, eye: 1, eyeOpen: 1, eyeGap: 1, brow: 1, browY: 0, fringe: 0, nose: 1, noseL: 1, ear: 1, mouth: 1,
    hair: 'short', hairline: 0, grey: 0, beard: 'none', glasses: 'none',
    collar: '', glassTint: '', frame: '#1d1a26',
    outfit: 'polo', shirt: '#8fb9e6', jacket: '#2b3247', trim: '#8c7a5e', chain: false, pants: '#3a4766', shoes: '#f0ece4', build: 1, head: 1
  };
  const FACE = { smile: 0.45, open: 0, wide: 0, blink: 0, squint: 0, browUp: 0, frown: 0, lookX: 0, lookY: 0, round: 0 };
  const POSE = {
    x: 0, y: 0, yaw: 0, lean: 0, roll: 0, twist: 0, breathe: 0,
    lh: [-17, 43, 3], rh: [17, 43, 3], lf: [-6, 0, 0], rf: [6, 0, 0], lt: 0, rt: 0,
    lhs: 0, rhs: 0, la: null, ra: null, hy: 0, hp: 0, hr: 0, sway: 0
  };

  // ---------- Skeleton ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  // Where the elbow or knee goes, given both ends and the way it should point.
  function joint(a, d, l1, l2, pole) {
    let v = sub(d, a), L = len(v) || 0.001;
    if (L > (l1 + l2) * 0.998) { const k = (l1 + l2) * 0.998 / L; d = [a[0] + v[0] * k, a[1] + v[1] * k, a[2] + v[2] * k]; v = sub(d, a); L = len(v); }
    const n = v.map(q => q / L), dt = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2];
    let p = [pole[0] - n[0] * dt, pole[1] - n[1] * dt, pole[2] - n[2] * dt]; const pl = len(p) || 1; p = p.map(q => q / pl);
    const h = (l1 * l1 - l2 * l2 + L * L) / (2 * L), r = Math.sqrt(Math.max(0, l1 * l1 - h * h));
    return [[a[0] + n[0] * h + p[0] * r, a[1] + n[1] * h + p[1] * r, a[2] + n[2] * h + p[2] * r], d];
  }

  // Draws a person with feet at (x, y); s is pixels per unit, about 105 units tall.
  function person(c, x, y, s, look, pose, face, o) {
    look = Object.assign({}, LOOK, look); pose = Object.assign({}, POSE, pose); face = Object.assign({}, FACE, face); o = o || {};
    const sk = skinTone(look.skin), sh = cloth(look.shirt), pa = cloth(look.pants);
    const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), b = look.build;
    // Body space to the picture. Things nearer the viewer sit a little lower.
    const pj = (p) => { const X = p[0] * cy + p[2] * sy, Z = -p[0] * sy + p[2] * cy; return [X, -p[1] + Z * 0.14, Z]; };
    c.save(); c.translate(x + pose.x * s, y); c.scale(s, s);
    if (!o.noShadow) { soft(c, 3, 1, 25, 5.5, '#140c30', 0.38); }
    const hipH = 46 + pose.y, lean = pose.lean;
    const up = (px, h, pz) => { const k = h / 30; return [px + pose.roll * h, hipH + h, pz + lean * h + 0 * k]; };
    const tw = (px, pz, a) => [px * Math.cos(a) + pz * Math.sin(a), -px * Math.sin(a) + pz * Math.cos(a)];
    const long = look.outfit === 'jacket', slv = long ? cloth(look.jacket) : sh, trim = cloth(look.trim), shX = (long ? 12.2 : 11.6) * b;
    const [lsx, lsz] = tw(-shX, 0, pose.twist), [rsx, rsz] = tw(shX, 0, pose.twist);
    const sd = lerp(25.6, 24.6, smooth((Math.abs(sy) - 0.2) / 0.5)), LS = up(lsx, sd + pose.breathe * 0.5, lsz), RS = up(rsx, sd + pose.breathe * 0.5, rsz);
    const LH = [-5, hipH + 1, 0], RH = [5, hipH + 1, 0];

    const legs = [[LH, pose.lf, pose.lt], [RH, pose.rf, pose.rt]].map(([hip, f, t]) => {
      const [knee, ank] = joint(hip, [f[0], f[1] + 5, f[2]], 21.5, 21.5, [hip[0] * 0.05, 0, 1]);
      return { a: pj(hip), k: pj(knee), f: pj(ank), ank, t, z: pj(ank)[2] + pj(hip)[2] * 2 };
    }).sort((p, q) => p.z - q.z);
    const arms = [[LS, pose.lh, pose.lhs, -1, pose.la], [RS, pose.rh, pose.rhs, 1, pose.ra]].map(([S, h, hs, side, ang]) => {
      const [el, hd] = joint(S, h, 16, 15.5, [side * 0.5, -0.85, -0.55]);
      const A = pj(S), E = pj(el), D = pj(hd);
      return { S: A, E, D, hs, side, ang, front: Math.abs(sy) > 0.45 ? A[2] > 0 : D[2] > 5 && Math.abs(D[0]) < 14 };
    });

    const drawLeg = (L, far) => {
      const tone = far ? { base: pa.mid, dark: pa.dark, light: pa.base } : pa;
      // Shoe first, trousers over it.
      const T = L.t, h3 = [L.ank[0], L.ank[1] - 2.3 + Math.sin(T) * -3.2, L.ank[2] - 3 * Math.cos(T)], t3 = [L.ank[0] * 1.12, L.ank[1] - 2.6 + Math.sin(T) * 8.5, L.ank[2] + 8.8 * Math.cos(T)];
      const hl = pj(h3), to = pj(t3), so = cloth(look.shoes);
      const st = far ? { base: so.mid, dark: so.dark, light: so.base } : so;
      tube(c, [[hl[0], hl[1] + 1.5], [to[0], to[1] + 1.5]], () => 2.5, { base: '#e6dccb', dark: '#8d8290', light: '#f4ecdf' }, { n: 5 });
      tube(c, [[hl[0], hl[1] - 1], [L.f[0], L.f[1] - 0.8]], () => 3, st, { n: 7 });
      tube(c, [[L.f[0], L.f[1] - 0.5], [lerp(hl[0], to[0], 0.4), lerp(hl[1], to[1], 0.4) - 0.6], [to[0], to[1]]], (k) => lerp(3.9, 3.1, k), st, { n: 7 });
      c.save(); c.globalAlpha = 0.5;
      for (let i = 0; i < 3; i++) { const k = 0.42 + i * 0.14, px = lerp(hl[0], to[0], k), py = lerp(hl[1], to[1], k) - 3.4 + i * 0.35; line(c, [[px - 1.3, py + 0.3], [px, py - 0.2], [px + 1.3, py + 0.3]], '#7d7890', 0.5); }
      c.restore();
      const pts = bend(L.a, L.k, [L.f[0], L.f[1] - 1.5], 12);
      tube(c, pts, (k) => lerp(6.7 * b, 4.1, Math.pow(k, 0.7)), tone, { cap1: false });
      const e = pts[pts.length - 1], d = pts[pts.length - 2], an = Math.atan2(e[1] - d[1], e[0] - d[0]);
      c.save(); c.translate(e[0], e[1]); c.rotate(an - Math.PI / 2);
      c.fillStyle = tone.dark; c.beginPath(); c.ellipse(0, 0, 4.1, 1.4, 0, 0, TAU); c.fill();
      c.fillStyle = tone.light; c.beginPath(); roundRect(c, -4.3, -2.6, 8.6, 2.8, 1); c.fill(); c.restore();
      const kn = pts[8]; line(c, [[kn[0] - 3.4, kn[1] - 1], [kn[0], kn[1] + 0.6], [kn[0] + 3, kn[1] - 0.8]], alpha(tone.dark, 0.5), 0.6);
    };
    // An arm that crosses the chest is drawn twice: all of it behind the body, then from the elbow down in front.
    const drawArm = (A, far, part) => {
      const tone = far ? { base: slv.mid, dark: slv.dark, light: slv.base } : slv;
      const skT = far ? { base: sk.mid, dark: sk.dark, light: sk.base } : sk;
      const lower = part === 'lower', pts = bend(A.S, A.E, A.D, 14), m = pts.length;
      const paw = () => { if (part !== 'upper') hand(c, A.D, A.ang == null ? Math.atan2(A.D[1] - A.E[1], A.D[0] - A.E[0]) : A.ang, A.hs, A.side, skT, o.grip && o.grip[A.side < 0 ? 0 : 1]); };
      const toViewer = A.D[2] - A.E[2] > 9;
      if (!toViewer) paw();
      const cuff = (at, back, w, col) => { const an = Math.atan2(at[1] - back[1], at[0] - back[0]); c.save(); c.translate(at[0], at[1]); c.rotate(an); const g = c.createLinearGradient(0, -w, 0, w); g.addColorStop(0, col.light); g.addColorStop(0.45, col.base); g.addColorStop(1, col.dark); c.fillStyle = g; c.beginPath(); roundRect(c, -1.4, -w, 3, w * 2, 1.2); c.fill(); c.restore(); };
      // Part of a limb, keeping the width it has in the whole.
      const run = (q, i0, w, t) => { const f0 = i0 / (q.length - 1); tube(c, q.slice(i0), (k) => w(lerp(f0, 1, k)), t, { cap0: i0 !== 2, cap1: !long }); };
      if (long) {
        const end = [lerp(A.E[0], A.D[0], 0.9), lerp(A.E[1], A.D[1], 0.9)], q = bend(A.S, A.E, end, 14);
        run(q, lower ? 8 : 0, (k) => lerp(5.2 * b, 3.5, Math.pow(k, 0.7)), tone);
        cuff(q[q.length - 1], q[q.length - 2], 3.6, trim);
        const el = q[8]; if (!lower) [[-1.2, 0], [1.4, 0.8]].forEach(z => line(c, [[el[0] - 2.8, el[1] - 1.6 + z[0]], [el[0], el[1] - 0.4 + z[0]], [el[0] + 2.4, el[1] - 1.2 + z[0]]], alpha(tone.dark, 0.6), 0.5));
        // The tan yoke runs over the shoulder.
        if (!lower) { const y1 = [lerp(A.S[0], A.E[0], 0.24), lerp(A.S[1], A.E[1], 0.24)], tr = far ? { base: trim.mid, dark: trim.dark, light: trim.base } : trim; tube(c, [A.S, y1], () => 5.35 * b, tr, { cap1: false }); const an = Math.atan2(y1[1] - A.S[1], y1[0] - A.S[0]) + Math.PI / 2, r = 5.3 * b; line(c, [[y1[0] - Math.cos(an) * r, y1[1] - Math.sin(an) * r], [y1[0] + Math.cos(an) * r, y1[1] + Math.sin(an) * r]], alpha('#140c30', 0.4), 0.7); }
      } else {
        run(pts, lower ? 7 : 2, (k) => lerp(4 * b, 2.4, k), skT);
        if (A.side < 0) { const X = lerp(A.E[0], A.D[0], 0.7), Y = lerp(A.E[1], A.D[1], 0.7), a = Math.atan2(A.D[1] - A.E[1], A.D[0] - A.E[0]); c.save(); c.translate(X, Y); c.rotate(a); c.fillStyle = '#2a2733'; c.beginPath(); roundRect(c, -1, -2.8, 2, 5.6, 0.8); c.fill(); oval(c, 0, -0.4, 1.6, 1.6, '#e9edf5'); oval(c, 0, -0.4, 1.2, 1.2, '#3b4560'); c.restore(); }
        if (!lower) {
          const e = [lerp(A.S[0], A.E[0], 0.72), lerp(A.S[1], A.E[1], 0.72)];
          tube(c, [A.S, [lerp(A.S[0], e[0], 0.5), lerp(A.S[1], e[1], 0.5)], e], (k) => lerp(5.2, 4.9, k) * b, tone, { cap1: false });
          cuff(e, A.S, 4.95 * b, tone);
        }
      }
      if (toViewer) paw();
    };
    const sideOn = Math.abs(sy) > 0.45;

    if (!o.bust) { drawLeg(legs[0], Math.abs(sy) > 0.35); drawLeg(legs[1], false); }
    arms.forEach(a => { if (!a.front) drawArm(a, Math.abs(sy) > 0.5); else if (!sideOn) drawArm(a, false, 'upper'); });
    torso(c, look, pose, { pj, up, cy, sy, sh, sk, b, hipH, long, slv, trim });
    // Neck and head turn a bit on their own.
    const nk = pj(up(0, 29, 0.5)), hd = pj(up(0, 47, 2.2));
    const HR = 12 * look.head, hyaw = clamp(pose.yaw + pose.hy, -0.62, 0.62);
    const hc = [hd[0] + Math.sin(hyaw) * 1.2 + pose.hr * 6, hd[1] + pose.hp * 2.5];
    tube(c, [[nk[0], nk[1] - 1], [lerp(nk[0], hc[0], 0.5), lerp(nk[1], hc[1], 0.45)]], () => 5 * b, { base: sk.mid, dark: sk.dark, light: sk.base }, { cap0: true, cap1: false });
    collar(c, look, nk, { sh, sk, sy, cy, b, long, slv, trim });
    // Hands near the face, or holding something, go in front of the head.
    const front = arms.filter(a => a.front), late = (a) => o.held || a.D[1] <= nk[1] + 2, part = sideOn ? undefined : 'lower';
    front.forEach(a => { if (!late(a)) drawArm(a, false, part); });
    c.save(); c.translate(hc[0], hc[1]); c.rotate(pose.hr); c.scale(HR, HR);
    head(c, look, face, hyaw, pose.hp, pose.sway, sk);
    c.restore();
    if (o.held) o.held(c, arms.map(a => a.D));
    front.forEach(a => { if (late(a)) drawArm(a, false, part); });
    c.restore();
    return { head: [x + (pose.x + hc[0]) * s, y + hc[1] * s, HR * s] };
  }

  function torso(c, look, pose, k) {
    const { pj, up, cy, sy, b } = k, sh = k.long ? k.slv : k.sh, polo = k.sh, tr = k.trim;
    const half = (w, d) => Math.hypot(w * cy, d * sy), fat = k.long ? 1.05 : 1.02;
    const row = (h, w, d) => { const p = pj(up(0, h, 0)), q = half(w * b, d) * fat; return [p[0], p[1], q]; };
    const br = pose.breathe * 0.35;
    const R = [row(31, 6, 5.5), row(29, 13.2, 6.6), row(20, 13.4 + br, 9.4), row(10, 11.9, 9.4), row(0, 11.8, 9.2), row(k.long ? -7 : -3, 12.5, 9.4)];
    const sway = pose.sway * 1.2; R[4][0] += sway * 0.4; R[5][0] += sway;
    const pts = R.map(r => [r[0] + r[2], r[1]]).concat([[R[5][0], R[5][1] + 1.4]], R.slice().reverse().map(r => [r[0] - r[2], r[1]]));
    shape(c, pts);
    const g = c.createLinearGradient(-14, -8, 15, 6); g.addColorStop(0, sh.light); g.addColorStop(0.3, sh.base); g.addColorStop(0.7, sh.mid); g.addColorStop(1, sh.dark);
    c.fillStyle = g; c.fill();
    c.save(); c.clip();
    // Points on the front of the body, so details slide round as it turns.
    const f = (h, x) => { const p = pj(up(x, h, lerp(9.4, 7, clamp(h / 30, 0, 1)) * Math.sqrt(Math.max(0, 1 - (x / 14) * (x / 14))))); return [p[0] + (h < 2 ? sway : 0), -(k.hipH + h) - p[1] * 0]; };
    const poly = (ps, col) => { c.beginPath(); ps.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fillStyle = col; c.fill(); };
    if (k.long) {
      // Tan yoke over the shoulders, the open zip and the polo underneath.
      poly([f(33, -14), f(33, 14), f(20.5, 13.6), f(19, 7), f(18.4, 0), f(19, -7), f(20.5, -13.6)], tr.base);
      soft(c, 12, -(k.hipH + 25), 9, 12, '#140c30', 0.35);
      line(c, [f(20.3, -13.6), f(18.8, -7), f(18.2, 0), f(18.8, 7), f(20.3, 13.6)], alpha('#140c30', 0.4), 0.9);
      line(c, [f(21.4, -13.6), f(19.9, -7), f(19.3, 0), f(19.9, 7), f(21.4, 13.6)], alpha(tr.dark, 0.5), 0.25);
      if (cy > 0.1) {
        const L = [f(33, -6), f(22, -4.2), f(8, -2.2), f(-9, -2.6)], Q = [f(33, 6), f(22, 4.2), f(8, 2.2), f(-9, 2.6)];
        poly(L.concat(Q.slice().reverse()), polo.base); soft(c, L[1][0] + 1, L[1][1] + 5, 4, 16, '#140c30', 0.4);
        line(c, [f(29, 0.2), f(10, 0.2)], alpha(polo.dark, 0.45), 0.3);
        [26, 21.5].forEach(h => { const p = f(h, -0.9); oval(c, p[0], p[1], 0.6 * cy, 0.6, '#fbf8f2'); });
        [L, Q].forEach((q, i) => { line(c, q, sh.dark, 1.9); line(c, q, '#c9a24c', 0.75); c.save(); c.setLineDash([0.35, 0.6]); line(c, q, '#6d5320', 0.75); c.restore(); });
      }
      [-1, 1].forEach(d => { const a = f(7, d * 10.5), e = f(-1, d * 6.4); line(c, [a, e], alpha(sh.dark, 0.9), 1.1); line(c, [[a[0], a[1] - 0.5], [e[0], e[1] - 0.5]], alpha(sh.light, 0.5), 0.3); });
    } else {
      line(c, [f(29, 1.6), f(17, 1.6), f(16.4, -1.6), f(29, -1.6)], alpha(sh.dark, 0.4), 0.35);
      [26, 22.4, 18.8].forEach(h => { const p = f(h, 0); oval(c, p[0], p[1], 0.62 * cy, 0.62, '#fbf8f2'); });
    }
    [[-12, 6, -8, 4], [12, 7, 7.5, 4], [-12.5, 23, -9.5, 18], [12.5, 23, 9.5, 18], [11.5, 13, 8, 11], [-11, 13.5, -8, 12]].forEach(q => { const a = f(q[1], q[0]), e = f(q[3], q[2]); line(c, [a, [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2 + 0.8], e], alpha(sh.dark, 0.4), 0.7); });
    soft(c, R[0][0] + 2, R[0][1] + 3, 11, 6, '#140c30', 0.4);
    soft(c, R[5][0] + 12, R[4][1], 10, 24, '#140c30', 0.25);
    c.restore();
  }
  function collar(c, look, nk, k) {
    const { sh, sk, sy, cy, b } = k, x = nk[0] + sy * 1.5, y = nk[1] - 0.6;
    const flap = (pts, tone, d) => { c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); const g = c.createLinearGradient(pts[0][0], y, pts[2][0], y + 9); g.addColorStop(0, d < 0 ? tone.light : tone.base); g.addColorStop(1, d < 0 ? tone.base : tone.mid); c.fillStyle = g; c.strokeStyle = d < 0 ? tone.base : tone.mid; c.lineJoin = 'round'; c.lineWidth = 1.1; c.stroke(); c.fill(); };
    // The bare V under the chin, and a chain if they wear one.
    c.save(); c.beginPath(); c.moveTo(x - 4.6, y - 2); c.lineTo(x + 4.6 , y - 2); c.lineTo(x + sy * 1.2, y + 6.3); c.closePath(); c.fillStyle = sk.mid; c.fill(); c.clip(); soft(c, x + 1, y - 1.5, 7, 5, sk.dark, 0.9);
    if (look.chain) line(c, [[x - 4.4, y - 1], [x - 1.8, y + 3.2], [x + sy, y + 4.2], [x + 1.8, y + 3.2], [x + 4.4, y - 1]], '#d9aa4a', 0.42);
    c.restore();
    const sq = (d) => clamp(cy + d * sy * 0.45, 0.3, 1.1);
    [-1, 1].forEach(d => { const q = sq(d), X = (v) => x + d * v * q; if (k.long) flap([[X(6 * b), y - 3.6], [X(10.5 * b), y - 0.4], [X(12.2 * b), y + 6.5], [X(8.6), y + 11], [X(4.4), y + 7]], k.trim, d); if (k.long) line(c, [[X(9.4), y + 0.4], [X(10.8), y + 6.2], [X(8.3), y + 9.4], [X(5.4), y + 6.6]], alpha(k.trim.dark, 0.5), 0.28); });
    [-1, 1].forEach(d => { const q = sq(d), X = (v) => x + d * v * q; flap([[X(4.9 * b), y - 3.2], [X(6.6 * b), y - 0.6], [X(6.6), y + 5], [X(3.4), y + 6.6], [X(0.9), y + 6.2], [X(3.9), y + 0.6]], sh, d); if (look.collar) flap([[X(4.6 * b), y - 3], [X(5.4 * b), y - 1], [X(4.4), y + 1.6], [X(1.4), y + 5.6], [X(0.9), y + 5.4], [X(3.7), y + 0.4]], cloth(look.collar), d); line(c, [[X(6), y + 4.7], [X(3.3), y + 6], [X(1.5), y + 5.8]], alpha(sh.dark, 0.5), 0.25); });
  }

  // hs: 0 relaxed, 1 open with spread fingers, 2 holding something.
  function hand(c, at, ang, hs, side, sk, grip) {
    c.save(); c.translate(at[0], at[1]); c.rotate(ang);
    const open = clamp(hs, 0, 1), hold = clamp(hs - 1, 0, 1);
    const flip = grip || side; c.scale(1, flip);
    const fan = lerp(0.1, 0.3, open) * (1 - hold), L = lerp(4.3, 5.1, open) * (1 - hold * 0.45), curl = lerp(0.55, 0.05, open) + hold * 1.1;
    const fin = (y, a, l, w) => { const p = [1.8 + 2.9, y], q = [p[0] + Math.cos(a) * l * 0.55, p[1] + Math.sin(a) * l * 0.55], r = [q[0] + Math.cos(a + curl * 0.8) * l * 0.5, q[1] + Math.sin(a + curl * 0.8) * l * 0.5]; tube(c, [[2.2, y * 0.8], p, q, r], (k) => w * lerp(1, 0.84, k), sk, { n: 5 }); };
    const th = lerp(-0.45, -1.0, open);
    if (!hold) tube(c, [[1, -1.4], [2.7, -2.7 - open * 0.6], [2.7 + Math.cos(th) * 3.2, -2.7 - open * 0.6 + Math.sin(th) * 2.6]], (k) => lerp(1.4, 1.02, k), sk, { n: 5 });
    [[2.0, fan * 1.5, 0.8, 0.92], [0.75, fan * 0.5, 0.96, 1.02], [-0.6, -fan * 0.5, 1, 1.06], [-1.9, -fan * 1.5, 0.93, 1.02]].forEach(f => fin(f[0], f[1], L * f[2], f[3]));
    tube(c, [[0, 0], [2, 0], [4.2, 0]], (k) => lerp(2.5, 3.05, k), sk, { n: 7 });
    if (hold) tube(c, [[1.6, -2], [4, -3.1], [6.4, -2.4]], (k) => lerp(1.4, 1.1, k), sk, { n: 5 });
    c.restore();
  }

  // ---------- Head ----------
  // Drawn at size 1: about 0.92 to each side, -1.1 at the top, 1.08 at the chin. Features sit on a ball, so the face can turn.
  function head(c, look, face, yaw, pitch, sway, sk) {
    const Y = clamp(yaw, -0.62, 0.62), s = Math.sin(Y), fw = look.faceW;
    const pt = (lon, lat) => [0.92 * fw * Math.sin(lon + Y) * Math.cos(lat * 0.6), 0.02 - 1.13 * Math.sin(lat - pitch * 0.45)];
    const sx = (lon) => Math.max(0.12, Math.cos(lon + Y));
    const hairC = mix(look.hairColor, '#b9b4bb', look.grey * 0.8), hc = { base: hairC, dark: mix(hairC, '#07040c', 0.55), light: mix(hairC, '#93838a', 0.32) };
    const j = look.jaw, ch = look.chin, op = face.open * 0.05, sm = face.smile;
    const side = (d) => { const n = d * s; return [[d * 0.88 * fw, -0.4], [d * (0.9 - n * 0.06) * fw, 0], [d * ((0.875 + sm * 0.015) * look.cheek - n * 0.09) * fw + s * 0.03, 0.42], [d * (0.77 * j - n * 0.12) * fw + s * 0.1, 0.8 + op], [d * (0.46 * j - n * 0.07) + s * 0.2, 1.1 * ch + op]]; };
    const l = side(-1), r = side(1);
    const outline = [[0, -1.05], [0.55 * fw, -0.9]].concat(r, [[s * 0.25, 1.215 * ch + op]], l.slice().reverse(), [[-0.55 * fw, -0.9]]);
    const ear = (d) => {
      const e = look.ear, w = 0.17 * e, cx = d * 0.94 * fw * Math.cos(Y) - s * 0.06, y0 = 0.27, S = (a, b) => [cx + d * w * a, y0 + b * e];
      const g = c.createLinearGradient(cx - w, 0, cx + w, 0); g.addColorStop(0, d < 0 ? sk.light : sk.base); g.addColorStop(1, d < 0 ? sk.base : mix(sk.mid, sk.dark, 0.4));
      shape(c, [S(-0.6, -0.28), S(0.35, -0.36), S(1, -0.22), S(0.85, 0.05), S(0.35, 0.28), S(-0.2, 0.33), S(-0.7, 0.15)], g);
      line(c, [S(-0.1, -0.22), S(0.5, -0.25), S(0.68, -0.08), S(0.3, 0.13)], alpha(sk.dark, 0.7), 0.028);
      soft(c, cx, y0 - 0.02, w * 0.6, 0.17 * e, sk.dark, 0.7);
    };
    const near = s > 0.12 ? -1 : s < -0.12 ? 1 : 0;
    if (look.hair !== 'bald') hairBack(c, look, hc, fw, s, sway);
    [-1, 1].forEach(d => { if (d !== near) ear(d); });

    shape(c, outline);
    const g = c.createRadialGradient(-0.34 + s * 0.2, -0.15, 0.08, -0.08, 0.12, 1.3);
    g.addColorStop(0, sk.light); g.addColorStop(0.4, sk.base); g.addColorStop(0.78, sk.mid); g.addColorStop(1, sk.dark);
    c.fillStyle = g; c.fill();
    c.save(); c.clip();
    const up = sm * 0.05;
    [-1, 1].forEach(d => { const q = pt(d * 0.62, -0.4), kk = 0.3 + 0.7 * sx(d * 0.62); soft(c, q[0], q[1] - up, 0.32 * kk, 0.24, '#d8402f', 0.2 + sm * 0.08); soft(c, q[0] - 0.03, q[1] - 0.1 - up, 0.2 * kk, 0.12, '#ffe9c8', d < 0 ? 0.36 : 0.2); });
    soft(c, 0.8 + s * 0.1, 0.5, 0.5, 1.0, sk.dark, 0.5);
    soft(c, s * 0.22, 1.24, 0.6, 0.2, sk.dark, 0.5);
    const fh = pt(-0.12, 0.36), cn = pt(-0.05, -1.0); soft(c, fh[0], fh[1], 0.45, 0.2, '#ffe9c8', 0.26); soft(c, cn[0], cn[1], 0.2, 0.1, '#ffe9c8', 0.25);
    if (look.hair !== 'bald') soft(c, s * 0.1, -0.72, 1.0, 0.3, sk.dark, 0.7);
    if (look.beard !== 'none') beard(c, look, pt, hc, face, s, op, outline);
    c.restore();

    // Features stay inside the outline on the far side.
    c.save(); shape(c, outline.map(p => [p[0] * 1.02, p[1]])); c.clip();
    const E = [-1, 1].map(d => ({ d, p: pt(d * 0.45 * look.eyeGap, 0), k: sx(d * 0.45 * look.eyeGap) })).sort((a, b) => a.k - b.k);
    const dark = look.glasses !== 'none' && look.glassTint;
    if (!dark) E.forEach(e => eye(c, look, face, e, s, sk));
    E.forEach(e => brow(c, look, face, e, hc));
    mouth(c, look, face, pt, sx, sk, op);
    c.restore();
    if (look.hair !== 'bald') hairFront(c, look, hc, pt, fw, s, sway);
    nose(c, look, face, pt, s, sk);
    if (near) ear(near);
    if (look.glasses !== 'none') glasses(c, look, E, s, near);
  }

  function eye(c, look, face, e, s, sk) {
    const [x, y] = e.p, d = e.d, w = 0.2 * look.eye * Math.pow(e.k, 0.7), h = 0.155 * look.eye * look.eyeOpen * (1 + face.wide * 0.3);
    const shut = clamp(face.blink, 0, 1), sq = clamp(face.squint + face.smile * 0.3, 0, 1), ink = mix(sk.dark, '#12070d', 0.85);
    const top = lerp(-h * (1 - sq * 0.12), h * 0.45, shut), bot = lerp(h * 0.78, h * 0.5, Math.max(shut * 0.5, sq));
    const arc = (amp, tilt) => { const o = []; for (let i = 0; i <= 8; i++) { const q = -1 + i / 4; o.push([x + q * w, y + amp * Math.pow(1 - Math.pow(Math.abs(q), 2.3), 0.75) - d * q * tilt + 0.012]); } return o; };
    const lid = arc(top, 0.018), low = arc(bot, 0.018);
    soft(c, x, y - 0.05, w * 1.7, h * 2, sk.dark, 0.45);
    if (shut < 0.92) {
      c.save(); shape(c, lid.concat(low.slice(1, -1).reverse()));
      const g = c.createLinearGradient(0, y - h, 0, y + h); g.addColorStop(0, '#b9adb8'); g.addColorStop(0.4, '#f8f3ee'); g.addColorStop(1, '#eadfda'); c.fillStyle = g; c.fill(); c.clip();
      const ir = 0.128 * look.eye, ix = x + (face.lookX * 0.07 + s * 0.015) * e.k - d * 0.01, iy = y - 0.012 - face.lookY * 0.06, ik = lerp(0.8, 1, e.k);
      const ig = c.createRadialGradient(ix, iy + ir * 0.5, ir * 0.1, ix, iy, ir); ig.addColorStop(0, mix(look.eyeColor, '#e09a50', 0.5)); ig.addColorStop(0.6, look.eyeColor); ig.addColorStop(1, mix(look.eyeColor, '#000000', 0.65));
      oval(c, ix, iy, ir * ik, ir, ig); oval(c, ix, iy, ir * 0.5 * ik, ir * 0.5, '#0d070b');
      oval(c, ix - ir * 0.34, iy - ir * 0.36, ir * 0.26, ir * 0.26, '#ffffff'); oval(c, ix + ir * 0.4, iy + ir * 0.4, ir * 0.12, ir * 0.12, 'rgba(255,255,255,.6)');
      line(c, lid.map(p => [p[0], p[1] + 0.03]), 'rgba(40,16,40,.32)', 0.06);
      c.restore();
    }
    line(c, lid, ink, 0.034);
    const oc = d > 0 ? lid[8] : lid[0]; line(c, [oc, [oc[0] + d * 0.03 * e.k, oc[1] - 0.012 + shut * 0.03]], ink, 0.028);
    if (shut < 0.7) line(c, arc(top - 0.055, 0.02).slice(1, 8), alpha(sk.dark, 0.75), 0.02);
    line(c, low, alpha(sk.dark, 0.7), 0.016);
    line(c, arc(bot + 0.06 + sq * 0.015, 0.0).slice(1, 8), alpha(sk.dark, 0.25 + 0.25 * sq), 0.022);
  }
  function brow(c, look, face, e, hc) {
    const [x, y0] = e.p, d = e.d, k = Math.pow(e.k, 0.75), w = 0.3 * k, t = 0.05 * look.brow;
    const y = y0 - 0.25 + look.browY - face.browUp * 0.11 + face.frown * 0.05, X = (q) => x + d * q * w, f = face.frown * 0.07;
    shape(c, [[X(-0.85), y - t * 0.4 + f], [X(-0.3), y - 0.045 - t * 0.7], [X(0.35), y - 0.05 - t * 0.6], [X(1.02), y + 0.05], [X(0.4), y + 0.005 + t * 0.3], [X(-0.3), y + t * 0.6], [X(-0.82), y + 0.03 + f + t * 0.6]], hc.dark);
    c.save(); c.globalAlpha = 0.45; for (let i = 0; i < 8; i++) { const q = -0.75 + i * 0.2; line(c, [[X(q), y + 0.025], [X(q + 0.16), y - 0.05]], hc.light, 0.009); } c.restore();
  }
  function nose(c, look, face, pt, s, sk) {
    const b = pt(0, 0.02), t = pt(0, -0.3 * look.noseL), w = 0.17 * look.nose * (1 + face.smile * 0.08), x = t[0] + s * 0.17, y = t[1], d = s < -0.15 ? -1 : 1;
    const wing = (q, col) => oval(c, x + q * w * 1.02 - s * 0.04, y + 0.035, w * 0.5 * (1 - Math.max(0, q * s) * 0.6), w * 0.46, col);
    if (Math.abs(s) < 0.4) soft(c, x + d * w * 1.2, y - 0.05, w * 1.2, 0.3, sk.dark, 0.45);
    soft(c, b[0] + s * 0.05 + d * 0.13, b[1] + 0.02, 0.09, 0.2, sk.dark, 0.5); soft(c, b[0] + s * 0.05 - d * 0.14, b[1] + 0.0, 0.08, 0.16, sk.dark, 0.4);
    soft(c, x - s * 0.12, y + w * 0.72, w * (1.25 - Math.abs(s) * 0.5), 0.07, sk.dark, 0.7);
    wing(-1, sk.base); wing(1, sk.mid);
    line(c, [[x - w * 1.42 - s * 0.04, y - 0.01], [x - w * 1.5 - s * 0.04, y + 0.06], [x - w * 1.2 - s * 0.04, y + 0.11]], alpha(sk.dark, 0.7), 0.022);
    line(c, [[x + w * 1.42 - s * 0.04, y - 0.01], [x + w * 1.5 - s * 0.08, y + 0.06], [x + w * 1.2 - s * 0.04, y + 0.11]], alpha(sk.dark, 0.7), 0.022);
    // Bridge and tip as one shape.
    const g = c.createRadialGradient(x - w * 0.35, y - 0.05, 0.01, x, y, w * 1.5); g.addColorStop(0, sk.light); g.addColorStop(0.5, sk.base); g.addColorStop(1, alpha(sk.base, 0));
    const bx = b[0] + s * 0.07; c.save(); shape(c, [[bx, b[1] + 0.02], [bx + 0.07, b[1] + 0.12], [x + w * 0.7, y - 0.07], [x + w * 0.84, y + 0.05], [x + w * 0.35, y + 0.125], [x - w * 0.35, y + 0.125], [x - w * 0.84, y + 0.05], [x - w * 0.7, y - 0.07], [bx - 0.07, b[1] + 0.12]], g); c.clip(); soft(c, x + d * w * 0.8, y - 0.03, w * 0.6, 0.22, sk.dark, 0.35); c.restore();
    const ink = mix(sk.dark, '#1c070b', 0.6);
    [-1, 1].forEach(q => line(c, [[x + q * w * 0.95, y + 0.085], [x + q * w * 0.62, y + 0.075], [x + q * w * 0.34, y + 0.115]], ink, 0.034));
    soft(c, x - w * 0.3, y - 0.05, 0.085, 0.06, '#ffffff', 0.6); soft(c, bx + (x - bx) * 0.5 - 0.02, (b[1] + y) / 2, 0.035, 0.14, '#ffffff', 0.25);
  }
  function mouth(c, look, face, pt, sx, sk, op) {
    const sm = face.smile, o = clamp(face.open, 0, 1), k = sx(0) * 0.9 + 0.1, m = pt(0, -0.62), X = m[0] + sx(0) * 0, Yy = m[1] + 0.05;
    const w = (0.27 + sm * 0.12 - face.round * 0.13) * look.mouth, cu = sm * 0.105;
    const P = (q, y) => [X + q * w * k + Math.sin(q) * 0, Yy + y];
    const corner = -cu + o * 0.02, lipT = 0.012 - o * 0.02 + cu * 0.42, lipB = lipT + o * 0.27 * (1 - face.round * 0.1);
    const upper = [P(-1, corner), P(-0.55, lerp(corner, lipT, 0.72)), P(0, lipT), P(0.55, lerp(corner, lipT, 0.72)), P(1, corner)];
    const lower = [P(0.62, lerp(corner, lipB, 0.72)), P(0, lipB), P(-0.62, lerp(corner, lipB, 0.72))];
    soft(c, X, Yy + lipB + 0.15, 0.24, 0.06, sk.dark, 0.5);
    if (o > 0.04) {
      // Lips, then the inside with teeth and tongue.
      const lip = upper.map(p => [p[0], p[1] - 0.05]).concat(lower.map(p => [p[0], p[1] + 0.07]));
      shape(c, lip, mix(look.lip, sk.base, 0.32));
      c.save(); shape(c, upper.concat(lower), '#4a1020'); c.clip();
      oval(c, X, Yy + lipB + 0.035, w * 0.62 * k, 0.05 + o * 0.075, '#e2656a'); soft(c, X - 0.03, Yy + lipB, 0.1, 0.03, '#ffffff', 0.25);
      if (face.round < 0.6) { const th = 0.04 + o * 0.065; shape(c, upper.map(p => [p[0], p[1] - 0.05]).concat([P(0.75, lerp(corner, lipT, 0.5) + th * 0.75), P(0, lipT + th), P(-0.75, lerp(corner, lipT, 0.5) + th * 0.75)]), '#fffaf2'); }
      line(c, upper, 'rgba(50,8,24,.35)', 0.035);
      c.restore();
    } else {
      shape(c, [P(-0.8, corner * 0.7 - 0.005), P(-0.28, lipT - 0.05), P(0, lipT - 0.036), P(0.28, lipT - 0.05), P(0.8, corner * 0.7 - 0.005), P(0, lipT + 0.012)], mix(look.lip, sk.base, 0.4));
      shape(c, [P(-0.72, lerp(corner, lipT, 0.6)), P(0, lipT + 0.006), P(0.72, lerp(corner, lipT, 0.6)), P(0.36, lipT + 0.068), P(0, lipT + 0.082), P(-0.36, lipT + 0.068)], mix(look.lip, sk.light, 0.38));
      line(c, upper, mix(sk.dark, '#2a0610', 0.6), 0.028);
      soft(c, X - 0.05, Yy + lipT + 0.045, 0.09, 0.02, '#ffffff', 0.4);
    }
    if (sm > 0.15) {
      [-1, 1].forEach(d => { const q = P(d, corner); line(c, [[q[0] + d * 0.01, q[1] - 0.035], [q[0] + d * 0.045 * k, q[1]], [q[0] + d * 0.02, q[1] + 0.035]], alpha(sk.dark, 0.6 * sm), 0.025); });
      [-1, 1].forEach(d => { const kk = clamp(sx(d * 0.4), 0.2, 1); line(c, [[X + d * 0.28 * k, Yy - 0.27], [X + d * (0.28 * k + 0.13 * kk), Yy - 0.17], [X + d * (w * k + 0.11 * kk), Yy + corner + 0.02]], alpha(sk.dark, 0.32 * sm), 0.024); });
    }
  }
  function beard(c, look, pt, hc, face, s, op, outline) {
    const st = look.beard, m = pt(0, -0.6), sm = face.smile * 0.04;
    const full = () => {
      const a = [pt(-1.32, 0.02), pt(-1.05, -0.38), pt(-0.62, -0.55), [m[0] - 0.33, m[1] - 0.12 - sm], [m[0] - 0.12, m[1] - 0.17], [m[0] + 0.12, m[1] - 0.17], [m[0] + 0.33, m[1] - 0.12 - sm], pt(0.62, -0.55), pt(1.05, -0.38), pt(1.32, 0.02)];
      return a.concat([[1.2, 0.5], [0.7, 1.3], [-0.7, 1.3], [-1.2, 0.5]]);
    };
    const tache = [[m[0] - 0.4, m[1] + 0.04 - sm], [m[0] - 0.22, m[1] - 0.14], [m[0], m[1] - 0.15], [m[0] + 0.22, m[1] - 0.14], [m[0] + 0.4, m[1] + 0.04 - sm], [m[0] + 0.2, m[1] - 0.015], [m[0], m[1] - 0.035], [m[0] - 0.2, m[1] - 0.015]];
    const goat = [[m[0] - 0.24, m[1] + 0.2 + op], [m[0], m[1] + 0.16 + op], [m[0] + 0.24, m[1] + 0.2 + op], [m[0] + 0.24, m[1] + 0.6], [m[0] - 0.24, m[1] + 0.6]];
    c.save();
    if (st === 'stubble') {
      c.globalAlpha = 0.2; shape(c, full(), hc.base); c.globalAlpha = 0.1; shape(c, full().map(p => [p[0] * 0.97, p[1] + 0.05]), hc.base);
    } else {
      const parts = st === 'full' ? [full()] : st === 'moustache' ? [tache] : [tache, goat];
      parts.forEach(p => { c.globalAlpha = 0.35; shape(c, p.map(q => [m[0] + (q[0] - m[0]) * 1.04, q[1] - 0.025]), hc.base); c.globalAlpha = 0.94; shape(c, p, hc.base); c.save(); c.clip(); c.globalAlpha = 0.5;
        for (let i = 0; i < 90; i++) { const a = (i * 0.618) % 1, b = (i * 0.381) % 1, x = lerp(-0.95, 0.95, a), y = lerp(0, 1.15, b); line(c, [[x, y], [x * 0.96 + 0.01, y + 0.1]], i % 3 ? hc.dark : hc.light, 0.012); }
        c.restore(); });
    }
    c.restore();
  }
  function glasses(c, look, E, s, near) {
    const st = look.glasses, lw = st === 'wire' ? 0.028 : 0.05, col = look.frame, cyy = 0.035;
    const path = (e) => {
      const w = 0.305 * Math.pow(e.k, 0.75), h = st === 'round' ? 0.27 : 0.2, x = e.p[0], y = e.p[1] + cyy, d = e.d;
      c.beginPath();
      if (st === 'wire') { // flat top and bottom with cut corners
        const q = [[-1, 0.12], [-0.86, -0.55], [-0.5, -1], [0.45, -1], [0.84, -0.62], [1, -0.05], [0.84, 0.6], [0.45, 1], [-0.5, 1], [-0.86, 0.62]].map(p => [x + d * p[0] * w, y + p[1] * h]);
        const n = q.length; for (let i = 0; i <= n; i++) { const a = q[i % n], b = q[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; i ? c.quadraticCurveTo(a[0], a[1], m[0], m[1]) : c.moveTo(m[0], m[1]); }
      } else if (st === 'square') roundRect(c, x - w, y - h, w * 2, h * 2, 0.1); else c.ellipse(x, y, w, h, 0, 0, TAU);
      c.closePath(); return [x, y, w, h];
    };
    const bx = E.map(e => {
      const b = path(e), [x, y, w, h] = b;
      if (look.glassTint) { const g = c.createLinearGradient(x, y - h, x, y + h); g.addColorStop(0, mix(look.glassTint, '#000000', 0.45)); g.addColorStop(0.55, look.glassTint); g.addColorStop(1, mix(look.glassTint, '#9fd0c8', 0.28)); c.fillStyle = g; } else c.fillStyle = 'rgba(200,225,255,.1)';
      c.fill(); c.save(); c.clip();
      c.fillStyle = 'rgba(255,255,255,.17)'; c.beginPath(); c.moveTo(x - w, y + h * 0.5); c.lineTo(x - w * 0.1, y - h); c.lineTo(x + w * 0.35, y - h); c.lineTo(x - w * 0.6, y + h); c.lineTo(x - w, y + h); c.fill();
      if (look.glassTint) soft(c, x + w * 0.3, y + h * 0.75, w * 0.8, h * 0.6, '#d9e6d2', 0.25);
      c.restore(); path(e); c.strokeStyle = alpha('#140810', 0.35); c.lineWidth = lw * 2; c.stroke(); path(e); c.strokeStyle = col; c.lineWidth = lw; c.stroke();
      return { d: e.d, x, y, w, h };
    });
    const L = bx.find(e => e.d < 0), R = bx.find(e => e.d > 0);
    line(c, [[L.x + L.w, L.y - 0.03], [(L.x + L.w + R.x - R.w) / 2 + s * 0.05, L.y - 0.085], [R.x - R.w, R.y - 0.03]], col, lw * 1.2);
    if (s > -0.3) line(c, [[L.x - L.w, L.y - 0.02], [L.x - L.w - 0.05, L.y - 0.05], [-0.95 * Math.cos(Math.asin(s)), 0.02]], col, lw * 1.2);
    if (s < 0.3) line(c, [[R.x + R.w, R.y - 0.02], [R.x + R.w + 0.05, R.y - 0.05], [0.95 * Math.cos(Math.asin(s)), 0.02]], col, lw * 1.2);
  }

  // ---------- Hair ----------
  function hairBack(c, look, hc, fw, s, sway) {
    const st = look.hair, sw = sway * 0.05;
    if (st === 'long') shape(c, [[0, -1.1], [0.85, -0.8], [1.12, 0], [1.1 + sw, 0.8], [0.8 + sw * 2, 1.35], [0, 1.2], [-0.8 + sw * 2, 1.35], [-1.1 + sw, 0.8], [-1.12, 0], [-0.85, -0.8]], hc.dark);
    else if (st === 'pony') tube(c, [[-s * 0.9, -0.5], [-s * 1.3 + sw, -0.1], [-s * 1.35 + sw * 3, 0.55], [-s * 1.2 + sw * 4, 1.1]], (k) => 0.26 * (1 - k * 0.7) + 0.03, hc);
    else shape(c, [[-0.5, -0.9], [0.5, -0.9], [0.96 * fw, -0.4], [0.93 * fw, 0.18], [0.6, 0.5], [-0.6, 0.5], [-0.93 * fw, 0.18], [-0.96 * fw, -0.4]], hc.dark);
  }
  function hairFront(c, look, hc, pt, fw, s, sway) {
    const st = look.hair, hl = look.hairline * 0.22, sw = sway * 0.03;
    if (st === 'curly') {
      const N = 26; const blob = (x, y, r, i) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r); g.addColorStop(0, mix(hc.base, hc.light, 0.75)); g.addColorStop(0.55, hc.base); g.addColorStop(1, hc.dark); oval(c, x + sw * (1 - y), y, r, r, g); };
      for (let ring = 0; ring < 3; ring++) for (let i = 0; i <= N / 2; i++) { const a = Math.PI * (0.98 + (i + (ring % 2) * 0.5) / (N / 2) * 1.04), R = [1.02, 0.84, 0.66][ring]; const q = [Math.cos(a) * R * fw * 0.98 + s * ring * 0.06, Math.sin(a) * R * 1.05 - 0.06]; if (q[1] < -0.42 - hl || Math.abs(q[0]) > 0.8) blob(q[0], q[1], 0.17 + ((i * 7 + ring * 3) % 5) * 0.012, i); }
      return;
    }
    if (st === 'tousled') return tousled(c, look, hc, pt, fw, s, sway);
    const side = st === 'side' ? 1 : 0;
    // The hairline sits on the ball, so it moves as the head turns.
    const lat = (v) => v + hl;
    const front = [pt(1.42, 0.06), pt(1.3, 0.3), pt(1.02, lat(0.42)), pt(0.82, lat(0.62)), pt(0.4, lat(0.66)), pt(0, lat(0.68 + side * 0.04)), pt(-0.42, lat(0.7 + side * 0.06)), pt(-0.82, lat(0.64)), pt(-1.02, lat(0.42)), pt(-1.3, 0.3), pt(-1.42, 0.06)];
    // Keep it from crossing the edge on the far side.
    front.forEach(p => { p[0] = clamp(p[0], -0.94 * fw, 0.94 * fw); });
    const vol = { short: 0.13, side: 0.17, spiky: 0.2, long: 0.13, bun: 0.08, pony: 0.08 }[st] || 0.13;
    const outer = [];
    const N = st === 'spiky' ? 22 : 13;
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * (1.0 + i / N), q = Math.sin((i / N) * Math.PI);
      let R = 1 + 0.035 + vol * Math.pow(q, 0.7);
      if (st === 'spiky') R += (i % 2 ? 0.1 : -0.03) * q; else R += Math.sin(i * 2.3) * 0.014;
      if (st === 'short' || st === 'side') R += 0.07 * Math.exp(-Math.pow((i / N - 0.56 - s * 0.12), 2) / 0.03);
      outer.push([Math.cos(a) * R * fw * 0.94 + sw * q * 2, -0.02 + Math.sin(a) * R * 1.0]);
    }
    c.save(); shape(c, outer.concat(front));
    const g = c.createRadialGradient(-0.35, -0.95, 0.05, -0.1, -0.5, 1.15); g.addColorStop(0, mix(hc.base, hc.light, 0.7)); g.addColorStop(0.45, hc.base); g.addColorStop(1, hc.dark);
    c.fillStyle = g; c.fill(); c.clip();
    // Strands sweep up from the hairline and over.
    for (let i = 0; i < 46; i++) {
      const k = i / 45, lon = lerp(-1.35, 1.35, k), a = pt(lon, lat(0.55 + 0.12 * Math.cos(lon))), j = ((i * 37) % 11) / 11 - 0.5;
      const sweep = side ? 0.5 : 0.22, b = [a[0] * 0.92 + sweep * 0.6 + j * 0.05, a[1] - 0.24 - Math.cos(lon) * 0.1], d = [a[0] * 0.6 + sweep + j * 0.1 - s * 0.2, a[1] - 0.5 - Math.cos(lon) * 0.12];
      c.globalAlpha = 0.16 + ((i * 13) % 7) * 0.05; line(c, [a, b, d], i % 3 ? hc.dark : hc.light, 0.016 + ((i * 5) % 4) * 0.005);
    }
    c.globalAlpha = 1;
    soft(c, -0.32 + s * 0.15, -0.93, 0.42, 0.1, '#ffe2c4', 0.22);
    c.restore();
    // A few loose ends at the front edge.
    for (let i = 0; i < 9; i++) { const lon = lerp(-0.72, 0.72, i / 8), a = pt(lon, lat(0.68)), b = pt(lon + 0.07, lat(0.61 + (i % 3) * 0.02)); line(c, [[a[0], a[1] - 0.03], [b[0], b[1]]], hc.dark, 0.026); }
    if (st === 'bun') { const g2 = c.createRadialGradient(-0.12, -1.42, 0.02, 0, -1.3, 0.36); g2.addColorStop(0, hc.light); g2.addColorStop(0.5, hc.base); g2.addColorStop(1, hc.dark); oval(c, sw * 2, -1.3, 0.34, 0.3, g2); }
  }

  // Thick, wind-blown hair built from about 90 separate locks.
  function lock(c, p, w, a, b) {
    const L = [], R = [], n = 7;
    for (let i = 0; i <= n; i++) {
      const k = i / n, q = 1 - k, x = q * q * p[0][0] + 2 * q * k * p[1][0] + k * k * p[2][0], y = q * q * p[0][1] + 2 * q * k * p[1][1] + k * k * p[2][1];
      const tx = 2 * q * (p[1][0] - p[0][0]) + 2 * k * (p[2][0] - p[1][0]), ty = 2 * q * (p[1][1] - p[0][1]) + 2 * k * (p[2][1] - p[1][1]), l = Math.hypot(tx, ty) || 1, W = w * Math.pow(Math.sin(Math.PI * (0.22 + k * 0.78)), 0.8);
      L.push([x - ty / l * W, y + tx / l * W]); R.unshift([x + ty / l * W, y - tx / l * W]);
    }
    c.beginPath(); L.concat(R).forEach((z, i) => i ? c.lineTo(z[0], z[1]) : c.moveTo(z[0], z[1])); c.closePath();
    const g = c.createLinearGradient(p[0][0], p[0][1], p[2][0], p[2][1]); g.addColorStop(0, a); g.addColorStop(0.45, b); g.addColorStop(1, a); c.fillStyle = g; c.fill();
  }
  function tousled(c, look, hc, pt, fw, s, sway) {
    const rnd = (i) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5; return v - Math.floor(v); }, hl = look.hairline * 0.2, sw = sway * 0.03;
    // The mass underneath, with sideburns running down in front of the ears.
    const X = (v) => clamp(v, -0.96 * fw, 0.96 * fw);
    const f = [pt(1.5, -0.3), pt(1.3, -0.26), pt(1.24, 0.12), pt(1.14, 0.36), pt(0.86, 0.6 + hl), pt(0.42, 0.7 + hl + look.fringe * 0.07), pt(0, 0.6 + hl + look.fringe * 0.06), pt(-0.42, 0.54 + hl), pt(-0.85, 0.5 + hl), pt(-1.14, 0.34), pt(-1.24, 0.12), pt(-1.3, -0.26), pt(-1.5, -0.3)].map((p, i) => [X(p[0]), i < 3 && s > 0.3 ? Math.min(p[1], -0.3 - i * 0.1) : i > 9 && s < -0.3 ? Math.min(p[1], -0.3 - (12 - i) * 0.1) : p[1]]);
    const o = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * (1 + i / 14), q = Math.sin(i / 14 * Math.PI); o.push([Math.cos(a) * (1.0 + 0.1 * q) * fw + sw * q * 2, -0.12 + Math.sin(a) * (1.02 + 0.16 * q)]); }
    c.save(); shape(c, o.concat(f));
    const g = c.createRadialGradient(-0.4, -1.0, 0.05, -0.1, -0.6, 1.2); g.addColorStop(0, hc.base); g.addColorStop(1, hc.dark); c.fillStyle = g; c.fill(); c.restore();
    const tone = (x, y, r) => { const lit = clamp(0.62 - x * 0.45 - (y + 0.75) * 0.4 + (r - 0.5) * 0.5, 0, 1); return [mix(hc.dark, hc.base, lit), mix(hc.base, hc.light, lit * 0.62)]; };
    // Crown and outline: locks lean over and lift at the ends.
    for (let i = 0; i < 24; i++) {
      // Each lock lies along the head and lifts a little at the tip.
      const k = i / 23, a = Math.PI * (1.0 + k), r = rnd(i), h = -Math.sin(a), d = k < 0.36 ? -1 : 1, R = 0.93, x = Math.cos(a) * R * fw, y = -0.2 + Math.sin(a) * (R + 0.08), t = tone(x, y, r), l = 0.34 + r * 0.14;
      const tx = -Math.sin(a) * d, ty = Math.cos(a) * d, o1 = 0.1 + h * 0.1, o2 = 0.03 + h * (0.06 + r * 0.12);
      lock(c, [[x - tx * 0.1, y - ty * 0.1], [x + tx * l * 0.55 + Math.cos(a) * o1, y + ty * l * 0.55 + Math.sin(a) * o1], [x + tx * l + Math.cos(a) * o2 + sw * 3, y + ty * l + Math.sin(a) * o2]], 0.12, t[0], t[1]);
    }
    // A loose curl at the top.
    lock(c, [[-0.02 + s * 0.1, -1.12], [-0.12, -1.5], [-0.36 + sw * 3, -1.27]], 0.055, hc.dark, hc.base); lock(c, [[0.08 + s * 0.1, -1.12], [0.0, -1.47], [-0.26 + sw * 3, -1.36]], 0.045, hc.base, hc.light);
    // Rows over the top, back to front, sweeping to one side.
    for (let row = 0; row < 4; row++) for (let i = 0; i < 17; i++) {
      const r = rnd(row * 31 + i * 7), q = rnd(i * 5 + row), k = (i + (row % 2) * 0.5) / 16.5, lon = lerp(-1.15, 1.1, k), p = pt(lon, 1.24 - row * 0.12 + r * 0.05), len = 0.46 + q * 0.2, t = tone(p[0], p[1], r), sweep = lerp(-0.42, 0.42, k) - 0.1 * look.fringe;
      lock(c, [p, [p[0] + sweep * len * 0.4 + (q - 0.5) * 0.08, p[1] - 0.05], [X(p[0] + sweep * len * 1.5 + (r - 0.5) * 0.1) + sw, p[1] + len * 0.6]], 0.062 + r * 0.03, t[0], t[1]);
    }
    // The fringe, lower on one side, with a few wisps on the forehead.
    for (let i = 0; i < 25; i++) {
      const k = i / 24, r = rnd(i * 13 + 3), lon = lerp(-1.12, 1.05, k), base = lerp(0.52, 0.7, smooth(k * 1.3 - 0.2)) + hl - Math.pow(Math.abs(k * 2 - 1), 3) * 0.16 + look.fringe * (k < 0.55 ? -0.1 * Math.sin(k / 0.55 * Math.PI) : 0.08 * Math.sin((k - 0.55) / 0.45 * Math.PI)), a = pt(lon, base + 0.24), e = pt(lon - 0.14 + k * 0.3 - look.fringe * 0.16 * (1 - k) + (r - 0.5) * 0.12, base - 0.03 + r * 0.07), t = tone(a[0], a[1], r);
      lock(c, [a, [a[0] + (r - 0.5) * 0.12 - 0.03, (a[1] + e[1]) / 2 - 0.02], [X(e[0]) + sw, e[1]]], 0.075, t[0], t[1]);
    }
    c.save(); c.globalAlpha = 0.1;
    for (let i = 0; i < 34; i++) { const r = rnd(i + 200), q = rnd(i + 300), p = pt(lerp(-1.0, 0.7, r), 0.75 + q * 0.4), z = lerp(-0.12, 0.18, r); line(c, [p, [p[0] + z * 0.6, p[1] - 0.06], [p[0] + z * 1.4, p[1] + 0.03]], mix(hc.light, '#d8c4b8', 0.25), 0.007 + q * 0.006); }
    c.restore();
    soft(c, -0.36 + s * 0.12, -0.98, 0.45, 0.16, '#ffe2c4', 0.12);
  }

  // ---------- Movement ----------
  // One walking step cycle. ph counts cycles; amp fades the walk in and out.
  function walk(ph, amp) {
    const foot = (p) => { p = ((p % 1) + 1) % 1; const st = 0.6; if (p < st) { const k = p / st; return { z: lerp(15, -15, k), y: k > 0.72 ? (k - 0.72) * 14 : 0, t: k < 0.14 ? 0.42 * (1 - k / 0.14) : k > 0.68 ? -(k - 0.68) * 2.3 : 0 }; } const k = (p - st) / (1 - st); return { z: lerp(-15, 15, smooth(k)), y: Math.sin(k * Math.PI) * 6 + (1 - k) * 3.6, t: lerp(-0.74, 0.42, smooth(k)) }; };
    const L = foot(ph), R = foot(ph + 0.5), sw = Math.cos(ph * TAU) * amp, a = amp;
    return {
      y: -2.0 * a + Math.cos(ph * 2 * TAU + 2.6) * 1.3 * a, lean: 0.05 * a, twist: sw * 0.24, roll: Math.sin(ph * TAU) * 0.018 * a,
      lf: [lerp(-6, -3.4, a), L.y * a, L.z * a], rf: [lerp(6, 3.4, a), R.y * a, R.z * a], lt: L.t * a, rt: R.t * a,
      lh: [-16.5, 44.5 + Math.abs(sw) * 3.5 + Math.max(0, -sw) * 3, 4 * a - sw * 14], rh: [16.5, 44.5 + Math.abs(sw) * 3.5 + Math.max(0, sw) * 3, 4 * a + sw * 14],
      hp: Math.cos(ph * 2 * TAU + 3.4) * 0.03 * a, sway: Math.sin(ph * 2 * TAU) * 0.8 * a
    };
  }
  // Blinks at uneven gaps.
  function blink(t, seed) { let a = 0, i = 0; seed = seed || 0; while (a < t + 1) { a += 1.5 + (((i * 7 + seed * 3 + 5) * 37) % 23) / 10; i++; const d = t - a; if (d > -0.09 && d < 0.13) return d < 0 ? 1 + d / 0.09 : 1 - d / 0.13; } return 0; }
  // Mouth movement for talking: opens and rounds unevenly, like syllables.
  function talk(t) { const a = Math.abs(Math.sin(t * 9.2)) * (0.55 + 0.45 * Math.sin(t * 3.7 + 1)), r = 0.5 + 0.5 * Math.sin(t * 5.3); return { open: 0.08 + a * 0.55, round: r * 0.55 }; }

  const api = { person, head, LOOK, POSE, FACE, walk, blink, talk, soft, spline, shape, line, oval, tube, mix, alpha, cloth, smooth, lerp, clamp };
  root.Avatar = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
