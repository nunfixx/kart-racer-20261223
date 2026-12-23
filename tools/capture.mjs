// Screenshot capture: serves game/ on localhost, renders each shots.json
// scene in headless Chrome at 1280x820, and writes JPEGs to screenshots/.
//   node tools/capture.mjs
// Requires a Chrome/Chromium binary (CHROME env var overrides the search)
// and Python 3 with Pillow for PNG -> JPEG conversion.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const entry = join(here, '..');
const port = 8931;
const shots = JSON.parse(readFileSync(join(entry, 'shots.json'), 'utf8'));

function playwrightChromes() {
  const base = join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(base)) return [];
  const shells = [];
  const chromes = [];
  for (const dir of readdirSync(base)) {
    shells.push(join(base, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
    chromes.push(join(base, dir, 'chrome-linux64', 'chrome'));
  }
  return [...shells, ...chromes];
}
const chromeCandidates = [
  process.env.CHROME,
  ...playwrightChromes(),
  'google-chrome',
  'chromium',
  'chromium-browser',
].filter(Boolean);
const chrome = chromeCandidates.find((c) => c.includes('/') ? existsSync(c) : spawnSync('which', [c]).status === 0);
if (!chrome) {
  console.error('capture: no Chrome/Chromium found (set CHROME=/path/to/chrome)');
  process.exit(1);
}

mkdirSync(join(entry, 'screenshots'), { recursive: true });
const server = spawn('node', [join(entry, 'serve.ts'), String(port)], { stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 700));

try {
  for (const shot of shots) {
    const png = join(entry, 'screenshots', shot.name.replace(/\.jpg$/, '.png'));
    const jpg = join(entry, 'screenshots', shot.name);
    const url = `http://localhost:${port}/${shot.query}`;
    const res = spawnSync(chrome, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--window-size=1280,820', '--virtual-time-budget=15000',
      `--screenshot=${png}`, url,
    ], { encoding: 'utf8', timeout: 60000 });
    if (!existsSync(png)) {
      console.error(`capture: ${shot.name} failed`, res.stderr?.slice(-400));
      process.exitCode = 1;
      continue;
    }
    const conv = spawnSync('python3', ['-c', `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert('RGB')
im.save(sys.argv[2], 'JPEG', quality=84)
print(im.size)
`, png, jpg], { encoding: 'utf8' });
    rmSync(png, { force: true });
    console.log(`capture: ${shot.name} ${conv.stdout.trim()}`);
  }
} finally {
  server.kill();
}
