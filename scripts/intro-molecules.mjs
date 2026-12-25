// The formulas on the intro's welcome screen (src/components/FormulaField.tsx),
// laid out as the site draws them. Kept in the code rather than fetched:
// they're the first thing a new reader sees, and between them they'd need
// most of the structure files.
//
//   node scripts/intro-molecules.mjs     writes src/lib/introMolecules.ts
//
// From public/data (structures/, substances/, index.json), so run it after
// fetch-structures.mjs and formulas.mjs. All of them are legal to buy or be
// prescribed, as everything the intro shows is.

import { build } from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readStructures } from './lib/structures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/lib/introMolecules.ts');

/* In the order they're shown. Each turns into the one after it, and the last
   into the first, so those with most in common are side by side: caffeine
   loses a methyl and is theobromine. */
const IDS = [
    'caffeine',
    'theobromine',
    'melatonin',
    'apap',
    'aspirin',
    'ibuprofen',
    'l-theanine',
    'vitamin-c',
    'nicotine',
    'diphenhydramine',
    'sertraline',
    'estradiol',
    'estradiol-valerate',
    'cyproterone-acetate',
];

const json = async file => JSON.parse(await fs.readFile(path.join(ROOT, 'public/data', file), 'utf8'));

// The site's own layout, so a formula at rest here is the drawing on its page.
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'intro-'));
let site;
try {
    const entry = path.join(tmp, 'entry.ts');
    const outfile = path.join(tmp, 'site.mjs');
    const from = f => JSON.stringify(path.join(ROOT, 'src/lib', f));
    await fs.writeFile(entry, `export { layoutMol } from ${from('molsvg.ts')};\nexport { CN_CONTROLLED } from ${from('cnControlled.ts')};\n`);
    await build({ entryPoints: [entry], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'warning' });
    site = await import(pathToFileURL(outfile).href);
} finally {
    await fs.rm(tmp, { recursive: true, force: true });
}

const structures = await readStructures(ROOT);
const index = new Map((await json('index.json')).map(e => [e.id, e]));
const round = n => Math.round(n * 10) / 10 + 0;

const lines = [];
for (const id of IDS) {
    const s = structures[id];
    const entry = index.get(id);
    if (!s || !entry) throw new Error(`${id}: not drawn, or not in the catalogue`);
    if (site.CN_CONTROLLED.has(id)) throw new Error(`${id}: controlled in mainland China, so not for the intro`);
    if (s.a.some(a => a[4]) || s.b.some(b => b[2] > 2)) throw new Error(`${id}: has a charge or a bond FormulaField doesn't draw`);
    const { atoms, sideOf } = site.layoutMol(s);
    // Centred on the middle of the drawing.
    const [x0, y0] = ['x', 'y'].map(k => (Math.min(...atoms.map(a => a[k])) + Math.max(...atoms.map(a => a[k]))) / 2);
    const a = atoms.map(t => [t.label ? t.el : '', t.label ? t.h : 0, t.hSide, round(t.half), round(t.hWidth), round(t.x - x0), round(t.y - y0)]);
    const b = s.b.map(([i, j, order, stereo]) => [i, j, order, stereo, order === 2 ? sideOf(i, j) : 0]);
    const { formula } = await json(`substances/${id}.json`);
    lines.push(`    ${JSON.stringify({ id, name: entry.name, zh: entry.zh, zhHans: entry.zhHans, formula, a, b })},`);
}

await fs.writeFile(
    OUT,
    `// Written by scripts/intro-molecules.mjs from public/data. Don't edit.

import type { Side } from './molsvg';

/** A formula of the intro's (components/FormulaField.tsx). */
export interface IntroMolecule {
    id: string;
    name: string;
    zh?: string;
    zhHans?: string;
    formula: string;
    /** Its letter ('' for a corner), its hydrogens, the side they're on, half
     *  the letter's width and all of theirs, and where it is. A bond is 30 long. */
    a: [el: string, h: number, hSide: Side, half: number, hWidth: number, x: number, y: number][];
    /** From, to, order and wedge, as in the drawing (lib/molsvg.ts), and the
     *  side a double bond's second line is on. */
    b: [from: number, to: number, order: number, stereo: number, side: number][];
}

export const INTRO_MOLECULES = [
${lines.join('\n')}
] as IntroMolecule[];
`,
);
console.log(`${lines.length} formulas in ${path.relative(ROOT, OUT)}`);
