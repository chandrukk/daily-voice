// Unit tests for the cartoon day video plan. Run with: node --test tests/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../insights.js');
const Reel = require('../reel.js');
const Cartoon = require('../cartoon.js');

const day = '2026-12-13';
const at = (h, m) => new Date(2026, 11, 13, h, m).toISOString();
const mk = (list) => list.map(([h, m, text], i) => ({ id: 'c' + i, ts: at(h, m), text }));
const acts = (p) => p.beats.map(b => b.act.id);

test('each sport gets its own scene: volleyball is not cricket', () => {
  const cases = {
    'Played volleyball with my younger kid at the park': 'volleyball', 'Played cricket with friends': 'cricket',
    'Played soccer with my son': 'soccer', 'Played basketball after work': 'basketball', 'Played badminton with friends': 'badminton',
    'Tennis with my brother': 'tennis', 'Went swimming with the kids': 'swim', 'Went cycling along the river': 'bike',
    'Went for a run': 'run', 'Did yoga in the morning': 'yoga', 'Went to the gym, lifted weights': 'gym', 'Played pickleball': 'tennis'
  };
  Object.entries(cases).forEach(([text, want]) => {
    const p = Cartoon.plan(mk([[16, 0, text]]), day, I);
    assert.equal(acts(p)[0], want, text);
  });
});

test('two different sports in a day are two different scenes (the stick video draws both as one game)', () => {
  const list = mk([[16, 0, 'Played volleyball with my younger kid'], [17, 0, 'Played cricket with friends']]);
  assert.deepEqual(acts(Cartoon.plan(list, day, I)), ['volleyball', 'cricket']);
  assert.ok(Reel.plan(list, day, I).beats.every(b => b.scene.id === 'sport'), 'stick video unchanged');
});

test('everyday activities match what was said', () => {
  const cases = {
    'Cooked dinner': 'cook', 'Had lunch with the kids': 'meal', 'Lunch with friends at a restaurant': 'eatout', 'Washed the dishes': 'dishes',
    'Did the laundry': 'laundry', 'Took the kids to the bus stop': 'bus', 'Took the kids to the playground': 'playground',
    'Picked up the kids from school': 'pickup', 'Long meeting with the client': 'meeting', 'Fixed the login bug': 'desk',
    'Watched the cricket match on TV': 'couch', 'Helped my daughter with her math homework': 'homework', 'Took my son to the dentist': 'doctor',
    'Took a bath and made myself tea': 'routine', 'Walked the dog': 'walk', 'Shopping at Costco': 'shop', 'Prayed at the temple': 'pray'
  };
  Object.entries(cases).forEach(([text, want]) => assert.equal(acts(Cartoon.plan(mk([[12, 0, text]]), day, I))[0], want, text));
});

test('an update with no action words still gets a scene when it names an activity', () => {
  assert.deepEqual(acts(Cartoon.plan(mk([[12, 0, 'Beach day with my wife']]), day, I)), ['beachday']);
  assert.equal(Reel.plan(mk([[12, 0, 'Beach day with my wife']]), day, I).beats.length, 0, 'stick video unchanged');
});

test('people you mention join the scene, even before you add them', () => {
  const p = Cartoon.plan(mk([[16, 0, 'Played volleyball with my younger kid'], [21, 0, 'Watched a movie with my wife'], [7, 40, 'Took the kids to the bus stop']]), day, I);
  const by = Object.fromEntries(p.beats.map(b => [b.act.id, b.people]));
  assert.equal(by.volleyball.length, 1); assert.equal(by.volleyball[0].look.age, 'kid');
  assert.equal(by.couch[0].rel, 'wife'); assert.equal(by.couch[0].look.age, 'adult');
  assert.equal(by.bus.length, 2, 'the kids are two kids');
  assert.ok(p.lineup.length >= 3);
});

test('your People and their saved looks are used, and you can be customized', () => {
  const cast = [{ name: 'Maya', rel: 'daughter', test: (t) => /\bMaya\b/.test(t), look: { hair: 'bun', top: 'pink' } }];
  const p = Cartoon.plan(mk([[16, 0, 'Played tennis with Maya']]), day, I, { cast, me: { hair: 'curly', beard: true, skin: 4 } });
  const pp = p.beats[0].people[0];
  assert.equal(pp.name, 'Maya'); assert.equal(pp.look.hair, 'bun'); assert.equal(pp.look.top, 'pink'); assert.equal(pp.look.age, 'kid');
  assert.deepEqual([p.me.hair, p.me.beard, p.me.skin], ['curly', true, 4]);
});

test('looks are checked: bad values fall back, kids have no beard', () => {
  const l = Cartoon.cleanLook({ skin: 99, hair: 'mohawk', top: 'plaid', beard: true, age: 'kid' });
  assert.equal(l.skin, 2); assert.equal(l.hair, 'short'); assert.equal(l.top, 'blue'); assert.equal(l.beard, false);
  assert.equal(Cartoon.meDefault({ color: 'green', hair: 'long', glasses: true }).top, 'green');
});

test('same timeline and music as the stick video, with the cartoon drawing and richer music', () => {
  const list = mk([[7, 40, 'Took the kids to the bus stop'], [12, 0, 'Did the laundry'], [18, 0, 'Went to the gym'], [20, 0, 'Cooked dinner']]);
  const s = Reel.plan(list, day, I), c = Cartoon.plan(list, day, I);
  assert.equal(c.duration, s.duration); assert.equal(c.track, s.track);
  assert.ok(c.rich && c.cartoon && typeof c.draw === 'function' && typeof c.drawCover === 'function');
  assert.ok(c.beats.every(b => b.quip && b.act && b.act.emoji));
});

test('week video works in cartoon too', () => {
  const list = [];
  for (let d = 7; d <= 13; d++) list.push({ id: 'w' + d, ts: new Date(2026, 11, d, 17, 0).toISOString(), text: d % 2 ? 'Played volleyball with the kids' : 'Cooked dinner' });
  const p = Cartoon.planPeriod(list, '2026-12-07', '2026-12-13', I, { kind: 'week' });
  assert.ok(p.week && p.beats.length >= 5 && p.cartoon);
  assert.ok(p.beats.some(b => b.act.id === 'volleyball'));
});
