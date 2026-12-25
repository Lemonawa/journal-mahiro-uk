import { useId, useLayoutEffect, useRef } from 'react';
import { SHADE } from '../lib/curve';

/* A dose's curve, drawn on as a pen would: left to right along the clock,
   quick through the middle and slowing as it lands, with the wash under it
   uncovered with the line.

   The pen moves along the time axis, not along the line: the line and its
   wash are uncovered up to the same moment, so they can't drift apart. (By
   the line's own length, as dashes, they did: the browser's length for a
   curve isn't quite the length a dash is measured on, and the wash lagged.)

   The pen leaves a streak while it moves: the newest stretch is drawn again
   through a sideways blur, as long and as soft as the pen is fast, its edges
   soft because the blur comes after the cut. At the start the streak is long
   and loose; as the pen slows it shortens and sharpens, and it is gone by the
   time the line stops. Behind it the line is crisp throughout.

   The pen's position runs on an ease (DRAW_EASE): gentle to start, fast
   through the middle, a long settle at the end. Its speed, the slope of that
   ease, sets the streak. With reduced motion the curve is simply there.

   Where the dose may go on after the curve has come down, a paler wash
   reaches on from it (lib/curve.ts, stackShade). It has no line of its own:
   it seeps out behind the pen, soft at its front, and carries on past where
   the pen lands, on the same ease, until it settles at the latest. */

/** How long a curve takes to draw, ms. */
export const DRAW_MS = 560;
/** A soft start, a long settle: the pen's progress over time. */
const DRAW_EASE: [number, number, number, number] = [0.45, 0, 0.12, 1];
/** The wash after the curve sets off once the pen is this far through its
 *  time, and takes this much of it. */
const ON_FROM = 0.45;
const ON_FOR = 1.15;
/** How much of what's uncovered of it is whole; the rest fades to nothing. */
const ON_WHOLE = 0.7;
/** The longest streak, px, and the softest blur, px. */
const MAX_TAIL = 46;
const MAX_BLUR = 5;

/** A cubic-bezier easing, as CSS has it: time in, progress out. */
function bezier([x1, y1, x2, y2]: [number, number, number, number]) {
    const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
    const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
    const dx = (t: number) => 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
    return (x: number) => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let t = x;
        for (let k = 0; k < 8; k++) {
            const d = dx(t);
            if (Math.abs(d) < 1e-6) break;
            t = Math.min(1, Math.max(0, t - (bx(t) - x) / d));
        }
        return by(t);
    };
}
const ease = bezier(DRAW_EASE);

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function DrawnCurve({
    d,
    fillD,
    shadeD,
    color,
    fillOpacity,
    delay = 0,
    height,
}: {
    /** The curve as an open path. */
    d: string;
    /** The closed area under the curve; defaults to closing `d` directly. */
    fillD?: string;
    /** The time it may still be going on after that, as a closed area. */
    shadeD?: string;
    color: string;
    fillOpacity: number;
    /** When to start, ms after it appears: doses in the order taken. */
    delay?: number;
    /** The chart's height, for the cuts. */
    height: number;
}) {
    const uid = useId().replace(/:/g, '');
    const line = useRef<SVGPathElement>(null);
    const sharpCut = useRef<SVGRectElement>(null);
    const streakCut = useRef<SVGRectElement>(null);
    const washCut = useRef<SVGRectElement>(null);
    const shadeCut = useRef<SVGRectElement>(null);
    const shade = useRef<SVGPathElement>(null);
    const blur = useRef<SVGFEGaussianBlurElement>(null);
    const streak = useRef<SVGGElement>(null);

    // Before the first paint: nothing drawn yet, so it never flashes whole.
    useLayoutEffect(() => {
        const L = line.current;
        const S = sharpCut.current;
        const K = streakCut.current;
        const F = washCut.current;
        const A = shadeCut.current;
        const B = blur.current;
        const G = streak.current;
        if (!L || !S || !K || !F || !A || !B || !G) return;
        const all = (r: SVGRectElement) => {
            r.setAttribute('x', '-100000');
            r.setAttribute('width', '200000');
        };
        const done = () => {
            all(S);
            all(F);
            G.style.display = 'none';
        };
        if (reduced()) {
            done();
            all(A);
            return;
        }
        const box = L.getBBox();
        // A little past each end, so the round caps are uncovered too.
        const x0 = box.x - 2;
        const span = box.width + 4;
        // How far the wash after it goes on past the curve's own end, and as
        // much again as its soft front needs to be past it too.
        const after = shade.current?.getBBox();
        const on = after ? Math.max(0, (after.x + after.width - x0) / ON_WHOLE - span) : 0;
        const show = (p: number, speed: number) => {
            const at = x0 + p * span;
            // Pixels per unit of time, scaled to a streak and a blur.
            const tail = Math.min(MAX_TAIL, speed * span * 0.09, at - x0);
            S.setAttribute('x', `${x0 - 4}`);
            S.setAttribute('width', `${Math.max(0, at - tail - x0 + 4)}`);
            K.setAttribute('x', `${at - tail}`);
            K.setAttribute('width', `${Math.max(0, tail)}`);
            F.setAttribute('x', `${x0 - 4}`);
            F.setAttribute('width', `${Math.max(0, at - tail / 2 - x0 + 4)}`);
            G.style.display = tail > 0.5 ? '' : 'none';
            B.setAttribute('stdDeviation', `${Math.min(MAX_BLUR, speed * 2.6).toFixed(2)} 0`);
        };
        const showOn = (t: number) => A.setAttribute('width', `${Math.max(0, span * ease(t) + on * ease((t - ON_FROM) / ON_FOR) + 4)}`);
        show(0, 0);
        A.setAttribute('x', `${x0 - 4}`);
        showOn(0);
        let frame = 0;
        let last = 0;
        const start = performance.now() + delay;
        const step = (now: number) => {
            const t = (now - start) / DRAW_MS;
            if (t >= 1) done();
            if (t >= (on ? ON_FROM + ON_FOR : 1)) {
                all(A);
                return;
            }
            showOn(t);
            if (t > 0 && t < 1) {
                // The slope of the ease: how fast the pen is going.
                const h = 0.004;
                const speed = (ease(Math.min(1, t + h)) - ease(Math.max(0, t - h))) / (2 * h);
                last = last ? last + (speed - last) * 0.6 : speed;
                show(ease(t), last);
            }
            frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
        // Drawn once, when it appears; a new path afterwards is simply shown whole.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const cut = (ref: React.RefObject<SVGRectElement>, id: string) => (
        <clipPath id={`${id}-${uid}`}>
            <rect ref={ref} x={0} y={-50} height={height + 100} width={0} />
        </clipPath>
    );
    const stroke = { d, fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

    return (
        <g>
            <defs>
                {cut(sharpCut, 'cs')}
                {cut(streakCut, 'ck')}
                {cut(washCut, 'cw')}
                <linearGradient id={`cf-${uid}`}>
                    <stop offset={ON_WHOLE} stopColor="#fff" />
                    <stop offset={1} stopColor="#fff" stopOpacity={0} />
                </linearGradient>
                <mask id={`ca-${uid}`}>
                    <rect ref={shadeCut} x={0} y={-50} height={height + 100} width={0} fill={`url(#cf-${uid})`} />
                </mask>
                <filter id={`mb-${uid}`} x="-50%" y="-20%" width="200%" height="140%">
                    <feGaussianBlur ref={blur} stdDeviation="0 0" />
                </filter>
            </defs>
            <path d={fillD ?? `${d} Z`} fill={color} opacity={fillOpacity} stroke="none" clipPath={`url(#cw-${uid})`} />
            {shadeD && <path ref={shade} d={shadeD} fill={color} opacity={fillOpacity * SHADE} stroke="none" mask={`url(#ca-${uid})`} />}
            <path ref={line} {...stroke} clipPath={`url(#cs-${uid})`} />
            {/* The streak: cut first, then blurred, so it has no hard edge. */}
            <g ref={streak} filter={`url(#mb-${uid})`}>
                <g clipPath={`url(#ck-${uid})`}>
                    <path {...stroke} strokeWidth={2.4} />
                </g>
            </g>
        </g>
    );
}
