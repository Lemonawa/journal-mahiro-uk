import { Roll } from './RollText';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { headerAction } from './PageHeader';
import { Close, Expand } from './icons';
import { useElementSize } from '../hooks/useElementSize';
import { DRAW_MS, DrawnCurve } from './DrawnCurve';
import { clockBy, type Course } from '../lib/time';
import type { Wording } from '../lib/wording';
import { chartTop, clockTimes, doseMarks, loads, nightSpan, stackEnd, stackLatest, stackPieces, stackShade, stackStage, stacks, stageOf, WITHOUT, type LoadKind, type Stage } from '../lib/curve';
import { useScrub, yOnPieces, type Piece } from './scrub';
import { phraseList, tr } from '../lib/i18n';
import { useFeature } from '../lib/features';

/* A session on one clock: each dose's curve from the time it was taken, in
   its substance's colour, drawn as the substance page draws one (Timeline):
   flat gridlines, clock times under, "now" a dotted upright. A dose whose
   timing isn't documented is a dot on the baseline, not a guessed curve.
   A dose's curve is as tall as its amount is against the common dose (a
   light one lower, a strong one taller), within reason. It comes down at the
   middle of the range its source gives; with Shaded range turned on
   (Settings, Features), a paler shade of its colour reaches on from there to
   the longest of it, for as long as it may still be going on.

   Each dose's dot is on its own substance's curve at the time it was taken:
   on the baseline for a first dose, up on the curve for one taken before the
   last wore off. From there a faint line goes on as the curve would have
   without it, so what that dose added is what's between the two.

   Press and slide along it (or point at it) to read any moment: a cursor
   with the time, a point on each curve, and where each dose is then.

   It runs the column's width exactly, its gridlines ending where the text
   above them does. The width is measured before the first paint and nothing
   is drawn until it is known: drawn at a guessed width first, the gridlines
   ran off the screen for a frame and the clock times were worked out for the
   wrong width, then jumped.

   Each time it appears it draws itself, at the right width from its first
   frame: a first dose's dot pops onto the baseline, its curve is drawn on
   from there left to right (DrawnCurve: eased, with a blurred streak at the
   pen while it's fast), substances one after another in the order taken, a
   later dose's dot as the pen gets to it, and the lines without each dose and
   "now" come in last, once the curves have landed. */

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
function absorbWord(stage: Stage): string {
    if (stage === 'starting') return tr('starting to be absorbed');
    if (stage === 'coming up') return tr('being absorbed');
    if (stage === 'peak') return tr('most absorbed');
    if (stage === 'wearing off') return tr('being passed');
    if (stage === 'may still be active') return tr('may still be passing');
    return tr('mostly passed');
}

/** A stage of glucose's time in the body, as blood sugar. */
function sugarWord(stage: Stage): string {
    if (stage === 'starting') return tr('blood sugar starting to rise');
    if (stage === 'coming up') return tr('blood sugar rising');
    if (stage === 'peak') return tr('blood sugar at its highest');
    if (stage === 'wearing off') return tr('blood sugar falling');
    if (stage === 'may still be active') return tr('blood sugar may still be falling');
    return tr('blood sugar mostly back down');
}

/** What a stage of this dose is called, for what's felt and in the words of what isn't. */
function stageWord(stage: Stage, { wording, course }: ChartDose): string {
    if (wording === 'absorb') return absorbWord(stage);
    if (wording === 'sugar') return sugarWord(stage);
    if (stage === 'starting') return tr('starting');
    if (stage === 'coming up') return tr('coming up');
    if (stage === 'peak') return tr('at its peak');
    if (stage === 'wearing off') return tr('wearing off');
    // A half-life says what's left in the body, not what it still does.
    if (stage === 'may still be active') return course?.fromHalfLife ? tr('may still be in the body') : tr('may still be active');
    return tr('over');
}

/** Where a dose is at time T. */
export function phaseAt(d: ChartDose, T: number): string {
    if (T < d.time) return tr('not taken yet');
    if (!d.course) return tr('taken at {0}', { 0: clock(d.time) });
    return stageWord(stageOf(d.course, (T - d.time) / MIN), d);
}

/** Where several doses of one thing are at time T, as one: at its peak
 *  if any of them is (lib/curve.ts, stackStage). */
export function stackPhaseAt(ds: ChartDose[], T: number): string {
    if (ds.length === 1) return phaseAt(ds[0], T);
    const stage = stackStage(ds, T);
    if (stage === 'none') return T < ds[0].time ? tr('not taken yet') : tr('taken at {0}', { 0: clock(ds[0].time) });
    return stageWord(stage, ds.find(d => d.course) ?? ds[0]);
}

/** Each thing taken, its doses together: where it is now, about when it will
 *  be over (`end`, where its curve lands) and the latest it can still be
 *  going on, for the lines under a chart. Only things with a timing. Past its
 *  end it's `late`, and only past its latest is it `over`. Of one with only a
 *  half-life (`inBody`) that's when the body is rid of it, days on for a
 *  medicine taken daily, and not when it stops working: its lines give no time. */
export function whereEach(doses: ChartDose[], now: number) {
    return stacks(doses)
        .map(ds => ({ d: ds[ds.length - 1], ds, end: stackEnd(ds), latest: stackLatest(ds) }))
        .filter((s): s is typeof s & { end: number; latest: number } => s.end != null)
        .map(s => ({ ...s, late: now >= s.end, over: now >= s.latest, inBody: s.ds.every(d => !d.course || d.course.fromHalfLife), phase: stackPhaseAt(s.ds, justTaken(s.ds, now)) }));
}
type Where = ReturnType<typeof whereEach>[number];

/** Those nothing says the length of: there's nothing to say they're over by. */
export const untimed = (doses: ChartDose[]) => stacks(doses).filter(ds => stackEnd(ds) == null).map(ds => ds[ds.length - 1]);

/** All of them in a line: how many may still be going, and the latest any of
 *  them can. From the start it's the time that decides when to take more, or
 *  to stop watching over someone, and it doesn't move as the night goes on. */
export function whereSummary(doses: ChartDose[], now: number): string {
    const left = whereEach(doses, now).filter(w => !w.over);
    const going = left.filter(w => !w.inBody);
    if (going.length) return tr('{0} still going, until {1} at the latest', { 0: going.length, 1: clockBy(Math.max(...going.map(w => w.latest)), now) });
    if (left.length) return tr('{0} probably still in the body', { 0: left.length });
    const unknown = untimed(doses);
    return unknown.length ? tr('{0}: no data on duration', { 0: phraseList(unknown.map(d => d.label ?? '')) }) : tr('All of it is over');
}

/** One of them as a line: "Oxycodone: wearing off, ends around 22:20". */
export function whereLine({ d, end, latest, late, over, inBody, phase }: Where, now: number): string {
    const name = d.label ?? '';
    if (over) return tr('{0} is over', { 0: name });
    if (inBody) return tr('{0}: {1}', { 0: name, 1: phase });
    if (late) return tr('{0}: {1} until {2}', { 0: name, 1: phase, 2: clockBy(latest, now) });
    return tr('{0}: {1}, ends around {2}', { 0: name, 1: phase, 2: clockBy(end, now) });
}

/** The same without its name, under the name of a dose: "wearing off, until about 22:20". */
export function whereNote({ end, latest, late, over, inBody, phase }: Where, now: number): string {
    if (over) return tr('over');
    if (inBody) return phase;
    if (late) return tr('{0} until {1}', { 0: phase, 1: clockBy(latest, now) });
    return tr('{0}, until about {1}', { 0: phase, 1: clockBy(end, now) });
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

/** Where a time and a level fall, on a plot this wide with its baseline here
 *  and its top line this high. */
function scalesOf(start: number, end: number, plotW: number, base: number, top: number) {
    const y = (lvl: number) => base - lvl * (base - TOP - 8);
    return { x: (t: number) => LEFT + ((t - start) / (end - start)) * plotW, y, yc: (lvl: number) => y(lvl / top) };
}

const pathOf = (ps: Piece[]) =>
    ps
        .map((p, k) => {
            if ('line' in p) return `${k ? 'L' : 'M'}${p.line[0][0]} ${p.line[0][1]} L${p.line[1][0]} ${p.line[1][1]}`;
            const [s, c1, c2, e] = p.cubic;
            return `${k ? '' : `M${s[0]} ${s[1]} `}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${e[0]} ${e[1]}`;
        })
        .join(' ');

/** One thing's curve with its wash and its shade. They're worked out when the
 *  doses or the chart's size change, not again with every move along it:
 *  after many drinks in a night, the reading would lag behind the finger. */
function StackCurve({ ds, start, end, plotW, base, top, withShade, fillOpacity, delay, landed, height }: { ds: ChartDose[]; start: number; end: number; plotW: number; base: number; top: number; withShade: boolean; fillOpacity: number; delay: number; landed: number; height: number }) {
    const drawn = useMemo(() => {
        const { x, yc } = scalesOf(start, end, plotW, base, top);
        const ps = stackPieces(ds, x, yc, end);
        if (!ps.length) return null;
        const d = pathOf(ps);
        // The area under the curve down to the baseline, even when it's cut off mid-curve at the right edge.
        const firstPt = 'line' in ps[0] ? ps[0].line[0] : ps[0].cubic[0];
        const last = ps[ps.length - 1];
        const lastPt = 'line' in last ? last.line[1] : last.cubic[3];
        const shade = withShade ? stackShade(ds, x, yc, end) : [];
        return {
            d,
            fillD: `${d} L${lastPt[0]} ${base} L${firstPt[0]} ${base} Z`,
            shadeD: shade.length ? `${pathOf(shade)} Z` : undefined,
            without: doseMarks(ds, x, yc, end)
                .filter(m => m.without.length)
                .map(m => ({ id: m.dose.id, d: pathOf(m.without) })),
        };
    }, [ds, start, end, plotW, base, top, withShade]);
    if (!drawn) return null;
    const { without, ...curve } = drawn;
    return (
        <g>
            {/* Under the curve: how it would have gone on without each later dose. */}
            {without.map(w => (
                <g key={w.id} className="chart-appear" style={{ animationDelay: `${landed}ms` }}>
                    <path d={w.d} fill="none" stroke={ds[0].color} strokeWidth={1.5} strokeLinejoin="round" opacity={WITHOUT} />
                </g>
            ))}
            <DrawnCurve {...curve} color={ds[0].color} fillOpacity={fillOpacity} delay={delay} height={height} />
        </g>
    );
}

/** One thing's doses, each a dot on its curve when it was taken. */
function StackDots({ ds, start, end, plotW, base, top, delay }: { ds: ChartDose[]; start: number; end: number; plotW: number; base: number; top: number; delay: number }) {
    const dots = useMemo(() => {
        const { x, yc } = scalesOf(start, end, plotW, base, top);
        const from = ds[0].time;
        const land = Math.min(end, stackEnd(ds) ?? end);
        return doseMarks(ds, x, yc, end)
            .filter(m => m.dose.time >= start && m.dose.time <= end)
            .map(m => ({
                id: m.dose.id,
                color: m.dose.color,
                cx: x(m.dose.time),
                cy: m.y,
                // About when the pen gets there.
                after: m.dose.time > from && land > from ? 60 + DRAW_MS * Math.min(1, (m.dose.time - from) / (land - from)) : 0,
            }));
    }, [ds, start, end, plotW, base, top]);
    return (
        <>
            {dots.map(d => (
                <circle key={d.id} cx={d.cx} cy={d.cy} r={4} fill="var(--bg)" stroke={d.color} strokeWidth={2} className="chart-mark" style={{ animationDelay: `${Math.round(delay + d.after)}ms` }} />
            ))}
        </>
    );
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
    // So is the shade after a curve, which makes the chart longer.
    const withShade = useFeature('shade');
    // By what the doses say: the page hands over a new list each time it's
    // drawn, and it's drawn with every letter typed into the session's notes.
    const groups = useMemo(() => stacks(doses), [JSON.stringify(doses)]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!doses.length) return null;

    // The span shown, each curve and the clock times are lib/curve.ts's, as
    // the night's picture draws them.
    const night = nightSpan(doses, now, withShade);
    const { first, start, end } = night;

    const plotW = W - LEFT - RIGHT;
    // Doses of one thing are one curve, their levels added; the curves are
    // scaled so the tallest stack fits under the top line.
    const together = together0 ? loads(doses) : [];
    const top = chartTop(doses, together0, end);
    const { x, y, yc } = scalesOf(start, end, plotW, BASE, top);

    /** A stack's curve as pieces, stopped at the chart's right edge, so a
     *  point on it can be found as well as drawn without running off-chart. */
    const pieces = (ds: ChartDose[]): Piece[] => stackPieces(ds, x, yc, end);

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
                        {groups.map(ds => (
                            <StackCurve
                                key={ds[0].id}
                                ds={ds}
                                start={start}
                                end={end}
                                plotW={plotW}
                                base={BASE}
                                top={top}
                                withShade={withShade}
                                fillOpacity={cx === null ? 0.1 : 0.07}
                                delay={(order.get(ds[0].id) ?? 0) + 60}
                                landed={landed}
                                height={H}
                            />
                        ))}
                        {/* Different drugs of one kind at work together: their sum, dashed,
                            over their own curves. */}
                        {together.map(l => {
                            const ps = pieces(l.ds);
                            if (!ps.length) return null;
                            return (
                                <path
                                    key={l.kind}
                                    d={pathOf(ps)}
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
                    {groups.map(ds => (
                        <StackDots key={ds[0].id} ds={ds} start={start} end={end} plotW={plotW} base={BASE} top={top} delay={order.get(ds[0].id) ?? 0} />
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
