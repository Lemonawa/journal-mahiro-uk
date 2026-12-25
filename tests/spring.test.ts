import './setup';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SPRING_MS, easeSpring, msOf } from '../src/lib/spring';

/* What a canvas draws (SpanDots) moves with what CSS moves beside it, so the
   spring in code and the one in the tokens have to be the same. */
const css = fs.readFileSync(path.join(globalThis.__ROOT__, 'src/styles/oyama-tokens.css'), 'utf8');

test('easeSpring is --ease-spring', () => {
    const stops = css.match(/--ease-spring: linear\(([^)]+)\)/)![1].split(',').map(s => s.trim().split(/\s+/));
    assert.ok(stops.length > 20);
    stops.forEach(([v, at], i) => {
        const t = at ? parseFloat(at) / 100 : i ? 1 : 0;
        assert.ok(Math.abs(easeSpring(t) - Number(v)) < 0.01, `at ${t}: ${easeSpring(t)}, not ${v}`);
    });
});

test('SPRING_MS is --duration-spring', () => {
    assert.equal(SPRING_MS, Number(css.match(/--duration-spring: (\d+)ms/)![1]));
});

/* The build writes 560ms as .56s: read as plain numbers, a box that eases to
   its new height (Smooth) was there in half a millisecond. */
test('a duration is read the same before and after the build minifies it', () => {
    assert.equal(msOf(' 560ms'), 560);
    assert.equal(msOf('.56s'), 560);
    assert.ok(Number.isNaN(msOf('')));
});
