import { Roll } from './RollText';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../lib/i18n';

/* The journal's column chart, also the admin page's: one column a day,
   month or year, read by pointing or by touch. */

export interface Bucket {
    label: string;
    /** What the bucket is: "Nov 2025", "Tue Nov 25 2025". */
    span: string;
    parts: { key: string; value: number; color: string }[];
    /** Sessions in it, and each substance's count of them. */
    total: number;
    counts: { key: string; n: number; color: string }[];
}

/** How wide a bar is: 14px, less where its column hasn't the room, and a
 *  little more where columns are far apart (twelve months across a wide
 *  page), but never the slab that filling the column would make of it. */
const BAR = 'clamp(0px, 100% - 3px, max(14px, 27%))';

/** Columns, each stacked in the colours of what made it up. Point at one,
 *  or press and slide across them, to read it: its span, its count and what
 *  made it up; the rest step back. Arrow keys move along them too.
 *  `count` words a column's total ("3 sessions"), and `what` the chart for
 *  a screen reader. */
export function StackedBars({
    buckets,
    names,
    idle,
    count = n => (n === 1 ? tr('1 session') : tr('{0} sessions', { 0: n })),
    what = tr('Sessions over time'),
    empty = tr('Nothing logged'),
    onRead,
}: {
    buckets: Bucket[];
    names: (key: string) => string;
    idle?: ReactNode;
    count?: (n: number) => string;
    what?: string;
    empty?: string;
    /** Someone else shows the column read, in place of the line above the
     *  chart: the page's own number and list read it instead. */
    onRead?: (k: number | null) => void;
}) {
    const [sel, setSel] = useState<number | null>(null);
    useEffect(() => onRead?.(sel), [sel]); // eslint-disable-line react-hooks/exhaustive-deps
    // Columns are matched from the right, the latest with the latest, so a
    // new span (30 days to 12 months) reshapes the chart rather than redraws
    // it: each column eases to its new height, the parts in it to their new
    // shares, and columns no longer there narrow away as new ones widen in.
    const [cols, setCols] = useState(() => buckets.map((b, k) => ({ id: buckets.length - 1 - k, b, grow: 1 })));
    useEffect(() => {
        const ids = new Set(buckets.map((_, k) => buckets.length - 1 - k));
        setCols(old => {
            const had = new Set(old.map(c => c.id));
            const leaving = old.filter(c => !ids.has(c.id)).map(c => ({ ...c, grow: 0 }));
            const kept = buckets.map((b, k) => ({ id: buckets.length - 1 - k, b, grow: had.has(buckets.length - 1 - k) ? 1 : 0 }));
            // The oldest are on the left: leaving ones are older than any kept.
            return [...leaving.sort((a, b) => b.id - a.id), ...kept];
        });
        // Next frame, the new ones open; once the ease is over, the gone ones go.
        let raf = requestAnimationFrame(() => {
            raf = requestAnimationFrame(() => setCols(c => c.map(x => (ids.has(x.id) ? { ...x, grow: 1 } : x))));
        });
        const t = window.setTimeout(() => setCols(c => c.filter(x => ids.has(x.id))), 800);
        return () => {
            cancelAnimationFrame(raf);
            window.clearTimeout(t);
        };
    }, [buckets]);
    const lead = cols.length - buckets.length; // leaving columns, before the live ones
    const pressing = useRef(false);
    const max = Math.max(1, ...buckets.map(b => b.total));
    const every = buckets.length > 16 ? Math.ceil(buckets.length / 8) : 1;
    const indexAt = (e: React.PointerEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect();
        return Math.min(buckets.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * buckets.length)));
    };
    const b = sel === null ? null : buckets[sel];
    return (
        <div>
            {!onRead && <div className="mb-2 min-h-[2.75rem] text-xs" aria-live="polite">
                {b ? (
                    <>
                        <p className="font-medium text-[var(--text)]"><Roll text={`${b.span}: ${count(b.total)}`} />
                        </p>
                        <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[var(--text-muted)]">
                            {b.counts.length
                                ? b.counts.map(c => (
                                      <span key={c.key} className="inline-flex items-center gap-1.5">
                                          <span className="font-medium" style={{ color: c.color }}>
                                              {names(c.key)}
                                          </span>
                                          {c.n}
                                      </span>
                                  ))
                                : empty}
                        </p>
                    </>
                ) : (
                    <p className="text-[var(--text-muted)]">{idle ?? tr('Tap a bar to read it.')}</p>
                )}
            </div>}
            <div
                role="slider"
                tabIndex={0}
                aria-label={what}
                aria-valuemin={0}
                aria-valuemax={buckets.length - 1}
                aria-valuenow={sel ?? undefined}
                aria-valuetext={b ? `${b.span}, ${count(b.total)}` : undefined}
                className="flex items-end -mx-[1.5px] h-28 cursor-pointer rounded-[4px] outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent-ink)]"
                style={{ touchAction: 'pan-y' }}
                onPointerDown={e => {
                    pressing.current = true;
                    const k = indexAt(e);
                    setSel(cur => (cur === k && e.pointerType !== 'mouse' ? null : k));
                }}
                onPointerMove={e => {
                    if (e.pointerType === 'mouse' || pressing.current) setSel(indexAt(e));
                }}
                onPointerUp={() => {
                    pressing.current = false;
                }}
                onPointerLeave={e => {
                    if (e.pointerType === 'mouse') setSel(null);
                }}
                onKeyDown={e => {
                    if (e.key === 'ArrowRight') setSel(k => Math.min(buckets.length - 1, (k ?? -1) + 1));
                    else if (e.key === 'ArrowLeft') setSel(k => Math.max(0, (k ?? buckets.length) - 1));
                    else if (e.key === 'Escape') setSel(null);
                    else return;
                    e.preventDefault();
                }}
                onBlur={() => setSel(null)}
            >
                {cols.map(({ id, b: bk, grow }, n) => {
                    const k = n - lead;
                    return (
                        <div key={id} className="bars-col flex h-full min-w-0 items-end justify-center" style={{ flexGrow: grow, flexShrink: 1, flexBasis: '0%' }}>
                            <div
                                className="bars-bar flex flex-col-reverse gap-px overflow-hidden rounded-[3px]"
                                style={{
                                    width: BAR,
                                    height: bk.total ? `${Math.max(4, (bk.total / max) * 100)}%` : '2px',
                                    background: bk.total ? undefined : 'var(--chart-grid)',
                                    opacity: sel === null || sel === k ? 1 : 0.32,
                                    transform: sel === k ? 'scaleX(1.12)' : undefined,
                                }}
                            >
                                {bk.parts.map(p => (
                                    <div key={p.key} className="bars-part" style={{ flexGrow: p.value, flexShrink: 1, flexBasis: '0%', background: p.color }} />
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="flex -mx-[1.5px] mt-1.5" aria-hidden="true">
                {cols.map(({ id, b: bk, grow }, n) => {
                    const k = n - lead;
                    return (
                        <span
                            key={id}
                            className={`bars-col min-w-0 text-center text-[10px] leading-none tabular-nums overflow-visible whitespace-nowrap ${sel === k ? 'text-[var(--text)] font-semibold' : 'text-[var(--chart-axis)]'}`}
                            style={{ flexGrow: grow, flexShrink: 1, flexBasis: '0%' }}
                        >
                            {k >= 0 && (k % every === 0 || sel === k) ? bk.label : ''}
                        </span>
                    );
                })}
            </div>
        </div>
    );
}
