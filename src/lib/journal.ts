import { useCallback, useSyncExternalStore } from 'react';
import { go } from './router';
import { kv } from './kv';
import { validLevel, type LevelEntry } from './drugLevels';

/* The journal: what was taken, how much, how and when. Kept in this
   browser (localStorage). With an account it's also kept there, encrypted
   here before it's sent (lib/account.ts), and the copies on each device are
   merged: every dose and every session's notes carry when they last
   changed, and a deleted dose leaves its id behind in `gone`, so a merge
   keeps the newest of each and never brings a deleted one back.

   Ingestions are the record. Sessions are read from them: doses taken
   within SESSION_GAP of the one before are one session (an evening, a
   night), unless the dose was logged as the start of a new one (`fresh`),
   which is what the timeline, the interactions and the redose
   warnings are worked out over. */

export interface Ingestion {
    id: string;
    /** The catalogue id ("mdma"), or for something not in it, its name as typed. */
    substance: string;
    /** The name shown, as it was when logged. */
    name: string;
    route: string;
    /** null: the amount isn't known. */
    dose: number | null;
    unit: string;
    /** The amount is a guess. */
    estimate: boolean;
    /** When it was taken, ms since 1970. */
    time: number;
    note?: string;
    /** Taken over a while, not at once (a drink sipped over two hours): when
     *  the last of it was, ms. Its curve is drawn spread out over that time. */
    end?: number;
    /** Swallowed on how full a stomach: food delays when it starts (STOMACH in lib/time.ts). */
    stomach?: Stomach;
    /** How pure it was, in percent, where that was known or tested: `dose`
     *  is then the pure amount, and what was weighed is dose ÷ purity. */
    purity?: number;
    /** Starts a session of its own, though the last one ended less than
     *  SESSION_GAP before it: asked when it's logged after that one is over. */
    fresh?: boolean;
    /** When it was logged or last changed, ms; for merging copies. */
    at?: number;
}

/** What's said of a session as a whole, keyed by the session's id (its first dose's). */
export interface SessionMeta {
    title?: string;
    note?: string;
    favorite?: boolean;
    /** On Shulgin's scale: '-', '±', '+', '++', '+++', '++++'. */
    rating?: string;
    /** Where it was, as written. */
    place?: string;
    /** Where it was on a map, when the device was asked. */
    lat?: number;
    lon?: number;
    /** When it last changed, ms. Kept when everything else is cleared, so
     *  the clearing reaches the other devices too. */
    at?: number;
}

/** One weighing. Always kept in kilograms; shown in what Settings picks. */
export interface WeightEntry {
    id: string;
    kg: number;
    /** When it was weighed, ms since 1970. */
    time: number;
    note?: string;
    /** When it was logged or last changed, ms; for merging copies. */
    at?: number;
}

export interface JournalData {
    v: 1;
    ingestions: Ingestion[];
    /** Body weight, oldest first. Deleted ones go in `gone` like doses. */
    weights?: WeightEntry[];
    /** Each substance's colour, kept so it never changes once given. */
    colors: Record<string, string>;
    meta?: Record<string, SessionMeta>;
    /** Deleted doses: id to when, ms. */
    gone?: Record<string, number>;
    /** What the HRT tab kept, before it was taken out. Nothing reads it
     *  now; it's carried along as it was so nothing logged there is lost. */
    hrt?: unknown;
    /** Measured blood levels of medicines (lib/drugLevels.ts), oldest
     *  first. Deleted ones go in `gone`. */
    levels?: LevelEntry[];
    /** How it felt at a moment, written down then (Feeling). Deleted ones go in `gone`. */
    feels?: Feeling[];
    /** Doses logged for someone else in a session (a friend's), kept apart
     *  from the journal's own: never counted in tolerance, stats or the
     *  warnings, only shown on the session they were taken in. Deleted ones
     *  go in `gone`. */
    others?: OtherDose[];
}

/** How full the stomach was when it was swallowed. */
export type Stomach = 'empty' | 'quarter' | 'half' | 'full' | 'very';
export const STOMACHS: Stomach[] = ['empty', 'quarter', 'half', 'full', 'very'];

/** A dose someone else took: `who` is their name as written. */
export type OtherDose = Ingestion & { who: string };

/** How it felt at one moment of a session: a mark on Shulgin's scale, a few
 *  words, or both. It belongs to the session going on at its time (feelsOf),
 *  and is drawn on that session's chart where it was felt. */
export interface Feeling {
    id: string;
    /** When it was felt, ms since 1970. */
    time: number;
    /** On Shulgin's scale, as a session's rating is. */
    rating?: string;
    note?: string;
    /** When it was written or last changed, ms; for merging copies. */
    at?: number;
}

export const RATINGS = ['-', '±', '+', '++', '+++', '++++'] as const;

const KEY = 'journal.log.v1';
export const SESSION_GAP = 12 * 3600_000;

/** Colours for substances, in the order they're handed out: the site's clay
 *  and the hues around it, each readable on white and on the dark page. */
export const PALETTE = [
    'oklch(62% 0.13 40)', // terracotta
    'oklch(60% 0.12 250)', // sky
    'oklch(70% 0.13 162)', // mint
    'oklch(70% 0.13 355)', // pink
    'oklch(58% 0.14 330)', // plum
    'oklch(62% 0.11 195)', // teal
    'oklch(58% 0.15 20)', // rose
    'oklch(72% 0.1 228)', // pale blue
    'oklch(55% 0.13 285)', // indigo
    'oklch(66% 0.12 60)', // amber
];

/* Colours the palette once had, and what a substance given one wears now:
   the sage, sand and olive read muddy, so a journal kept before they went
   comes back in mint, pink and pale blue. */
const RETIRED: Record<string, string> = {
    'oklch(62% 0.12 150)': PALETTE[2],
    'oklch(70% 0.13 80)': PALETTE[3],
    'oklch(64% 0.12 110)': PALETTE[7],
};
const recolored = (colors: Record<string, string>) =>
    Object.fromEntries(Object.entries(colors).map(([k, c]) => [k, RETIRED[c] ?? c]));

function empty(): JournalData {
    return { v: 1, ingestions: [], colors: {} };
}

// Declared before the journal is first read (below), which sorts with it.
const byTime = <T extends { time: number; id: string }>(a: T, b: T) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** An empty journal, with nothing deleted. */
export const emptyJournal = (): JournalData => ({ v: 1, ingestions: [], colors: {}, meta: {}, gone: {} });

/** A journal read from storage or from the account, with anything that
 *  isn't a dose dropped. */
export function cleanJournal(raw: unknown): JournalData {
    const d = raw as JournalData;
    if (!d || typeof d !== 'object' || !Array.isArray(d.ingestions)) return emptyJournal();
    const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    return {
        v: 1,
        ingestions: d.ingestions.filter(valid),
        weights: Array.isArray(d.weights) ? d.weights.filter(validWeight) : [],
        colors: recolored(obj(d.colors) as Record<string, string>),
        meta: obj(d.meta) as Record<string, SessionMeta>,
        gone: obj(d.gone) as Record<string, number>,
        ...(d.hrt && typeof d.hrt === 'object' ? { hrt: d.hrt } : {}),
        ...(Array.isArray(d.levels) && d.levels.some(validLevel) ? { levels: d.levels.filter(validLevel).sort(byTime) } : {}),
        ...(Array.isArray(d.feels) && d.feels.some(validFeeling) ? { feels: d.feels.filter(validFeeling).sort(byTime) } : {}),
        ...(Array.isArray(d.others) && d.others.some(validOther) ? { others: d.others.filter(validOther).sort(byTime) } : {}),
    };
}

function validFeeling(f: unknown): f is Feeling {
    const x = f as Feeling;
    return !!x && typeof x === 'object' && typeof x.id === 'string' && Number.isFinite(x.time) && (typeof x.rating === 'string' || typeof x.note === 'string');
}

function read(): JournalData {
    try {
        const raw = kv.get(KEY);
        return raw ? cleanJournal(JSON.parse(raw)) : empty();
    } catch {
        return empty();
    }
}

function validOther(o: unknown): o is OtherDose {
    return valid(o) && typeof (o as OtherDose).who === 'string' && !!(o as OtherDose).who.trim();
}

function validWeight(w: unknown): w is WeightEntry {
    const x = w as WeightEntry;
    return (
        !!x &&
        typeof x.id === 'string' &&
        typeof x.kg === 'number' &&
        Number.isFinite(x.kg) &&
        x.kg > 0 &&
        x.kg < 1000 &&
        typeof x.time === 'number' &&
        Number.isFinite(x.time)
    );
}

function valid(i: unknown): i is Ingestion {
    const x = i as Ingestion;
    return !!x && typeof x.id === 'string' && typeof x.substance === 'string' && typeof x.time === 'number' && Number.isFinite(x.time);
}

let data = read();
const subs = new Set<() => void>();
/** Told of changes made here, not of ones merged in from the account. */
const localSubs = new Set<() => void>();

function commit(next: JournalData, merged = false) {
    data = next;
    // Storage full or off: the change still holds until the page closes.
    kv.set(KEY, JSON.stringify(next));
    subs.forEach(f => f());
    if (!merged) localSubs.forEach(f => f());
}

/** The journal as it is now. */
export const getJournal = () => data;

/** Puts in the journal merged with the account's copy. */
export const applyMerged = (next: JournalData) => commit(next, true);

/** Calls `f` after each change made on this device. */
export function onLocalChange(f: () => void): () => void {
    localSubs.add(f);
    return () => {
        localSubs.delete(f);
    };
}

// Another tab changed it: take theirs.
kv.on(KEY, () => {
    data = read();
    subs.forEach(f => f());
});

const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
        subs.delete(f);
    };
};

export const newId = () =>
    (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 36);

function withColor(d: JournalData, substance: string): Record<string, string> {
    if (d.colors[substance]) return d.colors;
    const used = new Set(Object.values(d.colors));
    const color = PALETTE.find(c => !used.has(c)) ?? PALETTE[Object.keys(d.colors).length % PALETTE.length];
    return { ...d.colors, [substance]: color };
}

export function useJournal() {
    const snapshot = useSyncExternalStore(subscribe, () => data);
    const add = useCallback((i: Omit<Ingestion, 'id'> & { id?: string }) => {
        const entry: Ingestion = { ...i, id: i.id ?? newId(), at: Date.now() };
        commit({ ...data, ingestions: [...data.ingestions, entry], colors: withColor(data, entry.substance) });
        return entry;
    }, []);
    const update = useCallback((i: Ingestion) => {
        commit({
            ...data,
            ingestions: data.ingestions.map(x => (x.id === i.id ? { ...i, at: Date.now() } : x)),
            colors: withColor(data, i.substance),
        });
    }, []);
    const remove = useCallback((id: string) => commit(withoutDoses(data, [id])), []);
    /** A whole session: every dose in it, and what was said of it. */
    const removeSession = useCallback((ids: string[]) => commit(withoutDoses(data, ids)), []);
    const setColor = useCallback((substance: string, color: string) => {
        commit({ ...data, colors: { ...data.colors, [substance]: color } });
    }, []);
    const setMeta = useCallback((session: string, patch: SessionMeta) => {
        const prev = data.meta?.[session] ?? {};
        const next: SessionMeta = { ...prev, ...patch };
        for (const k of Object.keys(next) as (keyof SessionMeta)[]) if (!next[k]) delete next[k];
        next.at = Date.now();
        commit({ ...data, meta: { ...(data.meta ?? {}), [session]: next } });
    }, []);
    // Everything goes, and says so, so it goes from the account's copy too.
    // Weights and blood levels stay: they're cleared on their own.
    const clear = useCallback(() => {
        const t = Date.now();
        const gone = { ...(data.gone ?? {}) };
        for (const i of data.ingestions) gone[i.id] = t;
        const meta: Record<string, SessionMeta> = {};
        for (const k of Object.keys(data.meta ?? {})) meta[k] = { at: t };
        for (const f of data.feels ?? []) gone[f.id] = t;
        for (const o of data.others ?? []) gone[o.id] = t;
        commit({ ...empty(), weights: data.weights, hrt: data.hrt, ...(data.levels?.length ? { levels: data.levels } : {}), meta, gone });
    }, []);
    const replace = useCallback((next: JournalData) => commit(next), []);
    return { data: snapshot, add, update, remove, removeSession, setColor, setMeta, clear, replace };
}

/** Body weight: logged, changed and deleted like doses, in the same record,
 *  so it syncs, exports and imports with the rest of the journal. */
export function useWeights() {
    const snapshot = useSyncExternalStore(subscribe, () => data);
    const add = useCallback((w: Omit<WeightEntry, 'id' | 'at'>) => {
        const entry: WeightEntry = { ...w, id: newId(), at: Date.now() };
        commit({ ...data, weights: [...(data.weights ?? []), entry].sort(byTime) });
        return entry;
    }, []);
    const update = useCallback((w: WeightEntry) => {
        commit({ ...data, weights: (data.weights ?? []).map(x => (x.id === w.id ? { ...w, at: Date.now() } : x)).sort(byTime) });
    }, []);
    const remove = useCallback((id: string) => {
        commit({ ...data, weights: (data.weights ?? []).filter(x => x.id !== id), gone: { ...(data.gone ?? {}), [id]: Date.now() } });
    }, []);
    const clear = useCallback(() => {
        const t = Date.now();
        const gone = { ...(data.gone ?? {}) };
        for (const w of data.weights ?? []) gone[w.id] = t;
        commit({ ...data, weights: [], gone });
    }, []);
    return { weights: snapshot.weights ?? [], add, update, remove, clear };
}

const NO_LEVELS: LevelEntry[] = [];

/** Blood levels: logged, changed and deleted like doses, in the same
 *  record, so they sync, export and import with the rest of the journal. */
export function useLevels() {
    const snapshot = useSyncExternalStore(subscribe, () => data);
    const add = useCallback((e: Omit<LevelEntry, 'id' | 'at'>) => {
        const entry: LevelEntry = { ...e, id: newId(), at: Date.now() };
        commit({ ...data, levels: [...(data.levels ?? []), entry].sort(byTime) });
        return entry;
    }, []);
    const update = useCallback((e: LevelEntry) => {
        commit({ ...data, levels: (data.levels ?? []).map(x => (x.id === e.id ? { ...e, at: Date.now() } : x)).sort(byTime) });
    }, []);
    const remove = useCallback((id: string) => {
        commit({ ...data, levels: (data.levels ?? []).filter(x => x.id !== id), gone: { ...(data.gone ?? {}), [id]: Date.now() } });
    }, []);
    const clear = useCallback(() => {
        const t = Date.now();
        const gone = { ...(data.gone ?? {}) };
        for (const e of data.levels ?? []) gone[e.id] = t;
        commit({ ...data, levels: [], gone });
    }, []);
    return { levels: snapshot.levels ?? NO_LEVELS, add, update, remove, clear };
}

const NO_FEELS: Feeling[] = [];

/** How it felt along the way: written, changed and deleted like doses, in
 *  the same record, so it syncs, exports and imports with the journal. */
export function useFeels() {
    const snapshot = useSyncExternalStore(subscribe, () => data);
    const add = useCallback((f: Omit<Feeling, 'id' | 'at'>) => {
        const entry: Feeling = { ...f, id: newId(), at: Date.now() };
        commit({ ...data, feels: [...(data.feels ?? []), entry].sort(byTime) });
        return entry;
    }, []);
    const remove = useCallback((id: string) => {
        commit({ ...data, feels: (data.feels ?? []).filter(x => x.id !== id), gone: { ...(data.gone ?? {}), [id]: Date.now() } });
    }, []);
    return { feels: snapshot.feels ?? NO_FEELS, add, remove };
}

/** The feelings that are a session's: from its first dose until the next
 *  session begins. `sessions` newest first, as sessionsOf gives them. */
export function feelsOf(s: Session, sessions: Session[], feels: Feeling[]): Feeling[] {
    const k = sessions.findIndex(x => x.id === s.id);
    const until = k > 0 ? sessions[k - 1].start : Infinity;
    return feels.filter(f => f.time >= s.start && f.time < until);
}

const NO_OTHERS: OtherDose[] = [];

/** Doses logged for other people: added, changed and deleted like the
 *  journal's own, in the same record, so they sync, export and import. */
export function useOthers() {
    const snapshot = useSyncExternalStore(subscribe, () => data);
    const save = useCallback((o: Omit<OtherDose, 'id'> & { id?: string }) => {
        const entry: OtherDose = { ...o, id: o.id ?? newId(), at: Date.now() };
        const rest = (data.others ?? []).filter(x => x.id !== entry.id);
        commit({ ...data, others: [...rest, entry].sort(byTime), colors: withColor(data, entry.substance) });
        return entry;
    }, []);
    const remove = useCallback((id: string) => {
        commit({ ...data, others: (data.others ?? []).filter(x => x.id !== id), gone: { ...(data.gone ?? {}), [id]: Date.now() } });
    }, []);
    return { others: snapshot.others ?? NO_OTHERS, save, remove };
}

/** Other people's doses taken during a session: from an hour before its
 *  first dose (they may have started first) until the next session begins. */
export function othersOf(s: Session, sessions: Session[], others: OtherDose[]): OtherDose[] {
    const k = sessions.findIndex(x => x.id === s.id);
    const until = k > 0 ? sessions[k - 1].start - 3600_000 : Infinity;
    return others.filter(o => o.time >= s.start - 3600_000 && o.time < until);
}

/** The names doses were logged for before, most used first. */
export function namesOf(others: OtherDose[]): string[] {
    const n = new Map<string, number>();
    for (const o of others) n.set(o.who, (n.get(o.who) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
}

export const colorOf = (d: JournalData, substance: string) => d.colors[substance] ?? PALETTE[0];

/** This device's journal and the account's, as one. The same two give the
 *  same result on any device, so every copy ends up alike:
 *  - a dose in either is kept, unless either deleted it;
 *  - one in both is the version changed last (the account's on a tie);
 *  - so is each session's name, notes, rating and star;
 *  - the account's colours stay, and a colour this device gave that the
 *    account already uses for something else is handed out afresh. */
export function syncMerge(local: JournalData, remote: JournalData): JournalData {
    const gone: Record<string, number> = { ...(remote.gone ?? {}) };
    for (const [id, t] of Object.entries(local.gone ?? {})) gone[id] = Math.max(gone[id] ?? 0, t);

    const byId = new Map<string, Ingestion>();
    for (const i of remote.ingestions) byId.set(i.id, i);
    for (const i of local.ingestions) {
        const r = byId.get(i.id);
        if (!r || (i.at ?? 0) > (r.at ?? 0)) byId.set(i.id, i);
    }
    const ingestions = [...byId.values()]
        .filter(i => !(i.id in gone))
        .sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const weightById = new Map<string, WeightEntry>();
    for (const w of remote.weights ?? []) weightById.set(w.id, w);
    for (const w of local.weights ?? []) {
        const r = weightById.get(w.id);
        if (!r || (w.at ?? 0) > (r.at ?? 0)) weightById.set(w.id, w);
    }
    const weights = [...weightById.values()].filter(w => !(w.id in gone)).sort(byTime);

    const meta: Record<string, SessionMeta> = { ...(remote.meta ?? {}) };
    for (const [k, m] of Object.entries(local.meta ?? {})) {
        const r = meta[k];
        if (!r || (m.at ?? 0) > (r.at ?? 0)) meta[k] = m;
    }

    const feelById = new Map<string, Feeling>();
    for (const f of remote.feels ?? []) feelById.set(f.id, f);
    for (const f of local.feels ?? []) {
        const r = feelById.get(f.id);
        if (!r || (f.at ?? 0) > (r.at ?? 0)) feelById.set(f.id, f);
    }
    const feels = [...feelById.values()].filter(f => !(f.id in gone)).sort(byTime);

    const otherById = new Map<string, OtherDose>();
    for (const o of remote.others ?? []) otherById.set(o.id, o);
    for (const o of local.others ?? []) {
        const r = otherById.get(o.id);
        if (!r || (o.at ?? 0) > (r.at ?? 0)) otherById.set(o.id, o);
    }
    const others = [...otherById.values()].filter(o => !(o.id in gone)).sort(byTime);

    const levelById = new Map<string, LevelEntry>();
    for (const e of remote.levels ?? []) levelById.set(e.id, e);
    for (const e of local.levels ?? []) {
        const r = levelById.get(e.id);
        if (!r || (e.at ?? 0) > (r.at ?? 0)) levelById.set(e.id, e);
    }
    const levels = [...levelById.values()].filter(e => !(e.id in gone)).sort(byTime);

    const hrt = local.hrt ?? remote.hrt;
    let next: JournalData = {
        v: 1,
        ingestions,
        weights,
        colors: { ...remote.colors },
        meta,
        gone,
        ...(hrt ? { hrt } : {}),
        ...(levels.length ? { levels } : {}),
        ...(feels.length ? { feels } : {}),
        ...(others.length ? { others } : {}),
    };
    const taken = new Set(Object.values(next.colors));
    for (const [sub, color] of Object.entries(local.colors)) {
        if (next.colors[sub]) continue;
        if (!taken.has(color)) {
            next = { ...next, colors: { ...next.colors, [sub]: color } };
            taken.add(color);
        } else {
            next = { ...next, colors: withColor(next, sub) };
            taken.add(next.colors[sub]);
        }
    }
    for (const i of [...ingestions, ...others]) if (!next.colors[i.substance]) next = { ...next, colors: withColor(next, i.substance) };
    return next;
}

/* ── sessions ───────────────────────────────────────────────────────── */

export interface Session {
    id: string;
    start: number;
    end: number;
    ingestions: Ingestion[];
}

/** Newest first; each session's doses in the order they were taken. */
export function sessionsOf(list: Ingestion[]): Session[] {
    const sorted = [...list].sort((a, b) => a.time - b.time);
    const out: Session[] = [];
    for (const i of sorted) {
        const cur = out[out.length - 1];
        if (cur && !i.fresh && i.time - cur.end <= SESSION_GAP) {
            cur.ingestions.push(i);
            cur.end = i.time;
        } else out.push({ id: i.id, start: i.time, end: i.time, ingestions: [i] });
    }
    return out.reverse();
}

/** The journal without these doses, each left in `gone` so a merge doesn't
 *  bring it back. The doses left in a session stay one session: when its
 *  first dose goes, the next one takes over what made it start (`fresh`, so
 *  it doesn't join the session before) and its name, notes and rating (kept
 *  by the first dose's id). A session left with nothing has those cleared. */
export function withoutDoses(d: JournalData, ids: string[], t = Date.now()): JournalData {
    const drop = new Set(ids);
    const gone = { ...(d.gone ?? {}) };
    for (const id of drop) gone[id] = t;
    let meta = d.meta ?? {};
    const heads = new Map<string, Ingestion>();
    const all = sessionsOf(d.ingestions);
    let feels = d.feels;
    let others = d.others;
    for (const s of all) {
        const left = s.ingestions.filter(i => !drop.has(i.id));
        if (left.length === s.ingestions.length) continue;
        const said = meta[s.id];
        if (!left.length) {
            if (said) meta = { ...meta, [s.id]: { at: t } };
            // What was felt along it goes with it.
            const mine = new Set(feelsOf(s, all, feels ?? []).map(f => f.id));
            if (mine.size) {
                for (const id of mine) gone[id] = t;
                feels = (feels ?? []).filter(f => !mine.has(f.id));
            }
            // So do the doses logged for others in it.
            const theirs = new Set(othersOf(s, all, others ?? []).map(o => o.id));
            if (theirs.size) {
                for (const id of theirs) gone[id] = t;
                others = (others ?? []).filter(o => !theirs.has(o.id));
            }
            continue;
        }
        const head = left[0];
        if (head.id === s.id) continue;
        if (s.ingestions[0].fresh && !head.fresh) heads.set(head.id, { ...head, fresh: true, at: t });
        if (said) meta = { ...meta, [head.id]: { ...said, at: t }, [s.id]: { at: t } };
    }
    const ingestions = d.ingestions.filter(i => !drop.has(i.id)).map(i => heads.get(i.id) ?? i);
    return { ...d, ingestions, meta, gone, ...(feels ? { feels } : {}), ...(others ? { others } : {}) };
}

/** The doses of one substance, newest first. */
export function historyOf(list: Ingestion[], substance: string): Ingestion[] {
    return list.filter(i => i.substance === substance).sort((a, b) => b.time - a.time);
}

/* ── moving it in and out ───────────────────────────────────────────── */

/** The journal as a file, with what's kept of the person beside it (the
 *  medicines, limits and products of lib/person.ts) when there is any. */
export function exportFile(d: JournalData, person?: unknown): Blob {
    const body = { app: 'journal.mahiro.uk', exported: new Date().toISOString(), ...d, ...(person ? { person } : {}) };
    return new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' });
}

const ROUTE_NAMES: Record<string, string> = {
    ORAL: 'Oral',
    SUBLINGUAL: 'Sublingual',
    BUCCAL: 'Buccal',
    INSUFFLATED: 'Insufflated',
    RECTAL: 'Rectal',
    TRANSDERMAL: 'Transdermal',
    SUBCUTANEOUS: 'Subcutaneous',
    INTRAMUSCULAR: 'Intramuscular',
    INTRAVENOUS: 'Intravenous',
    SMOKED: 'Smoked',
    INHALED: 'Inhaled',
};

/** Reads a file exported from here, from PsychonautWiki Journal or from
 *  PsyLog (which carries on its free version, in the same format) into
 *  ingestions; `resolve` maps a substance name to a catalogue id. Returns
 *  null for a file that is none of these. */
export function parseImport(text: string, resolve: (name: string) => { id: string; name: string } | undefined): JournalData | null {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return null;
    }
    const r = raw as Record<string, unknown>;
    // Ours.
    if (Array.isArray(r.ingestions)) {
        const ingestions = (r.ingestions as unknown[]).filter(valid);
        const weights = Array.isArray(r.weights) ? (r.weights as unknown[]).filter(validWeight) : [];
        const hrt = r.hrt && typeof r.hrt === 'object' ? r.hrt : undefined;
        const feels = Array.isArray(r.feels) ? (r.feels as unknown[]).filter(validFeeling) : [];
        const others = Array.isArray(r.others) ? (r.others as unknown[]).filter(validOther) : [];
        const levels = Array.isArray(r.levels) ? (r.levels as unknown[]).filter(validLevel) : [];
        return {
            v: 1,
            ingestions,
            weights,
            colors: recolored((r.colors as Record<string, string>) ?? {}),
            meta: (r.meta as Record<string, SessionMeta>) ?? {},
            ...(hrt ? { hrt } : {}),
            ...(levels.length ? { levels } : {}),
            ...(feels.length ? { feels } : {}),
            ...(others.length ? { others } : {}),
        };
    }
    // PsychonautWiki Journal and PsyLog: experiences, each with its ingestions.
    if (Array.isArray(r.experiences)) {
        const ingestions: Ingestion[] = [];
        const others: OtherDose[] = [];
        const meta: Record<string, SessionMeta> = {};
        const feels: Feeling[] = [];
        const when = (x: unknown) => (typeof x === 'number' ? x : Date.parse(String(x ?? '')));
        // The apps write these as twoPlus, TWO_PLUS or quarterFull, QUARTER_FULL: read without case or underscores.
        const key = (x: unknown) => String(x ?? '').replace(/_/g, '').toUpperCase();
        const SHULGIN: Record<string, string> = { MINUS: '-', PLUSMINUS: '±', PLUS: '+', TWOPLUS: '++', THREEPLUS: '+++', FOURPLUS: '++++' };
        const FULL: Record<string, Stomach> = { EMPTY: 'empty', QUARTERFULL: 'quarter', HALFFULL: 'half', FULL: 'full', VERYFULL: 'very' };
        const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
        const unitId = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : null);
        // Its own units ("1 capsule = 40 mg"): a dose in them is counted out into the amount.
        // The newer Journal names the substance only in the unit's first dose component, which may be another unit.
        const units = new Map<number, { name: string; substance: string; next: number | null; dose: number | null; unit: string; estimate: boolean }>();
        for (const u of Array.isArray(r.customUnits) ? (r.customUnits as Record<string, unknown>[]) : []) {
            const id = unitId(u.id);
            if (id == null) continue;
            const part = Array.isArray(u.doseComponents) && u.doseComponents[0] && typeof u.doseComponents[0] === 'object' ? (u.doseComponents[0] as Record<string, unknown>) : null;
            units.set(id, {
                name: String(u.name ?? u.unit ?? ''),
                substance: String(u.substanceName ?? part?.substanceName ?? '').trim(),
                next: unitId(part?.customUnitId),
                dose: num(u.dose) ?? num(part?.dose),
                unit: String(u.originalUnit ?? part?.units ?? 'mg'),
                estimate: !!u.isEstimate,
            });
        }
        // The substance a unit is of, following a unit made of another unit.
        const substanceOf = (id: number) => {
            const seen = new Set<number>();
            for (let at: number | null = id; at != null && !seen.has(at); ) {
                seen.add(at);
                const u = units.get(at);
                if (!u) break;
                if (u.substance) return u.substance;
                at = u.next;
            }
            return '';
        };
        for (const e of r.experiences as Record<string, unknown>[]) {
            const title = typeof e.title === 'string' ? e.title : '';
            const text = typeof e.text === 'string' ? e.text : '';
            const ratings = Array.isArray(e.ratings) ? (e.ratings as Record<string, unknown>[]) : [];
            // Its overall rating is the session's; without one, the last rating given along the way is.
            const overall = ratings.find(x => !Number.isFinite(when(x.time))) ?? ratings[ratings.length - 1];
            const rating = overall ? SHULGIN[key(overall.option)] : undefined;
            const loc = e.location && typeof e.location === 'object' ? (e.location as Record<string, unknown>) : null;
            const place = loc && typeof loc.name === 'string' ? loc.name.trim() : '';
            const lat = loc && typeof loc.latitude === 'number' && Number.isFinite(loc.latitude) ? loc.latitude : undefined;
            const lon = loc && typeof loc.longitude === 'number' && Number.isFinite(loc.longitude) ? loc.longitude : undefined;
            const favorite = e.isFavorite === true;
            // Each rating and note given at a time is a feeling at that time.
            for (const x of ratings) {
                const time = when(x.time);
                const mark = SHULGIN[key(x.option)];
                if (Number.isFinite(time) && mark) feels.push({ id: newId(), time, rating: mark });
            }
            for (const x of Array.isArray(e.timedNotes) ? (e.timedNotes as Record<string, unknown>[]) : []) {
                const time = when(x.time);
                const note = String(x.note ?? '').trim();
                if (Number.isFinite(time) && note) feels.push({ id: newId(), time, note });
            }
            const firstOfThis = ingestions.length;
            (Array.isArray(e.ingestions) ? (e.ingestions as Record<string, unknown>[]) : []).forEach(x => {
                const uid = unitId(x.customUnitId);
                const named = String(x.substanceName ?? '').trim() || (uid != null ? substanceOf(uid) : '');
                const time = when(x.time);
                if (!named || !Number.isFinite(time)) return;
                const hit = resolve(named);
                let note = String(x.notes ?? '').trim();
                let dose = num(x.dose);
                let unit = String(x.units ?? 'mg');
                let estimate = !!x.isDoseAnEstimate;
                const u = uid != null ? units.get(uid) : undefined;
                if (u) {
                    // 2 capsules of 40 mg: 80 mg, with the count kept in the note.
                    const count = dose;
                    dose = count != null && u.dose != null ? count * u.dose : null;
                    unit = u.unit;
                    estimate = estimate || u.estimate;
                    const said = count != null ? `${count} × ${u.name}` : u.name;
                    note = note ? `${said}. ${note}` : said;
                }
                const end = when(x.endTime);
                const stomach = FULL[key(x.stomachFullness)];
                const dose1: Ingestion = {
                    id: newId(),
                    substance: hit?.id ?? named,
                    name: hit?.name ?? named,
                    route: ROUTE_NAMES[String(x.administrationRoute ?? '').toUpperCase()] ?? 'Oral',
                    dose,
                    unit,
                    estimate,
                    time,
                    ...(Number.isFinite(end) && end > time ? { end } : {}),
                    ...(stomach ? { stomach } : {}),
                    ...(note ? { note } : {}),
                };
                const who = String(x.consumerName ?? '').trim();
                if (who) others.push({ ...dose1, who });
                else ingestions.push(dose1);
            });
            // The experience's own words go on the session its first dose opens.
            const mine = ingestions.slice(firstOfThis).sort((a, b) => a.time - b.time)[0];
            if (mine && (title || text || rating || place || favorite || lat != null))
                meta[mine.id] = {
                    ...(title && { title }),
                    ...(text && { note: text }),
                    ...(rating && { rating }),
                    ...(place && { place }),
                    ...(lat != null && lon != null && { lat, lon }),
                    ...(favorite && { favorite }),
                };
        }
        return {
            v: 1,
            ingestions,
            colors: {},
            meta,
            ...(feels.length ? { feels: feels.sort(byTime) } : {}),
            ...(others.length ? { others: others.sort(byTime) } : {}),
        };
    }
    return null;
}

/** Adds imported ingestions and weights to the journal, skipping ones
 *  already in it (same substance, same minute, same amount; a weight on the
 *  same minute with the same kilograms). */
export function merge(into: JournalData, from: JournalData): { next: JournalData; added: number; addedWeights: number } {
    const seen = new Set(into.ingestions.map(i => `${i.substance}|${Math.round(i.time / 60000)}|${i.dose}`));
    const ids = new Set(into.ingestions.map(i => i.id));
    // A dose deleted here and brought back from a file is a new dose, with
    // a new id, or the deletion would win again at the next sync.
    const renamed = new Map<string, string>();
    const t = Date.now();
    let next = { ...into, ingestions: [...into.ingestions], colors: { ...into.colors, ...from.colors } };
    let added = 0;
    for (const i of from.ingestions) {
        const key = `${i.substance}|${Math.round(i.time / 60000)}|${i.dose}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const id = ids.has(i.id) || into.gone?.[i.id] ? newId() : i.id;
        if (id !== i.id) renamed.set(i.id, id);
        ids.add(id);
        next.ingestions.push({ ...i, id, at: t });
        next = { ...next, colors: withColor(next, i.substance) };
        added++;
    }
    const meta: Record<string, SessionMeta> = {};
    for (const [k, m] of Object.entries(from.meta ?? {})) meta[renamed.get(k) ?? k] = { ...m, at: t };

    const wKey = (w: WeightEntry) => `${Math.round(w.time / 60000)}|${Math.round(w.kg * 100)}`;
    const wSeen = new Set((into.weights ?? []).map(wKey));
    const wIds = new Set((into.weights ?? []).map(w => w.id));
    const weights = [...(into.weights ?? [])];
    let addedWeights = 0;
    for (const w of from.weights ?? []) {
        const key = wKey(w);
        if (wSeen.has(key)) continue;
        wSeen.add(key);
        const id = wIds.has(w.id) || into.gone?.[w.id] ? newId() : w.id;
        wIds.add(id);
        weights.push({ ...w, id, at: t });
        addedWeights++;
    }
    weights.sort(byTime);
    const hrt = into.hrt ?? from.hrt;
    // A feeling already here (same minute, same mark, same words) isn't added twice.
    const fKey = (f: Feeling) => `${Math.round(f.time / 60000)}|${f.rating ?? ''}|${f.note ?? ''}`;
    const fSeen = new Set((into.feels ?? []).map(fKey));
    const fIds = new Set((into.feels ?? []).map(f => f.id));
    const feels = [...(into.feels ?? [])];
    for (const f of from.feels ?? []) {
        const key = fKey(f);
        if (fSeen.has(key)) continue;
        fSeen.add(key);
        const id = fIds.has(f.id) || into.gone?.[f.id] ? newId() : f.id;
        fIds.add(id);
        feels.push({ ...f, id, at: t });
    }
    feels.sort(byTime);
    // Theirs likewise: same person, substance, minute and amount is the same dose.
    const oKey = (o: OtherDose) => `${o.who}|${o.substance}|${Math.round(o.time / 60000)}|${o.dose}`;
    const oSeen = new Set((into.others ?? []).map(oKey));
    const oIds = new Set((into.others ?? []).map(o => o.id));
    const others = [...(into.others ?? [])];
    for (const o of from.others ?? []) {
        const key = oKey(o);
        if (oSeen.has(key)) continue;
        oSeen.add(key);
        const id = oIds.has(o.id) || into.gone?.[o.id] ? newId() : o.id;
        oIds.add(id);
        others.push({ ...o, id, at: t });
        next = { ...next, colors: withColor(next, o.substance) };
    }
    others.sort(byTime);
    // A blood level already here (same drug, minute and value) isn't added twice.
    const lKey = (e: LevelEntry) => `${e.drug}|${e.name ?? ''}|${Math.round(e.time / 60000)}|${e.value}`;
    const lSeen = new Set((into.levels ?? []).map(lKey));
    const lIds = new Set((into.levels ?? []).map(e => e.id));
    const levels = [...(into.levels ?? [])];
    for (const e of from.levels ?? []) {
        const key = lKey(e);
        if (lSeen.has(key)) continue;
        lSeen.add(key);
        const id = lIds.has(e.id) || into.gone?.[e.id] ? newId() : e.id;
        lIds.add(id);
        levels.push({ ...e, id, at: t });
    }
    levels.sort(byTime);
    return {
        next: {
            ...next,
            weights,
            meta: { ...meta, ...(into.meta ?? {}) },
            ...(hrt ? { hrt } : {}),
            ...(levels.length ? { levels } : {}),
            ...(feels.length ? { feels } : {}),
            ...(others.length ? { others } : {}),
        },
        added,
        addedWeights,
    };
}

/* ── logging from elsewhere ─────────────────────────────────────────── */

/** What the add form starts with when opened from a substance's page. */
export interface Prefill {
    id?: string;
    name?: string;
    route?: string;
    dose?: number;
    unit?: string;
    time?: number;
}

let pending: Prefill | null = null;

/** Opens the journal with the add form filled in. `instead`: in place of
 *  the page showing, which then isn't one to go back to. */
export function logFrom(p: Prefill, instead = false) {
    pending = p;
    go({ page: 'journal' }, instead ? { replace: true } : {});
}

/** The prefill waiting for the journal. Read in a state initialiser (which
 *  may run twice), cleared after mounting, so it's used once either way. */
export function peekPrefill(): Prefill | null {
    return pending;
}
export function clearPrefill() {
    pending = null;
}
