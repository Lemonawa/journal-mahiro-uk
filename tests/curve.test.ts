import './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartTop, clipPieces, clockTimes, curvePieces, levelAt, loadKindOf, loads, nightSpan, stackPieces, stackTop, type CurveDose } from '../src/lib/curve';
import { yOnPieces } from '../src/components/scrub';
import { halfLifeCourse } from '../src/lib/time';

/* The shape of a night, as the session chart and the night's picture both
   draw it (lib/curve.ts). */

const MIN = 60_000;
const t0 = new Date('2026-11-21T21:10:00').getTime();
const course = { firstEffects: 30, peakStart: 75, peakEnd: 180, over: 300 };
const dose = (at: number, over: Partial<CurveDose> = {}): CurveDose => ({ time: at, course, strength: 1, ...over });

test('a night runs from a quarter of an hour before its first dose to a little after its last curve', () => {
    const { first, start, end } = nightSpan([dose(t0), dose(t0 + 60 * MIN)], null);
    assert.equal(first, t0);
    assert.equal(start, t0 - 15 * MIN);
    const landed = t0 + 60 * MIN + 300 * MIN;
    assert.equal(end, landed + (landed - start) * 0.06);
});

test('"now" stretches the night only when it is in it or just after', () => {
    const night = nightSpan([dose(t0)], null);
    const later = nightSpan([dose(t0)], night.end + 60 * MIN);
    assert.equal(later.end, night.end + 80 * MIN);
    const weeksOn = nightSpan([dose(t0)], t0 + 21 * 24 * 60 * MIN);
    assert.equal(weeksOn.end, night.end);
});

test('a curve starts and ends on the baseline, and a strong dose stands taller', () => {
    const x = (t: number) => (t - t0) / MIN;
    const y = (level: number) => 100 - level * 100;
    const pieces = curvePieces(dose(t0), x, y);
    const firstPoint = 'line' in pieces[0] ? pieces[0].line[0] : pieces[0].cubic[0];
    const last = pieces[pieces.length - 1];
    const lastPoint = 'line' in last ? last.line[1] : last.cubic[3];
    assert.deepEqual(firstPoint, [0, 100]);
    assert.deepEqual(lastPoint, [300, 100]);
    const peak = (d: CurveDose) => {
        const p = curvePieces(d, x, y)[2];
        return 'line' in p ? p.line[0][1] : NaN;
    };
    assert.ok(peak(dose(t0, { strength: 1.1 })) < peak(dose(t0, { strength: 0.5 })));
});

test('the clock times begin with when the night began', () => {
    const span = nightSpan([dose(t0)], null);
    const x = (t: number) => ((t - span.start) / (span.end - span.start)) * 800;
    const times = clockTimes(span, 800, x, 150, 120);
    assert.equal(times[0], t0);
    for (const t of times.slice(1)) assert.equal(new Date(t).getMinutes(), 0);
});

/* Doses of one thing, added up; different drugs of one kind, together. */

test('a second dose of the same thing is one curve, taller where they overlap', async () => {
    const { stacks, stackPieces, levelAt, stackTop } = await import('../src/lib/curve');
    const a = { ...dose(t0), id: 'a', group: 'water' };
    const b = { ...dose(t0 + 5 * MIN), id: 'b', group: 'water' };
    const other = { ...dose(t0 + MIN), id: 'c', group: 'caffeine' };
    const groups = stacks([b, other, a]);
    assert.deepEqual(groups.map(g => g.map(d => d.id)), [['a', 'b'], ['c']]);
    const at = t0 + 100 * MIN;
    assert.ok(Math.abs(levelAt(a, at) + levelAt(b, at) - 2 * levelAt(a, at)) < 0.05);
    assert.ok(stackTop([a, b]) > 1.7); // two doses, each 0.87 tall
    // One curve, from the first dose to the last one's landing.
    const ps = stackPieces([a, b], t => t, l => l);
    const first = 'line' in ps[0] ? ps[0].line[0] : ps[0].cubic[0];
    const last = ps[ps.length - 1];
    assert.equal(first[0], t0);
    assert.equal('line' in last ? last.line[1][0] : last.cubic[3][0], t0 + 305 * MIN);
});

test('doses of one thing are where the furthest along of them is', async () => {
    const { stackStage } = await import('../src/lib/curve');
    const water = { firstEffects: 10, peakStart: 25, peakEnd: 55, over: 145 };
    const a = { time: t0, course: water, strength: 1 };
    const b = { time: t0 + 11 * MIN, course: water, strength: 1 };
    // 13 minutes after the first glass, 2 after the second: coming up, not starting.
    assert.equal(stackStage([a, b], t0 + 13 * MIN), 'coming up');
    assert.equal(stackStage([a, b], t0 + 30 * MIN), 'peak');
    assert.equal(stackStage([a, b], t0 - MIN), 'none');
    assert.equal(stackStage([a, b], t0 + 200 * MIN), 'over');
});

test('two different depressants at work together have a load; one alone, or a psychedelic pair, has none', async () => {
    const { loads, loadKindOf } = await import('../src/lib/curve');
    assert.equal(loadKindOf('Opioid'), 'depressant');
    assert.equal(loadKindOf('Psychedelic'), undefined);
    const alcohol = { ...dose(t0), id: 'a', group: 'alcohol', load: loadKindOf('Depressant') };
    const gaba = { ...dose(t0 + 60 * MIN), id: 'g', group: 'gabapentin', load: loadKindOf('Depressant') };
    const again = { ...dose(t0 + 30 * MIN), id: 'a2', group: 'alcohol', load: loadKindOf('Depressant') };
    assert.deepEqual(loads([alcohol, again]), []);
    const l = loads([alcohol, gaba, again]);
    assert.equal(l.length, 1);
    assert.equal(l[0].kind, 'depressant');
    assert.equal(l[0].ds.length, 3);
    // Never meeting: none.
    const late = { ...gaba, time: t0 + 24 * 60 * MIN };
    assert.deepEqual(loads([alcohol, late]), []);
});

test('a long half-life-only curve caps its nightSpan contribution at 12 hours', () => {
    const desven = halfLifeCourse({ halfLife: '11 h' })!;
    assert.equal(desven.over, 2700);
    const diazepam = { firstEffects: 20, peakStart: 40, peakEnd: 115, over: 360, afterEnd: null, total: null, spans: {} };
    const span = nightSpan([dose(t0, { course: desven }), dose(t0, { course: diazepam })], null);
    const capped = t0 + 12 * 60 * MIN;
    assert.equal(span.end, capped + (capped - span.start) * 0.06);

    // Shorter half-life courses keep their own shorter span.
    const quick = halfLifeCourse({ halfLife: '1 h' })!;
    const shortSpan = nightSpan([dose(t0, { course: quick })], null);
    const quickEnd = t0 + quick.over * MIN;
    assert.equal(shortSpan.end, quickEnd + (quickEnd - shortSpan.start) * 0.06);

    // A documented non-half-life duration longer than 12 hours still sets the span.
    const longDoc = { firstEffects: 30, peakStart: 120, peakEnd: 480, over: 1080, afterEnd: null, total: null, spans: {} };
    const longSpan = nightSpan([dose(t0, { course: desven }), dose(t0, { course: longDoc })], null);
    const docEnd = t0 + 1080 * MIN;
    assert.equal(longSpan.end, docEnd + (docEnd - longSpan.start) * 0.06);
});

test('now stays on the chart while a half-life-only dose is still at work', () => {
    const desven = halfLifeCourse({ halfLife: '11 h' })!;
    const d = dose(t0, { course: desven });
    const at = (h: number) => t0 + h * 60 * MIN;
    for (const h of [3, 14, 20, 30]) {
        const { start, end } = nightSpan([d], at(h));
        assert.ok(at(h) >= start && at(h) <= end, `now at ${h} h is off the chart`);
    }
    // Never past 36 hours, and once the dose is over the chart is its own length again.
    const { start, end } = nightSpan([d], at(40));
    assert.equal(end, start + 36 * 60 * MIN);
    assert.equal(nightSpan([d], at(46)).end, nightSpan([d], null).end);
});

test('clipPieces and stackPieces(until) stop a long curve at the right edge without distorting it', () => {
    const desven = halfLifeCourse({ halfLife: '11 h' })!;
    const d = dose(t0, { course: desven });
    const span = nightSpan([d], null);
    const x = (t: number) => ((t - span.start) / (span.end - span.start)) * 800;
    const y = (level: number) => 100 - level * 100;

    // Every x coordinate of a clipped single-dose curve stays inside [0, 800].
    const full = curvePieces(d, x, y);
    const clipped = stackPieces([d], x, y, span.end);
    assert.ok(clipped.length > 0);
    for (const p of clipped) {
        const xs = 'line' in p ? [p.line[0][0], p.line[1][0]] : p.cubic.map(pt => pt[0]);
        for (const px of xs) assert.ok(px <= 800 + 1e-6, `x=${px} exceeded right edge`);
    }
    const last = clipped[clipped.length - 1];
    const lastX = 'line' in last ? last.line[1][0] : last.cubic[3][0];
    assert.ok(Math.abs(lastX - 800) < 1e-6);

    // The clipped cubic matches the original curve's y at every point inside the chart,
    // including right on the right edge (px = 800).
    for (const px of [...Array.from({ length: 32 }, (_, k) => Math.ceil(x(t0)) + k * 25).filter(v => v < 800), 800]) {
        const yFull = yOnPieces(full, px);
        const yClip = yOnPieces(clipped, px);
        assert.ok(yFull != null && yClip != null);
        assert.ok(Math.abs(yFull - yClip) < 1e-4, `mismatch at px=${px}: ${yFull} vs ${yClip}`);
    }

    // Clipping at or before the start returns nothing; clipping past the end keeps the whole curve.
    assert.deepEqual(clipPieces(full, x(t0)), []);
    assert.deepEqual(clipPieces(full, x(t0) - 5), []);
    assert.equal(clipPieces(full, x(t0 + desven.over * MIN) + 10).length, full.length);

    // Clipping inside each segment (onset line, come-up cubic, peak plateau, and right near a cubic's start).
    for (const cutMin of [8, 35, 120, 15 + 1e-7]) {
        const cutX = x(t0 + cutMin * MIN);
        const part = clipPieces(full, cutX);
        assert.ok(part.length > 0);
        for (const p of part) {
            const xs = 'line' in p ? [p.line[0][0], p.line[1][0]] : p.cubic.map(pt => pt[0]);
            for (const px of xs) assert.ok(px <= cutX + 1e-12, `x=${px} exceeded cutX=${cutX}`);
        }
        const yFull = yOnPieces(full, cutX);
        const yPart = yOnPieces(part, cutX);
        assert.ok(yFull != null && yPart != null && Math.abs(yFull - yPart) < 1e-4);
    }

    // Degenerate zero-width phases produce no NaN and clip cleanly.
    const deg = { firstEffects: 0, peakStart: 0, peakEnd: 0, over: 240, afterEnd: null, total: null, spans: {} };
    const degClip = clipPieces(curvePieces(dose(t0, { course: deg }), x, y), x(t0 + 60 * MIN));
    assert.ok(degClip.length > 0);
    for (const p of degClip) {
        const pts = 'line' in p ? p.line : p.cubic;
        for (const [px, py] of pts) assert.ok(Number.isFinite(px) && Number.isFinite(py));
    }

    // Untimed doses and stacks starting at or past `until` return empty pieces.
    assert.deepEqual(stackPieces([dose(t0, { course: null })], x, y, span.end), []);
    assert.deepEqual(stackPieces([d, dose(t0 + 60 * MIN, { course: desven })], x, y, t0), []);

    // Multi-dose stack stopped at `until` ends at x(until) and matches combined levelAt.
    const d2 = dose(t0 + 60 * MIN, { course: desven });
    const multi = stackPieces([d, d2], x, y, span.end);
    assert.ok(multi.length > 0);
    const mLast = multi[multi.length - 1];
    assert.ok('line' in mLast && Math.abs(mLast.line[1][0] - 800) < 1e-6);
    const probeT = t0 + 180 * MIN;
    const expectedY = y(levelAt(d, probeT) + levelAt(d2, probeT));
    const gotY = yOnPieces(multi, x(probeT));
    assert.ok(gotY != null && Math.abs(gotY - expectedY) < 0.5);
});

test('chartTop and stackTop share stackPieces’s `until` window so short peaks never overshoot the top', () => {
    // Long half-life stimulant (141h) + brief smoked stimulant (10 min): without `until`,
    // chartTop’s 240 steps across 141h skip right over the 10-minute peak.
    const longStim = { ...dose(t0, { course: halfLifeCourse({ halfLife: '30–40 h' })! }), id: 'a', group: 'ampreloxetine', load: loadKindOf('Stimulant') };
    const briefStim = {
        ...dose(t0 + 80 * MIN, { course: { firstEffects: 0.25, peakStart: 1, peakEnd: 4, over: 10, afterEnd: null, total: null, spans: {} } }),
        id: 'b',
        group: 'cocaine',
        load: loadKindOf('Stimulant'),
    };
    const span = nightSpan([longStim, briefStim], null);
    const top = chartTop([longStim, briefStim], true, span.end);
    const load = loads([longStim, briefStim])[0];
    assert.ok(load);
    const drawn = stackPieces(load.ds, t => t, lvl => lvl / top, span.end);
    for (const p of drawn) {
        const ys = 'line' in p ? [p.line[0][1], p.line[1][1]] : p.cubic.map(pt => pt[1]);
        for (const py of ys) assert.ok(py <= 1 + 1e-9, `drawn load level ${py} overshot chartTop`);
    }

    // Same invariant for stackTop with mixed-duration doses of one substance.
    const depot = { ...dose(t0, { course: { firstEffects: 60, peakStart: 720, peakEnd: 2880, over: 10800, afterEnd: null, total: null, spans: {} } }), id: 'e1', group: 'estradiol' };
    const sublingual = { ...dose(t0 + 120 * MIN, { course: { firstEffects: 10, peakStart: 30, peakEnd: 90, over: 360, afterEnd: null, total: null, spans: {} } }), id: 'e2', group: 'estradiol' };
    const eSpan = nightSpan([depot, sublingual], null);
    const eTop = stackTop([depot, sublingual], eSpan.end);
    const eDrawn = stackPieces([depot, sublingual], t => t, lvl => lvl / eTop, eSpan.end);
    for (const p of eDrawn) {
        const ys = 'line' in p ? [p.line[0][1], p.line[1][1]] : p.cubic.map(pt => pt[1]);
        for (const py of ys) assert.ok(py <= 1 + 1e-9, `drawn stack level ${py} overshot stackTop`);
    }
});
