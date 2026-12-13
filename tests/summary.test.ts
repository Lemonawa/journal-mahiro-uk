import test from 'node:test';
import assert from 'node:assert/strict';
import './setup';
import { emptyJournal, type Ingestion, type JournalData } from '../src/lib/journal';
import { summaryText, type SummaryOptions } from '../src/lib/summary';

const H = 3600_000;
const DAY = 24 * H;
// Local noon, so the days fall the same in whatever zone the tests run.
const now = new Date(2026, 11, 6, 12).getTime();
const dose = (id: string, time: number, more: Partial<Ingestion> = {}): Ingestion => ({ id, substance: 'caffeine', name: 'Caffeine', route: 'Oral', dose: 100, unit: 'mg', estimate: false, time, ...more });
const opts = (more: Partial<SummaryOptions> = {}): SummaryOptions => ({
    days: 7,
    now,
    words: false,
    name: i => i.name,
    dose: i => `${i.name} ${i.dose ?? '?'} ${i.unit}, ${i.route}`,
    sum: (t, u) => `${t} ${u}`,
    ...more,
});

const journal = (): JournalData => ({
    ...emptyJournal(),
    ingestions: [
        dose('a', now - 2 * DAY, { note: 'at Mika’s flat' }),
        dose('b', now - 2 * DAY + H),
        dose('c', now - H, { substance: 'theanine', name: 'Theanine', dose: 200 }),
        dose('old', now - 20 * DAY),
    ],
    meta: { a: { title: 'Mika’s birthday', rating: '++', note: 'home by two' } },
    feels: [
        { id: 'f1', time: now - 2 * DAY + 30 * 60_000, rating: '+', note: 'talking to Jun' },
        { id: 'f2', time: now - 2 * DAY + 40 * 60_000, note: 'only words' },
    ],
});

test('the summary numbers its days and carries no date', () => {
    const text = summaryText(journal(), opts());
    assert.match(text, /Day 5, /);
    assert.match(text, /Day 7, /);
    assert.doesNotMatch(text, /2026|Dec|12\/|\/12/);
    assert.doesNotMatch(text, /Day 1,/, 'a day with nothing in it is not listed');
});

test('nothing typed by hand is in it unless asked for', () => {
    const bare = summaryText(journal(), opts());
    for (const mine of ['Mika', 'Jun', 'home by two', 'only words']) assert.ok(!bare.includes(mine), mine);
    assert.match(bare, /Felt \+\n/);
    assert.match(bare, /The session, marked \+\+\n/);

    const full = summaryText(journal(), opts({ words: true }));
    for (const mine of ['at Mika’s flat', 'talking to Jun', 'home by two', 'only words', 'Session “Mika’s birthday”, marked ++']) assert.ok(full.includes(mine), mine);
});

test('only the days asked for are in it, in order, with what they come to', () => {
    const text = summaryText(journal(), opts());
    const lines = text.split('\n');
    const at = (s: string) => lines.findIndex(l => l.includes(s));
    assert.ok(at('Caffeine 100 mg, Oral') < at('Felt +') && at('Felt +') < at('The session, marked') && at('The session, marked') < at('Theanine 200 mg, Oral'));
    assert.ok(text.includes('Caffeine, 2 doses, 200 mg'));
    assert.ok(text.includes('Theanine, 1 dose, 200 mg'));

    const month = summaryText(journal(), opts({ days: 30 }));
    assert.ok(month.includes('Caffeine, 3 doses, 300 mg'));
});

test('amounts in different units or by different ways are not added up', () => {
    const d = { ...emptyJournal(), ingestions: [dose('a', now - H), dose('b', now - 2 * H, { route: 'Insufflated' }), dose('c', now - 3 * H, { substance: 'x', name: 'X', dose: null })] };
    const text = summaryText(d, opts());
    assert.ok(text.includes('Caffeine, 2 doses\n'));
    assert.ok(text.includes('X, 1 dose\n'));
});

test('with nothing in the days, it says so', () => {
    assert.match(summaryText(emptyJournal(), opts()), /Nothing was logged in these days\.\n$/);
});
