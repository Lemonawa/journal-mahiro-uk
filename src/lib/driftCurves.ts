// Written by scripts/drift-curves.mjs from public/data. Don't edit.

import type { DurationRow } from './data';

/** A curve of an empty journal's line (components/CurveDrift.tsx): whose it
 *  is, and its times as its page gives them. */
export interface DriftCurve {
    id: string;
    row: DurationRow;
}

export const DRIFT_CURVES: DriftCurve[] = [
    {"id":"caffeine","row":{"roa":"Oral","onset":"5–10 min","comeup":"10–60 min","peak":"1–2 h","offset":"6–10 h","afterEffects":"2–4 h","total":"2–5 h"}},
    {"id":"l-theanine","row":{"roa":"Oral","onset":"30–90 min","comeup":"—","peak":"1–3 h","offset":"—","afterEffects":"—","total":"3–6 h"}},
    {"id":"estradiol","row":{"roa":"Sublingual","onset":"15–30 min","comeup":"30–60 min","peak":"1–2 h","offset":"4–8 h","afterEffects":"—","total":"6–12 h"}},
    {"id":"melatonin","row":{"roa":"Oral","onset":"5–20 min","comeup":"20–70 min","peak":"1–2 h","offset":"2–3 h","afterEffects":"—","total":"3–6 h"}},
    {"id":"vitamin-c","row":{"roa":"Oral","onset":"30–60 min","comeup":"1–2 h","peak":"1–2 h","offset":"4–8 h","afterEffects":"—","total":"8–12 h"}},
];
