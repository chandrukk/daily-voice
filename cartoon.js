/* Daily Voice "Cartoon" day video: a richer second take on the day video.
 * Same plan, timeline and music as the stick-figure video (reel.js), drawn differently:
 * illustrated avatars of you and your people, a set for each activity (a volleyball court,
 * a kitchen, an office), parallax backgrounds, camera moves, captions and a warmer soundtrack.
 * Everything is drawn on the phone. Nothing is uploaded, no photos are used.
 */
(function (root) {
  'use strict';
  const Reel = root.Reel || (typeof require !== 'undefined' ? require('./reel.js') : null);
  const Explore = root.Explore || (typeof require !== 'undefined' ? require('./explore.js') : null);
  const W = 540, H = 960;
  const OL = '#2a2238'; // outline ink
  const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const SERIF = 'Georgia, "Times New Roman", serif';
  const FEET = 730; // where people stand

  const hash = (s) => { s = String(s); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (p) => { p = clamp01(p); return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; };
  const backOut = (p) => { p = clamp01(p); const s = 1.7; return 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2); };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- Looks ----------
  // One look per person: skin tone, hair style and color, outfit color, glasses, beard, adult or kid.
  const SKINS = ['#fde3cc', '#f4c9a3', '#e3aa7c', '#c98d5e', '#9e6842', '#6f472b'];
  const HAIR_COLORS = { black: '#221c20', brown: '#5b3721', auburn: '#8d3d1f', blonde: '#e3ba57', grey: '#a9a5ab' };
  const OUTFITS = { blue: '#3d7be0', red: '#e04a5a', green: '#2fa36b', purple: '#7a52d1', orange: '#f08a2c', teal: '#17a2a7', pink: '#ee6fa8', yellow: '#f2c230', navy: '#2c3e6b' };
  const HAIR_STYLES = ['short', 'side', 'curly', 'spiky', 'long', 'bun', 'pony', 'bald'];
  const PANTS = ['#34456b', '#4a4f5c', '#6b4a3a', '#2f5d58'];
  const DEFAULT_ME = { skin: 2, hair: 'short', hairColor: 'black', top: 'blue', glasses: false, beard: false, age: 'adult' };
  const KID_RELS = new Set(['kids', 'son', 'daughter', 'younger', 'older']);
  const FEM_RELS = new Set(['wife', 'mom', 'sister', 'daughter']);

  function cleanLook(l, base) {
    l = l && typeof l === 'object' ? l : {};
    const b = Object.assign({}, DEFAULT_ME, base || {});
    const out = {
      skin: Number.isInteger(l.skin) && l.skin >= 0 && l.skin < SKINS.length ? l.skin : b.skin,
      hair: HAIR_STYLES.includes(l.hair) ? l.hair : b.hair,
      hairColor: HAIR_COLORS[l.hairColor] ? l.hairColor : b.hairColor,
      top: OUTFITS[l.top] ? l.top : b.top,
      glasses: typeof l.glasses === 'boolean' ? l.glasses : !!b.glasses,
      beard: typeof l.beard === 'boolean' ? l.beard : !!b.beard,
      age: l.age === 'kid' || l.age === 'adult' ? l.age : b.age
    };
    if (out.age === 'kid') {
      out.beard = false;
      const y = l.years != null ? l.years : b.years;
      if (Number.isInteger(y) && y >= 2 && y <= 17) out.years = y;
    }
    return out;
  }
  // Your stick figure's look (Settings) gives your cartoon a starting point.
  const STICK_TO_TOP = { ink: 'navy', blue: 'blue', red: 'red', green: 'green', purple: 'purple', orange: 'orange' };
  const STICK_TO_HAIR = { none: 'short', short: 'short', long: 'long', bun: 'bun', curly: 'curly', spiky: 'spiky' };
  function meDefault(stick) {
    const s = stick || {};
    return cleanLook({ top: STICK_TO_TOP[s.color], hair: STICK_TO_HAIR[s.hair], glasses: !!s.glasses });
  }
  // A starting look for one of your people, from who they are ("my daughter") and their name.
  function personDefault(rel, name, n) {
    const h = hash((name || rel || 'x') + (n || ''));
    const kid = KID_RELS.has(rel);
    const fem = FEM_RELS.has(rel) || (rel === 'kids' && n === 1);
    const tops = Object.keys(OUTFITS);
    const hairs = fem ? (kid ? ['pony', 'bun', 'long'] : ['long', 'bun', 'pony']) : kid ? ['short', 'curly', 'spiky', 'side'] : ['short', 'side', 'curly'];
    return cleanLook({
      skin: 2, age: kid ? 'kid' : 'adult', hair: hairs[h % hairs.length],
      hairColor: rel === 'mom' || rel === 'dad' || rel === 'parents' || rel === 'inlaws' ? 'grey' : 'black',
      top: tops[(h >> 3) % tops.length], glasses: false, beard: false
    });
  }

  // ---------- Drawing helpers ----------
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function fillOut(c, fill, lw) { if (fill) { c.fillStyle = fill; c.fill(); } if (lw) { c.strokeStyle = OL; c.lineWidth = lw; c.stroke(); } }
  function circle(c, x, y, r, fill, lw) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); fillOut(c, fill, lw); }
  function ellipse(c, x, y, rx, ry, rot, fill, lw) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2); fillOut(c, fill, lw); }
  function seg(c, pts, w, color, outline) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    if (outline !== false) { c.strokeStyle = OL; c.lineWidth = w + (outline || 3); c.stroke(); }
    c.strokeStyle = color; c.lineWidth = w; c.stroke();
  }
  function text(c, s, x, y, size, o) {
    o = o || {};
    c.font = `${o.italic ? 'italic ' : ''}${o.weight || 800} ${size}px ${o.font || FONT}`;
    c.textAlign = o.align || 'center'; c.textBaseline = 'middle';
    if (o.shadow) { c.save(); c.fillStyle = o.shadow; c.fillText(s, x + size * 0.06, y + size * 0.08); c.restore(); }
    if (o.stroke) { c.lineJoin = 'round'; c.lineWidth = o.strokeW || size / 5; c.strokeStyle = o.stroke; c.strokeText(s, x, y); }
    c.fillStyle = o.color || OL; c.fillText(s, x, y);
  }
  function wrap(c, s, maxW, size, weight, font, italic) {
    c.font = `${italic ? 'italic ' : ''}${weight || 700} ${size}px ${font || FONT}`;
    const words = String(s).split(/\s+/).filter(Boolean); const lines = []; let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
    return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
  };

  // ---------- People ----------
  // Poses. Arm and leg angles are radians from straight down; positive swings away from the body.
  // a: upper limb, b: bend at the elbow or knee. Front-facing, flat illustrated style with outlines.
  const P = {
    stand: (t) => ({ la: 0.18, lb: 0.12, ra: 0.18, rb: 0.12, bob: Math.sin(t * 2.4) * 1.2 }),
    wave: (t) => ({ la: 0.18, lb: 0.1, ra: 2.5, rb: 0.5 + Math.sin(t * 11) * 0.45, face: 'laugh' }),
    cheer: (t) => { const j = Math.abs(Math.sin(t * 6)); return { la: 2.7 + Math.sin(t * 12) * 0.15, lb: 0.2, ra: 2.7 - Math.sin(t * 12) * 0.15, rb: 0.2, bob: -j * 22, lk: j * 0.5, rk: j * 0.5, face: 'laugh' }; },
    walk: (t) => { const s = Math.sin(t * 9); return { la: 0.2 + s * 0.35, lb: 0.25, ra: 0.2 - s * 0.35, rb: 0.25, lk: Math.max(0, s) * 0.9, rk: Math.max(0, -s) * 0.9, bob: -Math.abs(s) * 4 }; },
    run: (t) => { const s = Math.sin(t * 15); return { la: 0.5 + s * 0.7, lb: 1.3, ra: 0.5 - s * 0.7, rb: 1.3, lk: Math.max(0, s) * 1.4, rk: Math.max(0, -s) * 1.4, bob: -Math.abs(s) * 9, face: 'focus' }; },
    hold: (t) => ({ la: 0.25, lb: -1.9, ra: 0.25, rb: -1.9, bob: Math.sin(t * 2.4) * 1.2 }),
    holdR: (t) => ({ la: 0.18, lb: 0.12, ra: 0.3, rb: -1.7, bob: Math.sin(t * 2.4) * 1.2 }),
    phone: (t) => ({ la: 0.18, lb: 0.12, ra: 0.35, rb: -2.75, face: Math.sin(t * 5) > 0 ? 'talk' : 'smile', bob: Math.sin(t * 2.4) * 1.2 }),
    type: (t) => ({ la: 0.15, lb: -1.25 + Math.sin(t * 22) * 0.12, ra: 0.15, rb: -1.25 + Math.cos(t * 19) * 0.12, face: 'focus', eyeY: 1 }),
    stir: (t) => ({ la: 0.25, lb: -1.5, ra: 0.5 + Math.sin(t * 7) * 0.18, rb: -1.6 + Math.cos(t * 7) * 0.25, face: 'smile', eyeY: 1 }),
    point: (t) => ({ la: 0.18, lb: 0.1, ra: 1.75 + Math.sin(t * 3) * 0.08, rb: 0.05, face: 'talk' }),
    pray: (t) => ({ la: 0.32, lb: -2.2, ra: 0.32, rb: -2.2, face: 'calm', bob: Math.sin(t * 1.6) * 1 }),
    lift: (t) => { const k = (Math.sin(t * 4) + 1) / 2; return { la: lerp(0.9, 2.6, k), lb: lerp(-1.8, 0.1, k), ra: lerp(0.9, 2.6, k), rb: lerp(-1.8, 0.1, k), face: 'strain', lk: (1 - k) * 0.25, rk: (1 - k) * 0.25 }; },
    yoga: (t) => ({ la: 2.9, lb: -0.2, ra: 2.9, rb: -0.2, rk: 2.1, ra2: 0, face: 'calm', bob: Math.sin(t * 1.5) * 1, tree: true }),
    dance: (t) => { const s = Math.sin(t * 8); return { la: 1.6 + s * 0.9, lb: 0.6, ra: 1.6 - s * 0.9, rb: 0.6, lk: Math.max(0, s) * 0.6, rk: Math.max(0, -s) * 0.6, bob: -Math.abs(s) * 8, lean: s * 0.08, face: 'laugh' }; },
    sit: (t) => ({ la: 0.25, lb: -0.9, ra: 0.25, rb: -0.9, sit: true, bob: Math.sin(t * 2) * 0.8 }),
    sitHold: (t) => ({ la: 0.25, lb: -1.9, ra: 0.25, rb: -1.9, sit: true, eyeY: 1, bob: Math.sin(t * 2) * 0.8 }),
    swing: (t, p) => { const k = Math.sin(t * 5); return { la: 1.2 + k * 0.9, lb: -1.2, ra: 1.0 + k * 0.9, rb: -0.9, lean: k * 0.08, face: 'focus' }; },
    spike: (t) => { const k = (t * 1.4) % 1; const up = Math.sin(k * Math.PI); return { la: 1.2, lb: 0.4, ra: 2.9 - up * 1.5, rb: 0.1, bob: -up * 40, lk: up * 0.8, rk: up * 0.8, face: 'focus' }; },
    bump: (t) => ({ la: 0.55, lb: -0.9, ra: 0.55, rb: -0.9, lk: 0.5, rk: 0.5, bob: 6 + Math.sin(t * 6) * 3, face: 'wow' }),
    kick: (t) => { const k = (Math.sin(t * 6) + 1) / 2; return { la: 0.9, lb: 0.3, ra: 0.5, rb: 0.3, rl: 0.2 + k * 1.1, rk: -k * 0.4, lean: -0.05, face: 'focus' }; },
    dribble: (t) => ({ la: 0.18, lb: 0.1, ra: 0.6, rb: -0.5 + Math.sin(t * 10) * 0.3, lk: 0.25, rk: 0.25, bob: 4, face: 'focus' }),
    shoot: (t) => { const k = (t * 0.8) % 1; const up = Math.sin(Math.min(1, k * 2) * Math.PI / 2); return { la: lerp(0.5, 2.8, up), lb: lerp(-1.4, 0, up), ra: lerp(0.5, 2.8, up), rb: lerp(-1.4, 0, up), bob: -Math.sin(k * Math.PI) * 26, lk: 0.3, rk: 0.3, face: 'focus' }; },
    sleep: () => ({ face: 'sleep' }),
    sad: (t) => ({ la: 0.12, lb: 0.05, ra: 0.12, rb: 0.05, face: 'sad', bob: Math.sin(t * 1.5) * 1, eyeY: 1.5 }),
    swim: (t) => ({ swim: true, face: 'focus' }),
    hug: (t) => ({ la: 1.35, lb: -1.2, ra: 1.35, rb: -1.2, face: 'laugh', bob: Math.sin(t * 6) * 2 }),
    clap: (t) => { const k = Math.abs(Math.sin(t * 9)); return { la: 0.5, lb: -1.6 - k * 0.5, ra: 0.5, rb: -1.6 - k * 0.5, face: 'laugh', bob: -k * 3 }; },
    bow: (t, p) => { const k = Math.sin(clamp01(p) * Math.PI); return { la: 0.2, lb: 0.1, ra: 0.2, rb: 0.1, bow: k, face: 'laugh' }; }
  };

  // Draws one person standing with feet at (x, y), h tall. Returns hand and head positions for props.
  function person(c, x, y, h, look, pose, t, seed) {
    look = look || DEFAULT_ME;
    pose = Object.assign({ la: 0.18, lb: 0.12, ra: 0.18, rb: 0.12, ll: 0.06, lk: 0, rl: 0.06, rk: 0, bob: 0, lean: 0, face: 'smile' }, pose || {});
    const kid = look.age === 'kid';
    // Kids look younger the smaller they are: a 7-year-old has a bigger head for their size than a 12-year-old.
    const gk = kid ? clamp01(((look.years || 8) - 5) / 12) : 1;
    const kv = (kidV, adultV) => (kid ? lerp(kidV, adultV, gk) : adultV);
    const u = h / 100;
    const skin = SKINS[look.skin] || SKINS[2];
    const hairC = HAIR_COLORS[look.hairColor] || HAIR_COLORS.black;
    const top = OUTFITS[look.top] || OUTFITS.blue;
    const pants = PANTS[hash(seed || look.top) % PANTS.length];
    const headR = kv(16, 12.5) * u;
    const leg = kv(15, 19.5) * u;
    const torsoH = kv(22, 30) * u, tw = kv(22, 27) * u;
    const ol = Math.max(1.6, 2.4 * u);
    c.save();
    c.translate(x, y);
    if (pose.lean) c.rotate(pose.lean);
    // Shadow on the ground.
    if (!pose.swim) ellipse(c, 0, 0, 22 * u, 4.5 * u, 0, 'rgba(0,0,0,.16)');
    const sit = !!pose.sit;
    const legLen = sit ? leg * 0.55 : leg;
    const hipY = -(legLen * 2 + 3 * u) + pose.bob;
    const shY = hipY - torsoH;
    const out = {};
    if (pose.swim) {
      // Head and arms above the water line at y.
      const k = Math.sin(t * 6);
      seg(c, [[-tw * 0.4, -4 * u], [-tw * 0.9, -20 * u - k * 12 * u], [-tw * 1.2, -6 * u + k * 10 * u]], 6.5 * u, skin, ol);
      seg(c, [[tw * 0.4, -4 * u], [tw * 0.9, -20 * u + k * 12 * u], [tw * 1.2, -6 * u - k * 10 * u]], 6.5 * u, skin, ol);
      head(c, 0, -headR * 0.8, headR, look, pose, t, seed, u, skin, hairC, ol);
      c.restore();
      return { head: [x, y - headR * 0.8, headR] };
    }
    if (pose.face === 'sleep' && pose.lying) { c.restore(); return {}; }
    const bowK = pose.bow || 0;
    // Back hair (long and ponytail) sits behind the body.
    const headCY = shY - headR * 0.82 + bowK * headR * 0.9;
    const hipSpread = tw * 0.27;
    const legPts = (side, a, b) => {
      const sx = side * hipSpread, sy = hipY;
      if (sit) {
        const kx = sx + side * 6 * u, ky = sy + legLen * 0.3;
        return [[sx, sy], [kx, ky + legLen * 0.5], [kx + side * 1 * u, ky + legLen * 1.55]];
      }
      const kx = sx + side * Math.sin(a) * leg, ky = sy + Math.cos(a) * leg;
      const a2 = a - b * 0.5;
      return [[sx, sy], [kx + side * Math.sin(b) * 2 * u, ky - (1 - Math.cos(b)) * leg * 0.45], [kx + side * Math.sin(a2) * leg * Math.cos(b * 0.6), ky + Math.cos(a2) * leg * Math.cos(b * 0.8)]];
    };
    const lpts = legPts(-1, pose.ll, pose.lk), rpts = legPts(1, pose.rl, pose.rk);
    if (pose.tree) { rpts[1] = [tw * 0.55, hipY + leg * 0.6]; rpts[2] = [tw * 0.05, hipY + leg * 0.95]; }
    if (look.hair === 'long') { c.fillStyle = hairC; rr(c, -headR * 1.05, headCY - headR * 0.4, headR * 2.1, headR * 2.0, headR * 0.6); fillOut(c, hairC, ol); }
    if (look.hair === 'pony') { ellipse(c, headR * 0.95, headCY + headR * 0.35 + Math.sin(t * 6) * 1.5 * u, headR * 0.38, headR * 0.85, 0.35 + Math.sin(t * 6) * 0.12, hairC, ol); }
    [lpts, rpts].forEach(pts => {
      seg(c, pts, kv(7, 8.5) * u, pants, ol);
      const f = pts[2];
      ellipse(c, f[0] + (f[0] < 0 ? -2.5 : 2.5) * u, f[1] + 1 * u, 6.5 * u, 3.6 * u, 0, '#2d2a3a', ol * 0.8);
    });
    // Torso: a rounded shirt with a collar and a little shading.
    c.save();
    c.translate(0, hipY); c.rotate(bowK * 0.0); c.translate(0, -hipY);
    rr(c, -tw / 2, shY + bowK * torsoH * 0.35, tw, torsoH + 3 * u - bowK * torsoH * 0.35, 9 * u);
    fillOut(c, top, ol);
    c.save(); c.clip(); c.fillStyle = 'rgba(0,0,0,.1)'; c.fillRect(tw * 0.18, shY - 5, tw, torsoH + 10); c.restore();
    if (kid) { c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(-tw / 2 + ol, shY + torsoH * 0.45, tw - ol * 2, 3 * u); }
    c.beginPath(); c.moveTo(-4 * u, shY + bowK * torsoH * 0.35 + 0.5); c.lineTo(0, shY + 5 * u + bowK * torsoH * 0.35); c.lineTo(4 * u, shY + bowK * torsoH * 0.35 + 0.5);
    c.strokeStyle = shade(top, -0.35); c.lineWidth = 1.8 * u; c.stroke();
    c.restore();
    // Arms: sleeve color to the elbow, skin below, round hands.
    const arm = (side, a, b) => {
      const sx = side * (tw / 2 - 2.5 * u), sy = shY + 5 * u + bowK * torsoH * 0.3;
      const ul = kv(12, 15) * u, fl = kv(11, 14) * u;
      const ex = sx + side * Math.sin(a) * ul, ey = sy + Math.cos(a) * ul;
      const a2 = a + b;
      const hx = ex + side * Math.sin(a2) * fl, hy = ey + Math.cos(a2) * fl;
      seg(c, [[sx, sy], [ex, ey]], 7 * u, top, ol);
      seg(c, [[ex, ey], [hx, hy]], 5.6 * u, skin, ol);
      seg(c, [[sx, sy], [ex, ey]], 7 * u, top, false);
      circle(c, hx, hy, 3.9 * u, skin, ol * 0.8);
      return { x: hx, y: hy, ang: Math.atan2(hy - ey, hx - ex) };
    };
    out.lh = arm(-1, pose.la, pose.lb);
    out.rh = arm(1, pose.ra, pose.rb);
    head(c, 0, headCY, headR, look, pose, t, seed, u, skin, hairC, ol);
    c.restore();
    const rot = (p) => p && { x: x + p.x, y: y + p.y, ang: p.ang };
    out.lh = rot(out.lh); out.rh = rot(out.rh);
    out.head = [x, y + headCY, headR];
    out.u = u;
    return out;
  }

  function head(c, x, y, r, look, pose, t, seed, u, skin, hairC, ol) {
    // Ears, face, hair cap, eyes, brows, mouth, cheeks, glasses, beard.
    circle(c, x - r * 0.98, y + r * 0.08, r * 0.24, skin, ol * 0.8);
    circle(c, x + r * 0.98, y + r * 0.08, r * 0.24, skin, ol * 0.8);
    c.beginPath(); c.ellipse(x, y, r, r * 1.04, 0, 0, Math.PI * 2); fillOut(c, skin, ol);
    if (look.beard) {
      c.save(); c.beginPath(); c.ellipse(x, y, r, r * 1.04, 0, 0, Math.PI * 2); c.clip();
      c.beginPath(); c.moveTo(x - r * 1.05, y + r * 0.1); c.quadraticCurveTo(x - r * 0.95, y + r * 1.3, x, y + r * 1.2);
      c.quadraticCurveTo(x + r * 0.95, y + r * 1.3, x + r * 1.05, y + r * 0.1); c.lineTo(x + r * 0.72, y + r * 0.28);
      c.quadraticCurveTo(x + r * 0.3, y + r * 0.34, x, y + r * 0.36); c.quadraticCurveTo(x - r * 0.3, y + r * 0.34, x - r * 0.72, y + r * 0.28); c.closePath();
      c.globalAlpha = 0.92; c.fillStyle = hairC; c.fill(); c.globalAlpha = 1;
      ellipse(c, x, y + r * 0.6, r * 0.3, r * 0.17, 0, skin);
      c.restore();
    }
    hairCap(c, x, y, r, look, hairC, ol, t);
    const face = pose.face || 'smile';
    const ey = y + r * 0.02 + (pose.eyeY || 0) * u;
    const ex = r * 0.38;
    const blink = face === 'sleep' || face === 'calm' || ((t + (hash(seed || '') % 37) / 10) % 3.4) < 0.13;
    c.lineCap = 'round';
    if (blink) {
      c.strokeStyle = OL; c.lineWidth = 1.7 * u;
      [-1, 1].forEach(s => { c.beginPath(); c.arc(x + s * ex, ey - r * 0.02, r * 0.17, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); });
    } else {
      const big = face === 'wow' ? 1.2 : 1;
      [-1, 1].forEach(s => {
        ellipse(c, x + s * ex, ey, r * 0.2 * big, r * 0.25 * big, 0, '#fff', 1.1 * u);
        circle(c, x + s * ex + r * 0.04, ey + r * 0.05 + (pose.eyeY || 0) * u * 0.6, r * 0.12, '#2b2433');
        circle(c, x + s * ex + r * 0.08, ey - r * 0.02, r * 0.045, '#fff');
      });
    }
    // Brows.
    c.strokeStyle = look.hair === 'bald' ? shade(skin, -0.45) : hairC; c.lineWidth = 2 * u;
    const bt = face === 'sad' ? 0.18 : face === 'focus' || face === 'strain' ? -0.15 : 0;
    [-1, 1].forEach(s => { c.beginPath(); c.moveTo(x + s * (ex - r * 0.18), y - r * 0.36 + s * bt * r * 0.3 * -1 + (bt > 0 ? -s * 0 : 0)); c.lineTo(x + s * (ex + r * 0.17), y - r * 0.38 - bt * r * 0.3 * (s === 1 ? 1 : 1) * (face === 'sad' ? -1 : 1)); c.stroke(); });
    // Nose.
    c.strokeStyle = shade(skin, -0.3); c.lineWidth = 1.6 * u;
    c.beginPath(); c.arc(x, y + r * 0.25, r * 0.1, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
    // Cheeks.
    c.fillStyle = 'rgba(255,110,120,.28)';
    [-1, 1].forEach(s => { c.beginPath(); c.ellipse(x + s * r * 0.58, y + r * 0.38, r * 0.17, r * 0.1, 0, 0, Math.PI * 2); c.fill(); });
    // Mouth.
    const my = y + r * 0.55;
    c.strokeStyle = OL; c.lineWidth = 1.8 * u;
    if (face === 'laugh' || face === 'talk') {
      const open = face === 'talk' ? 0.12 + Math.abs(Math.sin(t * 14)) * 0.12 : 0.26;
      c.beginPath(); c.moveTo(x - r * 0.3, my - r * 0.05); c.quadraticCurveTo(x, my + r * open * 2.2, x + r * 0.3, my - r * 0.05); c.closePath();
      c.fillStyle = '#7a2a3a'; c.fill(); c.stroke();
      c.save(); c.clip(); circle(c, x, my + r * open * 1.4, r * 0.16, '#ff8a9a'); c.restore();
    } else if (face === 'wow') { ellipse(c, x, my + r * 0.04, r * 0.11, r * 0.15, 0, '#7a2a3a', 1.4 * u); }
    else if (face === 'sad') { c.beginPath(); c.arc(x, my + r * 0.22, r * 0.22, 1.2 * Math.PI, 1.8 * Math.PI); c.stroke(); }
    else if (face === 'strain' || face === 'focus') { c.beginPath(); c.moveTo(x - r * 0.18, my + r * 0.02); c.quadraticCurveTo(x, my + (face === 'focus' ? r * 0.07 : -r * 0.03), x + r * 0.18, my + r * 0.02); c.stroke(); }
    else if (face === 'sleep') { ellipse(c, x, my + r * 0.04, r * 0.07, r * 0.06, 0, '#7a2a3a'); }
    else { c.beginPath(); c.arc(x, my - r * 0.12, r * 0.26, 0.2 * Math.PI, 0.8 * Math.PI); c.stroke(); }
    if (look.glasses) {
      c.strokeStyle = '#1c1a24'; c.lineWidth = 1.7 * u;
      [-1, 1].forEach(s => { c.beginPath(); c.arc(x + s * ex, ey, r * 0.3, 0, Math.PI * 2); c.stroke(); });
      c.beginPath(); c.moveTo(x - ex + r * 0.3, ey); c.lineTo(x + ex - r * 0.3, ey); c.stroke();
    }
  }

  function hairCap(c, x, y, r, look, col, ol, t) {
    const st = look.hair;
    if (st === 'bald') { c.save(); c.globalAlpha = 0.9; ellipse(c, x - r * 0.9, y - r * 0.1, r * 0.16, r * 0.3, 0, col); ellipse(c, x + r * 0.9, y - r * 0.1, r * 0.16, r * 0.3, 0, col); c.restore(); return; }
    c.save();
    c.fillStyle = col; c.strokeStyle = OL; c.lineWidth = ol;
    if (st === 'curly') {
      for (let i = 0; i < 9; i++) { const a = Math.PI * (0.95 + i * 0.1375); circle(c, x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.95, r * 0.34, col, ol * 0.7); }
      circle(c, x, y - r * 0.62, r * 0.52, col);
    } else if (st === 'spiky') {
      c.beginPath(); c.moveTo(x - r * 1.04, y + r * 0.05);
      for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.0 + i / 10); const rr2 = i % 2 ? r * 1.34 : r * 1.04; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2 - (i % 2 ? r * 0.05 : 0)); }
      c.lineTo(x + r * 1.04, y + r * 0.05); c.quadraticCurveTo(x + r * 0.7, y - r * 0.45, x, y - r * 0.5); c.quadraticCurveTo(x - r * 0.7, y - r * 0.45, x - r * 1.04, y + r * 0.05);
      c.closePath(); c.fill(); c.stroke();
    } else {
      // short, side, long, bun, pony: a cap with a fringe.
      c.beginPath();
      c.moveTo(x - r * 1.06, y + r * (st === 'long' ? 0.6 : 0.12));
      c.bezierCurveTo(x - r * 1.18, y - r * 1.25, x + r * 1.18, y - r * 1.25, x + r * 1.06, y + r * (st === 'long' ? 0.6 : 0.12));
      if (st === 'side') { c.quadraticCurveTo(x + r * 0.85, y - r * 0.45, x + r * 0.1, y - r * 0.5); c.quadraticCurveTo(x - r * 0.6, y - r * 0.35, x - r * 1.06, y + r * 0.12); }
      else if (st === 'long' || st === 'pony' || st === 'bun') { c.quadraticCurveTo(x + r * 0.9, y - r * 0.55, x + r * 0.05, y - r * 0.55); c.quadraticCurveTo(x - r * 0.9, y - r * 0.55, x - r * 1.06, y + r * (st === 'long' ? 0.6 : 0.12)); }
      else { c.quadraticCurveTo(x + r * 0.6, y - r * 0.62, x, y - r * 0.52); c.quadraticCurveTo(x - r * 0.6, y - r * 0.62, x - r * 1.06, y + r * 0.12); }
      c.closePath(); c.fill(); c.stroke();
      if (st === 'bun') circle(c, x, y - r * 1.18, r * 0.42, col, ol);
      // A shine on the hair.
      c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = r * 0.1; c.beginPath(); c.arc(x - r * 0.1, y - r * 0.2, r * 0.75, 1.2 * Math.PI, 1.42 * Math.PI); c.stroke();
    }
    c.restore();
  }

  // Things people hold, drawn at a hand, turned with the forearm.
  function prop(c, kind, hand, u, t) {
    if (!hand) return;
    c.save(); c.translate(hand.x, hand.y);
    const ang = hand.ang - Math.PI / 2;
    const ol = Math.max(1.4, 2 * u);
    if (kind === 'racket' || kind === 'bat' || kind === 'club' || kind === 'spoon' || kind === 'wand') {
      c.rotate(ang);
      if (kind === 'racket') { seg(c, [[0, 0], [0, 16 * u]], 3 * u, '#7a4b2a', ol * 0.7); ellipse(c, 0, 26 * u, 8 * u, 11 * u, 0, 'rgba(255,255,255,.35)', ol); c.strokeStyle = 'rgba(42,34,56,.4)'; c.lineWidth = 0.8 * u; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 3 * u, 16 * u); c.lineTo(i * 3 * u, 36 * u); c.stroke(); } }
      else if (kind === 'bat') { c.beginPath(); c.moveTo(-1.6 * u, -2 * u); c.lineTo(1.6 * u, -2 * u); c.lineTo(4.5 * u, 40 * u); c.lineTo(-4.5 * u, 40 * u); c.closePath(); fillOut(c, '#e9c98a', ol); seg(c, [[0, -4 * u], [0, 10 * u]], 3.4 * u, '#3b3b5c', ol * 0.6); }
      else if (kind === 'club') { seg(c, [[0, 0], [0, 44 * u]], 2.2 * u, '#c8ccd6', ol * 0.6); ellipse(c, 3 * u, 46 * u, 5 * u, 2.5 * u, 0, '#8d93a3', ol * 0.7); }
      else if (kind === 'spoon') { seg(c, [[0, 0], [0, 22 * u]], 2.4 * u, '#b8875a', ol * 0.6); ellipse(c, 0, 24 * u, 3 * u, 4 * u, 0, '#b8875a', ol * 0.6); }
      else { seg(c, [[0, 0], [0, 18 * u]], 2.4 * u, '#3b3b5c', ol * 0.6); }
    } else if (kind === 'phone') { rr(c, -3.5 * u, -9 * u, 7 * u, 13 * u, 1.6 * u); fillOut(c, '#2d2a3a', ol * 0.7); }
    else if (kind === 'cup') { rr(c, -5 * u, -10 * u, 10 * u, 11 * u, 2 * u); fillOut(c, '#fff', ol * 0.8); c.fillStyle = '#c0392b'; c.fillRect(-5 * u + 1, -6 * u, 10 * u - 2, 2.4 * u); steam(c, 0, -14 * u, u, t); }
    else if (kind === 'book') { c.rotate(-0.05); rr(c, -13 * u, -12 * u, 26 * u, 16 * u, 1.5 * u); fillOut(c, '#e85d4f', ol); c.fillStyle = '#fff7e8'; c.fillRect(-11 * u, -10 * u, 10 * u, 12 * u); c.fillRect(1 * u, -10 * u, 10 * u, 12 * u); seg(c, [[0, -11 * u], [0, 3 * u]], 1, OL, false); }
    else if (kind === 'controller') { rr(c, -11 * u, -6 * u, 22 * u, 10 * u, 5 * u); fillOut(c, '#3a3f58', ol); circle(c, 6 * u, -2 * u, 1.6 * u, '#ff5a6e'); circle(c, -6 * u, -2 * u, 1.6 * u, '#5ad1ff'); }
    else if (kind === 'bag') { c.rotate(0); rr(c, -9 * u, 0, 18 * u, 18 * u, 3 * u); fillOut(c, '#d9a066', ol); circle(c, -3 * u, -1 * u, 4 * u, '#5bbf4a'); circle(c, 4 * u, -2 * u, 3.5 * u, '#f2c230'); }
    else if (kind === 'can') { rr(c, -2 * u, -2 * u, 18 * u, 13 * u, 3 * u); fillOut(c, '#4aa3df', ol); seg(c, [[16 * u, 2 * u], [26 * u, -6 * u]], 2.6 * u, '#4aa3df', ol * 0.6); for (let i = 0; i < 4; i++) { const k = (t * 2 + i / 4) % 1; circle(c, (26 + k * 6) * u, (-4 + k * 26) * u, 1.3 * u, 'rgba(90,180,255,.8)'); } }
    else if (kind === 'popcorn') { c.beginPath(); c.moveTo(-8 * u, -12 * u); c.lineTo(8 * u, -12 * u); c.lineTo(6 * u, 4 * u); c.lineTo(-6 * u, 4 * u); c.closePath(); fillOut(c, '#fff', ol); c.fillStyle = '#e74c3c'; c.fillRect(-3 * u, -11 * u, 2.5 * u, 14 * u); c.fillRect(2.5 * u, -11 * u, 2.5 * u, 14 * u); for (let i = 0; i < 5; i++) circle(c, (-6 + i * 3) * u, -14 * u - (i % 2) * 2 * u, 3 * u, '#fff3c4', ol * 0.5); }
    else if (kind === 'umbrella') { seg(c, [[0, 0], [0, -46 * u]], 2 * u, '#3b3b5c', ol * 0.6); c.beginPath(); c.arc(0, -46 * u, 30 * u, Math.PI, 0); c.closePath(); fillOut(c, '#e04a5a', ol); }
    else if (kind === 'ball') { circle(c, 0, -6 * u, 6 * u, '#ff8a3d', ol); }
    else if (kind === 'clip') { rr(c, -8 * u, -12 * u, 16 * u, 20 * u, 2 * u); fillOut(c, '#c98d5e', ol); c.fillStyle = '#fff'; c.fillRect(-6 * u, -9 * u, 12 * u, 15 * u); }
    else if (kind === 'mic') { seg(c, [[0, 0], [0, -10 * u]], 3 * u, '#3b3b5c', ol * 0.6); circle(c, 0, -13 * u, 4.5 * u, '#9aa0b4', ol); }
    c.restore();
  }
  function steam(c, x, y, u, t) {
    c.save(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2 * u; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.8 + i / 3) % 1;
      c.globalAlpha = 1 - k;
      c.beginPath(); c.moveTo(x + (i - 1) * 5 * u, y - k * 18 * u);
      c.bezierCurveTo(x + (i - 1) * 5 * u + 4 * u, y - k * 18 * u - 5 * u, x + (i - 1) * 5 * u - 4 * u, y - k * 18 * u - 9 * u, x + (i - 1) * 5 * u, y - k * 18 * u - 13 * u);
      c.stroke();
    }
    c.restore();
  }
  // ---------- Sky and light ----------
  // From the time of each update: night, sunrise, day, sunset, night.
  const SKIES = [
    { to: 5.5, top: '#0e1440', bot: '#3a3f7c', night: true },
    { to: 8.5, top: '#ff9b7c', bot: '#ffe2b5', dawn: true },
    { to: 17, top: '#53aef8', bot: '#d6efff' },
    { to: 20, top: '#ff7657', bot: '#9a6cc4', dusk: true },
    { to: 24.1, top: '#0e1440', bot: '#3a3f7c', night: true }
  ];
  const skyAt = (h) => SKIES.find(s => h < s.to) || SKIES[0];
  function drawSky(c, hour, t, y1) {
    const s = skyAt(hour);
    const g = c.createLinearGradient(0, 0, 0, y1);
    g.addColorStop(0, s.top); g.addColorStop(1, s.bot);
    c.fillStyle = g; c.fillRect(-120, -120, W + 240, y1 + 120);
    if (s.night) {
      for (let i = 0; i < 26; i++) { c.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.7 + i * 1.3)); circle(c, (i * 97 + 31) % (W + 160) - 80, 30 + (i * 61) % Math.max(60, y1 - 140), i % 5 ? 1.4 : 2.4, '#fff'); }
      c.globalAlpha = 1;
      circle(c, 430, 170, 40, 'rgba(255,246,200,.18)'); circle(c, 430, 170, 30, '#fff3c0'); circle(c, 444, 160, 26, s.top);
    } else {
      const k = clamp01((hour - 6) / 14);
      const sx = lerp(40, 500, k), sy = 330 - Math.sin(k * Math.PI) * 190;
      circle(c, sx, sy, 70, s.dawn || s.dusk ? 'rgba(255,210,120,.25)' : 'rgba(255,240,170,.35)');
      circle(c, sx, sy, 42, s.dawn || s.dusk ? '#ffc45c' : '#ffe066');
    }
    // Clouds drift by.
    c.globalAlpha = s.night ? 0.18 : 0.9;
    for (let i = 0; i < 3; i++) {
      const x = ((i * 230 + t * (10 + i * 4)) % 820) - 140, y = 90 + i * 70;
      cloud(c, x, y, 1 - i * 0.15, s.dusk ? '#ffd9e6' : '#fff');
    }
    c.globalAlpha = 1;
  }
  function cloud(c, x, y, k, col) {
    c.fillStyle = col;
    c.beginPath(); c.arc(x, y, 26 * k, 0, 7); c.arc(x + 30 * k, y - 14 * k, 30 * k, 0, 7); c.arc(x + 62 * k, y, 24 * k, 0, 7); c.arc(x + 30 * k, y + 6 * k, 24 * k, 0, 7); c.fill();
  }
  function hills(c, y, col, amp, seed, y2) {
    c.fillStyle = col; c.beginPath(); c.moveTo(-140, y2 || H + 40); c.lineTo(-140, y);
    for (let x = -140; x <= W + 140; x += 20) c.lineTo(x, y - Math.sin(x / 90 + seed) * amp - Math.sin(x / 37 + seed * 2) * amp * 0.25);
    c.lineTo(W + 140, y2 || H + 40); c.closePath(); c.fill();
  }
  function tree(c, x, y, k, col) {
    seg(c, [[x, y], [x, y - 60 * k]], 12 * k, '#8a5a35', 2.5);
    circle(c, x - 22 * k, y - 70 * k, 30 * k, col || '#3fae5a', 2.5); circle(c, x + 22 * k, y - 72 * k, 30 * k, col || '#3fae5a', 2.5); circle(c, x, y - 100 * k, 36 * k, col || '#4cbe66', 2.5);
    circle(c, x - 8 * k, y - 108 * k, 10 * k, 'rgba(255,255,255,.18)');
  }
  function bush(c, x, y, k) { circle(c, x - 18 * k, y, 18 * k, '#3a9c52', 2.5); circle(c, x + 18 * k, y, 18 * k, '#3a9c52', 2.5); circle(c, x, y - 12 * k, 22 * k, '#46b05f', 2.5); }
  function flowers(c, y0, t) {
    for (let i = 0; i < 14; i++) { const x = (i * 83 + 20) % (W + 120) - 60, y = y0 + (i * 37) % 160; seg(c, [[x, y], [x, y - 12]], 2, '#2f8a43', false); circle(c, x, y - 14, 4.5, ['#ff7aa2', '#ffd23f', '#fff', '#b98cff'][i % 4]); }
  }
  function grass(c, y) {
    const g = c.createLinearGradient(0, y, 0, H); g.addColorStop(0, '#7fd06a'); g.addColorStop(1, '#4fae4f');
    c.fillStyle = g; c.fillRect(-140, y, W + 280, H - y + 60);
  }
  function skyline(c, y, col, seed) {
    c.fillStyle = col;
    for (let i = 0; i < 12; i++) { const w = 40 + (hash(seed + i) % 40), h = 60 + (hash(seed * 3 + i) % 140); c.fillRect(-120 + i * 70, y - h, w, h + 2); }
    c.fillStyle = 'rgba(255,240,170,.55)';
    for (let i = 0; i < 40; i++) { const x = -110 + (i * 47) % 820, yy = y - 20 - (i * 29) % 110; c.fillRect(x, yy, 6, 8); }
  }
  // Inside: a wall, a floor and a window that shows the sky at that hour.
  function room(c, ctx, wall, floor) {
    c.fillStyle = wall; c.fillRect(-140, -140, W + 280, 720);
    c.fillStyle = 'rgba(0,0,0,.05)'; for (let x = -140; x < W + 140; x += 36) c.fillRect(x, -140, 2, 720);
    const g = c.createLinearGradient(0, 580, 0, H); g.addColorStop(0, floor); g.addColorStop(1, shade(floor, -0.2));
    c.fillStyle = g; c.fillRect(-140, 580, W + 280, H - 520);
    c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 2;
    for (let i = -6; i < 14; i++) { c.beginPath(); c.moveTo(W / 2 + i * 70 - 280, 580); c.lineTo(W / 2 + (i * 70 - 280) * 1.8, H); c.stroke(); }
    c.fillStyle = shade(wall, -0.25); c.fillRect(-140, 570, W + 280, 12);
  }
  function windowAt(c, ctx, x, y, w, h) {
    c.save(); rr(c, x, y, w, h, 8); c.clip();
    c.translate(x, y); c.scale(w / W, h / 500);
    drawSky(c, ctx.hour, ctx.t, 500);
    hills(c, 470, '#7cc47c', 30, 1); 
    c.restore();
    rr(c, x, y, w, h, 8); fillOut(c, null, 6);
    seg(c, [[x + w / 2, y], [x + w / 2, y + h]], 5, '#fff', 3); seg(c, [[x, y + h / 2], [x + w, y + h / 2]], 5, '#fff', 3);
    rr(c, x - 10, y + h - 4, w + 20, 14, 4); fillOut(c, '#fff', 3);
  }
  function plant(c, x, y, k) {
    for (let i = -2; i <= 2; i++) ellipse(c, x + i * 9 * k, y - 46 * k - Math.abs(i) * -6 * k, 9 * k, 24 * k, i * 0.35, '#3ea65a', 2);
    c.beginPath(); c.moveTo(x - 22 * k, y - 30 * k); c.lineTo(x + 22 * k, y - 30 * k); c.lineTo(x + 16 * k, y); c.lineTo(x - 16 * k, y); c.closePath(); fillOut(c, '#e07a4f', 3);
  }
  function frameArt(c, x, y, w, h, col) { rr(c, x, y, w, h, 4); fillOut(c, '#fff', 4); c.fillStyle = col; c.fillRect(x + 8, y + 8, w - 16, h - 16); hills(c, y + h - 14, 'rgba(255,255,255,.5)', 6, x, y + h - 8); }
  function sofa(c, x, y, w, col) {
    rr(c, x, y - 120, w, 80, 22); fillOut(c, col, 4);
    rr(c, x - 22, y - 80, 50, 80, 18); fillOut(c, shade(col, -0.1), 4); rr(c, x + w - 28, y - 80, 50, 80, 18); fillOut(c, shade(col, -0.1), 4);
    rr(c, x + 20, y - 60, w - 40, 50, 14); fillOut(c, shade(col, 0.12), 4);
  }
  function table(c, x, y, w, col) { rr(c, x, y, w, 18, 6); fillOut(c, col || '#b9835a', 4); seg(c, [[x + 20, y + 16], [x + 20, y + 110]], 10, col || '#a06e48', 3); seg(c, [[x + w - 20, y + 16], [x + w - 20, y + 110]], 10, col || '#a06e48', 3); }

  // Each set is drawn in layers; far layers move less when the camera pans (parallax).
  const SETS = {
    park(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 560));
      ctx.layer(0.3, () => { hills(c, 470, '#a6dba0', 30, 1); hills(c, 520, '#86cc82', 22, 4); });
      ctx.layer(0.6, () => { tree(c, 40, 560, 1); tree(c, 470, 555, 0.9, '#36a352'); bush(c, 330, 560, 0.9); });
      ctx.layer(1, () => { grass(c, 555); c.fillStyle = '#e8d9b0'; c.beginPath(); c.ellipse(W / 2, 760, 420, 60, 0, 0, 7); c.fill(); flowers(c, 600, ctx.t); });
    },
    hills(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 560));
      ctx.layer(0.25, () => { c.fillStyle = '#8f9fc4'; c.beginPath(); c.moveTo(-140, 520); c.lineTo(60, 300); c.lineTo(180, 420); c.lineTo(320, 250); c.lineTo(520, 470); c.lineTo(680, 330); c.lineTo(700, 560); c.lineTo(-140, 560); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(320, 250); c.lineTo(285, 290); c.lineTo(355, 290); c.fill(); });
      ctx.layer(0.5, () => { hills(c, 540, '#6fbf72', 26, 2); tree(c, 470, 570, 0.7, '#2f8f4a'); tree(c, 60, 575, 0.75, '#2f8f4a'); });
      ctx.layer(1, () => { grass(c, 590); c.fillStyle = '#c9a877'; c.beginPath(); c.moveTo(150, 590); c.lineTo(390, 590); c.lineTo(560, H); c.lineTo(-20, H); c.fill(); });
    },
    beach(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 500));
      ctx.layer(0.35, () => { c.fillStyle = '#2f8fd6'; c.fillRect(-140, 470, W + 280, 90); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 3; for (let i = 0; i < 6; i++) { const y = 485 + i * 14, o = Math.sin(ctx.t * 2 + i) * 20; c.beginPath(); for (let x = -140; x < W + 140; x += 30) c.lineTo(x + o, y + Math.sin(x / 30 + ctx.t * 3) * 3); c.stroke(); } });
      ctx.layer(1, () => { const g = c.createLinearGradient(0, 555, 0, H); g.addColorStop(0, '#f8e2a6'); g.addColorStop(1, '#ecc77c'); c.fillStyle = g; c.fillRect(-140, 555, W + 280, H); c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); for (let x = -140; x < W + 140; x += 20) c.lineTo(x, 556 + Math.sin(x / 25 + ctx.t * 2) * 4); c.lineTo(W + 140, 552); c.lineTo(-140, 552); c.fill(); });
    },
    court(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 560));
      ctx.layer(0.3, () => { skyline(c, 520, '#9fb6d6', 7); });
      ctx.layer(0.6, () => { c.strokeStyle = 'rgba(60,70,90,.55)'; c.lineWidth = 2; for (let x = -140; x < W + 140; x += 18) { c.beginPath(); c.moveTo(x, 420); c.lineTo(x + 60, 560); c.moveTo(x + 60, 420); c.lineTo(x, 560); c.stroke(); } seg(c, [[-140, 420], [W + 140, 420]], 6, '#55607a', 2); });
      ctx.layer(1, () => { c.fillStyle = ctx.surface || '#3d8b5b'; c.fillRect(-140, 555, W + 280, H); c.fillStyle = ctx.inner || '#4aa36b'; c.beginPath(); c.moveTo(60, 575); c.lineTo(480, 575); c.lineTo(600, H); c.lineTo(-60, H); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(60, 575); c.lineTo(480, 575); c.lineTo(600, H); c.moveTo(60, 575); c.lineTo(-60, H); c.moveTo(270, 575); c.lineTo(270, H); c.stroke(); });
    },
    field(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 560));
      ctx.layer(0.35, () => { c.fillStyle = '#7c86a6'; c.fillRect(-140, 430, W + 280, 110); for (let i = 0; i < 140; i++) circle(c, -130 + (i * 37) % (W + 260), 445 + Math.floor(i / 24) * 16, 4, ['#ff6b6b', '#ffd23f', '#5ad1ff', '#fff', '#9b8cff'][i % 5]); seg(c, [[-30, 440], [-30, 260]], 6, '#ccd', 2); seg(c, [[570, 440], [570, 260]], 6, '#ccd', 2); rr(c, -60, 240, 60, 30, 4); fillOut(c, '#fff8c4', 3); rr(c, 540, 240, 60, 30, 4); fillOut(c, '#fff8c4', 3); });
      ctx.layer(1, () => { c.fillStyle = '#4fae4f'; c.fillRect(-140, 540, W + 280, H); c.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 10; i++) c.fillRect(-140 + i * 90, 540, 45, H); if (ctx.pitch) { c.fillStyle = '#d9c48b'; c.beginPath(); c.moveTo(40, 640); c.lineTo(520, 640); c.lineTo(560, 800); c.lineTo(0, 800); c.fill(); } });
    },
    pool(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 470));
      ctx.layer(0.4, () => { tree(c, 60, 480, 0.8); tree(c, 480, 480, 0.75, '#36a352'); c.fillStyle = '#e9edf5'; c.fillRect(-140, 470, W + 280, 60); });
      ctx.layer(1, () => {
        c.fillStyle = '#e3e8f0'; c.fillRect(-140, 520, W + 280, 50);
        const g = c.createLinearGradient(0, 570, 0, H); g.addColorStop(0, '#46c3f0'); g.addColorStop(1, '#1f8fd1'); c.fillStyle = g; c.fillRect(-140, 570, W + 280, H);
        c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 3;
        for (let i = 0; i < 9; i++) { c.beginPath(); const y = 600 + i * 40; for (let x = -140; x < W + 140; x += 24) c.lineTo(x, y + Math.sin(x / 30 + ctx.t * 3 + i) * 5); c.stroke(); }
        [650, 790].forEach(y => { for (let x = -140; x < W + 140; x += 22) circle(c, x + ((ctx.t * 6) % 22), y, 6, Math.floor(x / 22) % 2 ? '#ff5a6e' : '#fff', 1.5); });
      });
    },
    street(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 520));
      ctx.layer(0.3, () => skyline(c, 470, '#a5b4d4', 3));
      ctx.layer(0.6, () => {
        const shops = ['#ff9f80', '#9be1c9', '#ffd56b', '#b9a7ff', '#8fd0ff'];
        for (let i = 0; i < 6; i++) { const x = -130 + i * 140; rr(c, x, 330, 130, 230, 6); fillOut(c, shops[i % 5], 3); rr(c, x + 15, 420, 100, 80, 4); fillOut(c, '#dff4ff', 3); c.fillStyle = shops[(i + 2) % 5]; for (let s = 0; s < 6; s++) { c.fillStyle = s % 2 ? '#fff' : shops[(i + 2) % 5]; c.fillRect(x + s * 21.6, 395, 21.6, 20); } c.strokeStyle = OL; c.lineWidth = 3; c.strokeRect(x, 395, 130, 20); }
      });
      ctx.layer(1, () => { c.fillStyle = '#c9c4bd'; c.fillRect(-140, 555, W + 280, 70); c.fillStyle = '#5b5f6e'; c.fillRect(-140, 620, W + 280, H); c.fillStyle = '#fff'; for (let x = -140; x < W + 140; x += 90) c.fillRect(x, 780, 50, 8); seg(c, [[-140, 620], [W + 140, 620]], 6, '#aaa39a', 2); });
    },
    school(c, ctx) {
      ctx.layer(0.15, () => drawSky(c, ctx.hour, ctx.t, 560));
      ctx.layer(0.35, () => { hills(c, 520, '#9fd59a', 20, 3); });
      ctx.layer(0.6, () => {
        rr(c, 90, 330, 360, 230, 6); fillOut(c, '#e8735a', 4);
        c.beginPath(); c.moveTo(70, 335); c.lineTo(270, 250); c.lineTo(470, 335); c.closePath(); fillOut(c, '#b8483a', 4);
        circle(c, 270, 300, 24, '#fff', 3); seg(c, [[270, 300], [270, 286]], 3, OL, false); seg(c, [[270, 300], [281, 304]], 3, OL, false);
        for (let i = 0; i < 4; i++) { rr(c, 110 + i * 86, 370, 56, 50, 4); fillOut(c, '#cfeeff', 3); }
        rr(c, 240, 470, 60, 90, 4); fillOut(c, '#7a4a2e', 3);
        text(c, 'SCHOOL', 270, 445, 22, { color: '#fff' });
        tree(c, 30, 560, 0.8); tree(c, 510, 560, 0.75, '#36a352');
      });
      ctx.layer(1, () => { c.fillStyle = '#c9c4bd'; c.fillRect(-140, 555, W + 280, 80); c.fillStyle = '#5b5f6e'; c.fillRect(-140, 630, W + 280, H); c.fillStyle = '#ffd23f'; for (let x = -140; x < W + 140; x += 90) c.fillRect(x, 800, 50, 8); });
    },
    kitchen(c, ctx) {
      ctx.layer(0.4, () => { room(c, ctx, '#ffeed8', '#d9b48a'); windowAt(c, ctx, 190, 150, 170, 150); c.fillStyle = '#fff'; for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { rr(c, -100 + i * 80, 340 + j * 40, 76, 36, 3); fillOut(c, j % 2 ? '#e9f6f2' : '#f7fbfa', 1.5); } rr(c, -110, 60, 260, 120, 8); fillOut(c, '#7fc8b5', 4); rr(c, 400, 60, 260, 120, 8); fillOut(c, '#7fc8b5', 4); });
      ctx.layer(0.7, () => { rr(c, -120, 460, W + 240, 140, 6); fillOut(c, '#6bb6a3', 4); rr(c, -130, 450, W + 260, 22, 4); fillOut(c, '#f2efe8', 4); rr(c, 460, 220, 120, 380, 12); fillOut(c, '#eef2f6', 4); seg(c, [[475, 300], [475, 360]], 6, '#9aa', 2); });
    },
    living(c, ctx) {
      ctx.layer(0.4, () => { room(c, ctx, ctx.wall || '#e6defa', '#c99c74'); windowAt(c, ctx, 60, 140, 160, 190); frameArt(c, 300, 170, 90, 70, '#ffb38a'); frameArt(c, 410, 190, 70, 90, '#8fd0ff'); plant(c, 480, 580, 1.1); });
      ctx.layer(0.7, () => { if (!ctx.noSofa) sofa(c, 120, 600, 300, ctx.sofa || '#5f7fd1'); c.fillStyle = 'rgba(255,120,120,.35)'; c.beginPath(); c.ellipse(W / 2, 760, 250, 60, 0, 0, 7); c.fill(); });
    },
    office(c, ctx) {
      ctx.layer(0.25, () => { c.save(); c.beginPath(); c.rect(-140, -140, W + 280, 720); c.clip(); drawSky(c, ctx.hour, ctx.t, 600); skyline(c, 560, '#8ea4c8', 11); c.restore(); });
      ctx.layer(0.4, () => { c.fillStyle = '#e3e9f3'; c.fillRect(-140, -140, 90, 720); c.fillRect(W + 50, -140, 90, 720); c.fillRect(-140, -140, W + 280, 110); for (let x = 40; x < W; x += 150) seg(c, [[x, -30], [x, 580]], 10, '#cfd7e6', 3); const g = c.createLinearGradient(0, 580, 0, H); g.addColorStop(0, '#9fa9bd'); g.addColorStop(1, '#7c879e'); c.fillStyle = g; c.fillRect(-140, 580, W + 280, H); });
      ctx.layer(0.7, () => { plant(c, 40, 600, 1.2); });
    },
    store(c, ctx) {
      ctx.layer(0.4, () => {
        room(c, ctx, '#fff4e0', '#e7e3dc');
        for (let r = 0; r < 3; r++) { const sx = -120 + r * 250; rr(c, sx, 180, 230, 400, 6); fillOut(c, '#f0e2c8', 4); for (let s = 0; s < 5; s++) { seg(c, [[sx, 250 + s * 70], [sx + 230, 250 + s * 70]], 8, '#c79a64', 2); for (let k = 0; k < 7; k++) { const col = ['#ff6b6b', '#ffd23f', '#4fc36b', '#5ab0ff', '#ff9f43', '#b98cff'][(r * 5 + s + k) % 6]; rr(c, sx + 8 + k * 31, 250 + s * 70 - 44, 24, 40, 4); fillOut(c, col, 2); } } }
        rr(c, 140, 90, 260, 54, 12); fillOut(c, '#ff6b6b', 4); text(c, 'FRESH MARKET', 270, 118, 24, { color: '#fff' });
      });
    },
    clinic(c, ctx) {
      ctx.layer(0.4, () => { room(c, ctx, '#e2f4f7', '#cfd9dc'); rr(c, 330, 150, 120, 120, 16); fillOut(c, '#fff', 4); c.fillStyle = '#ef4b5d'; c.fillRect(375, 170, 30, 80); c.fillRect(350, 195, 80, 30); windowAt(c, ctx, 70, 150, 160, 160); for (let i = 0; i < 4; i++) { rr(c, -40 + i * 160, 470, 110, 60, 10); fillOut(c, '#7cc6d6', 3); } });
    },
    temple(c, ctx) {
      ctx.layer(0.4, () => {
        room(c, ctx, '#fbe3c4', '#d7a66c');
        c.beginPath(); c.moveTo(140, 580); c.lineTo(140, 260); c.quadraticCurveTo(270, 120, 400, 260); c.lineTo(400, 580); c.closePath(); fillOut(c, '#f6c97a', 5);
        c.beginPath(); c.moveTo(180, 580); c.lineTo(180, 290); c.quadraticCurveTo(270, 190, 360, 290); c.lineTo(360, 580); c.closePath(); fillOut(c, '#fff1d6', 4);
        const gl = c.createRadialGradient(270, 380, 10, 270, 380, 170); gl.addColorStop(0, 'rgba(255,220,120,.85)'); gl.addColorStop(1, 'rgba(255,220,120,0)'); c.fillStyle = gl; c.fillRect(100, 210, 340, 340);
        for (let i = 0; i < 7; i++) { const x = 20 + i * 85; ellipse(c, x, 568, 16, 7, 0, '#c8642c', 2); const f = 1 + Math.sin(ctx.t * 9 + i) * 0.15; ellipse(c, x, 552 - 4 * f, 5, 11 * f, 0, '#ffb703'); ellipse(c, x, 556 - 3 * f, 2.5, 6 * f, 0, '#fff3b0'); }
      });
    },
    airport(c, ctx) {
      ctx.layer(0.25, () => { c.save(); c.beginPath(); c.rect(-140, -140, W + 280, 720); c.clip(); drawSky(c, ctx.hour, ctx.t, 560); c.fillStyle = '#7c8494'; c.fillRect(-140, 500, W + 280, 80); c.fillStyle = '#fff'; for (let x = -140; x < W + 140; x += 70) c.fillRect(x, 538, 36, 5); const k = (ctx.t * 0.25) % 1; plane(c, -120 + k * 800, 480 - k * k * 380, 1 - k * 0.3); c.restore(); });
      ctx.layer(0.4, () => { c.fillStyle = '#dfe6ee'; c.fillRect(-140, -140, W + 280, 120); for (let x = -100; x < W + 140; x += 160) seg(c, [[x, -30], [x, 580]], 14, '#c4ccd8', 3); rr(c, 330, 20, 200, 110, 8); fillOut(c, '#1f2a44', 4); ['NYC  ON TIME', 'LHR  BOARDING', 'DEL  ON TIME'].forEach((s, i) => text(c, s, 430, 48 + i * 30, 17, { color: i === 1 ? '#ffd23f' : '#9be1ff', font: 'ui-monospace, Menlo, monospace', weight: 700 })); const g = c.createLinearGradient(0, 580, 0, H); g.addColorStop(0, '#d7dbe3'); g.addColorStop(1, '#b5bcc9'); c.fillStyle = g; c.fillRect(-140, 580, W + 280, H); });
    },
    bedroom(c, ctx) {
      ctx.layer(0.4, () => { room(c, ctx, '#d9def7', '#b78f6a'); windowAt(c, ctx, 330, 130, 150, 170); frameArt(c, 70, 170, 110, 80, '#c3a6ff'); });
      ctx.layer(0.7, () => { rr(c, 30, 420, 60, 220, 10); fillOut(c, '#8a5a3c', 4); rr(c, 40, 560, 470, 110, 14); fillOut(c, '#a8734f', 4); rr(c, 60, 520, 440, 70, 20); fillOut(c, '#fff', 4); rr(c, 470, 520, 34, 130, 8); fillOut(c, '#8a5a3c', 4); });
    },
    gym(c, ctx) {
      ctx.layer(0.4, () => {
        room(c, ctx, '#3f4660', '#2f3346');
        rr(c, 160, 120, 230, 400, 10); fillOut(c, '#8fb3d9', 5); c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.moveTo(180, 140); c.lineTo(240, 140); c.lineTo(180, 260); c.fill();
        for (let i = 0; i < 6; i++) { const y = 200 + i * 60; seg(c, [[-60, y], [110, y]], 8, '#9aa3b8', 2); circle(c, -30 + (i % 3) * 50, y - 14, 14, ['#ff5a6e', '#ffd23f', '#5ad1ff'][i % 3], 2.5); }
      });
      ctx.layer(1, () => { rr(c, 40, 700, 460, 60, 10); fillOut(c, '#4a5170', 0); });
    },
    stage(c, ctx) {
      ctx.layer(0.4, () => {
        room(c, ctx, ctx.wall || '#3a2a5c', '#6b4a3a');
        for (let i = 0; i < 5; i++) { const gl = c.createRadialGradient(60 + i * 110, 0, 5, 60 + i * 110, 300, 300); const col = ['255,90,130', '90,200,255', '255,210,80', '160,120,255', '90,255,170'][(i + Math.floor(ctx.t * 2)) % 5]; gl.addColorStop(0, `rgba(${col},.55)`); gl.addColorStop(1, `rgba(${col},0)`); c.fillStyle = gl; c.beginPath(); c.moveTo(60 + i * 110, -40); c.lineTo(i * 110 - 60, 600); c.lineTo(180 + i * 110, 600); c.fill(); }
        // bunting
        c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(-120, 80); c.quadraticCurveTo(270, 160, W + 120, 80); c.stroke();
        for (let i = 0; i < 14; i++) { const x = -110 + i * 60, y = 80 + Math.sin((i / 13) * Math.PI) * 40; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 34, y + 2); c.lineTo(x + 17, y + 34); c.closePath(); fillOut(c, ['#ff5a6e', '#ffd23f', '#5ad1ff', '#7ee08a'][i % 4], 2); }
      });
    },
    restaurant(c, ctx) {
      ctx.layer(0.4, () => {
        room(c, ctx, '#c46b4e', '#8a5a3c');
        c.fillStyle = 'rgba(0,0,0,.12)'; for (let y = 0; y < 570; y += 30) for (let x = -140 + (y / 30 % 2) * 30; x < W + 140; x += 60) c.fillRect(x, y, 56, 26);
        windowAt(c, ctx, 70, 140, 170, 170);
        rr(c, 300, 150, 190, 120, 10); fillOut(c, '#2b2b3a', 4); text(c, 'MENU', 395, 180, 24, { color: '#ffd23f' }); text(c, 'pizza · curry · tea', 395, 220, 18, { color: '#fff', weight: 600 });
        for (let i = 0; i < 3; i++) { const x = 90 + i * 180; seg(c, [[x, -140], [x, 60]], 2, OL, false); c.beginPath(); c.moveTo(x - 30, 90); c.lineTo(x + 30, 90); c.lineTo(x + 14, 60); c.lineTo(x - 14, 60); c.closePath(); fillOut(c, '#ffd23f', 3); const gl = c.createRadialGradient(x, 100, 4, x, 100, 120); gl.addColorStop(0, 'rgba(255,220,140,.6)'); gl.addColorStop(1, 'rgba(255,220,140,0)'); c.fillStyle = gl; c.fillRect(x - 120, 90, 240, 200); }
      });
    }
  };
  function plane(c, x, y, k) {
    c.save(); c.translate(x, y); c.scale(k, k); c.rotate(-0.25);
    rr(c, -70, -12, 140, 26, 13); fillOut(c, '#fff', 3);
    c.beginPath(); c.moveTo(-10, 0); c.lineTo(-40, 40); c.lineTo(-20, 40); c.lineTo(20, 4); c.closePath(); fillOut(c, '#dfe6ee', 3);
    c.beginPath(); c.moveTo(-60, -8); c.lineTo(-76, -38); c.lineTo(-60, -38); c.lineTo(-44, -10); c.closePath(); fillOut(c, '#5ab0ff', 3);
    for (let i = 0; i < 5; i++) circle(c, -30 + i * 18, -2, 3, '#5ab0ff');
    c.restore();
  }
  // ---------- Activities ----------
  // Matched against what you did (the item), then the whole update. First match wins, so specific
  // activities (volleyball, cricket) come before general ones (a game, work). Each has its own set and action.
  const ADULT = 300, KID = 215;
  // How tall someone stands next to you: a 7-year-old about 70% of an adult, a 12-year-old about 88%.
  const heightOf = (look) => (look && look.age === 'kid' ? Math.round(ADULT * Math.min(0.95, 0.42 + (look.years || 8) * 0.038)) : ADULT);
  const SLOTS = [[385, FEET + 8], [470, FEET + 18], [95, FEET + 18]];
  const ball = (c, x, y, r, col, seam) => { circle(c, x, y, r, col || '#fff', 3); if (seam) { c.strokeStyle = seam; c.lineWidth = 2.5; c.beginPath(); c.arc(x - r * 0.4, y, r * 0.9, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(x + r * 0.4, y, r * 0.9, Math.PI - 0.9, Math.PI + 0.9); c.stroke(); } };
  const arc = (k, x0, y0, x1, y1, hgt) => [lerp(x0, x1, k), lerp(y0, y1, k) - Math.sin(k * Math.PI) * hgt];
  const pingpong = (t, speed) => { const k = (t * speed) % 2; return k < 1 ? k : 2 - k; };
  function net(c, x, top, bottom, w) {
    seg(c, [[x - w, top - 6], [x - w, bottom]], 6, '#ddd', 2.5); seg(c, [[x + w, top - 6], [x + w, bottom]], 6, '#ddd', 2.5);
    c.strokeStyle = 'rgba(40,40,60,.55)'; c.lineWidth = 1.5;
    for (let y = top; y < top + 70; y += 10) { c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y + 6); c.stroke(); }
    seg(c, [[x - w, top], [x + w, top + 6]], 5, '#fff', 2);
  }
  function sparkles(c, x, y, t, n, col) { for (let i = 0; i < (n || 5); i++) { const a = t * 2 + i * 1.3, r = 40 + (i * 13) % 30; c.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6 + i); text(c, '✦', x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, 18 + (i % 3) * 4, { color: col || '#ffd23f' }); } c.globalAlpha = 1; }
  function notes(c, x, y, t) { for (let i = 0; i < 4; i++) { const k = (t * 0.6 + i / 4) % 1; c.globalAlpha = 1 - k; text(c, i % 2 ? '♪' : '♫', x + Math.sin(k * 6 + i) * 24, y - k * 140, 30, { color: '#7a52d1' }); } c.globalAlpha = 1; }
  function bubbles(c, x, y, t) { for (let i = 0; i < 9; i++) { const k = (t * 0.5 + i / 9) % 1; c.globalAlpha = 1 - k; circle(c, x + Math.sin(i * 2 + t) * 50, y - k * 120, 6 + (i % 3) * 4, 'rgba(220,240,255,.7)', 1.5); } c.globalAlpha = 1; }
  function zzz(c, x, y, t) { for (let i = 0; i < 3; i++) { const k = (t * 0.5 + i / 3) % 1; c.globalAlpha = 1 - k; text(c, 'Z', x + k * 40, y - k * 90, 22 + k * 20, { color: '#5b4fc7' }); } c.globalAlpha = 1; }
  function speech(c, x, y, t, icon) { const s = backOut((t % 2.4) / 0.3); c.save(); c.translate(x, y); c.scale(s, s); rr(c, -36, -28, 72, 50, 18); fillOut(c, '#fff', 3); c.beginPath(); c.moveTo(-8, 20); c.lineTo(-18, 36); c.lineTo(6, 20); fillOut(c, '#fff', 0); text(c, icon, 0, -3, 26); c.restore(); }
  function confetti(c, t, n) { for (let i = 0; i < (n || 40); i++) { const x = (i * 71 + Math.sin(t + i) * 30) % W, y = ((t * (60 + (i % 5) * 20) + i * 53) % (H + 40)) - 20; c.save(); c.translate(x, y); c.rotate(t * 3 + i); c.fillStyle = ['#ff5a6e', '#ffd23f', '#5ad1ff', '#7ee08a', '#b98cff'][i % 5]; c.fillRect(-5, -3, 10, 6); c.restore(); } }
  function bike(c, x, y, t, k, col) {
    k = k || 1; const r = 34 * k, sp = -t * 9;
    [[x - 48 * k, y - r], [x + 48 * k, y - r]].forEach(([wx, wy]) => { circle(c, wx, wy, r, 'rgba(255,255,255,.2)', 4); for (let i = 0; i < 4; i++) seg(c, [[wx, wy], [wx + Math.cos(sp + i * 0.8) * r, wy + Math.sin(sp + i * 0.8) * r]], 1.5, '#555', false); });
    seg(c, [[x - 48 * k, y - r], [x - 6 * k, y - r - 40 * k], [x + 30 * k, y - r - 44 * k], [x + 48 * k, y - r]], 5 * k, col || '#e04a5a', 2.5);
    seg(c, [[x - 6 * k, y - r - 40 * k], [x, y - r]], 5 * k, col || '#e04a5a', 2.5);
    seg(c, [[x + 30 * k, y - r - 44 * k], [x + 36 * k, y - r - 64 * k], [x + 26 * k, y - r - 70 * k]], 4 * k, '#333', 2);
  }
  function car(c, x, y, col, t, inside) {
    c.beginPath(); c.moveTo(x - 80, y - 78); c.lineTo(x - 50, y - 150); c.lineTo(x + 56, y - 150); c.lineTo(x + 95, y - 78); c.closePath(); fillOut(c, col || '#ff5a6e', 4);
    const win = () => { c.beginPath(); c.moveTo(x - 66, y - 80); c.lineTo(x - 44, y - 140); c.lineTo(x + 2, y - 140); c.lineTo(x + 2, y - 80); c.closePath(); c.moveTo(x + 12, y - 80); c.lineTo(x + 12, y - 140); c.lineTo(x + 50, y - 140); c.lineTo(x + 80, y - 80); c.closePath(); };
    win(); fillOut(c, '#cfeeff', 0);
    if (inside) { c.save(); win(); c.clip(); inside(); c.fillStyle = 'rgba(200,235,255,.22)'; c.fillRect(x - 70, y - 150, 160, 80); c.restore(); }
    win(); fillOut(c, null, 3);
    rr(c, x - 120, y - 82, 240, 62, 20); fillOut(c, col || '#ff5a6e', 4);
    [x - 70, x + 70].forEach(wx => { circle(c, wx, y - 18, 24, '#2d2a3a', 3); circle(c, wx, y - 18, 10, '#c9ccd6', 2); });
    circle(c, x + 116, y - 58, 8, '#fff3b0', 2);
  }
  function bus(c, x, y) {
    rr(c, x, y - 190, 330, 160, 22); fillOut(c, '#ffc700', 4);
    for (let i = 0; i < 4; i++) { rr(c, x + 20 + i * 70, y - 170, 56, 52, 6); fillOut(c, '#cfeeff', 3); }
    c.fillStyle = '#1f1d2b'; c.fillRect(x + 6, y - 98, 318, 8); text(c, 'SCHOOL BUS', x + 165, y - 70, 22, { color: OL });
    [x + 60, x + 260].forEach(wx => { circle(c, wx, y - 26, 26, '#2d2a3a', 3); circle(c, wx, y - 26, 10, '#c9ccd6', 2); });
  }
  function cart(c, x, y) {
    c.strokeStyle = OL; c.lineWidth = 4; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x - 80, y - 150); c.lineTo(x - 60, y - 150); c.lineTo(x - 40, y - 60); c.lineTo(x + 80, y - 60); c.lineTo(x + 95, y - 130); c.lineTo(x - 50, y - 130); c.stroke();
    [['#ff6b6b', -20], ['#4fc36b', 10], ['#ffd23f', 40], ['#5ab0ff', 65]].forEach(([col, dx], i) => { rr(c, x + dx - 14, y - 160 - (i % 2) * 14, 28, 40, 4); fillOut(c, col, 2.5); });
    c.fillStyle = 'rgba(200,210,230,.5)'; c.fillRect(x - 46, y - 128, 138, 66);
    circle(c, x - 30, y - 16, 12, '#2d2a3a', 3); circle(c, x + 70, y - 16, 12, '#2d2a3a', 3); seg(c, [[x - 40, y - 60], [x - 30, y - 28]], 3, OL, false); seg(c, [[x + 80, y - 60], [x + 70, y - 28]], 3, OL, false);
  }
  function deskSet(c, x, y, screen, t) {
    rr(c, x - 150, y, 300, 18, 6); fillOut(c, '#b9835a', 4); seg(c, [[x - 130, y + 16], [x - 130, y + 140]], 10, '#a06e48', 3); seg(c, [[x + 130, y + 16], [x + 130, y + 140]], 10, '#a06e48', 3);
    rr(c, x - 70, y - 22, 140, 22, 4); fillOut(c, '#c9ccd6', 3);
    c.beginPath(); c.moveTo(x - 66, y - 22); c.lineTo(x - 56, y - 110); c.lineTo(x + 56, y - 110); c.lineTo(x + 66, y - 22); c.closePath(); fillOut(c, '#3a3f58', 4);
    c.fillStyle = screen || '#9be1ff'; c.beginPath(); c.moveTo(x - 56, y - 28); c.lineTo(x - 48, y - 102); c.lineTo(x + 48, y - 102); c.lineTo(x + 56, y - 28); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 5; i++) c.fillRect(x - 40, y - 92 + i * 12, 30 + ((i * 37 + Math.floor(t * 3) * 13) % 50), 5);
    circle(c, x + 110, y - 14, 12, '#fff', 3); steam(c, x + 110, y - 28, 1, t);
  }
  const OUTDOOR = new Set(['park', 'hills', 'beach', 'court', 'field', 'pool', 'street', 'school']);

  const ACTS = [
    { id: 'volleyball', name: 'Volleyball', emoji: '🏐', set: 'beach', sfx: 'whack', re: /volley ?ball/i,
      quips: ['Spike! The net never saw it coming.', 'Bump, set, family fun.', 'Sand in the shoes. Joy in the heart.', 'Volleyball legends, in the making.', 'The serve: questionable. The vibes: perfect.'],
      draw(c, x) {
        x.layer(1, () => {
          seg(c, [[-140, 640], [W + 140, 640]], 3, 'rgba(255,255,255,.7)', false);
          net(c, 285, 470, FEET - 30, 6);
          const k = pingpong(x.t, 0.55);
          const me = x.fig('me', 150, FEET, k < 0.12 ? 'spike' : 'stand');
          x.crowd([[420, FEET + 10], [500, FEET + 20], [70, FEET + 20]], k > 0.85 ? 'bump' : 'cheer');
          const [bx, by] = arc(k, 175, 420, 430, 470, 240);
          ball(c, bx, by, 16, '#fff7e0', '#3d7be0');
          if (me && k < 0.08) sparkles(c, 180, 420, x.t, 4);
        });
      } },
    { id: 'cricket', name: 'Cricket', emoji: '🏏', set: 'field', pitch: true, sfx: 'whack', re: /cricket/i,
      quips: ['Six! Well, it felt like a six.', 'Howzat! Not out. Probably.', 'Front foot, big heart.', 'The bowler is still looking for the ball.', 'Cover drive of the day.'],
      draw(c, x) {
        x.layer(1, () => {
          [100, 118, 136].forEach(sx => seg(c, [[sx, FEET - 4], [sx, FEET - 90]], 6, '#f2d39a', 2.5)); seg(c, [[96, FEET - 92], [140, FEET - 92]], 5, '#f2d39a', 2);
          const k = (x.t * 0.45) % 1;
          const me = x.fig('me', 200, FEET, k > 0.42 && k < 0.6 ? 'swing' : 'stand', { prop: 'bat', propAt: 'rh' });
          x.crowd([[430, FEET + 8], [500, FEET + 20], [330, FEET - 30]], k > 0.55 ? 'cheer' : 'stand');
          let bx, by;
          if (k < 0.5) { bx = lerp(520, 240, k / 0.5); by = lerp(560, FEET - 90, k / 0.5) - Math.sin(k / 0.5 * Math.PI) * 60; }
          else { const q = (k - 0.5) / 0.5; [bx, by] = arc(q, 240, FEET - 100, 640, 120, 380); }
          ball(c, bx, by, 9, '#c0392b', '#fff');
          if (k > 0.5 && k < 0.65) text(c, 'SIX!', 300, 380, 64, { color: '#ffd23f', stroke: OL, strokeW: 8 });
        });
      } },
    { id: 'soccer', name: 'Soccer', emoji: '⚽', set: 'field', sfx: 'whack', re: /soccer|football|futsal/i,
      quips: ['GOOOAL! (Keeper was busy.)', 'Fancy footwork, certified.', 'Top corner. No notes.', 'Kick, run, laugh, repeat.', 'The beautiful game. The tired legs.'],
      draw(c, x) {
        x.layer(1, () => {
          rr(c, 400, FEET - 160, 170, 150, 4); fillOut(c, 'rgba(255,255,255,.15)', 0); c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.5;
          for (let i = 0; i < 10; i++) { c.beginPath(); c.moveTo(400 + i * 17, FEET - 160); c.lineTo(400 + i * 17, FEET - 10); c.stroke(); c.beginPath(); c.moveTo(400, FEET - 160 + i * 15); c.lineTo(570, FEET - 160 + i * 15); c.stroke(); }
          seg(c, [[400, FEET - 10], [400, FEET - 165], [570, FEET - 165]], 8, '#fff', 3);
          const k = (x.t * 0.5) % 1;
          x.fig('me', 160, FEET, k < 0.25 ? 'kick' : k > 0.6 ? 'cheer' : 'stand');
          x.crowd([[320, FEET + 16], [80, FEET + 20], [260, FEET - 20]], k > 0.6 ? 'cheer' : 'run');
          const q = clamp01((k - 0.15) / 0.4);
          const [bx, by] = arc(q, 205, FEET - 12, 480, FEET - 90, 90);
          ball(c, bx, by, 15, '#fff', OL);
          if (k > 0.55 && k < 0.85) text(c, 'GOAL!', 300, 380, 64, { color: '#ffd23f', stroke: OL, strokeW: 8 });
        });
      } },
    { id: 'basketball', name: 'Basketball', emoji: '🏀', set: 'court', surface: '#c98d5e', inner: '#d9a06e', sfx: 'whack', re: /basketball|hoops|shot (some )?hoops/i,
      quips: ['Nothing but net. Eventually.', 'Ball is life. Knees disagree.', 'Buzzer beater energy.', 'Dribble, dribble, swish.', 'MVP of the driveway.'],
      draw(c, x) {
        x.layer(1, () => {
          seg(c, [[470, FEET - 10], [470, 300]], 10, '#8d93a3', 3); rr(c, 380, 250, 110, 80, 6); fillOut(c, '#fff', 4); c.strokeStyle = '#e04a5a'; c.lineWidth = 4; c.strokeRect(415, 285, 40, 30);
          ellipse(c, 420, 335, 30, 7, 0, null); c.strokeStyle = '#ff6b1a'; c.lineWidth = 5; c.beginPath(); c.ellipse(420, 335, 30, 7, 0, 0, 7); c.stroke();
          c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(392 + i * 11, 338); c.lineTo(400 + i * 8, 380); c.stroke(); }
          const k = (x.t * 0.45) % 1;
          x.fig('me', 200, FEET, k < 0.35 ? 'dribble' : 'shoot');
          x.crowd([[330, FEET + 14], [90, FEET + 20], [520, FEET + 20]], k > 0.8 ? 'cheer' : 'stand');
          let bx, by;
          if (k < 0.35) { bx = 228; by = FEET - 70 + Math.abs(Math.sin(x.t * 10)) * 60; }
          else { const q = clamp01((k - 0.38) / 0.4); [bx, by] = arc(q, 210, 400, 420, 330, 170); if (k > 0.78) { bx = 420; by = 340 + (k - 0.78) * 1400; } }
          ball(c, bx, by, 16, '#ff7a1a', OL);
        });
      } },
    { id: 'badminton', name: 'Badminton', emoji: '🏸', set: 'court', sfx: 'whack', re: /badminton|shuttle/i,
      quips: ['The shuttle has a mind of its own.', 'Smash! Into the net. Style points though.', 'Rally of the year: 4 hits.', 'Wrist of steel.', 'Feather fight, friendly edition.'],
      draw(c, x) { racketGame(c, x, 'shuttle'); } },
    { id: 'tennis', name: 'Tennis', emoji: '🎾', set: 'court', surface: '#3a6fb0', inner: '#4f8fd6', sfx: 'whack', re: /tennis|pickleball|squash|ping ?pong|table tennis/i,
      quips: ['Ace! The other side is still waiting.', 'Love-15. Love all.', 'Backhand: getting there.', 'The ball went over. Victory.', 'Grand Slam of the neighborhood.'],
      draw(c, x) { racketGame(c, x, 'ball'); } },
    { id: 'baseball', name: 'Baseball', emoji: '⚾', set: 'field', sfx: 'whack', re: /baseball|softball|t-?ball|batting cage/i,
      quips: ['Home run. To the parking lot.', 'Swing and a hit!', 'Take me out to the ball game.', 'Batter up, spirits up.', 'Grand slam of a day.'],
      draw(c, x) {
        x.layer(1, () => {
          const k = (x.t * 0.45) % 1;
          x.fig('me', 200, FEET, k > 0.42 && k < 0.62 ? 'swing' : 'stand', { prop: 'bat', propAt: 'rh' });
          x.crowd([[420, FEET + 8], [500, FEET + 20], [90, FEET + 20]], k > 0.55 ? 'cheer' : 'stand');
          let bx, by; if (k < 0.5) { bx = lerp(520, 240, k / 0.5); by = lerp(560, FEET - 120, k / 0.5); } else { [bx, by] = arc((k - 0.5) / 0.5, 240, FEET - 120, 640, 80, 380); }
          ball(c, bx, by, 9, '#fff', '#e04a5a');
        });
      } },
    { id: 'golf', name: 'Golf', emoji: '⛳', set: 'park', sfx: 'whack', re: /golf|driving range/i,
      quips: ['Fore! (Sorry, birds.)', 'Hole in... eventually.', 'The swing was beautiful. The ball, independent.', 'Par for the course.', 'Walking, but fancy.'],
      draw(c, x) {
        x.layer(1, () => {
          seg(c, [[460, 640], [460, 540]], 3, '#ddd', 1.5); c.beginPath(); c.moveTo(460, 540); c.lineTo(500, 552); c.lineTo(460, 564); fillOut(c, '#e04a5a', 2);
          const k = (x.t * 0.45) % 1;
          x.fig('me', 200, FEET, k > 0.3 && k < 0.5 ? 'swing' : 'stand', { prop: 'club', propAt: 'rh' });
          x.crowd([[380, FEET + 10], [470, FEET + 20], [80, FEET + 20]], k > 0.7 ? 'clap' : 'stand');
          const q = clamp01((k - 0.4) / 0.5); const [bx, by] = arc(q, 230, FEET - 4, 460, 640, 300); ball(c, bx, by, 7, '#fff');
        });
      } },
    { id: 'swim', name: 'Swimming', emoji: '🏊', set: 'pool', sfx: 'whoosh', re: /swim|swam|\bpool\b|splash pad|water park/i,
      quips: ['Making waves. Literally.', 'Splash zone: everyone.', 'Fish mode: on.', 'Cannonball approved.', 'Wet hair, happy hearts.'],
      draw(c, x) {
        x.layer(1, () => {
          const bob = (i) => Math.sin(x.t * 3 + i) * 6;
          x.fig('me', 210, 720 + bob(0), 'swim');
          x.people.slice(0, 3).forEach((pp, i) => x.fig(i, [380, 470, 90][i], [700, 760, 760][i] + bob(i + 1), 'swim'));
          for (let i = 0; i < 8; i++) { const k = (x.t * 1.5 + i / 8) % 1; c.globalAlpha = 1 - k; circle(c, 210 + Math.cos(i) * (40 + k * 40), 700 - k * 50, 6, '#e8f8ff'); } c.globalAlpha = 1;
          // The water covers the body.
          c.fillStyle = 'rgba(40,160,220,.65)'; c.fillRect(-140, 712, W + 280, H);
        });
      } },
    { id: 'bike', name: 'Bike ride', emoji: '🚲', set: 'park', cam: 'track', sfx: 'whoosh', re: /cycl|\bbike\b|biking|bicycle|\brode\b/i,
      quips: ['Pedal power: maxed.', 'Wind in the hair. Bugs in the teeth.', 'Look, no hands! (Kidding. Two hands.)', 'Two wheels, zero worries.', 'The bell was rung. Often.'],
      draw(c, x) {
        x.layer(1, () => {
          const bx = 100 + x.p * 260;
          x.people.slice(0, 2).forEach((pp, i) => { const px = bx - 130 - i * 120; bike(c, px, FEET, x.t, 0.8, ['#3d7be0', '#2fa36b'][i]); x.fig(i, px - 6, FEET - 52, 'sit', { h: heightOf(pp.look) * 0.88 }); });
          bike(c, bx, FEET, x.t, 1);
          x.fig('me', bx - 6, FEET - 62, 'sit');
        });
      } },
    { id: 'run', name: 'Run', emoji: '🏃', set: 'park', cam: 'track', sfx: 'whoosh', re: /\bran\b|\brun\b|running|jog|marathon|\b5k\b|\b10k\b/i,
      quips: ['Running from responsibilities. Literally.', 'Lungs filed a complaint.', 'Personal best: showing up.', 'Miles logged, snacks earned.', 'Faster than the ice cream truck.'],
      draw(c, x) { x.layer(1, () => { const mx = 140 + x.p * 240; x.crowd([[mx - 120, FEET + 12], [mx - 210, FEET + 18], [mx + 120, FEET + 20]], 'run'); x.fig('me', mx, FEET, 'run'); for (let i = 0; i < 3; i++) { const k = (x.t * 2 + i / 3) % 1; c.globalAlpha = 1 - k; circle(c, mx - 30 - k * 60, FEET - 5 - k * 10, 8 + k * 8, 'rgba(200,180,140,.7)'); } c.globalAlpha = 1; }); } },
    { id: 'hike', name: 'Hike', emoji: '🥾', set: 'hills', cam: 'track', sfx: 'tweet', re: /hike|hiked|hiking|trail|trek|mountain/i,
      quips: ['Summit selfie: earned.', 'Trail mix: gone in mile one.', 'Nature called. You answered.', 'Up, up and a snack break.', 'Views: unreal. Legs: real tired.'],
      draw(c, x) { x.layer(1, () => { const mx = 160 + x.p * 200; x.fig('me', mx, FEET, 'walk'); x.crowd([[mx + 140, FEET + 12], [mx - 120, FEET + 18], [mx + 230, FEET + 20]], 'walk'); }); } },
    { id: 'gym', name: 'Workout', emoji: '🏋️', set: 'gym', sfx: 'grunt', re: /\bgym\b|workout|work out|weights|lift(ed|ing)?\b|crossfit|push-?ups|squats|treadmill|exercise/i,
      quips: ['Lifted things. Put them down. Repeat.', 'Muscles: confused but trying.', 'Tomorrow\'s soreness, today\'s glory.', 'One more rep. Okay, half.', 'Sweat: earned.'],
      draw(c, x) { x.layer(1, () => { const o = x.fig('me', 260, FEET, 'lift'); if (o && o.lh) { seg(c, [[o.lh.x - 60, o.lh.y], [o.rh.x + 60, o.rh.y]], 6, '#8d93a3', 2); [[o.lh.x - 60, o.lh.y], [o.rh.x + 60, o.rh.y]].forEach(([px, py]) => { rr(c, px - 12, py - 34, 24, 68, 7); fillOut(c, '#e04a5a', 3.5); rr(c, px - 5, py - 22, 10, 44, 4); fillOut(c, '#ffd23f', 2); }); } x.crowd(SLOTS.slice(1), 'clap'); }); } },
    { id: 'yoga', name: 'Yoga', emoji: '🧘', set: 'living', noSofa: true, sfx: 'chime', re: /yoga|stretch|pilates|meditat/i,
      quips: ['Inner peace: located.', 'Tree pose. Slightly windy.', 'Breathe in calm. Breathe out chaos.', 'Flexible-ish.', 'Namaste in bed? Next time.'],
      draw(c, x) { x.layer(1, () => { rr(c, 120, FEET - 10, 300, 26, 10); fillOut(c, '#7ee0c2', 3); x.fig('me', 270, FEET, 'yoga'); x.crowd([[430, FEET + 10], [90, FEET + 16]], 'yoga'); sparkles(c, 270, 360, x.t, 5, '#b98cff'); }); } },
    { id: 'dance', name: 'Dance', emoji: '💃', set: 'stage', sfx: 'tada', re: /danc|zumba|bhangra|garba/i,
      quips: ['Moves: legendary. Rhythm: optional.', 'Dance floor: conquered.', 'Nobody was watching. Everybody was.', 'Shake it off. Literally.', 'Feet hurt. Worth it.'],
      draw(c, x) { x.layer(1, () => { seg(c, [[270, -60], [270, 250]], 2, '#ccc', false); circle(c, 270, 290, 42, '#c9d3e6', 3); c.save(); c.beginPath(); c.arc(270, 290, 40, 0, 7); c.clip(); for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { c.fillStyle = (i + j + Math.floor(x.t * 6)) % 3 ? 'rgba(255,255,255,.7)' : 'rgba(120,140,200,.6)'; c.fillRect(230 + i * 9, 250 + j * 9, 8, 8); } c.restore(); x.fig('me', 250, FEET, 'dance'); x.crowd(SLOTS, 'dance'); }); } },
    { id: 'music', name: 'Music practice', emoji: '🎸', set: 'living', sfx: 'chime', re: /piano|guitar|violin|ukulele|drums|flute|keyboard|sing(ing)?\b|choir|music (practice|class|lesson)/i,
      quips: ['Rockstar in residence.', 'Practice makes... progress.', 'The neighbors loved it. Probably.', 'Encore! (Requested by me.)', 'Fingers sore, heart full.'],
      draw(c, x) { x.layer(1, () => { const o = x.fig('me', 250, FEET, 'hold'); if (o && o.lh) { c.save(); c.translate((o.lh.x + o.rh.x) / 2, (o.lh.y + o.rh.y) / 2); c.rotate(-0.5); ellipse(c, 10, 10, 30, 24, 0, '#d9822b', 3); ellipse(c, -10, -6, 22, 18, 0, '#d9822b', 3); circle(c, 0, 4, 8, '#5a3015'); seg(c, [[0, 0], [70, -70]], 7, '#7a4b2a', 2.5); c.restore(); } notes(c, 330, 420, x.t); x.crowd(SLOTS.slice(0, 2), 'clap'); }); } },
    { id: 'party', name: 'Celebration', emoji: '🎉', set: 'stage', sfx: 'tada', re: /birthday|party|celebrat|\bcake\b|anniversary|wedding|festival|diwali|christmas|new year|graduation|thanksgiving|\beid\b|\bholi\b|pongal|onam/i,
      quips: ['Cake first. Speeches later.', 'Balloons up. Mood up.', 'Party mode: engaged.', 'Confetti found for weeks.', 'Celebrated. Hard.'],
      draw(c, x) {
        x.layer(1, () => {
          table(c, 170, 620, 200, '#f2efe8'); rr(c, 220, 560, 100, 60, 10); fillOut(c, '#ffb3c7', 4); rr(c, 232, 520, 76, 44, 10); fillOut(c, '#fff', 4);
          [245, 270, 295].forEach((cx, i) => { seg(c, [[cx, 520], [cx, 500]], 4, ['#5ad1ff', '#ffd23f', '#7ee08a'][i], 1.5); ellipse(c, cx, 492 + Math.sin(x.t * 10 + i) * 1.5, 4, 8, 0, '#ffb703'); });
          [[60, 280, '#ff5a6e'], [480, 250, '#5ad1ff'], [420, 330, '#ffd23f']].forEach(([bx, by, col], i) => { const yy = by + Math.sin(x.t * 2 + i) * 10; seg(c, [[bx, yy + 40], [bx + 6, yy + 150]], 1.5, OL, false); ellipse(c, bx, yy, 30, 38, 0, col, 3); });
          x.fig('me', 120, FEET, 'cheer'); x.crowd([[420, FEET + 10], [500, FEET + 20], [40, FEET + 20]], 'cheer'); confetti(c, x.t, 30);
        });
      } },
    { id: 'pray', name: 'Quiet time', emoji: '🙏', set: 'temple', sfx: 'chime', re: /pray|prayer|temple|church|mosque|puja|pooja|gurdwara|\bmass\b|gratitude|grateful/i,
      quips: ['Inner peace: located.', 'Quiet minute, big reset.', 'Gratitude: unlocked.', 'Soul: recharged.', 'Counted blessings. Lost count.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 270, FEET, 'pray'); x.crowd([[400, FEET + 10], [140, FEET + 10], [480, FEET + 20]], 'pray'); sparkles(c, 270, 360, x.t, 6, '#ffd77a'); }); } },
    { id: 'trip', name: 'Trip', emoji: '✈️', set: 'airport', sfx: 'whoosh', re: /airport|flight|\bflew\b|\bfly(ing)?\b|\btrip\b|travel|vacation|hotel|packed (the |my )?(bags?|suitcase)/i,
      quips: ['Adventure: loading.', 'Packed 6 outfits. Wore 1.', 'Window seat secured. Life complete.', 'Out of office, into the world.', 'Passport photo: still terrible.'],
      draw(c, x) { x.layer(1, () => { rr(c, 300, FEET - 120, 80, 110, 10); fillOut(c, '#ff8a3d', 4); seg(c, [[320, FEET - 120], [320, FEET - 150], [360, FEET - 150], [360, FEET - 120]], 5, '#555', 2); circle(c, 312, FEET - 6, 7, '#333'); circle(c, 368, FEET - 6, 7, '#333'); x.fig('me', 200, FEET, 'wave'); x.crowd([[440, FEET + 10], [510, FEET + 20], [80, FEET + 20]], 'wave'); }); } },
    { id: 'doctor', name: 'Doctor visit', emoji: '🩺', set: 'clinic', sfx: 'ding', re: /doctor|dentist|clinic|hospital|check-?up|vaccin|pharmacy|physio|pediatric/i,
      quips: ['Said "ahh". Nailed it.', 'Brave patient. Sticker earned.', 'Waiting room magazine: from 2009.', 'Health: checked.', 'Lollipop for the patient. Obviously.'],
      draw(c, x) { x.layer(1, () => { rr(c, 120, FEET - 120, 300, 30, 10); fillOut(c, '#7cc6d6', 3); x.fig('me', 200, FEET, 'sitHold', { prop: 'clip', propAt: 'rh' }); x.crowd([[340, FEET + 4]], 'sit'); text(c, '⭐', 430, 520, 40); }); } },
    { id: 'sick', name: 'Sick day', emoji: '🤒', set: 'bedroom', sfx: 'wahwah', re: /\bsick\b|fever|cough|headache|migraine|\bflu\b|not feeling well|unwell|sore throat/i,
      quips: ['Blanket fort: medical grade.', 'Tissue count: concerning.', 'Soup: the original medicine.', 'Rest is productive too.', 'Tomorrow: back to legend status.'],
      draw(c, x) { inBed(c, x, 'sad'); x.layer(1, () => { text(c, '🌡️', 420, 470, 44); }); } },
    { id: 'sleep', name: 'Nap', emoji: '😴', set: 'bedroom', sfx: 'boing', re: /\bnap\b|napped|slept|sleep|bed ?time|went to bed/i,
      quips: ['Nap: champion level.', 'Recharging. Do not disturb.', 'Eyes closed, mind on vacation.', 'Pillow: hugged.', 'Sleep: the best plan.'],
      draw(c, x) { inBed(c, x, 'sleep'); x.layer(1, () => zzz(c, 330, 470, x.t)); } },
    { id: 'homework', name: 'Homework', emoji: '📝', set: 'living', noSofa: true, wall: '#fbe9d2', sfx: 'ding', re: /homework|assignment|spelling|worksheet|math|science project|study with|helped (him|her|them|the kids?|my (son|daughter|kid)) (with|study)/i,
      quips: ['New math: confusing grown-ups since forever.', 'Teacher mode: on. Coffee: required.', 'Eraser worked the hardest.', 'A+ for effort. From me. To me.', 'Homework done. Nobody cried. Mostly.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 170, FEET - 40, 'sitHold', { prop: 'book', propAt: 'mid' }); x.crowd([[360, FEET - 34], [450, FEET - 30]], 'sitHold'); table(c, 70, FEET - 70, 420); rr(c, 300, FEET - 92, 60, 22, 3); fillOut(c, '#fff', 2); seg(c, [[230, FEET - 80], [270, FEET - 94]], 4, '#ffd23f', 1.5); text(c, '2+2=?', 330, 420, 34, { color: '#5b4fc7' }); }); } },
    { id: 'read', name: 'Reading', emoji: '📚', set: 'living', sfx: 'ding', re: /\bread\b|reading|book|stud(y|ied)|learn|course|class|podcast|lecture|library/i,
      quips: ['Brain: slightly bigger now.', 'One more chapter. Okay, two.', 'Page turned, lightbulb on.', 'Knowledge: absorbed.', 'Curious mind, well fed.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 230, FEET - 20, 'sitHold', { prop: 'book', propAt: 'mid' }); x.crowd([[340, FEET - 14], [420, FEET - 10]], 'sitHold'); text(c, '💡', 230, 330, 40 + Math.sin(x.t * 4) * 4); }); } },
    { id: 'games', name: 'Gaming', emoji: '🎮', set: 'living', sfx: 'boing', glow: '#7fd0ff', re: /video ?game|gaming|xbox|playstation|\bps5\b|nintendo|fortnite|minecraft|roblox/i,
      quips: ['Level up! (In the game.)', 'One more round. Famous last words.', 'Boss defeated. Thumbs sore.', 'Gamer mode: on.', 'High score: family edition.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 220, FEET - 20, 'sitHold', { prop: 'controller', propAt: 'mid' }); x.crowd([[330, FEET - 14], [410, FEET - 10]], 'sitHold', 'controller'); }); } },
    { id: 'boardgame', name: 'Play time', emoji: '🧩', set: 'living', noSofa: true, sfx: 'tada', re: /board ?game|lego|puzzle|\bcards\b|chess|\buno\b|carrom|played with (the |my |our )?(kids?|son|daughter|children)|play ?time/i,
      quips: ['Lego step: barefoot. Ouch.', 'Board game: friendships tested.', 'Winner: the kids. As usual.', 'Play time is the best time.', 'Built a tower. Kid knocked it down.'],
      draw(c, x) { x.layer(1, () => { for (let i = 0; i < 6; i++) { rr(c, 210 + (i % 3) * 32, FEET - 40 - Math.floor(i / 3) * 26, 30, 24, 4); fillOut(c, ['#ff5a6e', '#ffd23f', '#5ad1ff', '#7ee08a'][i % 4], 2.5); } x.fig('me', 140, FEET, 'sit'); x.crowd([[380, FEET + 10], [460, FEET + 16]], 'cheer'); }); } },
    { id: 'couch', name: 'Movie time', emoji: '🍿', set: 'living', sfx: 'crunch', glow: '#9fb6ff', re: /movie|\btv\b|netflix|\bshow\b|series|relax|chill|watched|youtube|cinema|theater/i,
      quips: ['Just one more episode.', 'Couch: occupied. Do not disturb.', 'Blanket burrito: achieved.', 'Popcorn: gone before the trailer ended.', 'Remote control: secured.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 230, FEET - 20, 'sitHold', { prop: 'popcorn', propAt: 'mid' }); x.crowd([[340, FEET - 14], [420, FEET - 10]], 'sit'); }); } },
    { id: 'cook', name: 'Cooking', emoji: '🍳', set: 'kitchen', sfx: 'sizzle', re: /cook|\bbak(e|ed|ing)\b|made (the |some |a )?(dinner|lunch|breakfast|food|pancakes?|curry|pasta|chapatis?|rotis?|dosas?|soup|cake|meal)|pancake|recipe|prepared|meal prep|grill(ed|ing)?\b/i,
      quips: ['Chef mode: on. Smoke alarm: on standby.', 'Recipe followed. Loosely.', 'Taste test: passed.', 'Kitchen: chaotic. Food: delicious.', 'Five-star kitchen, one-star cleanup.'],
      draw(c, x) { x.layer(1, () => { rr(c, 230, FEET - 200, 260, 20, 6); fillOut(c, '#3a3f58', 3); ellipse(c, 360, FEET - 210, 70, 12, 0, '#8d93a3', 3); rr(c, 295, FEET - 280, 130, 70, 14); fillOut(c, '#e04a5a', 4); steam(c, 360, FEET - 300, 2.4, x.t); const o = x.fig('me', 190, FEET, 'stir', { prop: 'spoon', propAt: 'rh' }); x.crowd([[440, FEET + 8], [510, FEET + 18], [70, FEET + 18]], 'clap'); }); } },
    { id: 'eatout', name: 'Eating out', emoji: '🍕', set: 'restaurant', sfx: 'ding', re: /restaurant|\bate out\b|eat(ing)? out|dinner out|lunch out|\bcaf[eé]\b|pizza|takeout|take-out|brunch|ice cream|burger|food court|diner\b/i,
      quips: ['Ordered everything. Regret nothing.', 'Food coma: imminent.', 'Someone else cooked. Bliss.', 'Dessert has its own stomach.', 'Table for happy people.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 160, FEET - 30, 'sitHold'); x.crowd([[360, FEET - 30], [440, FEET - 26]], 'sitHold'); table(c, 60, FEET - 70, 420, '#f2efe8'); ellipse(c, 200, FEET - 74, 40, 10, 0, '#fff', 3); text(c, '🍕', 200, FEET - 92, 40); ellipse(c, 380, FEET - 74, 40, 10, 0, '#fff', 3); text(c, '🍜', 380, FEET - 92, 40); }); } },
    { id: 'coffee', name: 'Coffee', emoji: '☕', set: 'restaurant', sfx: 'sip', re: /coffee|latte|espresso|cappuccino|\bchai\b|\btea\b|starbucks/i,
      quips: ['Coffee first. Personality second.', 'This cup is load-bearing.', 'Powered by beans.', 'Sip. Sigh. Ready.', 'Warm mug, warm heart.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 240, FEET, 'holdR', { prop: 'cup', propAt: 'rh' }); x.crowd(SLOTS, 'holdR', 'cup'); }); } },
    { id: 'routine', name: 'Getting ready', emoji: '🚿', set: 'bedroom', sfx: 'ding', re: /\bbath\b|shower|brush(ed)? (my |the )?teeth|got ready|getting ready|got dressed|woke up|skincare|shaved/i,
      quips: ['Fresh as a daisy. A tired daisy.', 'Shower thoughts: 3 great ideas, 0 remembered.', 'Ready for the day. Mostly.', 'Clean, dressed, unstoppable.', 'Mirror check: nailed it.'],
      draw(c, x) { x.layer(1, () => { const o = x.fig('me', 300, FEET + 10, 'wave'); if (o && o.head) { const [hx, hy, hr] = o.head; c.save(); c.beginPath(); c.ellipse(hx, hy - hr * 0.9, hr * 1.15, hr * 0.6, 0, Math.PI, 0); fillOut(c, '#fff', 3); c.restore(); } bubbles(c, 300, 470, x.t); sparkles(c, 300, 420, x.t, 4, '#7fd0ff'); }); } },
    { id: 'meal', name: 'Meal time', emoji: '🍛', set: 'kitchen', sfx: 'ding', re: /dinner|lunch|breakfast|\bate\b|\beat\b|meal|snack/i,
      quips: ['Food: eaten. Mood: improved.', 'Family dinner, extra helpings.', 'Clean plate club.', 'Seconds? Obviously.', 'Snack o\'clock, right on time.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 160, FEET - 30, 'sitHold'); x.crowd([[360, FEET - 30], [440, FEET - 26], [520, FEET - 20]], 'sitHold'); table(c, 60, FEET - 70, 420, '#f2efe8'); ellipse(c, 200, FEET - 74, 40, 10, 0, '#fff', 3); text(c, '🍛', 200, FEET - 92, 40); ellipse(c, 380, FEET - 74, 40, 10, 0, '#fff', 3); text(c, '🥗', 380, FEET - 92, 40); }); } },
    { id: 'dishes', name: 'Dishes', emoji: '🍽️', set: 'kitchen', sfx: 'ding', re: /dish/i,
      quips: ['The plates multiply when nobody looks.', 'Who used 9 spoons?', 'Sparkling. For about four hours.', 'Sink: empty. Briefly.', 'Bubbles everywhere, dignity intact.'],
      draw(c, x) { x.layer(1, () => { rr(c, 120, FEET - 170, 300, 50, 10); fillOut(c, '#cfd7e6', 3); for (let i = 0; i < 4; i++) ellipse(c, 190 + i * 50, FEET - 175 - (i % 2) * 8, 22, 8, 0, '#fff', 2.5); bubbles(c, 270, FEET - 180, x.t); x.fig('me', 270, FEET, 'stir'); x.crowd([[460, FEET + 10]], 'holdR'); }); } },
    { id: 'laundry', name: 'Laundry', emoji: '🧺', set: 'living', noSofa: true, wall: '#dff1fb', sfx: 'boing', re: /laundry|washing machine|wash(ed)? (the )?clothes|folded|ironed/i,
      quips: ['Where do the socks go?', 'The laundry is never done, only paused.', 'Folded. Sort of. Rolled, really.', 'Clean clothes mountain: now a hill.', 'The chair of clothes: defeated.'],
      draw(c, x) { x.layer(1, () => { rr(c, 330, FEET - 200, 170, 200, 14); fillOut(c, '#f4f6fa', 4); circle(c, 415, FEET - 95, 56, '#cfd7e6', 4); c.save(); c.beginPath(); c.arc(415, FEET - 95, 46, 0, 7); c.clip(); c.fillStyle = '#5ab0ff'; c.fillRect(360, FEET - 110, 110, 70); for (let i = 0; i < 4; i++) circle(c, 415 + Math.cos(x.t * 6 + i * 1.6) * 24, FEET - 95 + Math.sin(x.t * 6 + i * 1.6) * 24, 12, ['#ff5a6e', '#ffd23f', '#7ee08a', '#fff'][i], 2); c.restore(); x.fig('me', 180, FEET, 'hold'); rr(c, 130, FEET - 170, 100, 60, 12); fillOut(c, '#d9a066', 4); for (let i = 0; i < 3; i++) circle(c, 155 + i * 25, FEET - 172, 14, ['#ff8fb0', '#8fd0ff', '#fff'][i], 2); x.crowd([[70, FEET + 16]], 'stand'); }); } },
    { id: 'clean', name: 'Cleaning', emoji: '🧹', set: 'living', noSofa: true, sfx: 'whoosh', re: /clean|vacuum|tid(y|ied)|\bmop|sweep|swept|trash|garbage|declutter|organi[sz]ed/i,
      quips: ['Dust bunnies: evicted.', 'Floors shiny, back tired.', 'Found 3 coins and a mystery key.', 'Trash out, bad vibes out.', 'Clean. Do not touch anything.'],
      draw(c, x) { x.layer(1, () => { const mx = 160 + Math.sin(x.t * 2) * 60; const o = x.fig('me', mx, FEET, 'holdR'); if (o && o.rh) { seg(c, [[o.rh.x, o.rh.y], [o.rh.x + 60, FEET - 10]], 5, '#8d93a3', 2); rr(c, o.rh.x + 40, FEET - 40, 80, 36, 12); fillOut(c, '#e04a5a', 3); } for (let i = 0; i < 4; i++) sparkles(c, 420, 560, x.t + i, 1, '#5ad1ff'); x.crowd([[440, FEET + 12]], 'cheer'); }); } },
    { id: 'garden', name: 'Gardening', emoji: '🌱', set: 'park', sfx: 'tweet', re: /garden|\bplant(ed|s|ing)?\b|\bmow(ed|ing)?\b|lawn|weed(ed|ing)|\brake(d)?\b|watered|\byard\b/i,
      quips: ['Plants watered. Plants unimpressed.', 'Green thumb: getting greener.', 'Weeds 0, human 1.', 'Talked to the plants. They listened.', 'Photosynthesis: supervised.'],
      draw(c, x) { x.layer(1, () => { for (let i = 0; i < 4; i++) { const gx = 300 + i * 60, g = clamp01(x.p * 1.6 - i * 0.12); seg(c, [[gx, FEET - 10], [gx, FEET - 10 - 70 * g]], 4, '#2f8a43', 1.5); ellipse(c, gx - 10, FEET - 30 - 50 * g, 10 * g, 5 * g, -0.6, '#46b05f', 1.5); circle(c, gx, FEET - 14 - 72 * g, 12 * g, ['#ff7aa2', '#ffd23f', '#b98cff', '#ff8a3d'][i], 2); } x.fig('me', 180, FEET, 'holdR', { prop: 'can', propAt: 'rh' }); x.crowd([[480, FEET + 16], [80, FEET + 16]], 'stand'); }); } },
    { id: 'shop', name: 'Shopping', emoji: '🛒', set: 'store', cam: 'track', sfx: 'ding', re: /shop|grocer|bought|\bstore\b|costco|target|walmart|\bmall\b|errand|supermarket|market/i,
      quips: ['Came for milk. Left with 37 items.', 'Cart has one wobbly wheel. Obviously.', 'Free samples: all of them.', 'List: ignored. Snacks: acquired.', 'Self-checkout: unexpected item. Me.'],
      draw(c, x) { x.layer(1, () => { const mx = 130 + x.p * 120; x.fig('me', mx, FEET, 'hold'); cart(c, mx + 130, FEET); x.crowd([[mx + 290, FEET + 12], [mx - 100, FEET + 16]], 'walk', 'bag'); }); } },
    { id: 'pickup', name: 'School pickup', emoji: '🎒', set: 'school', sfx: 'tada', re: /pick(ed|ing)? up (the |my |our )?(kids?|son|daughter|children|little one)|school pick-?up|collected the kids?/i,
      quips: ['Small human retrieved.', '"How was school?" "Fine."', 'Reunited. Snack demanded within 4 seconds.', 'Hug received. Day improved.', 'Mission: bring them home. Complete.'],
      draw(c, x) { x.layer(1, () => { const k = ease(clamp01(x.p * 1.6)); x.fig('me', 170, FEET, k > 0.9 ? 'hug' : 'wave'); x.crowd([[lerp(460, 290, k), FEET + 10], [lerp(530, 370, k), FEET + 16]], k > 0.9 ? 'cheer' : 'run'); if (k > 0.9) text(c, '❤️', 240, 420, 44); }); } },
    { id: 'bus', name: 'School run', emoji: '🚌', set: 'school', sfx: 'honk', re: /\bbus\b|\bschool\b|drop(ped)?( off)? (the |my )?(kids?|son|daughter)|(took|take|taking) (the |my )?(kid|kids|son|daughter) to (the )?(bus|school)/i,
      quips: ['Kid delivered. Bus 1, parent 0.', 'Shoes on, bag packed. Miracle confirmed.', 'Waved until the bus was a dot.', 'School run: the daily marathon.', 'Delivered with 3 seconds to spare.'],
      draw(c, x) { x.layer(1, () => { const p = x.p; const bx = p < 0.3 ? lerp(620, 200, ease(p / 0.3)) : p < 0.7 ? 200 : lerp(200, -500, ease((p - 0.7) / 0.3)); seg(c, [[90, FEET - 10], [90, 470]], 5, '#555', 2); rr(c, 55, 430, 70, 50, 8); fillOut(c, '#4f8cff', 3); text(c, 'BUS', 90, 455, 20, { color: '#fff' }); bus(c, bx, FEET - 10); if (p < 0.62) { const kx = p < 0.35 ? 0 : (p - 0.35) * 260; x.crowd([[300 + kx, FEET + 20], [380 + kx, FEET + 26]], p > 0.35 ? 'walk' : 'wave'); } else x.people.forEach((pp, i) => { if (p < 0.7 && i < 2) { /* waving from the window */ } }); x.fig('me', 150, FEET + 12, p > 0.6 ? 'wave' : 'stand'); }); } },
    { id: 'drive', name: 'Drive', emoji: '🚗', set: 'street', cam: 'track', sfx: 'honk', re: /drove|\bdrive\b|driving|commute|traffic|\bcar\b|road trip/i,
      quips: ['Sang loudly at red lights.', 'Every light green. Miracle.', 'Traffic: a test of character.', 'Car concert: sold out.', 'Parked first try. Nobody saw.'],
      draw(c, x) { x.layer(1, () => { const cx = 60 + x.p * 400; car(c, cx, FEET + 20, '#ff5a6e', x.t, () => { x.fig('me', cx + 34, FEET + 110, 'stand', { h: 250, noTag: true }); if (x.people[0]) x.fig(0, cx - 26, FEET + 110, 'stand', { h: x.people[0].look.age === 'kid' ? 190 : 240, noTag: true }); }); for (let i = 0; i < 3; i++) { const k = (x.t * 2 + i / 3) % 1; c.globalAlpha = 1 - k; circle(c, cx - 130 - k * 50, FEET - 10, 8 + k * 10, 'rgba(180,180,180,.8)'); } c.globalAlpha = 1; }); } },
    { id: 'meeting', name: 'Meeting', emoji: '📊', set: 'office', sfx: 'blah', re: /meeting|stand-?up|interview|presentation|presented|workshop|1:1|one on one|call with (the )?(team|client|boss|manager)|\bdemo\b/i,
      quips: ['This meeting could have been an email.', 'Nodded wisely. Understood 60%.', '"Can everyone see my screen?"', 'Synergy was mentioned. Twice.', 'Survived the meeting. Barely.'],
      draw(c, x) { x.layer(1, () => { rr(c, 250, 300, 260, 180, 8); fillOut(c, '#fff', 5); const g = clamp01(x.p * 1.5); [0.4, 0.65, 0.5, 0.9].forEach((v, i) => { rr(c, 290 + i * 52, 450 - 130 * v * g, 34, 130 * v * g, 3); fillOut(c, ['#5ab0ff', '#7ee08a', '#ffd23f', '#ff5a6e'][i], 2); }); seg(c, [[380, 480], [360, FEET - 20]], 5, '#8d93a3', 2); seg(c, [[380, 480], [400, FEET - 20]], 5, '#8d93a3', 2); x.fig('me', 170, FEET, 'point'); x.crowd([[470, FEET + 30], [80, FEET + 30]], 'clap'); }); } },
    { id: 'phone', name: 'Phone call', emoji: '📱', set: 'living', sfx: 'ring', re: /\bcalled\b|\bcall\b|phone|texted|facetime|video call|chat(ted)? with/i,
      quips: ['"I\'ll be quick." Was not quick.', 'Catch-up: caught up.', 'Phone battery: sacrificed.', 'Talked for an hour. Felt like 5 minutes.', 'Good chat, good heart.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 250, FEET, 'phone', { prop: 'phone', propAt: 'rh' }); speech(c, 370, 400, x.t, '😄'); speech(c, 140, 440, x.t + 1.2, '💬'); }); } },
    { id: 'desk', name: 'Work', emoji: '💻', set: 'office', sfx: 'type', re: /\bwork(ed|ing)?\b|report|e-?mail|cod(e|ing)|\bbug\b|\bdeck\b|spreadsheet|project|deploy|fixed|\bship(ped)?\b|submit|review|draft|design|slides|ticket|\boffice\b|laptop|plan(ned|ning)?\b/i,
      quips: ['Typing speed: legendary.', 'Ctrl+S. Ctrl+S. Just in case.', '37 tabs open. All important.', 'Fixed one thing, broke nothing. Wow.', 'Inbox: tamed. For now.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 270, FEET - 10, 'type'); deskSet(c, 270, FEET - 100, null, x.t); text(c, '✔', 430, 400, 40 + Math.sin(x.t * 5) * 4, { color: '#2fa36b' }); }); } },
    { id: 'playground', name: 'Park', emoji: '🛝', set: 'park', sfx: 'tweet', re: /playground|\bpark\b|\bswings?\b|\bslide\b/i,
      quips: ['Higher! Higher! (Arms tired.)', 'Slide champion of the day.', 'Sandbox engineering at its finest.', 'Fresh air for everyone.', 'Five more minutes. Times six.'],
      draw(c, x) { x.layer(1, () => { seg(c, [[300, FEET - 10], [340, 420], [500, 420], [540, FEET - 10]], 10, '#e04a5a', 3); const sw = Math.sin(x.t * 2.6) * 0.5; c.save(); c.translate(420, 425); c.rotate(sw); seg(c, [[-20, 0], [-20, 190]], 2.5, '#555', false); seg(c, [[20, 0], [20, 190]], 2.5, '#555', false); rr(c, -34, 186, 68, 12, 4); fillOut(c, '#ffd23f', 3); c.restore(); const sx = 420 - Math.sin(sw) * 190, sy = 425 + Math.cos(sw) * 190; if (x.people[0]) x.fig(0, sx, sy + 4, 'sit', { h: Math.min(heightOf(x.people[0].look), ADULT * 0.8) }); x.fig('me', 200, FEET, 'wave'); if (x.people[1]) x.fig(1, 90, FEET + 16, 'cheer'); }); } },
    { id: 'beachday', name: 'Beach day', emoji: '🏖️', set: 'beach', sfx: 'whoosh', re: /beach|ocean|seaside|sand ?castle|lake/i,
      quips: ['Sand everywhere. Even there.', 'Sunscreen: applied. Mostly.', 'Sandcastle: 5 stars.', 'Waves 1, dry clothes 0.', 'Vitamin sea.'],
      draw(c, x) { x.layer(1, () => { seg(c, [[460, FEET], [440, 470]], 5, '#ddd', 2); c.beginPath(); c.moveTo(340, 500); c.quadraticCurveTo(440, 380, 540, 480); c.closePath(); fillOut(c, '#ff5a6e', 3); rr(c, 260, FEET - 70, 90, 60, 4); fillOut(c, '#f2d39a', 3); rr(c, 280, FEET - 110, 50, 40, 4); fillOut(c, '#f2d39a', 3); x.fig('me', 150, FEET, 'cheer'); x.crowd([[400, FEET + 14], [470, FEET + 20]], 'cheer'); }); } },
    { id: 'walk', name: 'Walk', emoji: '🚶', set: 'park', cam: 'track', sfx: 'tweet', re: /walk|stroll|\bdog\b|puppy/i,
      quips: ['Touching grass: confirmed.', 'Step count up. Stress down.', 'Fresh air: 10 out of 10.', 'A walk: the original reset button.', 'Sunshine and steps.'],
      draw(c, x) { x.layer(1, () => { const mx = 160 + x.p * 200; x.crowd([[mx + 130, FEET + 12], [mx - 120, FEET + 18], [mx + 220, FEET + 20]], 'walk'); x.fig('me', mx, FEET, 'walk'); if (x.dog) dogAt(c, mx + 60, FEET + 20, x.t); }); } },
    { id: 'rain', name: 'Rough patch', emoji: '🌧️', set: 'street', rain: true, sfx: 'wahwah', mood: 'low', re: /$^/,
      quips: ['Cloudy with a chance of meh.', 'Brought an umbrella. Emotionally.', 'Storm clouds pass. They always do.', 'Low battery. Charging soon.', 'Tomorrow is a new episode.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 260, FEET, 'sad', { prop: 'umbrella', propAt: 'rh', pose: { ra: 0.3, rb: -2.2 } }); }); } },
    { id: 'sunny', name: 'Good vibes', emoji: '🌞', set: 'park', sfx: 'tada', mood: 'high', re: /$^/,
      quips: ['Mood: main character energy.', 'Good vibes detected.', 'Happy dance: mandatory.', 'Joy level: maximum.', 'Today said yes.'],
      draw(c, x) { x.layer(1, () => { x.fig('me', 260, FEET, 'cheer'); x.crowd(SLOTS, 'dance'); sparkles(c, 270, 360, x.t, 7); }); } },
    { id: 'generic', name: 'Done', emoji: '✅', set: 'park', sfx: 'boing', re: /.*/,
      quips: ['Did a thing. Nailed the thing.', 'Another box checked. Look at you go.', 'Small win. Victory dance mandatory.', 'Done and dusted.', 'Progress: real.'],
      draw(c, x) { x.layer(1, () => { rr(c, 330, 380, 170, 200, 12); fillOut(c, '#fff', 4); for (let i = 0; i < 3; i++) { rr(c, 350, 405 + i * 55, 30, 30, 6); fillOut(c, '#fff', 3); if (x.p > 0.2 + i * 0.2) text(c, '✔', 365, 420 + i * 55, 28, { color: '#2fa36b' }); seg(c, [[395, 420 + i * 55], [480, 420 + i * 55]], 6, '#cfd7e6', false); } x.fig('me', 190, FEET, x.p > 0.6 ? 'cheer' : 'point'); x.crowd([[460, FEET + 18], [70, FEET + 18]], 'clap'); }); } }
  ];
  const ACT_BY_ID = Object.fromEntries(ACTS.map(a => [a.id, a]));
  function racketGame(c, x, what) {
    x.layer(1, () => {
      net(c, 270, 560, FEET - 20, 4);
      const k = pingpong(x.t, 0.7);
      x.fig('me', 140, FEET, k < 0.15 ? 'swing' : 'stand', { prop: 'racket', propAt: 'rh' });
      const others = x.people.length ? x.people : [{ look: cleanLook({ top: 'orange', hair: 'side' }), name: '' }];
      others.slice(0, 2).forEach((pp, i) => x.fig(x.people.length ? i : { look: pp.look }, [420, 490][i], FEET + 10 + i * 8, k > 0.85 ? 'swing' : 'stand', { prop: 'racket', propAt: 'rh' }));
      const [bx, by] = arc(k, 190, 470, 400, 470, 200);
      if (what === 'shuttle') { c.save(); c.translate(bx, by); c.rotate(k < 0.5 ? 0.8 : -0.8); c.beginPath(); c.moveTo(-8, 0); c.lineTo(8, 0); c.lineTo(5, -18); c.lineTo(-5, -18); c.closePath(); fillOut(c, '#fff', 2); circle(c, 0, 2, 5, '#e04a5a', 2); c.restore(); }
      else ball(c, bx, by, 9, '#d9f23a', '#fff');
    });
  }
  function inBed(c, x, face) {
    x.layer(1, () => {
      const look = x.me;
      const u = 3.4;
      const skin = SKINS[look.skin];
      ellipse(c, 140, 540, 78, 32, 0, '#fff', 3);
      head(c, 150, 515, 44, look, { face, eyeY: 0 }, x.t, 'me', u, skin, HAIR_COLORS[look.hairColor], 3);
      c.save(); c.translate(0, Math.sin(x.t * 1.6) * 2);
      rr(c, 120, 550, 390, 110, 28); fillOut(c, '#7a8cff', 4);
      c.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 6; i++) c.fillRect(170 + i * 56, 556, 20, 98);
      c.restore();
    });
  }
  function dogAt(c, x, y, t) {
    const hop = Math.abs(Math.sin(t * 8)) * 8, wag = Math.sin(t * 16) * 0.5;
    c.save(); c.translate(x, y - hop);
    rr(c, -40, -60, 74, 34, 16); fillOut(c, '#c98b4f', 3);
    [-30, -14, 12, 24].forEach(lx => seg(c, [[lx, -30], [lx, 0]], 7, '#c98b4f', 2.5));
    circle(c, 40, -70, 20, '#c98b4f', 3); ellipse(c, 30, -80, 8, 14, -0.5, '#8a5a2b', 2.5); circle(c, 46, -74, 3, OL); circle(c, 58, -66, 4, OL);
    seg(c, [[-40, -50], [-58, -68 + wag * 14]], 6, '#c98b4f', 2.5);
    c.restore();
  }

  // Which activity an update is: what you did first, then the whole sentence.
  // Watching a sport on TV is movie time, not the sport.
  const WATCH_RE = /\bwatch(ed|ing)?\b.*\b(tv|on tv|match|game on|netflix|youtube|stream)/i;
  // The whole update only counts when the scene came from it rather than from one thing you did, so
  // "took a bath and made myself tea" gives the bath its own scene instead of a coffee one.
  function activityFor(item, text, sceneId, fromText) {
    if (sceneId === 'rain') return ACT_BY_ID.rain;
    if (sceneId === 'sun') return ACT_BY_ID.sunny;
    if (WATCH_RE.test(item || '') || (!item && WATCH_RE.test(text || ''))) return ACT_BY_ID.couch;
    const pick = (s) => s && ACTS.find(a => a.id !== 'generic' && !a.mood && a.re.test(s));
    return pick(item) || (fromText || !item ? pick(text) : null) || ACT_BY_ID.generic;
  }
  // An update with no action words still gets a scene when it names an activity ("beach day with my wife").
  const textScene = (text) => activityFor('', text, null, true).id !== 'generic';
  const kindOf = (b) => (b.scene && (b.scene.id === 'rain' || b.scene.id === 'sun')) ? b.scene.id : activityFor(b.item, b.text, b.scene && b.scene.id, b.fromText).id;

  // Who's in a scene: your People who came up (with their looks), and anyone else you mentioned
  // ("with my younger kid") even if you haven't added them yet. At most 3, plus a dog.
  const DOG_RE = /\b(dog|puppy|pup|doggo)\b/i;
  // Your kids: a fixed list (Settings), so "the kids", "my son" and "the younger one" all point at the same
  // children and a scene never shows more kids than you have. kids = [{ age, gender: 'boy' | 'girl', look }].
  const DEFAULT_KIDS = [{ age: 12 }, { age: 7 }];
  function kidSlots(rel, kids) {
    const n = kids.length;
    if (!n) return [];
    const first = (g, dflt) => { const i = kids.findIndex(k => k.gender === g); return [i >= 0 ? i : dflt]; };
    if (rel === 'kids') return kids.map((k, i) => i);
    if (rel === 'older') return [0];
    if (rel === 'younger') return [n - 1];
    if (rel === 'son') return first('boy', 0);
    if (rel === 'daughter') return first('girl', Math.min(1, n - 1));
    return [n - 1]; // "the kid": usually the younger one
  }
  function kidLook(kids, i) {
    const k = kids[i] || {};
    // Each kid starts with their own outfit, so two kids never look like twins.
    const girl = k.gender === 'girl';
    const base = cleanLook({ skin: 2, age: 'kid', hairColor: 'black', top: ['teal', 'orange', 'purple', 'red'][i % 4],
      hair: girl ? ['pony', 'long', 'bun', 'pony'][i % 4] : ['spiky', 'short', 'curly', 'side'][i % 4] });
    return Object.assign(cleanLook(Object.assign({}, k.look, { age: 'kid' }), base), { age: 'kid', beard: false, years: Number.isInteger(k.age) ? k.age : 8 });
  }
  function peopleIn(text, cast, avatars, kids) {
    kids = Array.isArray(kids) ? kids : DEFAULT_KIDS;
    const out = [];
    const relsTaken = new Set();
    const slots = new Set();
    const addKid = (i, name) => {
      if (i == null || i >= kids.length || slots.has(i) || out.length >= 3) return;
      slots.add(i);
      out.push({ name: name || '', look: kidLook(kids, i), rel: 'kid', slot: i });
    };
    (cast || []).forEach(p => {
      if (out.length >= 3 || !p.test || !p.test(text)) return;
      if (p.rel) relsTaken.add(p.rel);
      if (KID_RELS.has(p.rel)) { kidSlots(p.rel, kids).forEach(i => addKid(i, p.rel === 'kids' ? '' : p.name)); return; }
      out.push({ name: p.name, look: cleanLook(p.look, personDefault(p.rel, p.name)), rel: p.rel });
    });
    const rels = (Explore && Explore.RELATIONS) || [];
    rels.forEach(r => {
      if (out.length >= 3 || relsTaken.has(r.rel) || !r.re.test(text)) return;
      if (['boss', 'team', 'friends'].includes(r.rel) && out.length) return;
      relsTaken.add(r.rel);
      if (KID_RELS.has(r.rel)) { kidSlots(r.rel, kids).forEach(i => addKid(i)); return; }
      const saved = avatars && avatars['rel:' + r.rel];
      if (r.rel === 'parents' || r.rel === 'inlaws' || r.rel === 'team' || r.rel === 'friends') {
        out.push({ name: '', look: personDefault(r.rel === 'team' || r.rel === 'friends' ? 'friend' : 'dad', r.rel, 0), rel: r.rel });
        if (out.length < 3) out.push({ name: '', look: personDefault(r.rel === 'team' || r.rel === 'friends' ? 'friend' : 'mom', r.rel, 1), rel: r.rel });
      } else out.push({ name: '', look: cleanLook(saved, personDefault(r.rel, r.rel)), rel: r.rel });
    });
    // A plain "the kid" or "my kid" counts as one of your kids.
    if (!slots.size && /\b(the|my|our) (kid|child|little one|boy|girl)\b/i.test(text)) kidSlots('kid', kids).forEach(i => addKid(i));
    // Kids stand in age order, oldest first.
    return out.filter(p => p.slot == null).concat(out.filter(p => p.slot != null).sort((a, b) => a.slot - b.slot));
  }
  // ---------- Plan ----------
  const dayNum = (k) => Math.round(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 86400000);
  const COUNT_QUIPS = ['{Name} #{k}. A pattern is forming.', 'Round {k} of {name}. Ding ding.', '{Name} #{k}. Unstoppable.', 'Back for {name} #{k}. Brave.', 'And again: {name} #{k}.'];
  // Turns a day (or week) video plan from reel.js into the cartoon version, in place.
  // opts.me: your cartoon look. opts.cast: your People ({ name, rel, look, test }). opts.avatars: saved looks.
  function enrich(plan, opts) {
    opts = opts || {};
    plan.rich = true; plan.cartoon = true;
    plan.draw = drawFrame; plan.drawCover = drawCover;
    plan.me = cleanLook(opts.me, meDefault(plan.look));
    const d = dayNum(plan.day);
    const seen = new Map();
    plan.beats.forEach((b, i) => {
      const text = b.text || b.item || '';
      b.act = activityFor(b.item, text, b.scene && b.scene.id, b.fromText);
      b.people = peopleIn(text, opts.cast, opts.avatars, opts.kids);
      b.dog = DOG_RE.test(text);
      if (plan.vibe === 'fun' || plan.vibe === 'sitcom') {
        const a = b.act, k = b.k || 0;
        b.quip = k > 0 ? COUNT_QUIPS[(d + k) % COUNT_QUIPS.length].replace(/\{Name\}/g, a.name).replace(/\{name\}/g, a.name.toLowerCase()).replace(/\{k\}/g, k + 1)
          : a.quips[(d + hash(a.id) + (plan.week ? i : 0)) % a.quips.length];
      }
      b.people.forEach(pp => { const key = pp.slot != null ? 'kid' + pp.slot : pp.name || (pp.rel + JSON.stringify(pp.look)); const s = seen.get(key) || { pp, n: 0 }; s.n++; seen.set(key, s); });
    });
    const rank = (pp) => (pp.name ? 0 : ['friends', 'team', 'boss'].includes(pp.rel) ? 2 : 1);
    plan.lineup = [...seen.values()].sort((a, b) => rank(a.pp) - rank(b.pp) || b.n - a.n).slice(0, 4).map(s => s.pp);
    return plan;
  }
  function plan(allEntries, dayKey, I, opts) {
    return enrich(Reel.plan(allEntries, dayKey, I, Object.assign({}, opts, { kindOf, textScene })), opts);
  }
  function planPeriod(allEntries, startKey, endKey, I, opts) {
    return enrich(Reel.planPeriod(allEntries, startKey, endKey, I, Object.assign({}, opts, { kindOf, textScene })), opts);
  }

  // ---------- Camera and scene context ----------
  const CAMS = ['push', 'panR', 'pull', 'panL', 'drift'];
  function camFor(plan, seg, p) {
    const act = seg.beat && seg.beat.act;
    const kind = act && act.cam === 'track' ? 'track' : CAMS[(hash(plan.day) + (seg.i || 0)) % CAMS.length];
    const e = ease(p);
    if (kind === 'push') return { x: 0, y: 0, z: 1 + 0.1 * e };
    if (kind === 'pull') return { x: 0, y: 0, z: 1.12 - 0.1 * e };
    if (kind === 'panR') return { x: lerp(-32, 32, e), y: 0, z: 1.07 };
    if (kind === 'panL') return { x: lerp(32, -32, e), y: 0, z: 1.07 };
    if (kind === 'track') return { x: lerp(-36, 40, p), y: 0, z: 1.05 };
    return { x: Math.sin(p * 3) * 16, y: Math.cos(p * 2.2) * 6, z: 1.06 };
  }
  function makeCtx(c, plan, opts) {
    const x = Object.assign({ people: [], me: plan.me || DEFAULT_ME }, opts);
    const cam = x.cam || { x: 0, y: 0, z: 1 };
    x.layer = (depth, fn) => { c.save(); c.translate(-cam.x * depth, -cam.y * depth); fn(); c.restore(); };
    x.fig = (who, px, py, pose, o) => {
      o = o || {};
      let look, seed, name = '', idx = 0;
      if (who === 'me') { look = x.me; seed = 'me'; }
      else if (typeof who === 'number') { const pp = x.people[who]; if (!pp) return null; look = pp.look; name = pp.name; seed = (pp.name || pp.rel || '') + who; idx = who + 1; }
      else { look = who.look; seed = 'x'; idx = 4; }
      const h = o.h || heightOf(look);
      const tt = x.t + idx * 0.37;
      const ps = Object.assign(typeof pose === 'string' ? (P[pose] || P.stand)(tt, x.p) : (pose || {}), o.pose || {});
      const out = person(c, px, py, h, look, ps, tt, seed);
      if (o.prop && out) {
        const at = o.propAt === 'mid' && out.lh && out.rh ? { x: (out.lh.x + out.rh.x) / 2, y: (out.lh.y + out.rh.y) / 2 - 4, ang: Math.PI / 2 } : out[o.propAt || 'rh'];
        prop(c, o.prop, at, out.u, tt);
      }
      if (name && !plan.priv && out && out.head && !o.noTag) nameTag(c, name, px, out.head[1] - out.head[2] * 1.5 - 18);
      return out;
    };
    x.crowd = (slots, pose, propKind) => x.people.forEach((pp, i) => { if (slots[i]) x.fig(i, slots[i][0], slots[i][1], pose, propKind ? { prop: propKind, propAt: propKind === 'controller' || propKind === 'popcorn' ? 'mid' : 'rh' } : null); });
    return x;
  }
  function nameTag(c, s, x, y) {
    s = s.length > 12 ? s.slice(0, 11) + '…' : s;
    c.font = `800 17px ${FONT}`;
    const w = c.measureText(s).width + 22;
    rr(c, x - w / 2, y - 14, w, 28, 14); fillOut(c, 'rgba(255,255,255,.94)', 2.5);
    text(c, s, x, y + 1, 17);
  }
  function withCam(c, cam, fn) {
    c.save(); c.translate(W / 2, 540); c.scale(cam.z, cam.z); c.translate(-W / 2, -540); fn(); c.restore();
  }
  function light(c, hour, outdoor) {
    const s = skyAt(hour);
    if (s.night) { c.fillStyle = outdoor ? 'rgba(18,22,72,.34)' : 'rgba(40,30,80,.14)'; c.fillRect(0, 0, W, H); if (!outdoor) { const g = c.createRadialGradient(W / 2, 420, 40, W / 2, 420, 520); g.addColorStop(0, 'rgba(255,190,110,.16)'); g.addColorStop(1, 'rgba(255,190,110,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); } }
    else if (s.dusk) { c.fillStyle = 'rgba(255,110,80,.12)'; c.fillRect(0, 0, W, H); }
    else if (s.dawn) { c.fillStyle = 'rgba(255,170,120,.08)'; c.fillRect(0, 0, W, H); }
  }
  function vignette(c) {
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,5,30,.32)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  function rain(c, t) {
    c.fillStyle = 'rgba(40,50,80,.25)'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(200,220,255,.6)'; c.lineWidth = 2;
    for (let i = 0; i < 70; i++) { const x = (i * 53) % (W + 60) - 30, y = ((t * 700 + i * 97) % (H + 60)) - 30; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + 22); c.stroke(); }
  }

  // ---------- Captions ----------
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const CH_EMOJI = { morning: '☀️', afternoon: '🌤️', evening: '🌙' };
  function captions(c, plan, seg, t) {
    const beat = seg.beat, act = beat.act, dur = seg.dur, p = t / dur;
    const fade = clamp01((dur - t) / 0.3);
    const serif = plan.vibe === 'trailer' || plan.vibe === 'doc';
    c.save(); c.globalAlpha = fade;
    // Scene dots.
    const n = plan.beats.length, dw = Math.min(26, (W - 120) / n);
    for (let i = 0; i < n; i++) { rr(c, W / 2 - (n * dw) / 2 + i * dw + 3, 22, dw - 6, 6, 3); c.fillStyle = i < seg.i ? 'rgba(255,255,255,.95)' : i === seg.i ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.4)'; c.fill(); }
    rr(c, W / 2 - (n * dw) / 2 + seg.i * dw + 3, 22, (dw - 6) * clamp01(p), 6, 3); c.fillStyle = '#ffd23f'; c.fill();
    // The activity chip and the joke.
    const pop = backOut(t / 0.4);
    c.font = `800 20px ${FONT}`;
    const chip = `${act.emoji}  ${act.name}`;
    const cw = c.measureText(chip).width + 36;
    c.save(); c.translate(W / 2, 62); c.scale(pop, pop);
    rr(c, -cw / 2, -19, cw, 38, 19); fillOut(c, '#5b4fc7', 0);
    text(c, chip, 0, 1, 20, { color: '#fff' });
    c.restore();
    if (!plan.priv || true) {
      const q = plan.vibe === 'trailer' ? beat.quip.toUpperCase() : beat.quip;
      const ql = wrap(c, q, W - 100, 30, serif ? 700 : 800, serif ? SERIF : FONT, plan.vibe === 'doc').slice(0, 3);
      const bh = 28 + ql.length * 38, by = 94;
      const qp = backOut((t - 0.15) / 0.45);
      c.save(); c.translate(W / 2, by + bh / 2); c.scale(qp, qp); c.translate(-W / 2, -(by + bh / 2));
      c.save(); c.shadowColor = 'rgba(20,10,40,.28)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
      rr(c, 30, by, W - 60, bh, 22); fillOut(c, plan.vibe === 'trailer' ? 'rgba(10,10,14,.88)' : plan.vibe === 'doc' ? 'rgba(22,44,28,.88)' : 'rgba(255,255,255,.96)', 0);
      c.restore();
      ql.forEach((l, i) => text(c, l, W / 2, by + 32 + i * 38, 30, { weight: serif ? 700 : 800, font: serif ? SERIF : FONT, italic: plan.vibe === 'doc', color: plan.vibe === 'trailer' || plan.vibe === 'doc' ? '#fff' : OL }));
      c.restore();
    }
    // Bottom: when, and what you said, word by word.
    const g = c.createLinearGradient(0, H - 260, 0, H);
    g.addColorStop(0, 'rgba(14,10,36,0)'); g.addColorStop(0.35, 'rgba(14,10,36,.72)'); g.addColorStop(1, 'rgba(14,10,36,.9)');
    c.fillStyle = g; c.fillRect(0, H - 260, W, 260);
    const when = plan.week ? new Date(beat.ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + fmtTime(beat.ts) : fmtTime(beat.ts);
    const wl = `${CH_EMOJI[beat.chapter] || '•'}  ${when}`;
    c.font = `800 19px ${FONT}`;
    const ww = c.measureText(wl).width + 28;
    rr(c, 34, H - 186, ww, 32, 16); fillOut(c, 'rgba(255,255,255,.18)', 0);
    text(c, wl, 48, H - 169, 19, { align: 'left', color: '#fff' });
    const said = plan.priv ? act.name : beat.item;
    const words = String(said).split(/\s+/);
    const shown = Math.max(1, Math.ceil(clamp01((t - 0.2) / Math.min(1.6, dur * 0.45)) * words.length));
    const lines = wrap(c, said, W - 80, 31, 800).slice(0, 2);
    let wi = 0;
    lines.forEach((l, li) => {
      c.font = `800 31px ${FONT}`;
      let xx = 36;
      l.split(' ').forEach(w => {
        const on = wi < shown;
        text(c, w, xx, H - 118 + li * 40, 31, { align: 'left', color: on ? '#fff' : 'rgba(255,255,255,.28)' });
        xx += c.measureText(w + ' ').width; wi++;
      });
    });
    c.restore();
  }

  // ---------- Segments ----------
  function drawScene(c, plan, seg, t) {
    const beat = seg.beat, act = beat.act;
    const p = t / seg.dur;
    const cam = camFor(plan, seg, p);
    const hour = beat.hour != null ? beat.hour : new Date(beat.ts).getHours();
    const ctx = makeCtx(c, plan, { t, p, dur: seg.dur, hour, cam, people: beat.people || [], dog: beat.dog, act, surface: act.surface, inner: act.inner, pitch: act.pitch, noSofa: act.noSofa, wall: act.wall });
    withCam(c, cam, () => {
      (SETS[act.set] || SETS.park)(c, ctx);
      act.draw(c, ctx);
    });
    light(c, hour, OUTDOOR.has(act.set));
    if (act.glow) { c.fillStyle = act.glow; c.globalAlpha = 0.08 + 0.05 * Math.sin(t * 9); c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    if (act.rain) rain(c, t);
    vignette(c);
    if (plan.vibe === 'trailer') { c.fillStyle = '#000'; c.fillRect(0, 0, W, 14); c.fillRect(0, H - 14, W, 14); }
    captions(c, plan, seg, t);
  }
  function lineupCtx(c, plan, t, p, hour, cam) { return makeCtx(c, plan, { t, p, hour, cam, people: plan.lineup || [] }); }
  function lineup(ctx, y, pose) {
    const n = ctx.people.length;
    const xs = [[], [200], [160, 380], [150, 380, 470], [150, 380, 470, 60]][Math.min(4, n)];
    ctx.people.forEach((pp, i) => { if (xs[i] != null) ctx.fig(i, xs[i], y + (i > 1 ? 14 : 0), pose); });
    ctx.fig('me', n === 1 ? 330 : 265, y - 4, pose === 'bow' ? 'bow' : 'wave', { noTag: true });
  }
  function bigTitle(c, s, y, size, o) { text(c, s, W / 2, y, size, Object.assign({ color: '#fff', stroke: OL, strokeW: size / 6, shadow: 'rgba(20,10,40,.35)' }, o || {})); }
  function pill(c, s, y, size, bg, col) {
    c.font = `800 ${size}px ${FONT}`;
    const w = c.measureText(s).width + size * 1.6;
    rr(c, W / 2 - w / 2, y - size * 0.95, w, size * 1.9, size * 0.95); fillOut(c, bg, 0);
    text(c, s, W / 2, y + 1, size, { color: col || '#fff' });
  }
  function drawTitle(c, plan, t, dur) {
    const p = clamp01(t / dur);
    const hour = plan.beats[0] ? Math.min(9, Math.max(7, plan.beats[0].hour || 8)) : 8;
    const cam = { x: 0, y: 0, z: 1.14 - 0.1 * ease(p) };
    const ctx = lineupCtx(c, plan, t, p, hour, cam);
    withCam(c, cam, () => { SETS.park(c, ctx); ctx.layer(1, () => lineup(ctx, FEET, 'cheer')); });
    vignette(c);
    const d = new Date(plan.day + 'T12:00:00');
    const big = plan.week ? (plan.title || 'THIS WEEK') : d.toLocaleDateString(undefined, { weekday: 'long' }).toUpperCase();
    const date = plan.subtitle || d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
    const k = backOut(t / 0.6);
    c.save(); c.translate(W / 2, 150); c.scale(k, k); c.translate(-W / 2, -150);
    bigTitle(c, big, 150, big.length > 9 ? 58 : 76, { font: plan.vibe === 'trailer' || plan.vibe === 'doc' ? SERIF : FONT });
    c.restore();
    if (t > 0.3) pill(c, date, 232, 22, 'rgba(91,79,199,.92)');
    if (t > 0.6) text(c, plan.week ? 'in cartoons' : 'Your day, in cartoons', W / 2, 290, 26, { color: '#fff', stroke: 'rgba(42,34,56,.75)', strokeW: 6 });
    const names = plan.priv ? [] : (plan.lineup || []).map(pp => pp.name).filter(Boolean);
    const g = c.createLinearGradient(0, H - 190, 0, H); g.addColorStop(0, 'rgba(14,10,36,0)'); g.addColorStop(1, 'rgba(14,10,36,.85)');
    c.fillStyle = g; c.fillRect(0, H - 190, W, 190);
    text(c, 'STARRING YOU', W / 2, H - 92, 32, { color: '#fff' });
    if (names.length) text(c, 'with ' + names.slice(0, 3).join(', '), W / 2, H - 52, 24, { color: '#ffe680', weight: 700 });
  }
  function drawChapter(c, plan, seg, t) {
    const p = t / seg.dur;
    const hour = { morning: 8, afternoon: 14, evening: 19 }[seg.chapter] || 12;
    const cam = { x: lerp(-30, 30, p), y: 0, z: 1.06 };
    const ctx = makeCtx(c, plan, { t, p, hour, cam, people: (plan.lineup || []).slice(0, 2) });
    withCam(c, cam, () => { SETS.hills(c, ctx); ctx.layer(1, () => { const mx = 170 + p * 200; ctx.crowd([[mx - 110, FEET + 12], [mx + 110, FEET + 18]], 'walk'); ctx.fig('me', mx, FEET, 'walk', { noTag: true }); }); });
    light(c, hour, true); vignette(c);
    const n = ['morning', 'afternoon', 'evening'].indexOf(seg.chapter) + 1;
    const k = backOut(t / 0.45);
    pill(c, (plan.vibe === 'doc' ? 'Part ' : 'Chapter ') + n, 250, 22, 'rgba(42,34,56,.7)');
    c.save(); c.translate(W / 2, 330); c.scale(k, k); c.translate(-W / 2, -330);
    bigTitle(c, `${CH_EMOJI[seg.chapter]} ${cap(seg.chapter)}`, 330, 70, { font: plan.vibe === 'trailer' || plan.vibe === 'doc' ? SERIF : FONT });
    c.restore();
    text(c, `${seg.count} scene${seg.count === 1 ? '' : 's'}`, W / 2, 400, 26, { color: '#fff', stroke: 'rgba(42,34,56,.75)', strokeW: 6 });
  }
  function drawLine(c, plan, t, dur) {
    const p = t / dur;
    const cam = { x: 0, y: 0, z: 1.02 + 0.08 * ease(p) };
    const ctx = makeCtx(c, plan, { t, p, hour: 18.5, cam });
    withCam(c, cam, () => {
      SETS.park(c, ctx);
      ctx.layer(1, () => { rr(c, 120, FEET - 120, 300, 22, 8); fillOut(c, '#b9835a', 3.5); rr(c, 120, FEET - 180, 300, 18, 8); fillOut(c, '#b9835a', 3.5); seg(c, [[150, FEET - 100], [150, FEET]], 8, '#6b4a3a', 2.5); seg(c, [[390, FEET - 100], [390, FEET]], 8, '#6b4a3a', 2.5); ctx.fig('me', 270, FEET - 8, 'sit', { noTag: true }); });
    });
    light(c, 18.5, true); vignette(c);
    text(c, 'LINE OF THE DAY', W / 2, 70, 26, { color: '#fff', stroke: 'rgba(42,34,56,.8)', strokeW: 6 });
    const serif = plan.vibe === 'trailer' || plan.vibe === 'doc';
    const lines = wrap(c, '“' + plan.line.text + '”', W - 120, 32, 700, serif ? SERIF : FONT).slice(0, 6);
    const bh = 40 + lines.length * 42;
    const k = backOut(t / 0.4);
    c.save(); c.translate(W / 2, 110 + bh / 2); c.scale(k, k); c.translate(-W / 2, -(110 + bh / 2));
    c.save(); c.shadowColor = 'rgba(20,10,40,.3)'; c.shadowBlur = 18; rr(c, 34, 110, W - 68, bh, 26); fillOut(c, '#fff', 0); c.restore();
    c.beginPath(); c.moveTo(250, 110 + bh - 2); c.lineTo(270, 110 + bh + 34); c.lineTo(296, 110 + bh - 2); c.closePath(); fillOut(c, '#fff', 0);
    const words = lines.join(' ').split(' ').length;
    const shown = Math.ceil(clamp01((t - 0.3) / 1.4) * words);
    let wi = 0;
    lines.forEach((l, i) => {
      c.font = `700 32px ${serif ? SERIF : FONT}`;
      const lw = c.measureText(l).width; let xx = W / 2 - lw / 2;
      l.split(' ').forEach(w => { text(c, w, xx, 110 + 40 + i * 42, 32, { align: 'left', weight: 700, font: serif ? SERIF : FONT, color: wi < shown ? OL : 'rgba(42,34,56,.18)' }); xx += c.measureText(w + ' ').width; wi++; });
    });
    c.restore();
    text(c, 'You, at ' + fmtTime(plan.line.ts), W / 2, H - 70, 24, { color: '#fff', stroke: 'rgba(42,34,56,.8)', strokeW: 6, weight: 700 });
  }
  function nightBackdrop(c, t, top, bot) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top || '#1a1446'); g.addColorStop(1, bot || '#4a2a6b');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) { c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.5 + i)); circle(c, (i * 97 + 13) % W, (i * 53) % 420, i % 6 ? 1.3 : 2.4, '#fff'); }
    c.globalAlpha = 1;
    // string lights
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-10, 40); c.quadraticCurveTo(W / 2, 120, W + 10, 40); c.stroke();
    for (let i = 0; i < 12; i++) { const x = i * 48 + 10, y = 40 + Math.sin((x / W) * Math.PI) * 40; circle(c, x, y + 8, 7, ['#ffd23f', '#ff7aa2', '#7fe0ff'][i % 3]); c.globalAlpha = 0.3 + 0.3 * Math.sin(t * 5 + i); circle(c, x, y + 8, 16, ['#ffd23f', '#ff7aa2', '#7fe0ff'][i % 3]); c.globalAlpha = 1; }
  }
  function drawTop3(c, plan, t) {
    nightBackdrop(c, t);
    text(c, plan.priv ? 'TODAY IN 3' : 'YOUR TOP 3', W / 2, 190, 48, { color: '#fff', font: plan.vibe === 'trailer' || plan.vibe === 'doc' ? SERIF : FONT });
    const medals = ['🥇', '🥈', '🥉'];
    plan.top3.forEach((s, i) => {
      const st = 0.3 + i * 0.45; if (t < st) return;
      const k = backOut((t - st) / 0.45);
      const beat = plan.beats.find(b => b.top && (b.item === s || (plan.priv && b.act.name === s))) || plan.beats.find(b => b.item === s);
      const y = 290 + i * 170;
      c.save(); c.translate(W / 2, y + 65); c.rotate((i - 1) * 0.025 * (1 - k)); c.scale(k, k); c.translate(-W / 2, -(y + 65));
      c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 16; rr(c, 34, y, W - 68, 130, 24); fillOut(c, '#fff', 0); c.restore();
      rr(c, 52, y + 18, 94, 94, 20); fillOut(c, ['#ffe9a8', '#dfe8f1', '#ffe0cc'][i], 0);
      text(c, beat ? beat.act.emoji : '⭐', 99, y + 66, 50);
      text(c, medals[i], W - 74, y + 34, 32);
      wrap(c, s, W - 260, 28, 800).slice(0, 3).forEach((l, j, arr) => text(c, l, 168, y + 65 + (j - (arr.length - 1) / 2) * 34, 28, { align: 'left', weight: 800 }));
      c.restore();
    });
  }
  function drawScore(c, plan, t, dur) {
    const p = t / dur;
    const ctx = makeCtx(c, plan, { t, p, hour: 20, cam: { x: 0, y: 0, z: 1 }, people: plan.lineup || [] });
    SETS.stage(c, Object.assign(ctx, { wall: '#4a2a6b' }));
    // curtains
    [-1, 1].forEach(s => { c.save(); c.translate(s < 0 ? 0 : W, 0); c.scale(s < 0 ? 1 : -1, 1); const open = ease(clamp01(t / 1.2)); const w = lerp(W / 2, 90, open); c.fillStyle = '#b3203a'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.quadraticCurveTo(w - 30, 500, w + 10, H); c.lineTo(0, H); c.fill(); c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 4; for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo((w / 5) * i, 0); c.lineTo((w / 5) * i + 6, H); c.stroke(); } c.restore(); });
    ctx.layer(1, () => lineup(ctx, FEET + 20, p > 0.35 && p < 0.7 ? 'bow' : 'cheer'));
    if (plan.stars >= 3 && t > 1) confetti(c, t, 45);
    const st = { fun: 'Same time tomorrow?', sitcom: 'Thanks for watching! 👏', trailer: 'COMING TOMORROW', doc: 'And so, the human rests.' }[plan.vibe] || 'Same time tomorrow?';
    const shown = Math.min(plan.stars, Math.floor(t * 4));
    c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 14; rr(c, 50, 90, W - 100, 250, 28); fillOut(c, 'rgba(20,12,44,.78)', 0); c.restore();
    text(c, 'FINAL SCORE', W / 2, 140, 30, { color: '#ffe680' });
    text(c, '★'.repeat(shown) + '☆'.repeat(5 - shown), W / 2, 205, 60, { color: '#ffd23f' });
    const unit = plan.kind === 'year' ? 'year' : plan.kind === 'month' ? 'month' : plan.week ? 'week' : 'day';
    text(c, ['Survived. That counts.', 'A solid "meh". Respect.', `Pretty decent ${unit}!`, `Great ${unit}. Frame it.`, 'Legendary. Do it again.'][plan.stars - 1], W / 2, 270, 30, { color: '#fff' });
    text(c, `${plan.beats.length} scene${plan.beats.length === 1 ? '' : 's'} · ${plan.entries} update${plan.entries === 1 ? '' : 's'}`, W / 2, 312, 21, { color: '#c9c2ff', weight: 600 });
    if (t > 1.2) { pill(c, plan.week ? 'Here\'s to the next one!' : st, H - 100, 24, 'rgba(91,79,199,.95)'); }
    text(c, 'Daily Voice', W / 2, H - 40, 20, { color: 'rgba(255,255,255,.7)', weight: 700 });
  }

  // ---------- Frames ----------
  const FADE = 0.3;
  let off = null;
  function drawSeg(c, plan, i, t) {
    const seg = plan.segs[i];
    c.save();
    if (seg.type === 'title') drawTitle(c, plan, t, seg.dur);
    else if (seg.type === 'chapter') drawChapter(c, plan, seg, t);
    else if (seg.type === 'scene') drawScene(c, plan, seg, t);
    else if (seg.type === 'line') drawLine(c, plan, t, seg.dur);
    else if (seg.type === 'top3') drawTop3(c, plan, t);
    else drawScore(c, plan, t, seg.dur);
    c.restore();
  }
  function segAt(plan, time) { let i = plan.segs.length - 1; while (i > 0 && plan.segs[i].start > time) i--; return i; }
  // One frame at a time in the video. The last moments of each part fade into the next.
  function drawFrame(c, plan, time) {
    const i = segAt(plan, time);
    const seg = plan.segs[i];
    const t = time - seg.start;
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    drawSeg(c, plan, i, t);
    const left = seg.dur - t;
    if (i < plan.segs.length - 1 && left < FADE && typeof document !== 'undefined') {
      const cv = c.canvas;
      if (!off || off.width !== cv.width || off.height !== cv.height) { off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height; }
      const oc = off.getContext('2d');
      oc.setTransform(c.getTransform());
      drawSeg(oc, plan, i + 1, 0);
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1 - left / FADE; c.drawImage(off, 0, 0); c.restore();
    }
    c.restore();
  }
  function drawCover(c, plan) {
    const dur = plan.segs[0].dur;
    drawTitle(c, plan, dur * 0.95, dur);
    pill(c, '★'.repeat(plan.stars) + '☆'.repeat(5 - plan.stars), 360, 30, 'rgba(20,12,44,.7)', '#ffd23f');
  }
  // Settings preview: you and your people, the one being edited in front.
  function drawLineup(canvas, me, people, sel) {
    const c = canvas.getContext('2d');
    const s = canvas.width / W;
    c.setTransform(s, 0, 0, s, 0, 0);
    const hh = canvas.height / s;
    const g = c.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, '#bfe6ff'); g.addColorStop(1, '#eaf7ff'); c.fillStyle = g; c.fillRect(0, 0, W, hh);
    hills(c, hh - 90, '#a6dba0', 14, 1, hh + 10); grass(c, hh - 60);
    const all = [{ look: me, name: 'You' }].concat(people || []).slice(0, 5);
    const n = all.length, gap = W / (n + 1);
    const order = all.map((x, i) => i).sort((a, b) => (a === sel) - (b === sel));
    order.forEach(i => {
      const pp = all[i];
      const h = heightOf(pp.look) * Math.min(1, (hh - 40) / 330) * (i === sel ? 1.08 : 0.92);
      person(c, gap * (i + 1), hh - 26, h, pp.look, i === sel ? P.wave(0.4) : P.stand(0), 0.4, pp.name);
    });
  }

  const api = { enrich, plan, planPeriod, kindOf, activityFor, peopleIn, kidSlots, kidLook, heightOf, DEFAULT_KIDS, drawFrame, drawCover, drawLineup, cleanLook, meDefault, personDefault,
    ACTS, SETS, SKINS, HAIR_COLORS, OUTFITS, HAIR_STYLES, W, H };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cartoon = api;



})(typeof window !== 'undefined' ? window : this);
