// Renders sample frames of the day video to PNG for a visual check. node tests/reel-frames.mjs <outdir>
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || 'reel-frames';
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.setContent('<canvas id="c"></canvas>');
await page.addScriptTag({ content: await readFile(join(root, 'insights.js'), 'utf8') });
await page.addScriptTag({ content: await readFile(join(root, 'reel.js'), 'utf8') });
const texts = process.env.TEXTS ? JSON.parse(process.env.TEXTS) : [
  [7, 40, 'Took the kid to the bus stop, almost missed it'],
  [9, 30, 'Long meeting with the client, then fixed the login bug'],
  [12, 30, 'Did the laundry and the dishes'],
  [18, 0, 'Went to the gym, lifted weights'],
  [19, 30, 'Cooked dinner, pancakes for the kids'],
  [21, 0, 'Watched a movie on the couch'],
  [22, 0, 'Feeling grateful, great day overall']
];
const frames = await page.evaluate((texts) => {
  const d = new Date(); const day = Insights.dateKey(d);
  const entries = texts.map(([h, m, t], i) => ({ id: 'x' + i, ts: new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString(), text: t }));
  const plan = Reel.plan(entries, day, Insights);
  const c = document.getElementById('c'); c.width = Reel.W; c.height = Reel.H;
  const ctx = c.getContext('2d');
  const times = [1.5];
  plan.beats.forEach((b, i) => times.push(3 + i * plan.per + plan.per * 0.5, 3 + i * plan.per + plan.per * 0.9));
  times.push(plan.duration - 0.5);
  const shots = times.map(t => { Reel.drawFrame(ctx, plan, t); return c.toDataURL('image/png'); });
  return { shots, beats: plan.beats.map(b => b.scene.id + ': ' + b.item + ' | ' + b.quip), duration: plan.duration, per: plan.per };
}, texts);
console.log(frames.beats.join('\n'), '\nduration', frames.duration.toFixed(1), 'per scene', frames.per.toFixed(2));
for (let i = 0; i < frames.shots.length; i++) await writeFile(join(out, `f${String(i).padStart(2, '0')}.png`), Buffer.from(frames.shots[i].split(',')[1], 'base64'));
console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'no errors');
await browser.close();
