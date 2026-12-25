import { Roll, RollText } from './RollText';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DurationRow } from '../lib/data';
import {
    clockAt,
    courseOf,
    dayWord,
    formatMinutes,
    formatSpan,
    latestOf,
    nowRounded,
    parseSpan,
    type Course,
} from '../lib/time';
import { ClockDial } from './ClockDial';
import { headerAction, headerActionAccent } from './PageHeader';
import { ChevronDown, Clock } from './icons';
import { useScrub, yOnPieces, type Piece } from './scrub';
import { clipPieces, stageOf } from '../lib/curve';
import { tr } from '../lib/i18n';
import { useFeature } from '../lib/features';
import type { Wording } from '../lib/wording';

/* How long, drawn as hrt.mahiro.uk draws its hormone level timeline
   (components/ResultChart.tsx there): a small title with its control on the
   right, then the plot run out a little past the column, flat gridlines across,
   the line in the chart colour sweeping in, the peak a quiet wash with dashed
   edges and its name in the corner the way the target band is, and "now" a
   dotted upright with a point where it meets the line. With Shaded range
   turned on (Settings, Features), a shade reaches on after the line to the
   longest its source gives. */

const H = 240;
const TOP = 16;
const BASE = 206;
const LEFT = 16;
const RIGHT = 16;

function toClock(m: number) {
    const h = String(Math.floor(m / 60) % 24).padStart(2, '0');
    const mm = String(Math.round(m) % 60).padStart(2, '0');
    return `${h}:${mm}`;
}

function at(start: number, add: number) {
    const c = clockAt(start, add);
    const d = dayWord(c.dayOffset);
    if (!d) return c.time;
    return tr('{time} {day}', { time: c.time, day: d });
}

function nowMinutes() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
}

/** A line with a time in it, rolled in two pieces that fold onto a second
 *  line where the row is too narrow for both: "tomorrow 02:40 to tomorrow
 *  07:40" in Chinese on a phone otherwise runs past the edge. */
function Folding({ head, tail }: { head: string; tail: string }) {
    return (
        <span className="flex flex-wrap justify-end gap-x-[0.3em]">
            <Roll text={head} />
            <Roll text={tail} />
        </span>
    );
}

/** "02:40 to 07:40", folding before the later time. */
function RangeRoll({ from, to }: { from: string; to: string }) {
    const whole = tr('{0} to {1}', { 0: '\u0000', 1: '\u0001' });
    const cut = whole.indexOf('\u0001');
    return <Folding head={whole.slice(0, cut).replace('\u0000', from).trimEnd()} tail={whole.slice(cut).replace('\u0001', to).trimStart()} />;
}

/** "02:15 tomorrow at the latest", folding between the time and the words,
 *  whichever comes first. */
function LatestRoll({ time }: { time: string }) {
    const [before, after] = tr('{0} at the latest', { 0: '\u0000' }).split('\u0000').map(w => w.trim());
    return before ? <Folding head={before} tail={`${time} ${after}`.trim()} /> : <Folding head={time} tail={after} />;
}

/** Where it is, so many minutes after taking it. */
function phaseOf(course: Course, m: number, wording: Wording): string {
    const stage = stageOf(course, m);
    if (wording === 'absorb') {
        if (stage === 'starting') return tr('Not absorbed yet');
        if (stage === 'coming up') return tr('Being absorbed');
        if (stage === 'peak') return tr('Most absorbed');
        if (stage === 'wearing off') return tr('Being passed');
        if (stage === 'may still be active') return tr('May still be passing');
        return tr('Mostly passed');
    }
    if (wording === 'sugar') {
        if (stage === 'starting') return tr('Not rising yet');
        if (stage === 'coming up') return tr('Blood sugar rising');
        if (stage === 'peak') return tr('Blood sugar highest');
        if (stage === 'wearing off') return tr('Blood sugar falling');
        if (stage === 'may still be active') return tr('Blood sugar may still be falling');
        return tr('Mostly back down');
    }
    if (stage === 'starting') return tr('Before it starts');
    if (stage === 'coming up') return wording === 'level' ? tr('Rising') : tr('Coming up');
    if (stage === 'peak') return tr('Peak');
    if (stage === 'wearing off') return tr('Wearing off');
    // A half-life says what's left in the body, not what it still does.
    if (stage === 'may still be active') return course.fromHalfLife ? tr('May still be in the body') : tr('May still be active');
    if (course.afterLatest != null && m < course.afterLatest) return tr('After-effects');
    return tr('Over');
}

function Curve({
    course,
    shaded,
    start,
    W,
    relative,
    wording,
}: {
    course: Course;
    /** How far the shade after the line runs; 0 for none. */
    shaded: number;
    start: number;
    W: number;
    relative: boolean;
    wording: Wording;
}) {
    const scrub = useScrub();
    // Long after-effects (LSD's run to two days) would squash the night into
    // a corner, so the plot shows at most half as long again after it ends and
    // lets the dashed tail run off the edge; the words give the real time.
    const tailEnd = course.afterEnd != null ? Math.min(course.afterEnd, course.over * 1.5) : null;
    const { firstEffects: a, peakStart: b, peakEnd: c, over: d } = course;
    // Where the falling line lands: at "mostly over", as in the journal, when
    // after-effects or a shade carry on from there; before a shade, a moment
    // after a peak that can last until then, so as not to drop straight down.
    // With neither, it settles onto the baseline a little later, rather than
    // stopping in mid-air at the right edge.
    const D = tailEnd != null ? d : shaded ? Math.min(shaded, Math.max(d, c + d * 0.06)) : d + Math.max((d - c) * 0.35, d * 0.06);
    const low = tailEnd != null ? 0.08 : 0;
    const end = Math.max(tailEnd ?? D, shaded) * 1.03;
    const plotW = W - LEFT - RIGHT;
    const x = (m: number) => LEFT + (m / end) * plotW;
    const y = (lvl: number) => BASE - lvl * (BASE - TOP - 10);

    // The line as pieces, so a point on it can be found as well as drawn.
    const pieces: Piece[] = [
        { line: [[x(0), y(0)], [x(a), y(0.02)]] },
        { cubic: [[x(a), y(0.02)], [x(a + (b - a) * 0.55), y(0.05)], [x(a + (b - a) * 0.6), y(1)], [x(b), y(1)]] },
        { line: [[x(b), y(1)], [x(c), y(1)]] },
        { cubic: [[x(c), y(1)], [x(c + (D - c) * 0.45), y(1)], [x(c + (D - c) * 0.5), y(low)], [x(D), y(low)]] },
    ];
    const tailPiece: Piece | null =
        tailEnd != null
            ? { cubic: [[x(d), y(0.08)], [x(d + (tailEnd - d) * 0.5), y(0.06)], [x(tailEnd - (tailEnd - d) * 0.2), y(0.01)], [LEFT + plotW, y(0.01)]] }
            : null;
    const main = [
        `M${x(0)} ${y(0)}`,
        `L${x(a)} ${y(0.02)}`,
        `C${x(a + (b - a) * 0.55)} ${y(0.05)} ${x(a + (b - a) * 0.6)} ${y(1)} ${x(b)} ${y(1)}`,
        `L${x(c)} ${y(1)}`,
        `C${x(c + (D - c) * 0.45)} ${y(1)} ${x(c + (D - c) * 0.5)} ${y(low)} ${x(D)} ${y(low)}`,
    ].join(' ');
    const tail =
        tailEnd != null
            ? `M${x(d)} ${y(0.08)} C${x(d + (tailEnd - d) * 0.5)} ${y(0.06)} ${x(tailEnd - (tailEnd - d) * 0.2)} ${y(0.01)} ${LEFT + plotW} ${y(0.01)}`
            : null;
    // Out along the fall at its latest, from the latest the peak can end, and
    // back along what's drawn there: the after-effects' tail as far as it's
    // reached, or the baseline, then the line.
    const e = course.peakLatest ?? c;
    const under = shaded && tailPiece ? clipPieces([tailPiece], x(shaded))[0] : null;
    const tailUnder = under && 'cubic' in under ? under.cubic : null;
    const foot = tailUnder ? tailUnder[3][1] : y(0);
    const shade = shaded
        ? [
              `M${x(c)} ${y(1)}`,
              `L${x(e)} ${y(1)}`,
              `C${x(e + (shaded - e) * 0.45)} ${y(1)} ${x(e + (shaded - e) * 0.5)} ${y(low)} ${x(shaded)} ${foot}`,
              tailUnder ? `C${tailUnder[2].join(' ')} ${tailUnder[1].join(' ')} ${tailUnder[0].join(' ')}` : `L${x(D)} ${y(low)}`,
              `C${x(c + (D - c) * 0.5)} ${y(low)} ${x(c + (D - c) * 0.45)} ${y(1)} ${x(c)} ${y(1)}`,
              'Z',
          ].join(' ')
        : null;
    const yAt = (px: number) => yOnPieces(tailPiece ? [...pieces, tailPiece] : pieces, px) ?? y(tailPiece ? 0.01 : 0);

    // About one label per 64px: whole hours on the clock, or minutes from
    // taking it for something that's over within the hour. A course that
    // runs for days (an estradiol depot's week and more) is marked at
    // midnights by the day, as the rows below say it, since every label
    // would otherwise read 00:00; day words are wider, so they get 76px. A
    // course of a day or two also gets noons, which keep the clock.
    const days = !relative && end > 1440 * 1.5;
    const room = Math.max(2, Math.floor(plotW / (days ? 76 : 64)));
    const steps = relative
        ? [0.5, 1, 2, 5, 10, 15, 30, 60]
        : days
          ? [720, 1440, 2880, 4320, 5760, 7 * 1440, 14 * 1440, 28 * 1440]
          : [60, 120, 180, 240, 360, 720, 1440];
    const every = steps.find(m => end / m <= room) ?? steps[steps.length - 1];
    const ticks: number[] = [];
    const first = relative ? every : Math.ceil(start / every) * every - start;
    for (let t = first; t <= end; t += every) ticks.push(t);
    const label = (t: number) =>
        relative
            ? t < 1
                ? tr('{0} s', { 0: Math.round(t * 60) })
                : tr('{0} min', { 0: t })
            : days && (start + t) % 1440 === 0
              ? dayWord((start + t) / 1440)
              : toClock((((start + t) % 1440) + 1440) % 1440);

    // Where "now" falls, if the night drawn includes it.
    let nowAt: number | null = null;
    if (!relative) {
        const since = (((nowMinutes() - start) % 1440) + 1440) % 1440;
        if (since > 0.5 && since < end) nowAt = since;
    }

    // The moment under the cursor.
    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    const m = cx === null ? null : ((cx - LEFT) / plotW) * end;
    const onRight = cx !== null && cx < W / 2;
    const when =
        m === null
            ? ''
            : relative
              ? m < 1
                  ? tr('{0} s in', { 0: Math.round(m * 60) })
                  : tr('{0} min in', { 0: Math.round(m) })
              : at(start, m);

    const grid = [0, 0.5, 1].map(l => y(l));

    // The readout sits beside the moment, at the top or at the foot and to
    // whichever side, wherever it hides least of the line (none, mostly),
    // so it never sits on the peak it's describing. Near the middle it
    // starts on the roomier side, as before.
    const readout = useRef<HTMLDivElement>(null);
    const [box, setBox] = useState({ w: 170, h: 52 });
    useLayoutEffect(() => {
        const el = readout.current;
        if (!el) return;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (Math.abs(w - box.w) > 1 || Math.abs(h - box.h) > 1) setBox({ w, h });
    });
    let place = { top: 4, right: onRight };
    if (cx !== null) {
        const hidden = (top: number, right: boolean) => {
            const x0 = right ? cx + 10 : cx - 10 - box.w;
            if (x0 < 0 || x0 + box.w > W) return Infinity;
            let n = 0;
            for (let px = Math.max(LEFT, x0); px <= Math.min(LEFT + plotW, x0 + box.w); px += 2) {
                const py = yAt(px);
                if (py > top - 3 && py < top + box.h + 3) n++;
            }
            return n;
        };
        let best = Infinity;
        for (const right of [onRight, !onRight])
            for (const top of [4, BASE - 4 - box.h]) {
                const n = hidden(top, right);
                if (n < best) {
                    best = n;
                    place = { top, right };
                }
            }
    }

    // Where neither side has room, as in Chinese on a narrow phone with the
    // moment near the middle, it is kept inside the chart instead of running
    // past its edge.
    const readoutLeft = cx === null ? 0 : Math.max(0, Math.min(W - box.w, place.right ? cx + 10 : cx - 10 - box.w));

    return (
        <div className="relative cursor-crosshair" style={{ touchAction: 'pan-y' }} {...scrub.handlers}>
            <svg
                width={W}
                height={H}
                className="block tabular-nums select-none"
                role="img"
                aria-label={
                    wording === 'absorb'
                        ? tr('How much has been absorbed over time; press and slide along it to read any moment')
                        : wording === 'sugar'
                          ? tr('How blood sugar rises and falls over time; press and slide along it to read any moment')
                        : wording === 'level'
                          ? tr('How much is in the body over time; press and slide along it to read any moment')
                          : tr('How strong it feels over time; press and slide along it to read any moment')
                }
            >
                {grid.map((gy, i) => (
                    <line key={i} x1={LEFT} x2={LEFT + plotW} y1={gy} y2={gy} className="tl-grid" />
                ))}
                {/* The peak, as hrt marks its target band: a quiet wash, dashed edges, its name inside. */}
                <g className="chart-appear" style={{ animationDelay: '120ms' }}>
                    <rect x={x(b)} y={TOP} width={Math.max(x(c) - x(b), 1)} height={BASE - TOP} className="tl-peak" />
                    <line x1={x(b)} x2={x(b)} y1={TOP} y2={BASE} className="tl-peak-edge" />
                    <line x1={x(c)} x2={x(c)} y1={TOP} y2={BASE} className="tl-peak-edge" />
                    <text x={x(b) + 6} y={TOP + 14} className="tl-peak-label">
                        {wording === 'absorb' ? tr('Most absorbed') : wording === 'sugar' ? tr('Highest') : tr('Peak')}
                    </text>
                </g>
                {ticks
                    .filter(t => x(t) > LEFT + 14 && x(t) < LEFT + plotW - 14)
                    .map(t => (
                        <text key={t} x={x(t)} y={H - 10} className="tl-axis" textAnchor="middle">
                            {label(t)}
                        </text>
                    ))}
                {shade && <path d={shade} className="tl-late chart-appear" style={{ animationDelay: '240ms' }} />}
                <path d={main} className="tl-line chart-sweep" pathLength={1} />
                {tail && <path d={tail} className="tl-tail" />}
                <circle cx={x(0)} cy={y(0)} r="4" className="tl-dose" />
                {nowAt != null && cx === null && (
                    <g className="chart-appear" style={{ animationDelay: '300ms' }}>
                        <line x1={x(nowAt)} x2={x(nowAt)} y1={TOP} y2={BASE} className="tl-now" />
                        <circle cx={x(nowAt)} cy={yAt(x(nowAt))} r="4.5" className="tl-now-dot" />
                    </g>
                )}
                {cx !== null && (
                    <g>
                        <line x1={cx} x2={cx} y1={TOP} y2={BASE} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
                        <circle cx={cx} cy={yAt(cx)} r="5" className="tl-now-dot" />
                    </g>
                )}
            </svg>
            {m !== null && (
                <div
                    ref={readout}
                    className="chart-readout pointer-events-none absolute"
                    style={{ top: place.top, left: readoutLeft }}
                    aria-live="polite"
                >
                    <p className="font-medium text-[var(--text)]">
                        <RollText text={phaseOf(course, m, wording)} />
                    </p>
                    <p className="tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                        <Roll
                            text={
                                relative
                                    ? when
                                    : wording === 'absorb'
                                      ? tr('{0}, {1} after drinking', { 0: when, 1: formatMinutes(Math.max(1, m)) })
                                      : tr('{0}, {1} after', { 0: when, 1: formatMinutes(Math.max(1, m)) })
                            }
                        />
                    </p>
                </div>
            )}
        </div>
    );
}

/** How long: the night drawn out on the clock, from the time it's taken.
 *  `wording` (lib/wording.ts) is how its rows speak: 'level' for a medicine
 *  taken on a schedule (how much is in the body, and a footnote of the next
 *  dose), 'absorb' for water (taken up and passed again, and a footnote of
 *  how much the kidneys can pass), 'sugar' for glucose and sugar (blood sugar rising
 *  and falling, and a footnote of treating a low). */
export function Timeline({ row, wording = 'feel' }: { row: DurationRow; wording?: Wording }) {
    const level = wording === 'level';
    const absorb = wording === 'absorb';
    const sugar = wording === 'sugar';
    const [start, setStart] = useState(nowRounded);
    const [dialOpen, setDialOpen] = useState(false);
    // A course with a guessed peak draws a session's curve, but isn't
    // stated here as times: the timings the data does give are listed instead.
    const drawn = useMemo(() => courseOf(row), [row]);
    const course = drawn && !drawn.guessed ? drawn : null;
    // Drawn at its real width, so the clock labels stay 13px on any screen.
    const box = useRef<HTMLDivElement>(null);
    const [W, setW] = useState(640);
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
        ro.observe(el);
        return () => ro.disconnect();
    }, [drawn]);
    const total = parseSpan(row.total);
    const span = (x: NonNullable<ReturnType<typeof parseSpan>>) => formatSpan(x);
    const title = <h2 className="text-sm font-medium text-[var(--text)] truncate">{tr('Duration')}</h2>;

    // How far the shade after the line runs, once it's turned on: to the
    // longest its source gives. None where nothing longer is given, or only a
    // half-life is, which isn't how long it's felt.
    const withShade = useFeature('shade');
    const shaded = withShade && drawn && !drawn.fromHalfLife && latestOf(drawn) > drawn.over ? latestOf(drawn) : 0;
    const paler = shaded > 0 && (
        <p className="footnote">{tr('The paler part after the curve runs to the longest its source gives, {0}.', { 0: formatMinutes(shaded) })}</p>
    );

    // A guessed shape is still drawn, said to be an estimate, with the
    // timings the source does give listed under it rather than clock times.
    const estimate = drawn?.guessed ? (
        <div className="mb-3">
            <div ref={box} className="-mx-4 md:-mx-6">
                <Curve course={drawn} shaded={shaded} start={drawn.over < 60 ? 0 : start} W={W} relative={drawn.over < 60} wording={drawn.fromHalfLife ? 'level' : wording} />
            </div>
            <p className="footnote !mt-1">
                {drawn.fromHalfLife
                    ? tr('Estimated: the level in the body, worked out from the half-life, not how long it’s felt.')
                    : tr('Estimated: no source says when it peaks, so the shape is worked out from the times below.')}
            </p>
            {paler}
        </div>
    ) : null;

    // Windows timed from the dose with no peak to draw are listed as windows.
    if (!course && row.elapsed) return <ElapsedTimeline row={row} before={estimate} />;
    // Only a half-life: said as that, not as how long it's felt.
    if (!course && row.halfLife) {
        const tmax = parseSpan(row.peak);
        return (
            <div>
                <div className="sticky-title flex items-center justify-between gap-3 mb-1">{title}</div>
                {estimate}
                <div className="settings-section">
                    {tmax && (
                        <div className="fact-row">
                            <span>{tr('Highest level after')}</span>
                            <span className="tabular">{span(tmax)}</span>
                        </div>
                    )}
                    <div className="fact-row">
                        <span>{tr('Half-life')}</span>
                        <span className="tabular">{span(parseSpan(row.halfLife)!)}</span>
                    </div>
                </div>

            </div>
        );
    }
    if (!course) {
        const rows = (
            [
                [tr('First effects after'), row.onset],
                [tr('Coming up for'), row.comeup],
                [tr('Peak lasts'), row.peak],
                [tr('Wears off over'), row.offset],
                [tr('After-effects'), row.afterEffects],
                [tr('In total'), row.total],
            ] as const
        ).filter(([, v]) => parseSpan(v));
        return (
            <div>
                <div className="sticky-title flex items-center justify-between gap-3 mb-1">{title}</div>
                {estimate}
                {rows.length ? (
                    <div className="settings-section">
                        {rows.map(([k, v]) => (
                            <div className="fact-row" key={k}>
                                <span>{k}</span>
                                <span className="tabular">{span(parseSpan(v)!)}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="text-sm text-[var(--text-muted)]">
                        {tr('No reliable timing is documented.')}
                    </p>
                )}
            </div>
        );
    }

    const s = course.spans;
    const isNow = start === nowRounded();
    const relative = course.over < 60;
    const over = at(start, course.over);
    const latest = at(start, latestOf(course));

    return (
        <div>
            <div className="sticky-title flex items-center justify-between gap-3 mb-1">
                {title}
                {!relative && (
                    <button
                        type="button"
                        className={`${dialOpen ? headerActionAccent : headerAction} -me-2.5 tabular-nums`}
                        aria-expanded={dialOpen}
                        onClick={() => setDialOpen(o => !o)}
                    >
                        <Clock size={16} />
                        <Roll text={absorb ? tr('Drunk at {0}', { 0: toClock(start) }) : tr('Taken at {0}', { 0: toClock(start) })} />
                        <ChevronDown size={15} className={`chev ${dialOpen ? 'rotate-180' : ''}`} />
                    </button>
                )}
            </div>

            {!relative && (
                <div className="disclosure" data-open={dialOpen} {...(dialOpen ? {} : { inert: '' })}>
                    <div className="disclosure-inner">
                        <div className="pt-3 pb-2">
                            <ClockDial
                                start={start}
                                onChange={setStart}
                                onNow={() => setStart(nowRounded())}
                                isNow={isNow}
                                course={course}
                            />
                        </div>
                    </div>
                </div>
            )}

            <div ref={box} className="-mx-4 md:-mx-6">
                <Curve course={course} shaded={shaded} start={relative ? 0 : start} W={W} relative={relative} wording={wording} />
            </div>

            {relative ? (
                <div className="settings-section mt-2">
                    <div className="fact-row">
                        <span>{tr('Onset')}</span>
                        <span className="tabular">
                            {s.onset ? tr('after {0}', { 0: span(s.onset) }) : tr('at once')}
                        </span>
                    </div>
                    {s.peak && (
                        <div className="fact-row">
                            <span>{tr('Peak duration')}</span>
                            <span className="tabular">{span(s.peak)}</span>
                        </div>
                    )}
                    <div className="fact-row">
                        <span>{tr('Total duration')}</span>
                        <span className="tabular">{total ? span(total) : formatMinutes(course.over)}</span>
                    </div>
                    {s.afterEffects && (
                        <div className="fact-row">
                            <span>{tr('After-effects')}</span>
                            <span className="tabular">
                                {tr('{0} more', { 0: span(s.afterEffects) })}
                            </span>
                        </div>
                    )}
                </div>
            ) : (
                <div className="settings-section mt-2">
                    <div className="fact-row">
                        <span>{absorb ? tr('Starts to be absorbed') : sugar ? tr('Blood sugar starts to rise') : level ? tr('Starts acting') : tr('Onset')}</span>
                        <span className="tabular">
                            <Roll text={tr('around {0}', { 0: at(start, course.firstEffects) })} />
                            {s.onset && (
                                <span className="fact-sub">{tr('after {0}', { 0: span(s.onset) })}</span>
                            )}
                        </span>
                    </div>
                    <div className="fact-row">
                        <span>{absorb ? tr('Absorbed most') : sugar ? tr('Blood sugar highest') : level ? tr('Highest level') : tr('Strongest')}</span>
                        <span className="tabular">
                            <RangeRoll from={at(start, course.peakStart)} to={at(start, course.peakEnd)} />
                            {s.peak && <span className="fact-sub">{tr('for {0}', { 0: span(s.peak) })}</span>}
                        </span>
                    </div>
                    <div className="fact-row">
                        <span>{absorb ? tr('Mostly passed by') : sugar ? tr('Mostly back down by') : level ? tr('Mostly worn off by') : tr('Mostly over by')}</span>
                        <span className="tabular">
                            <Roll text={over} />
                            {latest !== over && (
                                <span className="fact-sub">
                                    <LatestRoll time={latest} />
                                </span>
                            )}
                            {total && <span className="fact-sub">{tr('{0} in all', { 0: span(total) })}</span>}
                        </span>
                    </div>
                    {course.afterLatest != null && course.afterLatest > latestOf(course) && s.afterEffects && (
                        <div className="fact-row">
                            <span>{tr('After-effects can last until')}</span>
                            <span className="tabular">
                                <Roll text={at(start, course.afterLatest)} />
                                <span className="fact-sub">
                                    {tr('{0} more', { 0: span(s.afterEffects) })}
                                </span>
                            </span>
                        </div>
                    )}
                </div>
            )}
            {paler}
            <p className="footnote">
                {relative && latestOf(course) < 60
                    ? tr('It wears off within minutes, which makes it easy to keep redosing. Repeated doses add up, even though each one fades quickly.')
                    : absorb
                      ? tr('Times use the middle of each range: about {0} from start to finish. It may be faster or slower for you. Healthy kidneys pass about 0.8 to 1 litre an hour at most: drink more than that, hour after hour, and it builds up.', { 0: formatMinutes(course.over) })
                      : sugar
                      ? tr('Times use the middle of each range: about {0} from start to finish, in someone without diabetes. With diabetes it rises higher and falls more slowly. For a low, take 15 to 20 g and check again after 15 minutes.', { 0: formatMinutes(course.over) })
                      : level
                      ? tr('Times use the middle of each range: about {0} from start to finish. It may be faster or slower for you. Take the next dose at the interval you were given: taken early, doses add up.', { 0: formatMinutes(course.over) })
                      : tr('Times use the middle of each range: about {0} from start to finish. It may be faster or slower for you. Redosing before the peak is a common way to take too much.', { 0: formatMinutes(course.over) })}
            </p>
        </div>
    );
}

/** Uncombined time windows measured from exposure. Some references supply
 *  these windows rather than lengths of successive phases. */
export function ElapsedTimeline({ row, before }: { row: Omit<DurationRow, 'roa'>; before?: ReactNode }) {
    const windows = [
        [tr('First effects'), parseSpan(row.onset)],
        [tr('Peak window'), parseSpan(row.peak)],
        [tr('Effects fading'), parseSpan(row.offset)],
        [tr('Residual effects window'), parseSpan(row.afterEffects)],
        [tr('Reported total'), parseSpan(row.total)],
    ] as const;
    const end = Math.max(1, ...windows.map(([, span]) => span?.max ?? 0));

    return (
        <div>
            <h2 className="sticky-title text-sm font-medium">{tr('Duration')}</h2>
            {before && <div className="mt-2">{before}</div>}
            <div className="settings-section mt-2">
                {windows.map(([label, span]) => span && (
                    <div className="py-2" key={label}>
                        <div className="flex justify-between gap-3 text-sm">
                            <span>{label}</span>
                            <span className="tabular">{formatSpan(span)}</span>
                        </div>
                        <div aria-hidden="true" className="relative mt-2 h-1.5 rounded-full bg-[var(--border)]">
                            <div
                                className="absolute inset-y-0 min-w-1 rounded-full bg-[var(--accent-ink)]"
                                style={{ insetInlineStart: `min(${100 * span.min / end}%, calc(100% - 4px))`, width: `${100 * (span.max - span.min) / end}%` }}
                            />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
