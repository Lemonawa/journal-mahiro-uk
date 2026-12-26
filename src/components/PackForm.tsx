import { Roll } from './RollText';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    LINGER_DAYS,
    PARACETAMOL,
    PARACETAMOL_DAY_MG,
    PARACETAMOL_SOURCE,
    lastNightOf,
    lastTaken,
    lingering,
    nightTotal,
    paracetamolMg,
    sessionEnd,
    takenAs,
} from '../lib/advice';
import { isCareSearch } from '../lib/care';
import { cnHidesDose } from '../lib/cnControlled';
import {
    convertAmount,
    doseText as amountText,
    fmtAmount,
    fmtDose,
    isPerKg,
    loadCombos,
    loadDetail,
    nameOf,
    search,
    unitText,
    type ComboMatrix,
    type Detail,
    type IndexEntry,
} from '../lib/data';
import { LABEL_PLACES, TIER_TONE, labelPlace, railOf } from '../lib/doseBands';
import { useFeatures } from '../lib/features';
import { dateLocale, phraseList, roaName, tr } from '../lib/i18n';
import { SESSION_GAP, STOMACHS, namesOf, newId, sessionsOf, useJournal, type Ingestion, type Stomach } from '../lib/journal';
import { RANK, VERDICT, checkPair, sameDrug, type PairResult } from '../lib/mix';
import { packDosesToLog, pureDoseOf, weighedTextOf, type PackLogItem } from '../lib/packs';
import { medicinesOf, packsOf, usePerson, type Pack, type PackItem } from '../lib/person';
import { formatWeight, useWeight } from '../lib/store';
import { STOMACH_DELAY, clockBy, courseForDose, formatMinutes, latestOf } from '../lib/time';
import { useUpdateHeld } from '../lib/update';
import { takenDaily, wordingOf } from '../lib/wording';
import { useRailPress } from '../hooks/useRailPress';
import { absorbedText } from './Absorption';
import { useNavHeldAway } from './BottomNav';
import { CareNote } from './CareNote';
import { ClockDial } from './ClockDial';
import { DangerAsk } from './DangerAsk';
import { bandOf } from './IngestionForm';
import { Alert, ChevronDown, Clock, Close, Plus } from './icons';
import { gramsText } from './JournalNotes';
import LevelRail from './LevelRail';
import { Link } from './Link';
import { Molecule } from './Molecule';
import { headerAction, headerActionAccent } from './PageHeader';
import { RouteName } from './RouteName';
import { SearchField, listKeys } from './SearchField';
import { rowBleed } from './SettingsListItem';
import Switch from './Switch';
import Tick from './Tick';

/* Dose packs: bundling doses regularly taken together (morning medicines,
   bedtime doses, a recurring pair) so they can be picked and logged all at
   once. Each item keeps its own route, amount, unit, estimate and purity,
   edited with the same controls as IngestionForm; when logging, stomach
   fullness, duration, session join, notes, and taken-by all carry through
   just like logging a single dose. */

const DAY = 24 * 3600_000;
const ROUTES = ['Oral', 'Sublingual', 'Insufflated', 'Smoked', 'Vaporized', 'Inhaled', 'Intravenous', 'Intramuscular', 'Rectal', 'Transdermal'];
const UNITS = ['mg', 'μg', 'g', 'mL', 'tabs', 'drinks', 'puffs'];
const STOMACH_NAMES: Record<Stomach, string> = { empty: 'Empty', quarter: 'A little food', half: 'Half full', full: 'Full', very: 'Very full' };
const BAND_NAMES: Record<string, string> = {
    below: 'Below threshold',
    under: 'Below the source’s levels',
    over: 'Above the source’s levels',
    threshold: 'Threshold',
    light: 'Light',
    common: 'Common',
    strong: 'Strong',
    heavy: 'Heavy',
    extreme: 'Extreme',
};

interface DraftItem {
    key: string;
    substance: string;
    name: string;
    route: string;
    /** What was weighed (same as IngestionForm): with purity, pure dose is weighed × purity / 100. */
    doseText: string;
    unit: string;
    estimate: boolean;
    purityText: string;
    /** Still on fallback defaults waiting for catalogue Detail to arrive. */
    autoRoute?: boolean;
    autoUnit?: boolean;
}

function toLocalInput(t: number) {
    const d = new Date(t);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const minuteOfDay = (t: number) => {
    const d = new Date(t);
    return d.getHours() * 60 + d.getMinutes();
};

function atMinute(m: number) {
    const d = new Date();
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    return d.getTime() > Date.now() + 3600_000 ? d.getTime() - DAY : d.getTime();
}

function whenText(t: number) {
    const hm = toLocalInput(t).slice(11);
    if (Math.abs(Date.now() - t) < 60_000) return tr('Now');
    const day = new Date(t).toDateString();
    if (day === new Date().toDateString()) return tr('Today {0}', { 0: hm });
    if (day === new Date(Date.now() - DAY).toDateString()) return tr('Yesterday {0}', { 0: hm });
    return `${new Date(t).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })} ${hm}`;
}

const parseNum = (s: string) => {
    const t = s.trim();
    if (t === '') return null;
    return Number(t.replace(',', '.'));
};

const parsePurity = (s: string) => {
    const t = s.trim();
    if (t === '') return null;
    return Number(t.replace(',', '.').replace('%', ''));
};

const validDoseText = (s: string) => {
    const n = parseNum(s);
    return n === null || (Number.isFinite(n) && n >= 0);
};

const validPurityText = (s: string) => {
    const p = parsePurity(s);
    return p === null || (Number.isFinite(p) && p > 0 && p <= 100);
};

function routesOf(detail?: Detail): string[] {
    const seen: string[] = [];
    for (const r of detail?.doseRows ?? []) if (!seen.includes(r.roa)) seen.push(r.roa);
    for (const r of detail?.durationRows ?? []) if (!seen.includes(r.roa)) seen.push(r.roa);
    return seen;
}

/** One item inside PackEditor, using the exact same controls as IngestionForm:
 *  route chips, amount input + unit chips, draggable dose scale, previous
 *  doses, per-kg note, estimate switch and purity. */
function PackItemEditor({
    it,
    entry,
    det,
    ingestions,
    onChange,
    onRemove,
}: {
    it: DraftItem;
    entry?: IndexEntry;
    det?: Detail;
    ingestions: Ingestion[];
    onChange: (patch: Partial<DraftItem>) => void;
    onRemove: () => void;
}) {
    const weight = useWeight();
    const subRoutes = routesOf(det);
    const routeChoices =
        entry && !det
            ? it.route
                ? [it.route]
                : []
            : [...new Set([...(subRoutes.length ? subRoutes : ROUTES.slice(0, 6)), ...(it.route ? [it.route] : [])])];
    const row = det?.doseRows.find(r => r.roa === it.route);
    const unitChoices = [...new Set([row?.unit, ...UNITS, it.unit].filter(Boolean) as string[])];
    const shown = entry ? nameOf(entry) : it.name;

    const typed = parseNum(it.doseText);
    const purity = parsePurity(it.purityText);
    const purityOk = validPurityText(it.purityText);
    const doseOk = validDoseText(it.doseText) && purityOk;
    const dose = pureDoseOf(it.doseText, it.purityText);

    const effectiveUnit = it.unit || row?.unit || 'mg';
    const inRowUnit = row && dose != null && doseOk ? convertAmount(dose, effectiveUnit, row.unit, weight.kg) : null;
    const mass = effectiveUnit.split('/')[0].trim();
    const perKgLine =
        weight.kg && dose != null && doseOk && dose > 0 && /^(g|mg|μg|µg)$/.test(mass) && !isPerKg(effectiveUnit)
            ? tr('{0} {1}/kg at {2}', { 0: fmtAmount(dose / weight.kg), 1: effectiveUnit, 2: formatWeight(weight.kg, weight.unit) })
            : null;
    const band = row && inRowUnit != null ? bandOf(row, inRowUnit) : null;
    const place = row && inRowUnit != null ? labelPlace(row, inRowUnit) : null;
    const rail = useMemo(() => (row?.segments ? railOf(row) : null), [row]);

    const slideTo = (el: HTMLElement, clientX: number) => {
        if (!rail || !row) return;
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (clientX - r.left - 1) / Math.max(1, r.width - 2)));
        const [llo, lhi] = [Math.log10(rail.domain[0]), Math.log10(rail.domain[1])];
        const raw = 10 ** (llo + p * (lhi - llo));
        const v = Math.min(rail.hi, Math.max(rail.lo, Math.round(raw / rail.step) * rail.step));
        const decimals = rail.step >= 1 ? 0 : rail.step >= 0.1 ? 1 : 2;
        const pure = parseFloat(v.toFixed(decimals));
        onChange({
            doseText: String(purity && purityOk ? parseFloat(((pure * 100) / purity).toPrecision(4)) : pure),
            ...(it.unit !== row.unit ? { unit: row.unit } : {}),
        });
    };
    const beforeSlide = useRef({ doseText: it.doseText, unit: it.unit });
    const railPress = useRailPress({
        begin: () => {
            beforeSlide.current = { doseText: it.doseText, unit: it.unit };
            (document.activeElement as HTMLElement | null)?.blur?.();
        },
        to: slideTo,
        undo: () => onChange({ doseText: beforeSlide.current.doseText, unit: beforeSlide.current.unit }),
        tap: false,
    });

    const before = useMemo(() => {
        if (!it.substance || !it.route) return [];
        const seen = new Set<string>();
        const out: { dose: number; unit: string; purity?: number }[] = [];
        for (const i of [...ingestions].sort((a, b) => b.time - a.time)) {
            if (i.substance !== it.substance || i.route !== it.route || i.dose == null) continue;
            const weighed = i.purity ? parseFloat(((i.dose * 100) / i.purity).toPrecision(6)) : i.dose;
            const k = `${weighed}|${i.unit}|${i.purity ?? ''}`;
            if (seen.has(k)) continue;
            seen.add(k);
            out.push({ dose: weighed, unit: i.unit, ...(i.purity ? { purity: i.purity } : {}) });
            if (out.length >= 5) break;
        }
        return out;
    }, [it.substance, it.route, ingestions]);

    const label = 'block text-xs font-medium text-[var(--text-muted)] mb-1.5';
    const chip = (on: boolean) => `chip ${on ? 'chip-on' : 'chip-static'}`;
    const amountId = `pack-item-amount-${it.key}`;
    const purityId = `pack-item-purity-${it.key}`;

    return (
        <div className="mb-5 pb-5 border-b-(length:--hairline) border-[var(--border)] last:border-b-0 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-[var(--text)]">
                    {entry && <Molecule id={entry.id} form={entry.form} size="xs" />}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{shown}</span>
                </span>
                <button
                    type="button"
                    className="btn-ghost !size-8 !p-0"
                    aria-label={tr('Remove {0}', { 0: shown })}
                    onClick={onRemove}
                >
                    <Close size={16} />
                </button>
            </div>

            <div>
                <span className={label}>{tr('Route')}</span>
                <div className="flex min-h-8 flex-wrap items-center gap-2" role="group" aria-label={tr('Route')}>
                    {routeChoices.map(r => (
                        <button
                            type="button"
                            key={r}
                            className={chip(it.route === r)}
                            aria-pressed={it.route === r}
                            onClick={() => {
                                const nextUnit = det?.doseRows.find(d => d.roa === r)?.unit;
                                onChange({
                                    route: r,
                                    ...(!it.doseText && nextUnit && it.unit === row?.unit ? { unit: nextUnit } : {}),
                                });
                            }}
                        >
                            <RouteName roa={r} swatch={det?.doseRows.find(d => d.roa === r)?.swatch} />
                        </button>
                    ))}
                </div>
            </div>

            <div>
                <label className={label} htmlFor={amountId}>
                    {tr('Amount')}
                </label>
                <input
                    id={amountId}
                    className={`input-base w-full text-lg tabular-nums ${it.doseText ? 'is-inked' : ''}`}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={tr('Amount of {0}', { 0: shown })}
                    placeholder={tr('Optional')}
                    value={it.doseText}
                    aria-invalid={!validDoseText(it.doseText)}
                    onChange={e => onChange({ doseText: e.target.value })}
                />
                <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label={tr('Unit')}>
                    {unitChoices.map(u => (
                        <button
                            type="button"
                            key={u}
                            className={chip((it.unit || row?.unit) === u)}
                            aria-pressed={(it.unit || row?.unit) === u}
                            onClick={() => onChange({ unit: u })}
                        >
                            {tr(u, undefined, 'unit')}
                        </button>
                    ))}
                </div>
                {row?.segments && rail && inRowUnit != null && !cnHidesDose(entry?.id) && (
                    <div
                        className="mt-2 cursor-grab select-none active:cursor-grabbing"
                        style={{ touchAction: 'pan-y' }}
                        {...railPress}
                    >
                        <LevelRail
                            zones={row.label ? undefined : rail.zones}
                            domain={rail.domain}
                            breakFrom={rail.breakFrom}
                            value={Math.min(Math.max(inRowUnit, rail.domain[0]), rail.domain[1])}
                            band={row.segments.common ? { low: row.segments.common[0], high: row.segments.common[1] } : { low: inRowUnit, high: inRowUnit }}
                            label={place ? tr(LABEL_PLACES[place]) : band ? tr(BAND_NAMES[band]) : undefined}
                            tone={band ? TIER_TONE[band] : place ? 'text-[var(--text)]' : ''}
                        />
                    </div>
                )}
                {before.length > 0 && (
                    <div className="mt-3">
                        <span className={label}>{tr('Previous doses')}</span>
                        <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Previous doses')}>
                            {before.map(b => {
                                const on = typed === b.dose && it.unit === b.unit && (purity ?? undefined) === b.purity;
                                return (
                                    <button
                                        type="button"
                                        key={`${b.dose}|${b.unit}|${b.purity ?? ''}`}
                                        className={`${chip(on)} tabular-nums`}
                                        aria-pressed={on}
                                        onClick={() =>
                                            onChange({
                                                doseText: String(b.dose),
                                                unit: b.unit,
                                                purityText: b.purity ? String(b.purity) : '',
                                            })
                                        }
                                    >
                                        {fmtAmount(b.dose)} {tr(b.unit, undefined, 'unit')}
                                        {b.purity ? ` ${b.purity}%` : ''}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
                {perKgLine && (
                    <p className="mt-2 text-xs tabular-nums text-[var(--text-muted)]">
                        <Roll text={perKgLine} />
                    </p>
                )}
                {row && isPerKg(row.unit) && !weight.kg && (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">{tr('Doses for this are per kilogram. With your body weight set in Settings, you can see how this amount compares.')}</p>
                )}
                {row?.absorbed && (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                        {tr('{0} of a dose taken this way reaches the blood.', { 0: absorbedText(row.absorbed).replace(/^./, c => c.toUpperCase()) })}
                    </p>
                )}
                <label className="mt-3 flex items-center justify-between gap-3 text-sm text-[var(--text)]">
                    <span>{tr('Estimate')}</span>
                    <Switch checked={it.estimate} onChange={estimate => onChange({ estimate })} label={tr('The amount is a guess')} />
                </label>
                <label className="mt-3 flex items-center justify-between gap-3 text-sm text-[var(--text)]" htmlFor={purityId}>
                    <span>{tr('Purity')}</span>
                    <span className="flex items-center gap-1.5">
                        <input
                            id={purityId}
                            className={`input-base w-20 text-end tabular-nums ${it.purityText ? 'is-inked' : ''}`}
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder="100"
                            value={it.purityText}
                            onChange={e => onChange({ purityText: e.target.value })}
                            aria-invalid={!purityOk}
                        />
                        <span className="text-[var(--text-muted)]">%</span>
                    </span>
                </label>
                {purity != null && purityOk && purity < 100 && typed != null && dose != null && (
                    <p className="mt-1.5 text-xs tabular-nums text-[var(--text-muted)]">
                        <Roll text={tr('{0} {1} of it is the substance itself, and that is what’s logged.', { 0: fmtAmount(dose), 1: tr(effectiveUnit, undefined, 'unit') })} />
                    </p>
                )}
            </div>
        </div>
    );
}

/** Creates or edits a dose pack. Uses the same controls as IngestionForm so
 *  picking how and how much works identically everywhere. */
export function PackEditor({
    index,
    byId,
    initial,
    onSave,
    onCancel,
    saveLabel,
    autoFocus = true,
}: {
    index: IndexEntry[] | null;
    byId: Map<string, IndexEntry>;
    initial?: { id?: string; name?: string; items?: PackItem[] };
    onSave: (pack: Omit<Pack, 'at'>) => void;
    onCancel: () => void;
    saveLabel?: string;
    autoFocus?: boolean;
}) {
    const { data } = useJournal();
    const { person } = usePerson();
    const uid = useId();
    useUpdateHeld();

    const [id] = useState(() => initial?.id ?? newId());
    const [name, setName] = useState(() => initial?.name ?? '');
    const [items, setItems] = useState<DraftItem[]>(() =>
        (initial?.items ?? []).map(item => ({
            key: newId(),
            substance: item.substance,
            name: item.name,
            route: item.route || 'Oral',
            doseText: weighedTextOf(item.dose, item.purity),
            unit: item.unit || 'mg',
            estimate: !!item.estimate,
            purityText: item.purity != null ? String(item.purity) : '',
        })),
    );
    const [q, setQ] = useState('');
    const [active, setActive] = useState(0);
    const [details, setDetails] = useState<Record<string, Detail>>({});

    const itemIds = useMemo(() => [...new Set(items.map(x => x.substance).filter(s => byId.has(s)))], [items, byId]);
    useEffect(() => {
        for (const sub of itemIds) {
            if (details[sub]) continue;
            loadDetail(sub)
                .then(d => {
                    setDetails(prev => ({ ...prev, [d.id]: d }));
                    const rs = routesOf(d);
                    const firstRoute = rs[0];
                    const firstUnit = d.doseRows.find(r => r.roa === firstRoute)?.unit ?? d.doseRows[0]?.unit;
                    setItems(prev =>
                        prev.map(it => {
                            if (it.substance !== d.id || (!it.autoRoute && !it.autoUnit)) return it;
                            const nextRoute = it.autoRoute && firstRoute ? firstRoute : it.route;
                            const nextUnit = it.autoUnit ? (d.doseRows.find(r => r.roa === nextRoute)?.unit ?? firstUnit ?? it.unit) : it.unit;
                            return {
                                ...it,
                                route: nextRoute,
                                unit: nextUnit,
                                autoRoute: false,
                                autoUnit: false,
                            };
                        }),
                    );
                })
                .catch(() => {});
        }
    }, [itemIds, details]);

    // Most recent logged dose per substance, for smart defaults when adding.
    const lastBySubstance = useMemo(() => {
        const m = new Map<string, Ingestion>();
        for (const i of [...data.ingestions].sort((a, b) => b.time - a.time)) {
            if (!m.has(i.substance)) m.set(i.substance, i);
        }
        return m;
    }, [data.ingestions]);

    // Quick-add suggestions: daily medicines first, then recently logged substances,
    // excluding what is already in the pack.
    const quick = useMemo(() => {
        const inPack = new Set(items.map(i => i.substance));
        const seen = new Set<string>();
        const out: { substance: string; name: string; shown: string; last?: Ingestion }[] = [];
        for (const m of medicinesOf(person)) {
            if (inPack.has(m.id) || seen.has(m.id)) continue;
            seen.add(m.id);
            const e = byId.get(m.id);
            out.push({ substance: m.id, name: e?.name ?? m.name, shown: e ? nameOf(e) : m.name, last: lastBySubstance.get(m.id) });
            if (out.length >= 8) return out;
        }
        for (const [sub, last] of lastBySubstance.entries()) {
            if (inPack.has(sub) || seen.has(sub)) continue;
            seen.add(sub);
            const e = byId.get(sub);
            out.push({ substance: sub, name: e?.name ?? last.name, shown: e ? nameOf(e) : last.name, last });
            if (out.length >= 8) break;
        }
        return out;
    }, [items, person, byId, lastBySubstance]);

    const hits = useMemo(() => (index && q.trim() ? search(index, q, 7).filter(h => !h.entry.learn).slice(0, 5) : []), [index, q]);
    useEffect(() => setActive(0), [q]);

    const addItem = (substance: string, fallbackName: string) => {
        const key = newId();
        const last = lastBySubstance.get(substance);
        const det = details[substance];
        const rs = routesOf(det);
        const defaultRoute = last?.route || rs[0] || 'Oral';
        const defaultUnit = last?.unit || det?.doseRows.find(r => r.roa === defaultRoute)?.unit || det?.doseRows[0]?.unit || 'mg';
        const waitingDetail = !last && !det && byId.has(substance);
        setItems(prev => [
            ...prev,
            {
                key,
                substance,
                name: fallbackName,
                route: defaultRoute,
                doseText: weighedTextOf(last?.dose ?? null, last?.purity),
                unit: defaultUnit,
                estimate: !!last?.estimate,
                purityText: last?.purity != null ? String(last.purity) : '',
                ...(waitingDetail ? { autoRoute: true, autoUnit: true } : {}),
            },
        ]);
        setQ('');
    };

    const setItem = (key: string, patch: Partial<DraftItem>) => {
        setItems(prev =>
            prev.map(it =>
                it.key === key
                    ? {
                          ...it,
                          ...patch,
                          ...('route' in patch ? { autoRoute: false } : {}),
                          ...('unit' in patch || 'doseText' in patch ? { autoUnit: false } : {}),
                      }
                    : it,
            ),
        );
    };

    const canSave = !!name.trim() && items.length > 0 && items.every(it => validDoseText(it.doseText) && validPurityText(it.purityText));
    const label = 'block text-xs font-medium text-[var(--text-muted)] mb-1.5';

    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={e => {
                e.preventDefault();
                if (!canSave) return;
                onSave({
                    id,
                    name: name.trim(),
                    items: items.map(it => {
                        const purity = parsePurity(it.purityText);
                        const dose = pureDoseOf(it.doseText, it.purityText);
                        return {
                            substance: it.substance,
                            name: byId.get(it.substance)?.name ?? it.name,
                            route: it.route || 'Oral',
                            dose,
                            unit: it.unit || 'mg',
                            ...(it.estimate ? { estimate: true } : {}),
                            ...(purity != null && purity > 0 && purity < 100 && dose != null ? { purity } : {}),
                        };
                    }),
                });
            }}
        >
            <div>
                <label className={label} htmlFor={`${uid}-name`}>
                    {tr('Pack name')}
                </label>
                <input
                    id={`${uid}-name`}
                    className={`input-base w-full ${name ? 'is-inked' : ''}`}
                    placeholder={tr('e.g. Morning medicines, Bedtime')}
                    autoComplete="off"
                    autoFocus={autoFocus}
                    value={name}
                    onChange={e => setName(e.target.value)}
                />
            </div>

            <div>
                <span className={label}>{tr('Doses in this pack')}</span>
                {items.map(it => (
                    <PackItemEditor
                        key={it.key}
                        it={it}
                        entry={byId.get(it.substance)}
                        det={details[it.substance]}
                        ingestions={data.ingestions}
                        onChange={patch => setItem(it.key, patch)}
                        onRemove={() => setItems(prev => prev.filter(x => x.key !== it.key))}
                    />
                ))}

                <SearchField
                    value={q}
                    onChange={setQ}
                    label={tr('Add a substance')}
                    placeholder={items.length ? tr('Add another substance') : tr('Add a substance')}
                    listId={`${uid}-results`}
                    activeId={
                        q.trim()
                            ? active < hits.length
                                ? `${uid}-opt-${hits[active].entry.id}`
                                : `${uid}-opt-custom`
                            : undefined
                    }
                    onKeyDown={e => {
                        if (!q.trim()) {
                            if (e.key === 'Enter') e.preventDefault();
                            return;
                        }
                        listKeys(e, hits.length + 1, active, setActive, n =>
                            n < hits.length ? addItem(hits[n].entry.id, hits[n].entry.name) : addItem(q.trim(), q.trim()),
                        );
                    }}
                />
                {!q.trim() && quick.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {quick.map(s => (
                            <button
                                type="button"
                                key={s.substance}
                                className="chip chip-static gap-1.5 text-[var(--text)] hover:bg-[var(--surface-hover)]"
                                onClick={() => addItem(s.substance, s.name)}
                            >
                                {s.shown}
                                {s.last?.dose != null && (
                                    <span className="font-normal tabular-nums text-[var(--text-muted)]">
                                        {s.last.estimate ? '~' : ''}
                                        {fmtDose(s.last.dose)} {unitText(s.last.unit)}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                )}
                {isCareSearch(q) && <CareNote q={q} />}
                {q.trim() && (
                    <div className="mt-2 flex flex-col" id={`${uid}-results`} role="listbox">
                        {hits.map((h, i) => (
                            <button
                                type="button"
                                key={h.entry.id}
                                id={`${uid}-opt-${h.entry.id}`}
                                role="option"
                                aria-selected={i === active}
                                className={`flex items-center gap-3 py-2 text-start text-sm text-[var(--text)] rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] -mx-2 px-2 ${i === active ? 'bg-[var(--surface-hover)]' : ''}`}
                                onClick={() => addItem(h.entry.id, h.entry.name)}
                            >
                                <Molecule id={h.entry.id} form={h.entry.form} size="xs" />
                                <span className="min-w-0 flex-1">{nameOf(h.entry)}</span>
                            </button>
                        ))}
                        <button
                            type="button"
                            id={`${uid}-opt-custom`}
                            role="option"
                            aria-selected={active === hits.length}
                            className={`py-2 text-start text-sm text-[var(--text-muted)] rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] -mx-2 px-2 ${active === hits.length ? 'bg-[var(--surface-hover)]' : ''}`}
                            onClick={() => addItem(q.trim(), q.trim())}
                        >
                            {tr('Add “{0}” as written', { 0: q.trim() })}
                        </button>
                    </div>
                )}
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                    {tr('Each medicine keeps its own route and usual amount. You can skip an item or adjust an amount each time you log the pack.')}
                </p>
            </div>

            <div className="flex items-center gap-3 pt-1">
                <button type="submit" className="btn-primary" disabled={!canSave}>
                    {saveLabel ?? tr('Save')}
                </button>
                <button type="button" className="btn-secondary" onClick={onCancel}>
                    {tr('Cancel')}
                </button>
            </div>
        </form>
    );
}

/** Logging a saved pack of doses all at once, or creating/editing packs
 *  right from the journal's dose form. */
export function PackForm({
    index,
    byId,
    initial,
    initialTime,
    joinByDefault,
    onLog,
    onCancel,
}: {
    index: IndexEntry[] | null;
    byId: Map<string, IndexEntry>;
    /** Pack id to open selected on, or `'new'` to open the new-pack editor directly. */
    initial?: string;
    /** When taken, to begin with: now unless given. */
    initialTime?: number;
    /** Added from inside a session: joins it unless told otherwise. */
    joinByDefault?: boolean;
    onLog: (doses: (Omit<Ingestion, 'id'> & { who?: string })[]) => void;
    onCancel: () => void;
}) {
    const { data } = useJournal();
    const { person, savePack, removePack } = usePerson();
    const feat = useFeatures();
    const uid = useId();
    const packs = useMemo(() => packsOf(person), [person]);
    useNavHeldAway();
    useUpdateHeld();

    const openedNew = initial === 'new';
    const [chosen, setChosen] = useState<string | null>(
        !openedNew && initial && packs.some(p => p.id === initial) ? initial : !openedNew && packs.length === 1 ? packs[0].id : null,
    );
    const [draft, setDraft] = useState<{ id?: string; name?: string; items?: PackItem[] } | null>(openedNew || !packs.length ? {} : null);
    const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
    const [adjusting, setAdjusting] = useState(false);
    const [overrides, setOverrides] = useState<Record<number, string>>({});
    const [unitOverrides, setUnitOverrides] = useState<Record<number, string>>({});
    const [estimateOverrides, setEstimateOverrides] = useState<Record<number, boolean>>({});
    const [purityOverrides, setPurityOverrides] = useState<Record<number, string>>({});
    const [deleting, setDeleting] = useState(false);
    const [stomach, setStomach] = useState<Stomach | undefined>(undefined);
    const [time, setTime] = useState(() => initialTime ?? Date.now());
    const [dialOpen, setDialOpen] = useState(false);
    const [end, setEnd] = useState<number | undefined>(undefined);
    const [fresh, setFresh] = useState(!joinByDefault);
    const [extraNote, setExtraNote] = useState('');
    const [who, setWho] = useState('');
    const [naming, setNaming] = useState(false);
    const forOther = naming || !!who.trim();
    const names = useMemo(() => namesOf(data.others ?? []), [data.others]);

    const rawPack = chosen ? person.packs?.[chosen] : undefined;
    const pack = rawPack && !rawPack.gone ? rawPack : undefined;

    // Reset per-log selection, overrides and delete confirmation when switching packs.
    useEffect(() => {
        setExcluded(new Set());
        setAdjusting(false);
        setOverrides({});
        setUnitOverrides({});
        setEstimateOverrides({});
        setPurityOverrides({});
        setDeleting(false);
    }, [pack?.id, pack?.at]);

    const selectedItems: {
        index: number;
        item: PackItem;
        doseText: string;
        purityText: string;
        purity: number | null;
        dose: number | null;
        unit: string;
        estimate: boolean;
        ok: boolean;
    }[] = useMemo(() => {
        if (!pack) return [];
        return pack.items
            .map((item, idx) => {
                const purityText = idx in purityOverrides ? purityOverrides[idx] : item.purity != null ? String(item.purity) : '';
                const doseText = idx in overrides ? overrides[idx] : weighedTextOf(item.dose, item.purity);
                const unit = unitOverrides[idx] ?? item.unit;
                const estimate = idx in estimateOverrides ? estimateOverrides[idx] : !!item.estimate;
                const purity = parsePurity(purityText);
                const ok = validDoseText(doseText) && validPurityText(purityText);
                const dose = ok ? pureDoseOf(doseText, purityText) : null;
                return { index: idx, item, doseText, purityText, purity, dose, unit, estimate, ok };
            })
            .filter(x => !excluded.has(x.index));
    }, [pack, excluded, overrides, unitOverrides, estimateOverrides, purityOverrides]);

    const hasOral = selectedItems.some(x => /^oral$/i.test(x.item.route));
    const hasNonOral = selectedItems.some(x => !/^oral$/i.test(x.item.route));

    // ── session join & safety checks ──
    const [matrix, setMatrix] = useState<ComboMatrix>();
    const [details, setDetails] = useState<Record<string, Detail>>({});
    useEffect(() => {
        loadCombos()
            .then(setMatrix)
            .catch(() => {});
    }, []);

    const recent = useMemo(
        () => data.ingestions.filter(i => Math.abs(time - i.time) <= DAY && i.time <= time + 3600_000),
        [data.ingestions, time],
    );
    const meds = useMemo(() => (feat.on('medicines') ? medicinesOf(person).filter(m => byId.has(m.id)) : []), [person, byId, feat.on]);
    const older = useMemo(
        () => (!feat.on('lingering') ? [] : [...new Set(data.ingestions.filter(i => time - i.time > DAY && time - i.time <= LINGER_DAYS * DAY).map(i => i.substance))]),
        [data.ingestions, time, feat.on],
    );
    const neededIds = useMemo(
        () =>
            [...new Set([...selectedItems.map(x => x.item.substance), ...recent.map(i => i.substance), ...older, ...meds.map(m => m.id)])].filter(id => byId.has(id)),
        [selectedItems, recent, older, meds, byId],
    );
    useEffect(() => {
        for (const id of neededIds) {
            if (!details[id])
                loadDetail(id)
                    .then(d => setDetails(p => ({ ...p, [d.id]: d })))
                    .catch(() => {});
        }
    }, [neededIds, details]);

    const joins = useMemo(() => {
        const before = data.ingestions.filter(i => i.time <= time);
        if (!before.length) return null;
        const prev = sessionsOf(before)[0];
        return time - prev.end > SESSION_GAP ? null : prev;
    }, [data.ingestions, time]);
    const joinsOver = useMemo(() => {
        if (!joins) return false;
        if (joins.ingestions.some(i => time - i.time < DAY && !courseForDose(details[i.substance]?.durationRows, i))) return false;
        return time >= sessionEnd(joins, details, Infinity);
    }, [joins, time, details]);
    const joinsName = joins
        ? data.meta?.[joins.id]?.title ||
          phraseList([...new Set(joins.ingestions.map(i => i.substance))].map(x => (byId.get(x) && nameOf(byId.get(x)!)) || joins.ingestions.find(i => i.substance === x)!.name))
        : '';

    const paracetamol = useMemo(() => {
        if (!feat.on('paracetamol')) return null;
        const mineItems = selectedItems.filter(x => x.item.substance === PARACETAMOL);
        if (!mineItems.length) return null;
        let mine = 0;
        for (const x of mineItems) {
            if (x.dose != null && x.ok) {
                const mg = convertAmount(x.dose, x.unit || 'mg', 'mg');
                if (mg != null) mine += mg;
            }
        }
        const before = paracetamolMg(data.ingestions, time);
        return { mg: before.mg + mine, before: before.mg };
    }, [selectedItems, data.ingestions, time, feat.on]);

    const warnings = useMemo(() => {
        const out: { key: string; tone: 'danger' | 'warning'; text: string; link?: { label: string; href: string } }[] = [];
        const shownFor = (sub: string, fallback: string) => (byId.get(sub) ? nameOf(byId.get(sub)!) : fallback);

        if (paracetamol && paracetamol.mg > PARACETAMOL_DAY_MG) {
            out.push({
                key: 'paracetamol',
                tone: 'danger',
                text: tr('With this dose, you’d have {0} of paracetamol in 24 hours, more than the 4 g limit for adults. Too much can damage your liver. Get medical advice now.', {
                    0: gramsText(paracetamol.mg),
                }),
                link: { label: PARACETAMOL_SOURCE.name, href: PARACETAMOL_SOURCE.href },
            });
        }

        if (feat.on('limits')) {
            const grouped = new Map<string, { name: string; items: typeof selectedItems }>();
            for (const x of selectedItems) {
                const g = grouped.get(x.item.substance) ?? { name: shownFor(x.item.substance, x.item.name), items: [] };
                g.items.push(x);
                grouped.set(x.item.substance, g);
            }
            for (const [sub, g] of grouped.entries()) {
                const limit = person.limits[sub];
                if (!limit) continue;
                if (limit.max && limit.unit) {
                    const night = nightTotal(data.ingestions, sub, time, limit.unit);
                    let mine = 0;
                    for (const x of g.items) {
                        if (x.dose != null && x.ok) {
                            const c = convertAmount(x.dose, x.unit || limit.unit, limit.unit);
                            if (c != null) mine += c;
                        }
                    }
                    const total = night.total + mine;
                    if (total > limit.max) {
                        out.push({
                            key: `limit-max-${sub}`,
                            tone: 'warning',
                            text: tr('Your limit for {2} is {0} {1} per session. With this dose, you’d be at {3} {1}.', {
                                0: fmtAmount(limit.max),
                                1: limit.unit,
                                2: g.name,
                                3: fmtAmount(total),
                            }),
                        });
                    }
                }
                if (limit.gap) {
                    const last = lastNightOf(data.ingestions, sub, time);
                    if (last != null && time - last < limit.gap * DAY) {
                        out.push({
                            key: `limit-gap-${sub}`,
                            tone: 'warning',
                            text: tr('You set {0} days between sessions of {1}. The last was {2} ago.', {
                                0: limit.gap,
                                1: g.name,
                                2: formatMinutes(Math.max(1, Math.round((time - last) / 60000))),
                            }),
                        });
                    }
                }
            }
        }

        const uniqueEntries: IndexEntry[] = [];
        const seenEntry = new Set<string>();
        for (const x of selectedItems) {
            const e = byId.get(x.item.substance);
            if (e && !seenEntry.has(e.id)) {
                seenEntry.add(e.id);
                uniqueEntries.push(e);
            }
        }

        const packPairs: PairResult[] = [];
        for (let i = 0; i < uniqueEntries.length; i++) {
            for (let j = i + 1; j < uniqueEntries.length; j++) {
                const a = uniqueEntries[i];
                const b = uniqueEntries[j];
                if (sameDrug(a, b)) {
                    out.push({
                        key: `pack-same-${a.id}+${b.id}`,
                        tone: 'danger',
                        text: tr('{0}: {1} + {2}. {3}', {
                            0: tr('Unsafe'),
                            1: nameOf(a),
                            2: nameOf(b),
                            3: tr('These are the same drug. Taken together the doses add up, and lithium can build up to a poisonous level.'),
                        }),
                    });
                    continue;
                }
                const p = checkPair(a, b, details[a.id], details[b.id], matrix);
                if (RANK[p.verdict] >= RANK.Caution) packPairs.push(p);
            }
        }
        packPairs.sort((x, y) => RANK[y.verdict] - RANK[x.verdict]);
        for (const p of packPairs) {
            const v = VERDICT[p.verdict];
            out.push({
                key: `pack-${p.a.id}+${p.b.id}`,
                tone: v.tone === 'danger' ? 'danger' : 'warning',
                text: tr('{0}: {1} + {2}. {3}', { 0: tr(v.label), 1: nameOf(p.a), 2: nameOf(p.b), 3: tr(v.meaning) }),
            });
        }

        const seenWarn = new Set<string>();
        for (const entry of uniqueEntries) {
            const detail = details[entry.id];
            const again = lastTaken(
                data.ingestions.filter(i => i.time <= time),
                entry.id,
                detail,
                time,
            );
            const same = again?.dose;
            const c = again?.course;
            const ago = same ? Math.max(1, Math.round((time - same.time) / 60000)) : 0;
            const longest = c ? latestOf(c) : 0;
            const level = wordingOf(detail) === 'level';
            const daily = takenDaily(detail ?? {}) || (entry.id !== 'alcohol' && meds.some(m => m.id === entry.id));
            if (again && same && (time - same.time <= DAY || (ago < longest && !level && !c?.fromHalfLife))) {
                const took = { 0: nameOf(entry), 1: same.dose != null ? ` (${amountText(same)})` : '', 2: formatMinutes(ago) };
                const say = () => {
                    if (!c || ago >= longest) return tr('You took {0}{1} {2} ago.', took);
                    if (level || (daily && ago >= c.over)) return tr('You took {0}{1} {2} ago. Take the next dose at the interval you were given: taken early, doses add up.', took);
                    if (c.fromHalfLife) return tr('You took {0}{1} {2} ago. By its half-life, some may still be in your body: taken early, doses add up.', took);
                    if (again.byBlood) return tr('You took {0}{1} {2} ago. There may still be alcohol in your blood until around {3}, so another drink adds to it.', { ...took, 3: clockBy(same.time + longest * 60_000, time) });
                    const lasts = { ...took, 3: formatMinutes(longest) };
                    if (!again.exact) return tr('You took {0}{1} {2} ago. There’s no data on how long it lasts by this route; by other routes, up to {3}. Another dose may add to what’s still active.', lasts);
                    return tr('You took {0}{1} {2} ago. It can last up to {3}, so another dose may add to what’s still active.', lasts);
                };
                out.push({ key: `redose-${entry.id}`, tone: 'warning', text: say() });
            }

            const twin = takenAs(recent, entry, byId, time);
            const twinMed = meds.map(m => byId.get(m.id)!).find(e => e.id !== entry.id && sameDrug(e, entry));
            if (twin) {
                out.push({
                    key: `twin-${entry.id}`,
                    tone: 'danger',
                    text: tr('You took {0}{1} {2} ago, and it’s the same drug as {3}. The doses add up, and lithium can build up to a poisonous level.', {
                        0: nameOf(byId.get(twin.substance)!),
                        1: twin.dose != null ? ` (${amountText(twin)})` : '',
                        2: formatMinutes(Math.max(1, Math.round((time - twin.time) / 60000))),
                        3: nameOf(entry),
                    }),
                });
            } else if (twinMed) {
                out.push({
                    key: `twin-med-${entry.id}`,
                    tone: 'danger',
                    text: tr('You take {0} every day, and it’s the same drug as {1}. If this is on top of it, the doses add up, and lithium can build up to a poisonous level.', {
                        0: nameOf(twinMed),
                        1: nameOf(entry),
                    }),
                });
            }

            const seenOther = new Set<string>();
            for (const i of recent) {
                const other = byId.get(i.substance);
                if (!other || sameDrug(other, entry) || seenEntry.has(other.id) || seenOther.has(other.id)) continue;
                seenOther.add(other.id);
                const p = checkPair(entry, other, detail, details[other.id], matrix);
                if (RANK[p.verdict] < RANK.Caution) continue;
                const wk = `24h-${entry.id}-${other.id}`;
                if (seenWarn.has(wk)) continue;
                seenWarn.add(wk);
                const v = VERDICT[p.verdict];
                out.push({
                    key: wk,
                    tone: v.tone === 'danger' ? 'danger' : 'warning',
                    text: tr('{0} between {1} and {2}, taken in the last 24 hours. {3}', {
                        0: tr(v.label),
                        1: nameOf(entry),
                        2: nameOf(other),
                        3: tr(v.meaning),
                    }),
                });
            }
            for (const m of meds) {
                const other = byId.get(m.id);
                if (!other || sameDrug(other, entry) || seenEntry.has(other.id) || seenOther.has(other.id)) continue;
                seenOther.add(other.id);
                const p = checkPair(entry, other, detail, details[other.id], matrix);
                if (RANK[p.verdict] < RANK.Caution) continue;
                const wk = `med-${entry.id}-${other.id}`;
                if (seenWarn.has(wk)) continue;
                seenWarn.add(wk);
                const v = VERDICT[p.verdict];
                out.push({
                    key: wk,
                    tone: v.tone === 'danger' ? 'danger' : 'warning',
                    text: tr('{0} between {1} and {2}, which you take every day. {3}', {
                        0: tr(v.label),
                        1: nameOf(entry),
                        2: nameOf(other),
                        3: tr(v.meaning),
                    }),
                });
            }
            const still = feat.on('lingering') ? lingering(data.ingestions, details, time, undefined, entry, byId) : [];
            for (const i of still) {
                const other = byId.get(i.substance);
                if (!other || sameDrug(other, entry) || seenEntry.has(other.id) || seenOther.has(other.id)) continue;
                seenOther.add(other.id);
                const p = checkPair(entry, other, detail, details[other.id], matrix);
                if (RANK[p.verdict] < RANK.Caution) continue;
                const wk = `still-${entry.id}-${other.id}`;
                if (seenWarn.has(wk)) continue;
                seenWarn.add(wk);
                const v = VERDICT[p.verdict];
                const agoMin = Math.round((time - i.time) / 60000);
                out.push({
                    key: wk,
                    tone: v.tone === 'danger' ? 'danger' : 'warning',
                    text: tr('{0} between {1} and {2}, taken {3} ago and probably still active. {4}', {
                        0: tr(v.label),
                        1: nameOf(entry),
                        2: nameOf(other),
                        3: formatMinutes(agoMin),
                        4: tr(v.meaning),
                    }),
                });
            }
        }
        return out;
    }, [selectedItems, paracetamol, feat.on, person.limits, data.ingestions, time, byId, details, matrix, meds, recent]);

    if (draft) {
        return (
            <PackEditor
                index={index}
                byId={byId}
                initial={draft}
                onSave={saved => {
                    savePack(saved);
                    setChosen(saved.id);
                    setDraft(null);
                }}
                onCancel={() => {
                    if (openedNew && !chosen) onCancel();
                    else if (packs.length) setDraft(null);
                    else onCancel();
                }}
            />
        );
    }

    const label = 'block text-xs font-medium text-[var(--text-muted)] mb-1.5';
    const chip = (active: boolean) => `chip ${active ? 'chip-on' : 'chip-static'}`;
    const mixIds = [...new Set(selectedItems.map(x => x.item.substance).filter(id => byId.has(id)))];
    const endOk = end == null || end > time;
    const canLog = !!pack && selectedItems.length > 0 && selectedItems.every(x => x.ok) && Number.isFinite(time) && endOk && (!naming || !!who.trim());

    const toggleItem = (idx: number) => {
        setExcluded(prev => {
            const next = new Set(prev);
            if (next.has(idx)) next.delete(idx);
            else next.add(idx);
            return next;
        });
    };

    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={e => {
                e.preventDefault();
                if (!pack || !canLog) return;
                const itemsToLog: PackLogItem[] = selectedItems.map(x => ({
                    item: x.item,
                    dose: x.dose,
                    unit: x.unit,
                    estimate: x.estimate,
                    purity: x.purity != null && x.purity > 0 && x.purity < 100 ? x.purity : null,
                }));
                onLog(
                    packDosesToLog({
                        packName: pack.name,
                        items: itemsToLog,
                        time,
                        startsNew: !!joins && fresh,
                        extraNote,
                        stomach: hasOral ? stomach : undefined,
                        end: end != null && end > time ? end : undefined,
                        who: who.trim() || undefined,
                        byId,
                    }),
                );
            }}
        >
            <div>
                <span className={label}>{tr('Pack')}</span>
                <div className="flex flex-wrap gap-2">
                    {packs.map(p => (
                        <button type="button" key={p.id} className={chip(chosen === p.id)} aria-pressed={chosen === p.id} onClick={() => setChosen(p.id)}>
                            {p.name}
                        </button>
                    ))}
                    <button
                        type="button"
                        className="chip !bg-transparent !text-[var(--accent-ink)] shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--accent-ink)_40%,transparent)] hover:!bg-[var(--accent-subtle)]"
                        onClick={() => setDraft({})}
                    >
                        <Plus size={14} strokeWidth={2} />
                        {tr('New pack')}
                    </button>
                </div>
            </div>

            {pack && (
                <>
                    <div>
                        <span className={label}>{tr('In this pack')}</span>
                        <div className="settings-section">
                            {pack.items.map((item, idx) => {
                                const on = !excluded.has(idx);
                                const entry = byId.get(item.substance);
                                const det = details[item.substance];
                                const row = det?.doseRows.find(r => r.roa === item.route);
                                const shown = entry ? nameOf(entry) : item.name;
                                const purityText = idx in purityOverrides ? purityOverrides[idx] : item.purity != null ? String(item.purity) : '';
                                const doseText = idx in overrides ? overrides[idx] : weighedTextOf(item.dose, item.purity);
                                const curUnit = unitOverrides[idx] ?? item.unit;
                                const curEstimate = idx in estimateOverrides ? estimateOverrides[idx] : !!item.estimate;
                                const unitChoices = [...new Set([row?.unit, ...UNITS, curUnit].filter(Boolean) as string[])];
                                const typed = parseNum(doseText);
                                const purity = parsePurity(purityText);
                                const purityOk = validPurityText(purityText);
                                const pureDose = validDoseText(doseText) && purityOk ? pureDoseOf(doseText, purityText) : null;
                                const doseStr = pureDose != null && Number.isFinite(pureDose) ? `${curEstimate ? '~' : ''}${fmtAmount(pureDose)} ${unitText(curUnit)}` : '—';
                                const purityId = `${uid}-adj-purity-${idx}`;
                                return (
                                    <div key={`${item.substance}-${idx}`} className="py-1">
                                        <button
                                            type="button"
                                            role="checkbox"
                                            aria-checked={on}
                                            className={`w-full min-h-11 flex items-center gap-3 py-2 text-start ${rowBleed} ${on ? '' : 'opacity-45'}`}
                                            onClick={() => toggleItem(idx)}
                                        >
                                            <Tick on={on} size={18} />
                                            {entry && <Molecule id={entry.id} form={entry.form} size="xs" />}
                                            <span className="min-w-0 flex-1">
                                                <span className={`block text-sm text-[var(--text)] [overflow-wrap:anywhere] ${on ? 'font-medium' : 'line-through'}`}>{shown}</span>
                                                <span className="block text-xs text-[var(--text-muted)]">{roaName(item.route)}</span>
                                            </span>
                                            {!adjusting && <span className="shrink-0 text-sm tabular-nums text-[var(--text-muted)]">{doseStr}</span>}
                                        </button>
                                        {adjusting && on && (
                                            <div className="ps-8 pb-3">
                                                <input
                                                    className={`input-base w-full text-lg tabular-nums ${doseText ? 'is-inked' : ''}`}
                                                    inputMode="decimal"
                                                    autoComplete="off"
                                                    aria-label={tr('Amount of {0}', { 0: shown })}
                                                    placeholder={tr('Optional')}
                                                    value={doseText}
                                                    aria-invalid={!validDoseText(doseText)}
                                                    onChange={e => setOverrides(prev => ({ ...prev, [idx]: e.target.value }))}
                                                />
                                                <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label={tr('Unit')}>
                                                    {unitChoices.map(u => (
                                                        <button
                                                            type="button"
                                                            key={u}
                                                            className={chip(curUnit === u)}
                                                            aria-pressed={curUnit === u}
                                                            onClick={() => setUnitOverrides(prev => ({ ...prev, [idx]: u }))}
                                                        >
                                                            {tr(u, undefined, 'unit')}
                                                        </button>
                                                    ))}
                                                </div>
                                                <label className="mt-3 flex items-center justify-between gap-3 text-sm text-[var(--text)]">
                                                    <span>{tr('Estimate')}</span>
                                                    <Switch
                                                        checked={curEstimate}
                                                        onChange={v => setEstimateOverrides(prev => ({ ...prev, [idx]: v }))}
                                                        label={tr('The amount is a guess')}
                                                    />
                                                </label>
                                                <label className="mt-3 flex items-center justify-between gap-3 text-sm text-[var(--text)]" htmlFor={purityId}>
                                                    <span>{tr('Purity')}</span>
                                                    <span className="flex items-center gap-1.5">
                                                        <input
                                                            id={purityId}
                                                            className={`input-base w-20 text-end tabular-nums ${purityText ? 'is-inked' : ''}`}
                                                            inputMode="decimal"
                                                            autoComplete="off"
                                                            placeholder="100"
                                                            value={purityText}
                                                            onChange={e => setPurityOverrides(prev => ({ ...prev, [idx]: e.target.value }))}
                                                            aria-invalid={!purityOk}
                                                        />
                                                        <span className="text-[var(--text-muted)]">%</span>
                                                    </span>
                                                </label>
                                                {purity != null && purityOk && purity < 100 && typed != null && pureDose != null && (
                                                    <p className="mt-1.5 text-xs tabular-nums text-[var(--text-muted)]">
                                                        <Roll text={tr('{0} {1} of it is the substance itself, and that is what’s logged.', { 0: fmtAmount(pureDose), 1: tr(curUnit, undefined, 'unit') })} />
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        <p className="mt-1.5 flex flex-wrap gap-4 text-xs">
                            <button type="button" className="link-button !text-[var(--text-muted)]" onClick={() => setAdjusting(a => !a)}>
                                {adjusting ? tr('Done') : tr('Adjust amounts')}
                            </button>
                            <button
                                type="button"
                                className="link-button !text-[var(--text-muted)]"
                                onClick={() => setDraft({ id: pack.id, name: pack.name, items: pack.items })}
                            >
                                {tr('Edit')}
                            </button>
                            <button type="button" className="link-button !text-[var(--text-muted)]" onClick={() => setDeleting(d => !d)}>
                                {tr('Delete')}
                            </button>
                        </p>
                        {deleting && (
                            <DangerAsk
                                className="mt-3"
                                title={tr('Delete “{0}”?', { 0: pack.name })}
                                message={tr('Doses you’ve already logged stay in your journal.')}
                                action={tr('Delete')}
                                onKeep={() => setDeleting(false)}
                                onConfirm={() => {
                                    const next = packs.find(p => p.id !== pack.id)?.id ?? null;
                                    removePack(pack.id);
                                    setChosen(next);
                                    setDeleting(false);
                                }}
                            />
                        )}
                    </div>

                    {/* Swallowed doses: how full the stomach was, identical to IngestionForm. */}
                    {hasOral && (
                        <div>
                            <span className={label}>{tr('Stomach fullness')}</span>
                            <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Stomach fullness')}>
                                {STOMACHS.map(f => (
                                    <button
                                        type="button"
                                        key={f}
                                        className={chip(stomach === f)}
                                        aria-pressed={stomach === f}
                                        onClick={() => setStomach(stomach === f ? undefined : f)}
                                    >
                                        {tr(STOMACH_NAMES[f])}
                                    </button>
                                ))}
                            </div>
                            {stomach && STOMACH_DELAY[stomach] > 0 && (
                                <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                                    {tr('It starts about {0} later than on an empty stomach, so wait longer before you think it isn’t working.', { 0: formatMinutes(STOMACH_DELAY[stomach]) })}
                                </p>
                            )}
                            {hasNonOral && stomach && (
                                <p className="mt-1 text-xs text-[var(--text-muted)]">{tr('Applies to swallowed doses in this pack.')}</p>
                            )}
                        </div>
                    )}

                    {/* When: same collapsible dial + taken over a period + session join as IngestionForm. */}
                    <div>
                        <div className="flex items-center justify-between gap-3">
                            <span className={`${label} !mb-0`}>{tr('Taken at')}</span>
                            <button
                                type="button"
                                className={`${dialOpen ? headerActionAccent : headerAction} -me-2.5 tabular-nums`}
                                aria-expanded={dialOpen}
                                onClick={() => setDialOpen(o => !o)}
                            >
                                <Clock size={16} />
                                <Roll text={whenText(time)} />
                                <ChevronDown size={15} className={`chev ${dialOpen ? 'rotate-180' : ''}`} />
                            </button>
                        </div>
                        <div className="disclosure" data-open={dialOpen} {...(dialOpen ? {} : { inert: '' })}>
                            <div className="disclosure-inner">
                                <div className="pt-3 pb-1">
                                    <ClockDial
                                        start={minuteOfDay(time)}
                                        onChange={m => setTime(atMinute(m))}
                                        onNow={() => setTime(Date.now())}
                                        isNow={Math.abs(Date.now() - time) < 60_000}
                                        course={null}
                                    />
                                    <label className="mt-3 flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                                        <span>{tr('Another day')}</span>
                                        <input
                                            id={`${uid}-time`}
                                            type="datetime-local"
                                            className="input-base w-auto text-sm tabular-nums is-inked"
                                            value={toLocalInput(time)}
                                            onChange={e => {
                                                const t = new Date(e.target.value).getTime();
                                                if (Number.isFinite(t)) setTime(t);
                                            }}
                                        />
                                    </label>
                                </div>
                            </div>
                        </div>
                        <label className="mt-4 flex items-center justify-between gap-3 text-sm text-[var(--text)]">
                            <span>{tr('Taken over a period')}</span>
                            <Switch
                                checked={end != null}
                                onChange={on => setEnd(on ? Math.min(time + 3600_000, Math.max(Date.now(), time + 15 * 60_000)) : undefined)}
                                label={tr('Taken over a period')}
                            />
                        </label>
                        {end != null && (
                            <div className="mt-2.5">
                                <div className="flex flex-wrap gap-2" role="group" aria-label={tr('For how long')}>
                                    {[15, 30, 60, 120, 180].map(m => (
                                        <button
                                            type="button"
                                            key={m}
                                            className={`${chip(end === time + m * 60_000)} tabular-nums`}
                                            aria-pressed={end === time + m * 60_000}
                                            onClick={() => setEnd(time + m * 60_000)}
                                        >
                                            {formatMinutes(m)}
                                        </button>
                                    ))}
                                </div>
                                <label className="mt-3 flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                                    <span>{tr('Until')}</span>
                                    <input
                                        type="datetime-local"
                                        className="input-base w-auto text-sm tabular-nums is-inked"
                                        value={toLocalInput(end)}
                                        aria-invalid={!endOk}
                                        onChange={e => {
                                            const t = new Date(e.target.value).getTime();
                                            if (Number.isFinite(t)) setEnd(t);
                                        }}
                                    />
                                </label>
                                {!endOk && <p className="mt-1.5 text-xs text-[var(--danger)]">{tr('The end has to be after it was started.')}</p>}
                            </div>
                        )}
                        {joins && !forOther && (
                            <div className="mt-4">
                                <label className="flex items-center justify-between gap-3 text-sm text-[var(--text)]">
                                    <span>{tr('Start a new session')}</span>
                                    <Switch checked={fresh} onChange={setFresh} label={tr('Start a new session')} />
                                </label>
                                <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                                    {joinsOver
                                        ? fresh
                                            ? tr('{0} is over, so this starts a new one.', { 0: joinsName })
                                            : tr('Added to {0}, which is over.', { 0: joinsName })
                                        : fresh
                                          ? tr('This starts a new one, apart from {0}.', { 0: joinsName })
                                          : tr('Added to {0}.', { 0: joinsName })}
                                </p>
                            </div>
                        )}
                    </div>

                    <div>
                        <label className={label} htmlFor={`${uid}-note`}>
                            {tr('Note')}
                        </label>
                        <textarea
                            id={`${uid}-note`}
                            rows={2}
                            className={`input-base w-full resize-none ${extraNote ? 'is-inked' : ''}`}
                            placeholder={tr('Where you got it, how it felt…')}
                            value={extraNote}
                            onChange={e => setExtraNote(e.target.value)}
                        />
                    </div>

                    {/* Whose doses: identical to IngestionForm. */}
                    <div>
                        <span className={label}>{tr('Taken by')}</span>
                        <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Taken by')}>
                            <button type="button" className={chip(!who.trim() && !naming)} aria-pressed={!who.trim() && !naming} onClick={() => (setWho(''), setNaming(false))}>
                                {tr('Me')}
                            </button>
                            {[...new Set([...names, ...(who.trim() && !naming ? [who.trim()] : [])])].map(n => (
                                <button type="button" key={n} className={chip(who.trim() === n && !naming)} aria-pressed={who.trim() === n && !naming} onClick={() => (setWho(n), setNaming(false))}>
                                    {n}
                                </button>
                            ))}
                            <button type="button" className={chip(naming)} aria-pressed={naming} onClick={() => (setNaming(true), setWho(''))}>
                                {tr('Someone else')}
                            </button>
                        </div>
                        {naming && (
                            <input
                                className={`input-base mt-2.5 w-full ${who ? 'is-inked' : ''}`}
                                autoFocus
                                autoComplete="off"
                                placeholder={tr('Their name')}
                                aria-label={tr('Their name')}
                                value={who}
                                onChange={e => setWho(e.target.value)}
                            />
                        )}
                        {forOther && <p className="mt-1.5 text-xs text-[var(--text-muted)]">{tr('Kept with the session, apart from your own doses: it doesn’t count towards your tolerance, stats or warnings.')}</p>}
                    </div>

                    {!forOther && paracetamol && paracetamol.mg > 0 && paracetamol.mg <= PARACETAMOL_DAY_MG && (
                        <p className="text-xs tabular-nums text-[var(--text-muted)]" role="status">
                            <Roll text={tr('With this dose: {0} of paracetamol in 24 hours. The adult limit is 4 g.', { 0: gramsText(paracetamol.mg) })} />{' '}
                            <a href={PARACETAMOL_SOURCE.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px]">
                                {PARACETAMOL_SOURCE.name}
                            </a>
                        </p>
                    )}

                    {!forOther && warnings.length > 0 && (
                        <div className="flex flex-col gap-2" role="status">
                            {warnings.map(w => (
                                <p key={w.key} className={`flex gap-2 text-sm leading-relaxed ${w.tone === 'danger' ? 'text-[var(--danger)]' : 'text-[var(--warning)]'}`}>
                                    <Alert size={16} className="mt-0.5 shrink-0" />
                                    <span>
                                        {w.text}
                                        {w.link && (
                                            <>
                                                {' '}
                                                <a href={w.link.href} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-[3px]">
                                                    {w.link.label}
                                                </a>
                                            </>
                                        )}
                                    </span>
                                </p>
                            ))}
                        </div>
                    )}

                    {mixIds.length > 1 && (
                        <p className="text-xs text-[var(--text-muted)]">
                            <Link to={{ page: 'mix', ids: mixIds }} className="underline underline-offset-[3px]">
                                {tr('Check interactions')}
                            </Link>
                        </p>
                    )}
                </>
            )}

            <div className="flex items-center gap-3 pt-1">
                <button type="submit" className="btn-primary" disabled={!canLog}>
                    {selectedItems.length > 1 ? tr('Log {0} doses', { 0: selectedItems.length }) : tr('Log it')}
                </button>
                <button type="button" className="btn-secondary" onClick={onCancel}>
                    {tr('Cancel')}
                </button>
            </div>
        </form>
    );
}
