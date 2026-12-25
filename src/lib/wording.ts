/* How a thing's time in the body is spoken of. Most things are felt: they
   come up, peak and wear off. A medicine taken on a schedule is a level in
   the blood: it starts acting, is highest, and wears off. Water is neither:
   it is absorbed, absorbed most, and passed again. Glucose and sugar are
   blood sugar: it rises, is highest, and falls back. */

export type Wording = 'feel' | 'level' | 'absorb' | 'sugar';

/** A medicine taken on a schedule rather than for how it feels: a hormone,
 *  a medicine for the heart or blood pressure, an antidepressant or
 *  antipsychotic, metformin, a vitamin (scripts/lib/vitamins.mjs). */
export function onSchedule(d: { category?: string; psychoactiveClass?: string }) {
    return (
        ['Endocrine', 'Cardiovascular', 'Antidepressant', 'Antipsychotic'].includes(d.category ?? '') ||
        /antidiabetic|antihypertensive|diuretic|antiarrhythmic|antiandrogen|vitamin/i.test(d.psychoactiveClass ?? '')
    );
}

/** Whether it's a medicine taken every day, so its next dose can be due while
 *  the last may still be at work. The antipsychotics and antidepressants the
 *  catalogue files elsewhere (quetiapine, mirtazapine, haloperidol) are too,
 *  though their curves are spoken of as felt. Not tianeptine, which is an
 *  opioid as well. */
export function takenDaily(d: { category?: string; psychoactiveClass?: string }) {
    return onSchedule(d) || (d.category !== 'Opioid' && /antipsychotic|antidepressant/i.test(d.psychoactiveClass ?? ''));
}

/** Things that are only taken up by the body, with nothing to feel or
 *  to dose against: their curve is absorption. Tea and Monster are not
 *  here: their caffeine is felt. */
const ABSORBED = new Set(['water']);

/** Things whose curve is blood sugar's (scripts/lib/sugars.mjs). */
const SUGARS = new Set(['glucose', 'sugar']);

export function wordingOf(d: { id?: string; category?: string; psychoactiveClass?: string } | undefined): Wording {
    if (!d) return 'feel';
    if (d.id && ABSORBED.has(d.id)) return 'absorb';
    if (d.id && SUGARS.has(d.id)) return 'sugar';
    return onSchedule(d) ? 'level' : 'feel';
}
