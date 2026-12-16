import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { colorOf, useJournal } from '../lib/journal';
import { fmtDose } from '../lib/data';
import { dateLocale, tr } from '../lib/i18n';
import { DAY, RECENT_WEEKS, WEEKS, trendOf, type Change, type Trend } from '../lib/intervals';
import { reducedMotion, springTo } from '../lib/spring';
import { Roll } from './RollText';
import { useScrub } from './scrub';
import { niceStep, smoothPath } from './WeightLog';

/* How often a substance is used lately, and how much a week, on its
   history: its Interval chart and Weekly amount line. The numbers come from
   lib/intervals.ts; Overview's cards show the gap lately in one line.

   Both charts are drawn at the width they are given, in the hand of the
   weight chart: a smooth line, open dots, the axis in small grey type, and
   a press and a slide (or a pointer) reads the use or the week nearest. They
   start where the uses do, at most twelve weeks back, so a substance taken
   only lately isn't a squiggle in a corner: the gaps from a day before the
   first one (a week at least), the weeks from the one before the first use
   (four at least). */

const muted = 'text-[var(--text-muted)]';
/** Gaps clearly shorter than before are the one thing here worth a colour. */
export const SHORTER = 'text-[oklch(58%_0.15_25)] dark:text-[oklch(72%_0.14_25)]';

const tone = (c: Change) => (c === 'shorter' ? SHORTER : muted);
export const dayNumber = (d: number) => (d < 1 ? '<1' : fmtDose(Math.round(d * 10) / 10));
const daysText = (d: number | null) => (d == null ? '–' : tr('{0} days', { 0: dayNumber(d) }));
/** A gap as the reading says it: hours under a day. */
const gapText = (d: number) => (d < 1 ? tr('{0} h', { 0: Math.max(1, Math.round(d * 24)) }) : tr('{0} days', { 0: dayNumber(d) }));
const shortDay = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
const clock = (t: number) => new Date(t).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });

const LEFT = 36;
const RIGHT = 12;
const TOP = 14;
const FOOT = 26;

/** The width the chart's box is given. */
function useWidth() {
    const box = useRef<HTMLDivElement>(null);
    const [W, setW] = useState(600);
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [box, W] as const;
}

/** The line draws on from the left once, easing to a stop, as the weight chart's does. */
function useReveal() {
    const [reveal, setReveal] = useState(() => (reducedMotion() ? 1 : 0));
    useEffect(() => (reducedMotion() ? undefined : springTo(setReveal, 7)), []);
    return reveal;
}

/** The point nearest the pointer's x, or -1. */
function nearest(xs: number[], cx: number | null) {
    if (cx === null) return -1;
    let best = Infinity;
    let k = -1;
    xs.forEach((x, i) => {
        if (Math.abs(x - cx) < best) {
            best = Math.abs(x - cx);
            k = i;
        }
    });
    return k;
}

/* ── a substance's history ──────────────────────────────────────────── */

const CHANGE_LONG: Record<Change, () => string> = {
    shorter: () => tr('Interval shorter'),
    longer: () => tr('Interval longer'),
    same: () => tr('Interval steady'),
};

/** One substance's last twelve weeks: the average gap lately and before,
 *  each gap as a point (days since the use before), and the amount a week. */
export function SubstanceInterval({ id, now }: { id: string; now: number }) {
    const { data } = useJournal();
    const t: Trend = useMemo(() => trendOf(data.ingestions, id, now), [data.ingestions, id, now]);
    const color = colorOf(data, id);
    if (t.uses.length < 2 || !t.gaps.length) return null;
    const recentWeeks = t.weeks.slice(-RECENT_WEEKS);
    const figures: [string, string][] = [
        [daysText(t.recent), tr('Interval, last 4 weeks')],
        [daysText(t.before), tr('Interval before')],
        t.unit
            ? [`${fmtDose(recentWeeks.reduce((a, w) => a + w.amount, 0) / RECENT_WEEKS)} ${t.unit}`, tr('A week, last 4 weeks')]
            : [fmtDose(recentWeeks.reduce((a, w) => a + w.uses, 0) / RECENT_WEEKS), tr('Uses a week, last 4 weeks')],
    ];

    return (
        <>
            <section className="mb-9">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                    <h2 className="group-heading">{tr('Interval')}</h2>
                    <span className={`text-xs font-medium ${tone(t.change)}`}>{CHANGE_LONG[t.change]()}</span>
                </div>
                <div className="mb-5 grid grid-cols-3 gap-3">
                    {figures.map(([v, l]) => (
                        <div key={l} className="min-w-0">
                            <div className="truncate font-display text-[1.5rem] font-light leading-tight tracking-[-0.02em] tabular-nums text-[var(--text)] max-sm:text-[1.25rem]">{v}</div>
                            <div className={`mt-0.5 text-xs ${muted}`}>{l}</div>
                        </div>
                    ))}
                </div>
                <GapChart t={t} now={now} color={color} />
            </section>

            <section className="mb-9">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                    <h2 className="group-heading">{t.unit ? tr('Weekly amount') : tr('Uses a week')}</h2>
                    <span className={`text-xs ${muted}`}>{tr('Last 12 weeks')}</span>
                </div>
                <WeekChart t={t} color={color} />
            </section>
        </>
    );
}

/** Each use's days since the one before, on a smooth line up to today. */
function GapChart({ t, now, color }: { t: Trend; now: number; color: string }) {
    const [box, W] = useWidth();
    const scrub = useScrub();
    const clipId = useId();
    const reveal = useReveal();

    const H = 164;
    const BASE = H - FOOT;
    const plotW = W - LEFT - RIGHT;
    const split = now - RECENT_WEEKS * 7 * DAY;
    // From a day before the first gap, and at least a week.
    const x0 = Math.max(t.from, Math.min(now - 7 * DAY, t.gaps[0].time - DAY));
    const x = (time: number) => LEFT + ((time - x0) / (now - x0)) * plotW;

    // Whole days up the side, every day for short gaps, then two, a week, a fortnight.
    const most = Math.max(...t.gaps.map(g => g.days));
    const step = [1, 2, 7, 14, 28].find(s => most / s <= 4) ?? 28;
    const top = Math.max(step, Math.ceil(most / step) * step);
    const y = (d: number) => BASE - (d / top) * (BASE - TOP);
    const grid = Array.from({ length: top / step + 1 }, (_, k) => k * step);

    const pts = t.gaps.map(g => ({ x: x(g.time), y: y(g.days) }));
    const line = smoothPath(pts);
    const shaded = split > x0 + DAY;

    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    const near = nearest(
        pts.map(p => p.x),
        cx,
    );
    const hit = near >= 0 ? t.gaps[near] : null;
    const hx = hit ? pts[near].x : 0;
    const onRight = hx < W / 2;
    // "Last 4 weeks" under the shade's edge, when it has room between the dates at the ends.
    const splitLabel = shaded && x(split) - LEFT > 64 && LEFT + plotW - x(split) > 96;

    return (
        <div ref={box} className="relative cursor-crosshair" style={{ touchAction: 'pan-y' }} {...scrub.handlers}>
            <svg width={W} height={H} className="block tabular-nums select-none" role="img" aria-label={tr('Days between uses; press and slide along it to read each one')}>
                <defs>
                    <clipPath id={clipId}>
                        <rect x={0} y={0} width={LEFT + (plotW + 6) * reveal} height={H} />
                    </clipPath>
                </defs>
                {shaded && <rect x={x(split)} y={TOP - 6} width={x(now) - x(split)} height={BASE - TOP + 6} rx={6} fill={`color-mix(in oklch, ${color} 8%, transparent)`} />}
                {grid.map(d => (
                    <g key={d} className="chart-appear">
                        <line x1={LEFT} x2={LEFT + plotW} y1={y(d)} y2={y(d)} className="tl-grid" />
                        <text x={LEFT - 6} y={y(d) + 4} className="tl-axis" textAnchor="end">
                            {d}
                        </text>
                    </g>
                ))}
                <text x={LEFT} y={H - 8} className="tl-axis">
                    {shortDay(x0)}
                </text>
                {splitLabel && (
                    <text x={x(split)} y={H - 8} className="tl-axis" textAnchor="middle">
                        {tr('Last 4 weeks')}
                    </text>
                )}
                <text x={LEFT + plotW} y={H - 8} className="tl-axis" textAnchor="end">
                    {tr('Today')}
                </text>
                <g clipPath={`url(#${clipId})`}>
                    {line && <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
                    {pts.map((p, i) => (
                        <circle key={t.gaps[i].time} cx={p.x} cy={p.y} r={3} fill="var(--bg)" stroke={color} strokeWidth={2} />
                    ))}
                </g>
                {hit && (
                    <g>
                        <line x1={hx} x2={hx} y1={TOP} y2={BASE} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
                        <circle cx={hx} cy={pts[near].y} r={5} fill={color} stroke="var(--bg)" strokeWidth={2} />
                    </g>
                )}
            </svg>
            {hit && (
                <div className="chart-readout pointer-events-none absolute top-1" style={onRight ? { left: hx + 10 } : { right: W - hx + 10 }} aria-live="polite">
                    <p className="font-medium tabular-nums text-[var(--text)]">
                        <Roll follow text={gapText(hit.days)} />
                    </p>
                    <p className="whitespace-nowrap text-[var(--text-muted)]">{tr('since the use before')}</p>
                    <p className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">{`${shortDay(hit.time)} ${clock(hit.time)}`}</p>
                </div>
            )}
        </div>
    );
}

/** The uses, or the amount, each week, on a smooth line. */
function WeekChart({ t, color }: { t: Trend; color: string }) {
    const [box, W] = useWidth();
    const scrub = useScrub();
    const clipId = useId();
    const reveal = useReveal();

    const H = 140;
    const BASE = H - FOOT;
    const plotW = W - LEFT - RIGHT;
    const value = (w: Trend['weeks'][number]) => (t.unit ? w.amount : w.uses);
    // From the week before the first use, but never fewer than the last four weeks.
    const firstUsed = t.weeks.findIndex(w => value(w) > 0);
    const k0 = Math.max(0, Math.min(firstUsed < 0 ? 0 : firstUsed - 1, WEEKS - RECENT_WEEKS));
    const weeks = t.weeks.slice(k0);
    const n = weeks.length;
    const x = (k: number) => LEFT + (k / (n - 1)) * plotW;

    const peak = Math.max(...weeks.map(value));
    // Uses are whole numbers, so the side counts in whole steps.
    const raw = niceStep(Math.max(peak, 1) / 4);
    const step = t.unit ? raw : Math.max(1, Math.round(raw));
    const top = Math.max(step, Math.ceil(peak / step) * step);
    const y = (v: number) => BASE - (v / top) * (BASE - TOP);
    const grid = Array.from({ length: Math.round(top / step) + 1 }, (_, k) => Math.round(k * step * 1000) / 1000);

    const pts = weeks.map((w, k) => ({ x: x(k), y: y(value(w)) }));
    const line = smoothPath(pts);
    const shaded = k0 < WEEKS - RECENT_WEEKS;
    const shadeFrom = x(n - RECENT_WEEKS) - Math.min(12, plotW / (n - 1) / 2);

    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    const near = nearest(
        pts.map(p => p.x),
        cx,
    );
    const hit = near >= 0 ? weeks[near] : null;
    const hx = hit ? pts[near].x : 0;
    const onRight = hx < W / 2;
    const amountText = (v: number) => (t.unit ? `${fmtDose(v)} ${t.unit}` : tr('{0} times', { 0: v }));
    // A week starts at this time of day, so it is read as the seven days it
    // ends on: the last one today.
    const weekDays = (w: Trend['weeks'][number]) => `${shortDay(w.start + DAY)} – ${shortDay(w.start + 7 * DAY)}`;

    return (
        <div ref={box} className="relative cursor-crosshair" style={{ touchAction: 'pan-y' }} {...scrub.handlers}>
            <svg width={W} height={H} className="block tabular-nums select-none" role="img" aria-label={t.unit ? tr('Amount each week; press and slide along it to read each week') : tr('Uses each week; press and slide along it to read each week')}>
                <defs>
                    <clipPath id={clipId}>
                        <rect x={0} y={0} width={LEFT + (plotW + 6) * reveal} height={H} />
                    </clipPath>
                </defs>
                {shaded && <rect x={shadeFrom} y={TOP - 6} width={LEFT + plotW + 6 - shadeFrom} height={BASE - TOP + 12} rx={6} fill={`color-mix(in oklch, ${color} 8%, transparent)`} />}
                {grid.map(v => (
                    <g key={v} className="chart-appear">
                        <line x1={LEFT} x2={LEFT + plotW} y1={y(v)} y2={y(v)} className="tl-grid" />
                        <text x={LEFT - 6} y={y(v) + 4} className="tl-axis" textAnchor="end">
                            {fmtDose(v)}
                        </text>
                    </g>
                ))}
                <text x={LEFT} y={H - 8} className="tl-axis">
                    {shortDay(weeks[0].start)}
                </text>
                <text x={LEFT + plotW} y={H - 8} className="tl-axis" textAnchor="end">
                    {tr('This week')}
                </text>
                <g clipPath={`url(#${clipId})`}>
                    {line && <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
                    {pts.map((p, k) => (
                        <circle key={weeks[k].start} cx={p.x} cy={p.y} r={3} fill="var(--bg)" stroke={color} strokeWidth={2} />
                    ))}
                </g>
                {hit && (
                    <g>
                        <line x1={hx} x2={hx} y1={TOP} y2={BASE} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
                        <circle cx={hx} cy={pts[near].y} r={5} fill={color} stroke="var(--bg)" strokeWidth={2} />
                    </g>
                )}
            </svg>
            {hit && (
                <div className="chart-readout pointer-events-none absolute top-1" style={onRight ? { left: hx + 10 } : { right: W - hx + 10 }} aria-live="polite">
                    <p className="font-medium tabular-nums text-[var(--text)]">
                        <Roll follow text={amountText(value(hit))} />
                    </p>
                    <p className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">{weekDays(hit)}</p>
                </div>
            )}
        </div>
    );
}
