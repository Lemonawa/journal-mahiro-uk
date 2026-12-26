import { Roll } from '../components/RollText';
import Smooth from '../components/Smooth';
import { useSplit } from '../hooks/useWide';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useKept } from '../lib/spring';
import { GOING_DAYS, asOne, chartable, courseIn, goingOn, goingSession, sessionEnd, sessionOver } from '../lib/advice';
import { medicinesOf, usePerson } from '../lib/person';
import { loadCombos, loadDetail, type ComboMatrix, type Detail, type IndexEntry, convertAmount, doseText, fmtDose, unitText, nameOf as shownName } from '../lib/data';
import { wordingOf } from '../lib/wording';
import {
    RATINGS,
    clearPrefill,
    colorOf,
    historyOf,
    peekPrefill,
    othersOf,
    sessionsOf,
    useOthers,
    useJournal,
    type Ingestion,
    type OtherDose,
    type JournalData,
    type Prefill,
    type Session,
} from '../lib/journal';
import { RANK, VERDICT, checkPair, type PairResult } from '../lib/mix';
import { mechanismFor } from '../lib/mechanisms';
import WhyPair from '../components/WhyPair';
import { go, useOpenedFromLink } from '../lib/router';
import { useAccount } from '../lib/account';
import { isHrt, sparkleFrom, toast } from '../lib/eggs';
import { formatMinutes } from '../lib/time';
import CurveDrift from '../components/CurveDrift';
import { WeightLog } from '../components/WeightLog';
import { LevelLog } from '../components/LevelLog';
import { Feelings, useSessionFeels } from '../components/Feelings';
import { SummaryCopy } from '../components/SummaryCopy';
import { IngestionForm } from '../components/IngestionForm';
import { DoseLink } from '../components/DoseLink';
import { useFeature } from '../lib/features';
import type { JournalView } from '../lib/routes';
import { SHORTER, SubstanceInterval, dayNumber } from '../components/UsageTrend';
import { trendOf } from '../lib/intervals';
import { JournalOverview, OverviewWeight } from '../components/JournalOverview';
import { ShareNight } from '../components/ShareNight';
import { PackEditor, PackForm } from '../components/PackForm';
import { ProductForm } from '../components/ProductForm';
import { packFromSession } from '../lib/packs';
import { LimitEditor, ParacetamolLine, PatternNotes } from '../components/JournalNotes';
import { Link } from '../components/Link';
import PageHeader, { WIDE_COLUMN, headerAction, headerActionAccent } from '../components/PageHeader';
import Segmented from '../components/Segmented';
import IconPick from '../components/IconPick';
import Tabs, { useSwitchAnimation } from '../components/Tabs';
import { SpanDots } from '../components/SpanDots';
import { StackedBars, type Bucket } from '../components/StackedBars';
import { Odometer } from '../components/Odometer';
import { RollText } from '../components/RollText';
import { AlcoholLine } from '../components/AlcoholLine';
import { ShowMore } from '../components/ShowMore';
import { KeepNote } from '../components/KeepNote';
import { LoadSwatch, SessionChart, SessionChartLarge, loadColor, loadName, untimed, whereEach, whereLine, whereNote, whereSummary, type ChartDose } from '../components/SessionChart';
import { loadKindOf, loads, nightSpan, shaded, stacks } from '../lib/curve';
import { ToleranceChart, toleranceRows } from '../components/ToleranceChart';
import { TolerancePanel, zoneOf } from '../components/TolerancePanel';
import { levelAt } from '../lib/tolerance';
import { activeIngredientOf } from '../lib/traits';
import { useDetails as useDetailsOf } from '../lib/useIndex';
import { SessionMark } from '../components/SessionMark';
import { JournalCalendar } from '../components/JournalCalendar';
import { setJournalLook, useJournalLook } from '../lib/journal-look';
import { PlaceField } from '../components/PlaceField';
import { SessionMap } from '../components/SessionViews';
import { rowBleed } from '../components/SettingsListItem';
import { ChevronDown, ChevronRight, Close, Heart, Plus, Trash } from '../components/icons';
import { DangerAsk } from '../components/DangerAsk';
import { currentLang, dateLocale, isZh, phraseList, roaName, tr } from '../lib/i18n';
import { toPageTop } from '../lib/scroll';
import { SavePicture, usePictureLook, usePictureStyle, usePictures, withLook } from '../components/PictureExport';
import type { NightPicture as Picture, Status } from '../lib/picture';

/* The journal, as PsychonautWiki Journal lays its own out, in Oyama's hand:
   the page's title with Log on the right and the form folding open under
   it; then the session still going, on its clock, with what it holds that
   doesn't mix; then every session before it, newest first, one row each:
   a short line in the colour of each thing taken, as its curve is drawn,
   its name or its day, what was in it, and the time. A session opens to its
   own page: its doses, its total, its rating and notes. Stats sit beside
   the log: sessions month by month, the most used, and each substance's
   own history. */

const muted = 'text-[var(--text-muted)]';
const on = 'text-[var(--text)]';

export function clock(t: number) {
    const d = new Date(t);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dayLabel(t: number) {
    const d = new Date(t);
    const today = new Date();
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
    if (same(d, today)) return tr('Today');
    if (same(d, y)) return tr('Yesterday');
    return d.toLocaleDateString(dateLocale(), {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
    });
}

/** `round`: past an hour, in whole hours, to fit a narrow column. */
export function ago(t: number, now: number, round = false) {
    let m = Math.max(0, Math.round((now - t) / 60000));
    if (round && m >= 60) m = Math.round(m / 60) * 60;
    if (m < 1) return tr('just now');
    if (m < 60 * 48) return tr('{0} ago', { 0: formatMinutes(m) });
    const d = Math.round(m / 1440);
    return tr('{0} days ago', { 0: d });
}

/** The same span without "ago": "3 h", "5 days". */
export function since(t: number, now: number) {
    const m = Math.max(0, Math.round((now - t) / 60000));
    if (m < 1) return tr('just now');
    return m < 60 * 48 ? formatMinutes(m) : tr('{0} days', { 0: Math.round(m / 1440) });
}

const unitOf = unitText;
const amountOf = (i: Ingestion) => doseText(i);

/** Ticks every minute, so "now" and "2 h ago" stay true while the page is
 *  open, and catches up at once when the page comes back into view. */
export function useNow() {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const tick = () => setNow(Date.now());
        const t = window.setInterval(tick, 60_000);
        const seen = () => document.visibilityState === 'visible' && tick();
        document.addEventListener('visibilitychange', seen);
        return () => {
            window.clearInterval(t);
            document.removeEventListener('visibilitychange', seen);
        };
    }, []);
    return now;
}

/** The details of every catalogue substance in these doses, as they load. */
export function useDetails(ingestions: Ingestion[], byId: Map<string, IndexEntry>) {
    return useTimes(ingestions, byId).details;
}

/** The same, and whether any are still on their way: until they're in, a page
 *  can't say how long something lasts, so it doesn't say that it's over. */
export function useTimes(ingestions: Ingestion[], byId: Map<string, IndexEntry>, index?: IndexEntry[] | null) {
    const [details, setDetails] = useState<Record<string, Detail>>({});
    // One that wouldn't load isn't waited for, but it's asked for again once
    // there's a connection.
    const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
    const [tries, setTries] = useState(0);
    useEffect(() => {
        const again = () => {
            setFailed(new Set());
            setTries(t => t + 1);
        };
        window.addEventListener('online', again);
        return () => window.removeEventListener('online', again);
    }, []);
    const ids = useMemo(() => [...new Set(ingestions.map(i => i.substance).filter(s => byId.has(s)))], [ingestions, byId]);
    useEffect(() => {
        for (const id of ids)
            if (!details[id])
                loadDetail(id)
                    .then(d => setDetails(p => ({ ...p, [d.id]: d })))
                    .catch(() => setFailed(p => (p.has(id) ? p : new Set(p).add(id))));
    }, [ids, details, tries]);
    // Without the catalogue, none of them is known to be in it yet.
    return { details, waiting: ingestions.length > 0 && (index === null || ids.some(id => !details[id] && !failed.has(id))) };
}

/** The sessions still going on, the newest first (lib/advice.ts, goingOn), and
 *  as one: what they hold (`live`, null when nothing is going on), its doses
 *  for the words, and those the chart has room for. `waiting` while it isn't
 *  known yet how long they last. */
export function useGoing(sessions: Session[], byId: Map<string, IndexEntry>, index: IndexEntry[] | null, now: number, color: (id: string) => string) {
    const { person } = usePerson();
    const daily = useMemo(() => new Set(medicinesOf(person).map(m => m.id)), [person]);
    const hour = Math.floor(now / 3600_000);
    const recent = useMemo(() => sessions.filter(s => hour * 3600_000 - s.end < GOING_DAYS * 86_400_000).flatMap(s => s.ingestions), [sessions, hour]);
    const { details, waiting: loading } = useTimes(recent, byId, index);
    const known = (s: Session) => !loading || (!!index && s.ingestions.every(i => details[i.substance] || !byId.has(i.substance)));
    const going = goingOn(sessions, details, now, known, daily, byId);
    const live = going.length ? asOne(going) : null;
    const doses = live ? chartDoses(live, details, color) : [];
    const fits = chartable(going, now);
    return { going, live, details, doses, charted: doses.filter(d => fits(d.id)), waiting: going.length ? !known(going[0].session) : loading };
}

/** Whether the app is in its dark theme just now: a picture is drawn in the theme it's made in. */
const dark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

/** Timed only by its half-life: its times are the level's, estimated. */
const halfLifeOnly = (d?: Detail) => !!d?.durationRows.length && d.durationRows.every(r => r.halfLife);

/** Saves a dose from the form: the journal's own, or, with a name
 *  (`who`), one logged for someone else. A dose that changes hands moves
 *  from the one list to the other. `was`: the dose being edited. */
export function useSaveDose() {
    const { add, update, remove } = useJournal();
    const others = useOthers();
    return (next: Omit<Ingestion, 'id'> & { id?: string; who?: string }, was?: Ingestion & { who?: string }) => {
        const { who, ...dose } = next;
        const name = who?.trim();
        if (name) {
            if (was && !was.who) remove(was.id);
            others.save({ ...dose, who: name, id: was && !was.who ? undefined : dose.id });
        } else if (was?.who) {
            others.remove(was.id);
            add({ ...dose, id: undefined });
        } else if (was) update({ ...dose, id: was.id } as Ingestion);
        else add(dose);
    };
}

/** `kg` is the body weight of whoever took them, null when it isn't known; left out, the reader's own. */
export function chartDoses(s: Session, details: Record<string, Detail>, colors: (id: string) => string, kg?: number | null): ChartDose[] {
    return s.ingestions.map(i => {
        const d = details[i.substance];
        // Its own route's, or the longest any route lasts (a General row, or
        // the infobox's Oral row for a dose logged another way).
        const course = courseIn(s, i, details, kg);
        const row = d?.doseRows.find(r => r.roa === i.route);
        const common = row?.segments?.common;
        // In the row's own unit: 0.1 mg of LSD is 100 µg against its µg doses.
        const amount = i.dose != null && row ? convertAmount(i.dose, i.unit, row.unit) : null;
        const strength = amount != null && common ? amount / ((common[0] + common[1]) / 2) : 1;
        return { id: i.id, time: i.time, color: colors(i.substance), course, strength, label: (d && shownName(d)) || i.name, group: i.substance, load: loadKindOf(d?.category), category: d?.category, wording: wordingOf(d) };
    });
}

export { sessionEnd, sessionOver };

export function pairsOf(s: Session, byId: Map<string, IndexEntry>, details: Record<string, Detail>, matrix?: ComboMatrix): PairResult[] {
    const ids = [...new Set(s.ingestions.map(i => i.substance).filter(id => byId.has(id)))];
    const out: PairResult[] = [];
    for (let a = 0; a < ids.length; a++)
        for (let b = a + 1; b < ids.length; b++)
            out.push(checkPair(byId.get(ids[a])!, byId.get(ids[b])!, details[ids[a]], details[ids[b]], matrix));
    return out.sort((x, y) => RANK[y.verdict] - RANK[x.verdict]);
}

const TONE_TEXT: Record<string, string> = {
    danger: 'text-[var(--danger)]',
    warning: 'text-[var(--warning)]',
    info: 'text-[var(--status-info)]',
    positive: 'text-[var(--positive)]',
    neutral: 'text-[var(--text-muted)]',
};

/* ── one dose, as a row that opens to be edited ─────────────────────── */

function DoseRow({
    i,
    index,
    byId,
    open,
    onToggle,
    color,
    inProduct = false,
    showRoute = false,
    status,
}: {
    i: Ingestion;
    index: IndexEntry[] | null;
    byId: Map<string, IndexEntry>;
    open: boolean;
    onToggle: () => void;
    color: string;
    /** One ingredient of a product or item of a pack: the header says when and what. */
    inProduct?: boolean;
    /** Shown under the name inside a group whose items have different routes. */
    showRoute?: boolean;
    /** Where this substance is now, in words, in a session still going. */
    status?: { note: string; over: boolean };
}) {
    const { remove } = useJournal();
    const openKept = useKept(open);
    const saveDose = useSaveDose();
    const { remove: removeOther } = useOthers();
    const entry = byId.get(i.substance);
    return (
        <div>
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                className={`${rowBleed} ${inProduct ? 'min-h-10 py-2' : 'min-h-14 py-3'} flex items-start gap-3 text-start ${open ? 'bg-[var(--surface-hover)]' : ''}`}
            >
                {/* Its curve's colour: which line on the chart above is this one. */}
                <span className="mt-[0.4375rem] size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
                <span className="flex-1 min-w-0">
                    <span className={`block text-sm ${inProduct ? '' : 'font-medium'} ${on} [overflow-wrap:anywhere]`}>{(entry && shownName(entry)) || i.name}</span>
                    {/* Where it is now, in its curve's colour: the chart's reading, in words. */}
                    {status && (
                        <span
                            className={`mt-1 inline-block rounded-full px-2 py-px text-xs tabular-nums ${status.over ? muted : on}`}
                            style={{ background: status.over ? 'var(--surface-muted)' : `color-mix(in oklch, ${color} 16%, transparent)` }}
                        >
                            <Roll text={status.note} />
                        </span>
                    )}
                    {!inProduct && (
                        <span className={`mt-1 flex flex-wrap items-baseline gap-x-2.5 text-xs tabular-nums ${muted}`}>
                            <span>{i.end ? `${clock(i.time)}–${clock(i.end)}` : clock(i.time)}</span>
                            <span>{roaName(i.route)}</span>
                            {i.note && <span className="truncate max-w-[14rem]">{i.note}</span>}
                        </span>
                    )}
                    {inProduct && showRoute && <span className={`mt-0.5 block text-xs ${muted}`}>{roaName(i.route)}</span>}
                </span>
                <span className={`shrink-0 text-sm tabular-nums ${i.dose != null ? `${on} font-medium` : muted}`}>{amountOf(i)}</span>
                <ChevronDown size={16} className={`chev ${muted} mt-0.5 shrink-0 ${open ? 'rotate-180' : ''}`} />
            </button>
            <div className="disclosure disclosure-bleed" data-open={open} {...(open ? {} : { inert: '' })}>
                <div className="disclosure-inner">
                    {openKept && (
                        <div className="pt-3 pb-5">
                            <IngestionForm
                                index={index}
                                byId={byId}
                                editing={i}
                                onSave={next => {
                                    saveDose({ ...i, ...next, id: i.id }, i);
                                    onToggle();
                                }}
                                onCancel={onToggle}
                                onDelete={() => {
                                    if ('who' in i && i.who) removeOther(i.id);
                                    else remove(i.id);
                                    onToggle();
                                }}
                            />
                            {entry && (
                                <Link to={{ page: 'substance', id: entry.id }} className={`mt-4 inline-flex items-center gap-1 text-sm ${muted}`}>
                                    {tr('About {0}', { 0: shownName(entry) })}
                                    <ChevronRight size={15} />
                                </Link>
                            )}
                            <DoseLink i={i} />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

/** A session's doses, the latest first. The ingredients of one product
 *  taken at once (logged together, with the product as their note) sit
 *  under one heading that says how much of it, when and how, instead of
 *  each row saying it again. */
function DoseList({
    doses,
    index,
    byId,
    openRow,
    setOpenRow,
    color,
    statuses,
}: {
    doses: Ingestion[];
    index: IndexEntry[] | null;
    byId: Map<string, IndexEntry>;
    openRow: string | null;
    setOpenRow: (f: (o: string | null) => string | null) => void;
    color: (x: string) => string;
    /** Each substance's place on its course, by id: given while the session is going. */
    statuses?: Map<string, { note: string; over: boolean }>;
}) {
    const groups: Ingestion[][] = [];
    for (const i of [...doses].sort((a, b) => b.time - a.time)) {
        const last = groups[groups.length - 1];
        const head = last?.[0];
        // Same-route product/pack doses group within 60 s; mixed-route pack doses
        // only group when logged together at the same moment (< 1 s apart).
        if (head && i.note && head.note === i.note && Math.abs(head.time - i.time) < (head.route === i.route ? 60_000 : 1_000)) last.push(i);
        else groups.push([i]);
    }
    const row = (i: Ingestion, inProduct = false, showRoute = false) => (
        <DoseRow
            key={i.id}
            i={i}
            index={index}
            byId={byId}
            color={color(i.substance)}
            inProduct={inProduct}
            showRoute={showRoute}
            status={statuses?.get(i.substance)}
            open={openRow === i.id}
            onToggle={() => setOpenRow(o => (o === i.id ? null : i.id))}
        />
    );
    return (
        <div className="settings-section">
            {groups.map(g => {
                if (g.length === 1) return row(g[0]);
                const sameRoute = g.every(x => x.route === g[0].route);
                const start = Math.min(...g.map(i => i.time));
                const end = Math.max(0, ...g.map(i => i.end ?? 0));
                return (
                    <div key={g[0].id} className="pt-2 pb-1.5">
                        {/* The product or pack, on the same line as the names under it start. */}
                        <div className="flex items-baseline justify-between gap-3 ps-[1.375rem] pe-7 pb-0.5">
                            <span className={`text-sm font-medium ${on} [overflow-wrap:anywhere]`}>{g[0].note}</span>
                            <span className={`shrink-0 text-xs tabular-nums ${muted}`}>
                                {end > start ? `${clock(start)}–${clock(end)}` : clock(start)}
                                {sameRoute ? <>&ensp;{roaName(g[0].route)}</> : null}
                            </span>
                        </div>
                        {[...g].sort((a, b) => a.time - b.time).map(i => row(i, true, !sameRoute))}
                    </div>
                );
            })}
        </div>
    );
}

/* ── what a session holds that doesn't mix ──────────────────────────── */

/** `across`: they're of more than one session, as listed above it. */
export function Interactions({ pairs, across = false }: { pairs: PairResult[]; across?: boolean }) {
    const shown = pairs.filter(p => p.verdict !== 'Unknown' || pairs.length <= 3);
    if (!shown.length) return null;
    // What each verdict means, said once under the list, not on every row.
    const verdicts = [...new Set(shown.map(p => p.verdict))];
    const worst = VERDICT[shown[0].verdict];
    const list = (
        <div className="settings-section">
            {shown.map(p => {
                const v = VERDICT[p.verdict];
                // Why it's serious, folded under the pair, the same text the
                // mix checker gives (lib/mechanisms.ts).
                const why = mechanismFor(p.a, p.b, p.verdict);
                return (
                    <div key={`${p.a.id}+${p.b.id}`} className={why ? 'py-1' : ''}>
                        <Link
                            to={{ page: 'mix', ids: [p.a.id, p.b.id] }}
                            className={`w-full min-h-11 flex items-center gap-3 py-2 text-start no-underline ${rowBleed}`}
                        >
                            <span className={`flex-1 min-w-0 text-sm ${on}`}>
                                {shownName(p.a)} + {shownName(p.b)}
                            </span>
                            <span className={`text-sm font-semibold shrink-0 ${TONE_TEXT[v.tone]}`}>{tr(v.label)}</span>
                            <ChevronRight size={16} className={`${muted} shrink-0 opacity-70`} />
                        </Link>
                        {why && <WhyPair why={why} />}
                    </div>
                );
            })}
            <div className={`pt-2 space-y-1 text-xs ${muted}`}>
                {verdicts.map(k => (
                    <p key={k}>
                        <span className={`font-medium ${TONE_TEXT[VERDICT[k].tone]}`}>{tr(VERDICT[k].label)}</span>
                        {tr(': ')}
                        {tr(VERDICT[k].meaning)}
                    </p>
                ))}
                <p>{across ? tr('Every combination of what’s listed above, most serious first.') : tr('Every combination in this session, most serious first.')}</p>
            </div>
        </div>
    );
    // Two at most read at a glance; more fold into one line.
    if (shown.length <= 2) return list;
    const names = [...new Map(shown.flatMap(p => [p.a, p.b]).map(e => [e.id, shownName(e)])).values()];
    return (
        <ShowMore
            summary={
                <>
                    <span className="flex-1 min-w-0">
                        <span className={`block text-sm ${on}`}>{tr('{0} combinations', { 0: shown.length })}</span>
                        <span className={`block text-xs ${muted} mt-0.5 truncate`}>{andList(names)}</span>
                    </span>
                    <span className={`text-sm font-semibold shrink-0 ${TONE_TEXT[worst.tone]}`}>{tr(worst.label)}</span>
                </>
            }
        >
            <div className="pb-2">{list}</div>
        </ShowMore>
    );
}

/* ── a session's mark and row ───────────────────────────────────────── */

/** "A", "A and B", "A, B and C". */
const andList = (xs: string[]) => phraseList(xs);

/** "24 Nov", or "24 Nov 2023" from another year. */
function shortDate(t: number) {
    const d = new Date(t);
    return d.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

export const substancesOf = (s: Session) => [...new Set(s.ingestions.map(i => i.substance))];
const nameOf = (x: string, s: Session | Ingestion[], byId: Map<string, IndexEntry>) =>
    (byId.get(x) && shownName(byId.get(x)!)) ?? (Array.isArray(s) ? s : s.ingestions).find(i => i.substance === x)?.name ?? x;

function SessionRow({ s, data, byId, now, selected, chosen }: { s: Session; data: JournalData; byId: Map<string, IndexEntry>; now?: number; selected?: boolean; chosen?: boolean }) {
    // Side by side, a session opens beside the list rather than sliding in
    // over it, and choosing another while one is open replaces it rather
    // than stacking up.
    const split = useSplit();
    const meta = data.meta?.[s.id] ?? {};
    const subs = substancesOf(s);
    const what = andList(subs.map(x => nameOf(x, s, byId)));
    // The session still going leads with what's in it and says how long it
    // has been going; a past one is found by its name or its day.
    const live = now !== undefined;
    const title = live ? what : meta.title || dayLabel(s.start);
    const sub = live ? tr('Started {0}, {1} in', { 0: clock(s.start), 1: since(s.start, now) }) : what;
    return (
        <Link
            to={{ page: 'journal', session: s.id }}
            move={split ? 'none' : undefined}
            replace={split && !!chosen}
            aria-current={selected ? 'page' : undefined}
            className={`relative w-full min-h-16 flex items-center gap-3 py-3 text-start no-underline ${rowBleed} ${selected ? 'hover:!bg-transparent' : ''}`}
            style={{ '--divider-inset': '2.75rem' } as CSSProperties}
        >
            <SessionMark colors={subs.map(x => colorOf(data, x))} />
            <span className="flex-1 min-w-0">
                <span className={`flex items-center gap-1.5 text-sm font-medium ${on}`}>
                    <span className="truncate">{title}</span>
                    {meta.favorite && <Heart size={14} fill="currentColor" className={`${muted} shrink-0`} label={tr('Favourite')} />}
                </span>
                <span className={`block text-xs ${muted} mt-0.5 truncate`}>{sub}</span>
            </span>
            {!live && <span className={`text-xs tabular-nums ${muted} shrink-0`}>{meta.title ? shortDate(s.start) : clock(s.start)}</span>}
            <ChevronRight size={16} className={`${muted} shrink-0 opacity-70`} />
        </Link>
    );
}

/** Under the chart of the session still going: where each substance is now
 *  and about when it will be over, and what the chart is a picture of.
 *  `charted`: those drawn in it, when that isn't all of them. */
export function ChartCaption({ doses, charted = doses, now, waiting }: { doses: ChartDose[]; charted?: ChartDose[]; now: number; waiting?: boolean }) {
    const together = useFeature('together');
    const withShade = useFeature('shade');
    return (
        <ShowMore
            summary={
                <span className={`flex-1 min-w-0 text-sm ${on} ${waiting ? 'wait-quiet' : ''}`}>{waiting ? tr('Loading…') : whereSummary(doses, now)}</span>
            }
        >
        <div className="pb-3">
            {/* Each substance as one, all its doses together, says where it is. */}
            {whereEach(doses, now).map(w => (
                <p key={w.d.id} className={`flex items-baseline gap-2 text-sm ${on}`}>
                    {/* Its curve's colour, as in the dose list: which line is which. */}
                    <span className="size-2 shrink-0 translate-y-[-0.1em] rounded-full" style={{ background: w.d.color }} aria-hidden="true" />
                    <span>{whereLine(w, now)}</span>
                </p>
            ))}
            {!waiting && untimed(doses).map(d => (
                <p key={d.id} className={`flex items-baseline gap-2 text-sm ${on}`}>
                    <span className="size-2 shrink-0 translate-y-[-0.1em] rounded-full" style={{ background: d.color }} aria-hidden="true" />
                    <span>{tr('{0}: no data on duration', { 0: d.label ?? '' })}</span>
                </p>
            ))}
            {together && loads(charted).map(l => (
                <p key={l.kind} className={`text-sm ${on} mt-1`}>
                    <LoadSwatch kind={l.kind} />{' '}
                    <span className="font-medium" style={{ color: loadColor(l.kind) }}>
                        {tr('{0}, dashed: ', { 0: loadName(l.kind) })}
                    </span>
                    {l.kind === 'depressant'
                        ? tr('each against its own common dose, added up. Together they slow breathing more than any one curve shows.')
                        : tr('each against its own common dose, added up. Together they push the heart harder than any one curve shows.')}
                </p>
            ))}
            {stacks(charted).some(ds => ds.length > 1 && ds.some(d => d.course)) && (
                <p className={`text-sm ${on} mt-1`}>
                    {tr('Doses of the same thing are added into one curve: how much is in you against a common dose, not how strong it feels.')}
                </p>
            )}
            {stacks(doses).some(ds => ds.length > 1 && ds.some(d => charted.includes(d)) && (ds[0].category === 'Psychedelic' || ds[0].category === 'Empathogen')) && (
                <p className={`text-sm ${on} mt-1`}>
                    {tr('A redose of a psychedelic or MDMA does less than its curve shows: tolerance builds within hours.')}
                </p>
            )}
            {withShade && stacks(charted).some(ds => shaded(ds, nightSpan(charted, now, true).end)) && (
                <p className={`text-xs ${muted} mt-1`}>{tr('The paler part after a curve is when it may still be active.')}</p>
            )}
            <p className={`text-xs ${muted} mt-1`}>
                {charted.length > 0
                    ? tr('Curve height shows strength relative to the peak. Times are estimates based on typical durations and may differ for you.')
                    : tr('Times are estimates based on typical durations and may differ for you.')}
            </p>
        </div>
        </ShowMore>
    );
}

/** A heart, drawn as the icons are: a line, filled when on. Favourite
 *  sessions wear the same one as saved substances and the Saved tab. */
function Fave({ on: filled }: { on: boolean }) {
    return <Heart size={18} fill={filled ? 'currentColor' : 'none'} />;
}

/* ── the page ───────────────────────────────────────────────────────── */

export function Journal({
    index,
    byId,
    session,
    view,
    substance,
}: {
    index: IndexEntry[] | null;
    byId: Map<string, IndexEntry>;
    session?: string;
    view?: JournalView;
    substance?: string;
}) {
    // With room for both, the Log tab is the sessions and the one chosen side
    // by side, as Mail is: a session opened there is the Log with it chosen.
    const split = useSplit();
    const look = useJournalLook();
    if (substance) return <SubstanceHistory id={substance} byId={byId} />;
    if (session && !(split && look === 'list')) return <SessionPage id={session} index={index} byId={byId} />;
    return <JournalHome index={index} byId={byId} view={session ? 'log' : view} selected={session} />;
}

const JOURNAL_TAB_ORDER = ['overview', 'log', 'tolerance', 'weight', 'levels'] as const;
const JOURNAL_TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'log', label: 'Log' },
    { id: 'tolerance', label: 'Tolerance' },
    { id: 'weight', label: 'Weight' },
    { id: 'levels', label: 'Levels' },
] as const;

function JournalHome({ index, byId, view, selected }: { index: IndexEntry[] | null; byId: Map<string, IndexEntry>; view?: JournalView; selected?: string }) {
    const split = useSplit();
    const { data, add } = useJournal();
    const saveDose = useSaveDose();
    const now = useNow();
    // Opened from a substance's Log: the way back to it.
    const fromLink = useOpenedFromLink();
    const { account } = useAccount();
    const [prefill] = useState<Prefill | null>(() => peekPrefill());
    useEffect(() => clearPrefill(), []);
    const [adding, setAdding] = useState(!!prefill);
    const addingKept = useKept(adding);
    // The form for a product with several ingredients, in the dose form's
    // place: true, or the id of the one to open on (a liquid the form offered).
    const [product, setProduct] = useState<boolean | string>(false);
    // The form for a dose pack, in the dose form's place: true, or the pack's id.
    const [pack, setPack] = useState<boolean | string>(false);
    const [onlyStarred, setOnlyStarred] = useState(false);
    const levelsOn = useFeature('levels');
    const [matrix, setMatrix] = useState<ComboMatrix>();
    useEffect(() => {
        document.title = tr('Journal');
        loadCombos()
            .then(setMatrix)
            .catch(() => {});
    }, []);

    const sessions = useMemo(() => sessionsOf(data.ingestions), [data.ingestions]);
    const color = (s: string) => colorOf(data, s);
    const { going, live, details, doses, charted, waiting } = useGoing(sessions, byId, index, now, color);
    // The log as a list, a calendar (components/JournalCalendar.tsx) or a
    // map, kept on this device (lib/journal-look.ts).
    const look = useJournalLook();
    const previous = sessions.filter(s => (!onlyStarred || data.meta?.[s.id]?.favorite));
    // Each year its own heading once the record runs past this one.
    const years = new Map<number, Session[]>();
    for (const s of previous) {
        const y = new Date(s.start).getFullYear();
        if (!years.has(y)) years.set(y, []);
        years.get(y)!.push(s);
    }
    const thisYear = new Date().getFullYear();

    const count = sessions.length;
    // What's going on, at the top of Overview: each session with something
    // still active, one curve chart for them all, where each thing is, and
    // what mixes badly in one line. The rest is on their pages.
    const risky = live ? pairsOf(live, byId, details, matrix).filter(p => RANK[p.verdict] >= RANK.Caution) : [];
    // A pair with one from each session is on neither's page: Mix has it.
    const riskyIds = [...new Set(risky.flatMap(p => [p.a.id, p.b.id]))];
    const riskyIn = going.find(g => riskyIds.every(id => g.session.ingestions.some(i => i.substance === id)));
    const liveSection = live && (
        <section className="mb-9">
            <h2 className="group-heading mb-1">{tr('Current')}</h2>
            <div className="settings-section">
                {going.map(g => (
                    <SessionRow key={g.session.id} s={goingSession(g)} data={data} byId={byId} now={now} />
                ))}
            </div>
            <div className="mt-3">
                {charted.length > 0 && <SessionChart doses={charted} now={now} />}
                <ChartCaption doses={doses} charted={charted} now={now} waiting={waiting} />
                <AlcoholLine s={live} now={now} />
                <ParacetamolLine doses={live.ingestions} now={now} />
            </div>
            {/* What doesn't mix, as one line: the reasons are on the session's page. */}
            {risky.length > 0 && (
                <Link to={riskyIn ? { page: 'journal', session: riskyIn.session.id } : { page: 'mix', ids: riskyIds }} className={`w-full min-h-12 flex items-center gap-3 py-2.5 text-start no-underline ${rowBleed}`}>
                    <span className={`flex-1 min-w-0 truncate text-sm ${on}`}>
                        {risky.length === 1 ? `${shownName(risky[0].a)} + ${shownName(risky[0].b)}` : tr('{0} combinations', { 0: risky.length })}
                    </span>
                    <span className={`text-sm font-semibold shrink-0 ${TONE_TEXT[VERDICT[risky[0].verdict].tone]}`}>{tr(VERDICT[risky[0].verdict].label)}</span>
                    <ChevronRight size={16} className={`${muted} shrink-0 opacity-70`} />
                </Link>
            )}
        </section>
    );
    const tab = view ?? 'overview';
    // With nothing logged, Overview and Log have the same thing to say: it
    // stays as it is between them, its line carrying on, and only the
    // underline moves.
    const panel = tab === 'log' && count === 0 ? 'overview' : tab;
    const anim = useSwitchAnimation(tab, JOURNAL_TAB_ORDER, panel);
    // The Log as two panes ends flush with the bottom of the window: room
    // left under it pushed the right pane up off its place at the page's end.
    const paned = split && tab === 'log' && look === 'list' && previous.length > 0;
    /* The heading's line carries how the sessions are shown, at its
       end, drawn as one icon that opens out into the three. */
    const sessionsHead = (
        <div className="-mt-2 mb-1 flex items-center justify-between gap-3">
            <h2 className="group-heading">{onlyStarred ? tr('Favourites') : tr('Sessions')}</h2>
            <IconPick
                label={tr('Show sessions as')}
                options={[
                    { id: 'list', glyph: 'list', label: tr('List') },
                    { id: 'calendar', glyph: 'calendar', label: tr('Calendar', undefined, 'sessions') },
                    { id: 'map', glyph: 'map', label: tr('Map') },
                ]}
                value={look}
                onChange={setJournalLook}
                className="-me-2 -my-2"
            />
        </div>
    );
    return (
        <div className={paned ? '' : 'md:pb-32'}>
            <PageHeader
                title={tr('Journal')}
                backTo={fromLink}
                columnClassName={WIDE_COLUMN}
                subtitle={count ? (count === 1 ? tr('1 session') : tr('{0} sessions', { 0: count })) : account ? tr('Synced with your account') : tr('Only on this device')}
                actions={
                    <>
                        {count > 0 && view === 'log' && (
                            <button
                                type="button"
                                className={`${onlyStarred ? headerActionAccent : headerAction} tap-target`}
                                aria-pressed={onlyStarred}
                                onClick={() => setOnlyStarred(f => !f)}
                            >
                                <Fave on={onlyStarred} />
                                {tr('Favourites')}
                            </button>
                        )}
                        {view !== 'weight' && view !== 'levels' && (
                            <button
                                type="button"
                                className={`${adding ? headerAction : headerActionAccent} tap-target`}
                                aria-expanded={adding}
                                onClick={() => {
                                    if (!adding) {
                                        setProduct(false);
                                        setPack(false);
                                    }
                                    setAdding(a => !a);
                                }}
                            >
                                {adding ? <Close size={16} /> : <Plus size={16} />}
                                {adding ? tr('Close') : tr('Log')}
                            </button>
                        )}
                    </>
                }
            />
            <div className={`${WIDE_COLUMN} mt-3 ${paned ? '' : 'pb-10'}`}>
                {/* Log and Stats are two panels of the page, so they are tabs
                    like Settings': a strip across the column, straight under
                    the title, that the form opening below never moves. */}
                <Tabs
                    tabs={JOURNAL_TABS.filter(x => x.id !== 'levels' || levelsOn || view === 'levels').map(x => ({ ...x, label: tr(x.label, undefined, x.id === 'log' || x.id === 'overview' ? 'tab' : undefined) }))}
                    value={tab}
                    onChange={v => go(v === 'overview' ? { page: 'journal' } : { page: 'journal', view: v }, { replace: true })}
                    className={paned ? 'mb-3' : 'mb-6'}
                />
                <div className="disclosure disclosure-bleed" data-open={adding} {...(adding ? {} : { inert: '' })}>
                    <div className="disclosure-inner">
                        {addingKept && product && (
                            <div className="pb-8">
                                <ProductForm
                                    index={index}
                                    byId={byId}
                                    initial={typeof product === 'string' ? product : undefined}
                                    onLog={doses => {
                                        doses.forEach(d => add(d));
                                        setAdding(false);
                                        setProduct(false);
                                        toPageTop();
                                    }}
                                    onCancel={() => setProduct(false)}
                                />
                            </div>
                        )}
                        {addingKept && pack && (
                            <div className="pb-8">
                                <PackForm
                                    index={index}
                                    byId={byId}
                                    initial={typeof pack === 'string' ? pack : undefined}
                                    onLog={doses => {
                                        doses.forEach(d => saveDose(d));
                                        if (doses.some(d => !d.who && isHrt(d.substance))) {
                                            sparkleFrom(document.activeElement);
                                            toast(tr('Dose logged.'));
                                        }
                                        setAdding(false);
                                        toPageTop();
                                    }}
                                    onCancel={() => setPack(false)}
                                />
                            </div>
                        )}
                        {addingKept && !product && !pack && (
                            <div className="pb-8">
                                <IngestionForm
                                    index={index}
                                    byId={byId}
                                    initial={prefill ?? undefined}
                                    onProduct={id => {
                                        setPack(false);
                                        setProduct(id ?? true);
                                    }}
                                    onPack={id => {
                                        setProduct(false);
                                        setPack(id ?? true);
                                    }}
                                    onSave={i => {
                                        saveDose(i);
                                        if (isHrt(i.substance)) {
                                            sparkleFrom(document.activeElement);
                                            toast(tr('Dose logged.'));
                                        }
                                        setAdding(false);
                                        // Up to where the night is, to see it there.
                                        toPageTop();
                                    }}
                                    onCancel={() => setAdding(false)}
                                />
                            </div>
                        )}
                    </div>
                </div>

                <div key={panel} className={anim}>
                    {view === 'weight' ? (
                        <WeightLog />
                    ) : view === 'levels' ? (
                        <LevelLog />
                    ) : view === 'tolerance' ? (
                        <TolerancePanel byId={byId} now={now} names={x => nameOf(x, data.ingestions, byId)} since={since} />
                    ) : !view && count > 0 ? (
                        <JournalOverview now={now} current={liveSection} stats={<Stats byId={byId} now={now} />} />
                    ) : count === 0 ? (
                        adding ? null : (
                            <div className="flex flex-col items-center text-center pt-6 pb-10">
                                <CurveDrift />
                                <p className={`mt-6 text-sm font-medium ${on}`}>{tr('No doses logged yet')}</p>
                                <p className={`mt-1 text-sm ${muted} max-w-xs`}>
                                    {tr('Log what you take and when. You’ll be warned if you redose too soon or take things that don’t mix. Your journal stays on this device unless you sign up to sync it.')}
                                </p>
                                <button
                                    type="button"
                                    className="btn-primary mt-5"
                                    onClick={() => {
                                        setProduct(false);
                                        setPack(false);
                                        setAdding(true);
                                    }}
                                >
                                    {tr('Log a dose')}
                                </button>
                                {/* From the very first visit, while there's little to move. */}
                                <div className="mt-10 w-full text-start">
                                    <KeepNote />
                                </div>
                            </div>
                        )
                    ) : (
                        <>
                            {/* Below the session going on, which comes first. */}
                            <PatternNotes byId={byId} now={now} />
                            <KeepNote />

                            {!paned && sessionsHead}

                            {split && look === 'list' && previous.length > 0 ? (
                                <LogPanes head={sessionsHead} years={years} heading={(k, y) => (k === 0 && (y === thisYear || years.size === 1) ? '' : String(y))} data={data} byId={byId} index={index} selected={selected} />
                            ) : (
                            <Smooth>
                            {look === 'calendar' && previous.length > 0 ? (
                                <JournalCalendar
                                    sessions={previous}
                                    now={now}
                                    colors={s => substancesOf(s).map(color)}
                                    names={s => andList(substancesOf(s).map(x => nameOf(x, s, byId)))}
                                    parts={s => substancesOf(s).map(x => ({ name: nameOf(x, s, byId), color: color(x) }))}
                                    row={s => <SessionRow s={s} data={data} byId={byId} />}
                                    onlyStarred={onlyStarred}
                                />
                            ) : look === 'map' ? (
                                <SessionMap sessions={previous} data={data} />
                            ) : previous.length > 0 ? (
                                [...years.entries()].map(([y, list], k) => (
                                    <section key={y} className="mb-8">
                                        {/* This year's sit under the heading above. */}
                                        {!(k === 0 && (y === thisYear || years.size === 1)) && <h2 className="group-heading mb-1">{y}</h2>}
                                        <div className="settings-section">
                                            {list.map(s => (
                                                <SessionRow key={s.id} s={s} data={data} byId={byId} />
                                            ))}
                                        </div>
                                    </section>
                                ))
                            ) : onlyStarred ? (
                                <p className={`text-sm ${muted}`}>{tr('No favourites yet. Tap the heart on a session to add it here.')}</p>
                            ) : null}
                            </Smooth>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

/* ── one session ────────────────────────────────────────────────────── */

/** The Log on a wide screen: the sessions in a column on the left, the one
 *  chosen on the right, scrolling on its own under the journal's title. The
 *  chosen row's fill glides to the next one chosen, and coming to the Log the
 *  list narrows from the whole column into its own, all on the spring. */
function LogPanes({
    head,
    years,
    heading,
    data,
    byId,
    index,
    selected,
}: {
    /** The Sessions heading and its List, Calendar, Map pick, over the list
     *  alone, so the chosen session starts level with it. */
    head: React.ReactNode;
    years: Map<number, Session[]>;
    heading: (k: number, y: number) => string;
    data: JournalData;
    byId: Map<string, IndexEntry>;
    index: IndexEntry[] | null;
    selected?: string;
}) {
    const all = [...years.values()].flat();
    const open = selected ? all.find(x => x.id === selected || x.ingestions.some(i => i.id === selected))?.id : undefined;
    const left = useRef<HTMLDivElement>(null);
    const [fill, setFill] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
    useLayoutEffect(() => {
        const box = left.current;
        if (!box) return;
        const measure = () => {
            const row = box.querySelector<HTMLElement>('[aria-current="page"]');
            if (!row) return setFill(null);
            const a = box.getBoundingClientRect();
            const r = row.getBoundingClientRect();
            setFill({ top: r.top - a.top, left: r.left - a.left, width: r.width, height: r.height });
        };
        measure();
        const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
        ro?.observe(box);
        return () => ro?.disconnect();
    }, [open, years]);
    // The right pane runs from where it stands down to the bottom of the
    // window, and no further: a whole window tall, its foot hung below the
    // screen while the tabs were still in sight, and the end of a session
    // couldn't be reached. It grows as the page scrolls up under the title.
    const right = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const pane = right.current;
        const scroller = pane?.closest<HTMLElement>('.main-view');
        if (!pane || !scroller) return;
        const fit = () => {
            const h = scroller.getBoundingClientRect().bottom - pane.getBoundingClientRect().top;
            pane.style.height = `${Math.max(0, Math.round(h))}px`;
        };
        fit();
        scroller.addEventListener('scroll', fit, { passive: true });
        window.addEventListener('resize', fit);
        // and when something above it opens or closes (the Log form).
        const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
        const page = scroller.querySelector(':scope > .flex-1');
        if (page) ro?.observe(page);
        ro?.observe(scroller);
        return () => {
            scroller.removeEventListener('scroll', fit);
            window.removeEventListener('resize', fit);
            ro?.disconnect();
        };
    }, []);
    return (
        <div className="flex items-start">
            <div ref={left} className="relative w-[19rem] shrink-0 pe-5 pb-16">
                <div className="mt-2">{head}</div>
                {fill && (
                    <div
                        aria-hidden="true"
                        className="log-fill pointer-events-none absolute rounded-[var(--radius-md)] bg-[var(--surface-muted)]"
                        style={{ top: fill.top, left: fill.left, width: fill.width, height: fill.height }}
                    />
                )}
                {[...years.entries()].map(([y, list], k) => (
                    <section key={y} className="relative mb-8">
                        {heading(k, y) && <h2 className="group-heading mb-1">{heading(k, y)}</h2>}
                        <div className="settings-section">
                            {list.map(s => (
                                <SessionRow key={s.id} s={s} data={data} byId={byId} selected={s.id === open} chosen={!!open} />
                            ))}
                        </div>
                    </section>
                ))}
            </div>
            <div ref={right} className="sticky top-[var(--page-bar-h,0px)] h-[calc(100dvh-var(--page-bar-h,0px))] min-w-0 flex-1 overflow-y-auto overscroll-none scrollbar-hide border-s-(length:--hairline) border-[var(--border)]">
                {open ? (
                    <SessionPage key={open} id={open} index={index} byId={byId} pane />
                ) : (
                    <div className={`flex h-2/3 items-center justify-center px-8 text-center text-sm ${muted}`}>{tr('Choose a session on the left to see it here')}</div>
                )}
            </div>
        </div>
    );
}

function SessionPage({ id, index, byId, pane }: { id: string; index: IndexEntry[] | null; byId: Map<string, IndexEntry>; pane?: boolean }) {
    // In the Log's right-hand pane: its own column, no way back, no title-bar lights.
    const column = pane ? 'w-full px-8' : WIDE_COLUMN;
    const { data, add, setMeta } = useJournal();
    const { savePack } = usePerson();
    const saveDose = useSaveDose();
    const nowOn = useFeature('now');
    const packsOn = useFeature('packs');
    const { others: allOthers } = useOthers();
    const now = useNow();
    const sessions = useMemo(() => sessionsOf(data.ingestions), [data.ingestions]);
    // Its doses as last seen: when the dose its address names is deleted, the
    // page follows the rest of them rather than saying the session is gone.
    const seen = useRef<string[]>([]);
    const s =
        sessions.find(x => x.id === id || x.ingestions.some(i => i.id === id)) ??
        sessions.find(x => x.ingestions.some(i => seen.current.includes(i.id)));
    if (s) seen.current = s.ingestions.map(i => i.id);
    useEffect(() => {
        if (s && !s.ingestions.some(i => i.id === id)) go({ page: 'journal', session: s.id }, { replace: true });
    }, [s, id]);
    const meta = (s && data.meta?.[s.id]) || {};
    const felt = useSessionFeels(s, sessions);
    // Doses logged for the people who were there, by name.
    const theirs = useMemo(() => {
        const by = new Map<string, OtherDose[]>();
        for (const o of s ? othersOf(s, sessions, allOthers) : []) by.set(o.who, [...(by.get(o.who) ?? []), o]);
        return [...by.entries()];
    }, [s, sessions, allOthers]);
    // The newest session that has begun: one logged for later can be newer
    // still, and then its page needs to know whether this one is over.
    const begun = sessions.find(x => x.start <= Date.now());
    const known = useMemo(() => (s ? [...s.ingestions, ...(begun && begun.start < s.start ? begun.ingestions : [])] : []), [s, begun]);
    const { details, waiting } = useTimes(known, byId, index);
    // Every dose that may still leave tolerance at the session: up to its
    // end, from far enough back for the longest reset (2.5 months) to reach
    // the longest range, so switching ranges only stretches the same bars.
    const [tolDays, setTolDays] = useState<'30' | '90'>('30');
    const before = useMemo(
        () => (s ? data.ingestions.filter(i => i.time <= s.end && i.time >= s.end - (90 + 80) * 86_400_000) : []),
        [data.ingestions, s?.end], // eslint-disable-line react-hooks/exhaustive-deps
    );
    const tolDetails = useDetails(before, byId);
    const [matrix, setMatrix] = useState<ComboMatrix>();
    const [adding, setAdding] = useState(false);
    const addingKept = useKept(adding);
    // The form for a product with several ingredients, in the dose form's place.
    const [product, setProduct] = useState<boolean | string>(false);
    // The form for a dose pack, in the dose form's place.
    const [pack, setPack] = useState<boolean | string>(false);
    // Saving this session's doses as a new pack.
    const [savingPack, setSavingPack] = useState(false);
    const [savePackSeq, setSavePackSeq] = useState(0);
    const savingPackKept = useKept(savingPack);
    const [savedPackName, setSavedPackName] = useState<string | null>(null);
    const sessionPackItems = useMemo(() => (s ? packFromSession(s.ingestions, byId) : []), [s, byId]);
    const [openRow, setOpenRow] = useState<string | null>(null);
    const picturesOn = usePictures();
    const pictureStyle = usePictureStyle();
    const pictureLook = usePictureLook();
    useEffect(() => {
        loadCombos()
            .then(setMatrix)
            .catch(() => {});
    }, []);
    useEffect(() => {
        if (s) document.title = meta.title || dayLabel(s.start);
    }, [s, meta.title]);

    if (!s)
        return (
            <>
                <PageHeader title={tr('Session')} backTo={!pane} inPane={pane} columnClassName={column} />
                <div className={`${column} py-8 text-sm ${muted}`}>{tr('This session no longer exists.')}</div>
            </>
        );

    const color = (x: string) => colorOf(data, x);
    const totals = new Map<string, { name: string; sum: number; unit: string; n: number; mixed: boolean }>();
    for (const i of s.ingestions) {
        const k = i.substance;
        const t = totals.get(k) ?? { name: (byId.get(k) && shownName(byId.get(k)!)) || i.name, sum: 0, unit: i.unit, n: 0, mixed: false };
        t.n++;
        if (i.dose != null) {
            if (t.unit !== i.unit && t.sum) t.mixed = true;
            t.sum += i.dose;
            t.unit = i.unit;
        }
        totals.set(k, t);
    }
    const live = !sessionOver(s, details, now);
    // An earlier session can still be going on beside a newer one. What acts
    // on one alone is offered on that one's page alone: a feeling noted now
    // and sharing on the newest that has begun, the full screen on the newest.
    const newest = live && sessions[0]?.id === s.id;
    // Until it's known whether another is over, this page offers neither: what
    // appears a moment later is better than what goes while it's written in.
    const unsure = waiting && !!begun?.ingestions.some(i => !details[i.substance]);
    const other = begun && begun.id !== s.id && (unsure || !sessionOver(begun, details, now));
    const current = begun?.id === s.id ? live : newest && !other;

    /* The night as a picture (lib/picture.ts), drawn on this device: its
       doses round a dial or along a line (Settings, Features), each with
       its name, time and amount; the date; its substances' structures; what
       didn't mix, and the rating. Not the notes, which
       are written for oneself. The picture names the site, but not this
       page: its address is of no use to anyone else. */
    const picture = (): Picture => withLook(night(), pictureLook);
    const night = (): Picture => {
        const day = new Date(s.start);
        const span = `${clock(s.start)}${s.end - s.start > 60_000 ? `–${clock(s.end)}` : ''}`;
        const toneOf: Record<string, Status> = { danger: 'danger', warning: 'warning', info: 'info', positive: 'positive', neutral: 'muted' };
        const doses = [...s.ingestions].sort((a, b) => a.time - b.time);
        const nameOf = (id: string, fallback: string) => {
            const e = byId.get(id);
            return (e && shownName(e)) || fallback;
        };
        const substances = [...new Map(doses.map(i => [i.substance, i])).values()]
            .filter(i => byId.has(i.substance))
            .map(i => {
                const t = totals.get(i.substance);
                const own = doses.filter(x => x.substance === i.substance);
                const routes = [...new Set(own.map(x => x.route).filter(Boolean))];
                return {
                    id: i.substance,
                    name: nameOf(i.substance, i.name),
                    color: color(i.substance),
                    total: t && t.sum && !t.mixed ? `${fmtDose(t.sum)} ${unitOf(t.unit)}` : undefined,
                    route: routes.length === 1 ? roaName(routes[0]) : undefined,
                    doses: own.map(x => `${clock(x.time)} ${amountOf(x)}`.trim()),
                    words:
                        wordingOf(details[i.substance]) === 'absorb'
                            ? { peak: tr('Most absorbed'), over: tr('Mostly passed by') }
                            : wordingOf(details[i.substance]) === 'sugar'
                              ? { peak: tr('Blood sugar highest'), over: tr('Mostly back down by') }
                              : halfLifeOnly(details[i.substance])
                                ? { peak: tr('Highest level (from half-life)'), over: tr('Mostly cleared by (from half-life)') }
                                : undefined,
                };
            });
        const bad = pairsOf(s, byId, details, matrix).filter(p => RANK[p.verdict] >= RANK.Caution);
        const stamp = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        return {
            style: pictureStyle,
            title: meta.title || undefined,
            month: day.toLocaleDateString(dateLocale(), { year: 'numeric', month: 'long' }),
            day: String(day.getDate()),
            weekday: day.toLocaleDateString(dateLocale(), { weekday: 'long' }),
            span,
            substances,
            // Each dose is written at its own petal, not listed apart.
            doses: chartDoses(s, details, color).map(d => {
                const i = doses.find(x => x.id === d.id)!;
                return { ...d, name: nameOf(i.substance, i.name), detail: `${clock(i.time)}  ${amountOf(i)}` };
            }),
            now: live ? { at: Date.now(), label: tr('now') } : undefined,
            pairs: bad.length
                ? bad.map(p => ({ label: `${shownName(p.a)} + ${shownName(p.b)}`, word: tr(VERDICT[p.verdict].label), status: toneOf[VERDICT[p.verdict].tone] }))
                : undefined,
            rating: meta.rating ? tr('{0}: {1}', { 0: tr('Shulgin rating'), 1: `${meta.rating} ${tr(SHULGIN[meta.rating])}` }) : undefined,
            theme: dark() ? 'dark' : 'light',
            words: { peak: tr('Peak'), over: tr('Mostly over by') },
            file: `night-${stamp}`,
        };
    };
    // What the picture is drawn from: it's drawn again when any of it changes.
    const pictureSignature = JSON.stringify([
        pictureStyle,
        pictureLook,
        s.ingestions.map(i => [i.id, i.substance, i.time, i.dose, i.unit, i.route, i.estimate]),
        meta.title,
        meta.rating,
        Object.keys(details).length,
        !!matrix,
        currentLang(),
        dark(),
        live ? Math.floor(now / 300_000) : 0,
    ]);

    return (
        <div className={pane ? 'pb-16' : 'md:pb-32'}>
            <PageHeader
                columnClassName={column}
                inPane={pane}
                title={meta.title || dayLabel(s.start)}
                subtitle={`${meta.title ? `${shortDate(s.start)}, ` : ''}${clock(s.start)}${s.end - s.start > 60_000 ? `–${clock(s.end)}` : ''}`}
                backTo={!pane}
                actions={
                    <>
                        {/* On a phone the heart alone, as a substance's Save is, so
                            the date keeps its room beside three actions. */}
                        <button
                            type="button"
                            className={`${meta.favorite ? headerActionAccent : headerAction} tap-target max-sm:w-9 max-sm:justify-center max-sm:px-0`}
                            aria-pressed={!!meta.favorite}
                            aria-label={tr('Favourite')}
                            onClick={() => setMeta(s.id, { favorite: !meta.favorite })}
                        >
                            <Fave on={!!meta.favorite} />
                            <span className="max-sm:hidden">{tr('Favourite')}</span>
                        </button>
                        <button
                            type="button"
                            className={`${adding ? headerAction : headerActionAccent} tap-target`}
                            aria-expanded={adding}
                            onClick={() => {
                                if (!adding) {
                                    setProduct(false);
                                    setPack(false);
                                }
                                setAdding(a => !a);
                            }}
                        >
                            {adding ? <Close size={16} /> : <Plus size={16} />}
                            {adding ? tr('Close') : tr('Add')}
                        </button>
                        {picturesOn && <SavePicture make={picture} signature={pictureSignature} />}
                    </>
                }
            />
            <div className={`${column} pb-10`}>
                <div className="disclosure disclosure-bleed" data-open={adding} {...(adding ? {} : { inert: '' })}>
                    <div className="disclosure-inner">
                        {addingKept && product && (
                            <div className="pt-2 pb-8">
                                <ProductForm
                                    index={index}
                                    byId={byId}
                                    initial={typeof product === 'string' ? product : undefined}
                                    initialTime={live ? Date.now() : s.end + 30 * 60_000}
                                    joinByDefault
                                    onLog={doses => {
                                        doses.forEach(d => add(d));
                                        setAdding(false);
                                        setProduct(false);
                                        toPageTop();
                                    }}
                                    onCancel={() => setProduct(false)}
                                />
                            </div>
                        )}
                        {addingKept && pack && (
                            <div className="pt-2 pb-8">
                                <PackForm
                                    index={index}
                                    byId={byId}
                                    initial={typeof pack === 'string' ? pack : undefined}
                                    initialTime={live ? Date.now() : s.end + 30 * 60_000}
                                    joinByDefault
                                    onLog={doses => {
                                        doses.forEach(d => saveDose(d));
                                        if (doses.some(d => !d.who && isHrt(d.substance))) {
                                            sparkleFrom(document.activeElement);
                                            toast(tr('Dose logged.'));
                                        }
                                        setAdding(false);
                                        toPageTop();
                                    }}
                                    onCancel={() => setPack(false)}
                                />
                            </div>
                        )}
                        {addingKept && !product && !pack && (
                            <div className="pt-2 pb-8">
                                <IngestionForm
                                    index={index}
                                    byId={byId}
                                    initial={{ time: live ? Date.now() : s.end + 30 * 60_000 }}
                                    joinByDefault
                                    onProduct={id => {
                                        setPack(false);
                                        setProduct(id ?? true);
                                    }}
                                    onPack={id => {
                                        setProduct(false);
                                        setPack(id ?? true);
                                    }}
                                    onSave={i => {
                                        saveDose(i);
                                        if (isHrt(i.substance)) {
                                            sparkleFrom(document.activeElement);
                                            toast(tr('Dose logged.'));
                                        }
                                        setAdding(false);
                                        // Up to where the night is, to see it there.
                                        toPageTop();
                                    }}
                                    onCancel={() => setAdding(false)}
                                />
                            </div>
                        )}
                    </div>
                </div>

                {/* The night itself first: drawn large, and over the whole screen on a tap. */}
                <SessionChartLarge doses={chartDoses(s, details, color)} now={now} title={meta.title || dayLabel(s.start)} marks={felt}>
                    <AlcoholLine s={s} now={now} />
                    <ParacetamolLine doses={s.ingestions} now={now} />
                </SessionChartLarge>

                {/* What was taken comes right under the chart. */}
                <section className="mt-8">
                    <h2 className="group-heading mb-1">{tr('Doses')}</h2>
                    <DoseList
                        doses={s.ingestions}
                        index={index}
                        byId={byId}
                        openRow={openRow}
                        setOpenRow={setOpenRow}
                        color={color}
                        statuses={live ? new Map(whereEach(chartDoses(s, details, color), now).map(w => [w.d.group ?? w.d.id, { note: whereNote(w, now), over: w.over }])) : undefined}
                    />
                    {packsOn && sessionPackItems.length >= 2 && (
                        <div className="mt-2.5">
                            {!savingPack && (
                                <p className="text-xs">
                                    <button
                                        type="button"
                                        className="link-button !text-[var(--text-muted)]"
                                        onClick={() => {
                                            setSavePackSeq(n => n + 1);
                                            setSavedPackName(null);
                                            setSavingPack(true);
                                        }}
                                    >
                                        {tr('Save these doses as a pack')}
                                    </button>
                                </p>
                            )}
                            {savedPackName && !savingPack && (
                                <p className={`mt-1.5 text-xs ${muted}`} role="status">
                                    {tr('Saved as “{0}”.', { 0: savedPackName })}
                                </p>
                            )}
                            <div className="disclosure disclosure-bleed" data-open={savingPack} {...(savingPack ? {} : { inert: '' })}>
                                <div className="disclosure-inner">
                                    {savingPackKept && (
                                        <div className="pt-3 pb-2">
                                            <PackEditor
                                                key={savePackSeq}
                                                index={index}
                                                byId={byId}
                                                initial={{ name: meta.title ?? '', items: sessionPackItems }}
                                                onSave={saved => {
                                                    savePack(saved);
                                                    setSavingPack(false);
                                                    setSavedPackName(saved.name);
                                                }}
                                                onCancel={() => setSavingPack(false)}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </section>

                {/* Friends' doses, logged with the dose form's Taken by: each under their name. */}
                {theirs.map(([who, ds]) => (
                    <section key={who} className="mt-8">
                        <h2 className="group-heading mb-1">{who}</h2>
                        <DoseList doses={ds} index={index} byId={byId} openRow={openRow} setOpenRow={setOpenRow} color={color} />
                    </section>
                ))}

                {/* How it felt along the way, marked on the chart above, after what was taken. */}
                <Feelings s={s} sessions={sessions} live={current} />

                <section className="mt-8">
                    <div className="flex items-center justify-between gap-3 mb-3">
                        <h2 className="group-heading">{tr('Tolerance')}</h2>
                        <Segmented
                            aria-label={tr('Over', undefined, 'range')}
                            options={[
                                { id: '30', label: tr('30 days') },
                                { id: '90', label: tr('90 days') },
                            ]}
                            value={tolDays}
                            onChange={setTolDays}
                        />
                    </div>
                    <ToleranceChart
                        doses={before}
                        details={tolDetails}
                        here={s.end}
                        now={now}
                        days={Number(tolDays)}
                        colors={color}
                        names={x => nameOf(x, before, byId)}
                    />
                </section>

                <section className="mt-8">
                    <h2 className="group-heading mb-2">{tr('How was it')}</h2>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr('Shulgin rating')}>
                        {RATINGS.map(r => (
                            <button
                                type="button"
                                key={r}
                                role="radio"
                                aria-checked={meta.rating === r}
                                className={`chip tabular-nums min-w-11 justify-center ${meta.rating === r ? 'bg-[var(--accent-subtle)] text-[var(--accent-ink)]' : 'chip-static text-[var(--text-muted)] hover:text-[var(--text)]'}`}
                                onClick={() => setMeta(s.id, { rating: meta.rating === r ? undefined : r })}
                            >
                                {r}
                            </button>
                        ))}
                    </div>
                    <p className={`mt-2 text-xs ${muted}`}>{meta.rating ? tr(SHULGIN[meta.rating]) : tr('Shulgin scale: − is nothing, ++++ is the strongest.')}</p>
                    <textarea
                        rows={3}
                        className={`input-base w-full mt-4 resize-none ${meta.note ? 'is-inked' : ''}`}
                        placeholder={tr('What happened, how it felt, what you’d do differently…')}
                        aria-label={tr('Notes')}
                        value={meta.note ?? ''}
                        onChange={e => setMeta(s.id, { note: e.target.value })}
                    />
                </section>

                <section className="mt-8">
                    <h2 className="group-heading mb-1">{tr('In total')}</h2>
                    <div className="settings-section">
                        {[...totals.entries()].map(([k, t]) => (
                            <Link key={k} to={{ page: 'journal', substance: k }} className={`w-full min-h-12 flex items-center gap-3 py-2.5 no-underline ${rowBleed}`}>
                                <span className={`flex-1 min-w-0 text-sm ${on}`}>{t.name}</span>
                                <span className="text-sm tabular-nums text-end">
                                    <span className={on}>{t.sum && !t.mixed ? `${fmtDose(t.sum)} ${unitOf(t.unit)}` : '—'}</span>
                                    <span className={`${muted} ms-2`}>{t.n === 1 ? tr('once') : tr('{0} times', { 0: t.n })}</span>
                                </span>
                                <ChevronRight size={16} className={`${muted} shrink-0 opacity-70`} />
                            </Link>
                        ))}
                    </div>
                </section>

                {totals.size > 1 && (
                    <section className="mt-8">
                        <h2 className="group-heading mb-1">{tr('Together')}</h2>
                        <Interactions pairs={pairsOf(s, byId, details, matrix)} />
                    </section>
                )}

                {/* The session going on, shared with someone trusted: start, send
                    the link again, how often to check in, or stop. The last two
                    on an earlier one's page too: the newer can be over first. */}
                {live && (
                    <ShareNight byId={byId} session={s.id} other={!current} />
                )}

                {/* While it is going on: check something more against what's in,
                    the same session on one large screen, and the way to help. */}
                {live && (
                    <div className="mt-6">
                        <Link
                            to={{ page: 'mix', ids: [...totals.keys()].filter(x => byId.has(x)) }}
                            className={`${headerActionAccent} tap-target -ms-2.5 !h-auto min-h-8 py-1 no-underline`}
                        >
                            {tr('See the risks of mixing with {0}', { 0: andList([...totals.values()].map(t => t.name)) })}
                            <ChevronRight size={15} />
                        </Link>
                        {nowOn && newest && (
                            <p className="mt-1">
                                <Link to={{ page: 'now' }} className={`${headerActionAccent} tap-target -ms-2.5 !h-auto min-h-8 py-1 no-underline`}>
                                    {tr('Show this session full screen, for others to see or to do more')}
                                    <ChevronRight size={15} />
                                </Link>
                            </p>
                        )}
                        <p className="footnote">
                            <Link to={{ page: 'emergency' }}>{tr('If something goes wrong: what to do until help arrives')}</Link>
                        </p>
                    </div>
                )}

                {/* Name and place as one block at the foot, above Delete: two rules of the same width, close together. */}
                <div className="mt-8">
                    <input
                        className={`input-base w-full text-[1.0625rem] font-medium ${meta.title ? 'is-inked' : ''}`}
                        placeholder={tr('Name this session')}
                        aria-label={tr('Session name')}
                        value={meta.title ?? ''}
                        onChange={e => setMeta(s.id, { title: e.target.value })}
                    />
                    <PlaceField
                        place={meta.place}
                        lat={meta.lat}
                        lon={meta.lon}
                        onChange={p => setMeta(s.id, p)}
                    />
                </div>

                <DeleteSession s={s} />
            </div>
        </div>
    );
}

/** The whole session at once, asked first: every dose in it, its name,
 *  notes and rating. */
function DeleteSession({ s }: { s: Session }) {
    const { removeSession } = useJournal();
    const [asking, setAsking] = useState(false);
    const row = useRef<HTMLButtonElement>(null);
    const n = s.ingestions.length;
    const keep = () => {
        setAsking(false);
        requestAnimationFrame(() => row.current?.focus());
    };
    /* At the foot of the page: an outlined button, and once pressed, the
       question in its place, in the same outline. */
    return (
        <section className="mt-10">
            {asking ? (
                <DangerAsk
                    title={tr('Delete this session?')}
                    message={n === 1 ? tr('Its one dose goes with it. This can’t be undone.') : tr('All {0} doses in it go with it. This can’t be undone.', { 0: n })}
                    action={tr('Delete')}
                    onKeep={keep}
                    onConfirm={() => {
                        removeSession(s.ingestions.map(i => i.id));
                        go({ page: 'journal' }, { replace: true });
                    }}
                />
            ) : (
                <button ref={row} type="button" className="danger-pill" onClick={() => setAsking(true)}>
                    <Trash size={20} strokeWidth={1.5} className="shrink-0" />
                    {tr('Delete this session')}
                </button>
            )}
        </section>
    );
}

/** Each rating in words, as Shulgin set them out. */
const SHULGIN: Record<string, string> = {
    '-': 'Nothing at all.',
    '±': 'A threshold: maybe something, maybe not.',
    '+': 'Something, though what it is isn’t clear yet.',
    '++': 'Clearly there, and its character is plain.',
    '+++': 'Fully there, and it takes over.',
    '++++': 'A rare, transcendent experience.',
};

/* ── charts ─────────────────────────────────────────────────────────── */

const MONTH = (d: Date) => d.toLocaleDateString(dateLocale(), { month: 'short' });

/** Months (or days, or years) back from now, each holding the sessions that began in it. */
function bucketsOf(sessions: Session[], range: '30' | '365' | 'all', now: number, colors: (s: string) => string, order: string[]): Bucket[] {
    const spans: { start: number; end: number; label: string; title: string }[] = [];
    const today = new Date(now);
    if (range === '30') {
        for (let k = 29; k >= 0; k--) {
            const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - k);
            const e = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
            spans.push({ start: d.getTime(), end: e.getTime(), label: String(d.getDate()), title: d.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) });
        }
    } else {
        const first = range === '365' ? new Date(today.getFullYear(), today.getMonth() - 11, 1) : new Date(Math.min(now, ...sessions.map(s => s.start)));
        const months = (today.getFullYear() - first.getFullYear()) * 12 + today.getMonth() - first.getMonth() + 1;
        if (months > 24) {
            for (let y = first.getFullYear(); y <= today.getFullYear(); y++)
                spans.push({ start: new Date(y, 0, 1).getTime(), end: new Date(y + 1, 0, 1).getTime(), label: String(y), title: String(y) });
        } else {
            for (let k = Math.max(months, 12) - 1; k >= 0; k--) {
                const d = new Date(today.getFullYear(), today.getMonth() - k, 1);
                const e = new Date(d.getFullYear(), d.getMonth() + 1, 1);
                spans.push({ start: d.getTime(), end: e.getTime(), label: isZh() ? String(d.getMonth() + 1) : MONTH(d).charAt(0), title: d.toLocaleDateString(dateLocale(), { month: 'short', year: 'numeric' }) });
            }
        }
    }
    return spans.map(sp => {
        const share = new Map<string, number>();
        let total = 0;
        for (const s of sessions) {
            if (s.start < sp.start || s.start >= sp.end) continue;
            const subs = substancesOf(s);
            total++;
            // A session counts once, shared out among what was in it.
            for (const x of subs) share.set(x, (share.get(x) ?? 0) + 1 / subs.length);
        }
        const parts = order.filter(x => share.has(x)).map(x => ({ key: x, value: share.get(x)!, color: colors(x) }));
        const counts = order
            .map(x => ({ key: x, n: sessions.filter(s => s.start >= sp.start && s.start < sp.end && s.ingestions.some(i => i.substance === x)).length, color: colors(x) }))
            .filter(c => c.n > 0);
        return { label: sp.label, span: sp.title, parts, total, counts };
    });
}

/* ── stats ──────────────────────────────────────────────────────────── */

const RANGE_DAYS = { '30': 30, '365': 365, all: 0 } as const;
const RANGE_WORDS = { '30': 'in the last 30 days', '365': 'in the last 12 months', all: 'in all' } as const;

function Stats({ byId, now }: { byId: Map<string, IndexEntry>; now: number }) {
    const { data } = useJournal();
    const [range, setRange] = useState<'30' | '365' | 'all'>('30');
    const days = RANGE_DAYS[range];
    const from = days ? now - days * 86_400_000 : 0;
    const sessions = useMemo(() => sessionsOf(data.ingestions).filter(s => s.start >= from && s.start <= now + 86_400_000), [data.ingestions, from, now]);
    const list = useMemo(() => data.ingestions.filter(i => i.time >= from && i.time <= now + 86_400_000), [data.ingestions, from, now]);

    // Each substance: in how many sessions, how many doses, how much, and when last.
    const rows = useMemo(() => {
        const m = new Map<string, { name: string; sessions: number; n: number; sum: number; unit: string; mixed: boolean; last: number }>();
        for (const s of sessions)
            for (const x of substancesOf(s)) {
                const r = m.get(x) ?? { name: nameOf(x, s, byId), sessions: 0, n: 0, sum: 0, unit: '', mixed: false, last: 0 };
                r.sessions++;
                m.set(x, r);
            }
        for (const i of list) {
            const r = m.get(i.substance);
            if (!r) continue;
            r.n++;
            if (i.dose != null) {
                if (r.sum && r.unit !== i.unit) r.mixed = true;
                r.sum += i.dose;
                r.unit = i.unit;
            }
            r.last = Math.max(r.last, i.time);
        }
        return [...m.entries()].sort((a, b) => b[1].sessions - a[1].sessions || b[1].last - a[1].last);
    }, [sessions, list, byId]);

    const color = (x: string) => colorOf(data, x);
    const order = rows.map(([k]) => k);
    const buckets = useMemo(() => bucketsOf(sessions, range, now, color, order), [sessions, range, now, order.join('|'), data.colors]); // eslint-disable-line react-hooks/exhaustive-deps
    // A column read on the chart: the number, and every row under it, say that span.
    const [read, setRead] = useState<number | null>(null);
    const b = read === null ? null : buckets[read];
    const countIn = (k: string, bk: Bucket) => bk.counts.find(c => c.key === k)?.n ?? 0;
    const peak = Math.max(1, ...buckets.flatMap(bk => bk.counts.map(c => c.n)));
    const count = b ? b.total : sessions.length;
    // Which way the numbers roll: up when the count goes up; for the same
    // count, up when the column read is later (the whole span reads as last).
    const lastRead = useRef<{ count: number; at: number }>({ count, at: Infinity });
    const at = read ?? Infinity;
    const dir: 1 | -1 = count !== lastRead.current.count ? (count > lastRead.current.count ? 1 : -1) : at >= lastRead.current.at ? 1 : -1;
    useEffect(() => {
        lastRead.current = { count, at };
    });

    // Tolerance now, from every dose far enough back for the slowest to have faded.
    const tolDoses = useMemo(() => data.ingestions.filter(i => i.time <= now && i.time >= now - 110 * 86_400_000), [data.ingestions, now]);
    const tolIds = useMemo(() => [...new Set(tolDoses.map(i => i.substance).filter(x => byId.has(x)))], [tolDoses, byId]);
    const details = useDetailsOf(tolIds);
    const levels = useMemo(() => {
        const m = new Map<string, number>();
        for (const r of toleranceRows(tolDoses, details, now).rows) {
            const level = levelAt(r.steps, r.tol, now);
            for (const x of [r.id, ...r.sources]) m.set(x, level);
        }
        return m;
    }, [tolDoses, details, now]);
    const tolOf = (k: string) => levels.get(k) ?? levels.get(activeIngredientOf(k));
    const gapsLately = useMemo(() => new Map(order.map(k => [k, trendOf(data.ingestions, k, now)])), [data.ingestions, order.join('|'), now]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div>
            <section className="mb-9">
                {/* The range sits on the heading's line: it sets this count,
                    the cards under it and the weight chart at the bottom. */}
                <div className="mb-1 flex items-center justify-between gap-3">
                    <h2 className="group-heading">{tr('Sessions')}</h2>
                    <Segmented
                        aria-label={tr('Over', undefined, 'range')}
                        options={[
                            { id: '30', label: tr('30 days') },
                            { id: '365', label: tr('12 months') },
                            { id: 'all', label: tr('All') },
                        ]}
                        value={range}
                        onChange={v => {
                            setRead(null);
                            setRange(v);
                        }}
                    />
                </div>
                <p className="flex items-baseline gap-2" aria-live="polite">
                    <span className="font-display font-light text-[2.5rem] leading-none tracking-[-0.03em] tabular-nums text-[var(--text)]">
                        <Odometer value={count} decimals={0} places={String(count).length} bounce />
                    </span>
                    <RollText
                        dir={dir}
                        className={`text-sm transition-colors duration-300 ${b ? on : muted}`}
                        text={b ? b.span : tr('{sessions} {range}', { sessions: sessions.length === 1 ? tr('session') : tr('sessions'), range: tr(RANGE_WORDS[range], undefined, 'range') })}
                    />
                </p>
                <div className="mt-5">
                    <StackedBars buckets={buckets} names={k => rows.find(([x]) => x === k)?.[1].name ?? k} onRead={setRead} />
                </div>
            </section>

            {rows.length ? (
                <section className="@container">
                    {/* A card a substance, two to a row, or three where the
                        column has room for them at about the same size: when
                        it was last used, its sessions as a number and as a dot
                        a chart column, and how tolerant it leaves you now as a
                        ring. */}
                    <h2 className="group-heading mb-2">{tr('Substances')}</h2>
                    <div className="grid grid-cols-2 gap-2 @min-[48rem]:grid-cols-3">
                        {rows.map(([k, r]) => {
                            const n = b ? countIn(k, b) : r.sessions;
                            const lvl = tolOf(k);
                            const pct = lvl === undefined ? null : Math.round(lvl * 100);
                            return (
                                <Link key={k} to={{ page: 'journal', substance: k }} className="flex min-w-0 flex-col rounded-[14px] bg-[var(--surface-muted)] p-3.5 no-underline">
                                    <span className="flex items-start gap-2">
                                        <span className="min-w-0 flex-1">
                                            <span className={`block truncate text-sm font-medium transition-colors duration-300 ${b && !n ? muted : on}`}>{r.name}</span>
                                            <span className={`mt-0.5 block truncate text-xs ${muted}`}>{isZh() ? tr('Last {0}', { 0: ago(r.last, now, true) }) : ago(r.last, now, true)}</span>
                                            {(() => {
                                                // How often lately: the average gap of the last four weeks, in coral when clearly shorter than before.
                                                const t = gapsLately.get(k);
                                                return t?.recent != null ? (
                                                    <span className={`mt-0.5 block truncate text-xs tabular-nums ${t.change === 'shorter' ? SHORTER : muted}`} title={tr('Interval, last 4 weeks')}>
                                                        {tr('Every {0} days', { 0: dayNumber(t.recent) })}
                                                    </span>
                                                ) : null;
                                            })()}
                                        </span>
                                        {pct !== null && <ToleranceRing pct={pct} />}
                                    </span>
                                    <span className={`mt-3 flex items-baseline gap-1.5 transition-colors duration-300 ${n ? on : muted}`}>
                                        <span className="font-display font-light text-[2rem] leading-none tracking-[-0.03em] tabular-nums">
                                            <Odometer value={n} decimals={0} places={String(n).length} bounce />
                                        </span>
                                        <span className={`text-xs ${muted}`}>{tr('Sessions')}</span>
                                    </span>
                                    <SpanDots buckets={buckets} countIn={bk => countIn(k, bk)} peak={peak} color={color(k)} read={read} />
                                </Link>
                            );
                        })}
                    </div>
                </section>
            ) : (
                <p className={`text-sm ${muted}`}>{tr('Nothing logged in this period.')}</p>
            )}

            {data.ingestions.length > 0 && <SummaryCopy byId={byId} now={now} />}

            <OverviewWeight range={range} />
        </div>
    );
}

/** Tolerance now as a ring in its zone's colour, the percent inside. */
function ToleranceRing({ pct }: { pct: number }) {
    const size = 34;
    const r = size / 2 - 2.5;
    const c = 2 * Math.PI * r;
    return (
        <span className={`relative inline-flex shrink-0 items-center justify-center text-[10px] font-medium tabular-nums ${pct ? zoneOf(pct).tone : muted}`} style={{ width: size, height: size }} title={tr('Tolerance')}>
            <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--chart-grid)" strokeWidth="3" />
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={zoneOf(pct).color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} opacity={pct ? 1 : 0} className="transition-[stroke-dasharray] duration-500" />
            </svg>
            <span className="relative">
                <Odometer value={pct} decimals={0} places={String(pct).length} bounce />
            </span>
        </span>
    );
}

/* ── one substance's history ────────────────────────────────────────── */

function SubstanceHistory({ id, byId }: { id: string; byId: Map<string, IndexEntry> }) {
    const { data } = useJournal();
    const now = useNow();
    const doses = useMemo(() => historyOf(data.ingestions, id), [data.ingestions, id]);
    const entry = byId.get(id);
    const name = (entry && shownName(entry)) || doses[0]?.name || id;
    const sessions = useMemo(() => sessionsOf(data.ingestions).filter(s => s.ingestions.some(i => i.substance === id)), [data.ingestions, id]);
    useEffect(() => {
        document.title = name;
    }, [name]);
    const color = colorOf(data, id);
    const units = new Set(doses.filter(i => i.dose != null).map(i => i.unit));
    const amounts = doses.filter(i => i.dose != null).map(i => i.dose!);
    // Amounts taken different ways aren't added up: a different share of
    // each gets in. With more than one route, each has its own totals.
    const routes = [...new Set(doses.map(i => i.route))];
    const oneRoute = routes.length === 1;
    const sameUnit = oneRoute && units.size === 1 ? [...units][0] : null;
    const total = amounts.reduce((a, b) => a + b, 0);
    const byRoute = routes.map(r => {
        const ds = doses.filter(i => i.route === r);
        const measured = ds.filter(i => i.dose != null);
        const u = new Set(measured.map(i => i.unit));
        const unit = u.size === 1 ? [...u][0] : null;
        const sum = measured.reduce((a, i) => a + i.dose!, 0);
        return { route: r, n: ds.length, unit, sum, avg: unit && measured.length ? sum / measured.length : null };
    });
    const buckets = useMemo(() => bucketsOf(sessions, '365', now, () => color, [id]), [sessions, now, color, id]);

    return (
        <div className="md:pb-32">
            <PageHeader
                columnClassName={WIDE_COLUMN}
                title={name}
                subtitle={doses.length === 1 ? tr('1 dose') : tr('{0} doses', { 0: doses.length })}
                backTo
                actions={
                    entry ? (
                        <Link to={{ page: 'substance', id: entry.id }} className={`${headerAction} tap-target no-underline`}>
                            {tr('About')}
                            <ChevronRight size={15} />
                        </Link>
                    ) : undefined
                }
            />
            <div className={`${WIDE_COLUMN} pb-10`}>
                {doses.length === 0 ? (
                    <>
                        <p className={`text-sm ${muted} mb-8`}>{tr('Nothing logged for {0}.', { 0: name })}</p>
                        <LimitEditor id={id} />
                    </>
                ) : (
                    <>
                        {(() => {
                            const figures = [
                                [since(doses[0].time, now), tr('since last dose')],
                                [sameUnit && amounts.length ? `${fmtDose(total)} ${sameUnit}` : String(sessions.length), sameUnit && amounts.length ? tr('in all') : tr('sessions')],
                                [sameUnit && amounts.length ? `${fmtDose(total / amounts.length)} ${sameUnit}` : String(doses.length), sameUnit && amounts.length ? tr('on average') : tr('doses')],
                            ];
                            // On a phone the three share one line, each as wide as its
                            // figure: when together they're too long for it at full size
                            // ("4 小時 15 分鐘" beside "3300 mg"), all three come down a step.
                            const ems = figures.reduce((n, [v]) => n + [...v].reduce((m, ch) => m + (/[\u3000-\u9fff]/.test(ch) ? 1 : 0.56), 0), 0);
                            const size = ems > 12.5 ? 'max-sm:text-[1.25rem]' : '';
                            return (
                                <div className="mb-8 flex flex-wrap justify-between gap-x-4 gap-y-4 sm:grid sm:grid-cols-3 sm:gap-3">
                                    {figures.map(([v, l]) => (
                                        <div key={l}>
                                            <div className={`whitespace-nowrap font-display font-light text-[1.5rem] ${size} leading-tight tracking-[-0.02em] tabular-nums text-[var(--text)]`}>
                                                <Roll text={v} />
                                            </div>
                                            <div className={`mt-0.5 text-xs ${muted}`}>{l}</div>
                                        </div>
                                    ))}
                                </div>
                            );
                        })()}

                        <SubstanceInterval id={id} now={now} />

                        <LimitEditor id={id} unit={sameUnit ?? undefined} />

                        {!oneRoute && (
                            <section className="mb-9">
                                <h2 className="group-heading mb-1">{tr('By route')}</h2>
                                <div className="settings-section">
                                    {byRoute.map(r => (
                                        <div key={r.route} className="flex min-h-12 items-center justify-between gap-3 py-2.5 text-sm">
                                            <span className={on}>{roaName(r.route)}</span>
                                            <span className={`text-xs tabular-nums ${muted}`}>
                                                {[
                                                    r.n === 1 ? tr('1 dose') : tr('{0} doses', { 0: r.n }),
                                                    r.unit ? tr('{0} {1} in all', { 0: fmtDose(r.sum), 1: r.unit }) : null,
                                                    r.avg != null && r.n > 1 ? tr('{0} {1} on average', { 0: fmtDose(r.avg), 1: r.unit ?? '' }) : null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(', ')}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                                <p className={`mt-2 text-xs ${muted}`}>{tr('Shown separately, because each route absorbs a different amount.')}</p>
                            </section>
                        )}

                        <section className="mb-9">
                            <h2 className="group-heading mb-3">{tr('Sessions in the last 12 months')}</h2>
                            <StackedBars buckets={buckets} names={() => name} idle={tr('One bar per month. Tap a bar for details.')} />
                        </section>

                        <section>
                            <h2 className="group-heading mb-1">{tr('All doses')}</h2>
                            <div className="settings-section">
                                {doses.map(i => (
                                    <Link
                                        key={i.id}
                                        to={{ page: 'journal', session: i.id }}
                                        className={`w-full min-h-14 flex items-center gap-3 py-2.5 no-underline ${rowBleed}`}
                                    >
                                        <span className="flex-1 min-w-0">
                                            <span className={`block text-sm ${on}`}>{`${dayLabel(i.time)}, ${clock(i.time)}`}</span>
                                            <span className={`block text-xs ${muted} mt-0.5`}>{roaName(i.route)}</span>
                                        </span>
                                        <span className={`text-sm tabular-nums ${i.dose != null ? on : muted} shrink-0`}>{amountOf(i)}</span>
                                        <ChevronRight size={16} className={`${muted} shrink-0 opacity-70`} />
                                    </Link>
                                ))}
                            </div>
                        </section>
                    </>
                )}
            </div>
        </div>
    );
}
