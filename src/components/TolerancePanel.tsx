import { useId, useMemo, useState } from 'react';
import type { IndexEntry } from '../lib/data';
import { useJournal } from '../lib/journal';
import { useDetails } from '../lib/useIndex';
import { dataText, dateLocale, phraseList, tr } from '../lib/i18n';
import { ASSUMED_BUILD, dayNo, levelAt, runOf, seriesOf, untilLevel, type Step, type Tol } from '../lib/tolerance';
import { toleranceRows } from './ToleranceChart';
import { HrtChart } from './HrtChart';
import LevelRail from './LevelRail';
import { ChevronDown } from './icons';
import { Odometer } from './Odometer';
import { Roll, RollText } from './RollText';
import { useSpring } from '../lib/spring';

/* The journal's Tolerance tab: for one active ingredient at a time, how
   tolerant the doses so far are estimated to have left you (lib/tolerance.ts),
   laid out as the HRT tab lays out a hormone level. The number now on a
   scale whose upper half is "above half"; the level over the last weeks and
   how it fades from here if nothing more is taken; the days it passes half
   and is gone; the days it was used, as a calendar; and what the data
   itself says about building and fading. */

const DAY = 86_400_000;
const muted = 'text-[var(--text-muted)]';
const on = 'text-[var(--text)]';
const RANGES = [
    { id: '7', label: '7 d' },
    { id: '30', label: '30 d' },
    { id: '90', label: '90 d' },
] as const;
const WEEKS = 12;
const AHEAD = 2;

/* The scale's four quarters, in the dose ruler's colours: little, some,
   above half, near full. The classes are written out for Tailwind to find. */
export const ZONES = [
    { from: 0, color: 'var(--tier-light)', tone: 'text-[var(--tier-light)]' },
    { from: 25, color: 'var(--tier-common)', tone: 'text-[var(--tier-common)]' },
    { from: 50, color: 'var(--tier-strong)', tone: 'text-[var(--tier-strong)]' },
    { from: 75, color: 'var(--tier-heavy)', tone: 'text-[var(--tier-heavy)]' },
];
export const zoneOf = (pct: number) => [...ZONES].reverse().find(z => pct >= z.from) ?? ZONES[0];

const dayText = (t: number, now: number) =>
    new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The level day by day as a calendar: a column a week, Monday at the top,
 *  ten weeks back and two ahead. Each day is a square in the colour of the
 *  level it ended on, stronger the higher; a day it was used has a hole in
 *  it; the days ahead, as they would be with nothing more taken, are small. */
function LevelCalendar({ steps, tol, times, now }: { steps: Step[]; tol: Tol; times: number[]; now: number }) {
    const used = new Set(times.map(dayNo));
    const today = dayNo(now);
    const weekday = (new Date(now).getDay() + 6) % 7;
    const first = today - weekday - (WEEKS - 1 - AHEAD) * 7;
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const startOf = (d: number) => midnight.getTime() + (d - today) * DAY;
    return (
        <div dir="ltr" className="grid max-w-[38rem] gap-1" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }} role="img" aria-label={tr('Estimated tolerance day by day, ten weeks back and two ahead')}>
            {Array.from({ length: WEEKS }, (_, w) => {
                const monday = new Date(startOf(first + w * 7) + DAY / 2);
                const sunday = new Date(startOf(first + w * 7 + 6) + DAY / 2);
                // The week a month begins in says so.
                const month = w === 0 || sunday.getDate() <= 7 ? (sunday.getDate() <= 7 ? sunday : monday).toLocaleDateString(dateLocale(), { month: 'short' }) : '';
                return (
                    <div key={w} className="flex flex-col gap-1">
                        <span className={`h-4 whitespace-nowrap text-xs leading-none ${muted}`}>{month}</span>
                        {Array.from({ length: 7 }, (_, i) => {
                            const d = first + w * 7 + i;
                            // Where the day ended, or stands now.
                            const level = levelAt(steps, tol, d === today ? now : startOf(d + 1) - 1);
                            const ahead = d > today;
                            return (
                                <span key={i} className={`relative flex aspect-square items-center justify-center rounded-[3px] ${d === today ? 'outline outline-1 outline-offset-1 outline-[var(--text)]' : ''}`}>
                                    <span
                                        className={`cal-cell rounded-[3px] ${ahead ? 'h-1/2 w-1/2' : 'h-full w-full'}`}
                                        style={level > 0 ? { backgroundColor: zoneOf(level * 100).color, opacity: 0.35 + 0.65 * level } : { backgroundColor: 'var(--surface-muted)', opacity: 1 }}
                                    />
                                    <span className="cal-cell absolute h-[22%] w-[22%] rounded-full bg-[var(--bg)]" style={{ opacity: used.has(d) ? 1 : 0 }} />
                                </span>
                            );
                        })}
                    </div>
                );
            })}
        </div>
    );
}

/** The way back to normal as a line of time from now: each stretch in the
 *  colour of the level it passes through, the day it is down to half marked
 *  on it and the day it is gone at its end. */
function Recovery({ level, tol, from, now }: { level: number; tol: Tol; from: number; now: number }) {
    const total = untilLevel(level, 0, tol);
    const at = (target: number) => (untilLevel(level, target, tol) / total) * 100;
    // Each zone the level is in or above, from where it is entered to where it is left.
    const stops = ZONES.filter(z => level * 100 > z.from)
        .reverse()
        .flatMap((z, i, all) => {
            const a = i === 0 ? 0 : at(all[i - 1].from / 100);
            const b = at(z.from / 100);
            return [`${z.color} ${a.toFixed(2)}%`, `${z.color} ${b.toFixed(2)}%`];
        });
    const half = level > 0.5 ? at(0.5) : null;
    const daysTo = (target: number) => Math.max(1, Math.ceil((from + untilLevel(level, target, tol) - now) / DAY));
    const inDays = (n: number) => (n === 1 ? tr('in 1 day') : tr('in {0} days', { 0: n }));
    const mark = (pos: number, name: string, when: string, align: 'start' | 'mid' | 'end') => (
        <span
            className={`absolute top-0 flex flex-col whitespace-nowrap ${align === 'end' ? 'items-end' : align === 'mid' ? 'items-center' : 'items-start'}`}
            style={align === 'end' ? { right: 0 } : { left: `${pos}%`, transform: align === 'mid' ? 'translateX(-50%)' : undefined }}
        >
            <Roll className={`text-sm tabular-nums ${on}`} text={when} />
            <RollText className={`text-xs ${muted}`} text={name} />
        </span>
    );
    return (
        <div dir="ltr">
            <div className="relative h-2.5">
                <div className="absolute inset-0 rounded-full" style={{ background: `linear-gradient(to right, ${stops.join(', ')})` }} />
                {half !== null && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-[var(--bg)]" style={{ left: `${half}%` }} />}
            </div>
            <div className="relative mt-2.5 h-10">
                {half !== null && half > 22 && half < 70 ? mark(half, tr('Down to half'), inDays(daysTo(0.5)), 'mid') : mark(0, half !== null ? tr('Down to half') : tr('Now'), half !== null ? inDays(daysTo(0.5)) : `${Math.round(level * 100)}%`, 'start')}
                {mark(100, tr('Back to normal'), inDays(daysTo(0)), 'end')}
            </div>
        </div>
    );
}

export function TolerancePanel({
    byId,
    now,
    names,
    since,
}: {
    byId: Map<string, IndexEntry>;
    now: number;
    names: (substance: string) => string;
    /** "3 h", "5 days". */
    since: (t: number, now: number) => string;
}) {
    const { data } = useJournal();
    const [range, setRange] = useState<(typeof RANGES)[number]['id']>('30');
    const [picked, setPicked] = useState<string | null>(null);
    const [what, setWhat] = useState(false);
    const whatId = useId();
    // Far enough back for the slowest to have faded (2.5 months) before the
    // chart's first day.
    const doses = useMemo(() => data.ingestions.filter(i => i.time <= now && i.time >= now - 200 * DAY), [data.ingestions, now]);
    const ids = useMemo(() => [...new Set(doses.map(i => i.substance).filter(s => byId.has(s)))], [doses, byId]);
    const details = useDetails(ids);

    const { rows: all, unknown } = useMemo(() => toleranceRows(doses, details, now), [doses, details, now]);
    const rows = useMemo(
        () =>
            all
                .map(r => ({ ...r, level: levelAt(r.steps, r.tol, now), last: r.times[r.times.length - 1] }))
                .filter(r => r.level > 0 || r.last >= now - 90 * DAY)
                .sort((a, b) => b.level - a.level || b.last - a.last),
        [all, now],
    );
    const r = rows.find(x => x.id === picked) ?? rows[0];
    // Worked out over the longest range, so switching ranges only moves the
    // chart's window over the same line, and switching substances bends one
    // line into the other point for point.
    const longest = Math.max(...RANGES.map(o => Number(o.id)));
    const past = useMemo(() => (r ? seriesOf(r.steps, r.tol, now - longest * DAY, now, 480) : []), [r, now, longest]);
    const ahead = useMemo(() => (r ? seriesOf(r.steps, r.tol, now, now + Math.max(7, longest / 3) * DAY, 180) : []), [r, now, longest]);
    // Another substance picked: the number counts, the reading slides along
    // the scale and the way back stretches or shrinks to it, all on the
    // chart's spring.
    const level = useSpring(r?.level ?? 0);

    if (!r)
        return (
            <p className={`text-sm ${muted}`}>
                {unknown.length ? tr('No tolerance is documented for {0}.', { 0: phraseList(unknown.map(names)) }) : tr('Nothing logged in this period.')}
            </p>
        );

    const pct = Math.round(level * 100);
    const lastStep = r.steps[r.steps.length - 1];
    const goneOn = lastStep.t + untilLevel(lastStep.level, 0, r.tol);
    // Days in a row up to today, or up to yesterday while today has none yet.
    const run = Math.max(runOf(r.times, now), runOf(r.times, now - DAY));
    const days = Number(range);
    const from = now - days * DAY;
    const to = now + Math.max(7, days / 3) * DAY;
    const usedDays = new Set(r.times.filter(t => t >= now - 30 * DAY).map(dayNo)).size;
    const status = level > 0.5 ? tr('Above half') : level >= 0.005 ? tr('Some left') : tr('Back to normal');

    const t = details[r.id]?.tolerance ?? r.sources.map(x => details[x]?.tolerance).find(Boolean);
    const stage = (label: string) => t?.milestones?.find(m => m.label === label)?.value;
    const after = (v: string) => (/\d/.test(v) ? tr('After about {0}', { 0: dataText(v) }) : cap(dataText(v)));
    const buildText = stage('Full tolerance') ?? t?.buildUp;
    const halfText = stage('Half tolerance');
    const resetText = stage('Baseline') ?? t?.reset;
    const cross = (t?.crossTolerances ?? []).flatMap(c => c.items);

    const facts: [string, string][] = [
        ...(r.level > 0 ? [] : [[tr('Back to normal'), tr('since {0}', { 0: dayText(goneOn, now) })] as [string, string]]),
        [tr('Last taken'), tr('{0} ago', { 0: since(r.last, now) })],
        [tr('Last 30 days'), usedDays === 1 ? tr('1 day') : tr('{0} days', { 0: usedDays })],
        ...(r.sources.length > 1 || r.sources[0] !== r.id ? [[tr('Source'), phraseList(r.sources.map(names))] as [string, string]] : []),
    ];

    return (
        <div className="@container">
            {/* From 46rem across, two columns: the ingredients on the left as
                the way to choose one, and the chosen one's detail on the
                right, so neither the bars nor the scale stretch across the
                whole page. Narrower, the list sits above the detail as it
                always has. The list's bars carry no number: the chosen one's
                is the large one in the detail, and each bar says its own to
                a screen reader. */}
            <div className="@min-[46rem]:grid @min-[46rem]:grid-cols-[13rem_minmax(0,1fr)] @min-[46rem]:items-start @min-[46rem]:gap-10">
                {/* Every ingredient's level side by side, and the way to choose one. */}
                <div className={`mb-8 flex-col @min-[46rem]:mb-0 @min-[46rem]:gap-1 ${rows.length > 1 ? 'flex' : 'hidden @min-[46rem]:flex'}`} role="tablist" aria-label={tr('Substance')}>
                    {rows.map(x => {
                        const sel = x.id === r.id;
                        const xPct = Math.round(x.level * 100);
                        return (
                            <button
                                key={x.id}
                                type="button"
                                role="tab"
                                aria-selected={sel}
                                aria-label={`${names(x.id)} ${xPct}%`}
                                onClick={() => setPicked(x.id)}
                                className={`tap-target flex items-center gap-3 py-2 text-start transition-colors duration-300 @min-[46rem]:flex-col @min-[46rem]:items-stretch @min-[46rem]:gap-2.5 @min-[46rem]:rounded-[14px] @min-[46rem]:px-3.5 @min-[46rem]:py-3 ${sel ? '@min-[46rem]:bg-[var(--surface-muted)]' : '@min-[46rem]:hover:bg-[var(--surface-hover)]'}`}
                            >
                                <span className={`w-20 shrink-0 truncate text-sm transition-colors duration-500 @min-[46rem]:w-auto ${sel ? `font-medium ${on}` : muted}`}>{names(x.id)}</span>
                                <span className={`relative h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-muted)] @min-[46rem]:flex-none ${sel ? '@min-[46rem]:bg-[var(--bg)]' : ''}`}>
                                    <span className="absolute inset-y-0 start-0 rounded-full transition-opacity duration-500" style={{ width: `${xPct}%`, background: zoneOf(x.level * 100).color, opacity: sel ? 1 : 0.5 }} />
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="min-w-0">
                    <section className="mb-8">
                        <p className={`text-sm ${muted}`}>{tr('Estimated tolerance')}</p>
                        <div className="mt-3 flex items-baseline gap-2">
                            <span className={`text-[44px] leading-none font-light tracking-tight tabular-nums ${on}`}>
                                <Odometer value={Math.round(r.level * 100)} decimals={0} places={String(Math.round(r.level * 100)).length} bounce />
                            </span>
                            <span className={`text-sm ${muted}`}>%</span>
                            {run > 0 && (
                                <span className={`ms-5 whitespace-nowrap text-sm tabular-nums ${muted}`}>
                                    {tr('Streak')} <Roll className={on} text={run === 1 ? tr('1 day') : tr('{0} days', { 0: run })} />
                                </span>
                            )}
                        </div>
                        <div className="mt-7">
                            <LevelRail linear value={level * 100} band={{ low: 50, high: 100 }} domain={[0, 100]} label={status} tone={zoneOf(pct).tone} zones={ZONES} />
                        </div>
                        <button
                            type="button"
                            className={`mt-3 inline-flex h-8 items-center gap-1 -ms-2.5 px-2.5 text-xs font-medium rounded-full ${muted} hover:bg-[var(--surface-hover)]`}
                            aria-expanded={what}
                            aria-controls={whatId}
                            onClick={() => setWhat(o => !o)}
                        >
                            {tr('What tolerance means')}
                            <ChevronDown size={14} className={`chev ${what ? 'rotate-180' : ''}`} />
                        </button>
                        <div className="disclosure" data-open={what} id={whatId} {...(what ? {} : { inert: '' })}>
                            <div className="disclosure-inner">
                                <ul className={`pt-1 pb-1 space-y-2 text-sm leading-relaxed ${on}`}>
                                    <li>{tr('Tolerance is a reduced response to the same dose after repeated or continued exposure to a substance, so that a higher dose is needed for the original effect. It arises from pharmacodynamic adaptation, such as receptor downregulation and desensitisation, and from pharmacokinetic adaptation, such as induction of metabolising enzymes.')}</li>
                                    <li>{tr('The higher the tolerance, the weaker the effect of a given dose and the larger the dose needed for the original effect. The lower the tolerance, the more sensitive the body is to the substance and the closer the effect of a given dose is to that of first use.')}</li>
                                    <li>{tr('Tolerance does not develop at the same rate for every effect. Tolerance to the subjective effects may not be matched by tolerance to the toxic ones, so raising the dose narrows the margin of safety.')}</li>
                                    <li>{tr('Tolerance recedes with abstinence, after which the previous dose can cause an overdose.')}</li>
                                    <li>{tr('The percentage here is an estimate derived from published data, where 0% denotes no tolerance and 100% full tolerance. It is not an individual measurement.')}</li>
                                </ul>
                            </div>
                        </div>
                    </section>

                    <section className="mb-9 border-t-(length:--hairline) border-[var(--border)] pt-6">
                        <div className="flex items-center justify-between gap-3">
                            <h2 className={`text-base font-medium ${on}`}>{tr('Tolerance (predicted)')}</h2>
                            <div role="group" aria-label={tr('How far back')} className="inline-flex shrink-0 gap-0.5">
                                {RANGES.map(o => (
                                    <button
                                        key={o.id}
                                        type="button"
                                        aria-pressed={o.id === range}
                                        onClick={() => setRange(o.id)}
                                        className={`h-7 rounded-full px-3 text-xs font-medium tabular-nums transition-colors ${o.id === range ? 'bg-[var(--surface-muted)] text-[var(--text)]' : muted}`}
                                    >
                                        {o.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="mt-3">
                            <HrtChart
                                glide
                                morph
                                past={past}
                                ahead={ahead}
                                labs={[]}
                                band={{ low: 50, high: 100 }}
                                unit="%"
                                decimals={0}
                                now={now}
                                from={from}
                                to={to}
                                max={100}
                                zones={ZONES}
                                aheadNote={tr('if nothing more is taken')}
                                label={tr('Estimated tolerance over time; press and slide along it to read it')}
                            />
                        </div>
                    </section>

                    {r.level > 0 && (
                        <section className="mb-9">
                            <h2 className={`mb-4 text-base font-medium ${on}`}>{tr('Recovery')}</h2>
                            <Recovery level={Math.max(0.005, level)} tol={r.tol} from={now} now={now} />
                        </section>
                    )}

                    <section className="mb-9 border-t-(length:--hairline) border-[var(--border)]">
                        {facts.map(([k, v]) => (
                            <div key={k} className="flex items-center justify-between gap-4 border-b-(length:--hairline) border-[var(--border)] py-4">
                                <span className={`text-sm ${on}`}>{k}</span>
                                <Roll className={`text-end text-sm tabular-nums ${muted}`} text={v} />
                            </div>
                        ))}
                    </section>

                    <section className="mb-9">
                        <h2 className={`mb-4 text-base font-medium ${on}`}>{tr('Calendar')}</h2>
                        <LevelCalendar steps={r.steps} tol={r.tol} times={r.times} now={now} />
                    </section>

                    {(buildText || halfText || resetText || cross.length > 0) && (
                        <section className="mb-4">
                            <h2 className={`mb-1 text-base font-medium ${on}`}>{tr('Reference')}</h2>
                            <dl>
                                {buildText && (
                                    <div className="fact-row">
                                        <dt>{tr('Builds up')}</dt>
                                        <dd>{cap(dataText(buildText))}</dd>
                                    </div>
                                )}
                                {halfText && (
                                    <div className="fact-row">
                                        <dt>{tr('Down to half')}</dt>
                                        <dd>{after(halfText)}</dd>
                                    </div>
                                )}
                                {resetText && (
                                    <div className="fact-row">
                                        <dt>{tr('Back to normal')}</dt>
                                        <dd>{after(resetText)}</dd>
                                    </div>
                                )}
                                {cross.length > 0 && (
                                    <div className="fact-row">
                                        <dt>{tr('Also lowers the effect of')}</dt>
                                        <dd>{cross.map(dataText).join(tr(', '))}</dd>
                                    </div>
                                )}
                            </dl>
                            {r.tol.build === null && (
                                <p className={`mt-3 text-xs ${muted}`}>{tr('No build-up time in the data: {0} days assumed.', { 0: ASSUMED_BUILD })}</p>
                            )}
                        </section>
                    )}
                    {unknown.length > 0 && <p className={`mt-6 text-xs ${muted}`}>{tr('No tolerance is documented for {0}.', { 0: phraseList(unknown.map(names)) })}</p>}
                </div>
            </div>
        </div>
    );
}
