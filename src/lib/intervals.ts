import type { Ingestion } from './journal';

/* How often a substance is used and how much a week: what the Overview's
   Intervals strips and a substance history's Interval and Weekly amount
   read. A use is a substance's doses less than USE_GAP apart, so a redose
   later the same night isn't a day's gap of nought. The last RECENT_WEEKS
   of the WEEKS shown are set against the weeks before them. */

export const DAY = 86_400_000;
export const WEEKS = 12;
export const RECENT_WEEKS = 4;
const USE_GAP = 12 * 3600_000;

export interface Use {
    /** When its first dose was. */
    time: number;
    /** Its doses added up, where all were measured in one unit; null if none was measured. */
    amount: number | null;
    unit: string;
}

/** A substance's uses, oldest first. */
export function usesOf(list: Ingestion[], substance: string): Use[] {
    const doses = list.filter(i => i.substance === substance).sort((a, b) => a.time - b.time);
    const out: (Use & { last: number })[] = [];
    for (const i of doses) {
        const cur = out[out.length - 1];
        if (cur && i.time - cur.last < USE_GAP) {
            cur.last = i.time;
            if (i.dose != null && (cur.amount == null || cur.unit === i.unit)) {
                cur.amount = (cur.amount ?? 0) + i.dose;
                cur.unit = i.unit;
            }
        } else out.push({ time: i.time, last: i.time, amount: i.dose, unit: i.unit });
    }
    return out.map(({ time, amount, unit }) => ({ time, amount, unit }));
}

export type Change = 'shorter' | 'longer' | 'same';

export interface Trend {
    /** Where the weeks begin: WEEKS weeks before `now`. */
    from: number;
    /** The uses in the weeks. */
    uses: Use[];
    /** Each use's days since the one before it (which may be before `from`). */
    gaps: { time: number; days: number }[];
    /** The average gap in the last RECENT_WEEKS, and in the weeks before; null with no gap there. */
    recent: number | null;
    before: number | null;
    /** Whether the gaps lately are clearly shorter or longer than before. */
    change: Change;
    /** Each week, oldest first: its uses and their amount added up. */
    weeks: { start: number; uses: number; amount: number }[];
    /** The unit the amounts are in; '' when they aren't in one unit. */
    unit: string;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function trendOf(list: Ingestion[], substance: string, now: number): Trend {
    const all = usesOf(list, substance).filter(u => u.time <= now);
    const from = now - WEEKS * 7 * DAY;
    const uses = all.filter(u => u.time >= from);
    const gaps: Trend['gaps'] = [];
    all.forEach((u, k) => {
        if (k && u.time >= from) gaps.push({ time: u.time, days: (u.time - all[k - 1].time) / DAY });
    });
    const split = now - RECENT_WEEKS * 7 * DAY;
    const recent = mean(gaps.filter(g => g.time >= split).map(g => g.days));
    const before = mean(gaps.filter(g => g.time < split).map(g => g.days));
    // A quarter shorter or a third longer counts; less than that is noise.
    const change: Change = recent == null || before == null ? 'same' : recent < before * 0.75 ? 'shorter' : recent > before * 1.33 ? 'longer' : 'same';
    const units = new Set(uses.filter(u => u.amount != null).map(u => u.unit));
    const unit = units.size === 1 ? [...units][0] : '';
    const weeks = Array.from({ length: WEEKS }, (_, k) => {
        const start = from + k * 7 * DAY;
        const ins = uses.filter(u => u.time >= start && (u.time < start + 7 * DAY || k === WEEKS - 1));
        return { start, uses: ins.length, amount: unit ? ins.reduce((a, u) => a + (u.amount ?? 0), 0) : 0 };
    });
    return { from, uses, gaps, recent, before, change, weeks, unit };
}
