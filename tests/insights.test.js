// Unit tests for the insights engine. Run with: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../insights.js');

const at = (h, m = 0, day = 30) => new Date(2026, 10, day, h, m).toISOString();
let n = 0;
const entry = (text, ts, extra) => Object.assign({ id: 'e' + (n++), ts, text }, extra);

test('tags: chores and exercise from a typical update', () => {
  assert.deepEqual(I.autoTags('did the dishwasher and laundry, then a 30 minute walk'), ['Chores', 'Exercise']);
});

test('tags: no match gives Other, never blank', () => {
  assert.deepEqual(I.autoTags('hmm'), ['Other']);
  assert.deepEqual(I.autoTags(''), ['Other']);
});

test('tags: same text always gives the same tags', () => {
  const t = 'Hard day at work, then picked the kids up from school';
  assert.deepEqual(I.autoTags(t), I.autoTags(t));
  assert.deepEqual(I.autoTags(t), ['Work', 'Family']);
});

test('tags: fast enough (under 50 ms per entry)', () => {
  const text = 'Worked on the report, had a meeting, cooked dinner, walked the dog and felt pretty good about it. '.repeat(20);
  const t0 = Date.now();
  for (let i = 0; i < 200; i++) I.autoTags(text + i);
  assert.ok((Date.now() - t0) / 200 < 50);
});

// Mood test set: [sentence, expected score from -2 (Rough) to +2 (Great)].
const MOOD_SET = [
  ['Great mood today, went for an evening walk', 2],
  ['Hard day at work, exhausted', -2],
  ['Did the laundry', 0],
  ['Not bad', 0],
  ['Not great', -1],
  ['I feel so happy and grateful today', 2],
  ['Pretty good day overall', 1],
  ['Feeling stressed about the deadline', -1],
  ['Terrible night, could not sleep, awful headache', -2],
  ['Had an amazing dinner with friends', 2],
  ['Work was fine', 0],
  ['Bit tired but okay', 0],
  ['I am so frustrated with this project', -2],
  ['Kids were wonderful today, so much fun at the park', 2],
  ['Meh, nothing special', -1],
  ['Productive morning, cleared my inbox', 1],
  ['Feeling anxious about tomorrow', -1],
  ['Lovely walk in the sun', 1],
  ['Worst day in a long time', -2],
  ['Picked up groceries', 0],
  ['Really enjoyed the yoga class', 2],
  ['I was not happy with how the meeting went', -1],
  ['Proud of finishing the presentation', 1],
  ['Feeling a bit lonely tonight', -1],
  ['Relaxing evening watching a movie', 1],
  ['The commute was annoying and slow', -1],
  ['Excited for the weekend', 1],
  ['Sick with a cold, stayed in bed', -1],
  ['Took the kid to the bus stop', 0],
  ['Great workout, feeling energized', 2],
  ['Disappointed that the trip got cancelled', -1],
  ['Calm and peaceful morning', 2],
  ['So overwhelmed with everything', -2],
  ['Had a nice chat with mom', 1],
  ['Long day, still a lot to do', -1],
  ['Finally fixed the bug, feeling accomplished', 2],
  ['Burned out, no energy left', -2],
  ['Cooked dinner', 0],
  ['Did not sleep well, feeling drained', -2],
  ['Good meeting with the team, things went well', 2],
  ['Not stressed at all today', 0],
  ['Boring afternoon', -1]
];

test(`mood: at least 80% of ${MOOD_SET.length} sentences within one step`, () => {
  let within = 0;
  const misses = [];
  for (const [s, want] of MOOD_SET) {
    const got = I.moodScore(s);
    if (Math.abs(got - want) <= 1) within++; else misses.push(`${s} -> ${got} (want ${want})`);
  }
  const rate = within / MOOD_SET.length;
  assert.ok(MOOD_SET.length >= 40);
  assert.ok(rate >= 0.8, `only ${Math.round(rate * 100)}% within one step. Misses:\n${misses.join('\n')}`);
});

test('mood: examples from the backlog', () => {
  assert.ok(I.moodScore('great mood today, went for an evening walk') >= 1);
  assert.ok(I.moodScore('hard day at work, exhausted') <= -1);
  assert.equal(I.moodScore('did the laundry'), 0);
  assert.ok(I.moodScore('not bad') >= 0, 'not bad is not negative');
  assert.ok(I.moodScore('not great') <= 0, 'not great is not positive');
});

test('mood labels', () => {
  assert.equal(I.moodLabel(-2), 'Rough');
  assert.equal(I.moodLabel(0), 'Okay');
  assert.equal(I.moodLabel(1.6), 'Great');
});

test('things done: actions, inherited verbs, no duplicates, max 8 words', () => {
  assert.deepEqual(I.thingsDone('did the dishwasher and laundry, then a 30 minute walk'), ['Did the dishwasher', 'Did laundry']);
  assert.deepEqual(I.thingsDone('Took the kid to the bus stop at 7:40 and then had a meeting with the client. Reminder: buy milk'),
    ['Took the kid to the bus stop', 'Had a meeting with the client']);
  assert.deepEqual(I.thingsDone('Called mom. Called mom again later.'), ['Called mom']);
  I.thingsDone('Finished the very long and complicated quarterly financial planning report for the whole team today')
    .forEach(i => assert.ok(i.split(' ').length <= 8));
  assert.deepEqual(I.thingsDone('It was a nice day and I felt good'), []);
});

test('user choices win over automatic tags and mood', () => {
  const e = entry('did the laundry', at(9), { tags: ['Family'], mood: 2 });
  const a = I.analyze(e);
  assert.deepEqual(a.tags, ['Family']);
  assert.equal(a.mood, 2);
  assert.ok(a.tagsManual && a.moodManual);
});

test('day digest: summary, top 3 and mood arc', () => {
  const day = [
    entry('Took the kid to the bus stop, then hard day at work, exhausted', at(8)),
    entry('Finally finished the quarterly report, big relief', at(14)),
    entry('Went for an evening walk, great mood now', at(19)),
    entry('Did the dishwasher and laundry', at(21))
  ];
  const d = I.dayDigest(day);
  assert.equal(d.count, 4);
  assert.equal(d.top3.length, 3);
  assert.match(d.top3[0].text, /finished the quarterly report/i);
  assert.match(d.summary, /^A steady day, mostly /);
  assert.match(d.summary, /Mood started rough and picked up to okay/);
  assert.match(d.summary, /Main things: /);
  assert.ok(d.summary.split(/(?<=\.)\s/).length <= 3);
});

test('day digest: pinned items come first', () => {
  const day = [entry('Cooked dinner. Walked the dog. Paid the bills.', at(18))];
  const d = I.dayDigest(day, { pins: ['Paid the bills'] });
  assert.equal(d.top3[0].text, 'Paid the bills');
  assert.ok(d.top3[0].pinned);
});

test('day digest: fewer than 3 actions falls back to strong moments', () => {
  const d = I.dayDigest([entry('Feeling really stressed about money', at(10)), entry('Called the bank', at(11))]);
  assert.equal(d.top3.length, 2);
});

test('summaries never invent: every top item comes from the text', () => {
  const day = [entry('Fixed the sink and baked bread', at(10)), entry('Read a book', at(20))];
  const all = day.map(e => e.text.toLowerCase()).join(' ');
  I.dayDigest(day).top3.forEach(t => {
    t.text.toLowerCase().split(' ').filter(w => !['did', 'took'].includes(w)).forEach(w => assert.ok(all.includes(w), w));
  });
});

test('period ranges: week starts Monday by default, month and year', () => {
  assert.deepEqual(I.periodRange('week', '2026-11-30'), { start: '2026-11-30', end: '2026-12-06' }); // a Monday
  assert.deepEqual(I.periodRange('week', '2026-11-29'), { start: '2026-11-23', end: '2026-11-29' });
  assert.deepEqual(I.periodRange('week', '2026-11-30', 0), { start: '2026-11-29', end: '2026-12-05' });
  assert.deepEqual(I.periodRange('month', '2026-02-10'), { start: '2026-02-01', end: '2026-02-28' });
  assert.deepEqual(I.periodRange('year', '2026-06-01'), { start: '2026-01-01', end: '2026-12-31' });
  assert.equal(I.shiftPeriod('month', '2026-01-15', -1), '2025-12-01');
});

test('period digest: week summary, habits, comparison', () => {
  const all = [];
  for (let d = 16; d <= 22; d++) all.push(entry('Long meeting at work, tired', at(18, 0, d)));
  for (let d = 23; d <= 29; d++) {
    all.push(entry('Went for a walk, great mood', at(7, 0, d)));
    if (d % 2) all.push(entry('Worked on the report', at(14, 0, d)));
  }
  const p = I.periodDigest(all, 'week', '2026-11-25');
  assert.equal(p.start, '2026-11-23');
  assert.equal(p.days.length, 7);
  assert.match(p.summary[0], /You journaled 7 of 7 days this week/);
  assert.match(p.summary[1], /better than last week/);
  assert.match(p.summary[2], /more exercise/);
  assert.equal(p.habits.find(h => h.tag === 'Exercise').days, 7);
  assert.equal(p.heat.length, 7);
  assert.ok(p.topItems.length >= 1);
});

test('year digest has 12 months', () => {
  const p = I.periodDigest([entry('Went for a walk', at(9, 0, 3))], 'year', '2026-11-03');
  assert.equal(p.byMonth.length, 12);
  assert.equal(p.byMonth[10].days, 1);
});

test('copy for Claude: day prompt includes every entry with its time', () => {
  const day = [entry('First thing', at(8)), entry('Second thing', at(12))];
  const p = I.claudePrompt('day', day, '2026-11-30');
  assert.match(p, /Summarize my day/);
  assert.match(p, /\] First thing/);
  assert.match(p, /\] Second thing/);
});

test('copy for Claude: very long periods use day digests', () => {
  const long = 'word '.repeat(3000);
  const all = [];
  for (let d = 1; d <= 10; d++) all.push(entry('Went for a walk. ' + long, at(9, 0, d)));
  const p = I.claudePrompt('month', all, '2026-11-15');
  assert.match(p, /Daily summaries, made by the app/);
  assert.ok(p.length < 20000);
});

// ---------- Open loops, fixes, plain labels ----------
test('open loops: "need to" and friends become short to-dos', () => {
  assert.deepEqual(I.openLoops('I need to call the dentist tomorrow.'), ['Call the dentist']);
  const l = I.openLoops("Don't forget to pay the water bill. I have to finish the slides but I'm tired.");
  assert.ok(l.includes('Pay the water bill'), l.join('|'));
  assert.ok(l.includes('Finish the slides'), l.join('|'));
});

test('open loops: feelings and rest are not to-dos', () => {
  assert.deepEqual(I.openLoops('I need to relax. I should sleep early.'), []);
  assert.deepEqual(I.openLoops('Went for a walk.'), []);
});

test('open loops: past events are not to-dos', () => {
  assert.deepEqual(I.openLoops('I got to wave to the bus driver today.'), []);
  assert.deepEqual(I.openLoops('I was going to call mom but forgot. I had to wait an hour.'), []);
  assert.deepEqual(I.openLoops('I should have called her. She needs to fix the car.'), []);
});

test('open loops: phrases that make no sense are left out', () => {
  assert.deepEqual(I.openLoops('I need to Jokerware game.'), []);
  assert.deepEqual(I.openLoops('I need to um like the thing. I have to do it.'), []);
  assert.deepEqual(I.openLoops('I will email Priya about the report. I have to pick up the kids at 3.'),
    ['Email Priya about the report', 'Pick up the kids at 3']);
  assert.ok(I.makesSense('Call the dentist'));
  assert.ok(!I.makesSense('Call the the dentist'));
  assert.ok(!I.makesSense('Jokerware... game'));
});

test('open loops: a later "done" item closes the loop', () => {
  assert.ok(I.loopClosedBy('Call the dentist', 'Called the dentist'));
  assert.ok(I.loopClosedBy('Pay the water bill', 'Paid the water bill'));
  assert.ok(!I.loopClosedBy('Call the dentist', 'Walked the dog'));
});

test('fixes: a correction is found and applied as whole words', () => {
  const f = I.findFix('Took my anger kit to the soccer class.', 'Took my younger kid to the soccer class.');
  assert.deepEqual(f, { from: 'anger kit', to: 'younger kid' });
  assert.equal(I.applyFixes('Dropped the Anger kit at school', [f]), 'Dropped the younger kid at school');
  assert.equal(I.applyFixes('The danger kitchen', [f]), 'The danger kitchen');
  assert.equal(I.findFix('same text', 'same text'), null);
  assert.equal(I.findFix('a b c d e f', 'g h i j k l'), null); // a rewrite, not a mishearing
});

test('plain labels: tag counts read as a sentence', () => {
  assert.equal(I.tagSentence([{ tag: 'Family', count: 5 }, { tag: 'Work', count: 4 }, { tag: 'Chores', count: 1 }]),
    'You talked about family in 5 updates, work in 4 and chores in 1.');
  assert.equal(I.tagSentence([{ tag: 'Other', count: 2 }]), '');
});

test('top 3: a loop you closed can make the list', () => {
  const list = [entry('Watched TV', at(20))];
  const t = I.topThree(list, [], [{ text: 'Call the dentist', why: 'closed an open loop' }]);
  assert.equal(t[0].text, 'Call the dentist');
  assert.equal(t[0].why, 'closed an open loop');
});

test('Reflection is a known tag, so wrap-up answers survive a restore', () => {
  assert.ok(I.TAG_NAMES.includes('Reflection'));
});

test('your own summary and top 3 replace the generated ones', () => {
  const list = [entry('Took my anger kit to soccer class', at(9)), entry('Finished the report, big relief', at(12))];
  const d = I.dayDigest(list, { edit: { top3: ['took my younger kid to soccer', 'Finished the report'] } });
  assert.deepEqual(d.top3.map(t => t.text), ['Took my younger kid to soccer', 'Finished the report']);
  assert.ok(/Main things: took my younger kid to soccer and finished the report/.test(d.summary), d.summary);
  assert.ok(d.autoTop3.length >= 2);
  const d2 = I.dayDigest(list, { edit: { summary: 'Soccer with the younger kid and the report done.' } });
  assert.equal(d2.summary, 'Soccer with the younger kid and the report done.');
  assert.deepEqual(I.cleanEdit({ summary: '  ', top3: ['', 5] }), {});
});

test('life themes: routine is left out, kids and work lead', () => {
  const all = [];
  for (let d = 1; d <= 6; d++) {
    all.push(entry('Took a bath and made myself tea. Did the dishwasher.', new Date(2026, 11, d, 7).toISOString()));
    all.push(entry('Drove to work, went to office.', new Date(2026, 11, d, 9).toISOString()));
    all.push(entry('Long meeting with the client about the project, spent 2 hours on the report', new Date(2026, 11, d, 14).toISOString()));
    all.push(entry(d % 3 ? 'Picked up the kids from school and helped my son with homework for an hour'
      : 'Planned the kids birthday party, ordered decorations and sent invitations', new Date(2026, 11, d, 18).toISOString()));
  }
  const p = I.periodDigest(all, 'week', '2026-12-03');
  const names = p.themes.map(t => t.name);
  assert.deepEqual(names.slice(0, 2).sort(), ['Caring for the kids', 'Work']);
  assert.ok(names.includes("Planning the kids' events"));
  const text = JSON.stringify(p.themes).toLowerCase();
  assert.ok(!/bath|tea|dishwasher|drove to work/.test(text));
  assert.match(p.summary[2], /Most of your time went to/);
});

test('hours mentioned are picked up', () => {
  assert.equal(I.hoursIn('spent 2 hours on the deck'), 2);
  assert.equal(I.hoursIn('half an hour walk'), 0.5);
  assert.equal(I.hoursIn('the whole afternoon at the recital'), 3);
});

test('callbacks: plans with a day attached', () => {
  const mk = (text) => ({ id: 'f1', ts: new Date(2026, 11, 7, 10).toISOString(), text }); // Monday 7 Dec
  assert.deepEqual(I.futureMentions(mk('I have a dentist appointment tomorrow')).map(x => [x.text, x.day]), [['dentist appointment', '2026-12-08']]);
  assert.equal(I.futureMentions(mk('Big interview on Friday, a bit nervous'))[0].day, '2026-12-11');
  assert.equal(I.futureMentions(mk("Riya's birthday party on the 12th"))[0].text, "Riya's birthday party");
  assert.equal(I.futureMentions(mk('School play on January 3rd'))[0].day, '2027-01-03');
  assert.deepEqual(I.futureMentions(mk('Went to the store yesterday')), []);
  assert.deepEqual(I.futureMentions(mk('Party on the 31st of nothing')).length <= 1, true);
});

test('one more question fits what you said', () => {
  const mk = (text) => ({ id: 'q', ts: new Date(2026, 11, 7, 10).toISOString(), text });
  assert.equal(I.followUp(mk('Long stressful day at work, boss was angry'))[0].key, 'work-low');
  assert.equal(I.followUp(mk('Took the kids to the park, it was lovely'))[0].key, 'kids-high');
  assert.equal(I.followUp(mk('I need to call the plumber about the sink'))[0].key, 'loop');
  assert.equal(I.followUp(mk('ok')), null);
});

test('mood patterns compare days with and without a theme', () => {
  const all = [];
  for (let d = 1; d <= 8; d++) {
    all.push(entry(d % 2 ? 'Went for a run in the park, felt great' : 'Sat at my desk answering emails, tired', new Date(2026, 11, d, 8).toISOString()));
  }
  const L = I.moodLinks(all);
  const run = L.lifts.find(t => t.id === 'health');
  assert.ok(run && run.sure && run.daysWith === 4 && run.daysWithout === 4);
});

test('year wrapped: numbers, persona and quotes', () => {
  const all = [];
  for (let d = 1; d <= 20; d++) all.push(entry(d % 2 ? 'Picked up the kids from school and helped with homework, it was fun' : 'Long meeting with the client about the project, finally shipped it', new Date(2026, 10, d, 10).toISOString()));
  const w = I.yearWrapped(all, '2026-06-01');
  assert.equal(w.daysLogged, 20);
  assert.equal(w.longestRun, 20);
  assert.equal(w.persona.name, 'The Juggler');
  assert.equal(w.quotes.length, 1);
  assert.equal(I.yearWrapped([], '2026-06-01'), null);
});

test('fixes to the done-so-far list stay when the day is worked out again with a new entry', () => {
  const at = (h) => new Date(2026, 11, 14, h).toISOString();
  const list = [
    { id: 'f1', ts: at(8), text: 'Took the kids to the bus stop. Went to the gym.' },
    { id: 'f2', ts: at(12), text: 'Had a long call with the client about the launch.' }
  ];
  const auto = I.dayDigest(list);
  const gym = auto.items.find(t => /gym/i.test(t));
  const bus = auto.items.find(t => /bus/i.test(t));
  assert.ok(gym && bus, auto.items.join(' | '));
  const edit = { items: { fix: { [I.itemKey(gym)]: 'Leg day at the gym' }, drop: [I.itemKey(bus)], add: ['Booked the dentist'] } };
  const d = I.dayDigest(list, { edit });
  assert.ok(d.items.includes('Leg day at the gym'));
  assert.ok(!d.items.some(t => /bus/i.test(t)));
  assert.ok(d.items.includes('Booked the dentist'));
  assert.ok(d.edited.items);
  // A new entry later in the day: the list grows and your fixes are still there.
  const more = list.concat({ id: 'f3', ts: at(18), text: 'Cooked dinner for the family.' });
  const d2 = I.dayDigest(more, { edit });
  assert.ok(d2.items.includes('Leg day at the gym'));
  assert.ok(!d2.items.some(t => /bus/i.test(t)));
  assert.ok(d2.items.some(t => /cooked dinner/i.test(t)));
  // The evening top 3 follows the fixes too.
  assert.ok(!d2.top3.some(t => /bus/i.test(t.text)), d2.top3.map(t => t.text).join(' | '));
  assert.ok(!d2.top3.some(t => t.text === gym));
});

test('cleanEdit keeps list fixes and drops junk', () => {
  const c = I.cleanEdit({ items: { fix: { 'went gym': '  leg day. ', bad: 3 }, drop: ['x', 'x', 7], add: ['', 'booked dentist.'] } });
  assert.deepEqual(c, { items: { fix: { 'went gym': 'Leg day' }, drop: ['x'], add: ['Booked dentist'] } });
  assert.deepEqual(I.cleanEdit({ items: { fix: {}, drop: [], add: [] } }), {});
});
