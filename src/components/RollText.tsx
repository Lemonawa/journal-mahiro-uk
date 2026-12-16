import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Odometer, bump, bumpRate } from './Odometer';

/* A line of text that rolls, like the Odometer's digits, when it changes:
   the old line goes out one way and the new one comes in after it, up when
   `dir` is 1 and down when it is -1, with a vertical blur while it moves
   fast and a small bounce as it lands. The window fades out at top and
   bottom past the text, so the blur thins away softly. Drawn by writing to
   the DOM each frame. */

const MS = 560;
/** Changes closer together than this are a pointer sweeping, not one step. */
const STREAM_MS = 560;
/** The shortest roll while following a pointer: still seen as a roll. */
const MIN_MS = 90;
const PAD_Y = 0.6; // em past the line, top and bottom, for the text to fade through
const BOUNCE = 0.08; // of a step: how far the line runs past before it settles
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeOutRate = (t: number) => 3 * (1 - t) ** 2;

/** Which way a value went: by its numbers, the first that differs, else up. */
export function dirOf(from: string, to: string): 1 | -1 {
    const a = from.match(/\d+(?:[.,]\d+)?/g) ?? [];
    const b = to.match(/\d+(?:[.,]\d+)?/g) ?? [];
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const x = parseFloat(a[i].replace(',', '.'));
        const y = parseFloat(b[i].replace(',', '.'));
        if (x !== y) return y > x ? 1 : -1;
    }
    return 1;
}

export function RollText({
    text,
    dir,
    rollKey = text,
    children,
    className,
}: {
    text: string;
    /** Up (1) or down (-1); by default, the way its numbers went. */
    dir?: 1 | -1;
    /** The line rolls whole only when this changes; by default, the text. */
    rollKey?: string;
    /** What the line shows, if not the text itself (digits that roll on their own). */
    children?: ReactNode;
    className?: string;
}) {
    const id = useId().replace(/:/g, '');
    // The line on its way out, and a count that starts a roll each change.
    const [roll, setRoll] = useState<{ n: number; from: string; dir: 1 | -1 } | null>(null);
    const seen = useRef(text);
    const seenKey = useRef(rollKey);
    const wrap = useRef<HTMLSpanElement>(null);
    const a = useRef<HTMLSpanElement>(null); // the new line
    const b = useRef<HTMLSpanElement>(null); // the old one
    const blur = useRef<SVGFEGaussianBlurElement>(null);
    const raf = useRef(0);

    useLayoutEffect(() => {
        const from = seen.current;
        seen.current = text;
        if (rollKey === seenKey.current) return;
        seenKey.current = rollKey;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        setRoll(r => ({ n: (r?.n ?? 0) + 1, from, dir: dir ?? dirOf(from, text) }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text, rollKey]);

    useLayoutEffect(() => {
        if (!roll || !a.current || !b.current || !wrap.current) return;
        const step = 1 + 2 * PAD_Y; // em between the two lines
        const em = parseFloat(getComputedStyle(wrap.current).fontSize) || 14;
        const d = roll.dir;
        // The window goes from the old line's width to the new one's on the
        // same easing, so whatever follows the text (a unit, a value) slides
        // over rather than jumping.
        const w0 = b.current.getBoundingClientRect().width;
        const w1 = a.current.getBoundingClientRect().width;
        const start = performance.now();
        cancelAnimationFrame(raf.current);
        const frame = (now: number) => {
            if (!a.current || !b.current || !wrap.current) return;
            const t = Math.min(1, Math.max(0, (now - start) / MS));
            // The new line comes up from below on the way up, down from above on the way down.
            const y = (1 - easeOut(t) - BOUNCE * bump(t)) * step * d;
            wrap.current.style.width = t >= 1 ? '' : `${(w0 + (w1 - w0) * easeOut(t)).toFixed(2)}px`;
            a.current.style.transform = `translate3d(0, ${y.toFixed(4)}em, 0)`;
            b.current.style.transform = `translate3d(0, ${(y - step * d).toFixed(4)}em, 0)`;
            const perFrame = (Math.abs(easeOutRate(t) + BOUNCE * bumpRate(t)) / MS) * step * em * 16.7;
            const s = t >= 1 ? 0 : Math.min(Math.max(1.4, em * 0.08), perFrame * 0.16);
            blur.current?.setAttribute('stdDeviation', `0 ${s.toFixed(2)}`);
            wrap.current.style.filter = s > 0.06 ? `url(#${id})` : '';
            if (t < 1) raf.current = requestAnimationFrame(frame);
            else {
                raf.current = 0;
                a.current.style.transform = '';
                setRoll(null);
            }
        };
        frame(start);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roll?.n]);

    useLayoutEffect(() => () => cancelAnimationFrame(raf.current), []);

    return (
        <span className={`roll ${className ?? ''}`}>
            <svg width="0" height="0" aria-hidden="true" className="odo-defs">
                <filter id={id} x="0" y="-20%" width="100%" height="140%">
                    <feGaussianBlur ref={blur} stdDeviation="0 0" />
                </filter>
            </svg>
            <span ref={wrap} className="roll-window">
                <span ref={a} className="roll-line">
                    {children ?? text}
                </span>
                {roll && (
                    <span ref={b} className="roll-line" aria-hidden="true">
                        {roll.from}
                    </span>
                )}
            </span>
        </span>
    );
}

/** Any value shown as text, a number with its unit or a time: each run of
 *  digits rolls on its own reels while the words around it stay (a unit
 *  slides over as the number gets longer or shorter), and when the words
 *  change too the whole line rolls. Use it wherever a number on screen can
 *  change while it is looked at. */
export function Roll({
    text,
    dir,
    follow,
    className,
}: {
    text: string | number;
    dir?: 1 | -1;
    /** Read off a pointer (a chart's readout): while it changes quicker than
     *  a roll, each roll is as short as the time since the last change, so
     *  the digits still roll and bounce but land before the next one and
     *  never trail the line they read; a single change after a rest rolls
     *  at full length. */
    follow?: boolean;
    className?: string;
}) {
    const s = String(text);
    const parts = s.split(/(\d+)/);
    // Words with the digits taken out: while these stay, only the digits roll.
    const shape = parts.map((p, i) => (i % 2 ? '#' : p)).join('');
    const prev = useRef(s);
    const way = useRef<1 | -1>(1);
    const changed = useRef(0);
    const pace = useRef<number | undefined>(undefined);
    if (prev.current !== s) {
        way.current = dir ?? dirOf(prev.current, s);
        prev.current = s;
        const now = performance.now();
        const gap = now - changed.current;
        pace.current = gap < STREAM_MS ? Math.max(MIN_MS, gap) : undefined;
        changed.current = now;
    }
    return (
        <RollText text={s} rollKey={shape} dir={dir} className={className}>
            {parts.map((p, i) => {
                if (!(i % 2)) return p ? <span key={i}>{p}</span> : null;
                const before = parts[i - 1] ?? '';
                // Minutes, seconds and decimals keep their leading zeros.
                const fixed = p.length > 1 && (p[0] === '0' || /[.,:]$/.test(before));
                // Minutes and seconds carry at 60.
                const sixty = p.length === 2 && before.endsWith(':');
                return (
                    <Odometer
                        key={shape + i}
                        value={Number(p)}
                        decimals={0}
                        places={p.length}
                        fixed={fixed}
                        topBase={sixty ? 6 : undefined}
                        rollMs={follow ? pace.current : undefined}
                        bounce
                        dir={way.current}
                    />
                );
            })}
        </RollText>
    );
}
