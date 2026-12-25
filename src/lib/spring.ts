import { useEffect, useRef, useState } from 'react';

/* A critically damped spring from 0 to 1: off quickly, then settling slowly
   into place with no overshoot. `w` is its stiffness; at 11 it is still in
   about 0.8 s. Calls `frame` with the eased share each frame, `done` once
   it is there; returns a function that stops it. */
export function springTo(frame: (e: number) => void, w = 11): () => void {
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
        const s = (t - start) / 1000;
        const rest = (1 + w * s) * Math.exp(-w * s);
        if (rest < 0.002) {
            frame(1);
            return;
        }
        frame(1 - rest);
        raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
}

/** --ease-spring as a function, for what's drawn on a canvas beside things
 *  CSS moves: the same spring, from 0 at 0 to 1 at 1. */
export const easeSpring = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : (1 - (1 + 8 * t) * Math.exp(-8 * t)) / (1 - 9 * Math.exp(-8)));
/** --duration-spring, in ms. */
export const SPRING_MS = 560;

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A length of time as CSS gives it back, in ms: "560ms" as written, ".56s"
 *  once the build has minified it. NaN for anything else. */
export const msOf = (css: string) => {
    const v = css.trim();
    return v.endsWith('ms') ? parseFloat(v) : v.endsWith('s') ? parseFloat(v) * 1000 : NaN;
};

/** --duration-spring as the page has it, in ms. */
export const springMs = () => msOf(getComputedStyle(document.documentElement).getPropertyValue('--duration-spring')) || SPRING_MS;

/** A number that springs to each new value instead of jumping there. A new
 *  value mid-way carries on from wherever it is. */
export function useSpring(target: number, w = 11): number {
    const [shown, setShown] = useState(target);
    const at = useRef(shown);
    at.current = shown;
    useEffect(() => {
        const a = at.current;
        if (a === target) return;
        if (reducedMotion()) {
            setShown(target);
            return;
        }
        return springTo(e => setShown(a + (target - a) * e), w);
    }, [target, w]);
    return shown;
}

/** For a `.disclosure` whose content is mounted only while open: true while
 *  open, and for the fold's length after it closes, so the content is still
 *  there to fold shut instead of vanishing at once. */
export function useKept(open: boolean): boolean {
    const [kept, setKept] = useState(open);
    useEffect(() => {
        if (open) {
            setKept(true);
            return;
        }
        if (reducedMotion()) {
            setKept(false);
            return;
        }
        const t = setTimeout(() => setKept(false), springMs());
        return () => clearTimeout(t);
    }, [open]);
    return open || kept;
}
