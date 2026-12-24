import { data } from './setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL_DRUGS, drugKey, levelDrug, statusOf, validLevel, zonesOf } from '../src/lib/drugLevels';
import { search, type Detail, type IndexEntry } from '../src/lib/data';
import { sessionEnd } from '../src/lib/advice';
import { courseOf } from '../src/lib/time';
import { traitsOf } from '../src/lib/traits';
import { wordingOf } from '../src/lib/wording';
import { cleanJournal, emptyJournal, merge, parseImport, syncMerge } from '../src/lib/journal';

test('every range is ordered and every id is unique', () => {
    const ids = new Set<string>();
    for (const d of LEVEL_DRUGS) {
        assert.ok(!ids.has(d.id), d.id);
        ids.add(d.id);
        assert.ok(d.low > 0 && d.low < d.high && d.high <= d.alert, d.id);
        assert.ok(d.ids.length > 0, d.id);
    }
});

test('a reading is read against the AGNP range', () => {
    const li = levelDrug('lithium')!;
    assert.equal(statusOf(li, 0.3), 'below');
    assert.equal(statusOf(li, 0.8), 'within');
    // Lithium's alert level is the top of its range.
    assert.equal(statusOf(li, 1.2), 'alert');
    const clz = levelDrug('clozapine')!;
    assert.equal(statusOf(clz, 700), 'above');
    assert.equal(statusOf(clz, 1000), 'alert');
    assert.deepEqual(zonesOf(li).map(z => z.from), [0, 0.5, 1.2]);
});

test('blood levels keep through cleaning, sync, deletion and import', () => {
    const a = { id: 'l1', drug: 'lithium', value: 0.7, time: 1000, at: 1 };
    const b = { id: 'l2', drug: 'other', name: 'Foo', unit: 'ng/mL', value: 3, time: 2000, at: 1 };
    assert.ok(validLevel(a) && validLevel(b));
    assert.ok(!validLevel({ id: 'x', drug: 'other', value: 1, time: 1 }));
    const j = cleanJournal({ ...emptyJournal(), levels: [b, a, { junk: true }] });
    assert.deepEqual(j.levels!.map(e => e.id), ['l1', 'l2']);

    const local = { ...j, levels: [{ ...a, value: 0.9, at: 5 }] , gone: { l2: 9 } };
    const synced = syncMerge(local, j);
    assert.deepEqual(synced.levels, [{ ...a, value: 0.9, at: 5 }]);

    const file = parseImport(JSON.stringify(j), () => undefined)!;
    assert.equal(file.levels!.length, 2);
    const { next } = merge(emptyJournal(), file);
    assert.equal(next.levels!.length, 2);
    assert.equal(merge(next, file).next.levels!.length, 2);
    assert.notEqual(drugKey(b), drugKey({ drug: 'other', name: 'Bar', unit: 'ng/mL' }));
});

test('mianserin is in Drug levels, searchable in the catalogue, and draws a half-life curve', () => {
    const mia = levelDrug('mianserin')!;
    assert.ok(mia);
    assert.equal(mia.group, 'antidepressant');
    assert.equal(mia.unit, 'ng/mL');
    assert.equal(mia.low, 15);
    assert.equal(mia.high, 70);
    assert.equal(mia.alert, 140);
    assert.equal(mia.grade, 3);
    assert.deepEqual(mia.ids, ['mianserin']);
    assert.equal(statusOf(mia, 10), 'below');
    assert.equal(statusOf(mia, 40), 'within');
    assert.equal(statusOf(mia, 100), 'above');
    assert.equal(statusOf(mia, 140), 'alert');
    assert.deepEqual(zonesOf(mia).map(z => z.from), [0, 15, 70, 140]);

    const index = data<IndexEntry[]>('index.json');
    const detail = data<Detail>('substances/mianserin.json');
    assert.equal(detail.id, 'mianserin');
    assert.equal(detail.cas, '24219-97-4');
    assert.equal(detail.summaryZh, undefined);
    assert.equal(detail.summaryZhHans, undefined);
    assert.equal(detail.zhOther, '米塞林');
    assert.ok(detail.summaryTr?.zh && detail.summaryTr?.zhHans);
    assert.ok(detail.pharmacology?.tr?.zh && detail.uses?.tr?.zh);
    assert.equal(detail.uses?.brands, 'Tolvon');
    assert.ok(detail.pharmacology?.body?.some(r => r.what === 'absorbed'));
    assert.equal(detail.pharmacology?.guide, 135);
    assert.deepEqual(detail.pharmacology?.acts, [
        { how: 'antagonist', on: ['5-HT2A receptor', '5-HT2B receptor', '5-HT6 receptor', '5-HT7 receptor', 'LPA1 receptor', 'α1-adrenoceptor'] },
        { how: 'inverse agonist', on: ['5-HT2C receptor'] },
    ]);
    assert.equal(wordingOf(detail), 'level');
    const oral = detail.durationRows.find(r => r.roa === 'Oral');
    assert.ok(oral);
    const course = courseOf(oral);
    assert.ok(course && course.fromHalfLife);
    assert.equal(course.peakStart, 84);
    assert.equal(course.peakEnd, 579);
    assert.equal(course.over, 8004);
    const t0 = 1_700_000_000_000;
    const end = sessionEnd(
        { id: 's1', start: t0, end: t0, ingestions: [{ id: 'd1', substance: 'mianserin', name: 'Mianserin', route: 'Oral', dose: 30, unit: 'mg', estimate: false, time: t0 }] },
        { mianserin: detail },
    );
    assert.equal(end - t0, 720 * 60_000);
    const entry = index.find(e => e.id === 'mianserin');
    assert.ok(entry);
    for (const t of ['sedating', 'dizzy', 'lowbp', 'seizure', 'qt'] as const) {
        assert.ok(traitsOf(entry).has(t), t);
        assert.ok(entry.traits?.includes(t), t);
    }
    const shape = data<{ a: [string, number, number, number][]; b: [number, number, number][] }>('shapes/4184.json');
    assert.equal(shape.a.length, 40);
    assert.equal(shape.a.filter(x => x[0] === 'C').length, 18);
    assert.equal(shape.a.filter(x => x[0] === 'N').length, 2);
    assert.equal(shape.a.filter(x => x[0] === 'H').length, 20);
    assert.equal(shape.b.length, 43);
    for (const [from, to, order] of shape.b) {
        assert.ok(from >= 0 && from < shape.a.length && to >= 0 && to < shape.a.length && from !== to && (order === 1 || order === 2));
    }
    for (const q of ['mianserin', '(RS)-mianserin', 'Tolvon', '米安色林', '米塞林', '24219-97-4']) {
        assert.equal(search(index, q)[0]?.entry.id, 'mianserin', q);
    }
});
