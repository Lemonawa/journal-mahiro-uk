// The curves going by in an empty journal (src/components/CurveDrift.tsx):
// a few of the site's own substances, with the times their pages give. Kept
// in the code rather than fetched, so the line is there at once and offline.
//
//   node scripts/drift-curves.mjs     writes src/lib/driftCurves.ts
//
// From public/data/substances, so run it after sync-substances.mjs. All of
// them are among the intro's formulas (intro-molecules.mjs), and are legal to
// buy or be prescribed.

import { build } from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/lib/driftCurves.ts');

/* In the order they go by, long and short in turn, each by one route. */
const CURVES = [
    ['caffeine', 'Oral'],
    ['l-theanine', 'Oral'],
    ['estradiol', 'Sublingual'],
    ['melatonin', 'Oral'],
    ['vitamin-c', 'Oral'],
];

const json = async file => JSON.parse(await fs.readFile(path.join(ROOT, 'public/data', file), 'utf8'));

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'drift-'));
let site;
try {
    const entry = path.join(tmp, 'entry.ts');
    const outfile = path.join(tmp, 'site.mjs');
    const from = f => JSON.stringify(path.join(ROOT, 'src/lib', f));
    await fs.writeFile(entry, `export { courseOf } from ${from('time.ts')};\nexport { CN_CONTROLLED } from ${from('cnControlled.ts')};\n`);
    await build({ entryPoints: [entry], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'warning' });
    site = await import(pathToFileURL(outfile).href);
} finally {
    await fs.rm(tmp, { recursive: true, force: true });
}

const lines = [];
for (const [id, roa] of CURVES) {
    if (site.CN_CONTROLLED.has(id)) throw new Error(`${id}: controlled in mainland China, so not for a new reader's first page`);
    const row = (await json(`substances/${id}.json`)).durationRows.find(r => r.roa === roa);
    const course = site.courseOf(row);
    if (!course) throw new Error(`${id}: no times for ${roa}`);
    if (course.guessed) throw new Error(`${id}: its curve for ${roa} is partly a guess`);
    lines.push(`    ${JSON.stringify({ id, row })},`);
}

await fs.writeFile(
    OUT,
    `// Written by scripts/drift-curves.mjs from public/data. Don't edit.

import type { DurationRow } from './data';

/** A curve of an empty journal's line (components/CurveDrift.tsx): whose it
 *  is, and its times as its page gives them. */
export interface DriftCurve {
    id: string;
    row: DurationRow;
}

export const DRIFT_CURVES: DriftCurve[] = [
${lines.join('\n')}
];
`,
);
console.log(`${lines.length} curves in ${path.relative(ROOT, OUT)}`);
