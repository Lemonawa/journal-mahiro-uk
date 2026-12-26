import { data } from './setup';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { chartTop, clipPieces, clockTimes, curvePieces, doseMarks, lasting, levelAt, loadKindOf, loads, nightSpan, shaded, stackLatest, stackPieces, stackShade, stackTop, type CurveDose } from '../src/lib/curve';
import { yOnPieces, type Piece } from '../src/components/scrub';
import { courseOf, halfLifeCourse, latestOf } from '../src/lib/time';
import type { Detail } from '../src/lib/data';

/* The shape of a night, as the session chart and the night's picture both
   draw it (lib/curve.ts). */

const MIN = 60_000;
const t0 = new Date('2026-11-21T21:10:00').getTime();
const course = { firstEffects: 30, peakStart: 75, peakEnd: 180, over: 300 };
const dose = (at: number, over: Partial<CurveDose> = {}): CurveDose => ({ time: at, course, strength: 1, ...over });

/** Oxycodone's: "4–8 h" in all, its peak over by 4 h 30 min at the latest, its curve landing at 4 h 20 min. */
const oxycodone = { firstEffects: 20, peakStart: 110, peakEnd: 200, over: 260, latest: 480, peakLatest: 270, afterEnd: null, total: null, spans: {} };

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

test('a later dose is marked on the curve it adds to, and the curve without it goes on from there', () => {
    const x = (t: number) => (t - t0) / MIN;
    const y = (level: number) => 100 - level * 100;
    const ds = [dose(t0), dose(t0 + 200 * MIN)];
    const [first, second] = doseMarks(ds, x, y);
    assert.equal(first.y, 100);
    assert.deepEqual(first.without, []);
    // On the line as it's drawn, above the baseline.
    assert.equal(second.y, yOnPieces(stackPieces(ds, x, y), 200));
    assert.ok(second.y < 90);
    // From the mark to where the first alone lands, never above the curve.
    const lines = second.without.map(p => ('line' in p ? p.line : assert.fail('only lines')));
    assert.deepEqual(lines[0][0], [200, second.y]);
    assert.deepEqual(lines[lines.length - 1][1], [300, 100]);
    assert.ok(Math.abs(yOnPieces(second.without, 250)! - y(levelAt(ds[0], t0 + 250 * MIN))) < 0.5);
    for (const px of [220, 250, 290]) assert.ok(yOnPieces(second.without, px)! >= yOnPieces(stackPieces(ds, x, y), px)! - 0.5);
    // Stopped at the chart's edge with everything else.
    const cut = doseMarks(ds, x, y, t0 + 240 * MIN)[1].without;
    const end = cut[cut.length - 1];
    assert.equal('line' in end && end.line[1][0], 240);
});

test('a dose with nothing under it is marked on the baseline, with no line without it', () => {
    const x = (t: number) => (t - t0) / MIN;
    const y = (level: number) => 100 - level * 100;
    const marked = (ds: CurveDose[]) => doseMarks(ds, x, y).map(m => [m.y, m.without.length]);
    // Taken together, taken after the first was over, and one with no timing.
    assert.deepEqual(marked([dose(t0), dose(t0)]), [[100, 0], [100, 0]]);
    assert.deepEqual(marked([dose(t0), dose(t0 + 400 * MIN)]), [[100, 0], [100, 0]]);
    assert.deepEqual(marked([dose(t0), dose(t0 + 100 * MIN, { course: null })]), [[100, 0], [100, 0]]);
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

test('between its curve landing and the longest its source gives, a dose may still be active', async () => {
    const { stackEnd, stackLatest, stackStage, stageOf } = await import('../src/lib/curve');
    assert.equal(stageOf(oxycodone, 259), 'wearing off');
    assert.equal(stageOf(oxycodone, 260), 'may still be active');
    assert.equal(stageOf(oxycodone, 479), 'may still be active');
    assert.equal(stageOf(oxycodone, 480), 'over');
    // With nothing longer given, it's over where its curve lands.
    assert.equal(stageOf({ ...oxycodone, latest: undefined }, 260), 'over');
    // Two of them: over once both are, and what's still on its way comes first.
    const two = [dose(t0, { course: oxycodone }), dose(t0 + 180 * MIN, { course: oxycodone })];
    assert.equal(stackEnd(two), t0 + 440 * MIN);
    assert.equal(stackLatest(two), t0 + 660 * MIN);
    assert.equal(stackStage(two, t0 + 300 * MIN), 'peak');
    assert.equal(stackStage(two, t0 + 430 * MIN), 'wearing off');
    assert.equal(stackStage(two, t0 + 500 * MIN), 'may still be active');
    assert.equal(stackStage(two, t0 + 660 * MIN), 'over');
    assert.equal(stackLatest([dose(t0, { course: null })]), null);
});

const long = [dose(t0, { course: { ...course, latest: 900, afterEnd: null, total: null, spans: {} } })];

test('with the shade turned on, the chart is as long as the latest any of it can last, whatever the time is now', () => {
    const { start, end } = nightSpan(long, null, true);
    const latest = t0 + 900 * MIN;
    assert.equal(end, latest + (latest - start) * 0.06);
    // It doesn't creep along with the clock while the dose may not be over.
    for (const m of [10, 300, 600, 899]) assert.equal(nightSpan(long, t0 + m * MIN, true).end, end);
    // One in the body for days still stops at a day and a half.
    const days = nightSpan([dose(t0, { course: { ...oxycodone, latest: 5760 } })], null, true);
    assert.equal(days.end, days.start + 36 * 60 * MIN);
});

test('without the shade, the chart ends a little after its curve, however long the dose can last', () => {
    const plain = [dose(t0)];
    assert.deepEqual(nightSpan(long, null), nightSpan(plain, null));
    for (const m of [10, 150, 299]) assert.deepEqual(nightSpan(long, t0 + m * MIN), nightSpan(plain, t0 + m * MIN));
    // Now stays on it for as long as the dose may still be at work.
    for (const m of [400, 600, 899]) assert.equal(nightSpan(long, t0 + m * MIN).end, t0 + (m + 20) * MIN);
});

/** The points of an outline, corner by corner. */
const corners = (ps: Piece[]) => ps.map(p => ('line' in p ? p.line[0] : p.cubic[0]));
/** How high an outline of straight lines stands over t: its top edge is walked first. */
const topAt = (ps: Piece[], t: number) => yOnPieces(ps, t);

test('after the curve, the shade reaches from the end of its peak to the longest its source gives', () => {
    const at = (m: number) => t0 + m * MIN;
    const d = dose(t0, { course: oxycodone });
    const h = 1 / 1.15;
    const shade = stackShade([d], t => t, l => l);
    // Out along the top to the latest its peak can end, down to the latest, and back along the baseline to the curve.
    assert.deepEqual(corners(shade), [[at(200), h], [at(270), h], [at(480), 0], [at(480), 0], [at(260), 0]]);
    // It closes on itself, along the curve's own fall.
    const back = shade[4];
    const fall = curvePieces(d, t => t, l => l)[3];
    assert.ok('cubic' in back && 'cubic' in fall);
    assert.deepEqual([...back.cubic].reverse(), fall.cubic);
    // Cut off at the chart's edge, with the curve or after it, it ends upright there.
    for (const m of [230, 400]) {
        const cut = stackShade([d], t => t, l => l, at(m));
        const xs = cut.flatMap(p => ('line' in p ? p.line : p.cubic).map(q => q[0]));
        assert.ok(Math.max(...xs) <= at(m) + 1, `${m} min`);
        const first = corners(cut)[0];
        const end = cut[cut.length - 1];
        assert.deepEqual('cubic' in end && end.cubic[3], first);
        // Down to the curve, or to the baseline once the curve has ended.
        const [top, foot] = corners(cut).slice(-3);
        assert.ok(Math.abs(top[0] - at(m)) < 1 && Math.abs(foot[0] - at(m)) < 1 && top[1] > 0.1, `${m} min: upright`);
        assert.ok(Math.abs(foot[1] - levelAt(d, at(m))) < 0.001, `${m} min: its foot`);
    }
    assert.deepEqual(stackShade([d], t => t, l => l, at(150)), []);
    // The curve is the same with it as without.
    assert.deepEqual(stackPieces([d], t => t, l => l), curvePieces({ ...d, course: { ...oxycodone, latest: undefined, peakLatest: undefined } }, t => t, l => l));
});

test('there is no shade where the source gives nothing longer, or only a half-life', () => {
    assert.deepEqual(stackShade([dose(t0)], t => t, l => l), []);
    assert.deepEqual(stackShade([dose(t0, { course: null })], t => t, l => l), []);
    const daily = halfLifeCourse({ halfLife: '22–36 h' })!;
    assert.ok(latestOf(daily) > daily.over);
    assert.deepEqual(stackShade([dose(t0, { course: daily })], t => t, l => l), []);
    assert.deepEqual(stackShade([dose(t0), dose(t0 + 60 * MIN)], t => t, l => l), []);
});

test('two doses of one thing have one shade, as long as the longer and no taller than their curve', () => {
    const two = [dose(t0, { course: oxycodone, group: 'oxycodone' }), dose(t0 + 120 * MIN, { course: oxycodone, group: 'oxycodone', strength: 0.6 })];
    const shade = stackShade(two, t => t, l => l);
    const xs = corners(shade).map(p => p[0]);
    // It begins where the first one's curve starts down, at 3 h 20 min.
    assert.ok(Math.abs(Math.min(...xs) - (t0 + 200 * MIN)) < 5 * MIN);
    assert.equal(Math.max(...xs), stackLatest(two));
    const top = stackTop(two);
    for (let m = 205; m < 600; m += 5) {
        const t = t0 + m * MIN;
        const curve = two.reduce((s, d) => s + levelAt(d, t), 0);
        const l = topAt(shade, t)!;
        assert.ok(l >= curve - 0.02 && l <= top + 0.001, `${m} min: ${l} over ${curve}, under ${top}`);
    }
    // It closes on itself, back along their curve.
    const back = corners(shade).slice(-100);
    for (const [k, [t, l]] of back.entries()) {
        assert.ok(!k || t < back[k - 1][0]);
        assert.ok(Math.abs(l - two.reduce((s, d) => s + levelAt(d, t), 0)) < 0.001);
    }
    // One with nothing longer given doesn't take the other's away.
    assert.ok(stackShade([dose(t0), dose(t0 + 60 * MIN, { course: oxycodone })], t => t, l => l).length > 0);
    // Stopped at the chart's edge like the curve is, and straight down there.
    const cut = t0 + 420 * MIN;
    const stopped = corners(stackShade(two, t => t, l => l, cut));
    assert.equal(Math.max(...stopped.map(p => p[0])), cut);
    const k = stopped.findIndex(p => p[0] === cut);
    assert.ok(stopped[k][1] > 0.3);
    assert.deepEqual(stopped[k + 1], [cut, 0]);
});

test('a chart that stops before the curves come down has no shade, and says so', () => {
    const one = dose(t0, { course: oxycodone, group: 'oxycodone' });
    const two = [one, { ...one, time: t0 + 60 * MIN }];
    for (const ds of [[one], two]) {
        // Its peak runs to 3 h 20 min.
        for (const m of [100, 150, 200]) {
            assert.equal(shaded(ds, t0 + m * MIN), false, `${ds.length}, ${m} min`);
            assert.deepEqual(stackShade(ds, t => t, l => l, t0 + m * MIN), [], `${ds.length}, ${m} min`);
        }
        assert.ok(shaded(ds, t0 + 230 * MIN) && stackShade(ds, t => t, l => l, t0 + 230 * MIN).length > 0);
        assert.ok(shaded(ds));
    }
    assert.equal(shaded([dose(t0), dose(t0, { course: null })]), false);
});

test('no drug in the catalogue lasting as long as it can is ever below its own curve', () => {
    let n = 0;
    for (const f of readdirSync(`${__ROOT__}/public/data/substances`).filter(f => f.endsWith('.json'))) {
        const { id, durationRows } = data<Detail>(`substances/${f}`);
        for (const r of durationRows) {
            const c = courseOf(r);
            if (!c) continue;
            const d = dose(t0, { course: c });
            const late = lasting(d);
            if (c.fromHalfLife) assert.equal(late, d);
            else n++;
            const end = t0 + latestOf(c) * MIN;
            for (let k = 1; k < 40; k++) {
                const t = t0 + ((end - t0) * k) / 40;
                assert.ok(levelAt(late, t) >= levelAt(d, t) - 1e-6, `${id}, ${r.roa}, ${Math.round((t - t0) / MIN)} min`);
            }
        }
    }
    assert.ok(n > 1000);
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
