import './setup';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { yOnPieces, type Piece } from '../src/components/scrub';
import type { Curve, Detail, IndexEntry } from '../src/lib/data';
import { Bend, FLAT, HIGH, laneOf, pathOf, shapeOf, type Shape } from '../src/lib/fieldLine';
import { easeSpring, SPRING_MS } from '../src/lib/spring';
import { openingCourse, routesOf, timesOf } from '../src/lib/time';

/* The search field's line: the curves it's given (scripts/curves.mjs) and how
   it bends into them (lib/fieldLine.ts). */

// Times of the tests' own, in minutes: a page whose timing is corrected may
// change curves.json, not whether these pass.
const HOURS: Curve = [7.5, 42.5, 132.5, 612.5];
const SHORTER: Curve = [12.5, 57.5, 147.5, 297.5];
const MINUTES: Curve = [0.1, 0.3, 0.6, 3.6];
const DAYS: Curve = [15, 60, 352.5, 4740];

const read = <T>(file: string) => JSON.parse(fs.readFileSync(path.join(globalThis.__ROOT__, 'public/data', file), 'utf8')) as T;
const curves = read<Record<string, Curve>>('curves.json');

test('the curves are the ones the pages open on, no more and no fewer', () => {
    const wrong: string[] = [];
    const left = new Set(Object.keys(curves));
    for (const { id } of read<IndexEntry[]>('index.json')) {
        const c = openingCourse(read<Detail>(`substances/${id}.json`));
        const kept = curves[id];
        left.delete(id);
        if (!c && !kept) continue;
        const same = c && kept && [c.firstEffects, c.peakStart, c.peakEnd, c.over].every((m, i) => Math.abs(m - kept[i]) < 0.051);
        if (!same) wrong.push(id);
    }
    assert.deepEqual([...wrong, ...left], [], 'out of date: run node scripts/curves.mjs');
});

test('a page opens on the first way it lists, and has a curve only if that one is timed', () => {
    const row = (roa: string, r: Partial<Detail['durationRows'][number]> = {}) => ({ roa, onset: '—', comeup: '—', peak: '—', offset: '—', afterEffects: '—', total: '—', ...r });
    const oral = row('Oral', { onset: '20–40 min', comeup: '30–60 min', peak: '2–3 h', offset: '1–2 h' });
    const page = (doses: string[], durationRows: Detail['durationRows'], more: object = {}) => ({ doseRows: doses.map(roa => ({ roa })), durationRows, ...more }) as unknown as Detail;
    assert.deepEqual(routesOf(page(['Smoked', 'Oral'], [oral, row('Rectal')])), ['Smoked', 'Oral', 'Rectal']);
    assert.equal(openingCourse(page(['Oral'], [oral]))?.over, 315);
    assert.equal(openingCourse(page(['Smoked', 'Oral'], [oral])), null);
    assert.equal(openingCourse(page([], [])), null);
    // Something to read about, not to take, draws none.
    assert.equal(openingCourse(page(['Oral'], [oral], { learn: true })), null);
    // Its own times come before the ones of the study it quotes.
    const { roa: _, ...phases } = row('Oral', { onset: '1–1 h', comeup: '1–1 h', peak: '1–1 h', offset: '1–1 h' });
    const study = { routeEvidence: [{ roa: 'Oral', phases }] };
    assert.equal(openingCourse(page(['Oral'], [oral], study))?.over, 315);
    assert.equal(openingCourse(page(['Oral'], [], study))?.over, 240);
    assert.equal(timesOf(page(['Oral'], []), 'Oral'), undefined);
});

test('it keeps clear of the words and of the cross, and lies flat without room', () => {
    assert.deepEqual(laneOf(600, 80), [270, 560]);
    assert.deepEqual(laneOf(600, 300), [322, 560]);
    assert.equal(laneOf(600, 470), null);
    for (let width = 240; width <= 700; width += 7)
        for (let words = 32; words <= width; words += 9)
            for (const curve of [HOURS, MINUTES, DAYS]) {
                const { high, turns } = shapeOf(width, words, curve);
                assert.equal(high, laneOf(width, words) ? HIGH : 0);
                if (!high) continue;
                assert.ok(turns[0] >= words + 22, `${curve}: ${width} wide, words to ${words}, lifts at ${turns[0]}`);
                assert.ok(turns[4] <= width - 40 + 1e-6);
            }
    assert.equal(shapeOf(600, 80, null).high, 0);
});

/** The points it's drawn from, which it never goes outside. */
const points = (pieces: Piece[]) => pieces.flatMap(p => ('line' in p ? p.line : p.cubic) as [number, number][]);
/** How far over the flat line it is, every quarter of a px along the field. */
const heights = (pieces: Piece[]) => Array.from({ length: 608 * 4 + 1 }, (_, k) => yOnPieces(pieces, k / 4) ?? 0);
const still = (shape: Shape) => new Bend(shape, 608).at(0);
const wide = (c: Curve) => {
    const { turns } = shapeOf(608, 100, c);
    return turns[4] - turns[0];
};

test('every curve there is stands as high and is wider the longer it lasts', () => {
    let last = 0;
    for (const c of Object.values(curves).sort((a, b) => a[3] - b[3])) {
        const shape = shapeOf(608, 100, c);
        assert.ok(shape.turns.every((x, i) => !i || x >= shape.turns[i - 1]), `${c} turns at ${shape.turns}`);
        const h = points(still(shape)).map(p => p[1]);
        assert.ok(Math.max(...h) === HIGH && Math.min(...h) >= 0, `${c} stands ${Math.max(...h)}`);
        assert.ok(wide(c) >= last, `${c} is ${wide(c)} wide, after ${last}`);
        last = wide(c);
    }
    // Half as long is half as wide, up to twelve hours.
    const full = wide([60, 120, 240, 720]);
    assert.ok(Math.abs(wide([30, 60, 120, 360]) * 2 - full) < 1e-6);
    assert.ok(Math.abs(wide([60, 120, 240, 7200]) - full) < 1e-6);
});

const A = shapeOf(608, 100, HOURS);
const B = shapeOf(608, 100, SHORTER);

test('from flat it goes on the site\'s spring, the near end first, and lands exactly', () => {
    const bend = new Bend(FLAT, 608);
    assert.ok(bend.flat && !bend.moving);
    assert.ok(bend.to(A, 1000));
    assert.ok(!bend.flat);
    // The near end keeps the spring's own time; the far end is still behind it.
    const [near, far] = [290 * 4, 480 * 4];
    const [h, end] = [heights(bend.at(1000 + SPRING_MS / 4)), heights(still(A))];
    assert.ok(Math.abs(h[near] / end[near] - easeSpring(0.25)) < 0.06);
    assert.ok(h[far] / end[far] < h[near] / end[near]);
    assert.deepEqual(bend.at(1000 + SPRING_MS + 200), still(A));
    assert.ok(!bend.moving && !bend.flat);
    // Nowhere new to go.
    assert.equal(bend.to(A, 3000), false);
    // And back down, where it stands.
    bend.to(FLAT, 3000);
    assert.ok(!bend.flat);
    assert.deepEqual(bend.at(3000)[0], still(A)[0]);
    bend.at(4000);
    assert.ok(bend.flat);
    assert.equal(bend.to(FLAT, 5000), false);
});

test('from one curve to another it is always one curve, never two', () => {
    for (const [from, to] of [[HOURS, MINUTES], [MINUTES, DAYS], [DAYS, SHORTER], [SHORTER, HOURS]]) {
        const bend = new Bend(shapeOf(608, 100, from), 608);
        assert.ok(bend.to(shapeOf(608, 100, to), 0));
        for (let t = 0; t < SPRING_MS; t += 20) {
            const h = heights(bend.at(t));
            const top = h.indexOf(Math.max(...h));
            assert.ok(h[top] > HIGH * 0.9, `${from} to ${to}: ${h[top]} high at ${t} ms`);
            assert.ok(h.every((y, k) => !k || (k <= top ? y >= h[k - 1] - 1e-4 : y <= h[k - 1] + 1e-4)), `${from} to ${to}: two at ${t} ms`);
        }
        assert.deepEqual(bend.at(1000), still(shapeOf(608, 100, to)));
    }
});

test('sent on half-way, over and over, it never leaves the shapes it is between, and never jolts', () => {
    const bend = new Bend(FLAT, 608);
    const shapes = [A, B, FLAT, B, shapeOf(608, 200, MINUTES), FLAT, A];
    let before = points(bend.at(0));
    let sent = 0;
    for (let t = 0; t < 2600; t += 4) {
        if (t % 170 === 0 && sent < shapes.length) bend.to(shapes[sent++], t);
        const now = points(bend.at(t));
        now.forEach(([x, h], k) => {
            assert.ok(h >= -1e-4 && h <= HIGH + 1e-4, `${h} at ${x}, ${t} ms`);
            assert.ok(!k || x >= now[k - 1][0] - 1e-6, `it turns back at ${x}, ${t} ms`);
            // The spring's quickest is under 3 times its way in its time.
            const [x0, h0] = before[k];
            const share = (3 * 4) / SPRING_MS;
            assert.ok(Math.abs(h - h0) < HIGH * share + 0.05, `a jolt at ${x}, ${t} ms`);
            assert.ok((!h && !h0) || Math.abs(x - x0) < 300 * share + 0.05, `a jump to ${x}, ${t} ms`);
        });
        before = now;
    }
    assert.deepEqual(bend.at(5000), still(A));
});

test('held back, it sets off from then', () => {
    const bend = new Bend(FLAT, 608);
    bend.to(A, 0);
    bend.hold(500);
    assert.ok(heights(bend.at(500)).every(h => h === 0));
    assert.ok(heights(bend.at(700))[290 * 4] > 0);
});

test('the path runs the whole field, flat where the line is', () => {
    const d = pathOf(still(A), 607.5, 25.25);
    assert.match(d, /^M0 25\.25L273\.60 25\.25L[\d. ]+C[\d. ]+L[\d. L]+C[\d. ]+ 25\.25H607\.5$/);
    const ys = [...d.matchAll(/[\d.]+ ([\d.]+)/g)].map(m => Number(m[1]));
    assert.ok(Math.min(...ys) >= 1.2 && Math.max(...ys) <= 25.25, 'inside its drawing');
});
