import type { DoseRow } from './data';

/* Sources whose levels are what people take for the effects, not what a
   label gives: "Common" on zolpidem is 20 to 30 mg, its label's most 10. */
export const RECREATIONAL = /PsychonautWiki|TripSit|FreeODwiki/;

/** Where "Extreme" begins on a row's ruler, in the row's unit. No source
 *  has such a level: theirs stop at Heavy, open-ended ("700 mg+"). It is
 *  put at twice where Heavy starts, or at Heavy's own upper end where the
 *  source gives one that is higher, and the ruler says so under its levels.
 *  Only on recreational ladders, and not where a row words its own levels
 *  (a drink's cans, decaf coffee). */
export function extremeFrom(row: DoseRow): number | null {
    const heavy = row.segments?.heavy;
    if (!heavy || row.says || !RECREATIONAL.test(row.source ?? '')) return null;
    return row.heavy?.endsWith('+') ? heavy[0] * 2 : Math.max(heavy[0] * 2, heavy[1]);
}

/** A row's threshold in the row's own unit. Some are written in another
 *  ("500–750 μg" on a row in mg). One at or above the first level's top says
 *  nothing about where feeling it begins, so it isn't read against. */
export function thresholdOf(row: DoseRow): number | null {
    const text = row.threshold ?? '';
    const n = parseFloat(text);
    if (!Number.isFinite(n)) return null;
    const micro = (s: string) => /[μµu]g/.test(s);
    const milli = (s: string) => /mg/.test(s);
    const t = milli(row.unit) && micro(text) ? n / 1000 : micro(row.unit) && milli(text) ? n * 1000 : n;
    const first = row.segments?.light ?? row.segments?.common;
    return first && t >= first[1] ? null : t;
}

/** The highest level a row's source gives, where that is Common or Light. */
export function lastLevel(row: DoseRow): 'common' | 'light' | null {
    const seg = row.segments;
    return !seg || seg.strong || seg.heavy ? null : seg.common ? 'common' : seg.light ? 'light' : null;
}

/** Where an amount falls outside the levels a row's source gives, on a row
 *  that stops at Common or doesn't start at Light: PMMA's one level is
 *  Common, and 300 mg of it isn't a common dose. */
export function outsideLevels(row: DoseRow, v: number): 'over' | 'under' | null {
    const seg = row.segments;
    if (!seg || row.label) return null;
    // An open end counts as an end too: valerylfentanyl's one level is
    // "Light: 50 mg+", and no larger amount of it may read as light.
    const last = lastLevel(row);
    if (last && v > seg[last]![1]) return 'over';
    if (!seg.light && seg.common && v < seg.common[0]) {
        // With a threshold, that is the level under Common.
        return thresholdOf(row) != null ? null : 'under';
    }
    return null;
}

/** Where the ticks lose their colour: the end of the last level, on a row
 *  whose source has none above Common. */
export function levelsEnd(row: DoseRow): { from: number; color: string }[] {
    const last = lastLevel(row);
    return last ? [{ from: row.segments![last]![1] * 1.0001, color: 'var(--border-strong)' }] : [];
}

/** Where an amount is against the label's doses, for a row that has those.
 *  Null past the label's dose where it sets no most (naloxone's is given
 *  again until it works). */
export function labelPlace(row: DoseRow, v: number): 'less' | 'dose' | 'more' | null {
    const label = row.label;
    if (!label) return null;
    if (v < Math.min(...label.uses.map(u => u.dose[0]))) return 'less';
    const most = label.single ?? Math.max(...label.uses.map(u => u.dose[1]));
    return v <= most ? 'dose' : label.single != null ? 'more' : null;
}

export const LABEL_PLACES = { less: 'Below the label’s dose', dose: 'The label’s dose', more: 'Above the label’s dose' } as const;

/** Each level's colour (oyama-tokens.css, --tier-*), as a text colour class. */
export const TIER_TONE = {
    below: 'text-[var(--text-muted)]',
    under: 'text-[var(--text-muted)]',
    over: 'text-[var(--text)]',
    threshold: 'text-[var(--tier-threshold)]',
    light: 'text-[var(--tier-light)]',
    common: 'text-[var(--tier-common)]',
    strong: 'text-[var(--tier-strong)]',
    heavy: 'text-[var(--tier-heavy)]',
    extreme: 'text-[var(--tier-extreme)]',
} as const;

function niceStep(span: number): number {
    // About 80 stops along the ruler: fine enough to land in any band, coarse
    // enough that the number doesn't churn through decimals while dragging.
    const raw = span / 80;
    const p = 10 ** Math.floor(Math.log10(raw));
    const n = raw / p;
    return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}

/** What a drag along a row's rail moves the amount by: about a sixtieth of
 *  the least common dose, never finer than the source writes its own doses,
 *  nor coarser than the rail's span asks. */
export function stepOf(row: DoseRow, lo: number, hi: number): number {
    const common = row.segments?.common;
    const bySpan = niceStep((row.domain?.[1] ?? hi) - lo);
    const places10 = (n: number) => 10 ** -(String(n).split('.')[1]?.length ?? 0);
    return common ? Math.min(bySpan, Math.max(niceStep((common[0] / 60) * 80), Math.min(places10(common[0]), places10(common[1])))) : bySpan;
}

/** A row's levels as the rail draws them outside the ruler (the log form):
 *  each level's run of ticks in its colour, the scale broken past Extreme
 *  and long enough to show it. */
export function railOf(row: DoseRow): { zones: { from: number; color: string }[]; domain: [number, number]; breakFrom?: number; threshold?: number; lo: number; hi: number; step: number } {
    const seg = row.segments ?? {};
    const extreme = extremeFrom(row);
    const t = thresholdOf(row);
    const next = seg.light?.[0] ?? seg.common?.[0];
    const threshold = !row.says && t != null && next != null && t < next ? t : undefined;
    const zones = [
        ...(threshold != null ? [{ from: threshold, color: 'var(--tier-threshold)' }] : []),
        ...(['light', 'common', 'strong', 'heavy'] as const).flatMap(b => (seg[b] ? [{ from: seg[b]![0], color: `var(--tier-${b})` }] : [])),
        ...(extreme != null ? [{ from: extreme, color: 'var(--tier-extreme)' }] : []),
        ...levelsEnd(row),
    ];
    const lo = row.domain?.[0] ?? Math.max(0, (seg.light?.[0] ?? 0) * 0.8);
    const hi = extreme != null ? extreme * 3 : (row.domain?.[1] ?? seg.heavy?.[1] ?? (seg.strong?.[1] ?? seg.common?.[1] ?? 1) * 1.3);
    return { zones, domain: [Math.max(lo, hi / 400, 1e-6), hi], breakFrom: extreme ?? undefined, threshold, lo, hi, step: stepOf(row, lo, hi) };
}
