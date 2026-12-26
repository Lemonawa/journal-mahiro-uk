import { yOnPieces, type Piece } from '../components/scrub';
import { latestOf, type Course } from './time';

/* The shape of a night on one clock, as the session chart draws it
   (components/SessionChart.tsx) and as its picture does (lib/picture.ts):
   the span of time it shows, each dose's curve, and the clock times under
   it. Pure, so both draw the same night the same way. */

const MIN = 60_000;

type Point = [number, number];
type Cubic = [Point, Point, Point, Point];

export interface CurveDose {
    time: number;
    course: Course | null;
    /** The amount against the common dose's middle; 1 when unknown. */
    strength: number;
    /** What it is (a substance's id): doses of one thing are drawn as one curve. */
    group?: string;
}

/** How long a half-life-only curve stretches the chart's clock: 12 hours at
 *  most, matching `sessionEnd` (lib/advice.ts), so a daily medicine's multi-day
 *  clearance doesn't squash the night's other curves into a corner. */
const MAX_HALF_LIFE_SPAN = 12 * 60;

/** The time a night is shown over: from a quarter of an hour before its
 *  first dose to a little after its last curve lands, or after the latest
 *  any of it can last where that's shaded (`withShade`); and to "now" if
 *  that's in it, just after, or while any dose can still be at work (a
 *  half-life-only curve runs on past its 12 hours). `now` null leaves now
 *  out of it. */
export function nightSpan(doses: CurveDose[], now: number | null, withShade = false): { first: number; start: number; end: number } {
    const first = Math.min(...doses.map(d => d.time));
    const ends = doses.map(({ time, course: c }) => {
        const until = !c ? 60 : c.fromHalfLife ? Math.min(c.over, MAX_HALF_LIFE_SPAN) : withShade ? latestOf(c) : c.over;
        return time + until * MIN;
    });
    let start = first - 15 * MIN;
    let end = Math.max(...ends, first + 2 * 3600_000);
    // A little room after that, so it doesn't run into the edge.
    end += (end - start) * 0.06;
    if (now !== null) {
        // Now inside the night, just after it, or with a dose that can still be at work: show it.
        const atWork = doses.some(d => d.course && now >= d.time && now < d.time + latestOf(d.course) * MIN);
        if (now > start && (atWork || now < end + 3 * 3600_000)) end = Math.max(end, now + 20 * MIN);
    }
    end = Math.min(end, start + 36 * 3600_000);
    if (now !== null && now < start) start = Math.min(start, now);
    return { first, start, end };
}

/** A dose's curve as pieces, in the chart's own units: `x` places a time,
 *  `y` a level from 0 (the baseline) to 1. A dose is as tall as its amount
 *  against the common dose, within reason. Only for a dose with a course. */
export function curvePieces(d: CurveDose, x: (t: number) => number, y: (level: number) => number): Piece[] {
    const c = d.course!;
    const h = heightOf(d);
    const t = (m: number) => x(d.time + m * MIN);
    const { firstEffects: a, peakStart: b, peakEnd: e } = c;
    return [
        { line: [[t(0), y(0)], [t(a), y(0.01)]] },
        { cubic: [[t(a), y(0.01)], [t(a + (b - a) * 0.55), y(0.04 * h)], [t(a + (b - a) * 0.6), y(h)], [t(b), y(h)]] },
        { line: [[t(b), y(h)], [t(e), y(h)]] },
        { cubic: fallOf(d, x, y) },
    ];
}

/** How tall a dose stands, from 0 to 1. */
const heightOf = (d: CurveDose) => Math.min(1.15, Math.max(0.35, d.strength)) / 1.15;

/** How a dose wears off: from the end of its peak down to the baseline. */
function fallOf(d: CurveDose, x: (t: number) => number, y: (level: number) => number): Cubic {
    const { peakEnd: e, over: f } = d.course!;
    const h = heightOf(d);
    const t = (m: number) => x(d.time + m * MIN);
    return [[t(e), y(h)], [t(e + (f - e) * 0.45), y(h)], [t(e + (f - e) * 0.5), y(0.02)], [t(f), y(0)]];
}

/** The clock times under a night: when it began, then whole hours (or
 *  half hours, or every few) as many as fit one per `spacing` of `plotW`,
 *  leaving out any within `gap` of the first. */
export function clockTimes(span: { first: number; start: number; end: number }, plotW: number, x: (t: number) => number, spacing = 64, gap = 56): number[] {
    const { first, start, end } = span;
    const room = Math.max(2, Math.floor(plotW / spacing));
    const every = [30, 60, 120, 180, 240, 360, 720].map(m => m * MIN).find(m => (end - start) / m <= room) ?? 720 * MIN;
    const ticks: number[] = [];
    const d0 = new Date(start);
    d0.setMinutes(0, 0, 0);
    for (let t = d0.getTime(); t <= end; t += every) if (t >= start) ticks.push(t);
    const x0 = x(first);
    return [first, ...ticks.filter(t => Math.abs(x(t) - x0) > gap)];
}

/* ── doses of one thing, added up ─────────────────────────────────────── */

/** A dose as the charts take it, with what it is: doses of the same thing
 *  (`group`, else its name) are one curve, their effects added together. */
export type StackDose = CurveDose & { id?: string; label?: string; name?: string };

const keyOf = (d: StackDose) => d.group ?? d.label ?? d.name ?? d.id ?? String(d.time);

/** The doses in stacks of the same thing, each stack in the order taken,
 *  the stacks in the order each was first taken. */
export function stacks<T extends StackDose>(doses: T[]): T[][] {
    const by = new Map<string, T[]>();
    for (const d of [...doses].sort((a, b) => a.time - b.time)) {
        const k = keyOf(d);
        by.set(k, [...(by.get(k) ?? []), d]);
    }
    return [...by.values()];
}

/** How strong one dose is at time t, from 0 to its height (curvePieces). */
export function levelAt(d: CurveDose, t: number): number {
    if (!d.course || t <= d.time || t >= d.time + d.course.over * MIN) return 0;
    return Math.max(0, yOnPieces(curvePieces(d, s => s, l => l), t) ?? 0);
}

/** How strong several are at time t, their levels added. */
const levelsAt = (ds: CurveDose[], t: number) => ds.reduce((s, d) => s + levelAt(d, t), 0);

/** When a stack's curve begins and lands. */
function stackSpan(ds: CurveDose[]): [number, number] {
    const timed = ds.filter(d => d.course);
    return [Math.min(...timed.map(d => d.time)), Math.max(...timed.map(d => d.time + d.course!.over * MIN))];
}

/** Cuts a monotonic curve cleanly at `maxX`, splitting any line or cubic
 *  Bézier that crosses it (de Casteljau), so long curves stop at the chart's
 *  right edge rather than running past it. */
export function clipPieces(pieces: Piece[], maxX: number): Piece[] {
    const out: Piece[] = [];
    for (const p of pieces) {
        if ('line' in p) {
            const [[x0, y0], [x1, y1]] = p.line;
            if (x0 >= maxX) break;
            if (x1 <= maxX) {
                out.push(p);
            } else {
                const u = (maxX - x0) / (x1 - x0);
                out.push({ line: [[x0, y0], [maxX, y0 + u * (y1 - y0)]] });
                break;
            }
        } else {
            const [p0, p1, p2, p3] = p.cubic;
            if (p0[0] >= maxX) break;
            if (p3[0] <= maxX) {
                out.push(p);
            } else {
                const bx = (u: number) =>
                    (1 - u) ** 3 * p0[0] + 3 * (1 - u) ** 2 * u * p1[0] + 3 * (1 - u) * u ** 2 * p2[0] + u ** 3 * p3[0];
                let lo = 0;
                let hi = 1;
                for (let k = 0; k < 48; k++) {
                    const mid = (lo + hi) / 2;
                    if (bx(mid) < maxX) lo = mid;
                    else hi = mid;
                }
                const u = (lo + hi) / 2;
                const lerp = (a: [number, number], b: [number, number]): [number, number] => [
                    a[0] + (b[0] - a[0]) * u,
                    a[1] + (b[1] - a[1]) * u,
                ];
                const q0 = lerp(p0, p1);
                const q1 = lerp(p1, p2);
                const q2 = lerp(p2, p3);
                const r0 = lerp(q0, q1);
                const r1 = lerp(q1, q2);
                const s0 = lerp(r0, r1);
                out.push({ cubic: [p0, [Math.min(q0[0], maxX), q0[1]], [Math.min(r0[0], maxX), r0[1]], [maxX, s0[1]]] });
                break;
            }
        }
    }
    return out;
}

/** A stack's curve: one dose's own, or, for several, their levels added
 *  at each moment, so a second glass on the first draws one curve that
 *  rises again, higher and longer, not two side by side. When `until` is
 *  given, the curve stops there instead of running past the chart's edge. */
export function stackPieces(ds: CurveDose[], x: (t: number) => number, y: (level: number) => number, until?: number): Piece[] {
    const timed = ds.filter(d => d.course);
    if (!timed.length) return [];
    if (timed.length === 1) {
        const ps = curvePieces(timed[0], x, y);
        return until == null ? ps : clipPieces(ps, x(until));
    }
    const [a, b0] = stackSpan(timed);
    const b = until == null ? b0 : Math.min(b0, until);
    if (b <= a) return [];
    const n = 240;
    const pts: [number, number][] = [];
    for (let k = 0; k <= n; k++) {
        const t = a + ((b - a) * k) / n;
        pts.push([x(t), y(levelsAt(timed, t))]);
    }
    return pts.slice(1).map((p, k) => ({ line: [pts[k], p] }));
}

/** Where one dose of a stack is marked, and what it changed. */
export interface DoseMark<T extends CurveDose> {
    dose: T;
    /** The height of its stack's own curve when it was taken. */
    y: number;
    /** How the doses before it would have gone on without it, from then until
     *  they land. Empty for a first dose, one taken with the first, or one
     *  taken once those before it were over. */
    without: Piece[];
}

/** How faint the line without a dose is against the curve itself. */
export const WITHOUT = 0.42;

/** A mark for each dose of a stack, on the stack's own curve at the time it
 *  was taken. Nothing of a first dose is felt yet, so its mark is on the
 *  baseline; one taken before the last wore off is up on the curve, and the
 *  curve without it parts from there: what's between the two is what that
 *  dose added. One with no timing has no curve to be on, and stays on the
 *  baseline. `ds` is one stack, in the order taken (stacks). */
export function doseMarks<T extends CurveDose>(ds: T[], x: (t: number) => number, y: (level: number) => number, until?: number): DoseMark<T>[] {
    const curve = stackPieces(ds, x, y, until);
    return ds.map((dose, k) => {
        const before = ds.slice(0, k).filter(d => d.course);
        if (!dose.course || levelsAt(before, dose.time) <= 0) return { dose, y: y(0), without: [] };
        // Read off the curve as it's drawn, so the mark sits on the line.
        const at = yOnPieces(curve, x(dose.time)) ?? y(levelsAt(before, dose.time));
        const land = stackSpan(before)[1];
        const end = until == null ? land : Math.min(land, until);
        if (end <= dose.time) return { dose, y: at, without: [] };
        const n = 240;
        const pts: Point[] = [[x(dose.time), at]];
        for (let j = 1; j <= n; j++) {
            const t = dose.time + ((end - dose.time) * j) / n;
            pts.push([x(t), y(levelsAt(before, t))]);
        }
        return { dose, y: at, without: pts.slice(1).map((p, j) => ({ line: [pts[j], p] })) };
    });
}

/** The same dose lasting as long as its source allows: at its peak, and going
 *  on at all, until the latest it gives. One drawn from its half-life alone
 *  has nothing longer: that isn't how long it's felt. */
export function lasting<T extends CurveDose>(d: T): T {
    const c = d.course;
    if (!c || c.fromHalfLife) return d;
    return { ...d, course: { ...c, peakEnd: c.peakLatest ?? c.peakEnd, over: latestOf(c) } };
}

/** Whether any of a stack may go on after its curve: whether it has a shade.
 *  On a chart that stops at `until`, only one whose curve starts down before
 *  then does: there's nothing after the curve to shade until it does. */
export const shaded = (ds: CurveDose[], until = Infinity) =>
    ds.some(d => d.course && d.time + d.course.peakEnd * MIN < until && lasting(d).course!.over > d.course.over);

/** How deep that shading is against the wash under the curve. */
export const SHADE = 0.7;

/** What's shaded after a stack's curve, once that's turned on (Settings,
 *  Features): the time it may still be going on, between where the curve
 *  comes down and where it would if every dose of it lasted as long as its
 *  source allows. An outline to close and fill: out along that later fall,
 *  back along the curve. Empty where nothing longer is given. It says how
 *  long, not how strong, so it never stands taller than the curve does. */
export function stackShade(ds: CurveDose[], x: (t: number) => number, y: (level: number) => number, until?: number): Piece[] {
    if (!shaded(ds, until)) return [];
    const timed = ds.filter(d => d.course);
    const late = timed.map(lasting);
    if (timed.length === 1) {
        // Stopped at the chart's edge, where the curve is.
        const cut = (ps: Piece[]) => (until == null ? ps : clipPieces(ps, x(until)));
        const curve = fallOf(timed[0], x, y);
        const later = fallOf(late[0], x, y);
        const out = cut([{ line: [curve[0], later[0]] }, { cubic: later }]);
        const back = cut([{ cubic: curve }])[0];
        const last = out[out.length - 1];
        if (!last || !back || !('cubic' in back)) return [];
        const [p0, p1, p2, p3] = back.cubic;
        // Straight down where it stops, then back to where the curve ends.
        const end = 'line' in last ? last.line[1] : last.cubic[3];
        const foot: Point = [end[0], p3[1]];
        return [...out, { line: [end, foot] }, { line: [foot, p3] }, { cubic: [p3, p2, p1, p0] }];
    }
    const edge = (t: number) => (until == null ? t : Math.min(t, until));
    const [a, over] = stackSpan(timed);
    const b = edge(over);
    if (b <= a) return [];
    // By the points the curve itself is drawn with, then on from its end.
    const n = 240;
    const along = (from: number, to: number) => Array.from({ length: n + 1 }, (_, k) => from + ((to - from) * k) / n);
    const at = along(a, b);
    const curve = at.map(t => levelsAt(timed, t));
    const top = Math.max(...curve);
    const z = edge(stackSpan(late)[1]);
    const all = [...at, ...along(b, z).slice(1)];
    const later = all.map((t, k) => Math.max(curve[k] ?? 0, Math.min(top, levelsAt(late, t))));
    // From where the two part: before that there's nothing between them.
    const part = later.findIndex((l, k) => l > (curve[k] ?? 0));
    if (part < 0) return [];
    const from = Math.min(Math.max(0, part - 1), n);
    const points = (ts: number[], levels: number[]) => ts.map((t, k): Point => [x(t), y(levels[k])]).slice(from);
    // Straight down where it stops, then back along the curve.
    const pts = [...points(all, later), [x(z), y(curve[n])] as Point, ...points(at, curve).reverse()];
    return pts.slice(1).map((p, k) => ({ line: [pts[k], p] }));
}

/** The highest any stack reaches, and never under 1: the charts scale
 *  their curves by it, so a stack two doses tall fits under the top line.
 *  When `until` is given, matches `stackPieces`'s sampling window so drawn
 *  points never overshoot the top gridline. */
export function stackTop(doses: StackDose[], until?: number): number {
    let top = 1;
    for (const ds of stacks(doses)) {
        const timed = ds.filter(d => d.course);
        if (timed.length < 2) continue;
        const [a, b0] = stackSpan(timed);
        const b = until == null ? b0 : Math.min(b0, until);
        if (b <= a) continue;
        for (let k = 0; k <= 240; k++) {
            const t = a + ((b - a) * k) / 240;
            top = Math.max(top, timed.reduce((s, d) => s + levelAt(d, t), 0));
        }
    }
    return top;
}

/** When a stack is mostly over: its last curve's landing. Null with no timing. */
export function stackEnd(ds: CurveDose[]): number | null {
    return ds.some(d => d.course) ? stackSpan(ds)[1] : null;
}

/** The latest a stack can still be going on, by the longest its source
 *  gives. It isn't over before this. Null with no timing. */
export function stackLatest(ds: CurveDose[]): number | null {
    const timed = ds.filter(d => d.course);
    return timed.length ? Math.max(...timed.map(d => d.time + latestOf(d.course!) * MIN)) : null;
}

/** Where a dose is on its course. Its curve lands at the middle of the range
 *  its source gives; between there and the longest of that range it may not
 *  be over yet, and only after it is it over. */
export type Stage = 'starting' | 'coming up' | 'peak' | 'wearing off' | 'may still be active' | 'over';

/** Where a dose is, so many minutes after it was taken. */
export function stageOf(c: Course, m: number): Stage {
    if (m < c.firstEffects) return 'starting';
    if (m < c.peakStart) return 'coming up';
    if (m < c.peakEnd) return 'peak';
    if (m < c.over) return 'wearing off';
    return m < latestOf(c) ? 'may still be active' : 'over';
}

/** Where a stack is at time T, as one thing: at its peak if any dose of it
 *  is, else coming up if any is, else wearing off, else just starting, else
 *  maybe not over yet. 'none' before the first is taken or with no timing,
 *  'over' once every dose of it is. */
export function stackStage(ds: CurveDose[], T: number): 'none' | Stage {
    const stages = ds.filter(d => d.course && T >= d.time).map(d => stageOf(d.course!, (T - d.time) / MIN));
    if (!stages.length) return 'none';
    for (const s of ['peak', 'coming up', 'wearing off', 'starting', 'may still be active'] as const) if (stages.includes(s)) return s;
    return 'over';
}

/* ── different drugs of one kind, together ────────────────────────────── */

/** Kinds whose effects add up when two different drugs of them are taken
 *  together: depressants and opioids both slow breathing, so they are one;
 *  two stimulants both push the heart. Psychedelics are left out: one
 *  dulls the other (cross-tolerance), it doesn't add to it. */
export type LoadKind = 'depressant' | 'stimulant';
export function loadKindOf(category?: string): LoadKind | undefined {
    if (category === 'Depressant' || category === 'Opioid') return 'depressant';
    if (category === 'Stimulant') return 'stimulant';
    return undefined;
}

/** Where two or more different drugs of one kind (`load`) are at work at
 *  the same time: every dose of that kind, to be drawn as one more curve,
 *  their levels added (each against its own common dose). Only where they
 *  overlap; one drug alone, or two that never meet, has none. */
export function loads<T extends StackDose & { load?: LoadKind }>(doses: T[]): { kind: LoadKind; ds: T[] }[] {
    const out: { kind: LoadKind; ds: T[] }[] = [];
    for (const kind of ['depressant', 'stimulant'] as const) {
        const ds = doses.filter(d => d.load === kind && d.course);
        const groups = stacks(ds);
        if (groups.length < 2) continue;
        // Two of them at work at once, somewhere.
        const spans = groups.map(g => stackSpan(g));
        const meet = spans.some(([a, b], i) => spans.some(([c, e], j) => j > i && a < e && c < b));
        if (meet) out.push({ kind, ds });
    }
    return out;
}

/** The highest a stack or a load reaches, never under 1. */
export function chartTop(doses: (StackDose & { load?: LoadKind })[], withLoads = true, until?: number): number {
    let top = stackTop(doses, until);
    for (const { ds } of withLoads ? loads(doses) : []) {
        const [a, b0] = stackSpan(ds);
        const b = until == null ? b0 : Math.min(b0, until);
        if (b <= a) continue;
        for (let k = 0; k <= 240; k++) {
            const t = a + ((b - a) * k) / 240;
            top = Math.max(top, levelsAt(ds, t));
        }
    }
    return top;
}
