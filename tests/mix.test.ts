import { data } from './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveName, type ComboMatrix, type Detail, type IndexEntry } from '../src/lib/data';
import { RANK, checkPair, mixRows, sameDrug, worst, type Verdict } from '../src/lib/mix';

/* The mix checker, against the catalogue as it is in the repository. A
   wrong answer here is the kind that hurts someone, so each pair below is
   one whose danger no source disputes. They are floors: the checker may
   call a pair worse than this, never milder. */

const index = data<IndexEntry[]>('index.json');
const byId = new Map(index.map(e => [e.id, e]));
const matrix = data<ComboMatrix>('combos.json');
const detail = (id: string) => data<Detail>(`substances/${id}.json`);

function check(a: string, b: string, withDetails = true) {
    const A = byId.get(a);
    const B = byId.get(b);
    assert.ok(A, `${a} is in the catalogue`);
    assert.ok(B, `${b} is in the catalogue`);
    return checkPair(A, B, withDetails ? detail(a) : undefined, withDetails ? detail(b) : undefined, matrix);
}

const AT_LEAST: [string, string, Verdict][] = [
    // Two things that slow breathing.
    ['alprazolam', 'oxycodone', 'Dangerous'],
    ['alcohol', 'ghb', 'Dangerous'],
    ['heroin', 'alcohol', 'Dangerous'],
    ['diazepam', 'methadone', 'Dangerous'],
    ['alcohol', 'ketamine', 'Dangerous'],
    // The sleeping pills, once filed as psychedelics for the hallucinations
    // they can bring, which left zolpidem with alcohol "Not documented".
    ['zolpidem', 'alcohol', 'Dangerous'],
    ['zopiclone', 'alcohol', 'Dangerous'],
    ['eszopiclone', 'alcohol', 'Dangerous'],
    ['zolpidem', 'oxycodone', 'Dangerous'],
    ['zopiclone', 'heroin', 'Dangerous'],
    ['zolpidem', 'ghb', 'Dangerous'],
    ['zolpidem', 'diazepam', 'Dangerous'],
    ['gaboxadol', 'alcohol', 'Dangerous'],
    // Serotonin: an MAOI with a releaser, tramadol or DXM with either.
    ['mdma', 'moclobemide', 'Dangerous'],
    ['mdma', 'tramadol', 'Dangerous'],
    ['dextromethorphan', 'mdma', 'Dangerous'],
    ['tramadol', 'dextromethorphan', 'Unsafe'],
    // An antidepressant taken every day, with what's taken on a night out.
    ['sertraline', 'tramadol', 'Unsafe'],
    ['sertraline', 'dextromethorphan', 'Unsafe'],
    ['fluoxetine', 'dextromethorphan', 'Unsafe'],
    ['escitalopram', 'tramadol', 'Unsafe'],
    // SNRIs and tricyclics raise serotonin as SSRIs do. Once they stopped
    // being filed as SSRIs, TripSit's SSRI row no longer reached them and
    // these fell to Caution.
    ['venlafaxine', 'phenelzine', 'Dangerous'],
    ['venlafaxine', 'moclobemide', 'Dangerous'],
    ['venlafaxine', 'tramadol', 'Dangerous'],
    ['desvenlafaxine', 'phenelzine', 'Dangerous'],
    ['desvenlafaxine', 'tramadol', 'Dangerous'],
    ['milnacipran', 'phenelzine', 'Dangerous'],
    ['milnacipran', 'tramadol', 'Dangerous'],
    ['desipramine', 'phenelzine', 'Dangerous'],
    ['desipramine', 'tramadol', 'Dangerous'],
    ['cidoxepin', 'phenelzine', 'Dangerous'],
    // Mianserin: UK SmPC §4.5 and French product information §4.3.
    ['mianserin', 'moclobemide', 'Unsafe'],
    ['mianserin', 'phenelzine', 'Unsafe'],
    ['mianserin', 'isocarboxazid', 'Unsafe'],
    ['mianserin', 'citalopram', 'Unsafe'],
    ['mianserin', 'escitalopram', 'Unsafe'],
    ['mianserin', 'hydroxyzine', 'Unsafe'],
    ['mianserin', 'amiodarone', 'Unsafe'],
    ['lithium', 'lsd', 'Dangerous'],
    ['tramadol', 'alcohol', 'Dangerous'],
    ['cocaine', 'alcohol', 'Caution'],
];

/* Medicines for blood pressure and the heart, with what their labels warn
   against: AI's, from what each one does (lib/traits.ts), and named on the
   medicine's own page. Floors, as above. */
const HEART: [string, string, Verdict][] = [
    // A beta blocker doesn't make cocaine safe for the heart.
    ['propranolol', 'cocaine', 'Unsafe'],
    ['metoprolol', 'cocaine', 'Unsafe'],
    ['bisoprolol', 'methamphetamine', 'Caution'],
    ['propranolol', 'mdma', 'Caution'],
    // Two that slow the heart and block its beat.
    ['metoprolol', 'verapamil', 'Unsafe'],
    ['bisoprolol', 'diltiazem', 'Unsafe'],
    ['verapamil', 'ivabradine', 'Unsafe'],
    ['digoxin', 'verapamil', 'Unsafe'],
    // An ACE inhibitor with a sartan, and either with lithium.
    ['ramipril', 'losartan', 'Unsafe'],
    ['lisinopril', 'lithium', 'Unsafe'],
    ['hydrochlorothiazide', 'lithium', 'Unsafe'],
    // Potassium, the kidneys, and a night out.
    ['spironolactone', 'enalapril', 'Caution'],
    ['valsartan', 'ibuprofen', 'Caution'],
    ['hydrochlorothiazide', 'mdma', 'Caution'],
    ['amlodipine', 'alcohol', 'Caution'],
    ['doxazosin', 'viagra', 'Caution'],
    // Verapamil slows how the liver clears fentanyl.
    ['verapamil', 'fentanyl', 'Unsafe'],
    // Arotinolol blocks beta and alpha-1 receptors, as labetalol does.
    ['arotinolol', 'cocaine', 'Unsafe'],
    ['arotinolol', 'diltiazem', 'Unsafe'],
    ['arotinolol', 'amphetamine', 'Caution'],
    ['arotinolol', 'alcohol', 'Caution'],
    ['arotinolol', 'viagra', 'Caution'],
];

for (const [a, b, floor] of HEART)
    test(`${a} with ${b} is at least ${floor}`, () => {
        const r = check(a, b);
        assert.ok(RANK[r.verdict] >= RANK[floor], `${a} + ${b}: ${r.verdict} (${r.source ?? 'no source'})`);
        assert.equal(r.source, 'AI', `${a} with ${b} is AI’s`);
        assert.ok(r.note, `${a} with ${b} says why`);
    });

/* Avizafone (scripts/lib/avizafone.mjs) is diazepam once in the blood: its
   own label's pairs, and everything a benzodiazepine gets. */
test('avizafone is read as the benzodiazepine it becomes', () => {
    for (const [other, floor] of [
        ['alcohol', 'Dangerous'],
        ['heroin', 'Dangerous'],
        ['buprenorphine', 'Dangerous'],
        ['ghb', 'Dangerous'],
        ['clozapine', 'Dangerous'],
        ['diazepam', 'Dangerous'],
        ['alprazolam', 'Dangerous'],
    ] as [string, Verdict][]) {
        const r = check('avizafone', other);
        assert.ok(RANK[r.verdict] >= RANK[floor], `avizafone + ${other}: ${r.verdict} (${r.source ?? 'no source'})`);
        assert.ok(r.note, `avizafone with ${other} says why`);
    }
});

test('blood pressure medicines prescribed together read low risk, and say what to watch', () => {
    for (const [a, b] of [['amlodipine', 'losartan'], ['bisoprolol', 'ramipril'], ['indapamide', 'perindopril']]) {
        const r = check(a, b);
        assert.equal(r.verdict, 'Low risk', `${a} with ${b}`);
        assert.ok(r.note, `${a} with ${b} says why`);
    }
});

for (const [a, b, floor] of AT_LEAST)
    test(`${a} with ${b} is at least ${floor}`, () => {
        const r = check(a, b);
        assert.ok(RANK[r.verdict] >= RANK[floor], `${a} + ${b}: ${r.verdict} (${r.source ?? 'no source'})`);
    });

test('the answer is the same whichever is named first', () => {
    for (const [a, b] of AT_LEAST) assert.equal(check(a, b).verdict, check(b, a).verdict, `${a} + ${b}`);
});

test('a pair no source covers is Unknown, never a kind of safe', () => {
    const r = check('caffeine', 'estradiol-valerate');
    assert.ok(RANK[r.verdict] >= RANK['Unknown'] || r.source !== undefined, `caffeine + estradiol valerate: ${r.verdict}`);
    // Two entries with nothing documented and no kind to guess from.
    const wd = index.filter(e => e.src === 'wd' && e.category === 'Other' && !e.groups?.length).slice(0, 2);
    assert.equal(wd.length, 2);
    assert.equal(checkPair(wd[0], wd[1], undefined, undefined, matrix).verdict, 'Unknown');
});

test('without the substances’ own pages, a depressant with an opioid is still Dangerous', () => {
    assert.equal(check('alprazolam', 'oxycodone', false).verdict, 'Dangerous');
});

test('a sleeping pill is a depressant, whatever else its classes say', () => {
    for (const id of ['zolpidem', 'zopiclone', 'eszopiclone', 'gaboxadol']) assert.equal(byId.get(id)?.category, 'Depressant', id);
    // Without either page, the kind alone still says it.
    assert.equal(check('zolpidem', 'alcohol', false).verdict, 'Dangerous');
});

test('worst picks the most serious', () => {
    const rs = [check('cocaine', 'alcohol'), check('alprazolam', 'oxycodone'), check('cannabis', 'lsd')];
    assert.equal(worst(rs)?.verdict, 'Dangerous');
});

/* Pairs no source covers, which AI works out from what each one does
   (lib/traits.ts). Each is always labelled as AI's, never as a source. */
const BY_AI: [string, string, Verdict][] = [
    ['amantadine', 'pregabalin', 'Caution'],
    ['sertraline', 'trazodone', 'Caution'],
    ['viagra', 'poppers', 'Dangerous'],
    ['disulfiram', 'alcohol', 'Unsafe'],
    ['citalopram', 'quetiapine', 'Unsafe'],
    ['lithium', 'ibuprofen', 'Unsafe'],
    ['diphenhydramine', 'trihexyphenidyl', 'Caution'],
    ['risperidone', 'pramipexole', 'Decrease'],
    ['aspirin', 'fluoxetine', 'Caution'],
    // Metformin, taken every day: a binge, a hot night on MDMA, or a drug
    // that turns the blood acidic too all make lactic acidosis more likely.
    ['metformin', 'alcohol', 'Caution'],
    ['metformin', 'mdma', 'Caution'],
    ['metformin', 'topiramate', 'Caution'],
    // The NHS lists anti-inflammatory painkillers among what may not mix well with it.
    ['metformin', 'ibuprofen', 'Caution'],
    // And with what it isn't known to touch, low risk, with what to watch.
    ['metformin', 'cannabis', 'Low risk'],
    ['metformin', 'sertraline', 'Low risk'],
    // Black and green tea: caffeine from more than one thing adds up, a
    // stimulant on top strains the heart, and some medicines change with it.
    ['black-tea', 'caffeine', 'Caution'],
    ['green-tea', 'black-tea', 'Caution'],
    ['green-tea', 'yerba-mate', 'Caution'],
    ['black-tea', 'amphetamine', 'Caution'],
    ['green-tea', 'mdma', 'Caution'],
    ['black-tea', 'lithium', 'Caution'],
    ['green-tea', 'clozapine', 'Caution'],
    ['green-tea', 'nadolol', 'Caution'],
    // And with what it isn't known to touch, low risk.
    ['black-tea', 'sertraline', 'Low risk'],
    ['green-tea', 'melatonin', 'Low risk'],
    // Monster Energy: its caffeine adds to every other, alcohol feels
    // weaker on it, a stimulant on top strains the heart.
    ['monster-energy', 'caffeine', 'Caution'],
    ['monster-energy', 'black-tea', 'Caution'],
    ['green-tea', 'monster-energy', 'Caution'],
    ['monster-energy', 'alcohol', 'Caution'],
    ['monster-energy', 'amphetamine', 'Caution'],
    ['monster-energy', 'mdma', 'Caution'],
    ['monster-energy', 'lithium', 'Caution'],
    ['monster-energy', 'fluvoxamine', 'Caution'],
    // And with what it isn't known to touch, low risk.
    ['monster-energy', 'sertraline', 'Low risk'],
    // Coffee: its caffeine adds to every other, a stimulant on top strains the heart.
    ['coffee', 'caffeine', 'Caution'],
    ['black-tea', 'coffee', 'Caution'],
    ['coffee', 'monster-energy', 'Caution'],
    ['coffee', 'amphetamine', 'Caution'],
    ['coffee', 'lithium', 'Caution'],
    ['coffee', 'sertraline', 'Low risk'],
    ['monster-energy', 'melatonin', 'Low risk'],
    // Glucose: the body's own fuel, and what treats the lows that alcohol
    // and diabetes medicines bring.
    ['glucose', 'metformin', 'Low risk'],
    ['glucose', 'alcohol', 'Low risk'],
    ['monster-energy', 'glucose', 'Low risk'],
    // Sugar, the same.
    ['sugar', 'metformin', 'Low risk'],
    ['sugar', 'alcohol', 'Low risk'],
    ['monster-energy', 'sugar', 'Low risk'],
    // Estrogen with smoking, and with what speeds up its breakdown.
    ['estradiol-valerate', 'nicotine', 'Caution'],
    ['estradiol-gel', 'carbamazepin', 'Caution'],
];

test('a pair no source covers gets AI’s estimate, labelled as AI’s', () => {
    for (const [a, b, v] of BY_AI) {
        const r = check(a, b);
        assert.equal(r.verdict, v, `${a} with ${b}`);
        assert.equal(r.source, 'AI', `${a} with ${b} is AI’s`);
        assert.ok(r.note, `${a} with ${b} says why`);
    }
});

/* An antidote or blocker is filed in the catalogue as the drug it blocks
   (naloxone as an opioid, flumazenil as a benzodiazepine). Read by kind
   alone, naloxone with any opioid came out "Dangerous: both slow your
   breathing", of the medicine given to reverse an opioid overdose. */
test('an antidote undoes what it blocks, and is never called Dangerous with it', () => {
    for (const [a, b] of [
        ['naloxone', 'oxycodone'],
        ['naloxone', 'heroin'],
        ['naloxone', 'fentanyl'],
        ['naloxone', 'tramadol'],
        ['naloxone', 'methadone'],
        ['naltrexone', 'oxycodone'],
        ['nalmefene', 'heroin'],
        ['methylnaltrexone-bromide', 'morphine'],
    ]) {
        const r = check(a, b);
        assert.equal(r.verdict, 'Decrease', `${a} with ${b}`);
        assert.equal(r.source, 'AI', `${a} with ${b} is AI’s`);
        assert.match(r.note ?? '', /reverses an overdose/, `${a} with ${b} says what it does`);
    }
    // Flumazenil the same, with the warning that reversing a benzodiazepine
    // someone takes every day can bring on seizures.
    const f = check('flumazenil', 'diazepam');
    assert.equal(f.verdict, 'Caution');
    assert.match(f.note ?? '', /seizures/);
});

test('an antidote with what it doesn’t block is neither dangerous nor a guess', () => {
    for (const [a, b] of [
        ['naloxone', 'alcohol'],
        ['naloxone', 'diazepam'],
        ['naloxone', 'ketamine'],
        ['naltrexone', 'alcohol'],
        ['flumazenil', 'alcohol'],
    ]) {
        const r = check(a, b);
        assert.equal(r.verdict, 'Low risk', `${a} with ${b}`);
        assert.equal(r.source, 'AI', `${a} with ${b} is AI’s`);
        assert.ok(r.note, `${a} with ${b} says why`);
    }
});

test('a mixed agonist antagonist still sedates, so it keeps its warnings', () => {
    for (const [a, b] of [['nalorphine', 'alcohol'], ['nalorphine', 'diazepam'], ['eptazocine', 'alcohol']])
        assert.ok(RANK[check(a, b).verdict] >= RANK.Dangerous, `${a} with ${b}`);
});

test('naloxone’s page doesn’t warn against the opioids it reverses', () => {
    const n = mixOf('naloxone');
    assert.equal(n.get('Opioids')!.verdict, 'Decrease');
    for (const k of ['alcohol', 'Benzodiazepines']) assert.equal(n.get(k)!.verdict, 'Low risk', `naloxone with ${k}`);
});

/* Wikidata says two drugs interact, not how badly, and the sync files
   every such pair as Caution. Where it is the only source, what the two
   are known to do decides when that says worse: a stimulant or a
   decongestant with an MAOI. */
test('Wikidata’s bare “they interact” never makes a pair milder', () => {
    for (const [a, b] of [['phendimetrazine', 'phenelzine'], ['phenylephrine', 'phenelzine'], ['venlafaxine', 'isocarboxazid']]) {
        const r = check(a, b);
        assert.equal(r.verdict, 'Dangerous', `${a} with ${b}`);
    }
});

test('AI never stands in for a source', () => {
    for (const [a, b] of AT_LEAST) assert.notEqual(check(a, b).source, 'AI', `${a} with ${b}`);
});

/* A substance's page names what it does with each row of TripSit's chart,
   so its Mixing is never empty for want of a list of its own. */
function mixOf(id: string) {
    const rows = mixRows(byId.get(id)!, detail(id), matrix, byId, n => resolveName(index, n));
    return new Map(rows.map(r => [r.entry?.id ?? r.name, r]));
}

test('mianserin warnings survive partial loading and agree with the catalogue page', () => {
    const page = mixOf('mianserin');
    assert.equal(page.get('MAOIs')?.source, 'UK SmPC');
    assert.equal(page.get('droperidol')?.verdict, 'Unsafe');
    for (const id of ['moclobemide', 'phenelzine', 'maoi', 'tetrahydroharmine', 'droperidol', 'citalopram', 'hydroxyzine', 'haloperidol']) {
        for (const [a, b] of [['mianserin', id], [id, 'mianserin']])
            assert.ok(RANK[check(a, b, false).verdict] >= RANK.Unsafe, `${a} + ${b} without details`);
    }
    assert.equal(check('mianserin', 'phenelzine').source, 'UK SmPC');
    assert.equal(check('mianserin', 'quinidine').source, 'ANSM');
    // The French label doesn't name droperidol, so it isn't given as the source.
    assert.equal(check('mianserin', 'droperidol').verdict, 'Unsafe');
    assert.equal(check('mianserin', 'droperidol').source, 'AI');
});

test('a page’s Mixing covers the chart, families read as one', () => {
    const z = mixOf('zolpidem');
    for (const k of ['alcohol', 'Opioids', 'Benzodiazepines', 'ghb'])
        assert.ok(RANK[z.get(k)!.verdict] >= RANK.Dangerous, `zolpidem with ${k}`);
    assert.ok(z.size >= 30, 'every row of the chart');
    assert.ok(!z.has('zolpidem'), 'not itself');
    // A row the chart has an answer for keeps it.
    const lsd = mixOf('lsd');
    assert.equal(lsd.get('lithium')!.verdict, 'Dangerous');
    assert.equal(lsd.get('lithium')!.source, 'TripSit');
    // What its own list names beyond the chart is there too.
    assert.ok(mixOf('alprazolam').has('Depressants'));
});

test('estradiol with an anti-androgen is MtF.wiki’s, whatever the route', () => {
    for (const e of ['estradiol-valerate', 'estradiol', 'estradiol-cypionate', 'estradiol-gel', 'estradiol-patch']) {
        for (const [b, v] of [['cyproterone-acetate', 'Low risk'], ['spironolactone', 'Low risk']] as const) {
            const r = check(e, b);
            assert.equal(r.verdict, v, `${e} with ${b}`);
            assert.equal(r.source, 'MtF.wiki', `${e} with ${b} is MtF.wiki’s`);
            assert.ok(r.note, `${e} with ${b} says why`);
        }
    }
});

test('lithium carbonate carries lithium’s interactions, and with lithium itself it’s the same drug twice', () => {
    for (const [other, expected] of [
        ['lsd', 'Dangerous'],
        ['psilocybin', 'Dangerous'],
        ['2c-b', 'Dangerous'],
        ['mdma', 'Dangerous'],
        ['tramadol', 'Dangerous'],
        ['dextromethorphan', 'Dangerous'],
        ['mxe', 'Dangerous'],
        ['diphenhydramine', 'Caution'],
        ['cocaine', 'Decrease'],
        ['ketamine', 'Low risk'],
        ['sertraline', 'Low risk'],
        ['coffee', 'Caution'],
        ['black-tea', 'Caution'],
        ['monster-energy', 'Caution'],
        ['ibuprofen', 'Unsafe'],
        ['lisinopril', 'Unsafe'],
        ['hydrochlorothiazide', 'Unsafe'],
    ] as const) {
        const ref = check('lithium', other);
        assert.equal(ref.verdict, expected, `lithium + ${other}: expected ${expected}, got ${ref.verdict}`);
        for (const [a, b] of [['lithium-carbonate', other], [other, 'lithium-carbonate']]) {
            const r = check(a, b);
            assert.equal(r.verdict, ref.verdict, `${a} + ${b}: verdict differs from lithium`);
            assert.equal(r.note, ref.note, `${a} + ${b}: note differs from lithium`);
            assert.ok(r.source, `${a} + ${b}: missing source`);
        }
    }
    // Without detail pages (offline / while loading), matrix pairs still catch Dangerous interactions.
    for (const other of ['lsd', 'psilocybin', 'mdma', 'tramadol', 'dextromethorphan']) {
        assert.equal(check('lithium-carbonate', other, false).verdict, 'Dangerous', `lithium-carbonate + ${other} without details`);
    }
    // The same drug under two names: the doses add up, with details or without
    // (and TripSit's stray MXE self-row on lithium never fires).
    assert.equal(sameDrug(byId.get('lithium')!, byId.get('lithium-carbonate')!), true);
    assert.equal(sameDrug(byId.get('lithium-carbonate')!, byId.get('lithium')!), true);
    assert.equal(sameDrug(byId.get('lithium')!, byId.get('lsd')!), false);
    for (const loaded of [true, false])
        for (const [a, b] of [['lithium-carbonate', 'lithium'], ['lithium', 'lithium-carbonate']]) {
            const r = check(a, b, loaded);
            assert.equal(r.verdict, 'Unsafe');
            assert.match(r.note ?? '', /same drug.*add up/);
            assert.equal(r.source, undefined);
        }
    assert.equal(check('lithium', 'lithium').verdict, 'Unknown');
    // Its page's Mixing table mirrors lithium's chart rows and omits lithium itself.
    const page = mixOf('lithium-carbonate');
    assert.equal(page.get('lsd')?.verdict, 'Dangerous');
    assert.equal(page.get('mdma')?.verdict, 'Dangerous');
    assert.equal(page.get('tramadol')?.verdict, 'Dangerous');
    assert.equal(page.get('ketamine')?.verdict, 'Low risk');
    assert.ok(!page.has('lithium'), 'lithium-carbonate Mixing page does not list lithium against itself');
    assert.ok(!page.has('lithium-carbonate'), 'not itself');
});
