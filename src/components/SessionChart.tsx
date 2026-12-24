import { Roll } from './RollText';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { headerAction } from './PageHeader';
import { Close, Expand } from './icons';
import { useElementSize } from '../hooks/useElementSize';
import { DRAW_MS, DrawnCurve } from './DrawnCurve';
import type { Course } from '../lib/time';
import type { Wording } from '../lib/wording';
import { chartTop, clockTimes, loads, nightSpan, stackEnd, stackPieces, stackStage, stacks, type LoadKind } from '../lib/curve';
import { useScrub, yOnPieces, type Piece } from './scrub';
import { tr } from '../lib/i18n';
import { useFeature } from '../lib/features';

/* A session on one clock: each dose's curve from the time it was taken, in
   its substance's colour, drawn as the substance page draws one (Timeline):
   flat gridlines, clock times under, "now" a dotted upright. A dose whose
   timing isn't documented is a dot on the baseline, not a guessed curve.
   A dose's curve is as tall as its amount is against the common dose (a
   light one lower, a strong one taller), within reason.

   Press and slide along it (or point at it) to read any moment: a cursor
   with the time, a point on each curve, and where each dose is then.

   It runs the column's width exactly, its gridlines ending where the text
   above them does. The width is measured before the first paint and nothing
   is drawn until it is known: drawn at a guessed width first, the gridlines
   ran off the screen for a frame and the clock times were worked out for the
   wrong width, then jumped.

   Each time it appears it draws itself, at the right width from its first
   frame: each dose's dot pops onto the baseline, its curve is drawn on from
   there left to right (DrawnCurve: eased, with a blurred streak at the pen
   while it's fast), doses one after another in the order taken, and "now"
   comes in last, once the curves have landed. */

/** Between one dose's curve starting and the next one's, ms. */
const STAGGER = 80;

export interface ChartDose {
    id: string;
    time: number;
    color: string;
    course: Course | null;
    /** The amount against the common dose's middle; 1 when unknown. */
    strength: number;
    /** What it was, for the reading under the cursor. */
    label?: string;
    /** What it is (a substance's id): doses of one thing are one curve. */
    group?: string;
    /** Its kind, where different drugs of it add up (lib/curve.ts, loads). */
    load?: LoadKind;
    /** Its kind as the catalogue has it ("Psychedelic"). */
    category?: string;
    /** How its time is spoken of (lib/wording.ts): water is absorbed, not felt. */
    wording?: Wording;
}

/** What a load's dashed line is called. */
export const loadName = (kind: LoadKind) => (kind === 'depressant' ? tr('Depressants together') : tr('Stimulants together'));

/** A load's dashed line's colour: its own, apart from any substance's. */
export const loadColor = (kind: LoadKind) => (kind === 'depressant' ? 'var(--load-depressant)' : 'var(--load-stimulant)');

/** A short stretch of a load's dashed line, to name it by in words. */
export function LoadSwatch({ kind }: { kind: LoadKind }) {
    return (
        <svg width="22" height="8" className="inline-block shrink-0 align-middle" aria-hidden="true">
            <line x1="1" x2="21" y1="4" y2="4" stroke={loadColor(kind)} strokeWidth={2} strokeDasharray="5 3" strokeLinecap="round" />
        </svg>
    );
}

/** How tall it is by default; the clock times sit under its baseline. */
const H0 = 196;
const TOP = 14;
const LEFT = 0;
const RIGHT = 0;
const MIN = 60_000;

function clock(t: number) {
    const d = new Date(t);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** A stage of water's time in the body, in the words of absorption. */
function absorbWord(stage: 'starting' | 'coming up' | 'peak' | 'wearing off' | 'over'): string {
    if (stage === 'starting') return tr('starting to be absorbed');
    if (stage === 'coming up') return tr('being absorbed');
    if (stage === 'peak') return tr('most absorbed');
    if (stage === 'wearing off') return tr('being passed');
    return tr('mostly passed');
}

/** A stage of glucose's time in the body, as blood sugar. */
function sugarWord(stage: 'starting' | 'coming up' | 'peak' | 'wearing off' | 'over'): string {
    if (stage === 'starting') return tr('blood sugar starting to rise');
    if (stage === 'coming up') return tr('blood sugar rising');
    if (stage === 'peak') return tr('blood sugar at its highest');
    if (stage === 'wearing off') return tr('blood sugar falling');
    return tr('blood sugar mostly back down');
}

/** Where a dose is at time T. */
export function phaseAt(d: ChartDose, T: number): string {
    if (T < d.time) return tr('not taken yet');
    if (!d.course) return tr('taken at {0}', { 0: clock(d.time) });
    const m = (T - d.time) / MIN;
    const { firstEffects: a, peakStart: b, peakEnd: e, over: f } = d.course;
    if (d.wording === 'absorb') return absorbWord(m < a ? 'starting' : m < b ? 'coming up' : m < e ? 'peak' : m < f ? 'wearing off' : 'over');
    if (d.wording === 'sugar') return sugarWord(m < a ? 'starting' : m < b ? 'coming up' : m < e ? 'peak' : m < f ? 'wearing off' : 'over');
    if (m < a) return tr('starting');
    if (m < b) return tr('coming up');
    if (m < e) return tr('at its peak');
    if (m < f) return tr('wearing off');
    return tr('over');
}

/** Where several doses of one thing are at time T, as one: at its peak
 *  if any of them is (lib/curve.ts, stackStage). */
export function stackPhaseAt(ds: ChartDose[], T: number): string {
    if (ds.length === 1) return phaseAt(ds[0], T);
    const stage = stackStage(ds, T);
    if (stage === 'none') return T < ds[0].time ? tr('not taken yet') : tr('taken at {0}', { 0: clock(ds[0].time) });
    if (ds[0].wording === 'absorb') return absorbWord(stage);
    if (ds[0].wording === 'sugar') return sugarWord(stage);
    return tr(stage === 'peak' ? 'at its peak' : stage);
}

/** Each thing taken, its doses together: where it is now and when it will
 *  be over, for the lines under a chart. Only things with a timing. */
export function whereEach(doses: ChartDose[], now: number) {
    return stacks(doses)
        .map(ds => ({ d: ds[ds.length - 1], ds, end: stackEnd(ds) }))
        .filter((s): s is typeof s & { end: number } => s.end != null)
        .map(s => ({ ...s, over: now >= s.end, phase: stackPhaseAt(s.ds, justTaken(s.ds, now)) }));
}

/** A dose logged a moment ago can carry a time a little ahead of the page's
 *  "now", which ticks once a minute, or of this device's clock when it came
 *  from another one. Within two minutes it counts as taken, not as planned. */
const SOON = 2 * MIN;
function justTaken(ds: ChartDose[], now: number) {
    return ds.reduce((t, d) => (d.time > t && d.time <= now + SOON ? d.time : t), now);
}

/** How it felt at a moment, to mark on the chart there (lib/journal.ts, Feeling). */
export interface ChartMark {
    id: string;
    time: number;
    rating?: string;
    note?: string;
}

export function SessionChart({ doses, now, height = H0, corner, marks }: { doses: ChartDose[]; now: number; height?: number; corner?: ReactNode; marks?: ChartMark[] }) {
    const H = Math.max(120, Math.round(height));
    const BASE = H - 36;
    const plotClip = useId().replace(/:/g, '');
    const [box, setBox] = useState<HTMLDivElement | null>(null);
    const { width } = useElementSize(box);
    const W = Math.round(width);
    const scrub = useScrub();
    // The dashed line for drugs of one kind is off until turned on in Settings.
    const together0 = useFeature('together');
    if (!doses.length) return null;

    // The span shown, each curve and the clock times are lib/curve.ts's, as
    // the night's picture draws them.
    const night = nightSpan(doses, now);
    const { first, start, end } = night;

    const plotW = W - LEFT - RIGHT;
    const x = (t: number) => LEFT + ((t - start) / (end - start)) * plotW;
    const y = (lvl: number) => BASE - lvl * (BASE - TOP - 8);
    // Doses of one thing are one curve, their levels added; the curves are
    // scaled so the tallest stack fits under the top line.
    const groups = stacks(doses);
    const together = together0 ? loads(doses) : [];
    const top = chartTop(doses, together0, end);
    const yc = (lvl: number) => y(lvl / top);

    /** A stack's curve as pieces, stopped at the chart's right edge, so a
     *  point on it can be found as well as drawn without running off-chart. */
    const pieces = (ds: ChartDose[]): Piece[] => stackPieces(ds, x, yc, end);
    const path = (ps: Piece[]) =>
        ps
            .map((p, k) => {
                if ('line' in p) return `${k ? 'L' : 'M'}${p.line[0][0]} ${p.line[0][1]} L${p.line[1][0]} ${p.line[1][1]}`;
                const [s, c1, c2, e] = p.cubic;
                return `${k ? '' : `M${s[0]} ${s[1]} `}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${e[0]} ${e[1]}`;
            })
            .join(' ');
    /** Area under a curve down to the baseline, even when clipped mid-curve at the right edge. */
    const fillPath = (ps: Piece[], d: string) => {
        const firstPt = 'line' in ps[0] ? ps[0].line[0] : ps[0].cubic[0];
        const last = ps[ps.length - 1];
        const lastPt = 'line' in last ? last.line[1] : last.cubic[3];
        return `${d} L${lastPt[0]} ${BASE} L${firstPt[0]} ${BASE} Z`;
    };

    const span = end - start;
    // The time the session began, under its first dot; hours too close to it make way.
    const axis = clockTimes(night, plotW, x);

    const showNow = now >= start && now <= end;
    // In the order taken: each dose's turn to be drawn.
    const order = new Map([...doses].sort((a, b) => a.time - b.time).map((d, k) => [d.id, k * STAGGER]));
    const landed = (doses.length - 1) * STAGGER + DRAW_MS * 0.7;

    // The moment under the cursor, and each dose there.
    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    const T = cx === null ? null : start + ((cx - LEFT) / plotW) * span;
    const reading =
        T === null
            ? []
            : groups.map(ds => ({
                  d: ds[0],
                  phase: stackPhaseAt(ds, T),
                  y: ds.some(d => d.course) ? yOnPieces(pieces(ds), cx!) : null,
              }));
    const loadReading =
        T === null ? [] : together.map(l => ({ kind: l.kind, y: yOnPieces(pieces(l.ds), cx!) })).filter(r => r.y !== null);
    // What was felt nearest the cursor, when one is within a finger's width of it.
    const felt = (marks ?? []).filter(m => m.time >= start && m.time <= end);
    const feltHere =
        cx === null
            ? null
            : felt.reduce<ChartMark | null>((best, m) => (Math.abs(x(m.time) - cx) <= 14 && (!best || Math.abs(x(m.time) - cx) < Math.abs(x(best.time) - cx)) ? m : best), null);
    // The reading sits beside the cursor, on whichever side has more room.
    const onRight = cx !== null && cx < W / 2;

    return (
        <div ref={setBox} className="relative cursor-crosshair" style={{ touchAction: 'pan-y', minHeight: H }} {...scrub.handlers}>
            {W > 0 && (
            <svg
                width={W}
                height={H}
                className="block overflow-visible tabular-nums select-none"
                role="img"
                aria-label={tr('The session over time; press and slide along it to read any moment')}
            >
                <defs>
                    <clipPath id={`plot-${plotClip}`}>
                        <rect x={LEFT - 2} y={-50} width={plotW + 2} height={H + 100} />
                    </clipPath>
                </defs>
                {[0, 0.5, 1].map(l => (
                    <line key={l} x1={LEFT} x2={LEFT + plotW} y1={y(l)} y2={y(l)} className="tl-grid" />
                ))}
                {/* What's drawn on the grid, apart from it: the intro fades this
                    away and leaves the grid standing when it moves to the next night. */}
                <g className="session-drawing">
                    {axis
                        .filter(t => t === first || (x(t) > LEFT + 18 && x(t) < LEFT + plotW - 18))
                        .map(t => (
                            <text key={t} x={x(t)} y={H - 10} className="tl-axis" textAnchor={t === first && x(t) < 20 ? 'start' : 'middle'}>
                                {clock(t)}
                            </text>
                        ))}
                    <g clipPath={`url(#plot-${plotClip})`}>
                        {groups.map(ds => {
                            if (!ds.some(d => d.course)) return null;
                            const ps = pieces(ds);
                            if (!ps.length) return null;
                            const d = path(ps);
                            return (
                                <DrawnCurve
                                    key={ds[0].id}
                                    d={d}
                                    fillD={fillPath(ps, d)}
                                    color={ds[0].color}
                                    fillOpacity={cx === null ? 0.1 : 0.07}
                                    delay={(order.get(ds[0].id) ?? 0) + 60}
                                    height={H}
                                />
                            );
                        })}
                        {/* Different drugs of one kind at work together: their sum, dashed,
                            over their own curves. */}
                        {together.map(l => {
                            const ps = pieces(l.ds);
                            if (!ps.length) return null;
                            return (
                                <path
                                    key={l.kind}
                                    d={path(ps)}
                                    fill="none"
                                    stroke={loadColor(l.kind)}
                                    strokeWidth={2}
                                    strokeDasharray="5 4"
                                    opacity={0.9}
                                    className="chart-appear"
                                    style={{ animationDelay: `${landed}ms` }}
                                />
                            );
                        })}
                    </g>
                    {doses
                        .filter(d => d.time >= start && d.time <= end)
                        .map(d => (
                            <circle
                                key={`dot-${d.id}`}
                                cx={x(d.time)}
                                cy={y(0)}
                                r={4}
                                fill="var(--bg)"
                                stroke={d.color}
                                strokeWidth={2}
                                className="chart-mark"
                                style={{ animationDelay: `${order.get(d.id) ?? 0}ms` }}
                            />
                        ))}
                    {/* How it felt, where it was felt: a fine upright with its mark on Shulgin's scale above. */}
                    {felt.map(m => (
                        <g key={m.id} className="chart-appear" style={{ animationDelay: `${landed}ms` }}>
                            <line x1={x(m.time)} x2={x(m.time)} y1={TOP + 12} y2={BASE} stroke="var(--text-muted)" strokeWidth={1} strokeDasharray="1 3" opacity={0.7} />
                            {m.rating && (!showNow || Math.abs(x(m.time) - x(now)) > 26 || cx !== null) && (
                                <text x={x(m.time)} y={TOP + 8} textAnchor={x(m.time) < 14 ? 'start' : x(m.time) > LEFT + plotW - 14 ? 'end' : 'middle'} className="tl-axis">
                                    {m.rating}
                                </text>
                            )}
                        </g>
                    ))}
                    {/* Kept on the page while reading a moment, only hidden, so
                        letting go doesn't play its entrance again. */}
                    {showNow && (
                        <g className="chart-appear" style={{ animationDelay: `${landed}ms` }} visibility={cx === null ? 'visible' : 'hidden'}>
                            <line x1={x(now)} x2={x(now)} y1={TOP} y2={BASE} className="tl-now" />
                            <text x={x(now)} y={TOP - 2} textAnchor={x(now) > LEFT + plotW - 30 ? 'end' : 'middle'} className="tl-axis">
                                {tr('now')}
                            </text>
                        </g>
                    )}
                </g>
                {cx !== null && (
                    <g>
                        <line x1={cx} x2={cx} y1={TOP} y2={BASE} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
                        {reading.map(r =>
                            r.y !== null ? <circle key={r.d.id} cx={cx} cy={r.y} r={5} fill={r.d.color} stroke="var(--bg)" strokeWidth={2} /> : null,
                        )}
                        {loadReading.map(r => (
                            <circle key={r.kind} cx={cx} cy={r.y!} r={4} fill="var(--bg)" stroke={loadColor(r.kind)} strokeWidth={1.5} />
                        ))}
                    </g>
                )}
            </svg>
            )}
            {T !== null && W > 0 && (
                <div
                    className="chart-readout pointer-events-none absolute top-1"
                    style={onRight ? { left: cx! + 10 } : { right: W - cx! + 10 }}
                    aria-live="polite"
                >
                    <p className="font-medium tabular-nums text-[var(--text)]"><Roll follow text={clock(T)} />
                    </p>
                    {reading.map(r => (
                        <p key={r.d.id} className="flex items-center gap-1.5 whitespace-nowrap text-[var(--text-muted)]">
                            {/* The name in its curve's colour: which line is which, without a dot. */}
                            {r.d.label && (
                                <span className="font-medium" style={{ color: r.d.color }}>
                                    {r.d.label}
                                </span>
                            )}
                            {r.phase}
                        </p>
                    ))}
                    {feltHere && (
                        <p className="max-w-[14rem] text-[var(--text)]">
                            {feltHere.rating && <span className="font-medium tabular-nums">{feltHere.rating} </span>}
                            {feltHere.note}
                        </p>
                    )}
                    {loadReading.map(r => (
                        <p key={r.kind} className="flex items-center gap-1.5 whitespace-nowrap font-medium" style={{ color: loadColor(r.kind) }}>
                            <LoadSwatch kind={r.kind} />
                            {loadName(r.kind)}
                        </p>
                    ))}
                </div>
            )}
            {/* A small control just inside the top right corner, under the top
                line, where the curves have mostly come down by the end of the
                span; it steps aside while a moment is being read. */}
            {corner && T === null && (
                <div className="absolute -end-2 top-7 z-10 flex" onPointerDown={e => e.stopPropagation()}>
                    {corner}
                </div>
            )}
        </div>
    );
}

/** The session's chart drawn larger, with a way to see it over the whole
 *  screen: the session page puts it first. Over the screen it fills what
 *  room there is, upright or turned on its side, and closes from its own
 *  button, Escape, or leaving the browser's full screen. */
export function SessionChartLarge({ doses, now, title, children, marks }: { doses: ChartDose[]; now: number; title: string; children?: ReactNode; marks?: ChartMark[] }) {
    const [full, setFull] = useState(false);
    if (!doses.length) return null;
    return (
        <div>
            <SessionChart
                doses={doses}
                now={now}
                marks={marks}
                height={280}
                corner={
                    <button
                        type="button"
                        className="chart-corner-btn tap-target"
                        onClick={() => setFull(true)}
                    >
                        <Expand size={13} />
                        {tr('Full screen')}
                    </button>
                }
            />
            {children}
            {full && <ChartFullScreen doses={doses} now={now} title={title} marks={marks} onClose={() => setFull(false)} />}
        </div>
    );
}

function ChartFullScreen({ doses, now, title, marks, onClose }: { doses: ChartDose[]; now: number; title: string; marks?: ChartMark[]; onClose: () => void }) {
    const [root, setRoot] = useState<HTMLDivElement | null>(null);
    const [area, setArea] = useState<HTMLDivElement | null>(null);
    const { height } = useElementSize(area);
    useEffect(() => {
        if (!root) return;
        const was = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', key);
        // The browser's own full screen where there is one (not on an iPhone):
        // without its bars, and leaving it closes this too.
        let entered = false;
        const left = () => {
            if (entered && !document.fullscreenElement) onClose();
        };
        document.addEventListener('fullscreenchange', left);
        root.requestFullscreen?.()
            .then(() => (entered = true))
            .catch(() => {});
        root.focus();
        return () => {
            document.body.style.overflow = was;
            window.removeEventListener('keydown', key);
            document.removeEventListener('fullscreenchange', left);
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        };
    }, [root]); // eslint-disable-line react-hooks/exhaustive-deps
    return createPortal(
        <div
            ref={setRoot}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-[var(--bg)] text-[var(--text)] outline-none"
            style={{ padding: 'max(env(safe-area-inset-top), 12px) max(env(safe-area-inset-right), 16px) max(env(safe-area-inset-bottom), 12px) max(env(safe-area-inset-left), 16px)' }}
        >
            <div className="flex items-center justify-between gap-3 pb-2">
                <p className="min-w-0 truncate font-medium">{title}</p>
                <button type="button" className={`${headerAction} tap-target -me-2.5`} onClick={onClose}>
                    <Close size={16} />
                    {tr('Close')}
                </button>
            </div>
            <div ref={setArea} className="min-h-0 flex-1 pt-4">
                {height > 0 && <SessionChart doses={doses} now={now} marks={marks} height={height - 16} />}
            </div>
        </div>,
        document.body,
    );
}
