import './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FEATURES, featureOn, setFeature } from '../src/lib/features';

const KEY = 'journal.features.v1';

test('three features wait to be turned on, the shade after a curve among them', () => {
    const all = FEATURES.flatMap(g => g.items.map(i => i.id));
    assert.deepEqual(
        all.filter(f => !featureOn(f)),
        ['together', 'shade', 'levels'],
    );
});

test('a feature turned on stays on, and one put back as it was leaves nothing behind', () => {
    setFeature('shade', true);
    assert.equal(featureOn('shade'), true);
    assert.deepEqual(JSON.parse(localStorage.getItem(KEY)!), { shade: false });
    setFeature('shade', false);
    assert.equal(featureOn('shade'), false);
    assert.equal(localStorage.getItem(KEY), null);
    // One that's on to begin with is the other way round.
    setFeature('limits', false);
    assert.equal(featureOn('limits'), false);
    assert.deepEqual(JSON.parse(localStorage.getItem(KEY)!), { limits: true });
    setFeature('limits', true);
    assert.equal(localStorage.getItem(KEY), null);
});
