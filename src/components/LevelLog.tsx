import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Roll, RollText } from './RollText';
import { Odometer } from './Odometer';
import LevelRail from './LevelRail';
import Doodle from './Doodle';
import { Cite } from './Cite';
import { useScrub } from './scrub';
import { ChevronDown, Plus, Trash } from './icons';
import { useJournal, useLevels } from '../lib/journal';
import {
    LEVEL_DRUGS,
    LEVEL_SOURCE,
    OTHER_DRUG,
    STATUS_COLOR,
    drugKey,
    fmtLevel,
    levelDrug,
    nameOfLevel,
    said,
    statusOf,
    unitOfLevel,
    zonesOf,
    type LevelDrug,
    type LevelEntry,
    type LevelGroup,
    type LevelStatus,
} from '../lib/drugLevels';
import { reducedMotion, springTo, useKept } from '../lib/spring';
import { dateLocale, tr } from '../lib/i18n';

/* Blood levels of psychiatric medicines, as a laboratory measured them:
   each drug's latest result against its reference range (lib/drugLevels.ts),
   every result of it over time, and the list of results to change or
   delete. Kept in the journal, so it syncs and exports with it. */

const muted = 'text-[var(--text-muted)]';
const on = 'text-[var(--text)]';
const HOUR = 3600_000;
const DAY = 24 * HOUR;

const GROUPS: { id: LevelGroup; label: string }[] = [
    { id: 'mood', label: 'Mood stabilisers and anticonvulsants' },
    { id: 'antipsychotic', label: 'Antipsychotics' },
    { id: 'antidepressant', label: 'Antidepressants' },
];

const STATUS_TEXT: Record<LevelStatus, string> = {
    below: 'Below the reference range',
    within: 'Within the reference range',
    above: 'Above the reference range',
    alert: 'At or above the alert level',
};
const statusText = (s: LevelStatus) => tr(STATUS_TEXT[s]);
const STATUS_SHORT: Record<LevelStatus, string> = {
    below: 'Below range',
    within: 'In range',
    above: 'Above range',
    alert: 'Alert level',
};

const STATUS_TONE: Record<LevelStatus, string> = {
    below: 'text-[var(--tier-threshold)]',
    within: 'text-[var(--tier-light)]',
    above: 'text-[var(--tier-strong)]',
    alert: 'text-[var(--tier-heavy)]',
};

const GRADE_TEXT = ['', 'Strongly recommended', 'Recommended', 'Useful', 'Potentially useful'];

function toLocalInput(t: number) {
    const d = new Date(t);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const dateOf = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
const clockOf = (t: number) => new Date(t).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });

/** How long after the dose the blood was drawn, to the half hour. */
function afterDose(e: Pick<LevelEntry, 'time' | 'lastDose'>): string | null {
    if (e.lastDose === undefined || e.lastDose > e.time) return null;
    const h = Math.round(((e.time - e.lastDose) / HOUR) * 2) / 2;
    return h === 1 ? tr('1 hour after the last dose') : tr('{0} hours after the last dose', { 0: h });
}

const rangeText = (low: number, high: number, unit: string) => `${fmtLevel(low)}–${fmtLevel(high)} ${unit}`;

/** The last dose of the drug logged in the journal before a time. */
function useLastDoseBefore() {
    const { data } = useJournal();
    return (drug: string, t: number): number | undefined => {
        const ids = levelDrug(drug)?.ids;
        if (!ids) return undefined;
        let best: number | undefined;
        for (const i of data.ingestions) if (ids.includes(i.substance) && i.time <= t && (best === undefined || i.time > best)) best = i.time;
        return best;
    };
}

function LevelForm({
    editing,
    initialDrug,
    onSave,
    onCancel,
    onDelete,
}: {
    editing?: LevelEntry;
    initialDrug?: string;
    onSave: (e: Omit<LevelEntry, 'id' | 'at'>) => void;
    onCancel: () => void;
    onDelete?: () => void;
}) {
    const lastDoseBefore = useLastDoseBefore();
    const [drug, setDrug] = useState(editing?.drug ?? initialDrug ?? '');
    const [name, setName] = useState(editing?.name ?? '');
    const [unit, setUnit] = useState(editing?.unit ?? '');
    const [text, setText] = useState(editing ? fmtLevel(editing.value) : '');
    const [time, setTime] = useState(editing?.time ?? Date.now());
    // Filled in from the journal until it is changed here.
    const [dose, setDose] = useState<number | undefined>(editing?.lastDose);
    const [doseTouched, setDoseTouched] = useState(!!editing);
    const [note, setNote] = useState(editing?.note ?? '');
    useEffect(() => {
        if (!doseTouched) setDose(lastDoseBefore(drug, time));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [drug, time, doseTouched]);

    const d = levelDrug(drug);
    const other = drug === OTHER_DRUG;
    const n = Number(text.replace(',', '.'));
    const ok = !!drug && text.trim() !== '' && Number.isFinite(n) && n >= 0 && (!other || (name.trim() !== '' && unit.trim() !== ''));
    const shownUnit = d?.unit ?? unit.trim();
    const label = `block text-xs font-medium ${muted} mb-1.5`;
    const after = dose !== undefined ? afterDose({ time, lastDose: dose }) : null;

    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={e => {
                e.preventDefault();
                if (!ok) return;
                const trimmed = note.trim();
                onSave({
                    drug,
                    ...(other ? { name: name.trim(), unit: unit.trim() } : {}),
                    value: n,
                    time,
                    ...(dose !== undefined && dose <= time ? { lastDose: dose } : {}),
                    ...(trimmed ? { note: trimmed } : {}),
                });
            }}
        >
            <div>
                <label className={label} htmlFor="level-drug">
                    {tr('Medicine')}
                </label>
                <div className="relative">
                    <select
                        id="level-drug"
                        className={`input-base w-full appearance-none pe-9 ${drug ? 'is-inked' : ''}`}
                        value={drug}
                        onChange={e => setDrug(e.target.value)}
                        autoFocus={!editing && !initialDrug}
                    >
                        <option value="" disabled>
                            {tr('Choose a medicine')}
                        </option>
                        {GROUPS.map(g => (
                            <optgroup key={g.id} label={tr(g.label)}>
                                {LEVEL_DRUGS.filter(x => x.group === g.id).map(x => (
                                    <option key={x.id} value={x.id}>
                                        {said(x.name)}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                        <option value={OTHER_DRUG}>{tr('Other')}</option>
                    </select>
                    <ChevronDown size={16} className={`pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 ${muted}`} />
                </div>
            </div>
            {other && (
                <div className="flex gap-3">
                    <div className="flex-1">
                        <label className={label} htmlFor="level-name">
                            {tr('Name')}
                        </label>
                        <input id="level-name" className={`input-base w-full ${name ? 'is-inked' : ''}`} value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
                    </div>
                    <div className="w-28">
                        <label className={label} htmlFor="level-unit">
                            {tr('Unit')}
                        </label>
                        <input id="level-unit" className={`input-base w-full ${unit ? 'is-inked' : ''}`} placeholder="ng/mL" value={unit} onChange={e => setUnit(e.target.value)} autoComplete="off" />
                    </div>
                </div>
            )}
            <div>
                <label className={label} htmlFor="level-value">
                    {tr('Concentration')}
                </label>
                <div className="flex items-center gap-3">
                    <input
                        id="level-value"
                        className={`input-base flex-1 text-lg tabular-nums ${text ? 'is-inked' : ''}`}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder={d ? fmtLevel((d.low + d.high) / 2) : ''}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        aria-invalid={text !== '' && !(Number.isFinite(n) && n >= 0)}
                        autoFocus={!!initialDrug && !editing}
                    />
                    <span className={`text-sm ${muted} min-w-12`}>{shownUnit}</span>
                </div>
                {d && <p className={`mt-1.5 text-xs ${muted}`}>{tr('Reference range {0}', { 0: rangeText(d.low, d.high, d.unit) })}</p>}
            </div>
            <div>
                <label className={label} htmlFor="level-time">
                    {tr('Blood drawn at')}
                </label>
                <div className="flex items-end gap-3">
                    <input
                        id="level-time"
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
                        className="inline-flex h-8 items-center px-2.5 text-sm font-medium rounded-full text-[var(--accent-ink)] hover:bg-[var(--surface-hover)]"
                        onClick={() => setTime(Date.now())}
                    >
                        {tr('Now')}
                    </button>
                </div>
            </div>
            <div>
                <label className={label} htmlFor="level-dose">
                    {tr('Last dose before it')}
                </label>
                <div className="flex items-end gap-3">
                    <input
                        id="level-dose"
                        type="datetime-local"
                        className={`input-base flex-1 tabular-nums ${dose !== undefined ? 'is-inked' : ''}`}
                        value={dose !== undefined ? toLocalInput(dose) : ''}
                        onChange={e => {
                            const t = new Date(e.target.value).getTime();
                            setDoseTouched(true);
                            setDose(Number.isFinite(t) ? t : undefined);
                        }}
                    />
                    {dose !== undefined && (
                        <button
                            type="button"
                            className={`inline-flex h-8 items-center px-2.5 text-sm font-medium rounded-full ${muted} hover:bg-[var(--surface-hover)]`}
                            onClick={() => {
                                setDoseTouched(true);
                                setDose(undefined);
                            }}
                        >
                            {tr('Clear')}
                        </button>
                    )}
                </div>
                {after && <p className={`mt-1.5 text-xs tabular-nums ${muted}`}>{after}</p>}
            </div>
            <div>
                <label className={label} htmlFor="level-note">
                    {tr('Note')}
                </label>
                <input id="level-note" className={`input-base w-full ${note ? 'is-inked' : ''}`} value={note} onChange={e => setNote(e.target.value)} />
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

function niceStep(raw: number) {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/* Every result of one drug as a point where it was measured, joined by a
   thin straight line (nothing is known between two draws), over its
   status bands. Read by sliding along it.

   Switching to another drug doesn't redraw it: every point, the line and
   the bands spring from where they were to where the new drug puts them
   (critically damped, no overshoot), and the scale's numbers fade over. */

interface Geo {
    pts: { x: number; y: number }[];
    /** The four status bands, below to alert, as y from and to; a band a
     *  drug hasn't got (lithium has no "above") is drawn with no height. */
    bands: { y0: number; y1: number }[];
    alertY: number | null;
}

const BAND_ORDER: LevelStatus[] = ['below', 'within', 'above', 'alert'];

function lerpGeo(a: Geo, b: Geo, e: number): Geo {
    const m = (p: number, q: number) => p + (q - p) * e;
    const n = b.pts.length;
    const pts = b.pts.map((q, i) => {
        // Each new point starts from the old point at the same share along.
        const j = a.pts.length ? Math.round((i * (a.pts.length - 1)) / Math.max(1, n - 1)) : -1;
        const p = j >= 0 ? a.pts[j] : q;
        return { x: m(p.x, q.x), y: m(p.y, q.y) };
    });
    const bands = b.bands.map((q, i) => ({ y0: m(a.bands[i].y0, q.y0), y1: m(a.bands[i].y1, q.y1) }));
    const alertY = b.alertY === null ? null : a.alertY === null ? b.alertY : m(a.alertY, b.alertY);
    return { pts, bands, alertY };
}

function LevelChart({ id, entries, drug, unit }: { id: string; entries: LevelEntry[]; drug?: LevelDrug; unit: string }) {
    const box = useRef<HTMLDivElement>(null);
    const clipId = useId();
    const [W, setW] = useState(600);
    const scrub = useScrub();
    const now = useMemo(() => Date.now(), []);
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    // The line draws on from the left once, on the first visit.
    const [reveal, setReveal] = useState(() => (reducedMotion() ? 1 : 0));
    useEffect(() => (reducedMotion() ? undefined : springTo(setReveal, 7)), []);

    const H = 210;
    const LEFT = 44;
    const RIGHT = 20;
    const TOP = 14;
    const BASE = H - 26;
    const plotW = W - LEFT - RIGHT;
    const first = entries[0].time;
    const t1 = Math.max(now, entries[entries.length - 1].time);
    const t0 = Math.min(first - Math.max((t1 - first) * 0.06, 2 * DAY), t1 - 30 * DAY);
    const peak = Math.max(...entries.map(e => e.value), drug ? drug.high * 1.15 : 0, drug && drug.alert > drug.high ? drug.alert * 1.05 : 0);
    const step = niceStep(peak / 4);
    const top = Math.ceil(peak / step) * step;
    const grid: number[] = [];
    for (let g = 0; g <= top + step / 1000; g += step) grid.push(Math.round(g * 1000) / 1000);

    const x = (t: number) => LEFT + ((t - t0) / (t1 - t0)) * plotW;
    const y = (v: number) => BASE - (Math.min(v, top) / top) * (BASE - TOP);

    const target = useMemo<Geo>(() => {
        const zones = drug ? zonesOf(drug) : [];
        const fromOf = (s: LevelStatus) => (s === 'below' ? 0 : s === 'within' ? drug?.low : s === 'above' ? (drug && drug.alert > drug.high ? drug.high : drug?.alert) : drug?.alert) ?? 0;
        const bands = BAND_ORDER.map((s, i) => {
            if (!drug) return { y0: BASE, y1: BASE };
            const lo = Math.min(fromOf(s), top);
            const hi = Math.min(i < 3 ? fromOf(BAND_ORDER[i + 1]) : top, top);
            return { y0: y(lo), y1: y(Math.max(lo, hi)) };
        });
        void zones;
        return {
            pts: entries.map(e => ({ x: x(e.time), y: y(e.value) })),
            bands,
            alertY: drug && drug.alert < top ? y(drug.alert) : null,
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [entries, drug, W, top, t0, t1]);

    const [geo, setGeo] = useState(target);
    const shown = useRef(geo);
    shown.current = geo;
    const lastId = useRef(id);
    useEffect(() => {
        const a = shown.current;
        // A resize or a new result of the same drug is followed at once.
        if (lastId.current === id || reducedMotion()) {
            lastId.current = id;
            setGeo(target);
            return;
        }
        lastId.current = id;
        return springTo(e => setGeo(e === 1 ? target : lerpGeo(a, target, e)), 10);
    }, [target, id]);

    const pts = geo.pts.length === entries.length ? geo.pts : target.pts;
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const colorOf = (v: number) => (drug ? STATUS_COLOR[statusOf(drug, v)] : 'var(--accent)');

    const cx = scrub.x === null ? null : Math.min(LEFT + plotW, Math.max(LEFT, scrub.x));
    let near = -1;
    if (cx !== null) {
        let best = Infinity;
        target.pts.forEach((p, i) => {
            const dist = Math.abs(p.x - cx);
            if (dist < best) {
                best = dist;
                near = i;
            }
        });
    }
    const hit = near >= 0 ? entries[near] : null;
    const hx = hit ? target.pts[near].x : 0;
    const onRight = hx < W / 2;
    const hitStatus = hit && drug ? statusOf(drug, hit.value) : null;
    const hitAfter = hit ? afterDose(hit) : null;

    return (
        <div ref={box} className="relative -mx-4 md:-mx-6 cursor-crosshair" style={{ touchAction: 'pan-y' }} {...scrub.handlers}>
            <svg width={W} height={H} className="block tabular-nums select-none" role="img" aria-label={tr('Measured levels over time; press and slide along it to read each result')}>
                <defs>
                    <clipPath id={clipId}>
                        <rect x={LEFT - 8} y={0} width={(plotW + 16) * reveal} height={H} />
                    </clipPath>
                </defs>
                {geo.bands.map((b, i) => (
                    <rect
                        key={BAND_ORDER[i]}
                        x={LEFT}
                        width={plotW}
                        y={b.y1}
                        height={Math.max(0, b.y0 - b.y1)}
                        fill={STATUS_COLOR[BAND_ORDER[i]]}
                        opacity={drug ? 0.08 : 0}
                        style={{ transition: 'opacity 420ms var(--ease-spring)' }}
                    />
                ))}
                {geo.alertY !== null && (
                    <line x1={LEFT} x2={LEFT + plotW} y1={geo.alertY} y2={geo.alertY} stroke={STATUS_COLOR.alert} strokeWidth={1} strokeDasharray="3 4" opacity={0.7} />
                )}
                <g key={`${id}|${top}`}>
                    {grid.map(g => (
                        <g key={g} className="chart-appear">
                            <line x1={LEFT} x2={LEFT + plotW} y1={y(g)} y2={y(g)} className="tl-grid" opacity={g === 0 ? 1 : 0.55} />
                            <text x={LEFT - 6} y={y(g) + 4} className="tl-axis" textAnchor="end">
                                {fmtLevel(g)}
                            </text>
                        </g>
                    ))}
                    <text x={LEFT} y={H - 8} className="tl-axis chart-appear" textAnchor="start">
                        {shortDate(t0)}
                    </text>
                    <text x={LEFT + plotW} y={H - 8} className="tl-axis chart-appear" textAnchor="end">
                        {shortDate(t1)}
                    </text>
                </g>
                <g clipPath={`url(#${clipId})`}>
                    {pts.length > 1 && <path d={line} fill="none" stroke="var(--text-muted)" strokeWidth={1.25} strokeLinejoin="round" opacity={0.6} />}
                    {entries.map((e, i) => (
                        <rect
                            key={i}
                            x={-4.5}
                            y={-4.5}
                            width={9}
                            height={9}
                            transform={`translate(${pts[i].x} ${pts[i].y}) rotate(45) scale(${i === near ? 1.35 : 1})`}
                            fill={colorOf(e.value)}
                            stroke="var(--bg)"
                            strokeWidth={1.5}
                            style={{ transition: 'fill 420ms var(--ease-spring)' }}
                        />
                    ))}
                </g>
                {hit && <line x1={hx} x2={hx} y1={TOP} y2={BASE} stroke="var(--text)" strokeWidth={1} opacity={0.5} />}
            </svg>
            {hit && (
                <div className="chart-readout pointer-events-none absolute top-1" style={onRight ? { left: hx + 10 } : { right: W - hx + 10 }} aria-live="polite">
                    <p className="font-medium tabular-nums text-[var(--text)]">
                        <Roll text={`${fmtLevel(hit.value)} ${unit}`} />
                    </p>
                    {hitStatus && (
                        <p className="whitespace-nowrap" style={{ color: STATUS_COLOR[hitStatus] }}>
                            <Roll text={tr(STATUS_SHORT[hitStatus])} />
                        </p>
                    )}
                    <p className="whitespace-nowrap text-[var(--text-muted)]">
                        <Roll text={`${dateOf(hit.time)}, ${clockOf(hit.time)}`} />
                    </p>
                    {hitAfter && (
                        <p className="whitespace-nowrap text-[var(--text-muted)]">
                            <Roll text={hitAfter} />
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

/* Where one reading sits on its drug's range, as a short bar: the range
   tinted, the reading a tick that slides along it. Log-spaced like the
   rail above, so a low range isn't squashed against the left. */
function MiniRange({ drug, value, sel }: { drug?: LevelDrug; value: number; sel: boolean }) {
    if (!drug) return <span className="h-2.5 flex-1" />;
    const lo = Math.log10(drug.low / 3);
    const hi = Math.log10(drug.alert * 1.4);
    const at = (v: number) => Math.min(1, Math.max(0, (Math.log10(Math.max(v, drug.low / 3)) - lo) / (hi - lo))) * 100;
    const s = statusOf(drug, value);
    return (
        <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-muted)]">
            <span
                className="absolute inset-y-0 rounded-full"
                style={{ left: `${at(drug.low)}%`, width: `${at(drug.high) - at(drug.low)}%`, background: STATUS_COLOR.within, opacity: sel ? 0.3 : 0.18, transition: 'opacity 500ms var(--ease-spring)' }}
            />
            <span
                className="absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full"
                style={{ left: `${at(value)}%`, background: STATUS_COLOR[s], opacity: sel ? 1 : 0.6, transition: 'left 700ms var(--ease-spring), opacity 500ms var(--ease-spring)' }}
            />
        </span>
    );
}

function LevelRow({ e, open, onToggle }: { e: LevelEntry; open: boolean; onToggle: () => void }) {
    const openKept = useKept(open);
    const { update, remove } = useLevels();
    const d = levelDrug(e.drug);
    const status = d ? statusOf(d, e.value) : null;
    const after = afterDose(e);
    const sub = [after, e.note].filter(Boolean).join(tr(', '));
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
                        <span className={`text-sm font-medium tabular-nums ${on}`}>
                            {`${fmtLevel(e.value)} ${unitOfLevel(e)}`}
                            {status && (
                                <span className="ms-2 text-xs font-normal" style={{ color: STATUS_COLOR[status] }}>
                                    {tr(STATUS_SHORT[status])}
                                </span>
                            )}
                        </span>
                        <span className={`text-xs tabular-nums ${muted} shrink-0`}>{dateOf(e.time)}</span>
                    </span>
                    {sub && <span className={`mt-0.5 block truncate text-xs ${muted}`}>{sub}</span>}
                </span>
                <ChevronDown size={16} className={`chev ${muted} shrink-0 ${open ? 'rotate-180' : ''}`} />
            </button>
            <div className="disclosure" data-open={open} {...(open ? {} : { inert: '' })}>
                <div className="disclosure-inner">
                    {openKept && (
                        <div className="pt-3 pb-5">
                            <LevelForm
                                editing={e}
                                onSave={next => {
                                    update({ id: e.id, ...next });
                                    onToggle();
                                }}
                                onCancel={onToggle}
                                onDelete={() => {
                                    remove(e.id);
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

export function LevelLog() {
    const { levels, add } = useLevels();
    const [adding, setAdding] = useState(false);
    const addingKept = useKept(adding);
    const [openRow, setOpenRow] = useState<string | null>(null);

    // One row per drug measured, the latest measured first.
    const drugs = useMemo(() => {
        const by = new Map<string, LevelEntry[]>();
        for (const e of levels) {
            const k = drugKey(e);
            by.set(k, [...(by.get(k) ?? []), e]);
        }
        return [...by.entries()].map(([key, list]) => ({ key, list, last: list[list.length - 1] })).sort((a, b) => b.last.time - a.last.time);
    }, [levels]);
    const [picked, setPicked] = useState<string | null>(null);
    const cur = drugs.find(x => x.key === picked) ?? drugs[0];

    const form = (
        <div className="disclosure" data-open={adding} {...(adding ? {} : { inert: '' })}>
            <div className="disclosure-inner">
                {addingKept && (
                    <div className="pb-8">
                        <LevelForm
                            initialDrug={cur && cur.last.drug !== OTHER_DRUG ? cur.last.drug : undefined}
                            onSave={e => {
                                add(e);
                                setPicked(drugKey(e));
                                setAdding(false);
                            }}
                            onCancel={() => setAdding(false)}
                        />
                    </div>
                )}
            </div>
        </div>
    );

    const top = (
        <div className="flex items-center justify-between gap-3 mb-5">
            <button
                type="button"
                className={`inline-flex h-9 items-center gap-1.5 px-3.5 text-sm font-medium rounded-full ${adding ? 'btn-secondary' : 'btn-primary'}`}
                aria-expanded={adding}
                onClick={() => setAdding(a => !a)}
            >
                {!adding && <Plus size={16} />}
                {adding ? tr('Close') : tr('Log a result')}
            </button>
        </div>
    );

    if (!cur)
        return (
            <div>
                {top}
                {form}
                {!adding && (
                    <div className="flex flex-col items-center text-center pt-6 pb-10">
                        <Doodle name="notebook" size={4.5} />
                        <p className={`mt-4 text-sm font-medium ${on}`}>{tr('No drug levels logged yet')}</p>
                        <p className={`mt-1 text-sm ${muted} max-w-xs`}>{tr('Enter the results of blood level tests from the laboratory report to see each one against its reference range.')}</p>
                    </div>
                )}
            </div>
        );

    const d = levelDrug(cur.last.drug);
    const unit = unitOfLevel(cur.last);
    const v = cur.last.value;
    const status = d ? statusOf(d, v) : null;
    const shown = fmtLevel(v);
    const decimals = shown.includes('.') ? shown.split('.')[1].length : 0;
    const newestFirst = [...cur.list].reverse();

    return (
        <div>
            {top}
            {form}

            {drugs.length > 1 && (
                <div className="mb-8 flex flex-col" role="tablist" aria-label={tr('Medicine')}>
                    {drugs.map(x => {
                        const sel = x.key === cur.key;
                        const xd = levelDrug(x.last.drug);
                        const xs = xd ? statusOf(xd, x.last.value) : null;
                        return (
                            <button key={x.key} type="button" role="tab" aria-selected={sel} onClick={() => setPicked(x.key)} className="tap-target flex items-center gap-3 py-2 text-start">
                                <span className={`w-24 shrink-0 truncate text-sm transition-colors duration-500 ${sel ? `font-medium ${on}` : muted}`}>{nameOfLevel(x.last)}</span>
                                <MiniRange drug={xd} value={x.last.value} sel={sel} />
                                <span className="w-24 shrink-0 text-end text-sm tabular-nums transition-opacity duration-500" style={{ color: xs ? STATUS_COLOR[xs] : 'var(--text)', opacity: sel ? 1 : 0.6 }}>
                                    <Roll text={`${fmtLevel(x.last.value)} ${unitOfLevel(x.last)}`} />
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}

            <section className="mb-8">
                <p className={`text-sm ${muted}`}>
                    <RollText text={nameOfLevel(cur.last)} />
                </p>
                <div className="mt-3 flex items-baseline gap-2">
                    <span className={`text-[44px] leading-none font-light tracking-tight tabular-nums ${on}`}>
                        <Odometer value={v} decimals={decimals} places={shown.replace('.', '').length} bounce />
                    </span>
                    <RollText className={`text-sm ${muted}`} text={unit} />
                    <RollText className={`ms-auto whitespace-nowrap text-sm tabular-nums ${muted}`} text={dateOf(cur.last.time)} />
                </div>
                {d && status && (
                    <div className="mt-7">
                        <LevelRail
                            value={v}
                            band={{ low: d.low, high: d.high }}
                            domain={[Math.min(d.low / 3, Math.max(v, d.low / 20) * 0.8), Math.max(d.alert * 1.4, v * 1.15)]}
                            label={statusText(status)}
                            tone={STATUS_TONE[status]}
                            zones={zonesOf(d).map(z => (z.from === 0 ? { ...z, from: Math.min(d.low / 3, Math.max(v, d.low / 20) * 0.8) } : z))}
                        />
                    </div>
                )}
            </section>

            <section className="mb-9 border-t-(length:--hairline) border-[var(--border)] pt-6">
                <h2 className={`text-base font-medium ${on}`}>{tr('Results over time')}</h2>
                <div className="mt-3">
                    <LevelChart id={cur.key} entries={cur.list} drug={d} unit={unit} />
                </div>
            </section>

            {d && (
                <section key={`ref|${cur.key}`} className="mb-9 chart-appear">
                    <h2 className={`mb-1 text-base font-medium ${on}`}>{tr('Reference')}</h2>
                    <dl>
                        <div className="fact-row">
                            <dt>{tr('Reference range')}</dt>
                            <dd className="tabular-nums">{rangeText(d.low, d.high, d.unit)}</dd>
                        </div>
                        {d.also && (
                            <div className="fact-row">
                                <dt>{said(d.also.label)}</dt>
                                <dd className="tabular-nums">{rangeText(d.also.low, d.also.high, d.unit)}</dd>
                            </div>
                        )}
                        <div className="fact-row">
                            <dt>{tr('Laboratory alert level')}</dt>
                            <dd className="tabular-nums">{`${fmtLevel(d.alert)} ${d.unit}`}</dd>
                        </div>
                        {d.measured && (
                            <div className="fact-row">
                                <dt>{tr('Measured as')}</dt>
                                <dd>{said(d.measured)}</dd>
                            </div>
                        )}
                        <div className="fact-row">
                            <dt>{tr('Level of recommendation for monitoring')}</dt>
                            <dd>{tr('{0}, {1}', { 0: tr('Grade {0}', { 0: d.grade }), 1: tr(GRADE_TEXT[d.grade]) })}</dd>
                        </div>
                        <div className="fact-row">
                            <dt>{tr('Sampling time')}</dt>
                            <dd>{tr('Trough level at steady state, before the next dose')}</dd>
                        </div>
                    </dl>
                    <Cite className="mt-3" items={[{ name: tr(LEVEL_SOURCE.short), url: LEVEL_SOURCE.url }]} />
                </section>
            )}

            <section key={`list|${cur.key}`} className="mb-8 chart-appear">
                <h2 className="group-heading mb-1">{cur.list.length === 1 ? tr('1 result') : tr('{0} results', { 0: cur.list.length })}</h2>
                <div className="settings-section">
                    {newestFirst.map(e => (
                        <LevelRow key={e.id} e={e} open={openRow === e.id} onToggle={() => setOpenRow(o => (o === e.id ? null : e.id))} />
                    ))}
                </div>
            </section>
        </div>
    );
}
