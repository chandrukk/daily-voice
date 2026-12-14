// Renders sample frames of the cartoon day video to PNG for a visual check. node tests/cartoon-frames.mjs <outdir>
// TEXTS='[[h, m, "what you said"], ...]' picks the day; FRAMES=mid renders one frame per scene.
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || 'cartoon-frames';
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.setContent('<canvas id="c"></canvas>');
for (const f of ['insights.js', 'explore.js', 'reel.js', 'cartoon.js']) await page.addScriptTag({ content: await readFile(join(root, f), 'utf8') });
const texts = process.env.TEXTS ? JSON.parse(process.env.TEXTS) : [
  [7, 40, 'Took the kids to the bus stop, almost missed it'],
  [10, 0, 'Long meeting with the client about the new project'],
  [16, 0, 'Played volleyball with my younger kid at the park'],
  [17, 30, 'Played cricket with friends'],
  [19, 0, 'Cooked dinner, biryani for everyone'],
  [21, 0, 'Watched a movie with my wife'],
  [21, 30, 'Feeling grateful, great day overall']
];
const shots = await page.evaluate(({ texts, opts }) => {
  const d = new Date(); const day = Insights.dateKey(d);
  const entries = texts.map(([h, m, t], i) => ({ id: 'x' + i, ts: new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString(), text: t }));
  const plan = Cartoon.plan(entries, day, Insights, opts);
  const c = document.getElementById('c'); c.width = Reel.W; c.height = Reel.H;
  const ctx = c.getContext('2d');
  const times = [];
  plan.segs.forEach(s => { times.push([s.type + (s.beat ? '-' + s.beat.act.id : ''), s.start + s.dur * 0.55]); });
  times.splice(1, 0, ['fade', plan.segs[1].start - 0.12]);
  const shots = times.map(([name, t]) => { ctx.setTransform(1, 0, 0, 1, 0, 0); Cartoon.drawFrame(ctx, plan, t); return [name, c.toDataURL('image/jpeg', 0.85)]; });
  return { shots, beats: plan.beats.map(b => b.act.id + ': ' + b.item + ' | ' + b.quip + ' | ' + b.people.map(p => p.rel).join(',')), duration: plan.duration };
}, { texts, opts: process.env.OPTS ? JSON.parse(process.env.OPTS) : {} });
console.log(shots.beats.join('\n'), '\nduration', shots.duration.toFixed(1));
for (let i = 0; i < shots.shots.length; i++) await writeFile(join(out, `c${String(i).padStart(2, '0')}-${shots.shots[i][0]}.jpg`), Buffer.from(shots.shots[i][1].split(',')[1], 'base64'));
console.log(errors.length ? 'ERRORS ' + errors.join(' | ') : 'no errors');
await browser.close();
