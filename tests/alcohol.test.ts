import './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bloodAlcohol, bloodAlcoholAt } from '../src/lib/alcohol';
import type { Ingestion } from '../src/lib/journal';

/* Blood alcohol by Widmark's formula (lib/alcohol.ts), over an evening and
   over a day with a long break in it. */

const HOUR = 3600_000;
const T0 = Date.UTC(2026, 11, 25, 12);
const drink = (hours: number, g: number | null, unit = 'g'): Ingestion =>
    ({ id: `d${hours}`, substance: 'alcohol', name: 'Alcohol', route: 'Oral', dose: g, unit, estimate: false, time: T0 + hours * HOUR }) as Ingestion;
const near = (a: number, b: number, off = 1e-9) => assert.ok(Math.abs(a - b) < off, `${a} is not ${b}`);
/** Percent, for so many grams in someone of 70 kg. */
const raise = (g: number, ratio: number) => (g / (ratio * 70 * 1000)) * 100;

test('over an evening it’s all that was drunk, less 0.015% for each hour since the first', () => {
    const evening = [drink(0, 14), drink(0.5, 14), drink(1, 28), drink(2, 14)];
    const [lo, hi] = bloodAlcoholAt(evening, 70, T0 + 3 * HOUR)!;
    near(lo, raise(70, 0.68) - 0.045);
    near(hi, raise(70, 0.55) - 0.045);
    const { peak, peakAt, clearAt } = bloodAlcohol(evening, 70)!;
    assert.equal(peakAt, T0 + 2 * HOUR);
    near(peak[1], raise(70, 0.55) - 0.03);
    near(clearAt, T0 + (raise(70, 0.55) / 0.015) * HOUR, 1);
    assert.ok(bloodAlcoholAt(evening, 70, clearAt - 60_000));
    assert.equal(bloodAlcoholAt(evening, 70, clearAt + 1000), null);
    // Whatever order they were logged in.
    assert.deepEqual(bloodAlcohol([...evening].reverse(), 70), bloodAlcohol(evening, 70));
});

test('a drink at noon that’s long gone takes nothing off the evening’s', () => {
    const evening = [drink(8, 70)];
    const day = [drink(0, 14), ...evening];
    assert.deepEqual(bloodAlcoholAt(day, 70, T0 + 9 * HOUR), bloodAlcoholAt(evening, 70, T0 + 9 * HOUR));
    assert.deepEqual(bloodAlcohol(day, 70), bloodAlcohol(evening, 70));
    // One still partly there adds to it.
    assert.ok(bloodAlcohol([drink(6, 28), ...evening], 70)!.clearAt > bloodAlcohol(evening, 70)!.clearAt);
});

test('there’s no estimate without grams, or before the first drink', () => {
    assert.equal(bloodAlcohol([drink(0, null), drink(1, 2, 'drinks')], 70), null);
    assert.equal(bloodAlcohol([], 70), null);
    assert.equal(bloodAlcoholAt([drink(1, 14)], 70, T0), null);
});
