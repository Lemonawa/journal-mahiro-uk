import React from 'react';
import { ArrowLeft } from './icons';
import { back } from '../lib/router';
import { tr } from '../lib/i18n';
import PixelSnow from './PixelSnow';
import PixelLights from './PixelLights';

/**
 * The reading column every page sits in: one width, one side padding, centred
 * in whatever the sidebar leaves. Pinned to the left, a phone's width of rows
 * hugged the sidebar and left the rest of a desktop window empty.
 */
export const PAGE_COLUMN = 'mx-auto w-full max-w-2xl px-6 md:px-8';

/**
 * The journal's own column: half as wide again as PAGE_COLUMN, for its charts
 * and cards rather than reading. On a phone or a narrow window the two are
 * the same, the full width less the padding.
 */
export const WIDE_COLUMN = 'mx-auto w-full max-w-[60rem] px-6 md:px-8';

/** A text button for the right side of a PageHeader (Select, Edit…): a capsule, its icon close to its words. */
export const headerAction =
    'inline-flex h-8 items-center gap-1 px-2.5 text-sm font-medium rounded-full hover:bg-[var(--surface-hover)]';

/** The same button for the action that does the page's job (Add, Log…): terracotta, with a tonal hover. */
export const headerActionAccent =
    'inline-flex h-8 items-center gap-1 px-2.5 text-sm font-medium rounded-full text-[var(--accent-ink)] hover:bg-[var(--accent-subtle)]';

/** The page's one main action (Log on a substance), filled terracotta so it reads first. */
export const headerActionSolid =
    'btn-primary inline-flex h-8 items-center gap-1 ps-2.5 pe-3 text-sm font-semibold rounded-full';

const on = 'text-[var(--text)]';

/** The title at 26px when it fits. A longer one (四氢大麻酚乙酸酯, Gidazepam,
 *  4-Propionoxy-N,N-DMT beside the Log button) steps down to 16px, and one
 *  still too long then wraps onto a second line, so the whole name shows
 *  instead of an ellipsis. */
function FitTitle({ children, as: Tag }: { children: React.ReactNode; as: 'span' | 'h1' }) {
    const ref = React.useRef<HTMLElement | null>(null);
    const [size, setSize] = React.useState(26);
    const [wrap, setWrap] = React.useState(false);
    const fit = React.useCallback(() => {
        const el = ref.current;
        if (!el) return;
        // Measured from 26px whatever size it shows now: its class drops the
        // 26px size while it's smaller, so '' would measure at the body's.
        el.style.fontSize = '1.625rem';
        el.style.whiteSpace = 'nowrap';
        let px = 26;
        while (px > 16 && el.scrollWidth > el.clientWidth) {
            px -= 2;
            el.style.fontSize = `${px / 16}rem`;
        }
        const over = el.scrollWidth > el.clientWidth;
        // Left as React will want it, since an unchanged size won't re-render.
        el.style.fontSize = px < 26 ? `${px / 16}rem` : '';
        el.style.whiteSpace = '';
        setSize(px);
        setWrap(over);
    }, []);
    React.useLayoutEffect(fit, [children, fit]);
    React.useEffect(() => {
        // The room it has: the column beside the actions, which shrinks
        // once a substance's page arrives and brings its buttons.
        const el = ref.current?.closest('.flex-1');
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        // and the title's own box, which widens when the display face swaps in.
        if (ref.current) ro.observe(ref.current);
        // The display face arrives after the first layout and sets wider.
        let live = true;
        const again = () => live && fit();
        document.fonts?.ready.then(again);
        document.fonts?.addEventListener?.('loadingdone', again);
        return () => {
            live = false;
            ro.disconnect();
            document.fonts?.removeEventListener?.('loadingdone', again);
        };
    }, [fit]);
    return (
        <Tag
            ref={ref as never}
            style={size < 26 ? { fontSize: `${size / 16}rem`, lineHeight: wrap ? 1.2 : '2rem' } : undefined}
            className={`min-w-0 font-semibold tracking-[-0.02em] ${size < 26 ? '' : 'text-[1.625rem] leading-8'} ${wrap ? 'line-clamp-2 [overflow-wrap:anywhere]' : 'truncate'} ${on} ${Tag === 'span' ? 'font-display text-start' : ''}`}
        >
            {children}
        </Tag>
    );
}
const muted = 'text-[var(--text-muted)]';

/**
 * The title bar at the top of every page: a large title on frosted glass that
 * sticks to the top of the scroller, so rows scrolling up blur away under it,
 * while its contents keep to PAGE_COLUMN and line up with the rows below. A
 * hairline appears under it only once something has scrolled beneath.
 *
 * A top-level page (Overview aside) has a plain title, an optional count
 * under it and optional actions on the right. A page reached from another one
 * gets `onBack`, and the title becomes the way back. A screen reader hears
 * the title and then "Back": the arrow alone said nothing, so the button was
 * announced as just the page's name. The visible title comes first, so
 * someone driving it by voice can still say what they see.
 *
 * `columnClassName` lets a page with a second rail (OpSec's contents) keep
 * the title aligned with the article while the body grows wider.
 */
const PageHeader: React.FC<{
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    onBack?: () => void;
    /** A page reached from another: the title goes back (Journal's addition). */
    backTo?: boolean;
    actions?: React.ReactNode;
    columnClassName?: string;
    /** Inside a pane that scrolls on its own (the Log's chosen session): it
     *  sticks to the pane, and leaves the page's height and lights alone. */
    inPane?: boolean;
}> = ({ title, subtitle, onBack: onBackProp, backTo, actions, columnClassName = PAGE_COLUMN, inPane }) => {
    const onBack = onBackProp ?? (backTo ? back : undefined);
    // A zero-height marker just above the sticky bar: once it has scrolled out
    // of view, content is passing under the bar and the hairline shows.
    const [marker, setMarker] = React.useState<HTMLDivElement | null>(null);
    const [scrolled, setScrolled] = React.useState(false);
    React.useEffect(() => {
        if (!marker || typeof IntersectionObserver === 'undefined') return;
        const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
        io.observe(marker);
        return () => io.disconnect();
    }, [marker]);

    // How tall the bar stands, for whatever holds under it while the page
    // scrolls (.sticky-title: a section's title).
    const [bar, setBar] = React.useState<HTMLDivElement | null>(null);
    React.useLayoutEffect(() => {
        if (!bar || inPane) return;
        const root = document.documentElement;
        const set = () => root.style.setProperty('--page-bar-h', `${Math.round(bar.getBoundingClientRect().height)}px`);
        set();
        const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set);
        ro?.observe(bar);
        return () => {
            ro?.disconnect();
            root.style.removeProperty('--page-bar-h');
        };
    }, [bar, inPane]);

    return (
        <>
            <div ref={setMarker} aria-hidden="true" className="h-0" />
            <div
                ref={setBar}
                className={`glass glass-bar sticky top-0 z-20 transition-shadow ${scrolled ? 'shadow-[inset_0_calc(-1*var(--hairline))_0_var(--border)]' : ''}`}
            >
                {!inPane && <PixelSnow />}
                {!inPane && <PixelLights />}
                <div className={`${columnClassName} relative ${inPane ? 'pt-1' : 'pt-4'} pb-3`}>
                    {/* The actions share the title's line, centred on it: set
                        against the whole block they floated between the title
                        and the line under it, level with neither. */}
                    <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                            {onBack ? (
                                <button
                                    onClick={onBack}
                                    className="flex min-w-0 max-w-full items-center gap-3 -ml-2 -my-1.5 px-2 py-1.5 rounded-lg hover:bg-[var(--surface-hover)]"
                                >
                                    <ArrowLeft size={22} aria-hidden="true" className={`${muted} shrink-0`} />
                                    <FitTitle as="span">{title}</FitTitle>
                                    <span className="sr-only">{tr(', Back')}</span>
                                </button>
                            ) : (
                                <FitTitle as="h1">{title}</FitTitle>
                            )}
                        </div>
                        {actions && <div className="flex items-center gap-1 -mr-2 shrink-0">{actions}</div>}
                    </div>
                    {/* History pins its day labels at exactly this header's
                        height (top-[5rem]): 16 + 32 + 2 + 18 + 12 at the base
                        size. All of it is in rem, so on a wide screen, where
                        --ui-scale lifts the root size, the two grow together. */}
                    {subtitle && <p className={`text-xs ${muted} mt-0.5`}>{subtitle}</p>}
                </div>
            </div>
        </>
    );
};

export default PageHeader;
