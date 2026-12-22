import { useEffect, useLayoutEffect, useRef } from 'react';
import { canvasColour } from '../lib/canvasColour';
import { SPRING_MS, easeSpring, reducedMotion } from '../lib/spring';
import { useTheme } from '../lib/store';
import type { Bucket } from './StackedBars';

/* One substance over the Overview chart's span: a dot a column, coloured by
   how many of that column's sessions it was in.

   Drawn on a canvas, not as an element a dot: a new span moves every dot of
   every card at once, some hundreds, and as elements each had its own
   transitions of place and size, laid out again every frame. An iPhone 15
   Pro managed 15 to 20 frames a second of that. */

const GAP = 3;
/** A long span goes on two rows; a short one keeps its dots from growing past an eighth. */
const columnsOf = (n: number) => (n > 15 ? Math.ceil(n / 2) : Math.max(n, 8));
const rowsOf = (n: number) => Math.ceil(n / columnsOf(n));

/** A value on its way from one number to another. */
interface Move {
    from: number;
    to: number;
    start: number;
    ms: number;
    ease: (t: number) => number;
}
const still = (v: number): Move => ({ from: v, to: v, start: 0, ms: 0, ease: easeSpring });
const at = (m: Move, now: number) => (now >= m.start + m.ms ? m.to : m.from + (m.to - m.from) * m.ease(Math.max(0, (now - m.start) / m.ms)));
const easeOut = (t: number) => 1 - (1 - t) ** 2;

interface Dot {
    /** Its middle and its radius, px. */
    x: Move;
    y: Move;
    r: Move;
    /** How much of the empty dot's grey shows, and of the substance's colour. */
    grid: Move;
    ink: Move;
    /** Stepped back while another column is read. */
    dim: Move;
}
const PARTS = ['x', 'y', 'r', 'grid', 'ink', 'dim'] as const;

/** The empty dots' grey, read once a theme rather than once a card. */
const grids = new Map<string, string>();
function gridColour(theme: string): string {
    let c = grids.get(theme);
    if (!c) grids.set(theme, (c = canvasColour(getComputedStyle(document.documentElement).getPropertyValue('--chart-grid').trim())));
    return c;
}

/** Dots are matched from the right, the latest with the latest, as the
 *  chart's columns are (StackedBars), so a new span moves them rather than
 *  redraws them: each glides to its new place and size, the ones no longer
 *  there shrink away where they stand first, new ones grow in once the others
 *  have cleared their places, and the box goes from two rows to one with
 *  them (.span-dots in motion.css). */
export function SpanDots({ buckets, countIn, peak, color, read }: {
    buckets: Bucket[];
    countIn: (b: Bucket) => number;
    /** The most sessions any substance has in one column: a dot at full colour. */
    peak: number;
    color: string;
    /** The column read on the chart; the other dots step back. */
    read: number | null;
}) {
    const { theme } = useTheme();
    const canvas = useRef<HTMLCanvasElement>(null);
    /** Counted from the latest, which is 0. */
    const dots = useRef(new Map<number, Dot>());
    const width = useRef(0);
    /** On the screen: a card out of sight is drawn as it ends up, once. */
    const seen = useRef(false);
    const raf = useRef(0);

    const n = buckets.length;
    const counts = buckets.map(countIn);
    const looks = `${counts.join()}|${peak}|${read}`;

    /** Every dot off to where it belongs now, or there at once. */
    const send = (jump: boolean) => {
        const W = width.current;
        if (!W) return; // not measured yet: the observer below sends them
        const now = performance.now();
        const cols = columnsOf(n);
        const pitch = (W + GAP) / cols;
        const r = (pitch - GAP) / 2;
        const go = (m: Move, to: number, ms: number, ease = easeSpring, wait = 0): Move => (jump ? still(to) : m.to === to ? m : { from: at(m, now), to, start: now + wait, ms, ease });
        for (const [id, d] of dots.current) {
            if (id < n) continue;
            if (jump) dots.current.delete(id);
            else d.r = go(d.r, 0, 200);
        }
        counts.forEach((c, k) => {
            const id = n - 1 - k;
            const x = pitch * (k % cols) + r;
            const y = pitch * Math.floor(k / cols) + r;
            const grid = c ? 0 : 1;
            const ink = c ? 0.45 + 0.55 * (c / peak) : 0;
            const dim = read === null || read === k ? 1 : 0.32;
            const d = dots.current.get(id);
            if (d) {
                d.x = go(d.x, x, SPRING_MS);
                d.y = go(d.y, y, SPRING_MS);
                d.r = go(d.r, r, SPRING_MS);
                d.grid = go(d.grid, grid, 300, easeOut);
                d.ink = go(d.ink, ink, 300, easeOut);
                d.dim = go(d.dim, dim, 300, easeOut);
            } else dots.current.set(id, { x: still(x), y: still(y), r: go(still(0), r, 360, easeSpring, 180), grid: still(grid), ink: still(ink), dim: still(dim) });
        });
    };

    const draw = () => {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
        const cv = canvas.current;
        const ctx = cv?.getContext('2d');
        const W = width.current;
        if (!cv || !ctx || !W) return;
        const now = performance.now();
        const list = [...dots.current].map(([id, d]) => ({ id, x: at(d.x, now), y: at(d.y, now), r: at(d.r, now), grid: at(d.grid, now), ink: at(d.ink, now), dim: at(d.dim, now) }));
        // As tall as the lowest dot needs: while two rows become one, that is
        // past the box, which is on its way there too.
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const H = Math.ceil(Math.max(...[...dots.current.values()].map(d => Math.max(d.y.from, d.y.to) + Math.max(d.r.from, d.r.to))));
        const w = Math.round(W * dpr);
        const h = H * dpr;
        if (cv.width !== w || cv.height !== h) {
            cv.width = w;
            cv.height = h;
            cv.style.height = `${H}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const paint = (fill: string, share: 'grid' | 'ink') => {
            ctx.fillStyle = fill;
            for (const d of list) {
                const a = d[share] * d.dim;
                if (a < 0.004 || d.r < 0.05) continue;
                ctx.globalAlpha = a;
                ctx.beginPath();
                ctx.arc(d.x, d.y, d.r, 0, 2 * Math.PI);
                ctx.fill();
            }
        };
        paint(gridColour(theme), 'grid');
        paint(canvasColour(color), 'ink');
        let moving = false;
        for (const [id, d] of dots.current) {
            if (PARTS.some(p => now < d[p].start + d[p].ms)) moving = true;
            else if (!d.r.to) dots.current.delete(id);
        }
        if (moving) raf.current = requestAnimationFrame(() => latest.current.draw());
    };

    // What a frame or the observer calls is this render's, never an older one's.
    const latest = useRef({ send, draw });
    latest.current = { send, draw };

    useLayoutEffect(() => {
        send(!seen.current || reducedMotion());
        draw();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [looks, color, theme]);

    // The width comes from an observer, before the first paint, and never from
    // measuring: that would lay the page out once more for every card.
    useEffect(() => {
        const el = canvas.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => {
            if (e.contentRect.width === width.current) return;
            width.current = e.contentRect.width;
            latest.current.send(true);
            latest.current.draw();
        });
        ro.observe(el);
        const io = new IntersectionObserver(es => (seen.current = es[es.length - 1].isIntersecting));
        io.observe(el);
        return () => {
            ro.disconnect();
            io.disconnect();
            cancelAnimationFrame(raf.current);
        };
    }, []);

    const cols = columnsOf(n);
    return (
        <span className="span-dots mt-3" style={{ paddingBottom: `calc((100% + ${GAP}px) / ${cols} * ${rowsOf(n)} - ${GAP}px)` }} aria-hidden="true">
            <canvas ref={canvas} />
        </span>
    );
}
