// Films the sample of the richer cartoon person. node tests/avatar-sample.mjs <outdir> [look.json]
// STILLS='1.5,4,8' saves those moments only. Without a look file it uses the stand-in face from avatar.js.
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || 'avatar-sample';
const look = process.argv[3] ? JSON.parse(await readFile(process.argv[3], 'utf8')) : {};
const FPS = 30, DUR = 12.4;
const stills = process.env.STILLS ? process.env.STILLS.split(',').map(Number) : null;
await mkdir(join(out, 'f'), { recursive: true });
const browser = await chromium.launch();
const openPage = async () => {
  const page = await browser.newPage();
  page.on('pageerror', e => { console.log('ERROR', e.message); process.exitCode = 1; });
  await page.setContent('<canvas id="c" width="1080" height="1920"></canvas>');
  await page.addScriptTag({ content: await readFile(join(here, '..', 'avatar.js'), 'utf8') });
  await page.addScriptTag({ content: await readFile(join(here, 'avatar-scenes.js'), 'utf8') });
  await page.evaluate(l => { window.film = AvatarScenes(document.getElementById('c'), l); }, look);
  return page;
};
const times = stills || Array.from({ length: Math.round(DUR * FPS) }, (_, i) => i / FPS);
const t0 = Date.now();
// Three pages share the frames.
let next = 0;
await Promise.all(Array.from({ length: Math.min(3, Math.ceil(times.length / 10)) }, async () => {
  const page = await openPage();
  while (next < times.length) {
    const i = next; next += 10;
    const got = await page.evaluate(ts => ts.map(t => { film(t); return document.getElementById('c').toDataURL('image/jpeg', 0.93); }), times.slice(i, i + 10));
    await Promise.all(got.map((d, j) => writeFile(join(out, 'f', String(i + j).padStart(4, '0') + '.jpg'), Buffer.from(d.split(',')[1], 'base64'))));
  }
}));
console.log(times.length, 'frames', ((Date.now() - t0) / times.length).toFixed(0), 'ms each');
await browser.close();
if (!stills) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'f', '%04d.jpg'), '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'avatar-sample.mp4')]);
  await rm(join(out, 'f'), { recursive: true });
}
