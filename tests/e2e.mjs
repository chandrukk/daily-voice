// Browser checks in an iPhone-sized window. Run: node tests/e2e.mjs  (needs Playwright with Chromium)
// Starts a static server on a free port, seeds a week of entries, and walks through the app.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.env.SHOTS || '';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const body = await readFile(join(root, p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;

let failures = 0;
const check = (ok, name) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failures++; };

// A week of realistic entries ending today.
function seed() {
  const out = [];
  const now = new Date();
  const mk = (daysAgo, h, m, text) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m);
    out.push({ id: `s${daysAgo}-${h}-${m}`, ts: d.toISOString(), text });
  };
  for (let i = 1; i <= 8; i++) {
    mk(i, 7, 40, 'Took the kid to the bus stop, then a long day at work with too many meetings.');
    if (i % 2) mk(i, 18, 30, 'Went for an evening walk, great mood now.');
    else mk(i, 21, 0, 'Did the dishwasher and laundry. Feeling tired.');
  }
  mk(2, 12, 0, 'I need to call the dentist tomorrow. Took my anger kit to the park.');
  mk(1, 12, 0, 'Called the dentist and booked a cleaning.');
  mk(3, 13, 0, 'I got to wave to the bus driver this morning. I need to Jokerware game. I was going to call Ravi but forgot.');
  mk(0, 7, 45, 'Took the kid to the bus stop. Hard day ahead at work, a bit stressed.');
  mk(0, 9, 0, 'Took my anger kit to the soccer class.');
  mk(0, 12, 5, 'Finally finished the quarterly report, big relief and proud of it.');
  mk(0, 20, 10, 'Cooked dinner and watched a movie with my wife. Relaxing evening.');
  for (let i = 0; i <= 3; i++) mk(i, 6, 30, 'Took a bath and made myself tea.');
  return out;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
const errors = [];
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
// Read and write the app's IndexedDB from tests (F2).
await ctx.addInitScript(() => {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open('daily-voice', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  window.__dvGet = async (k) => { const db = await open(); return new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => { res(r.result); db.close(); }; }); };
  window.__dvSet = async (k, v) => { const db = await open(); return new Promise((res) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => { res(true); db.close(); }; }); };
});
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });

// Fixed clock: first the afternoon (day so far), then the evening (after the 9 PM cutoff).
const now = new Date();
const atHour = (h, m = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
await page.clock.setFixedTime(atHour(14));
// Seed localStorage the way the app stored entries before the move to IndexedDB (F2), then open the app:
// the first open moves everything into IndexedDB.
await page.goto(base + 'manifest.webmanifest');
await page.evaluate((entries) => { localStorage.setItem('dv.entries', JSON.stringify(entries)); localStorage.setItem('dv.meta', JSON.stringify({ lastBackup: new Date().toISOString() })); }, seed());
await page.goto(base);
await page.waitForSelector('.recorder');
{
  const st = await page.evaluate(async () => ({ idb: ((await __dvGet('dv.entries')) || []).length, moved: !!(await __dvGet('movedAt')),
    ls: localStorage.getItem('dv.entries'), copy: (JSON.parse(localStorage.getItem('dv.entries.premove') || '[]')).length }));
  check(st.moved && st.idb > 20 && st.ls === null && st.copy === st.idb, `F2: entries moved to IndexedDB (${st.idb}), old copy kept (${st.copy})`);
}
if (shots) await mkdir(shots, { recursive: true });

// Before the cutoff: "day so far", no top 3 yet, plain labels
const sofar = page.locator('.daycard');
check(/Your day so far/.test(await sofar.locator('h2').innerText()), 'before 9 PM the card says "Your day so far"');
check(await sofar.locator('.top3').count() === 0 && /lock in at 9 PM/.test(await sofar.innerText()), 'top 3 waits for the cutoff');
check(await sofar.locator('.sofar li').count() >= 2, 'done-so-far list shows');
check(await sofar.locator('.ms').count() >= 2, 'mood through the day shows emoji with times');
check(/^You talked about .+ in \d+ update/.test(await sofar.locator('.tagline').innerText()), 'tags read as a sentence');
check(await page.locator('.wrapcard').count() === 0, 'no wrap-up before the cutoff');
// Fix the done-so-far list during the day: reword one, take one out, add one. It stays after the day is worked out again.
{
  const items = () => page.locator('.daycard .sofar li').allInnerTexts();
  const before = await items();
  check(await page.locator('.daycard [data-act="dayEdit"]').count() === 1, 'the day-so-far card has a ✏️ Fix this list button');
  if (shots) await page.locator('.daycard').screenshot({ path: `${shots}/sofar-before.png` });
  await page.click('.daycard [data-act="dayEdit"]');
  const ed = page.locator('.daycard.editing');
  check(/Fix your day so far/.test(await ed.locator('h2').innerText()), 'the list opens for fixing');
  const rows = ed.locator('.sfrow');
  check(await rows.count() >= before.length + 2, 'every line plus empty lines to add');
  const bus = ed.locator('.sfrow', { has: page.locator('input[value*="bus stop"]') });
  await bus.locator('[data-act="soFarClear"]').click();
  check(await bus.evaluate(r => r.classList.contains('gone')), 'tapping ✕ crosses a line out');
  const report = ed.locator('input[value*="report" i]');
  await report.fill('Sent the quarterly report to my boss');
  await ed.locator('input[data-key=""]').first().fill('booked the plumber for Friday');
  if (shots) await page.locator('.daycard').screenshot({ path: `${shots}/sofar-editing.png` });
  await page.click('[data-act="soFarSave"]');
  const after = await items();
  check(!after.some(t => /bus stop/.test(t)), 'the line taken out is gone');
  check(after.includes('Sent the quarterly report to my boss'), 'the reworded line shows your words');
  check(after.includes('Booked the plumber for Friday'), 'the added line shows');
  check(/Your words/.test(await page.locator('.daycard .source').innerText()), 'the card marks it as your words');
  if (shots) await page.locator('.daycard').screenshot({ path: `${shots}/sofar-fixed.png` });
  // Reload: the list is worked out again from the entries, and the fixes are still there.
  await page.reload(); await page.waitForSelector('.daycard .sofar');
  const again = await items();
  check(!again.some(t => /bus stop/.test(t)) && again.includes('Sent the quarterly report to my boss') && again.includes('Booked the plumber for Friday'),
    'fixes stay after a reload');
  const d = await page.evaluate(async () => { const m = await __dvGet('dv.meta'); return m && m.dayEdits; });
  const today = Object.keys(d || {}).pop();
  check(d && d[today] && d[today].items && d[today].items.drop.length === 1 && Object.keys(d[today].items.fix).length === 1 && d[today].items.add.length === 1,
    'fixes are saved by line, not as a frozen list');
  // Back to automatic brings the original list back.
  await page.click('.daycard [data-act="dayEdit"]');
  await page.click('[data-act="soFarReset"]');
  check(JSON.stringify(await items()) === JSON.stringify(before), 'Back to automatic restores the original list');
}
// Leave the app open (or come back to it) across the cutoff: the card updates without a reload.
await page.clock.setFixedTime(atHour(21, 5));
await page.evaluate(async () => document.dispatchEvent(new Event('visibilitychange')));
check(/Your day$/.test(await page.locator('.daycard h2').innerText()) && await page.locator('.wrapcard').count() === 1,
  'coming back after 9 PM switches to "Your day" and the wrap-up');
if (shots) await page.screenshot({ path: `${shots}/today-sofar.png`, fullPage: true });

await page.clock.setFixedTime(atHour(21, 30));
await page.reload();

// Today: day card
const card = page.locator('.daycard');
check(await card.count() === 1, 'Today shows the Day at a glance card');
const summary = await card.locator('.summary').innerText();
check(/day, mostly/.test(summary) && /Main things:/.test(summary), `crisp summary: "${summary}"`);
check(await card.locator('.top3 li').count() === 3, 'top 3 has three items');
check(/finished the quarterly report/i.test(await card.locator('.top3 li').first().innerText()), 'the called-out report is #1');
check(await page.locator('.entry .chip.mood').count() === 5, 'each entry shows a mood chip');
check(/Your day$/.test(await card.locator('h2').innerText()), 'after 9 PM the card says "Your day"');
check(await page.locator('.wrapcard').count() === 1, 'wrap-up card shows after the cutoff');
check(/A week ago/.test(await page.locator('.otd').innerText()), 'On this day shows a week ago');
if (shots) await page.screenshot({ path: `${shots}/today.png`, fullPage: true });

// Open loops: "need to call the dentist" with a hint from the next day
const loops = page.locator('.loopscard');
check(/Call the dentist/.test(await loops.innerText()), 'open loop found from "I need to"');
check(/Looks done: .Called the dentist/.test(await loops.innerText()), 'a later entry hints the loop is done');
if (shots) await loops.screenshot({ path: `${shots}/loops.png` });
await loops.locator('[data-act="loopDone"]').first().click();
check(await page.locator('.loopscard').count() === 0, 'tapping ✓ closes the loop');
check(/Call the dentist/.test(await card.locator('.top3').innerText()), 'a closed loop can join the top 3');
await page.locator('.toast [data-act="loopUndo"]').click();
check(await page.locator('.loopscard').count() === 1, 'Undo reopens the loop');
check(await page.locator('.loopscard li').count() === 1, 'past events and garbled phrases are not open loops');
// Fix the wording of a loop
await page.locator('.loopscard [data-act="loopEdit"]').first().click();
await page.fill('#loopEditText', 'Call the dentist about the cleaning');
await page.click('[data-act="loopEditSave"]');
check(/Call the dentist about the cleaning/.test(await page.locator('.loopscard').innerText()), 'a loop\'s wording can be fixed');
if (shots) await page.locator('.loopscard').screenshot({ path: `${shots}/loops-edited.png` });

// Remembered fixes: correct once, tap Always fix
const kit = page.locator('.entry', { hasText: 'anger kit' }).first();
await kit.locator('[data-act="edit"]').click();
await page.fill('#editText', 'Took my younger kid to the soccer class.');
await page.click('[data-act="saveEdit"]');
check(/Fixed “anger kit”/.test(await page.locator('#toast').innerText()), 'edit offers Always fix');
await page.locator('.toast [data-act="addFix"]').click();
const fixed = await page.evaluate(async () => (await __dvGet('dv.entries')).filter(e => /younger kid/.test(e.text)).length);
check(fixed === 2, 'the fix is applied to the other entry that had it');
await page.fill('#draft', 'Picked up the anger kit from practice.');
await page.click('#saveEntry');
check(await page.locator('.entry', { hasText: 'Picked up the younger kid' }).count() === 1, 'new entries get the fix on save');

// Edit the day's summary and top 3 in place; the video uses your words
await card.locator('[data-act="dayEdit"]').click();
check(await page.locator('#editSummary').count() === 1 && await page.locator('.top3in').count() === 3, 'Edit opens the summary and three top-3 boxes');
await page.fill('#editSummary', 'Big win at work, and a calm evening at home.');
await page.fill('#editTop2', 'Movie night with my wife');
if (shots) await page.screenshot({ path: `${shots}/day-edit.png` });
await page.click('[data-act="dayEditSave"]');
check(/Big win at work, and a calm evening/.test(await card.locator('.summary').innerText()), 'your summary replaces the generated one');
check(/Movie night with my wife/.test(await card.locator('.top3').innerText()), 'your top 3 wording shows');
check(/Your words/.test(await card.innerText()), 'card shows it uses your words');
await page.reload();
check(/Big win at work/.test(await page.locator('.daycard .summary').innerText()), 'edits survive reload');
check(await page.evaluate(async () => {
  const k = new Date(); const day = k.getFullYear() + '-' + String(k.getMonth() + 1).padStart(2, '0') + '-' + String(k.getDate()).padStart(2, '0');
  const m = (await __dvGet('dv.meta')); const ents = (await __dvGet('dv.entries'));
  const items = window.Reel.plan(ents, day, window.Insights, { pins: (m.pins || {})[day], edit: m.dayEdits[day] }).beats.map(b => b.item);
  return items.includes('Movie night with my wife');
}), 'day video uses your top 3 wording');
await page.locator('.daycard [data-act="dayEdit"]').click();
await page.click('[data-act="dayEditReset"]');
check(!/Your words/.test(await page.locator('.daycard').innerText()), 'Back to automatic restores the generated summary');
await page.locator('.daycard [data-act="dayEdit"]').click();
await page.fill('#editTop2', 'Movie night with my wife');
await page.click('[data-act="dayEditSave"]');
check(/Movie night/.test(await page.locator('.daycard .top3').innerText()), 'editing only one top-3 line keeps it');
await page.locator('.daycard [data-act="dayEdit"]').click();
await page.click('[data-act="dayEditSave"]');
check(await page.evaluate(async () => Object.values((await __dvGet('dv.meta')).dayEdits).every(e => !e.summary)),
  'saving again without changes keeps the summary automatic');
await page.locator('.daycard [data-act="dayEdit"]').click();
await page.click('[data-act="dayEditReset"]');

// Pin an item to the top 3
await page.locator('.chip.done', { hasText: 'Cooked dinner' }).click();
check(/★ Cooked dinner/.test(await page.locator('.daycard .top3 li').first().innerText()), 'pinned item jumps to the top 3');
await page.locator('.chip.done', { hasText: 'Cooked dinner' }).click();

// Edit tags and mood
await page.locator('.entry').first().locator('.chip.mood').click();
check(await page.locator('.tag-editor').count() === 1, 'tapping a chip opens the tag editor');
await page.locator('.tag-editor [data-act="setMood"][data-mood="2"]').click();
await page.locator('.tag-editor [data-tag="Social"]').click();
await page.locator('.tag-editor [data-act="doneTags"]').click();
const firstChips = await page.locator('.entry').first().locator('.meta-chips').innerText();
check(/Great/.test(firstChips) && /Social/.test(firstChips), `manual mood and tag stick: ${firstChips.replace(/\s+/g, ' ')}`);
await page.reload();
check(/Social/.test(await page.locator('.entry').first().locator('.meta-chips').innerText()), 'manual tag survives reload');

// Delete with undo
const before = await page.locator('.entry').count();
await page.locator('.entry').first().locator('[data-act="askDelete"]').click();
await page.locator('[data-act="doDelete"]').click();
check(await page.locator('.entry').count() === before - 1, 'delete removes the entry');
await page.locator('.toast [data-act="undoDelete"]').click();
check(await page.locator('.entry').count() === before, 'Undo brings it back');

// Copy for Claude
await page.locator('.daycard [data-act="copyClaude"]').click();
const clip = await page.evaluate(async () => navigator.clipboard.readText());
check(/Summarize my day/.test(clip) && /quarterly report/.test(clip), 'Copy for Claude puts the day on the clipboard');

// Save a new entry gets analyzed straight away
await page.fill('#draft', 'went to the gym and felt amazing');
await page.click('#saveEntry');
check(await page.locator('.entry', { hasText: 'gym' }).locator('.chip.tag', { hasText: 'Exercise' }).count() === 1, 'a new entry is tagged on save');

// History filters
await page.click('.tabbar [data-tab="history"]');
await page.selectOption('#fTag', 'Exercise');
const found = await page.locator('#matchCount').innerText();
check(/entr(y|ies) found/.test(found), `tag filter: ${found}`);
check(await page.locator('#results .entry').count() >= 5, 'tag filter shows the walks and the gym');
await page.selectOption('#fMood', '-1');
await page.selectOption('#fTag', '');
check(await page.locator('#results .entry').count() >= 1, 'mood filter finds low entries');
await page.selectOption('#fMood', '');
await page.selectOption('#fRange', '7');
check(await page.locator('#results .daygroup .gist').count() >= 1, 'History days show a one-line gist');
if (shots) await page.screenshot({ path: `${shots}/history.png`, fullPage: true });

// Insights
await page.click('.tabbar [data-tab="insights"]');
check(await page.locator('.summary p').count() >= 2, 'week summary has lines');
check(/You journaled \d of 7 days this week/.test(await page.locator('.summary').innerText()), 'week line counts journaled days');
check(await page.locator('.mgrid.week .mtile').count() === 7, 'mood shows one face per day of the week');
check(await page.locator('.card.videos [data-act="periodVideo"]').count() === 1, 'videos card sits in Insights');
const themeText = await page.locator('.themes').innerText();
check(await page.locator('.themelist li').count() >= 2 && /Caring for the kids|Work/.test(themeText), 'top themes listed');
check(!/took a bath|made myself tea/i.test(themeText), 'routine is left out of top themes');
await page.click('.card.videos [data-act="periodVideo"]');
check(/scenes? from your week/.test(await page.locator('#reelStatus').innerText()), 'week video opens from Insights');
await page.click('[data-act="reelClose"]');
check(await page.locator('.heat td').count() === 42, 'heatmap is 7 x 6');
check(await page.locator('.habits li').count() >= 1, 'habits listed');
if (shots) await page.screenshot({ path: `${shots}/insights-week.png`, fullPage: true });
await page.click('[data-act="insPrev"]');
check(await page.locator('[data-act="insNext"]').isEnabled(), 'can step back and forward');
await page.click('[data-act="insKind"][data-kind="month"]');
// Early in a month the previous week starts in last month, which has no seeded entries: step to this month.
if (await page.locator('.mgrid.month button.mtile').count() === 0) await page.click('[data-act="insNext"]');
check(await page.locator('.mgrid.month button.mtile').count() >= 1, 'month view shows a mood calendar');
if (shots) await page.screenshot({ path: `${shots}/insights-month.png`, fullPage: true });
await page.click('[data-act="insKind"][data-kind="year"]');
check(await page.locator('.mgrid.year .mtile').count() === 12, 'year view shows a face per month');
await page.click('.card.videos [data-act="periodVideo"]');
check(/scenes? from your year/.test(await page.locator('#reelStatus').innerText()), 'year video opens');
await page.click('[data-act="reelClose"]');

// Settings: week start, CSV columns, backup v2
await page.click('.tabbar [data-tab="settings"]');
await page.click('[data-act="setWeekStart"][data-v="0"]');
check(await page.evaluate(async () => (await __dvGet('dv.meta')).weekStart === 0), 'week start saved');
const dl = page.waitForEvent('download');
await page.click('[data-act="csv"]');
const csvPath = await (await dl).path();
const csv = (await readFile(csvPath, 'utf8')).replace(/^﻿/, '');
check(csv.startsWith('date,time,weekday,hour,words,tags,mood_score,mood_label,things_done,text,id'), 'CSV has the new columns');
const dl2 = page.waitForEvent('download');
await page.click('[data-act="backup"]');
const backup = JSON.parse(await readFile(await (await dl2).path(), 'utf8'));
check(backup.version === 3 && backup.entries.some(e => e.tags && e.tags.includes('Social')), 'backup keeps your own tags');
check(backup.fixes.length === 1 && backup.wraps && backup.loops && typeof backup.dayEdits === 'object', 'backup keeps fixes, edits, wrap-ups and loops');
check(Object.values(backup.loopEdits || {}).includes('Call the dentist about the cleaning'), 'backup keeps your fixed loop wording');
await page.click('[data-act="setCutoff"][data-v="22"]');
check(await page.evaluate(async () => (await __dvGet('dv.meta')).cutoff === 22), 'cutoff setting saved');
check(/“anger kit” → “younger kid”/.test(await page.locator('.fixes').innerText()), 'Settings lists remembered fixes');
if (shots) await page.screenshot({ path: `${shots}/settings.png`, fullPage: true });
await page.click('[data-act="setCutoff"][data-v="21"]');

// Evening wrap-up: top 3, one question, answer, then the video
await page.click('.tabbar [data-tab="today"]');
await page.click('[data-act="wrapStart"]');
check(await page.locator('.reel-overlay .top3 li').count() === 3, 'wrap-up shows the top 3');
if (shots) await page.screenshot({ path: `${shots}/wrap.png` });
await page.click('[data-act="wrapNext"]');
check(await page.locator('.wrapq .q').count() === 1, 'wrap-up question shows above the mic');
if (shots) await page.screenshot({ path: `${shots}/wrap-question.png` });
await page.fill('#draft', 'Grateful for a calm dinner with my wife.');
await page.click('#saveEntry');
check(await page.locator('.reel-overlay canvas').count() === 1, 'answering opens the day video');
await page.click('[data-act="reelClose"]');
check(await page.locator('.entry', { hasText: 'Grateful' }).locator('.chip.tag', { hasText: 'Reflection' }).count() === 1, 'the answer is tagged Reflection');
check(await page.locator('.wrapcard').count() === 0 && /Wrapped up/.test(await card.innerText()), 'day shows as wrapped');

// Week story from Insights
await page.click('.tabbar [data-tab="insights"]');
await page.click('[data-act="insKind"][data-kind="week"]');
await page.click('[data-act="openStory"]');
check(await page.locator('.storybox .slide').count() === 1, 'week story opens');
if (shots) await page.screenshot({ path: `${shots}/story.png` });
for (let i = 0; i < 12 && await page.locator('[data-act="storyNext"]').isEnabled(); i++) await page.click('[data-act="storyNext"]');
await page.click('[data-act="storyVideo"]');
check(/scenes? from your week/.test(await page.locator('#reelStatus').innerText()), 'week video has a scene per day');
if (shots) await page.screenshot({ path: `${shots}/week-reel.png` });
await page.click('[data-act="reelClose"]');

// Day video: open, play a moment, record the whole thing
await page.click('.tabbar [data-tab="today"]');
await page.click('[data-act="openReel"]');
check(await page.locator('.reel-overlay canvas').count() === 1, 'Day video opens');
check(/scenes? from your day/.test(await page.locator('#reelStatus').innerText()), 'video plan has scenes');
// Style options: vibe, 15-second cut, private mode and a cover picture.
const reelStatus = () => page.locator('#reelStatus').innerText();
const secs = async () => Number(((await reelStatus()).match(/(\d+) seconds/) || [])[1]);
const fullSecs = await secs();
check(fullSecs > 25 && fullSecs < 42, `full day video is about 30 seconds plus the ending (${fullSecs} s)`);
await page.click('[data-act="reelLen"][data-v="short"]');
check(await secs() <= 16, '15 s cut is about 15 seconds');
await page.click('[data-act="reelLen"][data-v="full"]');
await page.click('[data-act="reelVibe"][data-v="trailer"]');
check(/epic music/.test(await reelStatus()) && await page.locator('[data-act="reelVibe"][data-v="trailer"][aria-pressed="true"]').count() === 1, 'Trailer vibe switches the music');
check((await page.evaluate(() => __dvGet('dv.meta'))).reelVibe === 'trailer', 'the vibe is remembered');
await page.click('[data-act="reelPriv"]');
check(/Private: none of your words/.test(await reelStatus()), 'private mode says what it hides');
if (shots) await page.screenshot({ path: `${shots}/reel-options.png` });
await page.click('[data-act="reelPriv"]');
await page.click('[data-act="reelVibe"][data-v="fun"]');
const cdl = page.waitForEvent('download', { timeout: 15000 });
await page.click('[data-act="reelCover"]');
check((await cdl).suggestedFilename().endsWith('.png'), 'cover picture is saved as a PNG');
if (shots) await page.screenshot({ path: `${shots}/reel.png` });
if (!process.env.SKIP_RECORD) {
  const vdl = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-act="reelSave"]');
  const vpath = await (await vdl).path();
  const size = (await readFile(vpath)).length;
  check(size > 50000, `video file saved (${Math.round(size / 1024)} KB)`);
  // The saved file has sound (music and jingles), not just pictures.
  const b64 = (await readFile(vpath)).toString('base64');
  const sound = await page.evaluate(async (b64) => {
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return window.Reel.hasSound(new Blob([u]));
  }, b64);
  check(sound === true, 'saved video has sound');
  await page.waitForTimeout(1500);
  check(!/without sound/.test(await page.locator('#reelStatus').innerText()), 'no "without sound" warning after saving');
}
// The cartoon day video sits beside the stick one: same plan, drawn with avatars, sets and camera moves.
await page.click('[data-act="reelKind"][data-v="cartoon"]');
check(/^Cartoon: \d+ scenes? from your day/.test(await reelStatus()), 'Cartoon video plans from the same day');
check((await page.evaluate(() => __dvGet('dv.meta'))).reelKind === 'cartoon', 'the Cartoon choice is remembered');
check(await page.locator('[data-act="reelKind"][data-v="cartoon"][aria-pressed="true"]').count() === 1, 'Cartoon button shows it is on');
await page.click('[data-act="reelPlay"]');
await page.waitForTimeout(4500);
const painted = await page.evaluate(() => { const c = document.getElementById('reelCanvas'); const d = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data; return d[3] > 0; });
check(painted, 'Cartoon video plays');
if (shots) await page.screenshot({ path: `${shots}/cartoon-reel.png` });
await page.waitForFunction(() => /Want to keep it/.test(document.getElementById('reelStatus').textContent), null, { timeout: 60000 });
if (!process.env.SKIP_RECORD) {
  await page.click('[data-act="reelLen"][data-v="short"]');
  const cvdl = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-act="reelSave"]');
  const cpath = await (await cvdl).path();
  check((await readFile(cpath)).length > 50000, 'Cartoon video saves as a file');
  const cb64 = (await readFile(cpath)).toString('base64');
  check(await page.evaluate(async (b64) => {
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return window.Reel.hasSound(new Blob([u]));
  }, cb64) === true, 'Cartoon video has sound');
  await page.click('[data-act="reelLen"][data-v="full"]');
}
await page.click('[data-act="reelKind"][data-v="stick"]');
check(!/^Cartoon/.test(await reelStatus()), 'back to the stick-figure video');
await page.click('[data-act="reelClose"]');
check(await page.locator('.reel-overlay').count() === 0, 'Day video closes');
await page.click('.tabbar [data-tab="settings"]');
// Your stick figure's look.
await page.click('[data-act="setLook"][data-k="hair"][data-v="curly"]');
await page.click('[data-act="setLook"][data-k="glasses"][data-v="1"]');
await page.click('[data-act="setLook"][data-k="color"][data-v="blue"]');
const look = (await page.evaluate(() => __dvGet('dv.meta'))).look || {};
check(look.hair === 'curly' && look.glasses === true && look.color === 'blue', 'figure look is saved');
check(await page.locator('[data-act="setLook"][data-k="hair"][data-v="curly"][aria-pressed="true"]').count() === 1, 'the look buttons show the choice');
if (shots) await page.locator('.card.look').first().screenshot({ path: `${shots}/look.png` });
// Your cartoon cast: change your cartoon's hair and outfit.
check(await page.locator('.castcard #castPreview').count() === 1, 'Settings has the cartoon cast card');
await page.click('.castcard [data-act="setAvatar"][data-k="hair"][data-v="curly"]');
await page.click('.castcard [data-act="setAvatar"][data-k="top"][data-v="green"]');
await page.click('.castcard [data-act="setAvatar"][data-k="beard"][data-v="1"]');
const av = ((await page.evaluate(() => __dvGet('dv.meta'))).avatars || {}).me || {};
check(av.hair === 'curly' && av.top === 'green' && av.beard === true, 'cartoon look is saved');
check(JSON.parse(await page.evaluate(() => backupJSON())).settings.avatars.me.top === 'green', 'backup keeps the cartoon look');
// Your kids: two by default (12 and 7), each in the cast once; the age changes their height.
check(await page.locator('.castcard [data-act="castWho"]').filter({ hasText: /Older kid · 12/ }).count() === 1 &&
  await page.locator('.castcard [data-act="castWho"]').filter({ hasText: /Younger kid · 7/ }).count() === 1, 'cast card lists your 2 kids with their ages');
await page.locator('.castcard [data-act="castWho"]').filter({ hasText: /Younger kid/ }).click();
await page.click('.castcard [data-act="kidAge"][data-v="1"]');
await page.click('.castcard [data-act="kidGender"][data-v="girl"]');
const kidsM = (await page.evaluate(() => __dvGet('dv.meta'))).kids || [];
check(kidsM.length === 2 && kidsM[1].age === 8 && kidsM[1].gender === 'girl', 'kid age and boy/girl are saved');
await page.click('.castcard [data-act="kidAge"][data-v="-1"]');
if (shots) await page.locator('.castcard').screenshot({ path: `${shots}/cast.png` });

// Entries land on the day you say them, even after looking at an earlier day.
const todayCount = async () => page.evaluate(async () => {
  const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (await __dvGet('dv.entries')).filter(e => { const x = new Date(e.ts); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` === k; }).length;
});
await page.click('.tabbar [data-tab="history"]');
await page.locator('[data-act="openDay"]').nth(1).click();
check(await page.locator('.pastday').count() === 1, 'an earlier day shows a clear "you are on" notice');
await page.fill('#draft', 'Testing the save button label');
await page.dispatchEvent('#draft', 'input');
check(/^Save to /.test(await page.locator('#saveEntry').innerText()), 'Save button names the earlier day');
await page.click('[data-act="clearDraft"]');
await page.click('.tabbar [data-tab="history"]');
await page.click('.tabbar [data-tab="today"]');
check(await page.locator('.day-nav h2').innerText() === 'Today' && await page.locator('.pastday').count() === 0, 'tapping the Today tab goes back to today');
const nToday = await todayCount();
await page.fill('#draft', 'Did the laundry after dinner');
await page.dispatchEvent('#draft', 'input');
await page.click('#saveEntry');
check(await todayCount() === nToday + 1, 'an entry saved from the Today tab lands on today');
await page.click('[data-act="prevDay"]');
await page.evaluate(async () => document.dispatchEvent(new Event('visibilitychange')));
check(await page.locator('.day-nav h2').innerText() === 'Today', 'coming back to the app shows today');
// An entry said today but filed on yesterday (the old bug) gets a one-tap fix.
await page.evaluate(async () => {
  const list = (await __dvGet('dv.entries'));
  const said = new Date(); const filed = new Date(said); filed.setDate(filed.getDate() - 1);
  list.push({ id: said.getTime().toString(36) + 'abcde', ts: filed.toISOString(), text: 'Walked the dog, said today but filed yesterday.' });
  await __dvSet('dv.entries', list);
});
await page.reload();
const mis = page.locator('.misfiled');
check(await mis.count() === 1 && /1 entry was saved to an earlier day/.test(await mis.innerText()), 'mis-filed entry is spotted');
if (shots) await mis.screenshot({ path: `${shots}/misfiled.png` });
const before2 = await todayCount();
await mis.locator('[data-act="moveMisfiled"]').click();
check(await todayCount() === before2 + 1 && await page.locator('.misfiled').count() === 0, 'Move puts it on the day it was said');

// K2: one more question after an entry
await page.click('.tabbar [data-tab="today"]');
await page.fill('#draft', 'Long stressful day at work, the boss was angry about the deadline.');
await page.dispatchEvent('#draft', 'input');
await page.click('#saveEntry');
check(/work feel heavy/.test(await page.locator('.followq').innerText().catch(() => '')), 'a follow-up question shows after saving');
if (shots) await page.screenshot({ path: `${shots}/followup.png` });
await page.fill('#draft', 'The release slipped again and nobody told me.');
await page.dispatchEvent('#draft', 'input');
await page.click('#saveEntry');
check(await page.locator('.followq').count() === 0 && await page.locator('.entry .fq', { hasText: 'work feel heavy' }).count() === 1, 'the answer is saved with its question');
await page.fill('#draft', 'Another hard day at work, my manager was frustrated.');
await page.dispatchEvent('#draft', 'input');
await page.click('#saveEntry');
check(!/work feel heavy/.test(await page.locator('.followq').innerText().catch(() => '')), 'the same question is not asked twice in a month');
await page.click('[data-act="followSkip"]').catch(() => {});
check(await page.locator('.followq').count() === 0, 'Skip clears the question');
await page.click('.tabbar [data-tab="settings"]');
await page.click('[data-act="setFollow"][data-v="0"]');
await page.click('.tabbar [data-tab="today"]');
await page.fill('#draft', 'Took the kids to the park and it was lovely.');
await page.dispatchEvent('#draft', 'input');
await page.click('#saveEntry');
check(await page.locator('.followq').count() === 0, 'follow-up questions can be turned off');
await page.click('.tabbar [data-tab="settings"]');
await page.click('[data-act="setFollow"][data-v="1"]');

// K4: "How did it go?" for a plan mentioned yesterday
await page.evaluate(async () => {
  const list = (await __dvGet('dv.entries'));
  const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(19, 0, 0, 0);
  list.push({ id: 'cb1', ts: y.toISOString(), text: 'Parent teacher meeting tomorrow evening, a bit nervous.' });
  await __dvSet('dv.entries', list);
});
await page.reload();
const cb = page.locator('.callbacks');
check(await cb.count() === 1 && /Parent teacher meeting/.test(await cb.innerText()), 'a plan from yesterday shows under How did it go?');
if (shots) await cb.screenshot({ path: `${shots}/callbacks.png` });
await cb.locator('[data-act="cbTell"]').first().click();
check(/You mentioned “parent teacher meeting”/.test(await page.locator('.followq').innerText()), 'Tell me asks about it above the mic');
await page.fill('#draft', 'It went well, the teacher said she is doing great in reading.');
await page.dispatchEvent('#draft', 'input');
await page.click('#saveEntry');
check(await page.locator('.callbacks').count() === 0 && await page.evaluate(async () => (await __dvGet('dv.meta')).callbacks.cb1 !== undefined || Object.keys((await __dvGet('dv.meta')).callbacks).some(k => k.startsWith('cb1|'))), 'answering closes the callback');
await page.click('[data-act="followSkip"]').catch(() => {});

// K5: backup status on Today
check(/Backed up today/.test(await page.locator('.backupline').innerText().catch(() => '')), 'Today shows how fresh the backup is');

// K3: mood patterns show their days
await page.click('.tabbar [data-tab="insights"]');
await page.click('[data-act="insKind"][data-kind="month"]');
const lk = page.locator('ul.links li');
check(await lk.count() >= 1 && await page.locator('details.seedays').count() >= 1, 'mood patterns list the days behind them');

// K1: Year Wrapped
await page.click('[data-act="insKind"][data-kind="year"]');
await page.click('[data-act="openWrapped"]');
check(/Wrapped/.test(await page.locator('.storybox .slide').innerText()), 'Year Wrapped opens');
if (shots) await page.screenshot({ path: `${shots}/wrapped.png` });
let wrappedText = '';
for (let i = 0; i < 15 && await page.locator('[data-act="storyNext"]').isEnabled(); i++) {
  await page.click('[data-act="storyNext"]');
  wrappedText += await page.locator('.storybox .slide').innerText() + '\n';
}
check(/You were/i.test(wrappedText) && /Where your year went/i.test(wrappedText) && /By the numbers/i.test(wrappedText), 'Wrapped has persona, themes and numbers');
await page.click('[data-act="wrappedVideo"]');
check(/scenes? from your year/.test(await page.locator('#reelStatus').innerText()), 'Wrapped ends with the year video');
await page.click('[data-act="reelClose"]');
await page.click('.tabbar [data-tab="today"]');
check(await page.locator('[data-act="openWrapped"]').count() === 0, 'the Wrapped banner goes away once seen');

// K8: Ask your journal
await page.click('.tabbar [data-tab="history"]');
check(await page.locator('.askcard .chip').count() >= 4, 'Ask your journal shows example questions');
await page.fill('#askInput', 'When did I last call the dentist?');
await page.press('#askInput', 'Enter');
check(/^Last on /.test(await page.locator('.askanswer .ans').innerText().catch(() => '')), 'asking "when did I last…" gives a date');
check(/dentist/i.test(await page.locator('.askrows').innerText()), 'the answer shows the words behind it');
if (shots) await page.locator('.askcard').screenshot({ path: `${shots}/ask.png` });
await page.click('[data-act="askClear"]');
await page.locator('.askcard .chip', { hasText: 'What did I do last week?' }).click();
check(/You journaled \d+ days? last week/.test(await page.locator('.askanswer .ans').innerText()), 'example question: what did I do last week');
await page.fill('#askInput', 'How often did I go for a walk this month?');
await page.press('#askInput', 'Enter');
check(/^On \d+ days? this month/.test(await page.locator('.askanswer .ans').innerText()), 'how often counts days');
await page.locator('.askrows [data-act="openDay"]').first().click();
check(await page.locator('.recorder').count() === 1, 'tapping a date opens that day');

// K10: theme threads
await page.click('.tabbar [data-tab="insights"]');
await page.click('[data-act="insKind"][data-kind="month"]');
await page.locator('.themebtn').first().click();
const sheetBox = page.locator('.reel-box.sheet.tall');
check(/Came up on \d+ days?/.test(await sheetBox.innerText()) && /Month by month/.test(await sheetBox.innerText()), 'tapping a theme opens its story');
check(/It started with/.test(await sheetBox.innerText()), 'the theme story says when it started');
if (shots) await page.screenshot({ path: `${shots}/theme.png` });
await page.click('[data-act="sheetClose"]');
check(await page.locator('.reel-box.sheet.tall').count() === 0, 'the theme story closes');

// K7: people
const ppl = page.locator('.card.people');
check(await ppl.count() === 1, 'Insights has a People card');
await page.fill('#personInput', 'my wife');
await page.press('#personInput', 'Enter');
check(/My wife/.test(await page.locator('.peoplelist').innerText().catch(() => '')), 'adding "my wife" lists her with this month\'s mentions');
await page.locator('.personbtn', { hasText: 'My wife' }).click();
check(/Came up on \d+ days?/.test(await sheetBox.innerText()) && /Recent mentions/.test(await sheetBox.innerText()), 'a person page shows how often and recent mentions');
check(/movie/i.test(await sheetBox.innerText()), 'the person page shows what was said');
if (shots) await page.screenshot({ path: `${shots}/person.png` });
await page.click('[data-act="sheetClose"]');
await page.fill('#personInput', 'Ravi');
await page.press('#personInput', 'Enter');
check(await page.evaluate(async () => (await __dvGet('dv.meta')).people.length === 2), 'people are saved');
await page.locator('.card.people [data-act="openPerson"]', { hasText: 'Ravi' }).first().click();
await page.click('[data-act="personRemove"]');
check(await page.evaluate(async () => (await __dvGet('dv.meta')).people.length === 1), 'a person can be removed');

// K11: morning intention, then the wrap-up asks about it
await page.clock.setFixedTime(atHour(9));
await page.goto(base);
await page.waitForSelector('.recorder');
check(await page.locator('.intentcard').count() === 1, 'in the morning Today asks for an intention');
await page.fill('#intentInput', 'I want to finish the slides for Friday');
await page.press('#intentInput', 'Enter');
check(/Today I want to: Finish the slides for Friday/.test(await page.locator('.intentline').innerText().catch(() => '')), 'the intention shows on Today');
if (shots) await page.screenshot({ path: `${shots}/intention.png` });
await page.evaluate(async () => {
  const m = await __dvGet('dv.meta');
  const d = new Date(); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (m.wraps) delete m.wraps[k];
  await __dvSet('dv.meta', m);
});
await page.clock.setFixedTime(atHour(21, 40));
await page.goto(base);
await page.waitForSelector('.recorder');
await page.click('[data-act="wrapStart"]');
check(/This morning you wanted to/.test(await page.locator('.intentask').innerText().catch(() => '')), 'the wrap-up asks if the intention happened');
await page.click('[data-act="intentNotYet"]');
await page.click('[data-act="wrapClose"]');
check(/Finish the slides for Friday/.test(await page.locator('.loopscard').innerText().catch(() => '')) && /intention from/.test(await page.locator('.loopscard').innerText()), '"Not yet" moves it to open loops');
await page.locator('.loopscard li', { hasText: 'Finish the slides' }).locator('[data-act="loopDone"]').click();
check(await page.locator('.loopscard li', { hasText: 'Finish the slides' }).count() === 0, 'the intention loop can be closed');

// Share Year Wrapped as a picture
await page.click('.tabbar [data-tab="insights"]');
await page.click('[data-act="insKind"][data-kind="year"]');
await page.click('[data-act="openWrapped"]');
const picDl = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
await page.click('[data-act="wrappedShare"]');
const pic = await picDl;
if (pic) {
  const fp = await pic.path();
  const { statSync } = await import('node:fs');
  check(/wrapped\.png$/.test(pic.suggestedFilename()) && statSync(fp).size > 30000, `Wrapped picture saved (${Math.round(statSync(fp).size / 1024)} KB)`);
  if (shots) { const { copyFileSync } = await import('node:fs'); copyFileSync(fp, `${shots}/wrapped-share.png`); }
} else check(false, 'Wrapped picture saved');
await page.click('[data-act="storyClose"]');

// Updates: a newer version on the server shows a bar (or refreshes when idle)
check(/App version \d{4}\./.test(await (async () => { await page.click('.tabbar [data-tab="settings"]'); return page.locator('#app').innerText(); })()), 'Settings shows the app version');
await page.click('.tabbar [data-tab="today"]');
await page.route('**/version.js?*', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: "self.DV_VERSION = '2099.01.01.1';" }));
await page.fill('#draft', 'Half-written thought');
await page.dispatchEvent('#draft', 'input');
await page.evaluate(async () => document.dispatchEvent(new Event('visibilitychange')));
await page.waitForSelector('#updbar', { timeout: 5000 }).catch(() => {});
check(await page.locator('#updbar').count() === 1, 'a newer version shows "New version ready" while you are typing');
await page.fill('#draft', '');
await page.dispatchEvent('#draft', 'input');
const nav = page.waitForEvent('framenavigated', { timeout: 8000 }).then(() => true).catch(() => false);
await page.click('#updNow');
check(await nav, 'Update now refreshes the app');
await page.waitForLoadState('load');
await page.unroute('**/version.js?*');

// Wide layout overflow check
const overflow = await page.evaluate(async () => document.documentElement.scrollWidth > window.innerWidth + 1);
check(!overflow, 'no sideways scrolling');

// ---------- This batch: F4 quick capture, K6 forgiving streak, K12 best weekday, K13 lift ideas, K14 sleep ----------
{
  const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
  const pg = await ctx2.newPage();
  pg.on('pageerror', e => errors.push('batch: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error') errors.push('batch: ' + m.text()); });
  await pg.clock.setFixedTime(atHour(19, 30));
  // 6 weeks of entries, then a 3-day gap before today. Saturdays are great; some low days bounce back after a walk.
  const list = [];
  const mk2 = (daysAgo, h, text) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, 0);
    list.push({ id: `b${daysAgo}-${h}`, ts: d.toISOString(), text });
  };
  for (let i = 4; i <= 45; i++) {
    const dow = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i).getDay();
    if (dow === 6) { mk2(i, 10, 'Great day, so happy, lovely time with the kids at the park.'); continue; }
    if (i % 6 === 0) { mk2(i, 8, 'Slept badly, kept waking up.'); mk2(i, 13, 'Awful day, so stressed and exhausted.'); mk2(i, 19, 'Went for an evening walk.'); continue; }
    if (i % 6 === 5) { mk2(i, 12, 'Great day, feeling happy and calm.'); continue; }
    mk2(i, 8, 'Slept well, about 8 hours of sleep.'); mk2(i, 12, 'Work was fine.');
  }
  await pg.goto(base + 'manifest.webmanifest');
  await pg.evaluate((e) => { localStorage.setItem('dv.entries', JSON.stringify(e)); localStorage.setItem('dv.meta', JSON.stringify({ lastBackup: new Date().toISOString(), intentOn: false, followUps: false })); }, list);

  // F4: ?new=1 opens on Today with the cursor in the text box, and tidies the address
  await pg.goto(base + '?new=1');
  await pg.waitForSelector('.recorder');
  check(await pg.evaluate(() => document.activeElement && document.activeElement.id === 'draft'), 'F4: ?new=1 puts the cursor in the text box');
  check(!/new=/.test(pg.url()), 'F4: the quick capture link is tidied from the address');

  // K6: Welcome back after a gap, never guilt
  check(/Welcome back/.test(await pg.locator('.card.welcome').innerText().catch(() => '')), 'K6: Welcome back shows after 3 days away');
  if (shots) await pg.screenshot({ path: `${shots}/welcome.png` });

  // Catch-up: the Welcome back card offers the missed days as one-tap buttons
  const wbChips = await pg.locator('.card.missed [data-act="catchUp"]').count();
  check(wbChips === 3, `Catch-up: after time away, the ${wbChips} missed days are one tap away`);
  await pg.click('[data-act="missedSkip"]');
  check(await pg.locator('.card.missed').count() === 0, 'Catch-up: Not now hides the missed days until tomorrow');

  // K13: a low evening shows one lift idea from your own past
  await pg.fill('#draft', 'Awful day, so stressed and exhausted. Everything went wrong.');
  await pg.dispatchEvent('#draft', 'input');
  await pg.click('#saveEntry');
  check(await pg.locator('.card.welcome').count() === 0, 'K6: Welcome back goes away once you log');
  const lift = await pg.locator('.liftcard').innerText().catch(() => '');
  check(/On past low days, a walk came before a better next day/.test(lift), `K13: lift idea on a low evening: "${lift.split('\n')[1] || lift}"`);
  if (shots) await pg.locator('.liftcard').screenshot({ path: `${shots}/lift.png` }).catch(() => {});
  await pg.click('[data-act="liftDismiss"]');
  check(await pg.locator('.liftcard').count() === 0, 'K13: the lift idea can be hidden for today');
  check(/days? logged in/.test(await pg.locator('.rhythm').innerText().catch(() => '')), 'K6: Today shows days logged this month');

  await pg.click('.tabbar [data-tab="history"]');
  check(await pg.locator('.stats.four .stat').count() === 4 && /day run/.test(await pg.locator('.stats').innerText()), 'K6: History shows days this month and the forgiving run');

  // K12 + K14 in Insights, last month
  await pg.click('.tabbar [data-tab="insights"]');
  await pg.click('[data-act="insKind"][data-kind="month"]');
  await pg.click('[data-act="insPrev"]');
  const wd = await pg.locator('.card.weekdays').innerText().catch(() => '');
  check(/Your best days are usually Saturdays/.test(wd) && await pg.locator('.wdbars .wdb').count() === 7, 'K12: best day of the week with 7 bars');
  if (shots) await pg.locator('.card.weekdays').screenshot({ path: `${shots}/weekday.png` }).catch(() => {});
  const sl = await pg.locator('.sleepcard').innerText().catch(() => '');
  check(/You talked about sleep on \d+ days/.test(sl) && /After a poor night, your days were mostly/.test(sl), 'K14: sleep and mood card');
  check(/A poor night's sleep/.test((await pg.locator('.links').allInnerTexts()).join(' ')), 'K14: poor sleep joins "What weighs on you"');
  if (shots) await pg.locator('.sleepcard').screenshot({ path: `${shots}/sleep.png` }).catch(() => {});

  // F4: coming back after 10+ minutes lands on Today
  await pg.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await pg.clock.setFixedTime(atHour(19, 45));
  await pg.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  check(await pg.locator('.recorder').count() === 1, 'F4: after 10+ minutes away the app opens on Today, ready to talk');
  const ov = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!ov, 'batch screens: no sideways scrolling');
  await ctx2.close();
}

// Catching up on missed days: a missed-days card with one-tap days, and Today / Yesterday / Pick a date above the mic
{
  const ctx3 = await browser.newContext({ ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
  await ctx3.addInitScript(() => {
    const open = () => new Promise((res, rej) => { const r = indexedDB.open('daily-voice', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    window.__dvGet = async (k) => { const db = await open(); return new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => { res(r.result); db.close(); }; }); };
  });
  const pg = await ctx3.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  await pg.clock.setFixedTime(atHour(13));
  const kOf = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const list = [];
  for (const i of [0, 3, 4, 5, 6]) list.push({ id: `c${i}`, ts: new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 9, 0).toISOString(), text: 'Took the kid to the bus stop, then work.' });
  await pg.goto(base + 'manifest.webmanifest');
  await pg.evaluate((e) => { localStorage.setItem('dv.entries', JSON.stringify(e)); localStorage.setItem('dv.meta', JSON.stringify({ lastBackup: new Date().toISOString(), intentOn: false, followUps: false })); }, list);
  await pg.goto(base);
  await pg.waitForSelector('.recorder');
  const card = await pg.locator('.card.missed').innerText().catch(() => '');
  check(/Nothing for \w+ or yesterday\./.test(card) && await pg.locator('.card.missed [data-act="catchUp"]').count() === 2, `Catch-up: card names the 2 missed days: "${card.split('\n')[0]}"`);
  check(await pg.locator('.daychips .chip').count() === 3 && /Today/.test(await pg.locator('.daychips .chip.on').innerText()), 'Catch-up: Today / Yesterday / Pick a date sit above the mic, Today chosen');
  if (shots) await pg.screenshot({ path: `${shots}/catchup-today.png` });

  // One tap on a missed day: ready to record for that day
  await pg.click(`.card.missed [data-day="${kOf(2)}"]`);
  check(/📅/.test(await pg.locator('.daychips .chip.on').innerText()) && await pg.locator('.pastday').count() === 1, 'Catch-up: tapping a missed day switches the recorder to it');
  await pg.fill('#draft', 'Long day at work, then a walk in the evening.');
  await pg.dispatchEvent('#draft', 'input');
  check(/^Save to /.test(await pg.locator('#saveEntry').innerText()), 'Catch-up: Save button names the day');
  if (shots) await pg.screenshot({ path: `${shots}/catchup-pastday.png` });
  await pg.click('#saveEntry');
  const onDay = async (n) => pg.evaluate(async (k) => (await __dvGet('dv.entries')).filter(e => { const x = new Date(e.ts); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` === k; }).length, kOf(n));
  check(await onDay(2) === 1, 'Catch-up: the entry is saved on the missed day (local date)');
  check(/Saved to/.test(await pg.locator('#toast').innerText()), 'Catch-up: toast says which day it went to');
  await pg.click('#toast [data-act="goToday"]');
  check(await pg.locator('.card.missed [data-act="catchUp"]').count() === 1, 'Catch-up: the card now shows only the day still missing');

  // Yesterday chip
  await pg.click('.daychips [data-day="' + kOf(1) + '"]');
  check(/Yesterday/.test(await pg.locator('.daychips .chip.on').innerText()) && /Save to yesterday|Save to/.test(await pg.locator('#saveEntry').innerText()), 'Catch-up: Yesterday chip switches the day');
  await pg.fill('#draft', 'Did the laundry and the dishwasher.');
  await pg.dispatchEvent('#draft', 'input');
  await pg.click('#saveEntry');
  check(await onDay(1) === 1, 'Catch-up: Yesterday chip saves to yesterday');

  // Pick a date (the iPhone date wheel sets the hidden input)
  await pg.locator('#pickDate').fill(kOf(9));
  check(await pg.locator('.pastday').count() === 1 && await pg.locator('.daychips .datechip.on').count() === 1, 'Catch-up: Pick a date switches to that day');
  if (shots) await pg.screenshot({ path: `${shots}/catchup-picked.png` });
  await pg.click('.daychips [data-day="' + kOf(0) + '"]');
  check(await pg.locator('.pastday').count() === 0 && await pg.locator('.card.missed').count() === 0, 'Catch-up: back on Today, and all caught up means no card');

  const ov = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!ov, 'Catch-up: no sideways scrolling');
  await ctx3.close();
}

// Ideas under the mic (F5) and your own tags (tag check in Settings)
{
  const ctx4 = await browser.newContext({ ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
  const pg = await ctx4.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // A weekday afternoon, so "How did work go today?" fits when work hasn't come up.
  const wd = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (wd.getDay() === 0 || wd.getDay() === 6) wd.setDate(wd.getDate() - 1);
  const dayAt = (back, h) => new Date(wd.getFullYear(), wd.getMonth(), wd.getDate() - back, h, 0).toISOString();
  await pg.clock.setFixedTime(new Date(wd.getFullYear(), wd.getMonth(), wd.getDate(), 14, 0));
  const list = [];
  for (let i = 1; i <= 12; i++) list.push({ id: `k${i}`, ts: dayAt(i, 8), text: 'Took the kids to school, then a long meeting at work.' });
  for (let i = 1; i <= 4; i++) list.push({ id: `v${i}`, ts: dayAt(i, 18), text: 'Volunteered at the shelter with the dogs.' });
  list.push({ id: 't0', ts: dayAt(0, 9), text: 'Did the laundry.' });
  await pg.goto(base + 'manifest.webmanifest');
  await pg.evaluate((e) => { localStorage.setItem('dv.entries', JSON.stringify(e)); localStorage.setItem('dv.meta', JSON.stringify({ lastBackup: new Date().toISOString(), intentOn: false, followUps: false, missedSkip: '' })); }, list);
  await pg.goto(base);
  await pg.waitForSelector('.recorder');
  const idea1 = await pg.locator('#ideaText').innerText().catch(() => '');
  check(idea1 === 'How are you feeling right now?', `F5: the first idea fits what's missing today: "${idea1}"`);
  if (shots) await pg.screenshot({ path: `${shots}/mic-idea.png` });
  await pg.click('#micIdea');
  const idea2 = await pg.locator('#ideaText').innerText();
  check(idea2 === 'How did work go today?' && idea2 !== idea1, `F5: tapping shows another idea: "${idea2}"`);
  await pg.fill('#draft', 'Feeling good, work went fine.');
  await pg.dispatchEvent('#draft', 'input');
  await pg.click('#saveEntry');
  const idea3 = await pg.locator('#ideaText').innerText();
  check(idea3 !== 'How are you feeling right now?' && idea3 !== 'How did work go today?', `F5: after saving, ideas move on: "${idea3}"`);

  // Tag check
  await pg.click('.tabbar [data-tab="settings"]');
  const chk = await pg.locator('.tagcheck').innerText();
  check(/Kids came up in 12 entries/.test(chk), 'Tags: tag check suggests a Kids tag');
  check(/“volunteered” came up in 4 entries/.test(chk), 'Tags: tag check spots a word in untagged entries');
  if (shots) await pg.locator("#tagsCard").screenshot({ path: `${shots}/tags-check.png` });
  await pg.click('.tagcheck [data-act="tagOn"][data-tag="Kids"]');
  check(await pg.locator('.tagrows .tagname', { hasText: 'Kids' }).count() === 1, 'Tags: Kids turns on from the suggestion');
  // Add "volunteered" as its own tag straight from the suggestion
  const sugg = pg.locator('.tagsugg li', { hasText: 'volunteered' });
  await sugg.locator('select').selectOption('__new');
  await sugg.locator('[data-act="tagSuggestWord"]').click();
  check(await pg.locator('.tagrows .tagname', { hasText: 'Volunteered' }).count() === 1, 'Tags: a word can become its own tag');
  // Teach Work a word
  await pg.click('.tagname[data-tag="Work"]');
  await pg.fill('#tagWord', 'retro');
  await pg.click('[data-act="tagWordAdd"][data-tag="Work"]');
  check(await pg.locator('[data-act="tagWordDrop"][data-word="retro"]').count() === 1, 'Tags: your own word shows under the tag');
  // Hide Learning
  await pg.click('.tagname[data-tag="Learning"]');
  await pg.click('[data-act="tagOff"][data-tag="Learning"]');
  check(await pg.locator('.tagrows .tagname[data-tag="Learning"]').count() === 0 && await pg.locator('[data-act="tagOn"][data-tag="Learning"]').count() === 1, 'Tags: a hidden tag moves to More tags');
  if (shots) await pg.locator("#tagsCard").screenshot({ path: `${shots}/tags-list.png` });
  const ov = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!ov, 'Tags: no sideways scrolling');

  // Survives a reload, and the entries use the new tags
  await pg.reload();
  await pg.waitForSelector('.recorder');
  await pg.click('.tabbar [data-tab="history"]');
  await pg.selectOption('#fTag', 'Kids');
  const kidsHits = await pg.locator('.entry').count();
  check(kidsHits === 12, `Tags: History filter finds Kids entries after a reload (${kidsHits})`);
  await pg.selectOption('#fTag', 'Volunteered');
  check(await pg.locator('.entry').count() === 4, 'Tags: your own tag tags old entries too');
  const opts = await pg.locator('#fTag option').allInnerTexts();
  check(!opts.includes('Learning'), 'Tags: hidden tags leave the filter list');
  // Backup carries the tag choices
  const bk = await pg.evaluate(() => JSON.parse(backupJSON()).settings.tagPrefs);
  check(bk && bk.on.includes('Kids') && bk.custom.includes('Volunteered') && bk.off.includes('Learning'), 'Tags: the backup file keeps your tag choices');
  await ctx4.close();
}

check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
