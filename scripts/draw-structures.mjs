// Draws a molecule here, from its SMILES, with RDKit (scripts/draw-structure.py),
// for a substance PubChem can't be reached for, or whose drawing should be
// worked out locally. The drawing goes into public/data/structures as
// scripts/fetch-structures.mjs writes them, under the compound's PubChem
// CID, so that script keeps it on its next run rather than fetching it again.
//
//   node scripts/draw-structures.mjs            everything below
//   node scripts/draw-structures.mjs sugar      those
//
// Needs Python with RDKit (pip install rdkit). Nothing is sent anywhere.

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMolfile, readStructures, writeStructures } from './lib/structures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* What to draw: the compound's name as the page gives it, its PubChem CID
   (for the page's link, and so fetch-structures knows the drawing is of
   the same compound), and its SMILES with every stereocentre. With `cid:
   null`, for a compound PubChem has no number for, the formula and weight
   RDKit works out are kept on the drawing (scripts/formulas.mjs uses them),
   and a `cas` given here is the page's CAS number (scripts/cas.mjs), which
   PubChem and Wikidata can't be asked to agree on without a compound. */
const LOCAL = {
    // White sugar: α-D-glucopyranosyl-(1→2)-β-D-fructofuranoside.
    sugar: {
        name: 'Sucrose',
        cid: 5988,
        role: 'self',
        smiles: 'C([C@@H]1[C@H]([C@@H]([C@H]([C@H](O1)O[C@]2([C@H]([C@@H]([C@H](O2)CO)O)O)CO)O)O)O)O',
    },
    // Reference profiles PubChem couldn't be asked about from here (cid null):
    // drawn from the structure their names spell out, checked by InChIKey,
    // and their formula and molar mass worked out by RDKit
    // (scripts/data/reference-profiles.json, `compound`).
    '3-eto-pcp': { name: '3-EtO-PCP', cid: null, role: 'self', smiles: 'CCOc1cccc(c1)C1(CCCCC1)N1CCCCC1' }, // QFQQAQVQHCJJMA-UHFFFAOYSA-N
    '3-4-md-pcp': { name: '3,4-MD-PCP', cid: null, role: 'self', smiles: 'C1CCN(CC1)C1(CCCCC1)c1ccc2OCOc2c1' }, // ANUGFLCSICVCSB-UHFFFAOYSA-N
    '3-4-md-pcpy': { name: '3,4-MD-PCPy', cid: null, role: 'self', smiles: 'C1CCN(C1)C1(CCCCC1)c1ccc2OCOc2c1' }, // JMBUWKYCEPHXLA-UHFFFAOYSA-N
    mxpcp: { name: 'MXPCP', cid: null, role: 'self', smiles: 'COc1cccc(c1)C1(CCCCC1=O)N1CCCCC1' }, // SLZCJSHTKSLENJ-UHFFFAOYSA-N
    'o-pcp': { name: 'O-PCP', cid: null, role: 'self', smiles: 'O=C1CCCCC1(c1ccccc1)N1CCCCC1' }, // NVKXODIIEPKREY-UHFFFAOYSA-N
    tilmetamine: { name: 'Tilmetamine', cid: null, role: 'self', smiles: 'CNC1(CCCCC1=O)c1cccs1' }, // UIKFZAUDYKWGKI-UHFFFAOYSA-N
    // THC-O names acetates of more than one THC isomer: drawn as the acetate
    // of (−)-trans-Δ9-THC, the usual one. DEWSJDIJFWQLOA-RTBURBONSA-N
    'thc-o': { name: 'Δ9-THC acetate', cid: null, role: 'self', smiles: 'CCCCCc1cc(OC(C)=O)c2[C@@H]3C=C(C)CC[C@H]3C(C)(C)Oc2c1' },
    // The cough medicines' other ingredients (scripts/lib/cough-medicines.mjs),
    // drawn as sold: racemic, with no stereocentre marked.
    chlorphenamine: { name: 'Chlorphenamine', cid: 2725, role: 'self', smiles: 'CN(C)CCC(c1ccc(Cl)cc1)c1ccccn1' }, // SOYKEARSMXGVTM-UHFFFAOYSA-N
    guaifenesin: { name: 'Guaifenesin', cid: 3516, role: 'self', smiles: 'COc1ccccc1OCC(O)CO' }, // HSRJKNPTNIJEKV-UHFFFAOYSA-N
    // The eIF2B activator (scripts/lib/isrib.mjs), drawn as the trans
    // isomer, the active one. No CID: PubChem wasn't reachable to settle
    // which of its entries is this compound, so the page credits RDKit for
    // the formula too. HWEWXFZNGOSYKH-HKUYNNGSSA-N
    isrib: {
        name: 'trans-ISRIB',
        cid: null,
        role: 'self',
        cas: '1597403-47-8',
        smiles: 'O=C(COc1ccc(Cl)cc1)N[C@H]1CC[C@@H](NC(=O)COc1ccc(Cl)cc1)CC1',
    },
};

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LOCAL);
const all = await readStructures(ROOT);
for (const id of ids) {
    const want = LOCAL[id];
    if (!want) throw new Error(`nothing to draw for ${id}: add it to LOCAL`);
    const out = execFileSync('python3', [path.join(ROOT, 'scripts/draw-structure.py'), want.smiles], { encoding: 'utf8' });
    const props = /^#props (\S+) ([\d.]+)$/m.exec(out);
    const mol = parseMolfile(out);
    if (!mol) throw new Error(`no drawing for ${id}`);
    all[id] = {
        cid: want.cid,
        name: want.name,
        role: want.role,
        drawn: 'RDKit',
        // Only where PubChem has no compound to ask: with a CID its own
        // answers stand (scripts/formulas.mjs, scripts/cas.mjs).
        ...(want.cid ? {} : { formula: props?.[1], mass: Number(props?.[2]) || undefined, cas: want.cas }),
        ...mol,
    };
    console.log(`${id}: ${mol.a.length} atoms, ${mol.b.length} bonds${want.cid ? '' : `, ${props?.[1]} ${props?.[2]} g/mol`}`);
}
await writeStructures(ROOT, all);
