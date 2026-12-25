import test from 'node:test';
import assert from 'node:assert/strict';
import { heading } from '../src/hooks/useRailPress';

test('a finger that has hardly moved is not yet going anywhere', () => {
    assert.equal(heading(0, 0), null);
    assert.equal(heading(5, 5), null);
});

test('up or down past the rail is a scroll, a slanting thumb included', () => {
    assert.equal(heading(0, 20), 'scroll');
    assert.equal(heading(-6, -20), 'scroll');
    assert.equal(heading(12, 12), 'scroll');
});

test('sideways along the rail is a slide, though not quite level', () => {
    assert.equal(heading(12, 0), 'slide');
    assert.equal(heading(-20, 8), 'slide');
});
