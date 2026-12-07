/* Daily Voice "Day reel": a funny 30-second stick-figure video of your day.
 * Everything happens on the phone: scenes are drawn on a canvas, music and jingles are
 * made with Web Audio, and MediaRecorder turns it into a video you can save to Photos.
 * Nothing is uploaded.
 */
(function (root) {
  'use strict';
  const W = 540, H = 960, FPS = 30;
  const TITLE = 3, END = 3.5, TARGET = 30;

  // ---------- Scene library ----------
  // Matched against each "thing done" (and its sentence). First match wins, so order matters.
  const LIB = [
    { id: 'bus', re: /\bbus\b|school|drop(ped)?( off)? the kids?|took the (kid|kids|son|daughter)/i, bg: '#ffe9a8', sfx: 'honk',
      quips: ['Kid delivered. Bus: 1, parent: 0.', 'Mission: get small human on big yellow thing. Complete.', 'The bus waits for no one. Except today. Barely.'] },
    { id: 'laundry', re: /laundry|washing machine|wash(ed)? (the )?clothes|folded|ironed/i, bg: '#cdeffd', sfx: 'boing',
      quips: ['The laundry is never done. It is only paused.', 'Where do the socks go? Nobody knows.', 'Spin cycle: machine 1, human 1.'] },
    { id: 'dishes', re: /dish/i, bg: '#d9f5e5', sfx: 'ding',
      quips: ['The plates multiply when nobody is looking.', 'Dishwasher: loaded like a game of Tetris.', 'Sparkling. For about four hours.'] },
    { id: 'clean', re: /clean|vacuum|tid(y|ied)|mop|sweep|swept|trash|garbage|declutter/i, bg: '#efe3ff', sfx: 'whoosh',
      quips: ['Dust bunnies: evicted.', 'Clean enough for surprise guests. Almost.', 'Sweeping it under the rug was considered. Rejected.'] },
    { id: 'meeting', re: /meeting|stand-?up|interview|presentation|presented|call with (the )?(team|client|boss|manager)/i, bg: '#e4e7ff', sfx: 'blah',
      quips: ['This meeting could have been an email.', 'Nodded wisely. Understood 60%.', 'Said "let\'s take this offline". Felt powerful.'] },
    { id: 'desk', re: /work|report|e-?mail|cod(e|ing)|bug|deck|spreadsheet|project|deploy|fixed|ship|submit|review|draft|design|slides|ticket/i, bg: '#dfe8f1', sfx: 'type',
      quips: ['Typing speed: legendary.', 'Ctrl+S. Ctrl+S. Ctrl+S. Just in case.', 'Productivity level: suspiciously high.'] },
    { id: 'gym', re: /gym|workout|weights|lift|yoga|push-?ups|exercise|pilates|crossfit/i, bg: '#ffd9d2', sfx: 'grunt',
      quips: ['Muscles: confused but trying.', 'Lifted things. Put them down. Repeat.', 'Tomorrow\'s soreness is today\'s problem.'] },
    { id: 'run', re: /\bran\b|\brun\b|running|jog/i, bg: '#ffe3c2', sfx: 'whoosh',
      quips: ['Running from responsibilities. Literally.', 'Fast. Ish.', 'Cardio: complete. Lungs: filing a complaint.'] },
    { id: 'walk', re: /walk|hike|hiked|stroll|dog/i, bg: '#d8f3d0', sfx: 'tweet',
      quips: ['Touching grass: confirmed.', 'Step count going up. Stress going down.', 'A walk: the original reset button.'] },
    { id: 'cook', re: /cook|dinner|lunch|breakfast|bake|baked|meal|pancake|made (the )?food/i, bg: '#ffe6cf', sfx: 'sizzle',
      quips: ['Chef mode: activated. Smoke alarm: on standby.', 'Gordon would be... mildly okay with it.', 'Made food. Ate food. Circle of life.'] },
    { id: 'couch', re: /movie|tv|netflix|relax|nap|chill|watched|video game|gaming|show/i, bg: '#e7dcff', sfx: 'crunch',
      quips: ['Couch: occupied. Do not disturb.', 'Just one more episode. (Narrator: it was not one.)', 'Recharging. Please wait.'] },
    { id: 'shop', re: /shop|grocer|bought|store|costco|target|errand|picked up/i, bg: '#d4f1f4', sfx: 'ding',
      quips: ['Came for milk. Left with 37 items.', 'Cart has one wobbly wheel. Obviously.', 'Errands: run. Wallet: lighter.'] },
    { id: 'drive', re: /drove|drive|commute|traffic|\bcar\b/i, bg: '#e6eef6', sfx: 'honk',
      quips: ['Traffic: a test of character.', 'Sang loudly at red lights.', 'Vroom vroom, responsibly.'] },
    { id: 'phone', re: /called|phone|texted|chat(ted)?|facetime/i, bg: '#fde2ec', sfx: 'ring',
      quips: ['Talked a lot. Listened some. Nailed it.', '"I\'ll be quick." Was not quick.', 'Phone battery: sacrificed for a good cause.'] },
    { id: 'read', re: /read|book|stud(y|ied)|learn|course|class|podcast/i, bg: '#f4ecd8', sfx: 'ding',
      quips: ['Brain: slightly bigger now.', 'Learned a thing. Will tell everyone.', 'Page turned. Lightbulb on.'] },
    { id: 'generic', re: /.*/, bg: '#f1effa', sfx: 'boing',
      quips: ['Did a thing. Nailed the thing.', 'Another box checked. Look at you go.', 'Small win. Victory dance mandatory.'] }
  ];
  const MOOD_SCENES = {
    low: { id: 'rain', bg: '#d6dbe4', sfx: 'wahwah', quips: ['Cloudy with a chance of meh.', 'Not every day is a banger. That\'s fine.', 'Brought an umbrella. Emotionally.'] },
    high: { id: 'sun', bg: '#fff3b0', sfx: 'tada', quips: ['Mood: main character energy.', 'Good vibes detected.', 'Peak day unlocked.'] }
  };

  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  const pick = (arr, key) => arr[hash(key) % arr.length];

  // ---------- Plan the reel ----------
  // Covers what you said from midnight until 11 PM on that day, in the phone's own time zone.
  // opts.edit: your own summary and top 3 for the day. Your top 3 wording goes on screen.
  function plan(allEntries, dayKey, I, opts) {
    opts = opts || {};
    const list = allEntries
      .filter(e => I.dateKey(new Date(e.ts)) === dayKey && new Date(e.ts).getHours() < 23)
      .sort((a, b) => a.ts.localeCompare(b.ts));
    const digest = list.length ? I.dayDigest(list, { pins: opts.pins, edit: opts.edit }) : null;
    const autoTop = digest ? digest.autoTop3 : [];
    const topKeys = new Set(autoTop.map(t => I.itemKey(t.text)));
    // Generated top item i is shown with your words for item i.
    const rename = new Map();
    if (digest && digest.edited.top3) autoTop.forEach((t, i) => { if (digest.top3[i]) rename.set(I.itemKey(t.text), digest.top3[i].text); });
    let beats = [];
    const used = new Set();
    list.forEach(e => {
      const a = I.analyze(e);
      a.items.forEach(item => {
        const scene = LIB.find(s => s.re.test(item)) || LIB[LIB.length - 1];
        const key = I.itemKey(item);
        if (used.has(key)) return;
        used.add(key);
        const shown = rename.get(key) || item;
        const sc = rename.has(key) ? (LIB.find(s => s.re.test(shown)) || scene) : scene;
        beats.push({ scene: sc, item: shown, ts: e.ts, mood: a.mood, top: topKeys.has(key), quip: pick(sc.quips, shown + dayKey) });
      });
      // No action words, but it clearly mentions a scene ("long meeting with the client").
      const sceneByText = !a.items.length && LIB.slice(0, -1).find(s => s.re.test(e.text));
      if (sceneByText) {
        const text = (e.text.split(/[.!?,]/)[0] || e.text).split(/\s+/).slice(0, 8).join(' ');
        const key = I.itemKey(text);
        if (!used.has(key)) {
          used.add(key);
          beats.push({ scene: sceneByText, item: text, ts: e.ts, mood: a.mood, top: false, quip: pick(sceneByText.quips, text + dayKey) });
        }
      } else if (!a.items.length && Math.abs(a.mood) >= 1) {
        // A strong feeling with no action becomes its own scene.
        const ms = a.mood < 0 ? MOOD_SCENES.low : MOOD_SCENES.high;
        const text = (e.text.split(/[.!?]/)[0] || e.text).split(/\s+/).slice(0, 8).join(' ');
        beats.push({ scene: ms, item: text, ts: e.ts, mood: a.mood, top: false, quip: pick(ms.quips, e.text) });
      }
    });
    // Your top 3 items that weren't in the generated list still get a scene, at the end of the day.
    if (digest && digest.edited.top3) {
      const have = new Set(beats.filter(b => b.top).map(b => I.itemKey(b.item)));
      const lastTs = list[list.length - 1].ts;
      digest.top3.forEach(t => {
        if (have.has(I.itemKey(t.text))) return;
        const sc = LIB.find(s => s.re.test(t.text)) || LIB[LIB.length - 1];
        beats.push({ scene: sc, item: t.text, ts: lastTs, mood: digest.mood.end, top: true, quip: pick(sc.quips, t.text + dayKey) });
      });
    }
    // Same scene twice in a row is dull: keep the first unless it's a top-3 item.
    beats = beats.filter((b, i) => i === 0 || b.scene.id !== beats[i - 1].scene.id || b.top);
    // Keep at most 6 scenes: the top 3 always, then fill in the rest of the day; stay in time order.
    if (beats.length > 6) {
      const keep = new Set(beats.filter(b => b.top).slice(0, 3));
      const rest = beats.filter(b => !keep.has(b));
      const step = rest.length / (6 - keep.size);
      for (let i = 0; keep.size < 6 && i < rest.length; i++) keep.add(rest[Math.floor(i * step)]);
      beats = beats.filter(b => keep.has(b));
    }
    const per = beats.length ? Math.min(6, (TARGET - TITLE - END) / beats.length) : 0;
    const avg = digest ? digest.mood.avg : 0;
    return {
      day: dayKey, beats, per, duration: TITLE + beats.length * per + END, avg,
      stars: Math.max(1, Math.min(5, Math.round(avg + 3))), entries: list.length
    };
  }

  // ---------- Drawing helpers ----------
  const INK = '#1f1d2b';
  function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function limb(c, x, y, a1, a2, len) {
    const x1 = x + Math.sin(a1) * len, y1 = y + Math.cos(a1) * len;
    const x2 = x1 + Math.sin(a1 + a2) * len, y2 = y1 + Math.cos(a1 + a2) * len;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    return [x2, y2];
  }
  // Stick figure standing with feet at (x, y). s = height. Angles in radians from straight down.
  function figure(c, x, y, s, p) {
    p = Object.assign({ la: 0.3, la2: 0, ra: -0.3, ra2: 0, ll: 0.15, ll2: 0, rl: -0.15, rl2: 0, lean: 0, face: 'smile', rot: 0, color: INK }, p);
    c.save();
    c.translate(x, y); c.rotate(p.rot); c.translate(-x, -y);
    c.strokeStyle = p.color; c.fillStyle = p.color; c.lineWidth = Math.max(3, s * 0.035); c.lineCap = 'round'; c.lineJoin = 'round';
    const seg = s * 0.24;
    const hipX = x, hipY = y - seg * 2;
    const shX = hipX + Math.sin(p.lean) * s * 0.34, shY = hipY - Math.cos(p.lean) * s * 0.34;
    limb(c, hipX, hipY, p.ll, p.ll2, seg);
    limb(c, hipX, hipY, p.rl, p.rl2, seg);
    line(c, hipX, hipY, shX, shY);
    const hands = [limb(c, shX, shY, Math.PI * 0 + p.la, p.la2, seg * 0.85), limb(c, shX, shY, p.ra, p.ra2, seg * 0.85)];
    const hr = s * 0.1;
    const hx = shX + Math.sin(p.lean) * hr * 1.3, hy = shY - Math.cos(p.lean) * hr * 1.3;
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(hx, hy, hr, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = p.color;
    const e = hr * 0.35;
    c.beginPath(); c.arc(hx - e, hy - e * 0.3, hr * 0.09, 0, 7); c.arc(hx + e, hy - e * 0.3, hr * 0.09, 0, 7); c.fill();
    c.lineWidth = Math.max(2, s * 0.018);
    c.beginPath();
    if (p.face === 'smile') c.arc(hx, hy + e * 0.2, hr * 0.45, 0.2 * Math.PI, 0.8 * Math.PI);
    else if (p.face === 'sad') c.arc(hx, hy + hr * 0.7, hr * 0.4, 1.2 * Math.PI, 1.8 * Math.PI);
    else if (p.face === 'wow') { c.arc(hx, hy + hr * 0.4, hr * 0.18, 0, 7); }
    else if (p.face === 'strain') { c.moveTo(hx - hr * 0.4, hy + hr * 0.4); c.lineTo(hx + hr * 0.4, hy + hr * 0.4); }
    else { c.moveTo(hx - hr * 0.3, hy + hr * 0.45); c.lineTo(hx + hr * 0.3, hy + hr * 0.45); }
    c.stroke();
    c.restore();
    return { head: [hx, hy, hr], hands, shoulder: [shX, shY], hip: [hipX, hipY] };
  }
  function walkPose(ph, amt) {
    const sw = Math.sin(ph) * amt;
    return { ll: sw, rl: -sw, ll2: Math.max(0, -sw) * 0.8, rl2: Math.max(0, sw) * 0.8, la: -sw * 0.9, ra: sw * 0.9, la2: -0.4, ra2: -0.4 };
  }
  function ground(c, y, color) { c.fillStyle = color || 'rgba(0,0,0,.08)'; c.fillRect(0, y, W, H - y); c.strokeStyle = INK; c.lineWidth = 3; line(c, 0, y, W, y); }
  function rrect(c, x, y, w, h, r, fill, stroke) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke !== false) { c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
  }
  function text(c, s, x, y, size, opts) {
    opts = opts || {};
    c.font = `${opts.weight || 800} ${size}px system-ui, -apple-system, sans-serif`;
    c.textAlign = opts.align || 'center'; c.textBaseline = 'middle';
    if (opts.stroke) { c.lineWidth = size / 5; c.strokeStyle = opts.stroke; c.strokeText(s, x, y); }
    c.fillStyle = opts.color || INK; c.fillText(s, x, y);
  }
  function wrap(c, s, maxW, size, weight) {
    c.font = `${weight || 700} ${size}px system-ui, -apple-system, sans-serif`;
    const words = s.split(/\s+/); const lines = []; let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  function stars(c, x, y, n, t) {
    for (let i = 0; i < n; i++) {
      const a = t * 4 + i * (Math.PI * 2 / n);
      text(c, '✦', x + Math.cos(a) * 40, y + Math.sin(a) * 14, 22, { color: '#f5b400' });
    }
  }
  function speed(c, x, y, n) { c.strokeStyle = INK; c.lineWidth = 3; for (let i = 0; i < n; i++) line(c, x, y + i * 18, x + 50 + i * 10, y + i * 18); }
  const ease = (p) => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // ---------- Scenes ----------
  // Each draws one frame. p = 0..1 through the scene, t = seconds into it. Ground line at GY.
  const GY = 700;
  const SCENES = {
    bus(c, p, t) {
      ground(c, GY, '#e8dcc0');
      // bus stop sign
      c.strokeStyle = INK; c.lineWidth = 4; line(c, 90, GY, 90, GY - 230);
      rrect(c, 55, GY - 280, 70, 54, 8, '#4f8cff'); text(c, 'BUS', 90, GY - 253, 22, { color: '#fff' });
      const busX = p < 0.3 ? W + 20 - ease(p / 0.3) * (W - 120) : p < 0.62 ? 140 : 140 - ease((p - 0.62) / 0.38) * 900;
      const kidIn = p > 0.45;
      if (!kidIn) {
        const hop = p > 0.32 ? Math.abs(Math.sin(t * 12)) * 30 : 0;
        const kx = 230 + clamp01((p - 0.32) / 0.13) * 60;
        figure(c, kx, GY - hop, 120, Object.assign(walkPose(t * 10, p > 0.32 ? 0.5 : 0.1), { face: 'smile' }));
      }
      // the bus
      c.save(); c.translate(busX, 0);
      if (p > 0.62) speed(c, 380, GY - 200, 5);
      rrect(c, 0, GY - 250, 360, 200, 22, '#ffc700');
      for (let i = 0; i < 4; i++) rrect(c, 20 + i * 80, GY - 225, 60, 60, 8, '#bfe6ff');
      if (kidIn) { c.save(); c.beginPath(); c.rect(100, GY - 225, 60, 60); c.clip(); figure(c, 130, GY - 140, 110, { face: 'smile', la: 2.6, ra: -2.6 }); c.restore(); }
      text(c, 'SCHOOL BUS', 180, GY - 125, 26);
      c.fillStyle = INK; [70, 290].forEach(wx => { c.beginPath(); c.arc(wx, GY - 50, 32, 0, 7); c.fill(); });
      c.restore();
      // parent: waves, then fist pumps
      const wave = p > 0.62 ? -2.6 + Math.sin(t * 14) * 0.35 : -0.5;
      const jump = p > 0.8 ? Math.abs(Math.sin(t * 9)) * 40 : 0;
      figure(c, 420, GY - jump, 190, { ra: wave, ra2: -0.3, la: 0.3, face: p > 0.8 ? 'wow' : 'smile' });
      if (p > 0.8) stars(c, 420, GY - 260 - jump, 5, t);
    },
    laundry(c, p, t) {
      ground(c, GY, '#d4e4ee');
      const shake = p > 0.4 ? Math.sin(t * 50) * 6 : 0;
      c.save(); c.translate(shake, 0);
      rrect(c, 70, GY - 260, 220, 260, 18, '#ffffff');
      c.fillStyle = '#9fd3ff'; c.beginPath(); c.arc(180, GY - 120, 80, 0, 7); c.fill(); c.stroke();
      const spin = t * (p > 0.4 ? 22 : 8);
      ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff'].forEach((col, i) => {
        const a = spin + i * Math.PI / 2;
        c.fillStyle = col; c.beginPath(); c.arc(180 + Math.cos(a) * 40, GY - 120 + Math.sin(a) * 40, 18, 0, 7); c.fill();
      });
      c.restore();
      // a sock escapes
      if (p > 0.55) { const q = (p - 0.55) / 0.45; text(c, '🧦', 180 + q * 200, GY - 220 - Math.sin(q * Math.PI) * 300, 54); }
      const dizzy = p > 0.6;
      figure(c, 400, GY, 190, { rot: dizzy ? Math.sin(t * 6) * 0.25 : 0, la: dizzy ? 1.8 : 0.4, ra: dizzy ? -1.8 : -0.4, face: dizzy ? 'wow' : 'meh' });
      if (dizzy) for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; text(c, '★', 400 + Math.cos(a) * 45, GY - 215 + Math.sin(a) * 12, 24, { color: '#f5b400' }); }
    },
    dishes(c, p, t) {
      ground(c, GY, '#cfe9d9');
      const scrub = Math.sin(t * 18) * 0.35;
      figure(c, 370, GY, 270, { la: -1.5 + scrub, la2: -0.4, ra: -1.2 - scrub, ra2: -0.5, face: p > 0.8 ? 'smile' : 'strain' });
      rrect(c, 40, GY - 150, 460, 150, 10, '#ffffff');
      const n = 2 + Math.floor(p * 9);
      const wob = Math.sin(t * 7) * (0.02 + p * 0.05);
      c.save(); c.translate(170, GY - 150); c.rotate(wob);
      for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? '#e8f4ff' : '#fff'; c.beginPath(); c.ellipse(0, -i * 22 - 10, 70, 12, 0, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
      c.restore();
      for (let i = 0; i < 6; i++) { const q = (t * 0.8 + i / 6) % 1; c.strokeStyle = '#7cc4ff'; c.lineWidth = 3; c.beginPath(); c.arc(280 + Math.sin(i * 7) * 50, GY - 180 - q * 160, 6 + i % 3 * 4, 0, 7); c.stroke(); }
      if (p > 0.8) stars(c, 170, GY - 400, 6, t);
    },
    clean(c, p, t) {
      ground(c, GY, '#e5d8f5');
      const x = 120 + ease(p) * 260;
      const sw = Math.sin(t * 12) * 0.4;
      const f = figure(c, x, GY, 190, { la: 0.9 + sw, ra: 0.6 + sw, la2: 0.2, face: 'smile' });
      c.strokeStyle = '#8a5a2b'; c.lineWidth = 7; line(c, f.hands[0][0], f.hands[0][1], f.hands[0][0] + 60 + sw * 40, GY - 10);
      c.fillStyle = '#d9a441'; c.fillRect(f.hands[0][0] + 40 + sw * 40, GY - 24, 50, 24);
      for (let i = 0; i < 5; i++) { const q = (t * 1.5 + i / 5) % 1; c.fillStyle = `rgba(120,110,100,${0.5 * (1 - q)})`; c.beginPath(); c.arc(x + 110 + i * 15, GY - 20 - q * 90, 12 + q * 20, 0, 7); c.fill(); }
      if (p > 0.75) stars(c, 120, GY - 60, 4, t);
    },
    meeting(c, p, t) {
      ground(c, GY, '#d6dbf7');
      rrect(c, 110, GY - 140, 320, 26, 8, '#b98b5e');
      c.strokeStyle = INK; line(c, 140, GY - 114, 140, GY); line(c, 400, GY - 114, 400, GY);
      figure(c, 110, GY, 170, { face: 'smile', ra: -1.2 + Math.sin(t * 5) * 0.5 });
      figure(c, 430, GY, 170, { face: 'smile', la: 1.2 + Math.sin(t * 4) * 0.5 });
      const nod = p > 0.45 && p < 0.8;
      figure(c, 270, GY, 170, { lean: nod ? 0.45 : 0, face: nod ? 'meh' : 'wow', la: 0.2, ra: -0.2 });
      const bubble = (x, y, s) => { rrect(c, x - 75, y - 34, 150, 60, 20, '#fff'); text(c, s, x, y - 4, 26); };
      const k = Math.floor(t * 2.5) % 3;
      if (k === 0) bubble(120, GY - 300, 'blah blah');
      if (k === 1) bubble(420, GY - 300, 'synergy!');
      if (k === 2) bubble(140, GY - 330, 'circle back');
      if (nod) text(c, 'Z z z', 340, GY - 330 - (t % 1) * 30, 34, { color: '#5b4fc7' });
      if (p >= 0.8) text(c, '!!', 270, GY - 330, 54, { color: '#d63a4a' });
    },
    desk(c, p, t) {
      ground(c, GY, '#cfdbe8');
      rrect(c, 120, GY - 190, 330, 24, 6, '#b98b5e');
      c.strokeStyle = INK; line(c, 150, GY - 166, 150, GY); line(c, 420, GY - 166, 420, GY);
      rrect(c, 250, GY - 300, 150, 100, 10, '#2b2a3a'); rrect(c, 235, GY - 205, 180, 15, 4, '#55536b');
      c.fillStyle = '#7cf0a8'; for (let i = 0; i < 4; i++) c.fillRect(265, GY - 285 + i * 18, ((t * 90 + i * 37) % 110), 7);
      const type = Math.sin(t * 40) * 0.25;
      rrect(c, 120, GY - 125, 90, 16, 4, '#6b6880'); c.strokeStyle = INK; line(c, 165, GY - 109, 165, GY); line(c, 125, GY - 125, 125, GY - 230);
      figure(c, 170, GY - 125 + 2 * 0.24 * 190, 190, { lean: 0.3, ra: 1.3 + type, ra2: 0.5, la: 1.6 - type, la2: 0.3, face: p > 0.85 ? 'smile' : 'strain', ll: 1.5, ll2: -1.5, rl: 1.4, rl2: -1.4 });
      // papers fly
      for (let i = 0; i < 5; i++) {
        const q = (t * 0.7 + i / 5) % 1;
        c.save(); c.translate(330 + Math.sin(i * 3 + q * 5) * 120, GY - 320 - q * 300); c.rotate(q * 6 + i);
        rrect(c, -20, -26, 40, 52, 3, '#fff'); c.restore();
      }
      // steam from head
      for (let i = 0; i < 3; i++) { const q = (t * 1.2 + i / 3) % 1; c.strokeStyle = `rgba(80,80,90,${1 - q})`; c.lineWidth = 4; c.beginPath(); c.arc(215 + Math.sin(q * 9) * 10, GY - 330 - q * 70, 10, 0, 7); c.stroke(); }
      if (p > 0.85) { rrect(c, 300, GY - 460, 180, 70, 16, '#7cf0a8'); text(c, 'SENT ✓', 390, GY - 425, 34); }
    },
    walk(c, p, t, run) {
      // scrolling scenery
      ground(c, GY, run ? '#f2d3a6' : '#bfe5b0');
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(440, 150, 50, 0, 7); c.fill();
      const off = (t * (run ? 420 : 160)) % 260;
      for (let i = -1; i < 4; i++) {
        const x = i * 260 - off + 60;
        c.fillStyle = '#7b5230'; c.fillRect(x - 8, GY - 120, 16, 120);
        c.fillStyle = '#3fae5a'; c.beginPath(); c.arc(x, GY - 160, 60, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
      }
      const bob = Math.abs(Math.sin(t * (run ? 14 : 7))) * (run ? 18 : 6);
      figure(c, 250, GY - bob, 200, Object.assign(walkPose(t * (run ? 14 : 7), run ? 0.9 : 0.5), { lean: run ? 0.25 : 0.05, face: 'smile' }));
      if (run) for (let i = 0; i < 3; i++) { const q = (t * 2 + i / 3) % 1; text(c, '💧', 290 + q * 50, GY - 360 + q * 80, 22); }
      else { const q = (t * 0.5) % 1; text(c, '🐦', W - q * (W + 60), 260 + Math.sin(t * 6) * 20, 40); }
    },
    run(c, p, t) { SCENES.walk(c, p, t, true); },
    gym(c, p, t) {
      ground(c, GY, '#f0c4bb');
      const up = (Math.sin(t * 5) + 1) / 2;
      const top = p > 0.8;
      const lift = top ? 1 : up;
      const f = figure(c, 270, GY, 210, { la: Math.PI - 0.3 - (1 - lift) * 1.6, ra: -(Math.PI - 0.3) + (1 - lift) * 1.6, la2: (1 - lift) * 1.2, ra2: -(1 - lift) * 1.2, ll: 0.35, rl: -0.35, face: top ? 'wow' : 'strain' });
      const by = Math.min(f.hands[0][1], f.hands[1][1]);
      c.strokeStyle = INK; c.lineWidth = 8; line(c, 110, by, 430, by);
      c.fillStyle = INK; rrect(c, 90, by - 50, 30, 100, 6, INK); rrect(c, 420, by - 50, 30, 100, 6, INK);
      if (!top) for (let i = 0; i < 2; i++) text(c, '💦', 200 + i * 140, GY - 290 + Math.sin(t * 9 + i) * 8, 26);
      if (top) { stars(c, 270, by - 70, 6, t); text(c, '💪', 270, by - 130, 60); }
    },
    cook(c, p, t) {
      ground(c, GY, '#f2d7bf');
      const flips = 3, q = (p * flips) % 1, n = Math.floor(p * flips);
      const last = n === flips - 1;
      const f = figure(c, 360, GY, 260, { la: -1.6, la2: -0.3, ra: 0.4, face: last && q > 0.6 ? 'wow' : 'smile' });
      rrect(c, 40, GY - 150, 460, 150, 10, '#ffffff');
      c.fillStyle = '#444'; c.fillRect(110, GY - 162, 150, 12);
      // pan in left hand
      const px = f.hands[0][0] - 90, py = f.hands[0][1];
      c.fillStyle = '#333'; c.beginPath(); c.ellipse(px, py, 60, 14, 0, 0, 7); c.fill(); c.strokeStyle = '#333'; c.lineWidth = 8; line(c, px + 55, py, f.hands[0][0], f.hands[0][1]);
      // pancake arcs; on the last flip it lands on the head
      let cx = px, cy = py - 16 - Math.sin(q * Math.PI) * 300;
      if (last && q > 0.5) { cx = px + (f.head[0] - px) * ((q - 0.5) / 0.5); cy = Math.min(cy, f.head[1] - f.head[2] - 8 + (1 - (q - 0.5) / 0.5) * -200); if (q > 0.85) { cx = f.head[0]; cy = f.head[1] - f.head[2] - 6; } }
      c.save(); c.translate(cx, cy); c.rotate(last && q > 0.85 ? 0 : q * Math.PI * 4);
      c.fillStyle = '#e8b04f'; c.beginPath(); c.ellipse(0, 0, 46, 12, 0, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); c.restore();
      for (let i = 0; i < 3; i++) { const s = (t * 1.3 + i / 3) % 1; c.strokeStyle = `rgba(120,120,120,${1 - s})`; c.lineWidth = 3; c.beginPath(); c.arc(200 + i * 30, GY - 190 - s * 80, 8, 0, 7); c.stroke(); }
    },
    couch(c, p, t) {
      ground(c, GY, '#d9ccf2');
      rrect(c, 360, GY - 330, 150, 110, 10, '#2b2a3a');
      c.fillStyle = `rgba(140,220,255,${0.6 + Math.sin(t * 9) * 0.3})`; c.fillRect(372, GY - 318, 126, 86);
      c.strokeStyle = INK; line(c, 435, GY - 220, 435, GY);
      rrect(c, 40, GY - 270, 280, 120, 26, '#ff7590');
      rrect(c, 40, GY - 170, 280, 110, 26, '#ff8fa3'); rrect(c, 40, GY - 220, 50, 160, 20, '#ff8fa3'); rrect(c, 270, GY - 220, 50, 160, 20, '#ff8fa3');
      const munch = Math.sin(t * 8);
      const f = figure(c, 150, GY - 170 + 2 * 0.24 * 180, 180, { lean: -0.15, ll: 1.5, ll2: -1.5, rl: 1.4, rl2: -1.4, la: 2.4 + munch * 0.4, la2: 1.0, ra: 0.9, ra2: -0.4, face: 'smile' });
      rrect(c, f.hands[1][0] - 22, f.hands[1][1] - 20, 44, 46, 6, '#ff5252');
      for (let i = 0; i < 4; i++) { const q = (t * 1.4 + i / 4) % 1; text(c, '🍿', f.hands[1][0] + (f.head[0] - f.hands[1][0]) * q, f.hands[1][1] - 30 - Math.sin(q * Math.PI) * 90, 22); }
      if (p > 0.6) text(c, 'just one more episode…', 270, 200, 30, { color: '#5b4fc7' });
    },
    shop(c, p, t) {
      ground(c, GY, '#c4e7eb');
      const x = 60 + ease(p) * 260;
      const f = figure(c, x, GY, 190, Object.assign(walkPose(t * 8, 0.45), { la: -1.4, ra: -1.2, la2: 0, ra2: 0, lean: 0.15, face: 'smile' }));
      const cx = f.hands[0][0] + 10;
      c.strokeStyle = INK; c.lineWidth = 4; rrect(c, cx, GY - 150, 150, 90, 6, 'rgba(255,255,255,.7)');
      c.fillStyle = INK; c.beginPath(); c.arc(cx + 30, GY - 20, 14, 0, 7); c.arc(cx + 125 + Math.sin(t * 30) * 4, GY - 20, 14, 0, 7); c.fill();
      const items = ['🥛', '🍞', '🍌', '🧀', '🍫', '🧻', '🍪'];
      const n = Math.floor(p * items.length);
      for (let i = 0; i < n; i++) text(c, items[i], cx + 25 + (i % 4) * 32, GY - 125 - Math.floor(i / 4) * 30 + Math.abs(Math.sin(t * 6 + i)) * -6, 32);
      if (p > 0.8) text(c, 'only came for milk', cx + 75, GY - 260, 26, { color: '#5b4fc7' });
    },
    drive(c, p, t) {
      ground(c, GY, '#777');
      c.fillStyle = '#fff'; const off = (t * 500) % 120; for (let x = -off; x < W; x += 120) c.fillRect(x, GY + 60, 60, 10);
      const bounce = Math.abs(Math.sin(t * 10)) * 5;
      c.save(); c.translate(130, -bounce);
      rrect(c, 0, GY - 150, 300, 110, 24, '#4f8cff'); rrect(c, 60, GY - 220, 170, 80, 20, '#bfe6ff');
      c.save(); c.beginPath(); c.rect(60, GY - 220, 170, 80); c.clip(); figure(c, 150, GY - 55, 130, { ra: -2.2 + Math.sin(t * 6) * 0.4, face: 'smile' }); c.restore();
      c.fillStyle = INK; [60, 240].forEach(wx => { c.beginPath(); c.arc(wx, GY - 40, 30, 0, 7); c.fill(); });
      c.restore();
      speed(c, 30, GY - 140, 4);
      if (Math.floor(t * 2) % 2) text(c, '♪ ♫', 300, GY - 300, 44, { color: '#5b4fc7' });
    },
    phone(c, p, t) {
      ground(c, GY, '#f6cfdc');
      c.strokeStyle = INK; c.lineWidth = 3; line(c, W / 2, 120, W / 2, GY);
      const f1 = figure(c, 140, GY, 180, { ra: -2.6, ra2: -0.9, face: Math.floor(t * 3) % 2 ? 'wow' : 'smile' });
      rrect(c, f1.hands[1][0] - 10, f1.hands[1][1] - 30, 22, 44, 5, '#333');
      const f2 = figure(c, 400, GY, 180, { la: 2.6, la2: 0.9, face: 'smile' });
      rrect(c, f2.hands[0][0] - 12, f2.hands[0][1] - 30, 22, 44, 5, '#333');
      for (let i = 0; i < 3; i++) { const q = (t * 1.5 + i / 3) % 1; c.strokeStyle = `rgba(91,79,199,${1 - q})`; c.lineWidth = 4; c.beginPath(); c.arc(170, GY - 290, 20 + q * 60, -0.6, 0.6); c.stroke(); }
      text(c, 'yap yap', 140, GY - 400, 30, { color: '#5b4fc7' });
      if (p > 0.5) text(c, 'mhm', 400, GY - 400, 30, { color: '#5b4fc7' });
    },
    read(c, p, t) {
      ground(c, GY, '#e7dcc0');
      const f = figure(c, 240, GY, 200, { la: 1.1, la2: 0.9, ra: 1.3, ra2: 0.5, face: p > 0.6 ? 'wow' : 'meh' });
      c.save(); c.translate(f.hands[0][0] + 10, f.hands[0][1] - 20); c.rotate(-0.25 + Math.sin(t * 2) * 0.05);
      rrect(c, -10, -45, 90, 64, 4, '#ff7a59'); c.strokeStyle = INK; line(c, 35, -45, 35, 19); c.restore();
      if (p > 0.6) { const s = 1 + Math.sin(t * 10) * 0.08; c.save(); c.translate(260, GY - 330); c.scale(s, s); text(c, '💡', 0, 0, 70); c.restore(); }
      else text(c, '?', 300, GY - 330, 50, { color: '#5b4fc7' });
    },
    generic(c, p, t) {
      ground(c, GY, '#ded9f3');
      const d = Math.sin(t * 8);
      figure(c, 270, GY - Math.abs(d) * 30, 210, { la: 2.4 + d * 0.5, ra: -2.4 + d * 0.5, ll: 0.3 + d * 0.3, rl: -0.3 + d * 0.3, lean: d * 0.15, face: 'smile' });
      for (let i = 0; i < 14; i++) { const q = (t * 0.6 + i / 14) % 1; c.fillStyle = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#b388ff'][i % 5]; c.fillRect(40 + (i * 37) % (W - 80), 60 + q * 560, 12, 18); }
    },
    rain(c, p, t) {
      ground(c, GY, '#c7cdd8');
      const brolly = p > 0.6;
      figure(c, 270, GY, 200, { lean: brolly ? 0 : 0.25, la: 0.1, ra: brolly ? -2.3 : -0.1, ra2: brolly ? -0.6 : 0, face: brolly ? 'meh' : 'sad' });
      c.fillStyle = '#8b93a5'; [[220, 300], [270, 280], [320, 300]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 50, 0, 7); c.fill(); });
      c.strokeStyle = '#5c8fd6'; c.lineWidth = 3;
      for (let i = 0; i < 12; i++) { const q = (t * 2 + i / 12) % 1; const x = 190 + (i * 23) % 170, y = 330 + q * 250; if (!(brolly && y > 430)) line(c, x, y, x - 4, y + 18); }
      if (brolly) { c.fillStyle = '#ff5c8a'; c.beginPath(); c.arc(300, GY - 330, 110, Math.PI, 0); c.fill(); c.strokeStyle = INK; c.stroke(); line(c, 300, GY - 330, 300, GY - 230); }
    },
    sun(c, p, t) {
      ground(c, GY, '#ffe680');
      c.fillStyle = '#ffb703'; c.beginPath(); c.arc(270, 250, 80, 0, 7); c.fill();
      c.strokeStyle = '#ffb703'; c.lineWidth = 8; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + t; line(c, 270 + Math.cos(a) * 100, 250 + Math.sin(a) * 100, 270 + Math.cos(a) * 135, 250 + Math.sin(a) * 135); }
      text(c, '😎', 270, 255, 80);
      const j = Math.abs(Math.sin(t * 6)) * 80;
      figure(c, 270, GY - j, 210, { la: 2.6, ra: -2.6, ll: 0.5, rl: -0.5, face: 'smile' });
      stars(c, 270, GY - 260 - j, 6, t);
    }
  };

  function fmtTime(iso) { return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }

  function captions(c, beat, p, plan) {
    const a = Math.min(1, p * 6, (1 - p) * 8);
    c.globalAlpha = Math.max(0, a);
    // quip at the top
    const ql = wrap(c, beat.quip, W - 80, 34, 800);
    rrect(c, 24, 40, W - 48, 40 + ql.length * 42, 22, 'rgba(255,255,255,.92)');
    ql.forEach((l, i) => text(c, l, W / 2, 80 + i * 42, 34, { weight: 800 }));
    // what you said at the bottom
    rrect(c, 24, H - 210, W - 48, 160, 22, INK, false);
    const when = plan && plan.week ? new Date(beat.ts).toLocaleDateString(undefined, plan.kind === 'month' || plan.kind === 'year' ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'long' }) + ', ' + fmtTime(beat.ts) : fmtTime(beat.ts);
    text(c, when, 52, H - 175, 24, { align: 'left', color: '#b7afff' });
    wrap(c, beat.item, W - 100, 32, 700).slice(0, 2).forEach((l, i) => text(c, l, 52, H - 128 + i * 40, 32, { align: 'left', color: '#fff', weight: 700 }));
    c.globalAlpha = 1;
  }

  function drawFrame(c, plan, time) {
    c.save();
    if (time < TITLE) {
      const p = time / TITLE;
      c.fillStyle = '#5b4fc7'; c.fillRect(0, 0, W, H);
      const d = new Date(plan.day + 'T12:00:00');
      const zoom = 1 + Math.max(0, 0.3 - p) * 2;
      c.save(); c.translate(W / 2, 260); c.scale(zoom, zoom); const ttl = plan.title || (plan.week ? 'THIS WEEK' : 'TODAY'); text(c, ttl, 0, 0, plan.week ? (ttl.length > 9 ? 64 : 84) : 110, { color: '#fff' }); c.restore();
      text(c, plan.subtitle || d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), W / 2, 360, 34, { color: '#ffe680' });
      figure(c, W / 2, 780, 260, { ra: -2.6 + Math.sin(time * 10) * 0.4, face: 'smile', color: '#fff' });
      text(c, 'starring: you', W / 2, 860, 36, { color: '#fff' });
      text(c, '(stick edition)', W / 2, 905, 26, { color: '#d7d2ff', weight: 600 });
    } else if (time < TITLE + plan.beats.length * plan.per) {
      const i = Math.floor((time - TITLE) / plan.per);
      const beat = plan.beats[i];
      const t = time - TITLE - i * plan.per;
      const p = t / plan.per;
      c.fillStyle = beat.scene.bg; c.fillRect(0, 0, W, H);
      (SCENES[beat.scene.id] || SCENES.generic)(c, p, t);
      captions(c, beat, p, plan);
      // scene number
      text(c, `${i + 1}/${plan.beats.length}`, W - 50, H - 25, 20, { color: '#9a97b0', weight: 700 });
    } else {
      const t = time - TITLE - plan.beats.length * plan.per;
      c.fillStyle = '#1f1d2b'; c.fillRect(0, 0, W, H);
      text(c, 'Final score', W / 2, 200, 56, { color: '#fff' });
      const shown = Math.min(plan.stars, Math.floor(t * 4));
      text(c, '★'.repeat(shown) + '☆'.repeat(5 - shown), W / 2, 300, 70, { color: '#ffd23f' });
      const unit = plan.kind === 'year' ? 'year' : plan.kind === 'month' ? 'month' : plan.week ? 'week' : 'day';
      const verdict = ['Survived. That counts.', 'A solid "meh". Respect.', `Pretty decent ${unit}!`, `Great ${unit}. Frame it.`, 'Legendary. Do it again.'][plan.stars - 1];
      text(c, verdict, W / 2, 390, 36, { color: '#fff' });
      text(c, `${plan.beats.length} scene${plan.beats.length === 1 ? '' : 's'} · ${plan.entries} update${plan.entries === 1 ? '' : 's'}`, W / 2, 440, 26, { color: '#b7afff', weight: 600 });
      const bow = Math.min(1, t * 1.5);
      figure(c, W / 2, 800, 260, { lean: Math.sin(bow * Math.PI) * 0.8, la: 0.6, ra: -0.6, face: 'smile', color: '#fff' });
      if (t > 1.2) text(c, plan.week ? 'Here\'s to the next one!' : 'Same time tomorrow?', W / 2, 880, 34, { color: '#ffe680' });
      text(c, 'Daily Voice', W / 2, 930, 22, { color: '#77748f', weight: 600 });
    }
    c.restore();
  }

  // ---------- Sound: a bouncy loop plus a jingle per scene ----------
  function makeAudio(plan) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ac = new AC();
    const master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
    const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function tone(t, f, dur, type, vol, f2) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    }
    function hiss(t, dur, vol, freq) {
      const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
      s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq || 2000;
      g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur);
    }
    const SFX = {
      honk: (t) => { tone(t, 330, 0.18, 'sawtooth', 0.18); tone(t + 0.25, 330, 0.3, 'sawtooth', 0.18); },
      boing: (t) => tone(t, 180, 0.5, 'sine', 0.35, 720),
      ding: (t) => { tone(t, 1320, 0.6, 'sine', 0.25); tone(t + 0.12, 1760, 0.7, 'sine', 0.2); },
      whoosh: (t) => hiss(t, 0.6, 0.35, 900),
      blah: (t) => { for (let i = 0; i < 6; i++) tone(t + i * 0.13, 220 + (i % 3) * 60, 0.1, 'triangle', 0.15); },
      type: (t) => { for (let i = 0; i < 14; i++) hiss(t + i * 0.07, 0.03, 0.25, 4000); },
      grunt: (t) => tone(t, 120, 0.4, 'sawtooth', 0.2, 90),
      tweet: (t) => { tone(t, 2400, 0.12, 'sine', 0.15, 3200); tone(t + 0.18, 2600, 0.12, 'sine', 0.15, 3400); },
      sizzle: (t) => hiss(t, 1.2, 0.18, 6000),
      crunch: (t) => { for (let i = 0; i < 4; i++) hiss(t + i * 0.15, 0.06, 0.3, 1500); },
      ring: (t) => { for (let i = 0; i < 6; i++) tone(t + i * 0.08, i % 2 ? 1300 : 1600, 0.07, 'square', 0.08); },
      wahwah: (t) => [392, 370, 349, 330].forEach((f, i) => tone(t + i * 0.35, f, i === 3 ? 0.9 : 0.32, 'sawtooth', 0.14, i === 3 ? 300 : f)),
      tada: (t) => { tone(t, 523, 0.15, 'square', 0.15); tone(t + 0.15, 784, 0.5, 'square', 0.15); tone(t + 0.15, 659, 0.5, 'square', 0.12); }
    };

    function schedule(t0) {
      // Bouncy I-V-vi-IV loop at 128 bpm, quieter on a rough day.
      const beat = 60 / 128;
      const roots = [261.63, 196.0, 220.0, 174.61];
      const arps = [[0, 4, 7, 12], [0, 4, 7, 11], [0, 3, 7, 12], [0, 4, 7, 9]];
      const total = plan.duration;
      const vol = plan.avg < -0.5 ? 0.05 : 0.08;
      for (let b = 0; b * beat < total - 0.3; b++) {
        const t = t0 + b * beat;
        const bar = Math.floor(b / 4) % 4;
        tone(t, roots[bar] / 2, beat * 0.9, 'triangle', 0.22);
        const st = arps[bar][(b * 2) % 4], st2 = arps[bar][(b * 2 + 1) % 4];
        tone(t, roots[bar] * Math.pow(2, st / 12), beat * 0.45, 'square', vol);
        tone(t + beat / 2, roots[bar] * Math.pow(2, st2 / 12), beat * 0.45, 'square', vol);
        if (b % 2 === 1) hiss(t, 0.05, 0.12, 8000);
      }
      // Jingles
      SFX.tada(t0 + 0.4);
      plan.beats.forEach((bt, i) => {
        const s = t0 + TITLE + i * plan.per;
        tone(s, 880, 0.08, 'square', 0.1); // scene "blip"
        (SFX[bt.scene.sfx] || SFX.boing)(s + plan.per * 0.35);
      });
      const end = t0 + TITLE + plan.beats.length * plan.per;
      for (let i = 0; i < 10; i++) hiss(end + i * 0.06, 0.05, 0.25, 300);
      SFX[plan.stars >= 3 ? 'tada' : 'wahwah'](end + 1.4);
    }
    return { ac, master, schedule };
  }

  // ---------- Player ----------
  function pickMime() {
    if (!window.MediaRecorder) return null;
    const opts = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    return opts.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || null;
  }

  function player(canvas, plan) {
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d');
    let raf = 0, audio = null, stopped = false, rec = null;
    drawFrame(c, plan, 0.9);

    function stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      // Closing mid-recording: end the recorder too, so it doesn't keep running in the background.
      if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch (e) { /* already stopped */ } }
      if (audio) { try { audio.ac.close(); } catch (e) { /* already closed */ } audio = null; }
    }

    // Plays from the start. With record: true, resolves with { blob, type } when it ends.
    function play(opts) {
      opts = opts || {};
      stop(); stopped = false;
      audio = makeAudio(plan);
      rec = null;
      let chunks = [], mime = null;
      let done;
      const finished = new Promise(r => { done = r; });
      const startAt = () => (audio ? audio.ac.currentTime : performance.now() / 1000);
      let t0;
      const begin = () => {
        t0 = startAt() + 0.15;
        if (audio) audio.schedule(t0);
        if (opts.record) {
          mime = pickMime();
          if (!mime || !canvas.captureStream) { done({ error: 'This browser can\'t record video.' }); return; }
          const stream = canvas.captureStream(FPS);
          if (audio && audio.ac.createMediaStreamDestination) {
            const dest = audio.ac.createMediaStreamDestination();
            audio.master.connect(dest);
            dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
          }
          rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
          rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = () => done({ blob: new Blob(chunks, { type: mime.split(';')[0] }), type: mime.split(';')[0] });
          rec.start(500);
        }
        const tick = () => {
          if (stopped) { if (rec && rec.state !== 'inactive') rec.stop(); else done({ stopped: true }); return; }
          const time = Math.max(0, startAt() - t0);
          drawFrame(c, plan, Math.min(time, plan.duration - 0.01));
          if (opts.onProgress) opts.onProgress(Math.min(1, time / plan.duration));
          if (time >= plan.duration) {
            if (rec && rec.state !== 'inactive') rec.stop(); else done({ ended: true });
            setTimeout(() => { if (audio) { try { audio.ac.close(); } catch (e) { /* ok */ } audio = null; } }, 300);
            return;
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      };
      if (audio && audio.ac.state === 'suspended') audio.ac.resume().then(begin, begin); else begin();
      return finished;
    }
    return { play, stop, drawAt: (time) => drawFrame(c, plan, time) };
  }

  // A week, month or year as one video: the best scene from each day.
  // Week: every day, about 45 s. Month: up to 10 days, about 50 s. Year: the best day of each month, about 60 s.
  function planPeriod(allEntries, startKey, endKey, I, opts) {
    opts = opts || {};
    const kind = opts.kind || 'week';
    let picks = [];
    let moodSum = 0, moodDays = 0, entriesN = 0;
    for (let k = startKey; k <= endKey; k = I.addDays(k, 1)) {
      const p = plan(allEntries, k, I, { pins: (opts.pins || {})[k], edit: (opts.edits || {})[k] });
      if (!p.entries) continue;
      entriesN += p.entries; moodSum += p.avg; moodDays++;
      const best = p.beats.find(b => b.top) || p.beats[0];
      if (best) picks.push({ beat: best, day: k, weight: p.entries + Math.abs(p.avg) * 2 + (p.avg > 0 ? 1 : 0) });
    }
    const cap = kind === 'year' ? 12 : kind === 'month' ? 10 : 7;
    if (kind === 'year') {
      const byMonth = new Map();
      picks.forEach(x => { const m = x.day.slice(0, 7); const b = byMonth.get(m); if (!b || x.weight > b.weight) byMonth.set(m, x); });
      picks = [...byMonth.values()];
    }
    if (picks.length > cap) {
      const keep = new Set(picks.slice().sort((a, b) => b.weight - a.weight).slice(0, cap));
      picks = picks.filter(x => keep.has(x));
    }
    const beats = picks.map(x => x.beat);
    const LEN = kind === 'year' ? 60 : kind === 'month' ? 50 : 45;
    const per = beats.length ? Math.min(6, (LEN - TITLE - END) / beats.length) : 0;
    const avg = moodDays ? moodSum / moodDays : 0;
    const d0 = new Date(startKey + 'T12:00:00');
    const f = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const title = kind === 'year' ? String(d0.getFullYear()) : kind === 'month' ? d0.toLocaleDateString(undefined, { month: 'long' }).toUpperCase() : 'THIS WEEK';
    const subtitle = kind === 'year' ? `${moodDays} days in your words` : kind === 'month' ? `${d0.getFullYear()}, ${moodDays} days` : `${f(startKey)} to ${f(endKey)}`;
    return { day: startKey, week: true, kind, title, subtitle, beats, per,
      duration: TITLE + beats.length * per + END, avg, stars: Math.max(1, Math.min(5, Math.round(avg + 3))), entries: entriesN };
  }
  function planWeek(allEntries, startKey, endKey, I, opts) {
    return planPeriod(allEntries, startKey, endKey, I, Object.assign({}, opts, { kind: 'week' }));
  }

  const api = { planPeriod, planWeek, plan, player, drawFrame, LIB, W, H, canRecord: () => !!pickMime() && !!HTMLCanvasElement.prototype.captureStream };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Reel = api;
})(typeof window !== 'undefined' ? window : this);
