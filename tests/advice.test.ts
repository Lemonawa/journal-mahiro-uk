import { data } from './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    asOne,
    chartable,
    daysInARow,
    goingOn,
    goingSession,
    halfLifeHours,
    lastNightOf,
    lastTaken,
    lastTime,
    lingerHours,
    lingering,
    nightTotal,
    paracetamolMg,
    runs,
    sessionEnd,
    sessionOver,
    takenAs,
    stopKind,
} from '../src/lib/advice';
import { whereEach, whereLine, whereNote, whereSummary } from '../src/components/SessionChart';
import { bloodAlcohol, bloodAlcoholAt } from '../src/lib/alcohol';
import type { Detail, IndexEntry } from '../src/lib/data';
import { applyMerged, emptyJournal, sessionsOf, type Ingestion, type Session } from '../src/lib/journal';
import { applyWeight } from '../src/lib/store';
import { courseForDose, latestOf, parseSpan } from '../src/lib/time';
import { snapshot } from '../src/lib/watch';
import { takenDaily, wordingOf } from '../src/lib/wording';
import { stacks } from '../src/lib/curve';
import { chartDoses, pairsOf } from '../src/pages/Journal';
import { splitNow } from '../src/pages/Now';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const index = data<IndexEntry[]>('index.json');
const byId = new Map(index.map(e => [e.id, e]));
const detail = (id: string) => data<Detail>(`substances/${id}.json`);

let n = 0;
const dose = (substance: string, time: number, over: Partial<Ingestion> = {}): Ingestion => ({
    id: `d${n++}`,
    substance,
    name: substance,
    route: 'Oral',
    dose: 100,
    unit: 'mg',
    estimate: false,
    time,
    ...over,
});

test('a half-life is read from the first figure, at its upper end', () => {
    assert.equal(halfLifeHours('1–3 days (acute); 4–6 days (chronic)'), 72);
    assert.equal(halfLifeHours('11.6 hours'), 11.6);
    assert.equal(halfLifeHours('4.5–7 hours (mean 6.3 hours)'), 7);
    assert.equal(halfLifeHours('MDMA: 8.7 (range 4.6–16) hours'), 16);
    assert.equal(halfLifeHours('(50 hours); 20–100 hours'), 50);
    assert.equal(halfLifeHours('30 min'), 0.5);
    assert.equal(halfLifeHours('unknown'), null);
    assert.equal(halfLifeHours(undefined), null);
});

test('a drug is reckoned with for five half-lives, a day at least, and a label’s wait where it is longer', () => {
    assert.equal(lingerHours('fluoxetine', detail('fluoxetine')), 35 * 24);
    assert.equal(lingerHours('phenelzine', detail('phenelzine')), 14 * 24);
    assert.equal(lingerHours('sertraline', detail('sertraline')), 26 * 5);
    assert.equal(lingerHours('mianserin', detail('mianserin')), 61 * 5);
    assert.equal(lingerHours('lithium', detail('lithium')), 24 * 5);
    assert.equal(lingerHours('lithium-carbonate', detail('lithium-carbonate')), 24 * 5);
    assert.equal(lingerHours('n-methylephedrin', detail('n-methylephedrin')), 6 * 5);
    // An unparseable body half-life falls through to durationRows[].halfLife.
    assert.equal(
        lingerHours('x', { ...detail('lithium-carbonate'), pharmacology: { text: '', body: [{ what: 'halfLife', says: 'unknown' }] } }),
        24 * 5,
    );
    assert.equal(lingerHours('pregabalin', detail('pregabalin')), 35);
    assert.equal(lingerHours('nothing-known'), 24);
    // Never past three weeks on a half-life alone.
    assert.ok(lingerHours('diazepam', detail('diazepam')) <= 21 * 24);
});

test('the mianserin and MAOI waiting period applies in either direction and only to that pair', () => {
    const now = Date.UTC(2026, 10, 27);
    const recent = (past: string, current: string, ago: number) =>
        lingering([dose(past, now - ago)], { [past]: detail(past) }, now, undefined, byId.get(current), byId);
    for (const [a, b] of [['moclobemide', 'mianserin'], ['mianserin', 'moclobemide'], ['tetrahydroharmine', 'mianserin'], ['mianserin', 'tetrahydroharmine']]) {
        assert.equal(recent(a, b, 14 * DAY - 1).length, 1);
        assert.equal(recent(a, b, 14 * DAY).length, 0);
    }
    assert.equal(recent('moclobemide', 'caffeine', 13 * DAY).length, 0);
});

test('what was logged days ago and is still at work is found; what has left is not', () => {
    const now = Date.UTC(2026, 10, 27, 20);
    const details = { fluoxetine: detail('fluoxetine'), pregabalin: detail('pregabalin'), sertraline: detail('sertraline'), 'lithium-carbonate': detail('lithium-carbonate') };
    const list = [
        dose('fluoxetine', now - 20 * DAY),
        dose('fluoxetine', now - 30 * DAY),
        dose('pregabalin', now - 3 * DAY),
        dose('sertraline', now - 4 * DAY),
        dose('sertraline', now - 2 * HOUR),
        dose('lithium-carbonate', now - 3 * DAY),
    ];
    const still = lingering(list, details, now);
    assert.deepEqual(still.map(i => i.substance).sort(), ['fluoxetine', 'lithium-carbonate', 'sertraline']);
    assert.equal(still.find(i => i.substance === 'fluoxetine')!.time, now - 20 * DAY);
    assert.equal(lingering([dose('lithium-carbonate', now - 5 * DAY)], details, now).length, 0);
});

test('last time is the last night with something written, never tonight', () => {
    const now = Date.UTC(2026, 10, 27, 22);
    const a = dose('mdma', now - 60 * DAY);
    const b = dose('mdma', now - 30 * DAY, { note: 'second half an hour too soon' });
    const c = dose('mdma', now - 10 * DAY);
    const tonight = dose('mdma', now - 2 * HOUR, { note: 'tonight' });
    const j = { ...emptyJournal(), ingestions: [a, b, c, tonight], meta: { [a.id]: { note: 'Too much. 80 mg would have done.', rating: '+++' } } };
    const last = lastTime(j, 'mdma', now);
    assert.ok(last);
    assert.deepEqual(last.doseNotes, ['second half an hour too soon']);
    assert.equal(last.session.id, b.id);
    assert.equal(lastTime({ ...j, ingestions: [a, tonight] }, 'mdma', now)?.note, 'Too much. 80 mg would have done.');
    assert.equal(lastTime(j, 'lsd', now), null);
    assert.equal(lastTime({ ...emptyJournal(), ingestions: [tonight] }, 'mdma', now), null);
});

test('a night’s total adds what converts and counts what doesn’t', () => {
    const now = Date.UTC(2026, 10, 27, 23);
    const list = [
        dose('mdma', now - 3 * HOUR, { dose: 80 }),
        dose('mdma', now - 1 * HOUR, { dose: 0.04, unit: 'g' }),
        dose('mdma', now - 2 * HOUR, { dose: null }),
        dose('mdma', now - 2 * HOUR, { dose: 1, unit: 'tabs' }),
        dose('lsd', now - 2 * HOUR, { dose: 100, unit: 'μg' }),
        dose('mdma', now - 40 * DAY, { dose: 500 }),
    ];
    assert.deepEqual(nightTotal(list, 'mdma', now, 'mg'), { total: 120, unknown: 2 });
    assert.equal(lastNightOf(list, 'mdma', now), now - 40 * DAY);
    assert.equal(lastNightOf(list, 'lsd', now), null);
});

test('paracetamol is added up over 24 hours, whatever it was logged in', () => {
    const now = Date.UTC(2026, 10, 27, 23);
    const list = [
        dose('apap', now - 2 * HOUR, { dose: 1, unit: 'g' }),
        dose('apap', now - 20 * HOUR, { dose: 650 }),
        dose('apap', now - 25 * HOUR, { dose: 1000 }),
        dose('apap', now - 3 * HOUR, { dose: 2, unit: 'tabs' }),
        dose('dextromethorphan', now - 2 * HOUR, { dose: 300 }),
    ];
    assert.deepEqual(paracetamolMg(list, now), { mg: 1650, unknown: 1 });
    assert.ok(byId.has('apap'), 'paracetamol is in the catalogue as apap');
});

test('days in a row are calendar days, up to today or yesterday', () => {
    const noon = new Date(2026, 10, 27, 12).getTime();
    const list = [0, 1, 2, 3, 5].map(k => dose('pregabalin', noon - k * DAY));
    assert.equal(daysInARow(list, 'pregabalin', noon), 4);
    assert.equal(daysInARow(list.slice(1), 'pregabalin', noon), 3);
    assert.equal(daysInARow(list.slice(2), 'pregabalin', noon), 0);
    // Two doses a day are one day.
    assert.equal(daysInARow([...list, dose('pregabalin', noon - HOUR)], 'pregabalin', noon), 4);
});

test('a week of pregabalin every day is noticed; a week of caffeine is not', () => {
    const noon = new Date(2026, 10, 27, 12).getTime();
    const week = (id: string, days = 8) => Array.from({ length: days }, (_, k) => dose(id, noon - k * DAY));
    const found = runs([...week('pregabalin'), ...week('caffeine'), ...week('diazepam', 3), ...week('tramadol', 9)], byId, noon);
    assert.deepEqual(found, [
        { id: 'tramadol', days: 9, kind: 'opioid' },
        { id: 'pregabalin', days: 8, kind: 'gabapentinoid' },
    ]);
    assert.equal(stopKind(byId.get('alprazolam')!), 'benzodiazepine');
    assert.equal(stopKind(byId.get('etizolam')!), 'benzodiazepine');
    assert.equal(stopKind(byId.get('zolpidem')!), 'z-drug');
    assert.equal(stopKind(byId.get('lsd')!), null);
});

test('a session is over once everything in it has ended, with no hour after', () => {
    // Water at 18:53 and estradiol valerate under the tongue at 22:30: once
    // both read as over, the next dose starts a new session.
    const t0 = Date.UTC(2026, 10, 28, 10, 53);
    const s = sessionsOf([dose('water', t0), dose('estradiol-valerate', t0 + 3.6 * HOUR, { route: 'Sublingual' })])[0];
    const details = { water: detail('water'), 'estradiol-valerate': detail('estradiol-valerate') };
    const end = sessionEnd(s, details);
    assert.equal(sessionOver(s, details, end - 60_000), false);
    assert.equal(sessionOver(s, details, end), true);
    assert.equal(sessionOver(s, details, end + 10 * 60_000), true);

    // Lithium carbonate carries an exact oral 24 h half-life course, caps sessionEnd at 12 h,
    // and reads as still in the body rather than over or missing duration data.
    const liDose = dose('lithium-carbonate', t0);
    const liDetail = detail('lithium-carbonate');
    const liCourse = courseForDose(liDetail.durationRows, liDose);
    assert.ok(liCourse?.exact && liCourse.course.fromHalfLife);
    const liSession = sessionsOf([liDose])[0];
    const liDetails = { 'lithium-carbonate': liDetail };
    assert.equal(sessionEnd(liSession, liDetails), t0 + 12 * HOUR);
    const liChart = chartDoses(liSession, liDetails, () => '');
    assert.equal(whereSummary(liChart, t0 + 30 * 60_000), '1 probably still in the body');
    // Lithium and lithium carbonate together are the same drug twice, said once.
    const both = sessionsOf([liDose, dose('lithium', t0 + 60_000)])[0];
    assert.deepEqual(pairsOf(both, byId, { ...liDetails, lithium: detail('lithium') }).map(p => p.verdict), ['Unsafe']);
});

test('the same drug logged under its other name in the last day is found, either way round', () => {
    const t = Date.UTC(2026, 11, 25, 20);
    const li = byId.get('lithium')!;
    const carb = byId.get('lithium-carbonate')!;
    const list = [
        dose('lithium', t - 9 * HOUR, { id: 'a' }),
        dose('lithium', t - 2 * HOUR, { id: 'b' }),
        dose('lithium', t + HOUR / 2, { id: 'later' }),
        dose('caffeine', t - HOUR, { id: 'c' }),
        dose('lithium-carbonate', t - 3 * HOUR, { id: 'd' }),
    ];
    assert.equal(takenAs(list, carb, byId, t)?.id, 'b');
    assert.equal(takenAs(list, li, byId, t)?.id, 'd');
    assert.equal(takenAs(list, byId.get('caffeine')!, byId, t), undefined);
    // The same entry again is the redose warning's, and a day on it's the next dose.
    assert.equal(takenAs([dose('lithium-carbonate', t - HOUR)], carb, byId, t), undefined);
    assert.equal(takenAs([dose('lithium', t - 25 * HOUR)], carb, byId, t), undefined);
});

test('a session is over at the minute the lines in it say so, for everything timed', () => {
    const t0 = Date.UTC(2026, 11, 25);
    let n = 0;
    for (const e of index) {
        const d = detail(e.id);
        for (const { roa } of d.durationRows) {
            const i = dose(e.id, t0, { route: roa });
            const course = courseForDose(d.durationRows, i)?.course;
            // One worked out from its half-life lets go of a session after 12 hours.
            if (!course || course.fromHalfLife) continue;
            n++;
            const s = sessionsOf([i])[0];
            const line = (t: number) => whereEach([{ id: i.id, time: t0, color: '', course, strength: 1 }], t)[0].over;
            const end = sessionEnd(s, { [e.id]: d });
            assert.ok(end >= t0 + (parseSpan(d.durationRows.find(r => r.roa === roa)?.total)?.max ?? 0) * 60_000, `${e.id}, ${roa}`);
            assert.deepEqual([line(end - 1000), line(end)], [false, true], `${e.id}, ${roa}`);
        }
    }
    assert.ok(n > 900);
});

test('alcohol isn’t over while the estimate still has some in the blood', () => {
    const t0 = Date.UTC(2026, 11, 25, 12);
    // Ten drinks in five hours, one every half an hour.
    const s = sessionsOf(Array.from({ length: 10 }, (_, k) => dose('alcohol', t0 + k * 0.5 * HOUR, { dose: 14, unit: 'g' })))[0];
    const details = { alcohol: detail('alcohol') };
    const last = s.ingestions[9].time;
    // With no body weight known, as for someone of 60 kg.
    applyWeight(null);
    assert.equal(sessionEnd(s, details), bloodAlcohol(s.ingestions, 60)!.clearAt);
    applyWeight({ kg: 70, unit: 'kg', at: 1 });
    const end = sessionEnd(s, details);
    assert.equal(end, bloodAlcohol(s.ingestions, 70)!.clearAt);
    assert.ok(end > last + 12 * HOUR);
    assert.ok(bloodAlcoholAt(s.ingestions, 70, end - 60_000));
    assert.equal(bloodAlcoholAt(s.ingestions, 70, end + 1000), null);
    // The lines say it's over at that same moment, and the curve lands where it did.
    const lines = (t: number, kg?: number | null) => whereEach(chartDoses(s, details, () => '', kg), t)[0];
    assert.deepEqual([lines(end - 1000).over, lines(end + 1).over], [false, true]);
    assert.equal(lines(end).end, lines(end, null).end);
    // Someone else's, whose weight isn't known, never goes by the reader's own.
    assert.equal(lines(end, null).latest, bloodAlcohol(s.ingestions, 60)!.clearAt);
    // So does the reminder before an eleventh.
    const by = (list: Ingestion[], t: number) => lastTaken(list, 'alcohol', details.alcohol, t)!;
    const again = by(s.ingestions, end - 1000);
    assert.deepEqual([again.dose.id, again.byBlood, again.dose.time + latestOf(again.course!) * 60_000], [s.ingestions[9].id, true, end]);
    assert.equal(by([s.ingestions[0]], t0 + HOUR).byBlood, false);
    // One drink is gone before the source's longest.
    const one = sessionsOf([dose('alcohol', t0, { dose: 14, unit: 'g' })])[0];
    assert.equal(sessionEnd(one, details), t0 + 5 * HOUR);
    applyWeight(null);
});

test('a medicine timed by its half-life lets go of its session after 12 hours, before it’s gone', () => {
    const t0 = Date.UTC(2026, 11, 25);
    const s = sessionsOf([dose('theophylline', t0)])[0];
    const details = { theophylline: detail('theophylline') };
    assert.equal(sessionEnd(s, details), t0 + 12 * HOUR);
    assert.equal(sessionEnd(s, details, Infinity), t0 + 33 * HOUR);
});

test('someone watching sees the same end: how long it was taken over, and on how full a stomach', () => {
    const t0 = Date.now() - 6 * HOUR;
    const taken = dose('oxycodone', t0, { dose: 10, end: t0 + HOUR, stomach: 'full' });
    applyMerged({ ...emptyJournal(), ingestions: [taken] });
    const seen = snapshot({ id: 'a', token: 'b', key: 'c', expires: Date.now() + DAY, every: 0, checked: t0 }).doses as Ingestion[];
    const details = { oxycodone: detail('oxycodone') };
    assert.equal(sessionEnd(sessionsOf(seen)[0], details), sessionEnd(sessionsOf([taken])[0], details));
    // On an empty stomach and all at once, 8 hours: here an hour later, and three more for the meal.
    assert.equal(sessionEnd(sessionsOf(seen)[0], details), t0 + 12 * HOUR);
    applyMerged(emptyJournal());
});

test('someone watching a long session sees it to its end, until a newer one begins', () => {
    const now = Date.now();
    const long = dose('lsd', now - 13 * HOUR, { dose: 100, unit: 'µg' });
    const later = dose('caffeine', now + 3 * HOUR, { fresh: true });
    const seen = (ingestions: Ingestion[], over = {}) => {
        applyMerged({ ...emptyJournal(), ingestions });
        return snapshot({ id: 'a', token: 'b', key: 'c', expires: now + DAY, every: 0, checked: now, ...over }).doses.map(d => d.id);
    };
    // Shared from its own page, it's there more than twelve hours after its last dose, beside one logged for later too.
    assert.deepEqual(seen([long], { session: long.id }), [long.id]);
    assert.deepEqual(seen([long, later], { session: long.id }), [long.id]);
    // Once a newer one has begun, that's the one that's seen.
    const newer = dose('caffeine', now - HOUR, { fresh: true });
    assert.deepEqual(seen([long, newer], { session: long.id }), [newer.id]);
    // One nobody chose to share isn't sent, however recent.
    assert.deepEqual(seen([long]), []);
    assert.deepEqual(seen([long], { session: 'another' }), []);
    applyMerged(emptyJournal());
});

test('a line names the time it usually ends by, then the latest; the summary has the latest all along', () => {
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const d = { id: 'a', time: t0, color: '', label: 'Oxycodone', strength: 1, course: courseForDose(detail('oxycodone').durationRows, { route: 'Oral', time: t0 })!.course };
    const at = (h: number) => {
        const now = t0 + h * HOUR;
        const w = whereEach([d], now)[0];
        return [whereLine(w, now), whereNote(w, now), whereSummary([d], now)];
    };
    const going = '1 still going, until 16:00 at the latest';
    assert.deepEqual(at(3.5), ['Oxycodone: wearing off, ends around 12:20', 'wearing off, until about 12:20', going]);
    assert.deepEqual(at(5), ['Oxycodone: may still be active until 16:00', 'may still be active until 16:00', going]);
    assert.deepEqual(at(8), ['Oxycodone is over', 'over', 'All of it is over']);
    // Nothing is known of how long the other lasts, so not all of it is over.
    const other = { id: 'b', time: t0, color: '', label: 'My own', strength: 1, course: null };
    assert.equal(whereSummary([d, other], t0 + 5 * HOUR), going);
    assert.equal(whereSummary([d, other], t0 + 8 * HOUR), 'My own: no data on duration');
});

test('taken again, it goes by the newest dose that may not be over: one swallowed can outlast one snorted since', () => {
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const oxy = detail('oxycodone');
    const took = (id: string, route: string, h: number) => dose('oxycodone', t0 + h * HOUR, { id, route, dose: 10, unit: 'mg' });
    const swallowed = took('a', 'Oral', 0);
    const snorted = took('b', 'Insufflated', 1);
    const by = (h: number) => lastTaken([swallowed, snorted], 'oxycodone', oxy, t0 + h * HOUR)!.dose.id;
    const lasts = (i: Ingestion) => latestOf(courseForDose(oxy.durationRows, i)!.course) / 60;
    assert.ok(lasts(swallowed) > lasts(snorted) + 1);
    assert.equal(by(2), 'b');
    assert.equal(by(1 + lasts(snorted) - 0.1), 'b');
    assert.equal(by(1 + lasts(snorted)), 'a');
    // With both over, the newest.
    assert.equal(by(lasts(swallowed)), 'b');
    assert.equal(lastTaken([], 'oxycodone', oxy, t0), null);
});

test('a medicine’s next dose isn’t taken for one more, whichever kind the catalogue files it under', () => {
    const daily = (id: string) => takenDaily(data<Detail>(`substances/${id}.json`));
    for (const id of ['quetiapine', 'mirtazapine', 'haloperidol', 'risperidone', 'prochlorperazine', 'venlafaxine', 'estradiol']) assert.ok(daily(id), id);
    // Tianeptine is an opioid too: that one adds to what's still there.
    for (const id of ['tianeptine', 'oxycodone', 'alprazolam', 'mdma', 'alcohol', 'caffeine', 'ketamine']) assert.ok(!daily(id), id);
    // It's about the next dose only: quetiapine is still spoken of as something felt.
    assert.equal(wordingOf(data<Detail>('substances/quetiapine.json')), 'feel');
});

test('a line has no end time for what only a half-life is known of: days on, it’s when the body is rid of it', () => {
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const dose = (id: string, label: string) => ({ id, time: t0, color: '', label, strength: 1, course: courseForDose(detail(id).durationRows, { route: 'Oral', time: t0 })!.course });
    const daily = dose('sertraline', 'Sertraline');
    const now = t0 + 3 * HOUR;
    const w = whereEach([daily], now)[0];
    assert.ok(w.latest > t0 + 72 * HOUR);
    assert.deepEqual([whereLine(w, now), whereNote(w, now), whereSummary([daily], now)], ['Sertraline: at its peak', 'at its peak', '1 probably still in the body']);
    // Nor does it put off the time given for the rest.
    assert.equal(whereSummary([daily, dose('oxycodone', 'Oxycodone')], now), '1 still going, until 16:00 at the latest');
});

test('what’s going on: the newest session, and of those before it what’s still active', () => {
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const details = Object.fromEntries(['oxycodone', 'lsd', 'caffeine', 'water', 'estradiol-cypionate', 'digoxin', 'sertraline'].map(id => [id, detail(id)]));
    const took = (id: string, substance: string, h: number, over: Partial<Ingestion> = {}) => dose(substance, t0 + h * HOUR, { id, route: 'Oral', dose: null, fresh: true, ...over });
    const at = (h: number, list: Ingestion[], known?: (s: Session) => boolean, daily?: Set<string>) => goingOn(sessionsOf(list), details, t0 + h * HOUR, known, daily).map(g => g.doses.map(i => i.id).join(''));

    // LSD outlasts the oxycodone taken with it; coffee is a session of its own.
    const night = [took('o', 'oxycodone', 0), took('l', 'lsd', 1, { fresh: undefined, route: 'Sublingual' }), took('c', 'caffeine', 9)];
    assert.deepEqual(at(5, night), ['ol']);
    assert.deepEqual(at(9.5, night), ['c', 'l']);
    // The newest is over and the one before it isn't.
    const short = [took('l', 'lsd', 0, { route: 'Sublingual' }), took('w', 'water', 1)];
    assert.deepEqual(at(8, short), ['l']);
    // All over; nothing logged.
    assert.deepEqual(at(60, night), []);
    assert.deepEqual(at(0, []), []);

    // Nothing of how long they last is in yet: only the newest is there, and it isn't passed over.
    const none = () => false;
    assert.deepEqual(at(9.5, night, none), ['c']);
    assert.deepEqual(at(8, short, none), []);

    // What's always there doesn't stand beside every session, but is there while it's the newest.
    for (const id of ['estradiol-cypionate', 'digoxin', 'water']) assert.deepEqual(at(0.6, [took('x', id, 0), took('c', 'caffeine', 0.5)]), ['c'], id);
    assert.deepEqual(at(30, [took('x', 'digoxin', 0)]), ['x']);
    const pair = [took('x', 'oxycodone', 0), took('c', 'caffeine', 1)];
    assert.deepEqual(at(2, pair), ['c', 'x']);
    assert.deepEqual(at(2, pair, undefined, new Set(['oxycodone'])), ['c']);
    // A half-life holds nothing past twelve hours.
    const s = [took('x', 'sertraline', 0), took('c', 'caffeine', 11)];
    assert.deepEqual([at(11.5, s), at(12.5, s)], [['c', 'x'], ['c']]);

    // One logged for later doesn't hide what's going on; alone, it's shown as it was.
    const later = [took('l', 'lsd', 0, { route: 'Sublingual' }), took('c', 'caffeine', 5)];
    assert.deepEqual(at(1, later), ['l']);
    assert.deepEqual(at(4.5, later), ['c', 'l']);
    assert.deepEqual(at(-3, [took('c', 'caffeine', 5)]), ['c']);
});

test('sessions still going on, as one: every dose once, in order, and a day of the earlier ones on the chart', () => {
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const s = (id: string, ...h: number[]) => {
        const doses = h.map((x, k) => dose('oxycodone', t0 + x * HOUR, { id: id + k }));
        return { session: { id: id + 0, start: doses[0].time, end: doses[doses.length - 1].time, ingestions: doses }, doses };
    };
    const going = [{ ...s('n', 40), whole: true }, s('m', 20, 30), s('o', 0)];
    const one = asOne(going);
    assert.deepEqual(one.ingestions.map(i => i.id), ['o0', 'm0', 'm1', 'n0']);
    assert.deepEqual([one.id, one.start, one.end], ['n0', t0, t0 + 40 * HOUR]);
    assert.deepEqual(one.ingestions.filter(i => chartable(going, t0 + 41 * HOUR)(i.id)).map(i => i.id), ['m0', 'm1', 'n0']);
    // The newest is on it however long ago it was, but not an older one that outlasts it.
    assert.ok(chartable([{ ...s('n', 0), whole: true }], t0 + 41 * HOUR)('n0'));
    assert.ok(!chartable([s('n', 0)], t0 + 41 * HOUR)('n0'));
});

test('one session a drink: they’re over together, when the estimate for all of them is, and one long after isn’t added', () => {
    const t0 = new Date(2026, 11, 24, 20, 0).getTime();
    const details = { alcohol: detail('alcohol'), lsd: detail('lsd') };
    const drink = (id: string, h: number, g = 20) => dose('alcohol', t0 + h * HOUR, { id, dose: g, unit: 'g', fresh: true });
    const at = (list: Ingestion[], t: number) => goingOn(sessionsOf(list), details, t).map(g => g.doses.map(i => i.id).join(''));
    const eight = Array.from({ length: 8 }, (_, k) => drink(`${k}`, k / 2));
    const clear = bloodAlcohol(eight, 60)!.clearAt;
    assert.ok(clear > t0 + 24 * HOUR);
    for (const t of [t0 + 5 * HOUR, t0 + 9 * HOUR, clear - 60_000]) assert.deepEqual(at(eight, t), ['7', '6', '5', '4', '3', '2', '1', '0']);
    assert.deepEqual(at(eight, clear), []);
    // Two evenings: the first is long over in the second.
    assert.deepEqual(at([drink('a', 0), drink('b', 24)], t0 + 25 * HOUR), ['b']);
    // The newest may be over and the drinks before it not.
    assert.deepEqual(at([drink('a', 0, 84), drink('b', 4, 42)], t0 + 17 * HOUR), ['b', 'a']);
});

test('what’s going on: kinds, what isn’t in yet, and how far back', () => {
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const ids = ['oxycodone', 'lsd', 'caffeine', 'water', 'glucose', 'estradiol-cypionate', 'amitriptyline', 'amisulpride', 'bromo-dragonfly'];
    const details = Object.fromEntries(ids.map(id => [id, detail(id)]));
    const took = (id: string, substance: string, h: number, over: Partial<Ingestion> = {}) => dose(substance, t0 + h * HOUR, { id, route: 'Oral', dose: null, fresh: true, ...over });
    const at = (h: number, list: Ingestion[], known?: (s: Session) => boolean, d: Record<string, Detail> = details) => goingOn(sessionsOf(list), d, t0 + h * HOUR, known, undefined, byId).map(g => g.doses.map(i => i.id).join(''));
    const coffee = took('c', 'caffeine', 1);
    // Antidepressants and antipsychotics are carried over; sugar isn't.
    for (const id of ['amitriptyline', 'amisulpride']) {
        assert.equal(wordingOf(details[id]), 'level', id);
        assert.deepEqual(at(1.5, [took('x', id, 0), coffee]), ['c', 'x'], id);
    }
    assert.deepEqual(at(1.5, [took('x', 'glucose', 0), coffee]), ['c']);
    // Details that wouldn't load: the catalogue still says it's a hormone.
    const { 'estradiol-cypionate': _, ...without } = details;
    assert.deepEqual(at(1.5, [took('x', 'estradiol-cypionate', 0), coffee], undefined, without), ['c']);
    // Every dose of what's still active, and three sessions at once.
    assert.deepEqual(at(9.5, [took('a', 'oxycodone', 0), took('b', 'oxycodone', 5, { fresh: undefined }), took('l', 'lsd', 6, { route: 'Sublingual' }), took('c', 'caffeine', 9)]), ['c', 'l', 'ab']);
    // Days back, but not weeks.
    assert.deepEqual(at(51, [took('b', 'bromo-dragonfly', 0), took('c', 'caffeine', 50)]), ['c', 'b']);
    assert.deepEqual(at(24 * 16, [took('e', 'estradiol-cypionate', 0, { route: 'Intramuscular' })]), []);
    // The newest seems over but isn't known to be: what came before doesn't take its place.
    const past = [took('l', 'lsd', 0, { route: 'Sublingual' }), took('w', 'water', 1)];
    const but = (id: string) => (s: Session) => s.id !== id;
    assert.deepEqual(at(8, past, but('w')), []);
    // Nor does one planned for later, while one before isn't known; with everything over, it's shown.
    const plan = [...past, took('p', 'caffeine', 40)];
    assert.deepEqual([at(8, plan, but('l')), at(8, plan), at(30, plan)], [[], ['l'], ['p']]);
});

test('an earlier session carried into Current or Now uses its active doses’ times, not when the session started', () => {
    // Session started at 08:00 with oxycodone (ended by 16:00), Monster Energy
    // added at 16:00 (still active at 21:00), then a newer session later.
    const t0 = new Date(2026, 11, 25, 8, 0).getTime();
    const details = Object.fromEntries(['oxycodone', 'monster-energy', 'water', 'caffeine'].map(id => [id, detail(id)]));
    const morning = dose('oxycodone', t0, { id: 'm', route: 'Oral', dose: 10 });
    const monster = dose('monster-energy', t0 + 8 * HOUR, { id: 'e', route: 'Oral (Original)', dose: 500, unit: 'mL' });
    const now = t0 + 13 * HOUR; // 21:00

    // With a newer session still active (20:00 caffeine): Overview lists the
    // earlier session with Monster's own time (16:00), still linking to the
    // original session id; Now puts Monster under earlier.
    const evening = dose('caffeine', t0 + 12 * HOUR, { id: 'c', route: 'Oral', dose: 100, fresh: true });
    const both = goingOn(sessionsOf([morning, monster, evening]), details, now, undefined, undefined, byId);
    assert.equal(both.length, 2);
    assert.equal(goingSession(both[0]), both[0].session);
    const carried = goingSession(both[1]);
    assert.deepEqual(
        [carried.id, carried.start, carried.end, carried.ingestions.map(i => i.id)],
        ['m', monster.time, monster.time, ['e']],
    );
    const bothCourses = stacks(chartDoses(asOne(both), details, () => '')).map(ds => ({ ...ds[ds.length - 1], ds }));
    const bothSplit = splitNow(both, bothCourses);
    assert.equal(bothSplit.main?.session.id, 'c');
    assert.deepEqual(bothSplit.current.map(c => c.id), ['c']);
    assert.deepEqual(bothSplit.earlier.map(c => c.id), ['e']);

    // With the newer session already over (18:00 water): Overview still gives
    // 16:00 for Monster, and Now has no current whole session, showing Monster
    // as from an earlier session rather than "Started 08:00".
    const water = dose('water', t0 + 10 * HOUR, { id: 'w', route: 'Oral', dose: 250, unit: 'mL', fresh: true });
    const onlyEarlier = goingOn(sessionsOf([morning, monster, water]), details, now, undefined, undefined, byId);
    assert.equal(onlyEarlier.length, 1);
    assert.equal(onlyEarlier[0].whole, undefined);
    const row = goingSession(onlyEarlier[0]);
    assert.deepEqual([row.id, row.start, row.end, row.ingestions.map(i => i.id)], ['m', monster.time, monster.time, ['e']]);
    const earlierCourses = stacks(chartDoses(asOne(onlyEarlier), details, () => '')).map(ds => ({ ...ds[ds.length - 1], ds }));
    const earlierSplit = splitNow(onlyEarlier, earlierCourses);
    assert.equal(earlierSplit.main, undefined);
    assert.deepEqual(earlierSplit.current, []);
    assert.deepEqual(earlierSplit.earlier.map(c => c.id), ['e']);

    // Multiple active doses in an earlier session span from earliest to latest.
    const lsd = dose('lsd', t0 + 4 * HOUR, { id: 'l', route: 'Sublingual', dose: 100, unit: 'μg' });
    const multi = goingOn(sessionsOf([morning, lsd, monster, water]), { ...details, lsd: detail('lsd') }, now, undefined, undefined, byId);
    const multiRow = goingSession(multi[0]);
    assert.deepEqual([multiRow.id, multiRow.start, multiRow.end, multiRow.ingestions.map(i => i.id)], ['m', lsd.time, monster.time, ['l', 'e']]);

    // Empty going list and redosed substance carried into the newest session.
    assert.deepEqual(splitNow([], []), { current: [], earlier: [] });
    const redose = dose('monster-energy', t0 + 12 * HOUR, { id: 'e2', route: 'Oral (Original)', dose: 500, unit: 'mL', fresh: true });
    const redosed = goingOn(sessionsOf([morning, monster, redose]), details, now, undefined, undefined, byId);
    const redoseCourses = stacks(chartDoses(asOne(redosed), details, () => '')).map(ds => ({ ...ds[ds.length - 1], ds }));
    const redoseSplit = splitNow(redosed, redoseCourses);
    assert.equal(redoseSplit.main?.session.id, 'e2');
    assert.deepEqual(redoseSplit.current.map(c => c.id), ['e2']);
    assert.deepEqual(redoseSplit.earlier, []);
});
