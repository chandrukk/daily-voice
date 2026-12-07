// Unit tests for Ask your journal (K8), People (K7) and Theme threads (K10). Run with: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../explore.js');

const today = '2026-12-07'; // a Monday
let n = 0;
const E = (day, h, text) => { const [y, m, d] = day.split('-').map(Number); return { id: 'e' + (n++), ts: new Date(y, m - 1, d, h).toISOString(), text }; };
const es = [
  E('2026-10-20', 8, 'Started planning the birthday party for the kids. Need to book a venue.'),
  E('2026-11-02', 8, 'Went to the gym and did weights. Ravi called about the project.'),
  E('2026-11-15', 9, 'Took the kids to the park. Great day with my wife.'),
  E('2026-12-01', 8, 'Gym session in the morning, felt great. Had lunch with Ravi.'),
  E('2026-12-03', 19, 'Hard day at work, stressed about the deadline. Called mom.'),
  E('2026-12-05', 19, 'Booked the venue for the birthday party. The kids are excited.'),
  E('2026-12-06', 10, 'Ravi and Priya came over for dinner. The kids played games, lovely evening with my wife.'),
  E('2026-12-07', 7, 'Took a bath and made tea. Need to call the dentist.')
];
const ask = (q, opts) => X.ask(q, es, Object.assign({ today }, opts));

test('ask: when did I last…', () => {
  const r = ask('When did I last go to the gym?');
  assert.equal(r.kind, 'last');
  assert.match(r.answer, /^Last on Tue, Dec 1 \(6 days ago\)/);
  assert.equal(r.rows[0].day, '2026-12-01');
  assert.match(r.rows[0].text, /Gym session/);
});

test('ask: when did I first…', () => {
  const r = ask('When did I first mention Ravi?');
  assert.equal(r.kind, 'first');
  assert.match(r.answer, /First on Mon, Nov 2/);
  assert.match(r.answer, /3 days in all/);
});

test('ask: how often, with a time window', () => {
  const r = ask('How often did I go to the gym this month?');
  assert.equal(r.kind, 'count');
  assert.deepEqual(r.period && [r.period.start, r.period.end], ['2026-12-01', today]);
  assert.match(r.answer, /^On 1 day this month/);
  const all = ask('how many times did I go to the gym');
  assert.match(all.answer, /^On 2 days/);
});

test('ask: kids also finds children and son', () => {
  const list = es.concat(E('2026-12-04', 9, 'Dropped the children at school.'));
  const r = X.ask('How often did I talk about the kids this month', list, { today });
  assert.match(r.answer, /^On 3 days this month/);
});

test('ask: what did I do last week (Monday weeks)', () => {
  const r = ask('What did I do last week?', { weekStart: 1 });
  assert.equal(r.kind, 'did');
  assert.deepEqual([r.period.start, r.period.end], ['2026-11-30', '2026-12-06']);
  assert.match(r.answer, /^You journaled 4 days last week/);
  assert.ok(r.rows.some(x => /Booked the venue/.test(x.text)));
  assert.ok(!r.rows.some(x => /bath|tea/i.test(x.text)), 'routine is left out');
});

test('ask: one day reads naturally', () => {
  const r = ask('what happened yesterday');
  assert.equal(r.kind, 'did');
  assert.match(r.answer, /^Yesterday/);
});

test('ask: mood in a month, and best day', () => {
  const r = ask('How was my mood in November?');
  assert.equal(r.kind, 'mood');
  assert.match(r.answer, /in November: .*day/);
  assert.equal(r.rows[0].day, '2026-11-15');
  const b = ask("What was my best day this year?");
  assert.equal(b.kind, 'best');
  assert.match(b.answer, /^Your best day this year was/);
  const w = ask('toughest day last week');
  assert.equal(w.rows[0].day, '2026-12-03');
});

test('ask: open loops come from the app', () => {
  const r = ask("What's still open?", { openLoops: [{ text: 'Call the dentist', day: today }] });
  assert.equal(r.kind, 'loops');
  assert.equal(r.rows[0].text, 'Call the dentist');
});

test('ask: plain words search, and nothing found says so', () => {
  const r = ask('birthday party');
  assert.equal(r.kind, 'find');
  assert.match(r.answer, /^Found in 2 updates on 2 days/);
  assert.match(ask('when did I last go skiing').answer, /^Nothing about “skiing”/);
});

test('ask: dates in the question', () => {
  const p = (q) => X.findPeriod(q, today, 1).period;
  assert.deepEqual(p('in march'), { start: '2026-03-01', end: '2026-03-31', label: 'in March' });
  assert.equal(p('on december 3rd').start, '2026-12-03');
  assert.equal(p('on the 3rd').start, '2026-12-03');
  assert.equal(p('last monday').start, '2026-11-30');
  assert.equal(p('in the last 2 weeks').start, '2026-11-24');
  assert.equal(p('i may go'), null, '"may" alone is not the month');
  assert.equal(p('in may').start, '2026-05-01');
  assert.equal(p('in january').start, '2026-01-01');
});

test('people: suggests names you say and people in your life', () => {
  const s = X.suggestPeople(es, [], []);
  const names = s.map(x => x.name);
  assert.ok(names.includes('Ravi'), names.join(','));
  assert.ok(names.includes('The kids'));
  assert.ok(names.includes('My wife'));
  assert.ok(!names.includes('Gym') && !names.includes('Started') && !names.includes('Booked'), 'sentence starts are not names');
  const after = X.suggestPeople(es, [{ id: 'p1', name: 'Ravi' }], ['rel:kids']);
  assert.ok(!after.some(x => x.name === 'Ravi' || x.rel === 'kids'), 'added or dismissed people are not suggested again');
});

test('people: a word you also say in lower case is not a name', () => {
  const list = [E('2026-12-01', 9, 'Met Will today, and Will said hi.'), E('2026-12-02', 9, 'I will call later, Will agreed.')];
  assert.ok(!X.suggestPeople(list, [], []).some(x => x.name === 'Will'));
});

test('people: stats for one person', () => {
  const st = X.personStats({ id: 'p1', name: 'Ravi' }, es, { today });
  assert.equal(st.mentions, 3);
  assert.equal(st.days, 3);
  assert.equal(st.first, '2026-11-02');
  assert.equal(st.last, '2026-12-06');
  assert.equal(st.months.length, 6);
  assert.equal(st.months[5].n, 2);
  assert.match(st.recent[0].text, /Ravi and Priya came over/);
  assert.ok(st.together.some(t => /lunch with Ravi/i.test(t.text)));
  const wife = X.personStats({ id: 'p2', name: 'My wife', rel: 'wife' }, es, { today });
  assert.equal(wife.days, 2);
  const nick = X.personStats({ id: 'p3', name: 'Ravindra', aliases: ['Ravi'] }, es, { today });
  assert.equal(nick.mentions, 3, 'a nickname counts');
});

test('people: who came up in a period', () => {
  const rows = X.peopleIn([{ id: 'a', name: 'Ravi' }, { id: 'b', name: 'The kids', rel: 'kids' }, { id: 'c', name: 'Priya' }], es.filter(e => e.ts >= new Date(2026, 11, 1).toISOString()));
  assert.deepEqual(rows.map(r => r.p.id), ['a', 'b', 'c']);
});

test('theme thread: the story of planning the kids events', () => {
  const t = X.themeThread('events', es);
  assert.equal(t.name, "Planning the kids' events");
  assert.equal(t.first.day, '2026-10-20');
  assert.match(t.first.text, /birthday party/);
  assert.equal(t.months[0].month, '2026-12', 'newest month first');
  assert.ok(t.done.some(d => /Booked the venue/.test(d.text)));
  assert.ok(t.test('Book a venue for the party'));
  assert.equal(X.themeThread('nope', es), null);
});
