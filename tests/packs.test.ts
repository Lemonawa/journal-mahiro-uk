import './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IndexEntry } from '../src/lib/data';
import { sessionsOf, syncMerge, withoutDoses, emptyJournal, type Ingestion } from '../src/lib/journal';
import { packDosesToLog, packFromSession, packSummary, pureDoseOf, searchPacks, weighedTextOf } from '../src/lib/packs';
import { cleanPerson, emptyPerson, mergePerson, packsOf, personIsEmpty, type Pack, type Person } from '../src/lib/person';

const entry = (id: string, name: string, over: Partial<IndexEntry> = {}): IndexEntry => ({
    id,
    name,
    aliases: '',
    category: 'Other',
    form: 'tablet',
    status: '',
    chemicalClass: '',
    primaryBand: null,
    primaryDuration: null,
    richness: 0,
    ...over,
});

const byId = new Map<string, IndexEntry>([
    ['sertraline', entry('sertraline', 'Sertraline', { aliases: 'Zoloft', zh: '舍曲林', zhHans: '舍曲林' })],
    ['estradiol', entry('estradiol', 'Estradiol', { aliases: 'E2', zh: '雌二醇', zhHans: '雌二醇' })],
    ['caffeine', entry('caffeine', 'Caffeine', { zh: '咖啡因', zhHans: '咖啡因' })],
    ['l-theanine', entry('l-theanine', 'L-Theanine', { zh: 'L-茶胺酸', zhHans: 'L-茶氨酸' })],
]);

test('cleanPerson validates dose packs, renames old ingredients, and drops malformed entries', () => {
    const p = cleanPerson({
        packs: {
            morning: {
                name: 'Morning',
                at: 100,
                items: [
                    { substance: 'sertraline', name: 'Sertraline', route: 'Oral', dose: 50, unit: 'mg' },
                    { substance: 'estradiol', name: 'Estradiol', route: 'Sublingual', dose: null, unit: 'mg' },
                    { substance: 'Chlorphenamine', name: 'Chlorphenamine', route: '', dose: 4, unit: '' },
                    { substance: 'bad', name: 'Bad', route: 'Oral', dose: -5, unit: 'mg' },
                    { substance: '', name: 'Empty', route: 'Oral', dose: 1, unit: 'mg' },
                ],
            },
            broken: { at: 50 },
        },
    });
    assert.deepEqual(Object.keys(p.packs), ['morning']);
    const pk = packsOf(p)[0];
    assert.equal(pk.name, 'Morning');
    assert.equal(pk.items.length, 3);
    assert.deepEqual(pk.items[0], { substance: 'sertraline', name: 'Sertraline', route: 'Oral', dose: 50, unit: 'mg' });
    assert.deepEqual(pk.items[1], { substance: 'estradiol', name: 'Estradiol', route: 'Sublingual', dose: null, unit: 'mg' });
    assert.deepEqual(pk.items[2], { substance: 'chlorphenamine', name: 'Chlorphenamine', route: 'Oral', dose: 4, unit: 'mg' });
    assert.equal(personIsEmpty(p), false);

    // Tombstones survive cleanPerson reload/import, and legacy Person objects without `packs` work safely.
    const withGone = cleanPerson({
        packs: { gone1: { name: 'Old', items: [], gone: true, at: 77 } },
    });
    assert.deepEqual(withGone.packs.gone1, { id: 'gone1', name: 'Old', items: [], at: 77, gone: true });
    assert.deepEqual(packsOf(withGone), []);
    const legacy = { v: 1, medicines: {}, limits: {}, products: {} } as unknown as Person;
    assert.equal(personIsEmpty(legacy), true);
    assert.deepEqual(mergePerson(legacy, withGone).packs.gone1, withGone.packs.gone1);
});

test('mergePerson merges packs to the latest edit and keeps deletions across devices', () => {
    const base: Pack = {
        id: 'p1',
        name: 'Bedtime',
        items: [{ substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg' }],
        at: 10,
    };
    const a = {
        ...emptyPerson(),
        packs: {
            p1: { ...base, name: 'Night pack', at: 20 },
            p2: { id: 'p2', name: 'Morning', items: [], gone: true, at: 30 },
        },
    };
    const b = {
        ...emptyPerson(),
        packs: {
            p1: base,
            p2: { id: 'p2', name: 'Morning', items: [{ substance: 'sertraline', name: 'Sertraline', route: 'Oral', dose: 50, unit: 'mg' }], at: 15 },
            p3: { id: 'p3', name: 'Focus', items: [{ substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg' }], at: 25 },
        },
    };
    const m = mergePerson(a, b);
    assert.deepEqual(mergePerson(b, a), m);
    assert.deepEqual(
        packsOf(m).map(x => [x.id, x.name]),
        [
            ['p3', 'Focus'],
            ['p1', 'Night pack'],
        ],
    );
});

test('searchPacks ranks pack names ahead of item names and supports Chinese and aliases', () => {
    const packs: Pack[] = [
        {
            id: 'a',
            name: '早上的药',
            at: 1,
            items: [
                { substance: 'sertraline', name: 'Sertraline', route: 'Oral', dose: 50, unit: 'mg' },
                { substance: 'estradiol', name: 'Estradiol', route: 'Sublingual', dose: 2, unit: 'mg' },
            ],
        },
        {
            id: 'b',
            name: 'Coffee combo',
            at: 2,
            items: [
                { substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg' },
                { substance: 'l-theanine', name: 'L-Theanine', route: 'Oral', dose: 200, unit: 'mg' },
            ],
        },
    ];
    assert.deepEqual(
        searchPacks(packs, '早', byId).map(p => p.id),
        ['a'],
    );
    assert.deepEqual(
        searchPacks(packs, 'zoloft', byId).map(p => p.id),
        ['a'],
    );
    assert.deepEqual(
        searchPacks(packs, '雌二醇', byId).map(p => p.id),
        ['a'],
    );
    assert.deepEqual(
        searchPacks(packs, 'coffee', byId).map(p => p.id),
        ['b'],
    );
    assert.deepEqual(searchPacks(packs, 'ketamine', byId), []);
    assert.equal(packSummary(packs[1], byId), 'Caffeine 100 mg, L-Theanine 200 mg');
});

test('packDosesToLog keeps 3+ item packs in one session across withoutDoses + syncMerge and handles weighed purity math', () => {
    const t = Date.UTC(2026, 11, 26, 8, 30);
    // Purity round-trip: 100 mg weighed at 80% -> 80 mg pure stored; adjusting to 120 mg weighed -> 96 mg pure.
    assert.equal(weighedTextOf(80, 80), '100');
    assert.equal(pureDoseOf('120', '80'), 96);
    assert.equal(pureDoseOf('120', ''), 120);

    const doses = packDosesToLog({
        packName: 'Morning meds',
        items: [
            { item: { substance: 'sertraline', name: 'Sertraline', route: 'Oral', dose: 80, unit: 'mg', purity: 80 }, dose: pureDoseOf('120', '80'), purity: 80 },
            { item: { substance: 'estradiol', name: 'Estradiol', route: 'Sublingual', dose: 2, unit: 'mg', purity: 90 }, dose: 500, unit: 'μg', estimate: true, purity: null },
            { item: { substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg' }, dose: 100 },
        ],
        time: t,
        startsNew: true,
        extraNote: 'after breakfast',
        stomach: 'full',
        end: t + 1800_000,
        byId,
    });
    assert.equal(doses.length, 3);
    assert.equal(doses[0].fresh, true);
    assert.equal(doses[0].time, t);
    assert.equal(doses[0].dose, 96);
    assert.equal(doses[0].purity, 80);
    assert.equal(doses[0].note, 'Morning meds · after breakfast');
    assert.equal(doses[0].stomach, 'full');
    assert.equal(doses[0].end, t + 1800_000);
    assert.equal(doses[1].fresh, undefined);
    assert.equal(doses[1].time, t + 1);
    assert.equal(doses[1].route, 'Sublingual');
    assert.equal(doses[1].dose, 500);
    assert.equal(doses[1].unit, 'μg');
    assert.equal(doses[1].estimate, true);
    assert.equal(doses[1].purity, undefined);
    assert.equal(doses[1].stomach, undefined);
    assert.equal(doses[1].end, t + 1800_000);
    assert.equal(doses[2].time, t + 2);
    assert.equal(doses[2].stomach, 'full');

    // Logging a pack for someone else sets `who` and does not mark `fresh`.
    const forFriend = packDosesToLog({
        packName: 'Morning meds',
        items: [{ item: { substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg' }, dose: 100 }],
        time: t,
        startsNew: true,
        who: 'Alex',
        byId,
    });
    assert.equal(forFriend[0].who, 'Alex');
    assert.equal(forFriend[0].fresh, undefined);

    // Deleting the first logged dose of a 3-item pack, even when the third item has a
    // lexicographically smaller UUID than the second, stays one session after syncMerge.
    const earlier: Ingestion = {
        id: 'old',
        substance: 'caffeine',
        name: 'Caffeine',
        route: 'Oral',
        dose: 100,
        unit: 'mg',
        estimate: false,
        time: t - 3600_000,
    };
    const ids = ['pk-0', 'zzz-second', 'aaa-third'];
    const logged: Ingestion[] = doses.map((d, k) => ({ ...d, id: ids[k] }));
    const after = withoutDoses({ ...emptyJournal(), ingestions: [earlier, ...logged] }, ['pk-0'], 99);
    const merged = syncMerge(after, emptyJournal());
    const sessions = sessionsOf(merged.ingestions);
    assert.deepEqual(
        sessions.map(s => s.ingestions.map(i => i.id)),
        [['zzz-second', 'aaa-third'], ['old']],
    );
});

test('packFromSession keeps unique substance+route pairs (normalizing empty route to Oral) in chronological order', () => {
    const t = Date.UTC(2026, 11, 26, 9, 0);
    const list: Ingestion[] = [
        { id: '3', substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 50, unit: 'mg', estimate: false, time: t + 7200_000 },
        { id: '1', substance: 'caffeine', name: 'Caffeine', route: '', dose: 100, unit: 'mg', estimate: false, time: t },
        { id: '2', substance: 'estradiol', name: 'Estradiol', route: 'Sublingual', dose: 2, unit: 'mg', estimate: true, time: t + 60_000 },
        { id: '4', substance: 'estradiol', name: 'Estradiol', route: 'Oral', dose: 2, unit: 'mg', estimate: false, time: t + 120_000 },
    ];
    const items = packFromSession(list, byId);
    assert.deepEqual(items, [
        { substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg' },
        { substance: 'estradiol', name: 'Estradiol', route: 'Sublingual', dose: 2, unit: 'mg', estimate: true },
        { substance: 'estradiol', name: 'Estradiol', route: 'Oral', dose: 2, unit: 'mg' },
    ]);
});
