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
  assert.ok(Math.abs(p.duration - 30) < 0.01);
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
