import { useEffect, useLayoutEffect, useState } from 'react';
import { reducedMotion } from '../lib/spring';
import type { Bucket } from './StackedBars';

/* One substance over the Overview chart's span: a dot a column, coloured by
   how many of that column's sessions it was in. */

const GAP = 3;
/** A long span goes on two rows; a short one keeps its dots from growing past an eighth. */
const columnsOf = (n: number) => (n > 15 ? Math.ceil(n / 2) : Math.max(n, 8));
/** From one dot's edge to the next one's. Everything here is a share of the
 *  box's width, never a length, so a window being resized isn't eased. */
const pitch = (cols: number) => `(100% + ${GAP}px) / ${cols}`;

interface Dot {
    /** Counted from the latest, which is 0. */
    id: number;
    /** Its place among the columns, from the left. */
    k: number;
    cols: number;
    bucket: Bucket;
    /** Came in with a new span, not with the page. */
    added: boolean;
    gone: boolean;
}

const placed = (buckets: Bucket[]): Dot[] =>
    buckets.map((bucket, k) => ({ id: buckets.length - 1 - k, k, cols: columnsOf(buckets.length), bucket, added: false, gone: false }));

/** Dots are matched from the right, the latest with the latest, as the
 *  chart's columns are (StackedBars), so a new span moves them rather than
 *  redraws them: each glides to its new place and size, the ones no longer
 *  there shrink away where they stand as new ones grow in, and the box goes
 *  from two rows to one with them. */
export function SpanDots({ buckets, countIn, peak, color, read }: {
    buckets: Bucket[];
    countIn: (b: Bucket) => number;
    /** The most sessions any substance has in one column: a dot at full colour. */
    peak: number;
    color: string;
    /** The column read on the chart; the other dots step back. */
    read: number | null;
}) {
    const [shown, setShown] = useState(() => ({ buckets, dots: placed(buckets) }));
    // Before the frame is drawn, so the dots set off together with the box.
    useLayoutEffect(() => {
        setShown(old => {
            if (old.buckets === buckets) return old;
            const had = new Map(old.dots.map(d => [d.id, d]));
            const dots = placed(buckets).map(d => ({ ...d, added: had.get(d.id)?.added ?? true }));
            const leaving = reducedMotion() ? [] : old.dots.filter(d => d.id >= buckets.length).map(d => ({ ...d, gone: true }));
            return { buckets, dots: [...leaving, ...dots] };
        });
    }, [buckets]);
    const leaving = shown.dots.some(d => d.gone);
    useEffect(() => {
        if (!leaving) return;
        const t = window.setTimeout(() => setShown(s => ({ ...s, dots: s.dots.filter(d => !d.gone) })), 600);
        return () => window.clearTimeout(t);
    }, [leaving, buckets]);

    const cols = columnsOf(shown.buckets.length);
    const rows = Math.ceil(shown.buckets.length / cols);
    return (
        <span className="span-dots mt-3" style={{ paddingBottom: `calc(${pitch(cols)} * ${rows} - ${GAP}px)` }} aria-hidden="true">
            {shown.dots.map(d => {
                const n = countIn(d.bucket);
                return (
                    <span
                        key={d.id}
                        className="span-dot"
                        data-moved={d.gone ? 'out' : d.added ? 'in' : undefined}
                        style={{
                            left: `calc(${pitch(d.cols)} * ${d.k % d.cols})`,
                            // A share of the width, as `left` is; `top` would be one of the height.
                            marginTop: `calc(${pitch(d.cols)} * ${Math.floor(d.k / d.cols)})`,
                            width: `calc(${pitch(d.cols)} - ${GAP}px)`,
                            background: n ? `color-mix(in oklch, ${color} ${Math.round(45 + 55 * (n / peak))}%, transparent)` : 'var(--chart-grid)',
                            opacity: d.gone || read === null || read === d.k ? 1 : 0.32,
                        }}
                    />
                );
            })}
        </span>
    );
}
