// Unit tests for your own tags (tag list check) and ideas under the mic (F5). Run with: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../insights.js');

let n = 0;
const at = (k, h = 12) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, h).toISOString(); };
const entry = (k, text, h) => ({ id: 't' + (n++), ts: at(k, h), text });
const T = '2026-12-10';

test.afterEach(() => I.configureTags()); // back to the defaults after each test

test('tags: defaults are unchanged', () => {
  I.configureTags();
  assert.deepEqual(I.TAG_NAMES, ['Work', 'Chores', 'Family', 'Exercise', 'Health', 'Social', 'Food', 'Errands', 'Learning', 'Rest', 'Feelings', 'Reflection', 'Other']);
  assert.deepEqual(I.autoTags('Took the kids to school'), ['Family']);
});

test('tags: Kids and Sports take their words from Family and Exercise', () => {
  I.configureTags({ on: ['Kids', 'Sports'] });
  assert.deepEqual(I.TAG_NAMES.slice(0, 6), ['Work', 'Chores', 'Family', 'Kids', 'Exercise', 'Sports']);
  assert.deepEqual(I.autoTags('Took the kids to school'), ['Kids']);
  assert.deepEqual(I.autoTags('Dinner with my wife and the kids'), ['Family', 'Kids', 'Food']);
  assert.deepEqual(I.autoTags('Played pickleball'), ['Sports']);
  assert.deepEqual(I.autoTags('Played pickleball then a walk'), ['Exercise', 'Sports']);
});

test('tags: your words, hidden tags and your own tags', () => {
  const p = I.configureTags({ off: ['Learning'], custom: ['Volunteering', 'Work'], words: { Work: ['Standup'], Volunteering: ['animal shelter'], Nope: ['x'] } });
  assert.deepEqual(p.custom, ['Volunteering'], 'a built-in name is not a custom tag');
  assert.ok(!I.TAG_NAMES.includes('Learning'));
  assert.deepEqual(I.autoTags('Read a book'), ['Other'], 'hidden tags are not guessed');
  assert.deepEqual(I.autoTags('Two standups this morning'), ['Work'], 'your word matches its plural');
  assert.deepEqual(I.autoTags('Helped at the animal shelter'), ['Volunteering']);
  assert.equal(p.words.Nope, undefined, 'words for unknown tags are dropped');
});

test('tags: changing tags refreshes cached results for the same entry', () => {
  const e = entry(T, 'Ran the retro');
  assert.deepEqual(I.analyze(e).tags, ['Exercise']); // "ran" is exercise by default
  I.configureTags({ words: { Work: ['retro'] } });
  assert.ok(I.analyze(e).tags.includes('Work'));
});

test('tags: odd input is cleaned', () => {
  const p = I.cleanTagPrefs({ on: ['Kids', 'Bogus'], off: ['Kids', 'Work'], custom: ['  my <b>club</b> ', 'other', ''], words: { Work: ['<script>', 'a', 'jira board'] } });
  assert.deepEqual(p.on, ['Kids']);
  assert.deepEqual(p.off, ['Work']);
  assert.deepEqual(p.custom, ['My b club b']);
  assert.deepEqual(p.words.Work, ['script', 'jira board']);
  assert.deepEqual(I.cleanTagPrefs(null), { on: [], off: [], custom: [], words: {} });
});

test('tag check: suggests Kids, untagged words, and hiding unused tags', () => {
  const list = [];
  for (let i = 0; i < 12; i++) list.push(entry(I.addDays(T, -i), 'Took the kids to the bus stop and a long meeting at work'));
  for (let i = 0; i < 5; i++) list.push(entry(I.addDays(T, -i), 'Volunteered at the shelter, so many dogs'));
  for (let i = 0; i < 4; i++) list.push(entry(I.addDays(T, -i), 'Did the laundry'));
  list.push(entry(I.addDays(T, -90), 'Played tennis')); // too old to count
  const r = I.tagCheck(list, T, 60);
  assert.equal(r.entries, 21);
  assert.equal(r.untagged, 5);
  const kids = r.suggestions.find(s => s.kind === 'extra' && s.tag === 'Kids');
  assert.ok(kids && kids.from === 'Family', 'Kids is suggested out of Family');
  const ws = r.suggestions.filter(s => s.kind === 'word').map(s => s.word);
  assert.deepEqual(ws, ['volunteered'], 'one word for the same group of entries, the longest first');
  assert.ok(!r.suggestions.some(s => s.kind === 'word' && s.word === 'many'), 'common words are skipped');
  assert.ok(r.suggestions.some(s => s.kind === 'hide' && s.tag === 'Learning'));
  assert.ok(!r.suggestions.some(s => s.kind === 'extra' && s.tag === 'Sports'));
});

test('tag check: quiet with only a few entries', () => {
  const r = I.tagCheck([entry(T, 'Volunteered at the shelter')], T);
  assert.equal(r.suggestions.length, 0);
});

test('mic ideas: fit the time of day and what is missing', () => {
  const morning = I.micPrompts([], 8, 2, false);
  assert.equal(morning[0], "What's the plan for today?");
  const afternoon = I.micPrompts([entry(T, 'Did the laundry', 9)], 14, 3, false);
  assert.equal(afternoon[0], 'How are you feeling right now?', 'no feelings yet today');
  assert.equal(afternoon[1], 'How did work go today?', 'a weekday with no work mentioned');
  const saturday = I.micPrompts([entry(T, 'Did the laundry, feeling great', 9)], 14, 6, false);
  assert.ok(!saturday.includes('How did work go today?'));
  assert.ok(!saturday.includes('How are you feeling right now?'));
  const evening = I.micPrompts([entry(T, 'Long meeting at work, tired', 9)], 20, 3, false);
  assert.ok(evening.includes('Any time with the family today?'));
  assert.ok(evening.includes('Did you get a chance to move today?'));
  const past = I.micPrompts([], 20, 3, true);
  assert.equal(past[0], 'What do you remember about that day?');
  assert.equal(new Set(evening).size, evening.length, 'no repeats');
});

test('follow-up: sports get their own question', () => {
  I.configureTags({ on: ['Sports'] });
  const q = I.followUp(entry(T, 'Played cricket with the team this afternoon'));
  assert.ok(q.some(x => x.key === 'sports'));
});
