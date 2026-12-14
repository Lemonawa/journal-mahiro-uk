import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: a script of plain JavaScript, with no types of its own.
import { mergeGeneral } from '../scripts/general-durations.mjs';

/* A source's "General" times become part of each route the substance has
   (scripts/general-durations.mjs), so a page doesn't show it as a way of
   taking it of its own. */

const plain = (roa: string, f: Record<string, string> = {}) => ({
    roa, onset: '—', comeup: '—', peak: '—', offset: '—', afterEffects: '—', total: '—', ...f,
});

test('a route with no times takes the general ones (ibuprofen)', () => {
    const d = mergeGeneral({
        doseRows: [{ roa: 'Oral' }],
        durationRows: [plain('General', { onset: '1 h', total: '4–6 h' })],
    });
    assert.deepEqual(d.durationRows, [plain('Oral', { onset: '1 h', total: '4–6 h' })]);
});

test('a route\'s own times win, and the general ones fill its gaps', () => {
    const d = mergeGeneral({
        doseRows: [{ roa: 'Oral' }],
        durationRows: [
            plain('Oral', { onset: '10–30 min', total: '4–8 h' }),
            plain('General', { onset: '1 h', afterEffects: '1–4 h' }),
        ],
    });
    assert.deepEqual(d.durationRows, [plain('Oral', { onset: '10–30 min', afterEffects: '1–4 h', total: '4–8 h' })]);
});

test('every route takes them, in the order the page lists the routes', () => {
    const d = mergeGeneral({
        doseRows: [{ roa: 'Dried' }, { roa: 'Fresh' }],
        durationRows: [plain('General', { total: '4–8 h' })],
    });
    assert.deepEqual(d.durationRows.map((r: { roa: string }) => r.roa), ['Dried', 'Fresh']);
    assert.ok(d.durationRows.every((r: { total: string }) => r.total === '4–8 h'));
});

test('a half-life row goes to the route whole, with its source', () => {
    const source = { name: 'Wikipedia infobox', url: 'https://en.wikipedia.org/wiki/Citalopram' };
    const d = mergeGeneral({
        doseRows: [{ roa: 'Oral' }],
        durationRows: [{ roa: 'General', halfLife: '35 h', source }],
    });
    assert.deepEqual(d.durationRows, [{ roa: 'Oral', halfLife: '35 h', source }]);
});

test('a route timed another way keeps its own', () => {
    const oral = { roa: 'Oral', onset: '20–40 min', total: '5–7 h', elapsed: true };
    const d = mergeGeneral({
        doseRows: [{ roa: 'Oral' }],
        durationRows: [plain('General', { total: '4–8 h' }), oral],
    });
    assert.deepEqual(d.durationRows, [oral]);
});

test('with no other route, "General" stays', () => {
    const rows = [plain('General', { total: '4–8 h' })];
    assert.deepEqual(mergeGeneral({ doseRows: [], durationRows: rows }).durationRows, rows);
});
