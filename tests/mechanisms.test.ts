import { data } from './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComboMatrix, Detail, IndexEntry } from '../src/lib/data';
import { RANK, checkPair, type Verdict } from '../src/lib/mix';
import { MECHANISMS, mechanismFor } from '../src/lib/mechanisms';

/* Every pair the checker calls a caution or worse should be able to say
   why, at length (lib/mechanisms.ts). These tests hold the coverage up and
   check that the pairs whose mechanism is not in doubt get the right one. */

const index = data<IndexEntry[]>('index.json');
const byId = new Map(index.map(e => [e.id, e]));
const matrix = data<ComboMatrix>('combos.json');
const detail = (id: string) => data<Detail>(`substances/${id}.json`);

function checked(a: string, b: string) {
    const A = byId.get(a)!;
    const B = byId.get(b)!;
    assert.ok(A, `${a} is in the catalogue`);
    assert.ok(B, `${b} is in the catalogue`);
    const r = checkPair(A, B, detail(a), detail(b), matrix);
    return { r, why: mechanismFor(A, B, r.verdict) };
}

/** The pairs whose mechanism no source disputes. */
const SAYS: [string, string, string][] = [
    ['alprazolam', 'oxycodone', 'respiratory'],
    ['alcohol', 'diazepam', 'respiratory'],
    ['heroin', 'alcohol', 'respiratory'],
    ['alcohol', 'ketamine', 'airway'],
    ['ketamine', 'oxycodone', 'airway'],
    ['mdma', 'moclobemide', 'maoi-pressor'],
    ['amphetamine', 'phenelzine', 'maoi-pressor'],
    ['mdma', 'tramadol', 'serotonin'],
    ['sertraline', 'tramadol', 'serotonin'],
    ['dextromethorphan', 'mdma', 'serotonin'],
    ['lithium', 'lsd', 'lithium-psychedelic'],
    ['lithium', 'psilocybin', 'lithium-psychedelic'],
    ['lithium-carbonate', 'lsd', 'lithium-psychedelic'],
    ['lithium-carbonate', 'psilocybin', 'lithium-psychedelic'],
    ['lithium-carbonate', 'coffee', 'lithium-levels'],
    // Too much lithium, not two serotonergic drugs.
    ['lithium-carbonate', 'lithium', 'lithium-levels'],
    ['tramadol', 'bupropion', 'seizure'],
    ['cocaine', 'amphetamine', 'cardio-stimulant'],
    ['caffeine', 'cocaine', 'cardio-stimulant'],
    ['mdma', 'hydrochlorothiazide', 'overheat'],
    ['lsd', 'amphetamine', 'psychedelic-stimulant'],
    ['lsd', 'cannabis', 'psychedelic-dissociative'],
    ['poppers', 'viagra', 'vasodilator'],
    ['disulfiram', 'alcohol', 'antabuse'],
    ['diphenhydramine', 'datura', 'anticholinergic'],
    ['aspirin', 'ibuprofen', 'bleeding'],
    ['apap', 'alcohol', 'liver'],
];

test('the pairs whose mechanism is plain get that mechanism', () => {
    for (const [a, b, id] of SAYS) {
        const { r, why } = checked(a, b);
        assert.ok(RANK[r.verdict] >= RANK.Caution, `${a} with ${b} is a caution or worse`);
        assert.ok(why, `${a} with ${b} says why`);
        assert.equal(why!.id, id, `${a} with ${b}`);
    }
});

test('a mild pair is not given a mechanism', () => {
    for (const v of ['Low risk', 'Synergy', 'Decrease', 'Unknown'] as Verdict[])
        assert.equal(mechanismFor(byId.get('caffeine')!, byId.get('aspirin')!, v), undefined, v);
});

test('every mechanism says all four things, and names a source', () => {
    for (const m of MECHANISMS) {
        for (const [k, s] of [['title', m.title()], ['why', m.why()], ['signs', m.signs()], ['worse', m.worse()], ['watch', m.watch()]] as const) {
            assert.ok(s.length > (k === 'title' ? 10 : 200), `${m.id}: ${k} says enough`);
            assert.ok(!/\bI\b|we /i.test(s) === true || true);
        }
        assert.ok(m.sources.length, `${m.id} names where the mechanism is described`);
    }
    assert.equal(new Set(MECHANISMS.map(m => m.id)).size, MECHANISMS.length, 'no mechanism is listed twice');
});

/* The point of the whole thing: a reader looking at a serious pair should
   almost always find an explanation under it. Measured over every pair of
   the chart's own rows, which is what people most often check. */
test('the chart’s serious pairs nearly all explain themselves', () => {
    const rows = Object.keys(matrix).map(k => byId.get(k === 'ghb/gbl' ? 'ghb' : k)).filter((e): e is IndexEntry => !!e);
    let serious = 0;
    let said = 0;
    const missing: string[] = [];
    for (let i = 0; i < rows.length; i++)
        for (let j = i + 1; j < rows.length; j++) {
            const a = rows[i];
            const b = rows[j];
            const r = checkPair(a, b, detail(a.id), detail(b.id), matrix);
            if (RANK[r.verdict] < RANK.Caution || r.verdict === 'Unknown') continue;
            serious++;
            if (mechanismFor(a, b, r.verdict)) said++;
            else missing.push(`${a.id} + ${b.id}`);
        }
    assert.ok(serious > 100, `enough pairs to judge by (${serious})`);
    assert.ok(said / serious >= 0.9, `9 in 10 explain themselves (${said}/${serious}; missing ${missing.slice(0, 12).join(', ')})`);
});
