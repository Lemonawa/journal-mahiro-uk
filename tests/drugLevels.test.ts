import './setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVEL_DRUGS, drugKey, levelDrug, statusOf, validLevel, zonesOf } from '../src/lib/drugLevels';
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
