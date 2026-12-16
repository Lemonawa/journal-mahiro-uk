import { Roll } from './RollText';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Detail } from '../lib/data';
import { dateLocale, phraseList, tr } from '../lib/i18n';
import { ChevronDown } from './icons';
import { activeIngredientOf } from '../lib/traits';
import { useScrub } from './scrub';
import { useSpring } from '../lib/spring';
import { stepsOf, untilLevel, type Step } from '../lib/tolerance';

/* What tolerance the doses up to a session left, as PsychonautWiki Journal
   draws it under a session, in Oyama's hand: one row for each thing that
   does the work, its name above a bar in its own colour. Things with the
   same active ingredient share a row, since each one's tolerance is the
   others': a can of Monster and a cup of green tea are one row, caffeine,
   with where it came from beside the name.

   The bars are the estimate's (lib/tolerance.ts): lighter from each dose
   until what it left has faded to nothing, darker while the level is above
   half, which for most things takes days of use in a row.
   Doses close together run into one bar. A dotted upright marks the session
   ("here"), and another today, when that's later and on the chart.

   Press and slide along it (or point at it) to read any day: the date, and
   how tolerant each substance has left you then. */

export interface ToleranceDose {
    substance: string;
    time: number;
}

const DAY = 86_400_000;
const LEFT = 12;
const RIGHT = 12;
const TOP = 22;
const ROW = 40;
const BAR = 14;
const AXIS = 28;

/** "1 - 2 weeks", "7 days", "2.5 months" as milliseconds, the longer end of
 *  a range: when it should surely be past. */
function spanMs(s?: string): number | null {
    const m = s?.match(/([\d.]+)(?:\s*[-–]\s*([\d.]+))?\s*(hour|day|week|month)/i);
    if (!m) return null;
    const n = parseFloat(m[2] ?? m[1]);
    const unit = { hour: 3600_000, day: DAY, week: 7 * DAY, month: 30 * DAY }[m[3].toLowerCase() as 'hour'];
    return Number.isFinite(n) && n > 0 ? n * unit : null;
}

/** Days of use in a row before tolerance is above half, as the data's
 *  "Full tolerance" (or build-up) says it: 0 when it comes at once, the
 *  longer end of a range of days, and the least a "couple" (2), "few" or
 *  "several" (3) can mean. null where it gives no number ("develops with
 *  prolonged and repeated use"), or says it doesn't come. */
export function buildDays(s?: string): number | null {
    if (!s) return 0;
    const t = s.toLowerCase();
    if (/immediate/.test(t)) return 0;
    if (/not/.test(t)) return null;
    const unit = (u: string) => ({ day: 1, week: 7, month: 30 })[u as 'day'];
    const m = t.match(/([\d.]+)(?:\s*[-–]\s*([\d.]+))?\s*(day|week|month)/);
    if (m) return Math.ceil(parseFloat(m[2] ?? m[1]) * unit(m[3]));
    const w = t.match(/\b(a couple of|a few|several|a|one)\s+(day|week|month)/);
    if (w) return ({ 'a couple of': 2, 'a few': 3, several: 3, a: 1, one: 1 })[w[1] as 'a'] * unit(w[2]);
    return null;
}

/** How long a dose of this leaves you above half, then some, tolerant, and
 *  the days in a row it takes to get above half. */
export function toleranceOf(d?: Detail): { half: number; reset: number; build: number | null } | null {
    const t = d?.tolerance;
    if (!t) return null;
    const ms = t.milestones ?? [];
    const reset = spanMs(ms.find(m => m.label === 'Baseline')?.value ?? t.reset);
    if (!reset) return null;
    const half = spanMs(ms.find(m => m.label === 'Half tolerance')?.value);
    const build = buildDays(ms.find(m => m.label === 'Full tolerance')?.value ?? t.buildUp);
    return { half: half && half < reset ? half : reset / 2, reset, build };
}

/** Spans that touch or overlap, as one. */
function merge(spans: [number, number][]): [number, number][] {
    const out: [number, number][] = [];
    for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) {
        const last = out[out.length - 1];
        if (last && a <= last[1]) last[1] = Math.max(last[1], b);
        else out.push([a, b]);
    }
    return out;
}

export interface ToleranceRow {
    /** The active ingredient. */
    id: string;
    /** What it came in, each once, the earliest first. */
    sources: string[];
    tol: NonNullable<ReturnType<typeof toleranceOf>>;
    /** Each dose's time, oldest first, and the estimated level after each. */
    times: number[];
    steps: Step[];
    /** Above half, and some tolerance left: spans of time. */
    full: [number, number][];
    half: [number, number][];
    first: number;
}

/** Each active ingredient's tolerance from the doses up to `until`, and
 *  those whose catalogue entry is loaded and says nothing about it. Things
 *  with the same active ingredient share one. */
export function toleranceRows(doses: ToleranceDose[], details: Record<string, Detail>, until: number): { rows: ToleranceRow[]; unknown: string[] } {
    const byActive = new Map<string, ToleranceDose[]>();
    for (const d of [...doses].sort((a, b) => a.time - b.time)) {
        if (d.time > until) continue;
        const k = activeIngredientOf(d.substance);
        byActive.set(k, [...(byActive.get(k) ?? []), d]);
    }
    const rows: ToleranceRow[] = [];
    const unknown: string[] = [];
    for (const [id, own] of byActive) {
        const sources = [...new Set(own.map(d => d.substance))];
        const times = own.map(d => d.time);
        // The ingredient's own entry, or else any of the things it came in:
        // they carry the same numbers.
        const tol = [id, ...sources].map(x => toleranceOf(details[x])).find(Boolean);
        if (!tol) {
            // Only a catalogue entry that's loaded and says nothing; one still
            // loading, or one of the journal's own, is left out.
            if (sources.some(x => details[x])) unknown.push(id);
            continue;
        }
        // The estimate's (lib/tolerance.ts): above half, and any left at all.
        const steps = stepsOf(times, tol);
        const full = merge(steps.filter(x => x.level > 0.5).map(x => [x.t, x.t + untilLevel(x.level, 0.5, tol)]));
        const half = merge(steps.map(x => [x.t, x.t + untilLevel(x.level, 0, tol)]));
        rows.push({ id, sources, tol, times, steps, full, half, first: times[0] });
    }
    rows.sort((a, b) => a.first - b.first);
    return { rows, unknown };
}

const dayText = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });

export function ToleranceChart({
    doses,
    details,
    here,
    now,
    days: daysProp,
    colors,
    names,
    atNow,
}: {
    /** Every dose in the journal up to the session (later ones are left out here). */
    doses: ToleranceDose[];
    details: Record<string, Detail>;
    /** The session: its last dose. */
    here: number;
    now: number;
    /** How far back to look. */
    days: number;
    colors: (substance: string) => string;
    names: (substance: string) => string;
    /** Drawn up to today rather than a session (the Tolerance tab). */
    atNow?: boolean;
}) {
    const box = useRef<HTMLDivElement>(null);
    const [W, setW] = useState(600);
    const scrub = useScrub();
    const [reading, setReading] = useState(false);
    const readId = useId();
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // From the range back, to a little after the session: enough to see the
    // tolerance it leaves wearing off. Another range is reached on a spring,
    // the bars stretching or squeezing into place.
    const days = useSpring(daysProp);
    const start = here - days * DAY;
    const end = here + Math.max(7, days / 4) * DAY;
    const plotW = W - LEFT - RIGHT;
    const x = (t: number) => LEFT + ((Math.min(end, Math.max(start, t)) - start) / (end - start)) * plotW;

    const { rows: all, unknown: unknownIds } = useMemo(() => toleranceRows(doses, details, here), [doses, details, here]);
    // Rows of both the range shown and the one it is going to, so none drops
    // out or in part way.
    const reach = Math.min(start, here - daysProp * DAY);
    const rows = all.filter(r => r.half.some(([, b]) => b > reach)).map(r => ({ ...r, color: colors(r.sources.includes(r.id) ? r.id : r.sources[0]) }));
    const unknown = unknownIds.filter(id => doses.some(d => activeIngredientOf(d.substance) === id && d.time >= start && d.time <= here));
    // Where it came from, when that's more than its own name.
    const from = (r: (typeof rows)[number]) => (r.sources.length > 1 || r.sources[0] !== r.id ? phraseList(r.sources.map(names)) : null);

    const H = TOP + rows.length * ROW + AXIS;
    const base = TOP + rows.length * ROW;

    // About one date per 56px: every day, two, a week, a fortnight.
    const room = Math.max(2, Math.floor(plotW / 56));
    // Spaced for the range it is going to, so the dates don't reshuffle while it moves.
    const span = (daysProp + Math.max(7, daysProp / 4)) * DAY;
    const every = [1, 2, 7, 14, 30].map(n => n * DAY).find(n => span / n <= room) ?? 30 * DAY;
    const ticks: number[] = [];
    const d0 = new Date(here);
    d0.setHours(0, 0, 0, 0);
    for (let t = d0.getTime(); t >= start; t -= every) ticks.unshift(t);
    for (let t = d0.getTime() + every; t <= end; t += every) ticks.push(t);

    const showNow = now - here > DAY && now < end;
    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    const T = cx === null ? null : start + ((cx - LEFT) / plotW) * (end - start);
    const within = (spans: [number, number][], t: number) => spans.some(([a, b]) => t >= a && t < b);
    const onRight = cx !== null && cx < W / 2;

    // Two uprights close together say their names away from each other.
    const close = showNow && x(now) - x(here) < 64;
    const marker = (t: number, label: string, anchor?: 'start' | 'end') => (
        <g className="chart-appear">
            <line x1={x(t)} x2={x(t)} y1={TOP - 6} y2={base} className="tl-now" />
            <text
                x={x(t) + (anchor === 'start' ? 3 : anchor === 'end' ? -3 : 0)}
                y={TOP - 10}
                textAnchor={anchor ?? (x(t) > LEFT + plotW - 30 ? 'end' : x(t) < LEFT + 30 ? 'start' : 'middle')}
                className="tl-axis"
            >
                {label}
            </text>
        </g>
    );

    // The box is always there, so its width is known before the details load.
    return (
        <div ref={box} className="-mx-4 md:-mx-6">
            {rows.length > 0 && (
                <div className="relative cursor-crosshair" style={{ touchAction: 'pan-y' }} {...scrub.handlers}>
                    <svg width={W} height={H} className="block tabular-nums select-none" role="img" aria-label={atNow ? tr('Tolerance from your doses up to today; press and slide along it to read any day') : tr('Tolerance from the doses up to this session; press and slide along it to read any day')}>
                        {ticks.map(t => (
                            <line key={t} x1={x(t)} x2={x(t)} y1={TOP} y2={base} className="tl-grid" />
                        ))}
                        {ticks
                            .filter(t => x(t) > LEFT + 18 && x(t) < LEFT + plotW - 18)
                            .map(t => (
                                <text key={t} x={x(t)} y={H - 8} className="tl-axis tl-tick" textAnchor="middle">
                                    {dayText(t)}
                                </text>
                            ))}
                        {rows.map((r, k) => {
                            const top = TOP + k * ROW;
                            const bar = (spans: [number, number][], opacity: number) =>
                                spans
                                    .filter(([a, b]) => b > start && a < end)
                                    .map(([a, b]) => {
                                        const w = Math.max(BAR, x(b) - x(a));
                                        return <rect key={a} x={x(a)} y={top + ROW - BAR - 6} width={w} height={BAR} rx={BAR / 2} fill={r.color} opacity={opacity} />;
                                    });
                            return (
                                <g key={r.id} className="chart-appear">
                                    <text x={LEFT} y={top + 12} className="tl-axis">
                                        {names(r.id)}
                                        {from(r) && <tspan dx={6} opacity={0.7}>
                                                {tr('from {0}', { 0: from(r)! })}
                                            </tspan>}
                                    </text>
                                    {bar(r.half, 0.35)}
                                    {bar(r.full, 0.9)}
                                </g>
                            );
                        })}
                        {cx === null && marker(here, atNow ? tr('now') : tr('here'), close ? 'end' : undefined)}
                        {cx === null && showNow && marker(now, tr('now'), close ? 'start' : undefined)}
                        {cx !== null && <line x1={cx} x2={cx} y1={TOP - 6} y2={base} stroke="var(--text)" strokeWidth={1} opacity={0.5} />}
                    </svg>
                    {T !== null && (
                        <div className="chart-readout pointer-events-none absolute top-1" style={onRight ? { left: cx! + 10 } : { right: W - cx! + 10 }} aria-live="polite">
                            <p className="font-medium tabular-nums text-[var(--text)]">
                                <Roll follow text={dayText(T)} />
                            </p>
                            {rows.map(r => (
                                <p key={r.id} className="flex items-center gap-1.5 whitespace-nowrap text-[var(--text-muted)]">
                                    <span className="font-medium" style={{ color: r.color }}>
                                        {names(r.id)}
                                    </span>
                                    {within(r.full, T) ? tr('over half') : within(r.half, T) ? tr('partial') : tr('back to normal')}
                                </p>
                            ))}
                        </div>
                    )}
                </div>
            )}
            {rows.length > 0 && (
                <div className="mt-1 px-4 md:px-6">
                    <button
                        type="button"
                        className="inline-flex h-8 items-center gap-1 -ms-2.5 px-2.5 text-xs font-medium rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
                        aria-expanded={reading}
                        aria-controls={readId}
                        onClick={() => setReading(o => !o)}
                    >
                        {tr('About this chart')}
                        <ChevronDown size={14} className={`chev ${reading ? 'rotate-180' : ''}`} />
                    </button>
                    <div className="disclosure" data-open={reading} id={readId} {...(reading ? {} : { inert: '' })}>
                        <div className="disclosure-inner">
                            <ul className="pt-1 pb-2 space-y-2 text-xs text-[var(--text-muted)]">
                                {/* Each line's mark is the chart's own, in the first row's colour. */}
                                <li className="flex items-start gap-3">
                                    <span className="mt-[0.3125rem] h-2 w-7 shrink-0 rounded-full" style={{ background: rows[0].color, opacity: 0.35 }} aria-hidden="true" />
                                    <span>{tr('A lighter bar: some tolerance is left. It runs from a dose until tolerance is back to normal.')}</span>
                                </li>
                                <li className="flex items-start gap-3">
                                    <span className="mt-[0.3125rem] h-2 w-7 shrink-0 rounded-full" style={{ background: rows[0].color, opacity: 0.9 }} aria-hidden="true" />
                                    <span>{tr('A darker bar: tolerance is above half. For caffeine and many others that takes several days in a row of use.')}</span>
                                </li>
                                <li className="flex items-start gap-3">
                                    <svg width={28} height={18} className="shrink-0" aria-hidden="true">
                                        <line x1={14} x2={14} y1={1} y2={17} className="tl-now" />
                                    </svg>
                                    <span>{atNow ? tr('The dotted line marked “now” is today.') : tr('The dotted line marked “here” is this session. One marked “now” is today.')}</span>
                                </li>
                                <li className="ps-10">{tr('A row is one active ingredient. Things that share it share the row.')}</li>
                                <li className="ps-10">{tr('A press and a slide along the chart reads any one day.')}</li>
                            </ul>
                        </div>
                    </div>
                </div>
            )}
            {unknown.length > 0 && (
                <p className="mt-2 px-4 md:px-6 text-xs text-[var(--text-muted)]">
                    {tr('No tolerance is documented for {0}.', { 0: phraseList(unknown.map(names)) })}
                </p>
            )}
        </div>
    );
}
