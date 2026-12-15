import './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY, trendOf, usesOf } from '../src/lib/intervals';
import type { Ingestion } from '../src/lib/journal';

const now = Date.UTC(2026, 11, 15, 12);
let n = 0;
const dose = (daysBack: number, amount: number | null = 100, substance = 'gabapentin'): Ingestion => ({
    id: String(n++), substance, name: substance, route: 'Oral', dose: amount, unit: 'mg', estimate: false, time: now - daysBack * DAY,
});

test('doses less than 12 hours apart are one use, added up', () => {
    const uses = usesOf([dose(2), dose(2 - 4 / 24, 50), dose(1)], 'gabapentin');
    assert.equal(uses.length, 2);
    assert.equal(uses[0].amount, 150);
});

test('gaps shorter lately read as shorter', () => {
    const list = [80, 73, 66, 59, 52, 45, 38, 31, 26, 22, 18, 14, 10, 6, 2].map(d => dose(d));
    const t = trendOf(list, 'gabapentin', now);
    assert.equal(t.change, 'shorter');
    assert.ok(t.recent! >= 4 && t.recent! < 4.2);
    assert.ok(t.before! > 6);
    assert.equal(t.weeks.length, 12);
    assert.equal(t.weeks.reduce((a, w) => a + w.uses, 0), t.uses.length);
});

test('a steady rhythm reads as steady, and other substances are left out', () => {
    const list = [77, 70, 63, 56, 49, 42, 35, 28, 21, 14, 7, 0].map(d => dose(d)).concat([dose(3, 200, 'caffeine')]);
    const t = trendOf(list, 'gabapentin', now);
    assert.equal(t.change, 'same');
    assert.equal(t.unit, 'mg');
    assert.equal(t.weeks.reduce((a, w) => a + w.amount, 0), 1200);
});
