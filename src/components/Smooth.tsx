import React, { useLayoutEffect, useRef } from 'react';
import { reducedMotion } from '../lib/spring';

/* A box whose height follows its content on the spring (--ease-spring),
   rather than jumping: a list swapped for a calendar, search results that
   come and go, a check that turns into its answer. What's below it is
   carried along on the same curve.

   The height is watched, not told: whenever the content's height changes,
   the box is held at the height it had and eased to the new one before the
   frame is drawn. A change while it's moving carries on from where it is.
   What's inside is simply there, with no fade: only the box moves. */

const cssVar = (name: string, fallback: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export default function Smooth({ className = '', children }: { className?: string; children: React.ReactNode }) {
    const outer = useRef<HTMLDivElement>(null);
    const inner = useRef<HTMLDivElement>(null);
    const last = useRef<number | null>(null);
    const moving = useRef<Animation | null>(null);

    useLayoutEffect(() => {
        const o = outer.current;
        const i = inner.current;
        if (!o || !i || typeof ResizeObserver === 'undefined') return;
        last.current = i.offsetHeight;
        const ro = new ResizeObserver(() => {
            const to = i.offsetHeight;
            // Mid-way, from where it is now; at rest, from what it last was.
            const from = moving.current ? o.getBoundingClientRect().height : last.current;
            last.current = to;
            if (from === null || Math.abs(to - from) < 1 || reducedMotion() || !o.animate) return;
            moving.current?.cancel();
            const ms = parseFloat(cssVar('--duration-spring', '560ms')) || 560;
            const a = o.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: ms, easing: cssVar('--ease-spring', 'ease-out') });
            o.style.overflow = 'clip';
            moving.current = a;
            const done = () => {
                if (moving.current !== a) return;
                moving.current = null;
                o.style.overflow = '';
            };
            a.onfinish = done;
            a.oncancel = done;
        });
        ro.observe(i);
        return () => ro.disconnect();
    }, []);

    return (
        <div ref={outer} className={className}>
            <div ref={inner} className="flow-root">
                {children}
            </div>
        </div>
    );
}
