// The curve each substance's page opens on, all of them in one small file:
// the search field's line takes the shape of the result it marks
// (src/components/CurveLine.tsx). One file, fetched once whatever is typed:
// fetching each marked result's own page instead would tell the network,
// letter by letter, what someone is looking for.
//
//   node scripts/curves.mjs     writes public/data/curves.json
//
// Four times each, in minutes from taking it: the first effects, the peak's
// start and its end, and when it's over, worked out by the site's own code
// from the times on the page (src/lib/time.ts, openingCourse). The last of
// `npm run data`, after every step that touches a timing.

import { build } from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public/data');
const OUT = path.join(DATA, 'curves.json');

const json = async file => JSON.parse(await fs.readFile(path.join(DATA, file), 'utf8'));

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'curves-'));
let openingCourse;
try {
    const outfile = path.join(tmp, 'time.mjs');
    await build({ entryPoints: [path.join(ROOT, 'src/lib/time.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'warning' });
    ({ openingCourse } = await import(pathToFileURL(outfile).href));
} finally {
    await fs.rm(tmp, { recursive: true, force: true });
}

/** To a tenth of a minute, which is more than a line can show. */
const tenth = m => Math.round(m * 10) / 10;

const lines = [];
for (const { id } of (await json('index.json')).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const c = openingCourse(await json(`substances/${id}.json`));
    if (c) lines.push(`${JSON.stringify(id)}:${JSON.stringify([c.firstEffects, c.peakStart, c.peakEnd, c.over].map(tenth))}`);
}

// One to a line, so a change to the data shows whose curve it moved.
await fs.writeFile(OUT, `{${lines.join(',\n')}}\n`);
console.log(`${lines.length} curves in ${path.relative(ROOT, OUT)}`);
