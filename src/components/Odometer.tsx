import { useId, useLayoutEffect, useRef } from 'react';

/* A number set on reels that roll as one.

   - While a finger drags the value, the number simply is the value: every
     change shows in the same frame as the rail under it, no roll, no blur.
   - When it changes in one step (a band picked, another route, an arrow
     key), every place rolls to its new digit together: the same start, the
     same ROLL_MS, the same easing, each the short way round in the
     direction the number went (up rolls up, down rolls down), with a faint
     vertical blur while it moves fast. A step started mid-roll carries on
     from wherever the reels are.
   - A place that comes or goes (9 → 24, 100 → 9) opens or folds in that
     same motion, so the unit after the number slides with it.

   Each place is a window one digit tall onto two stacked digits, the one
   at the reel's position and the next, moved by the fraction in between:
   the window is always filled by one or the other. Drawn by writing to the
   DOM each frame, never by re-rendering. */

const ROLL_MS = 380;
const BOUNCE_MS = 560;
const MAX_BLUR = 1.4; // px at the least: enough to read as motion, never enough to lose the digit
const MAX_BLUR_EM = 0.06; // and on a big number, in step with its size
/* The window reaches past the digit on every side (PAD_X, PAD_Y, in em,
   the same as .odo-slot in app.css) and fades out in an ellipse, so a
   blurred digit thins away softly instead of stopping at a box edge. A
   reel cell is as tall as the window, so at rest only one digit is in it. */
const PAD_X = 0.22;
const PAD_Y = 0.42;
const CELL = 1 + 2 * PAD_Y;

interface Reel {
    pos: number; // where the reel is, in digits (3.5 is halfway from 3 to 4)
    vis: number; // how open the place is, 0 (folded) to 1
    from: number;
    to: number;
    vFrom: number;
    vTo: number;
}

interface Nodes {
    slot: HTMLSpanElement | null;
    reel: HTMLSpanElement | null;
    a: HTMLSpanElement | null;
    b: HTMLSpanElement | null;
    blur: SVGFEGaussianBlurElement | null;
    shown: string; // what's painted, to skip writes that change nothing
}

const wrap = (n: number, r: number) => ((Math.floor(n) % r) + r) % r;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeOutRate = (t: number) => 3 * (1 - t) ** 2;
/** Slow in, slow out: for a number that moves on its own, not under a finger. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeInOutRate = (t: number) => (t < 0.5 ? 12 * t ** 2 : 3 * (-2 * t + 2) ** 2);
/** The bounce at the end of a roll: 0 at both ends, 1 at its height, which
 *  comes once the roll has nearly arrived, so the digit runs a little past
 *  and settles back. Added on top of the roll in digits (BOUNCE), the same
 *  however far the number went. */
export const bump = (t: number) => (t * t * Math.sin(Math.PI * t)) / 0.4;
export const bumpRate = (t: number) => (2 * t * Math.sin(Math.PI * t) + Math.PI * t * t * Math.cos(Math.PI * t)) / 0.4;
const BOUNCE = 0.12;

export function Odometer({
    value,
    decimals,
    places,
    instant = false,
    rollMs,
    gentle = false,
    bounce = false,
    fixed = false,
    dir,
    topBase,
    className,
}: {
    value: number;
    /** Digits after the point; fixed, so each reel keeps its place. */
    decimals: number;
    /** Most places the number can need, whole and decimal. */
    places: number;
    /** Show each change at once (while the value is being dragged). */
    instant?: boolean;
    /** How long a roll takes. */
    rollMs?: number;
    /** Ease in as well as out (for a number that changes by itself, as in the intro). */
    gentle?: boolean;
    /** Overshoot the new digit a little and settle back on it. */
    bounce?: boolean;
    /** Keep every one of `places` open, leading zeros shown (minutes, decimals). */
    fixed?: boolean;
    /** Roll every reel this way, whatever this number did (one part of a
     *  longer value, such as the minutes of a time). */
    dir?: 1 | -1;
    /** The first place counts only to this, then carries (6 for the tens of
     *  minutes, so 59 rolls on to 00 and never through 60 to 90). */
    topBase?: number;
    className?: string;
}) {
    const ms = rollMs ?? (bounce ? BOUNCE_MS : ROLL_MS);
    const id = useId().replace(/:/g, '');
    const scaled = Math.max(0, Math.round(value * 10 ** decimals));
    const count = Math.max(places, decimals + 1, String(scaled).length);

    const reels = useRef<Reel[]>([]);
    const nodes = useRef<Nodes[]>([]);
    const at = (k: number) => (nodes.current[k] ??= { slot: null, reel: null, a: null, b: null, blur: null, shown: '' });
    const target = useRef<number | null>(null);
    const layout = useRef(decimals);
    const raf = useRef(0);
    const start = useRef(0);
    const em = useRef(48);

    // How far place k counts before it carries.
    const base = (k: number) => (topBase && k === places - 1 ? topBase : 10);

    // Place k counts from the right: 0 is the last digit shown.
    const digit = (k: number, n: number) => Math.floor(n / 10 ** k) % 10;
    const open = (k: number, n: number) => (fixed && k < places) || k <= decimals || Math.floor(n / 10 ** k) > 0 ? 1 : 0;

    const paint = (k: number, speed: number) => {
        const r = reels.current[k];
        const n = nodes.current[k];
        if (!r || !n?.slot || !n.reel || !n.a || !n.b) return;
        const at = Math.floor(r.pos + 1e-6);
        const frac = Math.max(0, r.pos - at);
        // Speed in digits per millisecond → how far the digits move in a frame.
        const perFrame = speed * 16.7 * em.current * CELL;
        const blur = Math.min(Math.max(MAX_BLUR, MAX_BLUR_EM * em.current), perFrame * 0.16);
        const key = `${at}|${frac.toFixed(4)}|${r.vis.toFixed(3)}|${blur.toFixed(2)}`;
        if (key === n.shown) return;
        n.shown = key;
        n.a.textContent = String(wrap(at, base(k)));
        n.b.textContent = String(wrap(at + 1, base(k)));
        n.reel.style.transform = frac > 1e-4 ? `translate3d(0, ${(-frac * CELL).toFixed(4)}em, 0)` : '';
        n.slot.style.width = r.vis >= 1 ? '' : `calc(${r.vis.toFixed(4)}ch + ${2 * PAD_X}em)`;
        n.slot.style.opacity = r.vis >= 1 ? '' : r.vis.toFixed(3);
        if (n.blur) n.blur.setAttribute('stdDeviation', `0 ${blur.toFixed(2)}`);
        n.reel.style.filter = blur > 0.06 ? `url(#${id}-b${k})` : '';
    };

    const stop = () => {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
    };

    /** Every reel straight to the number, this frame. */
    const snap = (n: number) => {
        stop();
        reels.current.forEach((r, k) => {
            r.pos = r.from = r.to = digit(k, n);
            r.vis = r.vFrom = r.vTo = open(k, n);
            paint(k, 0);
        });
    };

    const frame = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start.current) / ms));
        const e = gentle ? easeInOut(t) : easeOut(t);
        const rate = (gentle ? easeInOutRate(t) : easeOutRate(t)) / ms;
        reels.current.forEach((r, k) => {
            const d = r.to - r.from;
            const kick = bounce && Math.abs(d) > 1e-6 ? Math.sign(d) * BOUNCE : 0;
            r.pos = r.from + d * e + kick * bump(t);
            r.vis = r.vFrom + (r.vTo - r.vFrom) * e;
            if (t >= 1) {
                r.pos = r.from = r.to = wrap(Math.round(r.to), base(k));
                r.vis = r.vFrom = r.vTo;
            }
            paint(k, t >= 1 ? 0 : Math.abs(d * rate + (kick * bumpRate(t)) / ms));
        });
        raf.current = t < 1 ? requestAnimationFrame(frame) : 0;
    };

    /** Every reel from where it is now to the new number, together. */
    const roll = (from: number, to: number) => {
        const up = dir ? dir > 0 : to > from;
        reels.current.forEach((r, k) => {
            const d = digit(k, to);
            const pos = r.pos;
            const R = base(k);
            // A reel caught in its bounce has run a little past its digit: if
            // that is still the digit wanted, it settles back rather than
            // going all the way round again.
            const past = up ? (((pos - d) % R) + R) % R : (((d - pos) % R) + R) % R;
            const delta = past > 1e-6 && past < 0.5 ? (up ? -past : past) : up ? (((d - pos) % R) + R) % R : -((((pos - d) % R) + R) % R);
            r.from = pos;
            r.to = pos + (Math.abs(delta) < 1e-6 ? 0 : delta);
            r.vFrom = r.vis;
            r.vTo = open(k, to);
        });
        start.current = performance.now();
        // Restarted with this render's frame, so a new roll length takes hold.
        stop();
        raf.current = requestAnimationFrame(frame);
    };

    useLayoutEffect(() => {
        // One reel per place, the new ones folded at 0.
        while (reels.current.length < count) reels.current.push({ pos: 0, vis: 0, from: 0, to: 0, vFrom: 0, vTo: 0 });
        reels.current.length = count;
        // A place just added has nothing painted yet: fold it before it's seen.
        reels.current.forEach((_, k) => {
            if (!nodes.current[k]?.shown) paint(k, 0);
        });
        const slot = nodes.current[0]?.slot;
        if (slot) em.current = parseFloat(getComputedStyle(slot).fontSize) || 48;

        const prev = target.current;
        target.current = scaled;
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (prev === null || instant || still || layout.current !== decimals) {
            layout.current = decimals;
            snap(scaled);
            return;
        }
        if (prev !== scaled) roll(prev, scaled);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scaled, instant, count, decimals]);

    useLayoutEffect(
        () => () => {
            stop();
            target.current = null; // a remount (StrictMode does one) paints from scratch
        },
        [],
    );

    const order = Array.from({ length: count }, (_, i) => count - 1 - i);
    const label = (scaled / 10 ** decimals).toFixed(decimals);

    return (
        <span className={`odo ${className ?? ''}`} role="text" aria-label={label}>
            <svg width="0" height="0" aria-hidden="true" className="odo-defs">
                {order.map(k => (
                    <filter key={k} id={`${id}-b${k}`} x="0" y="-25%" width="100%" height="150%">
                        <feGaussianBlur
                            ref={el => {
                                at(k).blur = el;
                            }}
                            stdDeviation="0 0"
                        />
                    </filter>
                ))}
            </svg>
            {order.map(k => (
                <span key={k} className="odo-group" aria-hidden="true">
                    {k === decimals - 1 && <span className="odo-point">.</span>}
                    <span
                        className="odo-slot"
                        ref={el => {
                            // A place that comes back (a route with a longer
                            // range) is a new node: forget what the old one
                            // showed, so it's painted (folded) rather than
                            // skipped and left a blank digit wide.
                            const n = at(k);
                            if (n.slot !== el) n.shown = '';
                            n.slot = el;
                        }}
                    >
                        <span
                            className="odo-reel"
                            ref={el => {
                                at(k).reel = el;
                            }}
                        >
                            <span
                                className="odo-digit"
                                ref={el => {
                                    at(k).a = el;
                                }}
                            />
                            <span
                                className="odo-digit"
                                ref={el => {
                                    at(k).b = el;
                                }}
                            />
                        </span>
                    </span>
                </span>
            ))}
        </span>
    );
}
