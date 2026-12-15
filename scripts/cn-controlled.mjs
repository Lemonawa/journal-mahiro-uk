// Which substances are controlled in mainland China: the narcotic and
// psychotropic medicines lists and the non-medicinal list, with what has
// been added since (scripts/data/cn-controlled.json). A substance is on it
// when its CAS number is listed, or by its id where the page has no number
// the lists use (a plant, a mixture, a class listed as a whole).
//
// In Chinese, such a substance's page shows no doses, no measuring in a
// liquid and no street names, and the Telegram bot gives no dose for it
// (lib/cnControlled.ts). In every language its page says it's controlled.
//
//   node scripts/cn-controlled.mjs     writes src/lib/cnControlled.ts
//
// Run after cas.mjs, which settles each substance's CAS number.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const table = JSON.parse(await fs.readFile(path.join(ROOT, 'scripts/data/cn-controlled.json'), 'utf8'));
const index = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/index.json'), 'utf8'));

const listed = new Set([...table.medicinal, ...table.nonMedicinal, ...table.added2026]);
const known = new Set(index.map(e => e.id));
const ids = new Set(index.filter(e => e.cas && listed.has(e.cas)).map(e => e.id));
for (const id of Object.keys(table.byId)) {
    if (id === '_') continue;
    if (!known.has(id)) throw new Error(`cn-controlled.json names ${id}, which isn't in the catalogue`);
    ids.add(id);
}

const sorted = [...ids].sort();
await fs.writeFile(
    path.join(ROOT, 'src/lib/cnControlled.ts'),
    `// Written by scripts/cn-controlled.mjs from scripts/data/cn-controlled.json. Don't edit.

import { cnDosesShown } from './cnDoses';
import { isZh } from './i18n';

/** Substances controlled in mainland China (${sorted.length}). */
export const CN_CONTROLLED: ReadonlySet<string> = new Set(${JSON.stringify(sorted)});

/** Whether a substance is controlled in mainland China. */
export const cnControlled = (id: string | undefined) => !!id && CN_CONTROLLED.has(id);

/** Whether its doses are kept back here: in Chinese, for one that's
 *  controlled, unless the reader has ticked the disclaimer (lib/cnDoses.ts). */
export const cnHidesDose = (id: string | undefined) => isZh() && cnControlled(id) && !cnDosesShown();
`,
);
console.log(`${sorted.length} controlled in mainland China`);
