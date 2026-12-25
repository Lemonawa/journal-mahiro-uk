import { convertAmount } from './data';
import type { Ingestion } from './journal';

/* Blood alcohol, roughly, by Widmark's formula: the grams of alcohol drunk,
   over the body's water (its weight times a ratio, about 0.55 to 0.68: lower
   for more fat or less muscle, and usually for women), less about 0.015% an
   hour for as long as there's any in it. Without the person's sex the ratio
   is a range, so the answer is too. It counts a drink as absorbed at once, so
   it runs high just after one, which is the safe side to be wrong on. */

const RATIO = { low: 0.55, high: 0.68 };
/** Burned off an hour, as a percentage of blood. */
const PER_HOUR = 0.015;
const HOUR = 3600_000;

/** Grams of alcohol in a logged dose, when it's logged by weight. */
export function alcoholGrams(i: Ingestion): number | null {
    if (i.substance !== 'alcohol' || i.dose == null) return null;
    return convertAmount(i.dose, i.unit, 'g');
}

interface Drink {
    g: number;
    time: number;
}

const drinksOf = (doses: Ingestion[]): Drink[] =>
    doses.flatMap(i => {
        const g = alcoholGrams(i);
        return g != null && g > 0 ? [{ g, time: i.time }] : [];
    });

/** Burned off between two times, in percent. */
const burned = (from: number, to: number) => PER_HOUR * ((to - from) / HOUR);

/** What's in the blood just after each drink, in percent, for a ratio: the
 *  drink, and what's left of the ones before. However long it is between two
 *  of them, less than nothing is never left: sober hours after lunch don't
 *  burn off any of the evening's. */
function steps(doses: Ingestion[], ratio: number, kg: number): { time: number; level: number }[] {
    let level = 0;
    let time = 0;
    return drinksOf(doses)
        .sort((a, b) => a.time - b.time)
        .map(d => {
            level = Math.max(0, level - burned(time, d.time)) + (d.g / (ratio * kg * 1000)) * 100;
            time = d.time;
            return { time, level };
        });
}

/** The estimate at time `t`, as [low, high] percent, or null when it's
 *  nothing (before the first drink, or after it's all burned off). */
export function bloodAlcoholAt(doses: Ingestion[], kg: number, t: number): [number, number] | null {
    const at = (ratio: number) => {
        const last = steps(doses.filter(i => i.time <= t), ratio, kg).pop();
        return last ? Math.max(0, last.level - burned(last.time, t)) : 0;
    };
    const range: [number, number] = [at(RATIO.high), at(RATIO.low)];
    return range[1] > 0 ? range : null;
}

/** Its highest, which by this reckoning is just after the last drink that
 *  raised it; and when the high end of the estimate is back to zero. */
export function bloodAlcohol(doses: Ingestion[], kg: number): { peak: [number, number]; peakAt: number; clearAt: number } | null {
    const low = steps(doses, RATIO.high, kg);
    const high = steps(doses, RATIO.low, kg);
    if (!high.length) return null;
    const top = high.reduce((best, x, k) => (x.level > high[best].level ? k : best), 0);
    const last = high[high.length - 1];
    return {
        peak: [low[top].level, high[top].level],
        peakAt: high[top].time,
        clearAt: last.time + (last.level / PER_HOUR) * HOUR,
    };
}

/** "0.05–0.06%", "under 0.01%". */
export function formatBac([lo, hi]: [number, number]): string {
    const f = (v: number) => v.toFixed(2);
    if (hi < 0.01) return 'under 0.01%';
    return f(lo) === f(hi) ? `${f(hi)}%` : `${f(lo)}–${f(hi)}%`;
}
