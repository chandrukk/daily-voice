// The two scenes in the avatar sample: a hill walk and a coffee at home.
window.AvatarScenes = function (canvas, look) {
  const A = window.Avatar, { soft, spline, shape, line, oval, tube, mix, alpha, smooth, lerp, clamp } = A;
  const W = 540, H = 960, c = canvas.getContext('2d');
  const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const rnd = (i) => { const v = Math.sin(i * 91.7 + 3.1) * 43758.5; return v - Math.floor(v); };
  const go = (t, a, b) => smooth((t - a) / (b - a));
  // Things that never change are painted once.
  const paint = (w, h, k, fn) => { const cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k; const x = cv.getContext('2d'); x.scale(k, k); fn(x); return cv; };
  const ridge = (x, w, y, amp, seed) => { const o = []; for (let i = 0; i <= 16; i++) o.push([i / 16 * w, y - amp * (0.5 + 0.5 * Math.sin(i * 0.7 + seed) + 0.35 * Math.sin(i * 1.7 + seed * 2.3))]); return o; };
  const land = (x, pts, w, h, c1, c2) => { x.beginPath(); spline(x, pts, false); x.lineTo(w, h); x.lineTo(0, h); x.closePath(); const top = Math.min(...pts.map(p => p[1])); const g = x.createLinearGradient(0, top, 0, top + 260); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fill(); };
  const yAt = (pts, px) => { const w = pts[pts.length - 1][0], q = clamp(px / w, 0, 0.9999) * (pts.length - 1), i = Math.floor(q); return lerp(pts[i][1], pts[i + 1][1], q - i); };
  const LW = 1000;
  const sky = paint(W, H, 1, x => {
    const g = x.createLinearGradient(0, 0, 0, 620); g.addColorStop(0, '#8fbfe3'); g.addColorStop(0.55, '#dbe9ee'); g.addColorStop(1, '#fbeeda'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    soft(x, 90, 150, 380, 330, '#fff6dc', 0.85);
  });
  const clouds = paint(LW, 420, 1, x => { for (let k = 0; k < 7; k++) for (let i = 0; i < 16; i++) { const cx = k * 160 + 40 + (rnd(k * 20 + i) - 0.5) * 190, cy = 90 + (k * 97) % 210 + (rnd(k * 9 + i * 3) - 0.5) * 40; soft(x, cx, cy, 60 + rnd(i + k) * 40, 26 + rnd(i * 2 + k) * 16, i % 4 ? '#ffffff' : '#e8dfe4', 0.42); } });
  const forest = (x, pts, y0, y1, n, a, b, h) => { for (let i = 0; i < n; i++) { const k = i / n, px = rnd(i * 3 + n) * LW, y = lerp(y0, y1, k) + yAt(pts, px), hh = h * (0.7 + rnd(i * 7) * 0.6) * (0.7 + k * 0.5); x.fillStyle = mix(a, b, rnd(i * 11)); x.beginPath(); x.moveTo(px, y - hh); x.quadraticCurveTo(px + hh * 0.1, y - hh * 0.4, px + hh * 0.3, y); x.lineTo(px - hh * 0.3, y); x.quadraticCurveTo(px - hh * 0.1, y - hh * 0.4, px, y - hh); x.fill(); x.fillStyle = alpha('#ffe9b0', 0.13); x.beginPath(); x.moveTo(px, y - hh); x.lineTo(px - hh * 0.3, y); x.lineTo(px - hh * 0.08, y); x.fill(); } };
  const far = paint(LW, H, 1.5, x => {
    land(x, ridge(x, LW, 470, 60, 0.4), LW, H, '#a9bccb', '#cdd6d6');
    const m = ridge(x, LW, 510, 80, 2.1); land(x, m, LW, H, '#869f9d', '#b3bda4'); forest(x, m, 14, 60, 260, '#6f8b7f', '#8aa08c', 9);
  });
  const mid = paint(LW, H, 1.7, x => {
    const m = ridge(x, LW, 585, 42, 4.4); land(x, m, LW, H, '#cdb27c', '#b99a62');
    for (let i = 0; i < 30; i++) soft(x, rnd(i) * LW, 590 + rnd(i * 3) * 60, 60, 9, i % 2 ? '#8f7a46' : '#efd9a0', 0.35);
    // The lake.
    shape(x, [[470, 612], [560, 598], [690, 602], [735, 618], [660, 634], [520, 632]]); const g = x.createLinearGradient(0, 598, 0, 634); g.addColorStop(0, '#dcebdc'); g.addColorStop(1, '#8fb9b4'); x.fillStyle = g; x.fill();
    for (let i = 0; i < 9; i++) line(x, [[540 + rnd(i) * 130, 606 + i * 2.5], [560 + rnd(i) * 140, 606 + i * 2.5]], 'rgba(255,255,255,.6)', 1);
    forest(x, [[0, 0], [LW, 0]], 640, 690, 330, '#2f5a45', '#4d7a55', 26);
  });
  const nearHill = [[0, 690], [150, 668], [330, 662], [560, 676], [780, 664], [1000, 682]];
  const near = paint(LW, H + 160, 2, x => {
    land(x, nearHill, LW, H + 160, '#e6c67f', '#b98d4d');
    for (let i = 0; i < 90; i++) soft(x, rnd(i) * LW, 690 + rnd(i * 3 + 1) * 300, 40 + rnd(i * 5) * 70, 7 + rnd(i) * 9, i % 2 ? '#8f6a34' : '#fbe5ab', 0.22);
    // A worn path.
    x.beginPath(); spline(x, [[-10, 800], [260, 788], [560, 800], [1010, 786]], false); x.lineTo(1010, 838); spline(x, [[1010, 838], [560, 852], [260, 842], [-10, 856]], false); x.closePath(); x.fillStyle = alpha('#d9b98a', 0.75); x.fill();
    for (let i = 0; i < 90; i++) oval(x, rnd(i * 2) * LW, 796 + rnd(i * 7) * 48, 1 + rnd(i) * 2.6, 1 + rnd(i), alpha('#8a6a42', 0.5));
    for (let i = 0; i < 1500; i++) { const y = 676 + Math.pow(rnd(i * 3), 1.2) * 310; if (y > 790 && y < 848) continue; const px = rnd(i * 7 + 2) * LW, h = 4 + (y - 670) * 0.045; line(x, [[px, y], [px + 1, y - h * 0.6], [px + 3 + rnd(i) * 3, y - h]], alpha(['#a87c3c', '#f3d98f', '#c79a52', '#8d8a48'][i % 4], 0.75), 0.9 + (y - 670) * 0.002); }
  });
  const grass = (t, sx) => { for (let i = 0; i < 60; i++) { const px = i * 11 - 40 + rnd(i) * 9 + sx, h = 40 + rnd(i * 3) * 60, w = Math.sin(t * 1.8 + i * 0.5) * 6 + 8; line(c, [[px, 985], [px + w * 0.4, 985 - h * 0.6], [px + w * 1.4, 985 - h]], mix(['#6d5a2a', '#9b7a38', '#c39a4e'][i % 3], '#2d2413', 0.2), 3 - (i % 3) * 0.5); if (i % 4 === 0) oval(c, px + w * 1.5, 985 - h - 5, 2.4, 8, '#d9b266', 0.35); } };

  // The kitchen is painted small and scaled up, which gives it a soft camera blur.
  const kitchen = paint(W + 120, H, 0.3, x => {
    const w = W + 120, g = x.createLinearGradient(0, 0, w, H); g.addColorStop(0, '#f3d6a8'); g.addColorStop(0.6, '#dba974'); g.addColorStop(1, '#9d6a55'); x.fillStyle = g; x.fillRect(0, 0, w, H);
    x.fillStyle = '#fff4dc'; x.fillRect(40, 90, 230, 330); const s = x.createLinearGradient(0, 90, 0, 420); s.addColorStop(0, '#f7a56a'); s.addColorStop(0.6, '#ffd79a'); s.addColorStop(1, '#8aa06a'); x.fillStyle = s; x.fillRect(54, 104, 202, 302);
    oval(x, 170, 300, 34, 34, '#fffbe0'); soft(x, 170, 300, 150, 150, '#fff0b8', 0.9); for (let i = 0; i < 9; i++) oval(x, 60 + i * 25, 400 - (i % 3) * 16, 26, 24, '#5f7d4c');
    x.fillStyle = '#fff4dc'; x.fillRect(150, 90, 9, 330); x.fillRect(40, 250, 230, 9);
    [210, 350].forEach((y, r) => { x.fillStyle = '#8a5638'; x.fillRect(350, y, 310, 14); ['#4f8f8b', '#e2725b', '#f6efe2', '#e0a83c', '#6a7fb0', '#f6efe2', '#4f8f8b'].forEach((q, i) => { x.fillStyle = q; x.beginPath(); x.roundRect(362 + i * 41, y - 44 - ((i + r) % 3) * 13, 31, 44 + ((i + r) % 3) * 13, 7); x.fill(); }); });
    x.fillStyle = '#efe3cf'; for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) { x.fillStyle = mix('#f3e6d0', '#d8bd98', rnd(r * 12 + i)); x.fillRect(i * 58 - (r % 2) * 29, 500 + r * 40, 54, 36); }
    x.fillStyle = '#6b8f86'; x.fillRect(0, 690, w, 300); x.fillStyle = '#f7f0e4'; x.fillRect(0, 660, w, 34);
    x.fillStyle = '#c8483a'; x.beginPath(); x.roundRect(480, 585, 90, 78, 22); x.fill(); x.fillStyle = '#3a4048'; x.fillRect(60, 590, 74, 72);
    [[470, 90]].forEach(p => { x.fillStyle = '#463a3a'; x.fillRect(p[0], 0, 4, p[1]); shape(x, [[p[0] - 46, p[1] + 34], [p[0] - 18, p[1]], [p[0] + 22, p[1]], [p[0] + 50, p[1] + 34]], '#d5733f'); soft(x, p[0] + 2, p[1] + 60, 170, 150, '#ffe2a0', 0.85); });
  });
  const mug = (x, px, py, tilt, t) => {
    x.save(); x.translate(px, py); x.rotate(tilt);
    x.strokeStyle = '#c9503c'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(-5.6, 0.2, 2.5, 3, 0, 0, Math.PI * 2); x.stroke();
    const g = x.createLinearGradient(-5, 0, 5, 0); g.addColorStop(0, '#f08a6c'); g.addColorStop(0.35, '#dc6048'); g.addColorStop(1, '#93302c');
    x.fillStyle = g; x.beginPath(); x.moveTo(-4.8, -5); x.lineTo(4.8, -5); x.lineTo(4.3, 4.4); x.quadraticCurveTo(0, 6.6, -4.3, 4.4); x.closePath(); x.fill();
    oval(x, 0, -5, 4.8, 1.25, '#f4a488'); oval(x, 0, -4.9, 4.2, 0.95, '#4a2618'); oval(x, -2.6, 0, 0.6, 3, 'rgba(255,255,255,.35)', 0.05);
    x.restore();
  };
  const caption = (s, sub, a) => {
    if (a <= 0) return; c.save(); c.globalAlpha = a;
    const g = c.createLinearGradient(0, 780, 0, H); g.addColorStop(0, 'rgba(20,10,35,0)'); g.addColorStop(1, 'rgba(20,10,35,.72)'); c.fillStyle = g; c.fillRect(0, 780, W, 180);
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = 'rgba(255,255,255,.85)'; c.font = `700 16px ${FONT}`; c.fillText(sub, 34, 872 + (1 - a) * 14);
    c.fillStyle = '#fff'; c.font = `800 28px ${FONT}`; c.fillText(s, 34, 908 + (1 - a) * 14); c.restore();
  };
  const grade = (warm) => { const g = c.createRadialGradient(W / 2, 430, 260, W / 2, 480, 760); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(30,10,40,.42)'); c.fillStyle = g; c.fillRect(0, 0, W, H); if (warm) soft(c, 40, 120, 480, 520, '#ffdf9e', warm); };

  // Scene 1: walks up, stops, turns, waves and says hello.
  function hills(t) {
    const amp = 1 - go(t, 2.35, 3.0);
    // Distance walked: steady, then easing to a stop.
    const T1 = 2.35, T2 = 3.0, v = 112, d = t < T1 ? v * t : v * T1 + v * (Math.min(t, T2) - T1) - v * Math.pow(Math.min(t, T2) - T1, 2) / (2 * (T2 - T1));
    const S = 4.3, X = 40 + d, ph = d / (S * 50 * Math.sin(1.0)) + 0.1;
    const z = lerp(1, 1.72, go(t, 2.5, 4.6)), camX = lerp(X * 0.6 + 40, X, go(t, 0.6, 3.6)), fy = lerp(560, 497, go(t, 2.5, 4.6));
    const layer = (img, depth, w, y0) => { const k = 1 + (z - 1) * depth; c.save(); c.translate(W / 2, H * 0.5); c.scale(k, k); c.translate(-W / 2 - (camX - 150) * depth, -lerp(H * 0.5, fy, depth)); c.drawImage(img, -90, y0 || 0, w, img.height * w / img.width); c.restore(); };
    c.drawImage(sky, 0, 0, W, H); c.save(); c.translate(-t * 5, 0); layer(clouds, 0.12, LW); c.restore();
    layer(far, 0.3, LW); layer(mid, 0.55, LW); layer(near, 1, LW);
    const turn = go(t, 2.55, 3.25), w = A.walk(ph, amp), wv = go(t, 3.15, 3.65) * (1 - go(t, 5.05, 5.5)), tk = go(t, 4.35, 4.6) * (1 - go(t, 5.95, 6.15)), breath = Math.sin(t * 2.6);
    let p = Object.assign({}, A.POSE, w, { yaw: lerp(1.0, 0.1, turn), breathe: breath });
    p.hy = lerp(-0.45, 0, turn) + Math.sin(t * 1.3) * 0.05 + go(t, 2.45, 2.8) * (1 - go(t, 2.9, 3.5)) * -0.4; p.hr = Math.sin(t * 1.7) * 0.02 + wv * 0.07 + Math.sin(t * 5) * 0.015 * tk; p.hp += Math.sin(t * 6.3) * 0.05 * tk;
    const wave = [23 + Math.sin(t * 10.5) * 4.2, 93 - Math.abs(Math.sin(t * 10.5)) * 0.8, 7];
    p.rh = p.rh.map((q, i) => lerp(q, wave[i], wv)); p.rhs = wv; p.roll = -0.035 * wv; p.sway += wv * Math.sin(t * 10.5) * 0.25;
    const g = go(t, 5.0, 5.5); p.lh = p.lh.map((q, i) => lerp(q, [-22 + Math.sin(t * 4) * 2, 63 + Math.sin(t * 5.2) * 2.5, 12][i], g)); p.lhs = g * 0.8; if (g > 0) p.la = lerp(1.6, 3.5 + Math.sin(t * 5.2) * 0.12, g);
    const m = A.talk(t), f = { smile: lerp(0.55, 0.95, go(t, 2.7, 3.2)), open: lerp(lerp(0.05, 0.42, go(t, 2.8, 3.2)), m.open, tk), round: m.round * tk, blink: A.blink(t, 1), browUp: 0.25 + 0.3 * wv + tk * 0.25 * Math.sin(t * 4.1) };
    c.save(); c.translate(W / 2, H * 0.5); c.scale(z, z); c.translate(-W / 2 - (camX - 150), -fy);
    A.person(c, X + W / 2 - 150, 822, S, look, p, f); c.restore();
    c.save(); c.globalAlpha = 1 - go(t, 2.6, 4); if (c.globalAlpha > 0) { c.translate(0, go(t, 2.6, 4) * 120); grass(t, -((camX * 1.5) % 11)); } c.restore();
    // Seeds drifting in the light.
    for (let i = 0; i < 22; i++) { const px = (rnd(i) * 700 + t * (18 + rnd(i * 3) * 30)) % 620 - 40, py = 200 + rnd(i * 5) * 620 + Math.sin(t * 1.3 + i) * 18; soft(c, px, py, 5 + rnd(i) * 7, 5 + rnd(i) * 7, '#fff3cf', 0.6); }
    grade(0.42); caption('Walked up to the viewpoint', 'MORNING  ·  8:10 AM', go(t, 0.5, 1) * (1 - go(t, 5.7, 6.1)));
  }

  // Scene 2: coffee at home, close enough to see the face work.
  const home = Object.assign({}, look, { outfit: 'polo', glasses: 'none', glassTint: '' }, look.home || {});
  function coffee(t) {
    const push = go(t, 0, 6), k = 1.04 + push * 0.05;
    c.save(); c.translate(W / 2, H / 2); c.scale(k, k); c.translate(-W / 2, -H / 2); c.imageSmoothingQuality = 'high'; c.drawImage(kitchen, -60 - push * 14, 0, W + 120, H); c.restore();
    const up = go(t, 0.9, 1.6) * (1 - go(t, 2.5, 3.1)), sip = go(t, 1.45, 1.75) * (1 - go(t, 2.35, 2.6)), happy = go(t, 2.7, 3.2), tk = go(t, 3.5, 3.7) * (1 - go(t, 4.75, 4.95)), laugh = go(t, 4.9, 5.2);
    const p = Object.assign({}, A.POSE, { yaw: lerp(-0.22, 0.08, happy), breathe: Math.sin(t * 2.2) + sip, twist: -0.05 * up });
    p.hy = lerp(0.02, -0.02, happy) + 0.22 * go(t, 0, 0.5) * (1 - go(t, 0.7, 1.2)) + Math.sin(t * 1.4) * 0.04; p.hp = 0.16 * (1 - go(t, 0.7, 1.3)) - 0.13 * sip + Math.sin(t * 6) * 0.045 * tk - 0.1 * laugh + laugh * Math.sin(t * 15) * 0.02; p.hr = -0.05 * up + 0.07 * happy + Math.sin(t * 4.6) * 0.02 * tk;
    p.rh = [lerp(10, 7.4, up), lerp(61, 81.2, up) + Math.sin(t * 2.2) * 0.3 + laugh * Math.sin(t * 15) * 0.25, lerp(15, 15, up)]; p.rhs = 2; p.ra = Math.PI + lerp(0.1, 0.5, up);
    const g = go(t, 3.4, 3.9) * (1 - go(t, 4.8, 5.3)); p.lh = [lerp(-15, -18 + Math.sin(t * 4.4) * 1.5, g), lerp(45, 65 + Math.sin(t * 5.6) * 2.4, g), lerp(4, 12, g)]; p.lhs = g; p.la = g > 0 ? lerp(1.6, 3.7 + Math.sin(t * 5.6) * 0.12, g) : null;
    const m = A.talk(t), f = { smile: lerp(lerp(0.4, 0.15, sip), 0.75, happy) + laugh * 0.25, open: lerp(m.open * tk, 0.62, laugh), round: Math.max(m.round * tk, sip * 0.8), blink: Math.max(A.blink(t, 4), sip * go(t, 1.6, 1.9), 0), squint: laugh * 0.7, browUp: 0.15 + sip * 0.35 + 0.45 * go(t, 3.4, 3.7) * (1 - go(t, 4.0, 4.4)), lookY: -0.8 * (1 - go(t, 0.6, 0.9)), lookX: 0.35 * go(t, 0, 0.3) * (1 - go(t, 0.7, 1.0)) };
    const S = 9.6 * k, y = 1240 + push * 26;
    soft(c, 60, 420, 330, 500, '#ffe0a0', 0.4);
    let steam = null;
    A.person(c, W / 2 + 4, y, S, home, p, f, { held: (x, hands) => { const h = hands[1], tilt = -lerp(0.0, 0.42, sip); mug(x, h[0] - 5.2, h[1] - lerp(0.4, 1.4, up), tilt, t); steam = [W / 2 + 4 + (h[0] - 5.2) * S, y + (h[1] - 6) * S]; }, grip: [0, -1] });
    if (steam) for (let i = 0; i < 9; i++) { const q = (t * 0.45 + i / 9) % 1; soft(c, steam[0] + Math.sin(q * 5 + i) * 13, steam[1] - q * 130, 14 + q * 22, 18 + q * 24, '#ffffff', 0.3 * Math.sin(q * Math.PI) * (1 - up)); }
    // Counter in front.
    const g2 = c.createLinearGradient(0, 868, 0, H); g2.addColorStop(0, '#e7cfae'); g2.addColorStop(0.08, '#a86f45'); g2.addColorStop(1, '#5e3728'); c.fillStyle = g2; c.fillRect(0, 868, W, 100);
    grade(0.26); caption('Coffee before the day kicks off', 'MORNING  ·  9:30 AM', go(t, 0.5, 1));
  }
  return (t) => {
    c.setTransform(2, 0, 0, 2, 0, 0); c.globalAlpha = 1;
    const cut = 6.3, fade = 0.4;
    if (t < cut + fade / 2) hills(Math.min(t, cut + fade));
    if (t > cut - fade / 2) { const a = clamp((t - cut + fade / 2) / fade, 0, 1); if (a < 1) { const keep = paint(W, H, 2, x => x.drawImage(canvas, 0, 0, W, H)); coffee(t - cut + fade / 2); c.save(); c.globalAlpha = 1 - a; c.drawImage(keep, 0, 0, W, H); c.restore(); } else coffee(t - cut + fade / 2); }
  };
};
