import test from 'node:test';
import assert from 'node:assert/strict';
import './setup';
import { cleanJournal, emptyJournal, merge, othersOf, parseImport, sessionsOf, syncMerge, withoutDoses, type Ingestion, type OtherDose } from '../src/lib/journal';
import { doseCourse, type Course } from '../src/lib/time';
import { parse, href } from '../src/lib/routes';

const H = 3600_000;
const t0 = Date.UTC(2026, 10, 1, 20);
const dose = (id: string, time: number, extra: Partial<Ingestion> = {}): Ingestion => ({ id, substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg', estimate: false, time, ...extra });
const theirs = (id: string, time: number, who = 'Ann'): OtherDose => ({ ...dose(id, time), who });
const course: Course = { firstEffects: 30, peakStart: 60, peakEnd: 120, over: 300, afterEnd: null, total: null, spans: {} };

test('a full stomach starts a swallowed dose later, and only a swallowed one', () => {
    const c = doseCourse(course, { route: 'Oral', time: t0, stomach: 'full' });
    assert.deepEqual([c.firstEffects, c.peakStart, c.peakEnd, c.over], [210, 240, 300, 480]);
    assert.equal(doseCourse(course, { route: 'Insufflated', time: t0, stomach: 'full' }), course);
    assert.equal(doseCourse(course, { route: 'Oral', time: t0, stomach: 'empty' }), course);
});

test('a dose taken over two hours peaks on until after its end', () => {
    const c = doseCourse(course, { route: 'Oral', time: t0, end: t0 + 2 * H });
    assert.deepEqual([c.firstEffects, c.peakStart, c.peakEnd, c.over], [30, 180, 240, 420]);
});

test('doses for others belong to the session they were taken in, and go with it', () => {
    const ingestions = [dose('a', t0), dose('c', t0 + 48 * H)];
    const others = [theirs('o1', t0 + H), theirs('o2', t0 + 49 * H, 'Bo')];
    const sessions = sessionsOf(ingestions);
    const [later, first] = sessions;
    assert.deepEqual(othersOf(first, sessions, others).map(o => o.id), ['o1']);
    assert.deepEqual(othersOf(later, sessions, others).map(o => o.id), ['o2']);
    const next = withoutDoses({ ...emptyJournal(), ingestions, others }, ['a'], 5);
    assert.deepEqual(next.others!.map(o => o.id), ['o2']);
    assert.equal(next.gone!.o1, 5);
});

test('others’ doses sync, keep the newer change, and stay deleted', () => {
    const local = { ...emptyJournal(), others: [{ ...theirs('o1', t0), dose: 50, at: 2 }, theirs('o2', t0)] };
    const remote = { ...emptyJournal(), others: [{ ...theirs('o1', t0), dose: 80, at: 1 }], gone: { o2: 3 } };
    const out = syncMerge(local, remote);
    assert.deepEqual(out.others!.map(o => [o.id, o.dose]), [['o1', 50]]);
    assert.equal(cleanJournal({ ...out, others: [{ id: 'x', substance: 'y', time: 1 }] }).others, undefined);
});

test('a PsychonautWiki Journal file brings end times, stomachs, places, custom units and other people', () => {
    const file = {
        customUnits: [{ id: 7, substanceName: 'MDMA', name: 'capsule', dose: 40, originalUnit: 'mg', isEstimate: false, unit: 'capsule' }],
        experiences: [
            {
                title: 'Night',
                text: '',
                isFavorite: true,
                location: { name: 'Home', latitude: 51.5, longitude: -0.12 },
                ingestions: [
                    { substanceName: 'Alcohol', time: t0, endTime: t0 + 2 * H, administrationRoute: 'ORAL', dose: 20, units: 'mL', isDoseAnEstimate: false, stomachFullness: 'HALFFULL' },
                    { substanceName: 'MDMA', time: t0 + H, administrationRoute: 'ORAL', dose: 2, units: 'capsule', isDoseAnEstimate: false, customUnitId: 7 },
                    { substanceName: 'MDMA', time: t0 + H, administrationRoute: 'ORAL', dose: 80, units: 'mg', isDoseAnEstimate: false, consumerName: 'Ann' },
                ],
            },
        ],
    };
    const d = parseImport(JSON.stringify(file), n => ({ id: n.toLowerCase(), name: n }))!;
    assert.equal(d.ingestions.length, 2);
    const [alc, mdma] = d.ingestions;
    assert.equal(alc.end, t0 + 2 * H);
    assert.equal(alc.stomach, 'half');
    assert.equal(mdma.dose, 80);
    assert.equal(mdma.unit, 'mg');
    assert.match(mdma.note!, /2 × capsule/);
    assert.deepEqual(d.others!.map(o => [o.who, o.dose]), [['Ann', 80]]);
    const m = d.meta![alc.id];
    assert.deepEqual([m.title, m.place, m.lat, m.lon, m.favorite], ['Night', 'Home', 51.5, -0.12, true]);
    // Brought in twice, nothing doubles.
    const once = merge(emptyJournal(), d).next;
    const twice = merge(once, parseImport(JSON.stringify(file), n => ({ id: n.toLowerCase(), name: n }))!).next;
    assert.equal(twice.others!.length, 1);
    assert.equal(twice.ingestions.length, 2);
});

test('Safer use has an address of its own, and one for each topic', () => {
    assert.deepEqual(parse('/safer'), { page: 'safer' });
    assert.deepEqual(parse('/safer/testing'), { page: 'safer', topic: 'testing' });
    assert.deepEqual(parse('/safer/nonsense'), { page: 'safer' });
    assert.equal(href({ page: 'safer', topic: 'spray' }), '/safer/spray');
});

test('a PsyLog file brings its ratings and stomachs, spelled as PsyLog writes them', () => {
    // As PsyLog for Android exports it: ratings by their raw value, stomach and route by enum name.
    const android = {
        experiences: [
            {
                title: 'Evening',
                text: 'calm',
                creationDate: t0,
                sortDate: t0,
                isFavorite: false,
                ingestions: [{ substanceName: 'Pregabalin', time: t0, endTime: null, creationDate: t0, administrationRoute: 'ORAL', dose: 150, isDoseAnEstimate: false, units: 'mg', stomachFullness: 'QUARTER_FULL' }],
                ratings: [
                    { option: 'plusMinus', time: t0 + H, creationDate: t0 + H },
                    { option: 'twoPlus', time: null, creationDate: t0 + 3 * H },
                ],
                timedNotes: [],
            },
        ],
        substanceCompanions: [{ substanceName: 'Pregabalin', color: 'BLUE' }],
        customSubstances: [],
        customUnits: [],
    };
    const d = parseImport(JSON.stringify(android), n => ({ id: n.toLowerCase(), name: n }))!;
    assert.equal(d.ingestions[0].stomach, 'quarter');
    assert.deepEqual(d.feels!.map(f => f.rating), ['±']);
    assert.equal(d.meta![d.ingestions[0].id].rating, '++');
    // PsyLog for iOS: the same, in camel case.
    const ios = JSON.parse(JSON.stringify(android).replace('QUARTER_FULL', 'quarterFull').replace('"ORAL"', '"oral"'));
    const e = parseImport(JSON.stringify(ios), n => ({ id: n.toLowerCase(), name: n }))!;
    assert.equal(e.ingestions[0].stomach, 'quarter');
    assert.equal(e.ingestions[0].route, 'Oral');
});

test('a dose in the newer Journal’s own unit, with no substance named, takes the substance from the unit', () => {
    const file = {
        exportSource: 'iOS Journal',
        customUnits: [
            { id: '3', name: 'Pill', unit: 'pill', doseComponents: [{ substanceName: 'Pregabalin', dose: 75, units: 'mg' }] },
            { id: 4, name: 'Half pill', unit: 'half', doseComponents: [{ customUnitId: 3 }] },
        ],
        experiences: [
            {
                title: '',
                text: '',
                ingestions: [
                    { substanceName: null, customUnitId: '3', time: t0, administrationRoute: 'ORAL', dose: 2, isDoseAnEstimate: false },
                    { substanceName: null, customUnitId: 4, time: t0 + H, administrationRoute: 'ORAL', dose: 1, isDoseAnEstimate: false },
                    { substanceName: null, customUnitId: 99, time: t0 + 2 * H, administrationRoute: 'ORAL', dose: 1, isDoseAnEstimate: false },
                ],
            },
        ],
    };
    const d = parseImport(JSON.stringify(file), n => ({ id: n.toLowerCase(), name: n }))!;
    assert.deepEqual(d.ingestions.map(i => [i.substance, i.dose, i.unit]), [
        ['pregabalin', 150, 'mg'],
        ['pregabalin', null, 'mg'],
    ]);
});
