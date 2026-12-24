import './setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bandOf } from '../src/components/IngestionForm';
import { extremeFrom, labelPlace, outsideLevels, railOf } from '../src/lib/doseBands';
import type { Detail, DoseRow, IndexEntry } from '../src/lib/data';

const ROOT = (globalThis as unknown as { __ROOT__: string }).__ROOT__;
const DATA = path.join(ROOT, 'public/data');
const details = fs.readdirSync(path.join(DATA, 'substances')).map(f => JSON.parse(fs.readFileSync(path.join(DATA, 'substances', f), 'utf8')) as Detail);
const row = (id: string, roa = 'Oral') => details.find(d => d.id === id)!.doseRows.find(r => r.roa === roa) as DoseRow;
const LEVELS = ['light', 'common', 'strong', 'heavy'] as const;

test('the six medicines have their label’s doses and no levels', () => {
    for (const id of ['ibuprofen', 'naproxen', 'apap', 'aspirin', 'citalopram', 'naloxone']) {
        const first = details.find(d => d.id === id)!.doseRows[0];
        assert.ok(first.label, id);
        assert.deepEqual([first.light, first.strong, first.heavy], [undefined, undefined, undefined], id);
        assert.equal(extremeFrom(first), null, id);
    }
});

test('an amount is read against the label', () => {
    const ibuprofen = row('ibuprofen');
    assert.equal(labelPlace(ibuprofen, 100), 'less');
    assert.equal(labelPlace(ibuprofen, 800), 'dose');
    assert.equal(labelPlace(ibuprofen, 810), 'more');
    // Paracetamol's packet gives 1000 mg at a time; it once read "Heavy" from 800.
    assert.equal(labelPlace(row('apap'), 1000), 'dose');
    // Naloxone is given again until it works: a second spray is not "above" anything.
    assert.equal(labelPlace(row('naloxone', 'Insufflated'), 8), null);
    assert.equal(bandOf(row('naloxone', 'Insufflated'), 8), null);
});

test('past its source’s last level an amount has none, not Common', () => {
    const pmma = row('pmma');
    assert.equal(bandOf(pmma, 110), 'common');
    assert.equal(bandOf(pmma, 300), 'over');
    assert.equal(bandOf(pmma, 50), 'under');
    assert.equal(railOf(pmma).breakFrom, undefined);
    // With a threshold, that is the level under Common.
    assert.equal(bandOf(row('5-meo-dalt', 'Smoked'), 4), 'threshold');
    // Nor is a large amount "Light" because Light, "50 mg+", is all there is.
    assert.equal(outsideLevels(row('valerylfentanyl'), 80), 'over');
});

test('a threshold is read in its row’s unit', () => {
    // "500–750 μg." on a row in mg: 1.5 mg is Common, not "Below threshold".
    assert.equal(bandOf(row('4-ho-mpmi'), 1.5), 'common');
    assert.equal(bandOf(row('4-ho-mpmi'), 0.6), 'threshold');
    assert.equal(bandOf(row('4-ho-mpmi'), 0.3), 'below');
    assert.equal(bandOf(row('doip'), 2), 'common');
});

test('tizanidine is in mg, though its source’s API says μg', () => {
    const tizanidine = row('tizanidine');
    assert.deepEqual([tizanidine.unit, tizanidine.threshold, tizanidine.common], ['mg', '0.25 mg', '4–5 mg']);
    assert.equal(bandOf(tizanidine, 4), 'common');
});

test('a level shown is its source’s, or named as worked out', () => {
    for (const d of details)
        for (const r of d.doseRows) {
            for (const k of LEVELS) assert.equal(!!r[k], !!r.segments?.[k], `${d.id} ${r.roa} ${k}`);
            for (const k of r.filled ?? []) assert.ok(r[k], `${d.id} ${r.roa} ${k}`);
            if (r.filled) assert.ok(!(r.filled.includes('strong') && r.filled.includes('heavy')), `${d.id} ${r.roa}`);
        }
});

test('the index gives each one’s first dose', () => {
    const index = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8')) as IndexEntry[];
    const byId = new Map(details.map(d => [d.id, d]));
    for (const id of ['ibuprofen', 'apap', 'naloxone', 'pmma', 'valerylfentanyl', 'tizanidine']) {
        const first = byId.get(id)!.doseRows[0];
        const band = index.find(e => e.id === id)!.primaryBand;
        assert.deepEqual(band && [band.low, band.high, band.roa, band.unit], first.band ? [first.band.low, first.band.high, first.roa, first.unit] : null, id);
    }
});
