import { Roll } from './RollText';
import { LABEL_PLACES, TIER_TONE, extremeFrom, labelPlace, outsideLevels, railOf, thresholdOf } from '../lib/doseBands';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadCombos, loadDetail, search, type ComboMatrix, type Detail, type DoseRow, type IndexEntry, convertAmount, doseText as amountText, fmtAmount, fmtDose, isPerKg, nameOf, unitText } from '../lib/data';
import { SESSION_GAP, STOMACHS, namesOf, sessionsOf, useJournal, type Ingestion, type Prefill, type Stomach } from '../lib/journal';
import { RANK, VERDICT, checkPair, sameDrug, type PairResult } from '../lib/mix';
import { STOMACH_DELAY, clockBy, courseForDose, formatMinutes, latestOf } from '../lib/time';
import { takenDaily, wordingOf } from '../lib/wording';
import { useDetail } from '../lib/useIndex';
import { useRailPress } from '../hooks/useRailPress';
import LevelRail from './LevelRail';
import { cnHidesDose } from '../lib/cnControlled';
import { formatWeight, useWeight } from '../lib/store';
import { absorbedText } from './Absorption';
import { useNavHeldAway } from './BottomNav';
import { useUpdateHeld } from '../lib/update';
import { Molecule } from './Molecule';
import { SearchField } from './SearchField';
import { CareNote } from './CareNote';
import { isCareSearch } from '../lib/care';
import { WaitMark } from './Waiting';
import Switch from './Switch';
import { Alert, ChevronDown, Clock, Plus, Trash } from './icons';
import { dateLocale, phraseList, tr } from '../lib/i18n';
import { RouteName } from './RouteName';
import { ClockDial } from './ClockDial';
import { headerAction, headerActionAccent } from './PageHeader';
import { LINGER_DAYS, PARACETAMOL, PARACETAMOL_DAY_MG, PARACETAMOL_SOURCE, lastNightOf, lastTaken, lastTime, lingering, nightTotal, paracetamolMg, sessionEnd, takenAs } from '../lib/advice';
import { medicinesOf, packsOf, productsOf, usePerson } from '../lib/person';
import { packSummary, searchPacks } from '../lib/packs';
import { knownWhat, searchKnownProducts } from '../lib/products';
import { LastTimeNote, gramsText } from './JournalNotes';
import { Link } from './Link';
import { useFeatures } from '../lib/features';

/* Logging one dose: what, how, how much, when. Laid out as hrt.mahiro.uk's
   dose form is, labelled lines one under another, and as it's filled in it
   says what the journal already knows: the same thing taken again too soon,
   or something taken in the last day that it mixes badly with. It reads
   further than a day too: a medicine taken every day (lib/person.ts), a
   drug logged days ago that is still at work, a limit set while sober, and
   the last night's own notes (lib/advice.ts). */

const DAY = 24 * 3600_000;

const ROUTES = ['Oral', 'Sublingual', 'Insufflated', 'Smoked', 'Vaporized', 'Inhaled', 'Intravenous', 'Intramuscular', 'Rectal', 'Transdermal'];
const UNITS = ['mg', 'μg', 'g', 'mL', 'tabs', 'drinks', 'puffs'];

/** "2025-11-25T21:40", local time, as datetime-local reads and writes it. */
function toLocalInput(t: number) {
    const d = new Date(t);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const minuteOfDay = (t: number) => {
    const d = new Date(t);
    return d.getHours() * 60 + d.getMinutes();
};

/** Today at `m` minutes past midnight, or yesterday if that's over an hour ahead. */
function atMinute(m: number) {
    const d = new Date();
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    return d.getTime() > Date.now() + 3600_000 ? d.getTime() - DAY : d.getTime();
}

/** "Now", "Today 00:20", "Yesterday 23:10", or the date and time. */
function whenText(t: number) {
    const hm = toLocalInput(t).slice(11);
    if (Math.abs(Date.now() - t) < 60_000) return tr('Now');
    const day = new Date(t).toDateString();
    if (day === new Date().toDateString()) return tr('Today {0}', { 0: hm });
    if (day === new Date(Date.now() - DAY).toDateString()) return tr('Yesterday {0}', { 0: hm });
    return `${new Date(t).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })} ${hm}`;
}

const STOMACH_NAMES: Record<Stomach, string> = { empty: 'Empty', quarter: 'A little food', half: 'Half full', full: 'Full', very: 'Very full' };

type Band = 'below' | 'under' | 'over' | 'threshold' | 'light' | 'common' | 'strong' | 'heavy' | 'extreme';
const BAND_NAMES: Record<Band, string> = {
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
const BAND_TONE: Record<Band, string> = TIER_TONE;

export function bandOf(row: DoseRow, v: number): Band | null {
    const seg = row.segments;
    if (!seg || row.label) return null;
    const threshold = thresholdOf(row);
    if (threshold != null && v < threshold) return 'below';
    const outside = outsideLevels(row, v);
    if (outside) return outside;
    const extreme = extremeFrom(row);
    if (extreme != null && v >= extreme) return 'extreme';
    for (const b of ['heavy', 'strong', 'common', 'light'] as const) {
        const s = seg[b];
        if (s && v >= s[0]) return b;
    }
    const least = seg.light?.[0] ?? seg.common?.[0];
    if (least == null || v >= least) return null;
    return railOf(row).threshold != null ? 'threshold' : 'below';
}

/** Same unit, written either way: μg (Greek mu) and µg (micro sign). */

export function IngestionForm({
    index,
    byId,
    initial,
    editing,
    onSave,
    onCancel,
    onDelete,
    onProduct,
    onPack,
    joinByDefault,
}: {
    index: IndexEntry[] | null;
    byId: Map<string, IndexEntry>;
    initial?: Prefill;
    editing?: Ingestion & { who?: string };
    /** `who`: logged for someone else, by that name (lib/journal.ts, OtherDose). */
    onSave: (i: Omit<Ingestion, 'id'> & { id?: string; who?: string }) => void;
    onCancel: () => void;
    onDelete?: () => void;
    /** Opens the form for a product with several ingredients instead, or
     *  for one kept liquid of this substance, measured in mL. */
    onProduct?: (id?: string) => void;
    /** Opens the form for a pack of doses regularly taken together. */
    onPack?: (id?: string) => void;
    /** Opened from inside a session to add to it: "Start a new session"
     *  starts off, so the dose joins that session unless it's turned on. */
    joinByDefault?: boolean;
}) {
    const { data } = useJournal();
    const start = editing ?? initial;
    // On a phone the form is taller than what's left of the screen, and its
    // last lines, what the journal warns of and Log it, opened under the
    // floating bar. The bar steps aside while the form is open; Close, Cancel
    // or logging the dose brings it back.
    useNavHeldAway();
    // A dose half written isn't lost to the site updating (lib/update.ts).
    useUpdateHeld();

    const [substance, setSubstance] = useState<string | null>(editing?.substance ?? initial?.id ?? null);
    const [custom, setCustom] = useState<string>(editing && !byId.get(editing.substance) ? editing.name : !editing && !initial?.id && initial?.name ? initial.name : '');
    const [q, setQ] = useState('');
    const [route, setRoute] = useState<string>(start?.route ?? '');
    // What was weighed: with a purity, the dose kept is the pure part of it.
    const [purityText, setPurityText] = useState(editing?.purity != null ? String(editing.purity) : '');
    const [doseText, setDoseText] = useState(
        start?.dose != null ? String(editing?.purity ? parseFloat(((start.dose * 100) / editing.purity).toPrecision(6)) : start.dose) : '',
    );
    const [unit, setUnit] = useState(start?.unit ?? '');
    const [estimate, setEstimate] = useState(editing?.estimate ?? false);
    const [time, setTime] = useState(start?.time ?? Date.now());
    const [note, setNote] = useState(editing?.note ?? '');
    const [stomach, setStomach] = useState<Stomach | undefined>(editing?.stomach);
    // Taken over a while: when the last of it was.
    const [end, setEnd] = useState<number | undefined>(editing?.end);
    // Logged for someone else: their name. Empty is the journal's own.
    const [who, setWho] = useState(editing?.who ?? '');
    const [naming, setNaming] = useState(false);
    // A friend's dose: none of the journal's warnings, which are about you, apply.
    const forOther = naming || !!who.trim();
    const searchRef = useRef<HTMLInputElement>(null);

    const entry = substance ? byId.get(substance) : undefined;
    const name = entry?.name ?? custom.trim();
    /** The name as the reader reads it; `name` is what's logged. */
    const shown = entry ? nameOf(entry) : name;
    const { detail, loading } = useDetail(entry ? entry.id : null);
    // The ways this substance is taken, once its page has arrived: null until
    // then. The general list is only for what has no routes of its own (a
    // name logged as written, or a page that didn't load). Offered while the
    // real ones were still on their way, it showed six chips, shrank to the
    // one or two that apply and pulled the form up under the finger, and its
    // first chip was already chosen: a substance that is only insufflated
    // stayed logged as "Oral".
    const routes = useMemo(() => {
        if (loading) return null;
        const seen: string[] = [];
        for (const r of detail?.doseRows ?? []) if (!seen.includes(r.roa)) seen.push(r.roa);
        for (const r of detail?.durationRows ?? []) if (!seen.includes(r.roa)) seen.push(r.roa);
        return seen.length ? seen : ROUTES.slice(0, 6);
    }, [detail, loading]);
    useEffect(() => {
        if (!routes) return;
        if (!route || (!routes.includes(route) && !ROUTES.includes(route))) setRoute(routes[0]);
    }, [routes, route]);
    const row = detail?.doseRows.find(r => r.roa === route);
    useEffect(() => {
        if (!unit && row?.unit) setUnit(row.unit);
        // Only once a route is chosen: before, no row is found, and a drink
        // dosed in mL (tea, Monster's cans) was offered in mg.
        if (!unit && !row && detail && route) setUnit('mg');
    }, [row, unit, detail, route]);

    const typed = doseText.trim() === '' ? null : Number(doseText.replace(',', '.'));
    const purity = purityText.trim() === '' ? null : Number(purityText.replace(',', '.').replace('%', ''));
    const purityOk = purity === null || (Number.isFinite(purity) && purity > 0 && purity <= 100);
    const doseOk = (typed === null || (Number.isFinite(typed) && typed >= 0)) && purityOk;
    /** The pure amount: what was weighed, times its purity. */
    const dose = typed != null && purity != null && purityOk ? parseFloat(((typed * purity) / 100).toPrecision(6)) : typed;
    // In the route's own unit: 0.1 mg is 100 µg, and with a body weight, an
    // amount is so much a kilogram (a dose given per kilogram).
    const weight = useWeight();
    const inRowUnit = row && dose != null && doseOk ? convertAmount(dose, unit, row.unit, weight.kg) : null;
    const mass = unit.split('/')[0].trim();
    const perKgLine =
        weight.kg && dose != null && doseOk && dose > 0 && /^(g|mg|μg|µg)$/.test(mass) && !isPerKg(unit)
            ? tr('{0} {1}/kg at {2}', { 0: fmtAmount(dose / weight.kg), 1: unit, 2: formatWeight(weight.kg, weight.unit) })
            : null;
    const band = row && inRowUnit != null ? bandOf(row, inRowUnit) : null;
    const place = row && inRowUnit != null ? labelPlace(row, inRowUnit) : null;
    const rail = useMemo(() => (row?.segments ? railOf(row) : null), [row]);
    const slideTo = (el: HTMLElement, clientX: number) => {
        if (!rail || !row) return;
        const r = el.getBoundingClientRect();
        // The ticks run from 1px in at either end, log-spaced (LevelRail).
        const p = Math.min(1, Math.max(0, (clientX - r.left - 1) / Math.max(1, r.width - 2)));
        const [llo, lhi] = [Math.log10(rail.domain[0]), Math.log10(rail.domain[1])];
        const raw = 10 ** (llo + p * (lhi - llo));
        const v = Math.min(rail.hi, Math.max(rail.lo, Math.round(raw / rail.step) * rail.step));
        const decimals = rail.step >= 1 ? 0 : rail.step >= 0.1 ? 1 : 2;
        // The rail is the pure amount; the box, what's weighed.
        const pure = parseFloat(v.toFixed(decimals));
        setDoseText(String(purity && purityOk ? parseFloat(((pure * 100) / purity).toPrecision(4)) : pure));
        if (unit !== row.unit) setUnit(row.unit);
    };
    const beforeSlide = useRef({ doseText, unit });
    const railPress = useRailPress({
        begin: () => {
            beforeSlide.current = { doseText, unit };
            (document.activeElement as HTMLElement | null)?.blur?.();
        },
        to: slideTo,
        undo: () => {
            setDoseText(beforeSlide.current.doseText);
            setUnit(beforeSlide.current.unit);
        },
        tap: false,
    });

    // ── what the journal already says ──
    const [matrix, setMatrix] = useState<ComboMatrix>();
    const [others, setOthers] = useState<Record<string, Detail>>({});
    const recent = useMemo(
        () => data.ingestions.filter(i => i.id !== editing?.id && Math.abs(time - i.time) <= DAY && i.time <= time + 3600_000),
        [data.ingestions, editing?.id, time],
    );
    useEffect(() => {
        loadCombos()
            .then(setMatrix)
            .catch(() => {});
    }, []);
    // And what reaches further back than a day: the medicines taken every
    // day, and whatever was logged in the last weeks that may still be at work.
    const { person } = usePerson();
    // Each of these can be turned off in Settings, Features (lib/features.ts).
    const feat = useFeatures();
    const meds = useMemo(() => (feat.on('medicines') ? medicinesOf(person).filter(m => byId.has(m.id)) : []), [person, byId, feat.on]);
    // A liquid this substance was dissolved in, kept from its page: a dose of
    // it is measured in mL there (components/Volumetric.tsx).
    const liquids = useMemo(
        () => (entry && !editing && onProduct && feat.on('products') ? productsOf(person).filter(p => p.per === 'mL' && p.parts.some(q => q.substance === entry.id)) : []),
        [entry, editing, onProduct, feat.on, person],
    );
    // Packs of doses regularly taken together (components/PackForm.tsx).
    const packs = useMemo(() => (!editing && onPack && feat.on('packs') ? packsOf(person) : []), [editing, onPack, feat.on, person]);
    const packHits = useMemo(() => (q.trim() && packs.length ? searchPacks(packs, q, byId).slice(0, 4) : []), [packs, q, byId]);
    const older = useMemo(
        () => (!feat.on('lingering') ? [] : [...new Set(data.ingestions.filter(i => i.id !== editing?.id && time - i.time > DAY && time - i.time <= LINGER_DAYS * DAY).map(i => i.substance))]),
        [data.ingestions, editing?.id, time, feat.on],
    );
    useEffect(() => {
        for (const id of new Set([...recent.map(i => i.substance), ...older, ...meds.map(m => m.id)]))
            if (byId.get(id) && !others[id])
                loadDetail(id)
                    .then(d => setOthers(p => ({ ...p, [d.id]: d })))
                    .catch(() => {});
    }, [recent, older, meds, byId, others]);
    const still = useMemo(
        () => (feat.on('lingering') ? lingering(data.ingestions, others, time, editing?.id, entry, byId) : []),
        [data.ingestions, others, time, editing?.id, entry, byId, feat.on],
    );

    // The session this dose would join (one within SESSION_GAP before it):
    // it always asks whether this starts a new one instead, on by default
    // (off when added from inside that session), ended or not, and says so on the dose (`fresh`, lib/journal.ts). Asked
    // again when the dose is edited, so one logged into the old session can
    // be moved out. Whether that one is over (sessionEnd) only changes the
    // words under the switch, once the durations it needs are in.
    const [dialOpen, setDialOpen] = useState(false);
    const [fresh, setFresh] = useState(editing ? !!editing.fresh : !joinByDefault);
    const joins = useMemo(() => {
        const before = data.ingestions.filter(i => i.id !== editing?.id && i.time <= time);
        if (!before.length) return null;
        const prev = sessionsOf(before)[0];
        return time - prev.end > SESSION_GAP ? null : prev;
    }, [editing?.id, data.ingestions, time]);
    const joinsOver = useMemo(() => {
        if (!joins) return false;
        if (joins.ingestions.some(i => time - i.time < DAY && !courseForDose(others[i.substance]?.durationRows, i))) return false;
        // A level worked out from a half-life lets go of its session after 12
        // hours, still in the body: it isn't called over until it's gone.
        return time >= sessionEnd(joins, others, Infinity);
    }, [joins, time, byId, others]);
    const joinsName = joins
        ? data.meta?.[joins.id]?.title ||
          phraseList([...new Set(joins.ingestions.map(i => i.substance))].map(x => (byId.get(x) && nameOf(byId.get(x)!)) || joins.ingestions.find(i => i.substance === x)!.name))
        : '';

    // What this dose is logged under: the catalogue's id, or the name as typed.
    const key = substance && byId.get(substance) ? substance : custom.trim();
    const limit = key && feat.on('limits') ? person.limits[key] : undefined;
    const paracetamol = useMemo(() => {
        if (key !== PARACETAMOL || !feat.on('paracetamol')) return null;
        const before = paracetamolMg(data.ingestions, time, editing?.id);
        const mine = dose != null && doseOk ? convertAmount(dose, unit || 'mg', 'mg') : null;
        return { mg: before.mg + (mine ?? 0), before: before.mg };
    }, [key, data.ingestions, time, editing?.id, dose, doseOk, unit, feat.on]);

    const warnings = useMemo(() => {
        const out: { key: string; tone: 'danger' | 'warning'; text: string; link?: { label: string; href: string } }[] = [];
        // The limits set while sober, said back.
        if (key && limit?.max && limit.unit) {
            const night = nightTotal(data.ingestions, key, time, limit.unit, editing?.id);
            const mine = dose != null && doseOk ? convertAmount(dose, unit || limit.unit, limit.unit) : null;
            const total = night.total + (mine ?? 0);
            if (total > limit.max)
                out.push({
                    key: 'limit-max',
                    tone: 'warning',
                    text: tr('Your limit for {2} is {0} {1} per session. With this dose, you’d be at {3} {1}.', { 0: fmtAmount(limit.max), 1: limit.unit, 2: shown, 3: fmtAmount(total) }),
                });
        }
        if (key && limit?.gap) {
            const last = lastNightOf(data.ingestions, key, time, editing?.id);
            if (last != null && time - last < limit.gap * DAY)
                out.push({
                    key: 'limit-gap',
                    tone: 'warning',
                    text: tr('You set {0} days between sessions of {1}. The last was {2} ago.', { 0: limit.gap, 1: shown, 2: formatMinutes(Math.max(1, Math.round((time - last) / 60000))) }),
                });
        }
        if (paracetamol && paracetamol.mg > PARACETAMOL_DAY_MG)
            out.push({
                key: 'paracetamol',
                tone: 'danger',
                text: tr('With this dose, you’d have {0} of paracetamol in 24 hours, more than the 4 g limit for adults. Too much can damage your liver. Get medical advice now.', { 0: gramsText(paracetamol.mg) }),
                link: { label: PARACETAMOL_SOURCE.name, href: PARACETAMOL_SOURCE.href },
            });
        if (!entry) return out;
        // The same substance again. By the route it was taken; if that isn't
        // documented, the longest any route lasts, and the warning says so.
        const again = lastTaken(data.ingestions.filter(i => i.id !== editing?.id && i.time <= time), entry.id, detail, time);
        const same = again?.dose;
        const c = again?.course;
        const ago = same ? Math.max(1, Math.round((time - same.time) / 60000)) : 0;
        const longest = c ? latestOf(c) : 0;
        const level = wordingOf(detail ?? undefined) === 'level';
        // Taken every day, for what it is or because it's on this person's own
        // list. Never alcohol: nobody is given an interval to drink at, and what
        // may still be in the blood matters more.
        const daily = takenDaily(detail ?? {}) || (entry.id !== 'alcohol' && meds.some(m => m.id === entry.id));
        // One from the last day, or felt for longer than that and not over yet.
        if (again && same && (time - same.time <= DAY || (ago < longest && !level && !c?.fromHalfLife))) {
            const took = { 0: nameOf(entry), 1: same.dose != null ? ` (${amountText(same)})` : '', 2: formatMinutes(ago) };
            const say = () => {
                if (!c || ago >= longest) return tr('You took {0}{1} {2} ago.', took);
                // Taken on a schedule, the next one is due while this one still works;
                // anything else taken every day, once this one has usually ended.
                if (level || (daily && ago >= c.over)) return tr('You took {0}{1} {2} ago. Take the next dose at the interval you were given: taken early, doses add up.', took);
                // Many of these are taken every day too.
                if (c.fromHalfLife) return tr('You took {0}{1} {2} ago. By its half-life, some may still be in your body: taken early, doses add up.', took);
                // From every drink of the session, not just the last.
                if (again.byBlood) return tr('You took {0}{1} {2} ago. There may still be alcohol in your blood until around {3}, so another drink adds to it.', { ...took, 3: clockBy(same.time + longest * 60_000, time) });
                const lasts = { ...took, 3: formatMinutes(longest) };
                if (!again.exact) return tr('You took {0}{1} {2} ago. There’s no data on how long it lasts by this route; by other routes, up to {3}. Another dose may add to what’s still active.', lasts);
                if (ago < c.over) return tr('You took {0}{1} {2} ago. It can last up to {3}, so another dose adds to what’s still active.', lasts);
                return tr('You took {0}{1} {2} ago. It can last up to {3}, so another dose may add to what’s still active.', lasts);
            };
            out.push({ key: 'redose', tone: 'warning', text: say() });
        }
        // The same drug under its other name: a dose from the last day, or one
        // taken every day. Not a mix, but the doses add up all the same.
        const twin = takenAs(recent, entry, byId, time);
        const twinMed = meds.map(m => byId.get(m.id)!).find(e => e.id !== entry.id && sameDrug(e, entry));
        if (twin)
            out.push({
                key: 'same-drug',
                tone: 'danger',
                text: tr('You took {0}{1} {2} ago, and it’s the same drug as {3}. The doses add up, and lithium can build up to a poisonous level.', {
                    0: nameOf(byId.get(twin.substance)!),
                    1: twin.dose != null ? ` (${amountText(twin)})` : '',
                    2: formatMinutes(Math.max(1, Math.round((time - twin.time) / 60000))),
                    3: nameOf(entry),
                }),
            });
        else if (twinMed)
            out.push({
                key: 'same-drug',
                tone: 'danger',
                text: tr('You take {0} every day, and it’s the same drug as {1}. If this is on top of it, the doses add up, and lithium can build up to a poisonous level.', { 0: nameOf(twinMed), 1: nameOf(entry) }),
            });
        // Anything else from the last day it mixes badly with.
        const seen = new Set<string>();
        const pairs: PairResult[] = [];
        for (const i of recent) {
            const other = byId.get(i.substance);
            if (!other || sameDrug(other, entry) || seen.has(other.id)) continue;
            seen.add(other.id);
            pairs.push(checkPair(entry, other, detail ?? undefined, others[other.id], matrix));
        }
        // One line for each verdict, naming everything it holds: five things
        // that each want care are one warning, not five saying the same.
        const byVerdict = (ps: PairResult[]) => {
            const m = new Map<PairResult['verdict'], PairResult[]>();
            for (const p of [...ps].sort((a, b) => RANK[b.verdict] - RANK[a.verdict])) m.set(p.verdict, [...(m.get(p.verdict) ?? []), p]);
            return [...m.entries()];
        };
        byVerdict(pairs.filter(p => RANK[p.verdict] >= RANK.Caution)).forEach(([k, ps]) => {
            const v = VERDICT[k];
            out.push({
                key: `24h-${k}`,
                tone: v.tone === 'danger' ? 'danger' : 'warning',
                text: tr('{0} with {1}, taken in the last 24 hours. {2}', { 0: tr(v.label), 1: phraseList(ps.map(p => nameOf(p.b))), 2: tr(v.meaning) }),
            });
        });
        // A medicine taken every day counts as taken today. Then what was
        // logged days ago and may still be at work.
        const further: { p: PairResult; ago?: number }[] = [];
        for (const m of meds) {
            const other = byId.get(m.id);
            if (!other || sameDrug(other, entry) || seen.has(other.id)) continue;
            seen.add(other.id);
            further.push({ p: checkPair(entry, other, detail ?? undefined, others[other.id], matrix) });
        }
        for (const i of still) {
            const other = byId.get(i.substance);
            if (!other || sameDrug(other, entry) || seen.has(other.id)) continue;
            seen.add(other.id);
            further.push({ p: checkPair(entry, other, detail ?? undefined, others[other.id], matrix), ago: Math.round((time - i.time) / 60000) });
        }
        further
            .filter(f => RANK[f.p.verdict] >= RANK.Caution)
            .sort((a, b) => RANK[b.p.verdict] - RANK[a.p.verdict])
            .forEach(({ p, ago }) => {
                const v = VERDICT[p.verdict];
                out.push({
                    key: p.b.id,
                    tone: v.tone === 'danger' ? 'danger' : 'warning',
                    text:
                        ago == null
                            ? tr('{0} with {1}, which you take every day. {2}', { 0: tr(v.label), 1: nameOf(p.b), 2: tr(v.meaning) })
                            : tr('{0} with {1}, taken {2} ago and probably still active. {3}', { 0: tr(v.label), 1: nameOf(p.b), 2: formatMinutes(ago), 3: tr(v.meaning) }),
                });
            });
        return out;
    }, [entry, recent, time, detail, byId, others, matrix, meds, still, key, limit, paracetamol, data.ingestions, editing?.id, dose, doseOk, unit, shown]);

    // What was written the last night this was taken, shown before it's taken again.
    const last = useMemo(() => (key && !editing && feat.on('lastTime') ? lastTime(data, key, time) : null), [key, editing, data, time, feat.on]);

    // Not one that's only read about (oxygen, air).
    const hits = useMemo(() => (index && q.trim() ? search(index, q, 8).filter(h => !h.entry.learn).slice(0, 6) : []), [index, q]);
    // What's been logged lately, each with the amount it was last logged
    // at: one tap fills the form in as it was then (the time is now), and
    // Log it logs it again.
    const lately = useMemo(() => {
        const seen = new Set<string>();
        const out: { substance: string; name: string; last: Ingestion }[] = [];
        for (const i of [...data.ingestions].sort((a, b) => b.time - a.time)) {
            if (seen.has(i.substance)) continue;
            seen.add(i.substance);
            const known = byId.get(i.substance);
            out.push({ substance: i.substance, name: known ? nameOf(known) : i.name, last: i });
            if (out.length >= 8) break;
        }
        return out;
    }, [data.ingestions, byId]);
    // The amounts this was taken at before, this way, newest first: one tap fills one in.
    const before = useMemo(() => {
        if (!key || !route) return [];
        const seen = new Set<string>();
        const out: { dose: number; unit: string; purity?: number }[] = [];
        for (const i of [...data.ingestions].sort((a, b) => b.time - a.time)) {
            if (i.substance !== key || i.route !== route || i.dose == null || i.id === editing?.id) continue;
            const weighed = i.purity ? parseFloat(((i.dose * 100) / i.purity).toPrecision(6)) : i.dose;
            const k = `${weighed}|${i.unit}|${i.purity ?? ''}`;
            if (seen.has(k)) continue;
            seen.add(k);
            out.push({ dose: weighed, unit: i.unit, ...(i.purity ? { purity: i.purity } : {}) });
            if (out.length >= 5) break;
        }
        return out;
    }, [key, route, data.ingestions, editing?.id]);
    const names = useMemo(() => namesOf(data.others ?? []), [data.others]);
    const swallowed = /^oral$/i.test(route);
    const endOk = end == null || end > time;
    const canSave = !!name && doseOk && Number.isFinite(time) && endOk && (!naming || !!who.trim());

    const save = () => {
        if (!canSave) return;
        onSave({
            id: editing?.id,
            substance: entry?.id ?? name,
            name,
            route: route || 'Oral',
            dose: dose,
            unit: unit || row?.unit || 'mg',
            estimate,
            time,
            // Written out even when empty, so an edit that clears the note or
            // moves the dose back into the session before takes: the journal
            // lays the edit over the old dose, which would keep both.
            note: note.trim() || undefined,
            fresh: (joins ? fresh : editing?.fresh) ? true : undefined,
            end: end != null && end > time ? end : undefined,
            stomach: swallowed ? stomach : undefined,
            purity: purity != null && purityOk && purity < 100 && dose != null ? purity : undefined,
            who: who.trim() || undefined,
        });
    };

    const label = 'block text-xs font-medium text-[var(--text-muted)] mb-1.5';
    const chip = (active: boolean) =>
        `chip ${active ? 'chip-on' : 'chip-static'}`;

    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={e => {
                e.preventDefault();
                save();
            }}
        >
            {/* What */}
            <div>
                <span className={label}>{tr('Substance')}</span>
                {name ? (
                    <div className="flex items-center gap-3 min-h-11">
                        {entry && <Molecule id={entry.id} form={entry.form} size="sm" />}
                        <span className="flex-1 min-w-0">
                            <span className="block text-sm font-medium text-[var(--text)]">{shown}</span>
                            {!entry && <span className="block text-xs text-[var(--text-muted)]">{tr('Not in the catalogue')}</span>}
                        </span>
                        {!editing && (
                            <button
                                type="button"
                                className="inline-flex h-8 items-center gap-1 px-2.5 text-sm font-medium rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
                                onClick={() => {
                                    setSubstance(null);
                                    setCustom('');
                                    setRoute('');
                                    setUnit('');
                                    setTimeout(() => searchRef.current?.focus(), 0);
                                }}
                            >
                                {tr('Change')}
                            </button>
                        )}
                    </div>
                ) : (
                    <div>
                        <SearchField
                            ref={searchRef}
                            value={q}
                            onChange={setQ}
                            label={tr('Find the substance')}
                            placeholder={tr('Name or street name')}
                            autoFocus
                        />
                        {!q.trim() && packs.length > 0 && (
                            <div className="mt-3">
                                <span className={label}>{tr('Packs')}</span>
                                <div className="flex flex-wrap gap-2">
                                    {packs.map(p => (
                                        <button
                                            type="button"
                                            key={p.id}
                                            className="chip chip-static gap-1.5 text-[var(--text)] hover:bg-[var(--surface-hover)]"
                                            onClick={() => onPack!(p.id)}
                                        >
                                            {p.name}
                                            <span className="font-normal tabular-nums text-[var(--text-muted)]">{p.items.length}</span>
                                        </button>
                                    ))}
                                    <button
                                        type="button"
                                        className="chip chip-on hover:bg-[var(--accent-subtle)]"
                                        onClick={() => onPack!('new')}
                                    >
                                        <Plus size={14} strokeWidth={2} />
                                        {tr('New pack')}
                                    </button>
                                </div>
                            </div>
                        )}
                        {!q.trim() && lately.length > 0 && (
                            <div className="mt-3">
                                {packs.length > 0 && <span className={label}>{tr('Recently logged')}</span>}
                                <div className="flex flex-wrap gap-2">
                                    {lately.map(l => (
                                        <button
                                            type="button"
                                            key={l.substance}
                                            className="chip chip-static gap-1.5 text-[var(--text)] hover:bg-[var(--surface-hover)]"
                                            onClick={() => {
                                                if (byId.get(l.substance)) setSubstance(l.substance);
                                                else setCustom(l.last.name);
                                                setRoute(l.last.route);
                                                setDoseText(l.last.dose != null ? String(l.last.dose) : '');
                                                setUnit(l.last.unit);
                                                setEstimate(l.last.estimate);
                                            }}
                                        >
                                            {l.name}
                                            {l.last.dose != null && (
                                                <span className="font-normal tabular-nums text-[var(--text-muted)]">
                                                    {l.last.estimate ? '~' : ''}
                                                    {fmtDose(l.last.dose)} {unitText(l.last.unit)}
                                                </span>
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {!q.trim() && ((onPack && feat.on('packs') && packs.length === 0) || (onProduct && feat.on('products'))) && (
                            <div className="mt-3 flex flex-col items-start gap-2 text-sm">
                                {onPack && feat.on('packs') && packs.length === 0 && (
                                    <button type="button" className="link-button" onClick={() => onPack()}>
                                        {tr('A pack of doses taken together')}
                                    </button>
                                )}
                                {onProduct && feat.on('products') && (
                                    <button type="button" className="link-button" onClick={() => onProduct()}>
                                        {tr('A product with several ingredients')}
                                    </button>
                                )}
                            </div>
                        )}
                        {isCareSearch(q) && <CareNote q={q} />}
                        {q.trim() && (
                            <div className="mt-2 flex flex-col">
                                {/* Saved packs matching the search query. */}
                                {onPack &&
                                    feat.on('packs') &&
                                    packHits.map(p => (
                                        <button
                                            type="button"
                                            key={p.id}
                                            className="flex items-center gap-3 py-2 text-start rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] -mx-2 px-2"
                                            onClick={() => onPack(p.id)}
                                        >
                                            <span className="flex-1 min-w-0 text-sm text-[var(--text)]">
                                                {p.name}
                                                <span className="block truncate text-xs text-[var(--text-muted)]">{packSummary(p, byId)}</span>
                                            </span>
                                            <span className="shrink-0 text-xs text-[var(--text-muted)]">{tr('Pack')}</span>
                                        </button>
                                    ))}
                                {/* A box the site knows (lib/products.ts), opened in the product form. */}
                                {onProduct &&
                                    feat.on('products') &&
                                    searchKnownProducts(q).map(p => (
                                        <button
                                            type="button"
                                            key={p.id}
                                            className="flex items-center gap-3 py-2 text-start rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] -mx-2 px-2"
                                            onClick={() => onProduct(`known:${p.id}`)}
                                        >
                                            <span className="flex-1 min-w-0 text-sm text-[var(--text)]">
                                                {p.name}
                                                <span className="block text-xs text-[var(--text-muted)]">{knownWhat(p)}</span>
                                            </span>
                                        </button>
                                    ))}
                                {hits.map(h => (
                                    <button
                                        type="button"
                                        key={h.entry.id}
                                        className="flex items-center gap-3 py-2 text-start rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] -mx-2 px-2"
                                        onClick={() => {
                                            setSubstance(h.entry.id);
                                            setQ('');
                                            setRoute('');
                                            setUnit('');
                                        }}
                                    >
                                        <Molecule id={h.entry.id} form={h.entry.form} size="xs" />
                                        <span className="flex-1 min-w-0 text-sm text-[var(--text)]">
                                            {nameOf(h.entry)}
                                        </span>
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    className="flex items-center gap-3 py-2 text-start text-sm text-[var(--text-muted)] rounded-[var(--radius-md)] hover:bg-[var(--surface-hover)] -mx-2 px-2"
                                    onClick={() => {
                                        setCustom(q.trim());
                                        setQ('');
                                        setUnit('mg');
                                    }}
                                >
                                    {tr('Log “{0}” as written', { 0: q.trim() })}
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {name && (
                <>
                    {last && <LastTimeNote last={last} />}

                    {/* How */}
                    <div>
                        <span className={label}>{tr('Route')}</span>
                        {/* A row of chips tall from the start, so the lines
                            under it stay where they are when the routes come.
                            Until then: the route already known (an entry being
                            edited), or the wait mark, which keeps quiet for
                            the first 300ms. */}
                        <div className="flex min-h-8 flex-wrap items-center gap-2" aria-busy={!routes}>
                            {routes ? (
                                routes.map(r => (
                                    <button type="button" key={r} className={chip(route === r)} aria-pressed={route === r} onClick={() => setRoute(r)}>
                                        <RouteName roa={r} swatch={detail?.doseRows.find(d => d.roa === r)?.swatch} />
                                    </button>
                                ))
                            ) : route ? (
                                <button type="button" className={chip(true)} aria-pressed>
                                    <RouteName roa={route} swatch={detail?.doseRows.find(d => d.roa === route)?.swatch} />
                                </button>
                            ) : (
                                <WaitMark className="text-[var(--text-muted)]" />
                            )}
                        </div>
                        {/* Swallowed: how full the stomach was, which holds back when it starts. */}
                        {swallowed && (
                            <div className="mt-3">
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
                            </div>
                        )}
                    </div>

                    {/* How much */}
                    <div>
                        <label className={label} htmlFor="dose-amount">
                            {tr('Amount')}
                        </label>
                        <input
                            id="dose-amount"
                            className={`input-base w-full text-lg tabular-nums ${doseText ? 'is-inked' : ''}`}
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder={tr('Optional')}
                            value={doseText}
                            onChange={e => setDoseText(e.target.value)}
                            aria-invalid={!doseOk}
                        />
                        {/* The unit as chips, as the route is: one tap, all of
                            them in sight, nothing unfolding over the form. The
                            one its doses are given in comes first. */}
                        <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label={tr('Unit')}>
                            {[...new Set([row?.unit, ...UNITS, unit].filter(Boolean) as string[])].map(u => (
                                <button type="button" key={u} className={chip((unit || row?.unit) === u)} aria-pressed={(unit || row?.unit) === u} onClick={() => setUnit(u)}>
                                    {tr(u, undefined, 'unit')}
                                </button>
                            ))}
                        </div>
                        {row?.segments && rail && inRowUnit != null && !cnHidesDose(entry?.id) && (
                            /* Slid along, the rail carries the amount, in the unit its
                               doses are given in. A finger's tap leaves it alone:
                               the form is scrolled past here, and what was typed
                               must not change under a thumb put down to scroll. */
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
                                    tone={band ? BAND_TONE[band] : place ? 'text-[var(--text)]' : ''}
                                />
                            </div>
                        )}
                        {before.length > 0 && (
                            <div className="mt-3">
                                <span className={label}>{tr('Previous doses')}</span>
                                <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Previous doses')}>
                                    {before.map(b => {
                                        const on = typed === b.dose && unit === b.unit && (purity ?? undefined) === b.purity;
                                        return (
                                            <button
                                                type="button"
                                                key={`${b.dose}|${b.unit}|${b.purity ?? ''}`}
                                                className={`${chip(on)} tabular-nums`}
                                                aria-pressed={on}
                                                onClick={() => {
                                                    setDoseText(String(b.dose));
                                                    setUnit(b.unit);
                                                    setPurityText(b.purity ? String(b.purity) : '');
                                                }}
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
                        {paracetamol && paracetamol.mg > 0 && paracetamol.mg <= PARACETAMOL_DAY_MG && (
                            <p className="mt-2 text-xs tabular-nums text-[var(--text-muted)]">
                                <Roll text={tr('With this dose: {0} of paracetamol in 24 hours. The adult limit is 4 g.', { 0: gramsText(paracetamol.mg) })} />
                            </p>
                        )}
                        {row?.absorbed && (
                            <p className="mt-2 text-xs text-[var(--text-muted)]">
                                {tr('{0} of a dose taken this way reaches the blood.', { 0: absorbedText(row.absorbed).replace(/^./, c => c.toUpperCase()) })}
                            </p>
                        )}
                        {liquids.map(l => (
                            <button type="button" key={l.id} className="link-button mt-2 block text-start text-sm" onClick={() => onProduct!(l.id)}>
                                {tr('Measure it from {0}', { 0: l.name })}
                            </button>
                        ))}
                        <label className="mt-3 flex items-center justify-between gap-3 text-sm text-[var(--text)]">
                            <span>{tr('Estimate')}</span>
                            <Switch checked={estimate} onChange={setEstimate} label={tr('The amount is a guess')} />
                        </label>
                        <label className="mt-3 flex items-center justify-between gap-3 text-sm text-[var(--text)]" htmlFor="dose-purity">
                            <span>{tr('Purity')}</span>
                            <span className="flex items-center gap-1.5">
                                <input
                                    id="dose-purity"
                                    className={`input-base w-20 text-end tabular-nums ${purityText ? 'is-inked' : ''}`}
                                    inputMode="decimal"
                                    autoComplete="off"
                                    placeholder="100"
                                    value={purityText}
                                    onChange={e => setPurityText(e.target.value)}
                                    aria-invalid={!purityOk}
                                />
                                <span className="text-[var(--text-muted)]">%</span>
                            </span>
                        </label>
                        {purity != null && purityOk && purity < 100 && typed != null && dose != null && (
                            <p className="mt-1.5 text-xs tabular-nums text-[var(--text-muted)]">
                                <Roll text={tr('{0} {1} of it is the substance itself, and that is what’s logged.', { 0: fmtAmount(dose), 1: tr(unit || row?.unit || 'mg', undefined, 'unit') })} />
                            </p>
                        )}
                    </div>

                    {/* When: as a substance's page asks it, a line that says
                        the time and unfolds the 24-hour dial, the effect drawn
                        round it from the knob. Turning the dial keeps to the
                        last day (a time later than an hour from now is
                        yesterday's); the line under it is for any other day. */}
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
                                        course={courseForDose(detail?.durationRows, { route, time, end, stomach })?.course ?? null}
                                    />
                                    <label className="mt-3 flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                                        <span>{tr('Another day')}</span>
                                        <input
                                            id="dose-time"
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
                        {/* Taken over a while (a drink sipped, a joint passed
                            round): until when, and the curve is spread out to it. */}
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
                                        <button type="button" key={m} className={`${chip(end === time + m * 60_000)} tabular-nums`} aria-pressed={end === time + m * 60_000} onClick={() => setEnd(time + m * 60_000)}>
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
                        {/* Whether it starts a new session hangs on when it was
                            taken, so it's asked here, under the time. */}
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
                        <label className={label} htmlFor="dose-note">
                            {tr('Note')}
                        </label>
                        <textarea
                            id="dose-note"
                            rows={2}
                            className={`input-base w-full resize-none ${note ? 'is-inked' : ''}`}
                            placeholder={tr('Where you got it, how it felt…')}
                            value={note}
                            onChange={e => setNote(e.target.value)}
                        />
                    </div>

                    {/* Whose dose: the journal's own, or a friend's in the
                        same session, kept apart from the journal's own. */}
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

                    {key && !editing && !forOther && feat.on('limits') && !limit?.max && !limit?.gap && (
                        <p className="-mt-2 text-xs text-[var(--text-muted)]">
                            <Link to={{ page: 'journal', substance: key }} className="underline underline-offset-[3px]">
                                {tr('Set a limit for {0}', { 0: shown })}
                            </Link>
                        </p>
                    )}

                    {!forOther && warnings.length > 0 && (
                        <div className="flex flex-col gap-2" role="status">
                            {warnings.map(w => (
                                <p
                                    key={w.key}
                                    className={`flex gap-2 text-sm leading-relaxed ${w.tone === 'danger' ? 'text-[var(--danger)]' : 'text-[var(--warning)]'}`}
                                >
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
                </>
            )}

            <div className="flex items-center gap-3 pt-1">
                <button type="submit" className="btn-primary" disabled={!canSave}>
                    {editing ? tr('Save') : tr('Log it')}
                </button>
                <button type="button" className="btn-secondary" onClick={onCancel}>
                    {tr('Cancel')}
                </button>
                {onDelete && (
                    <button type="button" className="ms-auto inline-flex h-9 items-center gap-1 px-3 text-sm font-medium rounded-full text-[var(--danger)] hover:bg-[var(--surface-hover)]" onClick={onDelete}>
                        <Trash size={18} strokeWidth={1.5} />
                        {tr('Delete')}
                    </button>
                )}
            </div>
        </form>
    );
}
