import { Roll } from './RollText';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { reducedMotion, springTo, useKept } from '../lib/spring';
import { Odometer } from './Odometer';
import { RollText } from './RollText';
import { useWeights, type WeightEntry } from '../lib/journal';
import { KG_PER_LB, WEIGHT_KG_MAX, WEIGHT_KG_MIN, setWeightUnit, useWeight } from '../lib/store';
import Doodle from './Doodle';
import Segmented from './Segmented';
import { useScrub } from './scrub';
import { ChevronDown, Plus, Trash } from './icons';
import { dateLocale, tr } from '../lib/i18n';

/* Body weight, beside the log and the stats: a line of every weighing, the
   latest and how far it has moved, a form to log one, and each one listed,
   newest first, to change or delete. Kept in kg in the journal (so it syncs
   and exports with it); shown in the unit of the body weight in Settings.
   Logging the newest weighing also sets that body weight, so per-kilogram
   doses and blood alcohol read from the latest one. */

type WeightUnit = 'kg' | 'lb';
const LB_PER_KG = 1 / KG_PER_LB;

const muted = 'text-[var(--text-muted)]';
const on = 'text-[var(--text)]';

const toUnit = (kg: number, u: WeightUnit) => (u === 'lb' ? kg * LB_PER_KG : kg);
const fromUnit = (n: number, u: WeightUnit) => (u === 'lb' ? n / LB_PER_KG : n);
const fmt = (kg: number, u: WeightUnit) => (Math.round(toUnit(kg, u) * 10) / 10).toFixed(1);

function toLocalInput(t: number) {
    const d = new Date(t);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const dateOf = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
const clockOf = (t: number) => new Date(t).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });

function WeightForm({
    unit,
    editing,
    onSave,
    onCancel,
    onDelete,
}: {
    unit: WeightUnit;
    editing?: WeightEntry;
    onSave: (w: { kg: number; time: number; note?: string }) => void;
    onCancel: () => void;
    onDelete?: () => void;
}) {
    const [text, setText] = useState(editing ? fmt(editing.kg, unit) : '');
    const [time, setTime] = useState(editing?.time ?? Date.now());
    const [note, setNote] = useState(editing?.note ?? '');
    const n = Number(text.replace(',', '.'));
    const kg = fromUnit(n, unit);
    const ok = text.trim() !== '' && Number.isFinite(n) && kg >= WEIGHT_KG_MIN && kg <= WEIGHT_KG_MAX;
    const label = `block text-xs font-medium ${muted} mb-1.5`;
    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={e => {
                e.preventDefault();
                if (!ok) return;
                const trimmed = note.trim();
                onSave({ kg: Math.round(kg * 1000) / 1000, time, ...(trimmed ? { note: trimmed } : {}) });
            }}
        >
            <div>
                <label className={label} htmlFor="weight-amount">
                    {tr('Weight')}
                </label>
                <div className="flex items-center gap-3">
                    <input
                        id="weight-amount"
                        className={`input-base flex-1 text-lg tabular-nums ${text ? 'is-inked' : ''}`}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder={unit === 'kg' ? '62.5' : '138'}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        aria-invalid={text !== '' && !ok}
                        autoFocus={!editing}
                    />
                    <span className={`text-sm ${muted} w-6`}>{unit}</span>
                </div>
            </div>
            <div>
                <label className={label} htmlFor="weight-time">
                    {tr('Weighed at')}
                </label>
                <div className="flex items-end gap-3">
                    <input
                        id="weight-time"
                        type="datetime-local"
                        className="input-base flex-1 tabular-nums is-inked"
                        value={toLocalInput(time)}
                        onChange={e => {
                            const t = new Date(e.target.value).getTime();
                            if (Number.isFinite(t)) setTime(t);
                        }}
                    />
                    <button
                        type="button"
                        className="inline-flex h-8 items-center px-2.5 text-sm font-medium rounded-full text-[var(--accent-ink)] hover:bg-[var(--accent-subtle)]"
                        onClick={() => setTime(Date.now())}
                    >
                        {tr('Now')}
                    </button>
                </div>
            </div>
            <div>
                <label className={label} htmlFor="weight-note">
                    {tr('Note')}
                </label>
                <input
                    id="weight-note"
                    className={`input-base w-full ${note ? 'is-inked' : ''}`}
                    placeholder={tr('Morning, after a run…')}
                    value={note}
                    onChange={e => setNote(e.target.value)}
                />
            </div>
            <div className="flex items-center gap-3 pt-1">
                <button type="submit" className="btn-primary" disabled={!ok}>
                    {editing ? tr('Save') : tr('Log it')}
                </button>
                <button type="button" className="btn-secondary" onClick={onCancel}>
                    {tr('Cancel')}
                </button>
                {onDelete && (
                    <button
                        type="button"
                        className="ms-auto inline-flex h-9 items-center gap-1 px-3 text-sm font-medium rounded-full text-[var(--danger)] hover:bg-[var(--surface-hover)]"
                        onClick={onDelete}
                    >
                        <Trash size={18} strokeWidth={1.5} />
                        {tr('Delete')}
                    </button>
                )}
            </div>
        </form>
    );
}

const DAY = 86400_000;
const RANGES = [
    { id: '30', label: '30 d', days: 30 },
    { id: '90', label: '90 d', days: 90 },
    { id: '365', label: '1 y', days: 365 },
    { id: 'all', label: 'All', days: 0 },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];

/* A smooth line through the points that never swings above or below them
   (monotone cubic, Fritsch–Carlson), so a weight that only went down is
   never drawn as having gone up in between. */
export function smoothPath(pts: { x: number; y: number }[]): string {
    const n = pts.length;
    if (n === 0) return '';
    if (n === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    const dx: number[] = [];
    const m: number[] = [];
    for (let i = 0; i < n - 1; i++) {
        dx[i] = Math.max(1e-6, pts[i + 1].x - pts[i].x);
        m[i] = (pts[i + 1].y - pts[i].y) / dx[i];
    }
    const t: number[] = [m[0]];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    t[n - 1] = m[n - 2];
    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
        const h = dx[i] / 3;
        d += ` C${(pts[i].x + h).toFixed(1)},${(pts[i].y + t[i] * h).toFixed(1)} ${(pts[i + 1].x - h).toFixed(1)},${(pts[i + 1].y - t[i + 1] * h).toFixed(1)} ${pts[i + 1].x.toFixed(1)},${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
}

export function niceStep(raw: number) {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

type Domain = { t0: number; lo: number; hi: number };

/* The chart's window, carried to each new one on a spring rather than
   jumped to, so switching range or unit slides and rescales the line. */
function useDomainSpring(target: Domain): Domain {
    const [shown, setShown] = useState(target);
    const at = useRef(shown);
    at.current = shown;
    useEffect(() => {
        const a = at.current;
        if (a.t0 === target.t0 && a.lo === target.lo && a.hi === target.hi) return;
        if (reducedMotion()) return setShown(target);
        return springTo(e => setShown({ t0: a.t0 + (target.t0 - a.t0) * e, lo: a.lo + (target.lo - a.lo) * e, hi: a.hi + (target.hi - a.hi) * e }), 9);
    }, [target.t0, target.lo, target.hi]);
    return shown;
}

/* Every weighing on a smooth line up to today, read by sliding along it.
   Given a range, it follows that one and shows no choice of its own (as on
   Overview, where the page's range sets it). */
export function WeightChart({ weights, unit, range: given }: { weights: WeightEntry[]; unit: WeightUnit; range?: RangeId }) {
    const box = useRef<HTMLDivElement>(null);
    const clipId = useId();
    const [W, setW] = useState(600);
    const [own, setRange] = useState<RangeId>('90');
    const range = given ?? own;
    const scrub = useScrub();
    const now = useMemo(() => Date.now(), []);
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const H = 188;
    const LEFT = 40;
    const RIGHT = 20;
    const TOP = 14;
    const BASE = H - 26;
    const plotW = W - LEFT - RIGHT;
    const t1 = Math.max(now, weights.length ? weights[weights.length - 1].time : now);
    const vals = weights.map(w => toUnit(w.kg, unit));

    // Where the window should be: its start, and a value range wide enough for
    // the weighings in it (or the last one before it, when none fall inside).
    const target = useMemo<Domain>(() => {
        const days = RANGES.find(r => r.id === range)!.days;
        const first = weights.length ? weights[0].time : t1 - 30 * DAY;
        const t0 = days ? t1 - days * DAY : Math.min(first - Math.max((t1 - first) * 0.05, DAY), t1 - 7 * DAY);
        let inView = vals.filter((_, i) => weights[i].time >= t0);
        if (!inView.length) {
            const before = weights.filter(w => w.time < t0).length;
            inView = before ? [vals[before - 1]] : [];
        }
        if (!inView.length) return { t0, lo: 0, hi: 1 };
        const min = Math.min(...inView);
        const max = Math.max(...inView);
        // At least a few units tall, so a flat run doesn't look like a cliff.
        const pad = Math.max((max - min) * 0.2, unit === 'lb' ? 3 : 1.5);
        return { t0, lo: Math.floor(min - pad), hi: Math.ceil(max + pad) };
    }, [range, weights, unit, t1]);
    const dom = useDomainSpring(target);
    // Kept while the window springs: writing a date out each frame is slow.
    const ends = useMemo(() => [dateOf(target.t0), dateOf(t1)], [target.t0, t1, dateLocale()]); // eslint-disable-line react-hooks/exhaustive-deps

    // The line draws on from the left once, easing to a stop.
    const [reveal, setReveal] = useState(() => (reducedMotion() ? 1 : 0));
    useEffect(() => (reducedMotion() ? undefined : springTo(setReveal, 7)), []);

    if (weights.length < 1) return null;

    const x = (t: number) => LEFT + ((t - dom.t0) / (t1 - dom.t0)) * plotW;
    const y = (v: number) => BASE - ((v - dom.lo) / (dom.hi - dom.lo)) * (BASE - TOP);
    const pts = weights.map((w, i) => ({ x: x(w.time), y: y(vals[i]) }));
    const line = smoothPath(pts);
    const last = pts[pts.length - 1];
    const area = pts.length > 1 ? `${line} L${last.x.toFixed(1)},${BASE} L${pts[0].x.toFixed(1)},${BASE} Z` : '';

    const step = niceStep((target.hi - target.lo) / 5);
    const grid: number[] = [];
    for (let g = Math.ceil(target.lo / step) * step; g <= target.hi; g += step) grid.push(Math.round(g * 100) / 100);

    const visible = weights.map((_, i) => i).filter(i => weights[i].time >= target.t0);
    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    let near = -1;
    if (cx !== null) {
        let best = Infinity;
        for (const i of visible) {
            const dist = Math.abs(pts[i].x - cx);
            if (dist < best) {
                best = dist;
                near = i;
            }
        }
    }
    const hit = near >= 0 ? weights[near] : null;
    const hx = hit ? pts[near].x : 0;
    const onRight = hx < W / 2;
    const hidden = (t: number) => t < dom.t0;

    return (
        <div>
            {!given && (
                <div role="group" aria-label={tr('How far back')} className="mb-2 flex justify-end gap-0.5">
                    {RANGES.map(o => (
                        <button
                            key={o.id}
                            type="button"
                            aria-pressed={o.id === range}
                            onClick={() => setRange(o.id)}
                            className={`h-7 rounded-full px-3 text-xs font-medium tabular-nums transition-colors ${o.id === range ? 'bg-[var(--surface-muted)] text-[var(--text)]' : muted}`}
                        >
                            {o.id === 'all' ? tr('All') : o.label}
                        </button>
                    ))}
                </div>
            )}
            <div ref={box} className="relative -mx-4 md:-mx-6 cursor-crosshair" style={{ touchAction: 'pan-y' }} {...scrub.handlers}>
                <svg width={W} height={H} className="block tabular-nums select-none" role="img" aria-label={tr('Body weight over time; press and slide along it to read each weighing')}>
                    <defs>
                        <clipPath id={clipId}>
                            <rect x={LEFT} y={0} width={(plotW + 6) * reveal} height={H} />
                        </clipPath>
                    </defs>
                    {grid.map(g => (
                        <g key={g} className="chart-appear">
                            <line x1={LEFT} x2={LEFT + plotW} y1={y(g)} y2={y(g)} className="tl-grid" />
                            <text x={LEFT - 6} y={y(g) + 4} className="tl-axis" textAnchor="end">
                                {g}
                            </text>
                        </g>
                    ))}
                    <text x={LEFT} y={H - 8} className="tl-axis" textAnchor="start">
                        {ends[0]}
                    </text>
                    <text x={LEFT + plotW} y={H - 8} className="tl-axis" textAnchor="end">
                        {ends[1]}
                    </text>
                    <g clipPath={`url(#${clipId})`}>
                        {area && <path d={area} fill="var(--accent)" opacity={0.08} />}
                        {line && <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
                        {/* The last weighing held flat to today, dashed: not weighed since. */}
                        {x(t1) - last.x > 4 && (
                            <line x1={last.x} x2={x(t1)} y1={last.y} y2={last.y} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="2 4" strokeLinecap="round" opacity={0.6} />
                        )}
                        {visible.length <= 60 &&
                            weights.map((w, i) =>
                                hidden(w.time) ? null : <circle key={w.id} cx={pts[i].x} cy={pts[i].y} r={3} fill="var(--bg)" stroke="var(--accent)" strokeWidth={2} />,
                            )}
                    </g>
                    {hit && (
                        <g>
                            <line x1={hx} x2={hx} y1={TOP} y2={BASE} stroke="var(--text)" strokeWidth={1} opacity={0.5} />
                            <circle cx={hx} cy={pts[near].y} r={5} fill="var(--accent)" stroke="var(--bg)" strokeWidth={2} />
                        </g>
                    )}
                </svg>
                {hit && (
                    <div className="chart-readout pointer-events-none absolute top-1" style={onRight ? { left: hx + 10 } : { right: W - hx + 10 }} aria-live="polite">
                        <p className="font-medium tabular-nums text-[var(--text)]">
                            <Roll text={`${fmt(hit.kg, unit)} ${unit}`} />
                        </p>
                        <p className="whitespace-nowrap text-[var(--text-muted)]">{`${dateOf(hit.time)}, ${clockOf(hit.time)}`}</p>
                    </div>
                )}
            </div>
        </div>
    );
}

function WeightRow({ w, unit, open, onToggle }: { w: WeightEntry; unit: WeightUnit; open: boolean; onToggle: () => void }) {
    const { update, remove } = useWeights();
    const openKept = useKept(open);
    return (
        <div>
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                className={`w-[calc(100%+1rem)] -mx-2 px-2 py-3 flex items-center gap-3 text-start rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] ${open ? 'bg-[var(--surface-hover)]' : ''}`}
            >
                <span className="flex-1 min-w-0">
                    <span className="flex items-baseline justify-between gap-3">
                        <span className={`text-sm font-medium tabular-nums ${on}`}>{`${fmt(w.kg, unit)} ${unit}`}</span>
                        <span className={`text-xs tabular-nums ${muted} shrink-0`}>{`${dateOf(w.time)}, ${clockOf(w.time)}`}</span>
                    </span>
                    {w.note && <span className={`mt-0.5 block truncate text-xs ${muted}`}>{w.note}</span>}
                </span>
                <ChevronDown size={16} className={`chev ${muted} shrink-0 ${open ? 'rotate-180' : ''}`} />
            </button>
            <div className="disclosure" data-open={open} {...(open ? {} : { inert: '' })}>
                <div className="disclosure-inner">
                    {openKept && (
                        <div className="pt-3 pb-5">
                            <WeightForm
                                unit={unit}
                                editing={w}
                                onSave={next => {
                                    update({ id: w.id, ...next });
                                    onToggle();
                                }}
                                onCancel={onToggle}
                                onDelete={() => {
                                    remove(w.id);
                                    onToggle();
                                }}
                            />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export function WeightLog() {
    const { weights, add } = useWeights();
    const body = useWeight();
    const unit = body.unit;
    const setUnit = setWeightUnit;
    const [adding, setAdding] = useState(false);
    const addingKept = useKept(adding);
    const [openRow, setOpenRow] = useState<string | null>(null);
    const latest = weights[weights.length - 1];
    // How far it has moved over the last 30 days, against the weighing nearest 30 days before the latest.
    const month = latest ? weights.filter(w => w.time <= latest.time - 30 * 86400_000).pop() : undefined;
    const change = latest && month ? toUnit(latest.kg, unit) - toUnit(month.kg, unit) : null;
    const newestFirst = [...weights].reverse();
    // The big number rolls to the other unit instead of jumping there, and
    // the unit after it slides over as the number gains or loses a place.
    const hero = latest ? Math.round(toUnit(latest.kg, unit) * 10) / 10 : 0;
    const unitDir: 1 | -1 = unit === 'lb' ? 1 : -1;

    return (
        <div>
            <div className="flex items-center justify-between gap-3 mb-5">
                <button
                    type="button"
                    className={`inline-flex h-9 items-center gap-1.5 px-3.5 text-sm font-medium rounded-full ${adding ? 'btn-secondary' : 'btn-primary'}`}
                    aria-expanded={adding}
                    onClick={() => setAdding(a => !a)}
                >
                    {!adding && <Plus size={16} />}
                    {adding ? tr('Close') : tr('Log weight')}
                </button>
                <Segmented
                    aria-label={tr('Unit')}
                    options={[
                        { id: 'kg', label: 'kg' },
                        { id: 'lb', label: 'lb' },
                    ]}
                    value={unit}
                    onChange={setUnit}
                />
            </div>

            <div className="disclosure" data-open={adding} {...(adding ? {} : { inert: '' })}>
                <div className="disclosure-inner">
                    {addingKept && (
                        <div className="pb-8">
                            <WeightForm
                                unit={unit}
                                onSave={w => {
                                    add(w);
                                    // The newest weighing is the body weight Settings keeps.
                                    const newest = !latest || w.time >= latest.time;
                                    if (newest && w.kg >= WEIGHT_KG_MIN && w.kg <= WEIGHT_KG_MAX) body.save(w.kg, unit);
                                    setAdding(false);
                                }}
                                onCancel={() => setAdding(false)}
                            />
                        </div>
                    )}
                </div>
            </div>

            {weights.length === 0 ? (
                adding ? null : (
                    <div className="flex flex-col items-center text-center pt-6 pb-10">
                        <Doodle name="notebook" size={4.5} />
                        <p className={`mt-4 text-sm font-medium ${on}`}>{tr('No weight logged yet')}</p>
                        <p className={`mt-1 text-sm ${muted} max-w-xs`}>
                            {tr('Log your weight from time to time to see how it changes. It’s saved with your journal, on this device and in your account if you sync. The latest entry is used as your body weight in Settings.')}
                        </p>
                    </div>
                )
            ) : (
                <>
                    <section className="mb-8">
                        <div className="flex items-baseline gap-3">
                            <span className={`text-3xl font-semibold tabular-nums ${on}`}>
                                <Odometer value={hero} decimals={1} places={hero.toFixed(1).length - 1} bounce />
                            </span>
                            <RollText dir={unitDir} className={`text-sm ${muted}`} text={unit} />
                            {change !== null && (
                                <RollText
                                    dir={unitDir}
                                    className={`ms-auto text-sm tabular-nums ${muted}`}
                                    text={tr('{0}{1} {2} in 30 days', { 0: change > 0 ? '+' : change < 0 ? '−' : '±', 1: Math.abs(Math.round(change * 10) / 10).toFixed(1), 2: unit })}
                                />
                            )}
                        </div>
                        <p className={`text-xs ${muted} mt-0.5`}>{tr('Last weighed {0}', { 0: dateOf(latest.time) })}</p>
                        <div className="mt-4">
                            <WeightChart weights={weights} unit={unit} />
                        </div>
                    </section>
                    <section className="mb-8">
                        <h2 className="group-heading mb-1">{weights.length === 1 ? tr('1 weighing') : tr('{0} weighings', { 0: weights.length })}</h2>
                        <div className="settings-section">
                            {newestFirst.map(w => (
                                <WeightRow key={w.id} w={w} unit={unit} open={openRow === w.id} onToggle={() => setOpenRow(o => (o === w.id ? null : w.id))} />
                            ))}
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}
