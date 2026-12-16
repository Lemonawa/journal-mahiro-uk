import test from 'node:test';
import assert from 'node:assert/strict';
import './setup';
import { cleanJournal, PALETTE } from '../src/lib/journal';

test('a journal kept with the retired sage, sand and olive comes back in their replacements', () => {
    const d = cleanJournal({
        v: 1,
        ingestions: [],
        colors: { caffeine: 'oklch(62% 0.12 150)', nicotine: 'oklch(70% 0.13 80)', melatonin: 'oklch(64% 0.12 110)', alcohol: PALETTE[0] },
    });
    assert.deepEqual(d.colors, { caffeine: PALETTE[2], nicotine: PALETTE[3], melatonin: PALETTE[7], alcohol: PALETTE[0] });
});
