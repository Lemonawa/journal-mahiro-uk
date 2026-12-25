import { data } from './setup';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { clockBy, courseFor, courseOf, doseCourse, latestOf, parseSpan, type Course } from '../src/lib/time';
import type { Detail } from '../src/lib/data';

/* How long a dose lasts, laid out from the data's timings (lib/time.ts). */

const row = (r: Record<string, string>) => ({ roa: 'Oral', onset: '—', comeup: '—', peak: '—', offset: '—', afterEffects: '—', total: '—', ...r });

test('a full PsychonautWiki row is laid out end to end, nothing guessed', () => {
    const c = courseOf(row({ onset: '20–40 min', comeup: '30–60 min', peak: '2–3 h', offset: '1–2 h' }))!;
    assert.equal(c.firstEffects, 30);
    assert.equal(c.peakStart, 75);
    assert.equal(c.peakEnd, 225);
    assert.equal(c.over, 315);
    assert.equal(c.guessed, undefined);
});

test('an onset and a total with no peak (TripSit, as for paracetamol) still make a curve, marked guessed', () => {
    const c = courseOf(row({ roa: 'General', onset: '60–60 min', afterEffects: '1–2 h', total: '4–6 h' }))!;
    assert.ok(c, 'a course');
    assert.equal(c.guessed, true);
    assert.equal(c.firstEffects, 60);
    assert.equal(c.over, 300);
    // It comes up over time rather than standing straight up, and peaks before it wears off.
    assert.ok(c.peakStart > c.firstEffects);
    assert.ok(c.peakEnd > c.peakStart && c.peakEnd < c.over);
    assert.equal(c.afterEnd, 390);
    assert.equal(c.spans.peak, undefined);
});

test('an onset range with no peak comes up across it', () => {
    const c = courseOf(row({ onset: '15–60 min', total: '3–5 h' }))!;
    assert.equal(c.firstEffects, 15);
    assert.equal(c.peakStart, 60);
    assert.equal(c.over, 240);
});

test('with no total and no peak there is no course; a total alone draws a guessed one', () => {
    assert.equal(courseOf(row({ onset: '30–60 min' })), null);
    assert.equal(courseOf(row({ onset: '5 h', total: '4–6 h' })), null);
    const c = courseOf(row({ total: '4–6 h' }))!;
    assert.equal(c.guessed, true);
    assert.equal(c.firstEffects, 0);
    assert.equal(c.over, 300);
    assert.ok(c.peakStart > 0 && c.peakEnd > c.peakStart && c.peakEnd < c.over);
});

test('a peak with no total or offset (as for carisoprodol) wears off over as long, marked guessed', () => {
    const c = courseOf(row({ onset: '15–60 min', peak: '2–5 h', afterEffects: '1–12 h' }))!;
    assert.equal(c.guessed, true);
    assert.equal(c.peakEnd - c.peakStart, 210);
    assert.equal(c.over - c.peakEnd, 210);
});

test('phases that overrun the total (as for tyrosine) fall back to a guessed shape from the total', () => {
    const c = courseOf(row({ onset: '30–90 min', peak: '1–3 h', afterEffects: '6–12 h', total: '2–4 h' }))!;
    assert.equal(c.guessed, true);
    assert.equal(c.over, 180);
});

test('windows timed from the dose (the reference profiles) draw a course without a guess', () => {
    const c = courseOf({ roa: 'Oral', elapsed: true, onset: '0.5–2 h', peak: '2–4 h', afterEffects: '6–8 h', total: '8–12 h' })!;
    assert.equal(c.guessed, undefined);
    assert.equal(c.firstEffects, 30);
    assert.equal(c.peakStart, 120);
    assert.equal(c.peakEnd, 240);
    assert.equal(c.over, 600);
    assert.equal(c.afterEnd, null);
    const lsd = courseOf({ roa: 'Oral', elapsed: true, total: '9–12 h', onset: '45–180 min', peak: '3–5 h', offset: '7–12 h', afterEffects: '12–36 h' })!;
    assert.equal(lsd.peakStart, 180);
    assert.equal(lsd.over, 630);
    assert.equal(lsd.afterEnd, 2160);
});

test('windows with only a total still draw a guessed course', () => {
    const c = courseOf({ roa: 'Oral', elapsed: true, total: '8–16 h' })!;
    assert.equal(c.guessed, true);
    assert.equal(c.over, 720);
});

test('a half-life alone draws the level in the body, guessed and marked as from the half-life', () => {
    const c = courseOf({ roa: 'Oral', halfLife: '3–6 h', peak: '2–3 h' })!;
    assert.equal(c.guessed, true);
    assert.equal(c.fromHalfLife, true);
    assert.equal(c.peakStart, 150);
    assert.equal(c.over, 150 + 4 * 270);
    const quick = courseOf({ roa: 'General', halfLife: '30 min' })!;
    assert.equal(quick.peakStart, 15);
    assert.equal(quick.over, 135);
});

test('it may go on until the longest its source gives, however early the middle of it is', () => {
    // Oxycodone's: the phases' middles add up to 4 h 20 min of "4–8 h".
    const c = courseOf(row({ onset: '10–30 min', comeup: '60–120 min', peak: '1–2 h', offset: '0–2 h', total: '4–8 h' }))!;
    assert.equal(c.over, 260);
    assert.equal(c.latest, 480);
    // From an onset and a total alone, and from windows timed from the dose.
    assert.equal(courseOf(row({ onset: '15–60 min', total: '3–5 h' }))!.latest, 300);
    assert.equal(courseOf({ roa: 'Oral', elapsed: true, onset: '0.5–2 h', peak: '2–4 h', total: '8–12 h' })!.latest, 720);
});

test('its peak can end as late as every phase up to there at its longest', () => {
    const c = courseOf(row({ onset: '10–30 min', comeup: '60–120 min', peak: '1–2 h', offset: '0–2 h', total: '4–8 h' }))!;
    assert.equal(c.peakLatest, 30 + 120 + 120);
    // Never so late that it would wear off faster than its curve: here the phases' longest is past the total's.
    const tight = courseOf(row({ onset: '20–60 min', comeup: '30–60 min', peak: '2–4 h', offset: '1–2 h', total: '4–5.5 h' }))!;
    assert.equal(tight.latest! - tight.peakLatest!, tight.over - tight.peakEnd);
    // A guessed peak ends as far along the longest as along the curve.
    const guess = courseOf(row({ onset: '15–60 min', total: '3–5 h' }))!;
    assert.equal((guess.peakLatest! - guess.peakStart) / (guess.latest! - guess.peakStart), (guess.peakEnd - guess.peakStart) / (guess.over - guess.peakStart));
    // Timed from the dose, the peak's window already ends at its latest.
    assert.equal(courseOf({ roa: 'Oral', elapsed: true, onset: '0.5–2 h', peak: '2–4 h', total: '8–12 h' })!.peakLatest, undefined);
});

test('phases that run past the longest total are over when they are, not before', () => {
    // Lisinopril's: 24 h 30 min of phases against "24 h".
    const c = courseOf(row({ onset: '1 h', comeup: '2–5 h', peak: '4–8 h', offset: '12–16 h', total: '24 h' }))!;
    assert.ok(c.over > 1440);
    assert.equal(c.latest, c.over);
});

test('with no total, the longest is every phase at its longest, and never before a guessed end', () => {
    const c = courseOf(row({ onset: '20–40 min', comeup: '30–60 min', peak: '2–3 h', offset: '1–2 h' }))!;
    assert.equal(c.over, 315);
    assert.equal(c.latest, 40 + 60 + 180 + 120);
    const guess = courseOf(row({ onset: '15–60 min', peak: '2–5 h' }))!;
    assert.ok(guess.over > 360);
    assert.equal(guess.latest, guess.over);
});

test('after-effects last until the longest of both, and the curve keeps their middle', () => {
    const c = courseOf(row({ onset: '20–40 min', comeup: '30–60 min', peak: '2–3 h', offset: '1–2 h', afterEffects: '12–24 h', total: '4–8 h' }))!;
    assert.equal(c.afterEnd, 315 + 18 * 60);
    assert.equal(c.afterLatest, 480 + 24 * 60);
    // Timed from the dose, their window's end is already the latest.
    const lsd = courseOf({ roa: 'Oral', elapsed: true, total: '9–12 h', onset: '45–180 min', peak: '3–5 h', offset: '7–12 h', afterEffects: '12–36 h' })!;
    assert.equal(lsd.afterLatest, 2160);
});

test('a full stomach and a dose taken over a while move the latest with the rest', () => {
    const c = courseOf(row({ onset: '10–30 min', comeup: '60–120 min', peak: '1–2 h', offset: '0–2 h', afterEffects: '1–2 h', total: '4–8 h' }))!;
    const t = Date.UTC(2026, 11, 25);
    const later = doseCourse(c, { route: 'Oral', time: t, end: t + 60 * 60_000, stomach: 'half' });
    assert.equal(later.over, 260 + 90 + 60);
    assert.equal(later.latest, 480 + 90 + 60);
    assert.equal(later.peakLatest, 270 + 90 + 60);
    assert.equal(later.afterLatest, 480 + 120 + 90 + 60);
    // One made by hand, with no latest of its own, is over at its end.
    const plain: Course = { firstEffects: 10, peakStart: 20, peakEnd: 60, over: 120, afterEnd: null, total: null, spans: {} };
    assert.equal(latestOf(plain), 120);
    assert.equal(latestOf(doseCourse(plain, { route: 'Oral', time: t, stomach: 'half' })), 210);
});

test('a route with no times goes by the longest of any route, which can be another one than its curve', () => {
    const rows = [
        row({ roa: 'Oral', onset: '30 min', total: '5–6 h' }),
        row({ roa: 'Rectal', onset: '30 min', total: '1–9 h' }),
    ];
    const c = courseFor(rows, 'Sublingual')!;
    assert.equal(c.exact, false);
    assert.equal(c.course.over, 330);
    assert.equal(c.course.latest, 540);
    assert.equal(courseFor(rows, 'Oral')!.course.latest, 360);
});

test('no timing in the data is over before the longest total its source gives', () => {
    let n = 0;
    for (const f of readdirSync(`${__ROOT__}/public/data/substances`).filter(f => f.endsWith('.json'))) {
        const d = data<Detail>(`substances/${f}`);
        for (const r of d.durationRows) {
            const c = courseOf(r);
            if (!c) continue;
            n++;
            assert.ok(latestOf(c) >= Math.max(c.over, parseSpan(r.total)?.max ?? 0), `${d.id}, ${r.roa}`);
            if (c.peakLatest != null) assert.ok(c.peakLatest >= c.peakEnd - 1e-9 && c.peakLatest - c.peakEnd <= latestOf(c) - c.over + 1e-9, `${d.id}, ${r.roa}: peak`);
            if (c.afterEnd != null) assert.ok(c.afterLatest! >= c.afterEnd, `${d.id}, ${r.roa}: after-effects`);
        }
    }
    assert.ok(n > 1000);
});

test('a time half a day or more ahead comes with its day, when that’s another one', () => {
    const at = (day: number, h: number) => new Date(2026, 11, day, h, 0).getTime();
    assert.equal(clockBy(at(25, 23), at(25, 8)), '23:00');
    // Tomorrow, but the next time a clock says so: no one takes it for today's.
    assert.equal(clockBy(at(26, 6), at(25, 23)), '06:00');
    assert.equal(clockBy(at(26, 14), at(25, 15)), '14:00 tomorrow');
    assert.equal(clockBy(at(26, 8), at(25, 20)), '08:00 tomorrow');
    assert.equal(clockBy(at(27, 0), at(25, 22)), '00:00 in 2 days');
});
