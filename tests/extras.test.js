// Unit tests for forgiving streak (K6), best day of the week (K12),
// lift ideas on rough days (K13) and sleep words (K14). Run with: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../insights.js');

let n = 0;
const at = (k, h = 12) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, h).toISOString(); };
const entry = (k, text, h) => ({ id: 'x' + (n++), ts: at(k, h), text });
const back = (k, i) => I.addDays(k, -i);

// ---------- K6 forgiving streak ----------
const T = '2026-12-10'; // a Thursday
test('streak: every day logged counts, an empty today does not break it', () => {
  const days = [1, 2, 3, 4, 5].map(i => back(T, i));
  const r = I.rhythm(days, T, 1);
  assert.equal(r.run, 5);
  assert.equal(r.welcomeBack, false);
  assert.equal(I.rhythm(days.concat(T), T, 1).run, 6);
});

test('streak: one missed day a week is a rest day, not a break', () => {
  // Thu 10 logged, Wed 9 missed, Tue 8 .. Mon 1 logged except Sat 5 (different week)
  const days = [T, '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-04', '2026-12-03', '2026-12-02', '2026-12-01'];
  const r = I.rhythm(days, T, 1);
  assert.equal(r.run, 8);
  assert.equal(r.rests, 2);
  assert.equal(r.restLeft, false, 'this week\'s rest day is used');
});

test('streak: two missed days in the same week end the run', () => {
  const days = [T, '2026-12-07', '2026-12-06', '2026-12-05'];
  // Wed 9 and Tue 8 both missed (same Monday week)
  assert.equal(I.rhythm(days, T, 1).run, 1);
});

test('streak: two missed days in a row across weeks also end it', () => {
  // Sun 6 and Mon 7 missed: one in each week, but in a row
  assert.equal(I.rhythm(['2026-12-08', '2026-12-05', '2026-12-04'], '2026-12-08', 1).run, 1);
});

test('streak: rest day for yesterday keeps the run alive before you log today', () => {
  const days = ['2026-12-08', '2026-12-07'];
  const r = I.rhythm(days, T, 1); // Wed 9 missed, today not logged yet
  assert.equal(r.run, 2);
});

test('streak: days logged this month and Welcome back after a gap', () => {
  const days = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-06'];
  const r = I.rhythm(days, T, 1);
  assert.equal(r.monthDays, 3);
  assert.equal(r.monthLength, 10);
  assert.equal(r.last, '2026-12-06');
  assert.equal(r.away, 3);
  assert.equal(r.welcomeBack, true);
  assert.equal(r.run, 0);
  assert.equal(I.rhythm(['2026-12-08'], T, 1).welcomeBack, false, 'one missed day is not a gap');
});

// ---------- K12 best day of the week ----------
test('best weekday: needs 10+ days before it says anything', () => {
  const w = I.weekdayMoods({ '2026-12-05': 2, '2026-12-06': 0 });
  assert.equal(w.best, null);
  assert.equal(w.need, 8);
  assert.equal(w.bars.length, 7);
});

test('best weekday: Saturdays stand out', () => {
  const m = {};
  for (let i = 0; i < 21; i++) {
    const k = I.addDays('2026-11-16', i); // Mon 16 Nov to Sun 6 Dec
    const dow = I.parseKey(k).getDay();
    m[k] = dow === 6 ? 2 : dow === 1 ? -1 : 0.5;
  }
  const w = I.weekdayMoods(m);
  assert.equal(w.best.name, 'Saturday');
  assert.equal(w.worst.name, 'Monday');
  assert.match(w.line, /best days are usually Saturdays, and the toughest Mondays/);
  assert.equal(w.bars[6].n, 3);
  assert.ok(w.steady);
});

test('best weekday: a slightly lower weekday is not called the toughest', () => {
  const m = {};
  for (let i = 0; i < 21; i++) {
    const k = I.addDays('2026-11-16', i);
    const dow = I.parseKey(k).getDay();
    m[k] = dow === 6 ? 2 : dow === 4 ? 0 : 0.3;
  }
  const w = I.weekdayMoods(m);
  assert.equal(w.best.name, 'Saturday');
  assert.equal(w.worst, null);
  assert.equal(w.line, 'Your best days are usually Saturdays.');
});

test('best weekday: a flat week says nothing stands out', () => {
  const m = {};
  for (let i = 0; i < 14; i++) m[I.addDays('2026-11-23', i)] = 1;
  const w = I.weekdayMoods(m);
  assert.equal(w.best, null);
  assert.match(w.line, /No weekday stands out/);
  assert.equal(w.steady, 'steady');
});

// ---------- K14 sleep ----------
const SLEEP = [
  ['Slept badly, kept waking up', 'poor'],
  ["Didn't sleep well last night", 'poor'],
  ['Could not sleep, terrible night', 'poor'],
  ['Only 4 hours of sleep', 'poor'],
  ['slept for 5 hours', 'poor'],
  ['Tossed and turned all night', 'poor'],
  ['Woke up at 3 and could not get back', 'poor'],
  ['Slept well', 'good'],
  ['Had a good night\'s sleep', 'good'],
  ['Got 8 hours of sleep', 'good'],
  ['slept like a baby', 'good'],
  ['Woke up refreshed', 'good'],
  ['six and a half hours sleep', 'ok'],
  ['Slept well, about 6 hours', 'good'],
  ['Good night everyone', null],
  ['Had a great night out with friends', null],
  ['Need to sleep early tonight', null],
  ['Worked 8 hours today', null],
  ['Kids went to sleep at 8', null]
];
test('sleep: words and hours', () => {
  for (const [text, q] of SLEEP) {
    const s = I.sleepOf(text);
    assert.equal(s ? s.q : null, q, text);
  }
  assert.equal(I.sleepOf('Got 8 hours of sleep').hours, 8);
  assert.equal(I.sleepOf('six and a half hours sleep').hours, 6.5);
});

test('sleep: the sleep words are left out of the mood', () => {
  assert.equal(I.moodWithoutSleep({ text: 'Slept terribly. Work went fine.' }), 0);
  assert.equal(I.moodWithoutSleep({ text: 'Slept badly' }), null);
  assert.equal(I.moodWithoutSleep({ text: 'Slept badly', mood: -1 }), -1, 'a mood you set by hand wins');
});

test('sleep and mood: days after a poor night vs other days', () => {
  const list = [];
  for (let i = 0; i < 8; i++) {
    const k = I.addDays('2026-11-20', i);
    if (i % 2) { list.push(entry(k, 'Slept badly.', 7)); list.push(entry(k, 'Grumpy and stressed at work.', 15)); }
    else { list.push(entry(k, 'Slept well.', 7)); list.push(entry(k, 'Great mood, lovely day.', 15)); }
  }
  const s = I.sleepMood(list);
  assert.equal(s.mentions, 8);
  assert.equal(s.poor.n, 4);
  assert.equal(s.good.n, 4);
  assert.ok(s.sure);
  assert.ok(s.diff < -1, 'poor-sleep days were lower');
});

// ---------- K13 lift ideas ----------
test('lift ideas: what came before a better next day', () => {
  const list = [];
  const lows = ['2026-11-02', '2026-11-05', '2026-11-09', '2026-11-12', '2026-11-16'];
  lows.forEach((k, i) => {
    list.push(entry(k, 'Awful day, so stressed and exhausted.', 10));
    if (i < 3) list.push(entry(k, 'Went for an evening walk.', 19));
    // the first three bounce back, the last two stay low
    list.push(entry(I.addDays(k, 1), i < 3 ? 'Great day, feeling happy.' : 'Still frustrated and tired, awful.', 12));
  });
  const r = I.liftIdeas(list, '2026-12-01');
  assert.equal(r.rebounds, 3);
  assert.equal(r.ideas[0].id, 'walk');
  assert.equal(r.ideas[0].n, 3);
  assert.match(r.line, /On past low days, a walk came before a better next day \(3 of 3 times\)/);
  assert.deepEqual(r.days, lows.slice(0, 3));
});

test('lift ideas: nothing to say without enough of your own data', () => {
  const list = [entry('2026-11-02', 'Awful day, so stressed.'), entry('2026-11-03', 'Great day after a walk.')];
  const r = I.liftIdeas(list, '2026-12-01');
  assert.equal(r.ideas.length, 0);
  assert.equal(r.line, '');
});

test('lift ideas: today is never used as evidence', () => {
  const list = [entry('2026-12-01', 'Awful day. Went for a walk.'), entry('2026-12-02', 'Great day!')];
  assert.equal(I.liftIdeas(list, '2026-12-01').lows, 0);
});

// ---------- Catching up on missed days ----------
test('missed days: empty days in the last week, oldest first, never today', () => {
  const days = [T, back(T, 1), back(T, 4), back(T, 7), back(T, 10)];
  assert.deepEqual(I.missedDays(days, T, 7), [back(T, 6), back(T, 5), back(T, 3), back(T, 2)]);
  assert.deepEqual(I.missedDays([back(T, 3)], T, 7), [back(T, 2), back(T, 1)], 'nothing before the first day ever logged');
  assert.deepEqual(I.missedDays([], T, 7), [], 'a new user has missed nothing');
  assert.deepEqual(I.missedDays([back(T, 1), T], T, 7), [], 'all caught up');
  assert.deepEqual(I.missedDays([back(T, 30)], T, 7).length, 7, 'looks back 7 days at most');
});
