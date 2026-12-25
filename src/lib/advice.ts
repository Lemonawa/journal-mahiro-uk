import { convertAmount, type Detail, type IndexEntry } from './data';
import { courseForDose, latestOf, type Course } from './time';
import { alcoholGrams, bloodAlcohol } from './alcohol';
import { getWeight } from './store';
import { sameDrug } from './mix';
import { mianserinWithMaoi } from './traits';
import { wordingOf } from './wording';
import { SESSION_GAP, historyOf, sessionsOf, type Ingestion, type JournalData, type Session } from './journal';

/* What the journal says back, worked out from what's in it. Nothing here
   draws anything: the dose form, the journal's pages and the page for the
   crew read these and word them. */

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/* ── how long a drug stays ──────────────────────────────────────────────
   The dose form warns about what was logged in the last day. Some drugs
   are still at work long after that: an antidepressant with a half-life of
   days, an MAOI whose effect outlasts the drug itself. So a dose stays in
   reckoning for five half-lives (after which about 3% is left), by the
   half-life its page gives, for a day at the least and three weeks at the
   most. Where a drug's label gives a longer wait than its half-life would,
   the label's is used. */

const SPAN = /(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\)?\s*(minutes?|mins?|hours?|hrs?|h|days?|d|weeks?)\b/i;
const IN_HOURS: Record<string, number> = { m: 1 / 60, h: 1, d: 24, w: 168 };

/** The first half-life a line gives, at its upper end, in hours:
 *  "1–3 days (acute); 4–6 days (chronic)" is 72. */
export function halfLifeHours(says?: string): number | null {
    const m = says?.match(SPAN);
    if (!m) return null;
    const v = parseFloat(m[2] ?? m[1]);
    const u = m[3].toLowerCase();
    const k = IN_HOURS[u.startsWith('min') ? 'm' : u[0]];
    return Number.isFinite(v) && k ? v * k : null;
}

/** Waits a label gives that the half-life wouldn't, in days. Fluoxetine:
 *  five weeks before an MAOI, for its metabolite (the Prozac label). The
 *  MAOIs that bind for good: fourteen days, until the enzyme is made again
 *  (the Nardil, Marplan, Parnate and Emsam labels). */
const WAITS: Record<string, number> = {
    fluoxetine: 35,
    phenelzine: 14,
    isocarboxazid: 14,
    tranylcypromine: 14,
    selegiline: 14,
    iproniazid: 14,
    nialamide: 14,
    pargyline: 14,
};

/** How far back the journal is read for what may still be at work. */
export const LINGER_DAYS = 35;
const MOST_FROM_HALF_LIFE = 21 * 24;

/** For how many hours after a dose it is still reckoned with. */
export function lingerHours(id: string, detail?: Detail): number {
    const wait = WAITS[id];
    if (wait) return wait * 24;
    const half =
        halfLifeHours(detail?.pharmacology?.body?.find(b => b.what === 'halfLife')?.says) ??
        halfLifeHours(detail?.halfLife) ??
        halfLifeHours(detail?.durationRows?.find(r => r.halfLife)?.halfLife);
    return half ? Math.min(MOST_FROM_HALF_LIFE, Math.max(24, half * 5)) : 24;
}

/** The doses logged more than a day before `time` whose drug may still be
 *  at work then: the latest of each substance. */
export function lingering(
    ingestions: Ingestion[], details: Record<string, Detail | undefined>, time: number, skipId?: string,
    current?: IndexEntry, byId?: ReadonlyMap<string, IndexEntry>,
): Ingestion[] {
    const latest = new Map<string, Ingestion>();
    for (const i of ingestions) {
        if (i.id === skipId) continue;
        const ago = time - i.time;
        if (ago <= DAY || ago > LINGER_DAYS * DAY) continue;
        // UK SmPC §4.5 gives two weeks after an MAOI and one to two
        // weeks in reverse. Use the upper end only for this pair.
        const other = byId?.get(i.substance);
        const wait = current && other && mianserinWithMaoi(current, other) ? 14 * DAY : 0;
        if (ago >= Math.max(wait, lingerHours(i.substance, details[i.substance]) * HOUR)) continue;
        const had = latest.get(i.substance);
        if (!had || had.time < i.time) latest.set(i.substance, i);
    }
    return [...latest.values()];
}

/* ── last time ──────────────────────────────────────────────────────── */

export interface LastTime {
    session: Session;
    /** What was written of the session as a whole. */
    note?: string;
    rating?: string;
    title?: string;
    /** What was written beside this substance's own doses that night. */
    doseNotes: string[];
    doses: Ingestion[];
}

/** The last night `substance` was taken that has something written about
 *  it, before the night a dose at `time` would belong to. */
export function lastTime(data: JournalData, substance: string, time: number): LastTime | null {
    for (const s of sessionsOf(data.ingestions)) {
        if (s.end >= time - SESSION_GAP) continue;
        const doses = s.ingestions.filter(i => i.substance === substance);
        if (!doses.length) continue;
        const meta = data.meta?.[s.id] ?? {};
        const doseNotes = doses.map(i => i.note?.trim()).filter((n): n is string => !!n);
        const note = meta.note?.trim();
        if (!note && !doseNotes.length) continue;
        return { session: s, ...(note ? { note } : {}), ...(meta.rating ? { rating: meta.rating } : {}), ...(meta.title ? { title: meta.title } : {}), doseNotes, doses };
    }
    return null;
}

/* ── limits ─────────────────────────────────────────────────────────── */

/** The doses that are one night with a dose taken at `time`: within twelve
 *  hours of one another, in a chain, either side of it. */
export function nightOf(ingestions: Ingestion[], time: number, skipId?: string): Ingestion[] {
    const probe: Ingestion = { id: '\u0000probe', substance: '', name: '', route: '', dose: null, unit: '', estimate: false, time };
    const s = sessionsOf([...ingestions.filter(i => i.id !== skipId), probe]).find(x => x.ingestions.includes(probe));
    return (s?.ingestions ?? []).filter(i => i !== probe);
}

/** How much of `substance` the night already holds, in `unit`. `unknown`
 *  counts the doses that can't be added up: no amount, or another kind of unit. */
export function nightTotal(ingestions: Ingestion[], substance: string, time: number, unit: string, skipId?: string): { total: number; unknown: number } {
    let total = 0;
    let unknown = 0;
    for (const i of nightOf(ingestions, time, skipId)) {
        if (i.substance !== substance) continue;
        const v = i.dose == null ? null : convertAmount(i.dose, i.unit, unit);
        if (v == null) unknown++;
        else total += v;
    }
    return { total, unknown };
}

/** When `substance` was last taken on a night before the one a dose at
 *  `time` belongs to, or null if never. */
export function lastNightOf(ingestions: Ingestion[], substance: string, time: number, skipId?: string): number | null {
    const tonight = new Set(nightOf(ingestions, time, skipId).map(i => i.id));
    let last: number | null = null;
    for (const i of ingestions)
        if (i.substance === substance && i.id !== skipId && !tonight.has(i.id) && i.time < time && (last == null || i.time > last)) last = i.time;
    return last;
}

/* ── paracetamol ────────────────────────────────────────────────────────
   Cold medicines carry it beside what they're taken for, and it is the
   part that does the lasting harm. The NHS's limit for an adult is eight
   500 mg tablets, 4 g, in 24 hours, and it says to avoid taking it at the
   same time as other medicines that contain it. */

export const PARACETAMOL = 'apap';
export const PARACETAMOL_DAY_MG = 4000;
export const PARACETAMOL_SOURCE = {
    name: 'NHS',
    title: 'How and when to take paracetamol for adults',
    href: 'https://www.nhs.uk/medicines/paracetamol-for-adults/how-and-when-to-take-paracetamol-for-adults/',
};

/** Paracetamol logged in the 24 hours up to `time`, in mg. `unknown`
 *  counts doses of it with no amount that can be read as a weight. */
export function paracetamolMg(ingestions: Ingestion[], time: number, skipId?: string): { mg: number; unknown: number } {
    let mg = 0;
    let unknown = 0;
    for (const i of ingestions) {
        if (i.substance !== PARACETAMOL || i.id === skipId || i.time > time || i.time <= time - DAY) continue;
        const v = i.dose == null ? null : convertAmount(i.dose, i.unit, 'mg');
        if (v == null) unknown++;
        else mg += v;
    }
    return { mg, unknown };
}

/* ── days in a row ──────────────────────────────────────────────────────
   Some drugs, taken every day, can't safely be stopped all at once. When
   the journal shows one of them logged day after day, it says so, once,
   in the NHS's words for that kind of drug. Seven days is the journal's
   own mark for "every day", not a clinical one. */

export type StopKind = 'gabapentinoid' | 'benzodiazepine' | 'opioid' | 'z-drug';

const GABAPENTINOIDS = new Set(['pregabalin', 'gabapentin', 'gabapentin-enacarbil']);
const Z_DRUGS = new Set(['zolpidem', 'zopiclone', 'eszopiclone', 'zaleplon']);

/** The kind of drug whose page at the NHS says not to stop it suddenly. */
export function stopKind(e: Pick<IndexEntry, 'id' | 'category' | 'chemicalClass' | 'groups'>): StopKind | null {
    const chem = (e.chemicalClass || '').toLowerCase();
    if (GABAPENTINOIDS.has(e.id)) return 'gabapentinoid';
    if (Z_DRUGS.has(e.id)) return 'z-drug';
    if (chem.includes('benzodiazepine') || chem.includes('thienodiazepine') || e.groups?.includes('benzodiazepines')) return 'benzodiazepine';
    if (e.category === 'Opioid' || e.groups?.includes('opioids')) return 'opioid';
    return null;
}

export const STOP_SOURCES: Record<StopKind, { name: string; title: string; href: string }> = {
    gabapentinoid: { name: 'NHS', title: 'How and when to take pregabalin', href: 'https://www.nhs.uk/medicines/pregabalin/how-and-when-to-take-pregabalin/' },
    benzodiazepine: { name: 'NHS', title: 'Lorazepam', href: 'https://www.nhs.uk/medicines/lorazepam/' },
    opioid: { name: 'NHS', title: 'How and when to take codeine', href: 'https://www.nhs.uk/medicines/codeine/how-and-when-to-take-codeine/' },
    'z-drug': { name: 'NHS', title: 'Zolpidem', href: 'https://www.nhs.uk/medicines/zolpidem/' },
};

export const RUN_DAYS = 7;

const dayOf = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** On how many days in a row, up to today or yesterday, `substance` was
 *  logged. A day is the device's own calendar day. */
export function daysInARow(ingestions: Ingestion[], substance: string, now: number): number {
    const days = new Set(ingestions.filter(i => i.substance === substance && i.time <= now).map(i => dayOf(i.time)));
    let at = new Date(dayOf(now));
    if (!days.has(at.getTime())) at = new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1);
    let n = 0;
    while (days.has(at.getTime())) {
        n++;
        at = new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1);
    }
    return n;
}

export interface Run {
    id: string;
    days: number;
    kind: StopKind;
}

/** Every drug of those kinds logged seven days or more in a row, longest first. */
export function runs(ingestions: Ingestion[], byId: Map<string, IndexEntry>, now: number): Run[] {
    const out: Run[] = [];
    const recent = new Set(ingestions.filter(i => now - i.time < 2 * DAY && i.time <= now).map(i => i.substance));
    for (const id of recent) {
        const e = byId.get(id);
        const kind = e && stopKind(e);
        if (!kind) continue;
        const days = daysInARow(ingestions, id, now);
        if (days >= RUN_DAYS) out.push({ id, days, kind });
    }
    return out.sort((a, b) => b.days - a.days);
}

/** The body weight alcohol is reckoned with when it isn't known, in kg. */
export const SOMEONE_KG = 60;

/** A dose's course in its session: by its own route, or the longest any route
 *  lasts, never another route's shorter timing. Alcohol can still be going on
 *  for as long as the estimate under the chart has some in the blood
 *  (lib/alcohol.ts): after many drinks, hours past the longest its source
 *  gives. `kg` is the weight of whoever drank them, null when it isn't known. */
export function courseIn(s: Session, i: Ingestion, details: Record<string, Detail>, kg: number | null = getWeight()?.kg ?? null): Course | null {
    const course = courseForDose(details[i.substance]?.durationRows, i)?.course ?? null;
    const clearAt = course && alcoholGrams(i) != null ? bloodAlcohol(s.ingestions, kg ?? SOMEONE_KG)?.clearAt : undefined;
    if (!course || clearAt == null) return course;
    return { ...course, latest: Math.max(latestOf(course), (clearAt - i.time) / 60_000) };
}

/** The dose to go by when a substance is taken again at time `t`: its newest
 *  that may not be over yet, or else its newest. One swallowed before can
 *  outlast one snorted since. With its course (null with no timing), whether
 *  that's its own route's (`exact`), and whether it's the blood alcohol
 *  estimate that says how long (`byBlood`). Null when it was never logged. */
export function lastTaken(list: Ingestion[], id: string, detail: Detail | null | undefined, t: number) {
    // The longest any lasts, estradiol cypionate injected, is two weeks.
    const lately = (i: Ingestion) => Math.abs(t - i.time) < 15 * DAY;
    const doses = historyOf(list, id).filter((i, k) => !k || lately(i));
    // Only alcohol goes by what else is in its session.
    const sessions = detail && doses.some(i => alcoholGrams(i) != null) ? sessionsOf(list.filter(lately)) : [];
    const read = (dose: Ingestion) => {
        const own = courseForDose(detail?.durationRows, dose);
        const s = own && sessions.find(x => x.ingestions.includes(dose));
        const course = s ? courseIn(s, dose, { [id]: detail! }) : (own?.course ?? null);
        return { dose, course, exact: !!own?.exact, byBlood: !!own && latestOf(course!) > latestOf(own.course) };
    };
    const reads = doses.map(read);
    return reads.find(({ dose, course }) => course && dose.time <= t && t < dose.time + latestOf(course) * 60_000) ?? reads[0] ?? null;
}

/** The newest dose in the day before `t` of the same drug under its other name:
 *  lithium, when it's lithium carbonate being logged. The two add up. */
export function takenAs(list: Ingestion[], entry: IndexEntry, byId: ReadonlyMap<string, IndexEntry>, t: number): Ingestion | undefined {
    const other = (i: Ingestion) => {
        const e = byId.get(i.substance);
        return !!e && e.id !== entry.id && sameDrug(e, entry);
    };
    return list.filter(i => i.time <= t && t - i.time <= DAY && other(i)).sort((a, b) => b.time - a.time)[0];
}

/** When a session is over: the latest any of its doses can still be going on
 *  (6 hours on, if not known), as each dose's own line says.
 *
 *  A level worked out from the half-life can run for days (lithium's 24 h): it
 *  doesn't hold a session open past `hold` minutes, 12 hours, or a medicine
 *  taken daily would make one session of every day. */
export function sessionEnd(s: Session, details: Record<string, Detail>, hold = 720) {
    return Math.max(...s.ingestions.map(i => doseEnd(s, i, details, hold)));
}

function doseEnd(s: Session, i: Ingestion, details: Record<string, Detail>, hold = 720) {
    const c = courseIn(s, i, details);
    const latest = c ? latestOf(c) : 360;
    return i.time + (c?.fromHalfLife ? Math.min(latest, hold) : latest) * 60_000;
}

/** Whether a session is over at `t`: everything in it has ended, as each
 *  dose's own line says. No grace after that, so the next dose starts a
 *  new session as soon as the last one reads 已结束 (asked, IngestionForm). */
export function sessionOver(s: Session, details: Record<string, Detail>, t: number) {
    return t >= sessionEnd(s, details);
}

/* ── what's going on now ────────────────────────────────────────────── */

/** How far back a dose can still be going on: the longest any lasts,
 *  estradiol cypionate injected, is two weeks. */
export const GOING_DAYS = 15;

export interface Going {
    session: Session;
    /** Its doses to show. */
    doses: Ingestion[];
    /** The newest session, with all of them; else only what's still active. */
    whole?: boolean;
}

/** When each drink is out of the blood, whatever session it's logged in: one
 *  taken while there's still some from the last is added to it, and they're
 *  gone together. One session a drink, and each would seem to be over alone. */
function soberAt(doses: Ingestion[], kg: number): Map<string, number> {
    const out = new Map<string, number>();
    let run: Ingestion[] = [];
    let clear = -Infinity;
    for (const i of doses.filter(i => alcoholGrams(i) != null).sort((a, b) => a.time - b.time)) {
        run = i.time <= clear ? [...run, i] : [i];
        clear = bloodAlcohol(run, kg)?.clearAt ?? i.time;
        for (const x of run) out.set(x.id, clear);
    }
    return out;
}

/** The sessions still going on at `now`, the newest first. A dose is logged as
 *  a new session of its own unless it's added to one, so what was taken before
 *  can still be at work beside it.
 *
 *  The newest that has begun, or begins within the hour, is there with all its
 *  doses until it's over. Of one before it, only what's still active, with
 *  every dose of it. Not what's always there and isn't felt: a medicine on the
 *  daily list, a hormone, heart medicine or vitamin, water, sugar. An injection
 *  that lasts two weeks would keep something "going on" all the time. `byId`
 *  says what kind a thing is when its details wouldn't load.
 *
 *  `known`: whether it's known yet how long a session's doses last. Until it
 *  is, one that came before isn't counted, and one that seems to be over isn't
 *  passed over for them. With nothing going on, one logged for later. */
export function goingOn(
    sessions: Session[], details: Record<string, Detail>, now: number,
    known: (s: Session) => boolean = () => true, daily: ReadonlySet<string> = new Set(), byId?: ReadonlyMap<string, IndexEntry>,
): Going[] {
    const begun = sessions.filter(s => s.start <= now + HOUR && now - s.end < GOING_DAYS * DAY);
    const [newest, ...before] = begun;
    const sober = soberAt(begun.flatMap(s => s.ingestions), getWeight()?.kg ?? SOMEONE_KG);
    const active = (s: Session, i: Ingestion) => now < Math.max(doseEnd(s, i, details), sober.get(i.id) ?? 0);
    const whole = (s?: Session) => (s?.ingestions.some(i => active(s, i)) ? [{ session: s, doses: s.ingestions, whole: true }] : []);
    if (!newest) return whole(sessions[0]);
    const out: Going[] = whole(newest);
    if (!out.length && !known(newest)) return out;
    const always = (id: string) => {
        const d = details[id] ?? byId?.get(id);
        const w = wordingOf(d);
        return daily.has(id) || w === 'absorb' || w === 'sugar' || (w === 'level' && d?.category !== 'Antidepressant' && d?.category !== 'Antipsychotic');
    };
    for (const s of before) {
        if (!known(s)) continue;
        const still = new Set(s.ingestions.filter(i => !always(i.substance) && active(s, i)).map(i => i.substance));
        if (still.size) out.push({ session: s, doses: s.ingestions.filter(i => still.has(i.substance)) });
    }
    // Not before it's known that nothing is: it would be shown, then swapped.
    return !out.length && sessions[0] !== newest && before.every(known) ? whole(sessions[0]) : out;
}

/** One active session as Overview lists it: the newest one whole, and an
 *  earlier one narrowed to the doses still active and their own span, so a
 *  dose taken hours into that session doesn't wear its start time. */
export function goingSession(g: Going): Session {
    if (g.whole || !g.doses.length) return g.session;
    const times = g.doses.map(i => i.time);
    return { ...g.session, start: Math.min(...times), end: Math.max(...times), ingestions: g.doses };
}

/** Those sessions as one, for a chart and what doesn't mix: what was drunk in
 *  one is still in the blood in the next. */
export function asOne(going: Going[]): Session {
    const ingestions = going.flatMap(g => g.doses).sort((a, b) => a.time - b.time);
    return { id: going[0].session.id, start: ingestions[0].time, end: ingestions[ingestions.length - 1].time, ingestions };
}

/** Which of those doses a chart has room for: all of the newest session's, and
 *  a day of those before it. */
export const chartable = (going: Going[], now: number) => (id: string) =>
    going.some(g => g.doses.some(i => i.id === id && (g.whole || now - i.time < DAY)));
