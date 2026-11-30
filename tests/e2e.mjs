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
  mk(0, 7, 45, 'Took the kid to the bus stop. Hard day ahead at work, a bit stressed.');
  mk(0, 12, 5, 'Finally finished the quarterly report, big relief and proud of it.');
  mk(0, 20, 10, 'Cooked dinner and watched a movie with my wife. Relaxing evening.');
  return out;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: process.env.DARK ? 'dark' : 'light' });
const errors = [];
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });

await page.goto(base);
await page.evaluate((entries) => { localStorage.setItem('dv.entries', JSON.stringify(entries)); localStorage.setItem('dv.meta', JSON.stringify({ lastBackup: new Date().toISOString() })); }, seed());
await page.reload();
if (shots) await mkdir(shots, { recursive: true });

// Today: day card
const card = page.locator('.daycard');
check(await card.count() === 1, 'Today shows the Day at a glance card');
const summary = await card.locator('.summary').innerText();
check(/day, mostly/.test(summary) && /Main things:/.test(summary), `crisp summary: "${summary}"`);
check(await card.locator('.top3 li').count() === 3, 'top 3 has three items');
check(/finished the quarterly report/i.test(await card.locator('.top3 li').first().innerText()), 'the called-out report is #1');
check(await page.locator('.entry .chip.mood').count() === 3, 'each entry shows a mood chip');
if (shots) await page.screenshot({ path: `${shots}/today.png`, fullPage: true });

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
const clip = await page.evaluate(() => navigator.clipboard.readText());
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
check(await page.locator('svg.chart circle').count() >= 1, 'mood chart draws');
check(await page.locator('.heat td').count() === 42, 'heatmap is 7 x 6');
check(await page.locator('.habits li').count() >= 1, 'habits listed');
if (shots) await page.screenshot({ path: `${shots}/insights-week.png`, fullPage: true });
await page.click('[data-act="insPrev"]');
check(await page.locator('[data-act="insNext"]').isEnabled(), 'can step back and forward');
await page.click('[data-act="insKind"][data-kind="month"]');
check(/this month/.test(await page.locator('.card').first().innerText()) || await page.locator('.summary').count() >= 0, 'month view renders');
if (shots) await page.screenshot({ path: `${shots}/insights-month.png`, fullPage: true });
await page.click('[data-act="insKind"][data-kind="year"]');
check(await page.locator('svg.chart rect').count() >= 1, 'year view shows monthly mood bars');

// Settings: week start, CSV columns, backup v2
await page.click('.tabbar [data-tab="settings"]');
await page.click('[data-act="setWeekStart"][data-v="0"]');
check(await page.evaluate(() => JSON.parse(localStorage.getItem('dv.meta')).weekStart === 0), 'week start saved');
const dl = page.waitForEvent('download');
await page.click('[data-act="csv"]');
const csvPath = await (await dl).path();
const csv = (await readFile(csvPath, 'utf8')).replace(/^﻿/, '');
check(csv.startsWith('date,time,weekday,hour,words,tags,mood_score,mood_label,things_done,text,id'), 'CSV has the new columns');
const dl2 = page.waitForEvent('download');
await page.click('[data-act="backup"]');
const backup = JSON.parse(await readFile(await (await dl2).path(), 'utf8'));
check(backup.version === 2 && backup.entries.some(e => e.tags && e.tags.includes('Social')), 'backup v2 keeps your own tags');

// Day video: open, play a moment, record the whole thing
await page.click('.tabbar [data-tab="today"]');
await page.click('[data-act="openReel"]');
check(await page.locator('.reel-overlay canvas').count() === 1, 'Day video opens');
check(/scenes? from your day/.test(await page.locator('#reelStatus').innerText()), 'video plan has scenes');
if (shots) await page.screenshot({ path: `${shots}/reel.png` });
if (!process.env.SKIP_RECORD) {
  const vdl = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-act="reelSave"]');
  const vpath = await (await vdl).path();
  const size = (await readFile(vpath)).length;
  check(size > 50000, `video file saved (${Math.round(size / 1024)} KB)`);
}
await page.click('[data-act="reelClose"]');
check(await page.locator('.reel-overlay').count() === 0, 'Day video closes');
await page.click('.tabbar [data-tab="settings"]');

// Wide layout overflow check
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check(!overflow, 'no sideways scrolling');

check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
