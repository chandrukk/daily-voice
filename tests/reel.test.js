// Unit tests for the day video plan. Run with: node --test tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../insights.js');
const Reel = require('../reel.js');

const day = '2026-11-30';
const at = (h, m) => new Date(2026, 10, 30, h, m).toISOString();
const mk = (list) => list.map(([h, m, text], i) => ({ id: 'r' + i, ts: at(h, m), text }));

test('scenes match what you did, in time order', () => {
  const p = Reel.plan(mk([
    [7, 40, 'Took the kid to the bus stop'],
    [12, 0, 'Did the laundry'],
    [18, 0, 'Went to the gym'],
    [20, 0, 'Cooked dinner']
  ]), day, I);
  assert.deepEqual(p.beats.map(b => b.scene.id), ['bus', 'laundry', 'gym', 'cook']);
  assert.ok(p.beats.every(b => b.quip && b.item));
});

test('covers midnight until 11 PM only', () => {
  const p = Reel.plan(mk([[0, 5, 'Read a book'], [22, 59, 'Watched a movie'], [23, 10, 'Did the dishes']]), day, I);
  assert.deepEqual(p.beats.map(b => b.scene.id), ['read', 'couch']);
});

test('about 30 seconds, at most 6 scenes, top 3 kept', () => {
  const lines = [];
  for (let h = 6; h < 22; h++) lines.push([h, 0, ['Walked the dog', 'Fixed a bug', 'Did the dishes', 'Called mom', 'Drove to the store', 'Read a book', 'Cooked lunch', 'Watched a show'][h % 8] + ' ' + h]);
  lines.push([21, 30, 'Finally finished the big presentation']);
  const p = Reel.plan(mk(lines), day, I);
  assert.equal(p.beats.length, 6);
  // About 30 seconds of scenes, plus chapter cards and the ending.
  assert.ok(p.duration > 30 && p.duration < 40, 'duration ' + p.duration);
  assert.ok(p.beats.some(b => /presentation/i.test(b.item)));
  const ts = p.beats.map(b => b.ts);
  assert.deepEqual(ts, ts.slice().sort());
});

test('strong feelings and plain mentions still get a scene', () => {
  const p = Reel.plan(mk([[9, 0, 'Long meeting with the client'], [21, 0, 'Feeling awful and exhausted']]), day, I);
  assert.deepEqual(p.beats.map(b => b.scene.id), ['meeting', 'rain']);
});

test('star rating follows mood', () => {
  assert.equal(Reel.plan(mk([[9, 0, 'Amazing wonderful day, went for a walk']]), day, I).stars, 5);
  assert.equal(Reel.plan(mk([[9, 0, 'Terrible awful day, called the bank']]), day, I).stars, 1);
});

test('empty day has no scenes', () => {
  assert.equal(Reel.plan([], day, I).beats.length, 0);
});

test('week video: best scene from each day, about 45 seconds', () => {
  const list = [];
  const acts = ['Took the kid to the bus stop', 'Did the laundry', 'Went to the gym', 'Cooked dinner', 'Walked the dog', 'Read a book', 'Watched a movie'];
  for (let d = 0; d < 7; d++) {
    const k = I.addDays('2026-11-23', d);
    const [y, m, dd] = k.split('-').map(Number);
    list.push({ id: 'w' + d, ts: new Date(y, m - 1, dd, 9).toISOString(), text: acts[d] });
    list.push({ id: 'x' + d, ts: new Date(y, m - 1, dd, 15).toISOString(), text: 'Answered emails' });
  }
  const p = Reel.planWeek(list, '2026-11-23', '2026-11-29', I);
  assert.equal(p.week, true);
  assert.equal(p.beats.length, 7);
  assert.ok(p.duration >= 30 && p.duration <= 50, String(p.duration));
  assert.ok(/to/.test(p.subtitle));
});

test('day video shows your edited top 3 wording', () => {
  const list = mk([[9, 0, 'Took my anger kit to the soccer class'], [12, 0, 'Did the laundry'], [18, 0, 'Went to the gym']]);
  const auto = I.dayDigest(list);
  const mine = auto.top3.map(t => t.text === 'Took my anger kit to the soccer class' ? 'Took my younger kid to soccer' : t.text);
  const p = Reel.plan(list, day, I, { edit: { top3: mine } });
  const items = p.beats.map(b => b.item);
  assert.ok(items.includes('Took my younger kid to soccer'), items.join('|'));
  assert.ok(!items.some(t => /anger kit/.test(t)), items.join('|'));
  const p2 = Reel.plan(list, day, I, { edit: { top3: ['Built a treehouse'] } });
  assert.ok(p2.beats.some(b => b.item === 'Built a treehouse' && b.top));
});

test('month and year videos pick the best days', () => {
  const R = require('../reel.js');
  const all = [];
  for (let d = 1; d <= 25; d++) all.push({ id: 'm' + d, ts: new Date(2026, 10, d, 10).toISOString(), text: 'Went for a walk and cleaned the garage' });
  const m = R.planPeriod(all, '2026-11-01', '2026-11-30', I, { kind: 'month' });
  assert.equal(m.beats.length, 10);
  assert.equal(m.kind, 'month');
  const y = R.planPeriod(all, '2026-01-01', '2026-12-31', I, { kind: 'year' });
  assert.equal(y.beats.length, 1);
  assert.equal(y.title, '2026');
});

test('a day is told in chapters, with the line of the day and the top 3 at the end', () => {
  const p = Reel.plan(mk([[7, 40, 'Took the kid to the bus stop'], [9, 0, 'Fixed a bug at work'], [13, 0, 'Did the laundry'],
    [18, 0, 'Cooked dinner'], [20, 0, 'So happy and proud of the kids today']]), day, I);
  const types = p.segs.map(s => s.type);
  assert.equal(types[0], 'title');
  assert.deepEqual(p.segs.filter(s => s.type === 'chapter').map(s => s.chapter), ['morning', 'afternoon', 'evening']);
  assert.deepEqual(types.slice(-3), ['line', 'top3', 'score']);
  assert.match(p.line.text, /happy and proud/);
  // Cuts land on the beat.
  const beat = 60 / p.bpm;
  p.segs.forEach(s => assert.ok(Math.abs(s.start / beat - Math.round(s.start / beat)) < 1e-6, s.type));
});

test('music follows the mood, and the vibe can override it', () => {
  const happy = Reel.plan(mk([[9, 0, 'Amazing wonderful day, went for a walk']]), day, I);
  const rough = Reel.plan(mk([[9, 0, 'Terrible awful day, called the bank']]), day, I);
  assert.equal(happy.track, 'bounce');
  assert.equal(rough.track, 'gentle');
  assert.equal(Reel.plan(mk([[9, 0, 'Went for a walk']]), day, I, { vibe: 'trailer' }).track, 'epic');
  assert.equal(Reel.plan(mk([[9, 0, 'Went for a walk']]), day, I, { vibe: 'doc' }).track, 'doc');
});

test('jokes: at least 10 per scene, no repeat within a week, and "#2" for the same kind twice', () => {
  Reel.LIB.forEach(s => assert.ok(s.quips.length >= 10, s.id));
  const quipOn = (k) => {
    const d = new Date(k + 'T09:00:00');
    return Reel.plan([{ id: 'q', ts: d.toISOString(), text: 'Did the laundry' }], k, I).beats[0].quip;
  };
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];
  assert.equal(new Set(days.map(quipOn)).size, 7);
  const p = Reel.plan(mk([[9, 0, 'Meeting with the team'], [11, 0, 'Did the laundry'], [14, 0, 'Meeting with the client']]), day, I);
  const meetings = p.beats.filter(b => b.scene.id === 'meeting');
  assert.equal(meetings.length, 2);
  assert.match(meetings[1].quip, /#2/);
});

test('new scenes are matched', () => {
  const cases = { 'Picked up the kids from school': 'pickup', 'Helped with homework': 'homework', 'Went to the dentist': 'doctor', 'Had a fever all day': 'sick',
    'Celebrated a birthday': 'party', 'Flew to Chicago for a trip': 'trip', 'Went to the temple': 'pray', 'Played cricket in the park': 'sport',
    'Watered the garden': 'garden', 'Had coffee with Ravi': 'coffee' };
  Object.entries(cases).forEach(([text, id]) => {
    const p = Reel.plan(mk([[10, 0, text]]), day, I);
    assert.equal(p.beats[0].scene.id, id, text);
    assert.ok(Reel.SCENES[id], 'drawn: ' + id);
  });
});

test('your people are the cast, private mode hides words and names, and the short cut is 15 seconds', () => {
  const cast = [{ name: 'Priya', kind: 'adult', test: (t) => /Priya/.test(t) }, { name: 'The kids', kind: 'kids', test: (t) => /\bkids\b/i.test(t) }];
  const list = mk([[8, 0, 'Coffee with Priya'], [12, 0, 'Walked the dog'], [15, 0, 'Picked up the kids from school'], [19, 0, 'Cooked dinner with Priya'], [20, 0, 'Read a book']]);
  const p = Reel.plan(list, day, I, { cast });
  assert.deepEqual(p.beats[0].cast, [{ name: 'Priya', kind: 'adult' }]);
  assert.ok(p.beats.some(b => b.cast.some(c => c.kind === 'dog')));
  assert.deepEqual(p.starring, ['Priya', 'The kids']);
  const priv = Reel.plan(list, day, I, { cast, priv: true });
  assert.equal(priv.line, null);
  assert.deepEqual(priv.starring, []);
  assert.ok(!priv.segs.some(s => s.type === 'line'));
  const short = Reel.plan(list, day, I, { short: true });
  assert.ok(short.beats.length <= 3);
  assert.ok(short.duration <= 16.5, 'short ' + short.duration);
});

test('the 15-second cut of a week stays about 15 seconds', () => {
  const R = require('../reel.js');
  const all = [];
  for (let d = 23; d <= 29; d++) all.push({ id: 'w' + d, ts: new Date(2026, 10, d, 10).toISOString(), text: 'Went for a walk and cleaned the garage' });
  ['fun', 'sitcom', 'trailer', 'doc'].forEach(vibe => {
    const p = R.planWeek(all, '2026-11-23', '2026-11-29', I, { short: true, vibe });
    assert.ok(p.beats.length <= 3);
    assert.ok(p.duration <= 16.5, vibe + ' ' + p.duration);
  });
});
