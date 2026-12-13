import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useMarkStyle } from '../lib/session-mark';
import { Link } from './Link';
import { dateLocale, tr } from '../lib/i18n';
import { blocksOf, byDay, dateOf, dayKey, firstDayOf, monthKey, monthOfDay, monthsOf, weeksOf, type Month } from '../lib/calendar';
import type { Session } from '../lib/journal';

/* The journal's log as a calendar, when that is chosen at the end of its
   first history or month heading (lib/journal-look.ts): how often, and
   when, is easier seen than read. A month to a block, newest first, as the
   list runs. Under each day, a disc for each thing in each session begun
   on it, tucked together, and "+n" past six (DayDiscs); a day without one
   is grey, and today is in the accent. A day with one session opens it, as
   its row would; a day with more lays its rows out under its month. Months with nothing in them fold into one summary, so a long
   record stays short. Days, months and their names are the device's, by
   its time zone as it is now. */

/** A mark's box (SessionMark). */
const MARK = 22;

/** A month's title, as the page's headings with a control at their end are
 *  set; the first has the choice of list or calendar there, and every title
 *  is as tall as that row, so they all sit alike. */
const TITLE_ROW = 'flex min-h-8 items-center justify-between gap-3 mb-4.5';
const WEEKDAYS = 'grid grid-cols-7 text-center text-[0.6875rem] leading-none font-medium text-[var(--text-muted)]';
const WEEKS = 'mt-5.5 grid grid-cols-7';
const CELL = 'flex flex-col items-center rounded-[var(--radius-md)] py-1.5';
const PRESSABLE = `${CELL} no-underline transition-colors active:bg-[var(--surface-pressed)]`;
const FOLD = 'mt-0.5 mb-5 flex min-h-5 items-center text-[0.8125rem] leading-snug text-[var(--text-muted)]';

/** Under a day's date, the room for its mark: every day keeps it, marked or
 *  not, so every week is as tall as any other. The mark's box has blank
 *  above and below its dots; its margins give some of it back, so the dots
 *  sit close under their date. */
function Band({ children }: { children?: ReactNode }) {
    return (
        <span aria-hidden className="-mt-0.5 -mb-1 flex items-center justify-center" style={{ height: MARK }}>
            {children}
        </span>
    );
}

/** How the calendar writes its dates, made once for the page's language
 *  and the device's time zone: "December 2026", "Friday 4 December 2026"
 *  (a day's name for a screen reader, with its year, as months of other
 *  years have the same days), and the weekdays' initials. */
function formats(locale: string) {
    return {
        month: new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }),
        day: new Intl.DateTimeFormat(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
        weekday: new Intl.DateTimeFormat(locale, { weekday: 'narrow' }),
        clock: new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }),
    };
}
type Formats = ReturnType<typeof formats>;

const monthTitle = ({ y, m }: Month, f: Formats) => f.month.format(dateOf(y, m, 1));

/** "March 2025 – August 2025", each month as its heading writes it; or
 *  the one month a run of one is. */
function runTitle([from, to]: [Month, Month], f: Formats) {
    return monthKey(from) === monthKey(to) ? monthTitle(from, f) : `${monthTitle(from, f)} – ${monthTitle(to, f)}`;
}

export function JournalCalendar({
    sessions,
    now,
    colors,
    names,
    parts,
    row,
    action,
    onlyStarred = false,
}: {
    sessions: Session[];
    now: number;
    /** A session's colours, one for each thing in it, as its mark has them. */
    colors: (s: Session) => string[];
    /** What was in a session, in words, for a screen reader. */
    names: (s: Session) => string;
    /** What was in a session, one thing each, in its mark's order: its
     *  name and its colour. */
    parts: (s: Session) => { name: string; color: string }[];
    /** A session's row, as the list draws it. */
    row: (s: Session) => ReactNode;
    /** At the end of the first month's title: the choice of list or calendar. */
    action?: ReactNode;
    /** Only favourites are shown: a run of months folded has none of them. */
    onlyStarred?: boolean;
}) {
    const locale = dateLocale();
    const firstDay = firstDayOf(locale);
    // The device's time zone as it is now: now ticks every minute and when
    // the page comes back into view, so a change of zone while the page is
    // open moves the days, and the dates' names, with it.
    const zone = `${Intl.DateTimeFormat().resolvedOptions().timeZone} ${new Date(now).getTimezoneOffset()}`;
    const f = useMemo(() => formats(locale), [locale, zone]);
    const days = useMemo(() => byDay(sessions), [sessions, zone]);
    // Laid out again when the month turns, not every minute.
    const thisMonth = monthOfDay(dayKey(now));
    const blocks = useMemo(() => {
        const used = new Set([...days.keys()].map(monthOfDay));
        return blocksOf(monthsOf(sessions.map(s => s.start), now), mo => used.has(monthKey(mo)), now);
    }, [days, sessions, thisMonth]);
    // The weekdays' initials, from the first day of the week: 7 January
    // 2024 was a Sunday, and each day after it the next.
    const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => f.weekday.format(dateOf(2024, 0, 7 + ((firstDay + i) % 7)))), [f, firstDay]);
    // The day whose sessions are laid out under its month, if any. Turning
    // Favourites on or off closes it, and so does its having one session or
    // none left; it doesn't open again by itself.
    const [open, setOpen] = useState<string | null>(null);
    const [filter, setFilter] = useState(onlyStarred);
    if (filter !== onlyStarred) {
        setFilter(onlyStarred);
        setOpen(null);
    } else if (open && (days.get(open)?.length ?? 0) < 2) setOpen(null);
    // The rows a day lays out, named for its button (aria-controls).
    const panel = useId();
    const today = dayKey(now);
    const glide = useGlide();

    return (
        <div ref={glide.frame} className="relative isolate">
            {blocks.map((b, n) => {
                if ('gap' in b)
                    return (
                        <p key={`gap:${monthKey(b.gap[0])}`} className={FOLD}>
                            {tr('{0}: {1}', { 0: runTitle(b.gap, f), 1: onlyStarred ? tr('No favourites') : tr('Nothing logged') })}
                        </p>
                    );
                const mo = b.month;
                const key = monthKey(mo);
                const opened = open?.startsWith(key + '-') ? days.get(open) : undefined;
                return (
                    <section key={key}>
                        <div className={TITLE_ROW}>
                            <h2 className="group-heading">{monthTitle(mo, f)}</h2>
                            {n === 0 && action}
                        </div>
                        <div aria-hidden className={WEEKDAYS}>
                            {weekdays.map((w, i) => (
                                <span key={i}>{w}</span>
                            ))}
                        </div>
                        <div className={WEEKS}>
                            {weeksOf(mo, firstDay)
                                .flat()
                                .map((d, i) => {
                                    if (d === null) return <span key={`_${i}`} aria-hidden />;
                                    const k = `${key}-${String(d).padStart(2, '0')}`;
                                    const list = days.get(k);
                                    // Its name for a screen reader: with its year, and on today, "Today".
                                    const date = f.day.format(dateOf(mo.y, mo.m, d));
                                    const name = k === today ? tr('{0}, {1}', { 0: tr('Today'), 1: date }) : date;
                                    const number = (
                                        <span
                                            aria-hidden
                                            className={`text-sm leading-none tabular-nums ${
                                                k === today
                                                    ? 'font-semibold text-[var(--accent-ink)]'
                                                    : list
                                                      ? 'font-medium text-[var(--text)]'
                                                      : 'text-[var(--text-muted)]'
                                            }`}
                                        >
                                            {d}
                                        </span>
                                    );
                                    if (!list)
                                        return (
                                            <span key={k} aria-hidden={k !== today || undefined} className={CELL}>
                                                {/* Today is read out, even with nothing in it. */}
                                                {k === today && <span className="sr-only">{name}</span>}
                                                {number}
                                                <Band />
                                            </span>
                                        );
                                    // The day's discs, overlapped, every session's colours in the order
                                    // they began; pointed at, they spread apart (DayDiscs).
                                    const marks = (
                                        <Band>
                                            <DayDiscs colors={list.flatMap(colors)} />
                                        </Band>
                                    );
                                    const label = tr('{0}: {1}', {
                                        0: name,
                                        1: tr('{0}, {1}', {
                                            0: list.length === 1 ? tr('1 session') : tr('{0} sessions', { 0: list.length }),
                                            1: list.map(names).join(tr(', ')),
                                        }),
                                    });
                                    if (list.length === 1)
                                        return (
                                            <Link key={k} to={{ page: 'journal', session: list[0].id }} aria-label={label} data-day={k} className={PRESSABLE} {...glide.on(k)}>
                                                {number}
                                                {marks}
                                            </Link>
                                        );
                                    return (
                                        <button
                                            key={k}
                                            type="button"
                                            data-day={k}
                                            aria-label={label}
                                            aria-expanded={open === k}
                                            aria-controls={open === k ? panel + k : undefined}
                                            {...glide.on(k)}
                                            onClick={() => {
                                                setOpen(o => (o === k ? null : k));
                                            }}
                                            className={`${PRESSABLE} ${open === k ? 'bg-[var(--surface-hover)]' : ''}`}
                                        >
                                            {number}
                                            {marks}
                                        </button>
                                    );
                                })}
                        </div>
                        {/* The open day's sessions, each row naming its day as in the list. */}
                        {opened && opened.length > 1 && (
                            <div id={panel + open} className="settings-section pb-4">
                                {opened.map(s => (
                                    <Fragment key={s.id}>{row(s)}</Fragment>
                                ))}
                            </div>
                        )}
                    </section>
                );
            })}
            {glide.at && (
                <Glide
                    at={glide.at}
                    gliding={glide.gliding}
                    leaving={glide.leaving}
                    rows={(days.get(glide.at.k) ?? []).flatMap(s => parts(s).map((p, i) => ({ ...p, time: i === 0 ? f.clock.format(new Date(s.start)) : '' })))}
                />
            )}
        </div>
    );
}

/* ── the hover fill ────────────────────────────────────────────────────────
   With a mouse, a day with sessions is filled while it is pointed at, as
   other rows are. The fill is one block behind the days: it fades in on the
   first day, glides from day to day on a spring's curve while the pointer
   moves along the month (motion.css, .cal-glide), and fades out once the
   pointer has left the days. */

/** How long the pointer may be off the days before the fill goes. */
const GLIDE_LINGER = 80;
/** The fade out's length (motion.css). */
const GLIDE_OUT = 140;

/** Where the fill is, and which way its names hang: from the middle of the
 *  day, or from its edge on the first and last days of the week. */
type GlideAt = { k: string; x: number; y: number; w: number; h: number; align: 'start' | 'center' | 'end' };

function useGlide() {
    const frame = useRef<HTMLDivElement>(null);
    const [at, setAt] = useState<GlideAt | null>(null);
    const [leaving, setLeaving] = useState(false);
    // Moving from one day to the next glides; the first day doesn't.
    const [gliding, setGliding] = useState(false);
    const timer = useRef<number>(0);
    const shown = useRef(false);
    useEffect(() => () => clearTimeout(timer.current), []);

    const place = (k: string, cell: HTMLElement): GlideAt | null => {
        const box = frame.current?.getBoundingClientRect();
        if (!box) return null;
        const r = cell.getBoundingClientRect();
        const x = r.left - box.left;
        const align = x < r.width / 2 ? 'start' : x + r.width > box.width - r.width / 2 ? 'end' : 'center';
        return { k, x, y: r.top - box.top, w: r.width, h: r.height, align };
    };
    const hide = (now = false) => {
        clearTimeout(timer.current);
        if (!shown.current) return;
        const out = () => {
            shown.current = false;
            setLeaving(true);
            timer.current = window.setTimeout(() => {
                setAt(null);
                setLeaving(false);
                setGliding(false);
            }, GLIDE_OUT);
        };
        if (now) out();
        else timer.current = window.setTimeout(out, GLIDE_LINGER);
    };
    const on = (k: string) => ({
        onPointerEnter: (e: PointerEvent<HTMLElement>) => {
            if (e.pointerType !== 'mouse') return;
            clearTimeout(timer.current);
            // Still on screen (or fading out): glide from where it is.
            setGliding(shown.current || leaving);
            shown.current = true;
            setLeaving(false);
            setAt(place(k, e.currentTarget));
        },
        onPointerLeave: (e: PointerEvent<HTMLElement>) => {
            if (e.pointerType === 'mouse') hide();
        },
    });
    return { frame, at, leaving, gliding, on, hide };
}

/** A name's row under the day, and how many show before "+n". */
const ROW = 24;
const ROWS = 6;
const SHELF_PAD = 6;

type GlideRow = { name: string; color: string; time: string };

function Glide({ at, gliding, leaving, rows }: { at: GlideAt; gliding: boolean; leaving: boolean; rows: GlideRow[] }) {
    const shown = rows.slice(0, ROWS);
    const more = rows.length - shown.length;
    const shelf = (shown.length + (more > 0 ? 1 : 0)) * ROW + SHELF_PAD * 2;
    // Too narrow a day for the times beside the names: the names alone.
    const times = at.w >= 116;
    const layer = (z: string, inner: ReactNode) => (
        <span
            aria-hidden
            className={`cal-glide pointer-events-none absolute top-0 left-0 ${z}`}
            data-gliding={gliding || undefined}
            data-leaving={leaving || undefined}
            style={{ width: at.w, height: at.h, transform: `translate(${at.x}px, ${at.y}px)` }}
        >
            {inner}
        </span>
    );
    return (
        <>
            {/* Behind the day: the fill, its foot squared off where the
                shelf hangs from it. */}
            {layer('-z-10', <span className="cal-glide-top absolute inset-0 bg-[var(--surface-hover)]" />)}
            {/* Over the days below: the same fill, carried on down as a shelf
                that unfolds once the day's discs have spread, with a row for
                each of them: its colour, its name and when its session
                began. Its height follows the day it is on. */}
            {layer(
                'z-20',
                <span className="cal-glide-shelf absolute top-full right-0 left-0 overflow-hidden bg-[var(--surface-hover)]" style={{ height: shelf }}>
                    <span key={at.k} className="block" style={{ padding: `${SHELF_PAD}px 0.625rem` }}>
                        {shown.map((r, i) => (
                            <span key={i} className="cal-glide-row flex items-center gap-2 text-xs text-[var(--text)]" style={{ height: ROW, '--i': i } as CSSProperties}>
                                <span className="size-2 shrink-0 rounded-full" style={{ background: r.color }} />
                                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                                {times && r.time && <span className="shrink-0 tabular-nums text-[var(--text-muted)]">{r.time}</span>}
                            </span>
                        ))}
                        {more > 0 && (
                            <span className="cal-glide-row flex items-center ps-4 text-xs text-[var(--text-muted)]" style={{ height: ROW, '--i': shown.length } as CSSProperties}>
                                +{more}
                            </span>
                        )}
                    </span>
                </span>,
            )}
        </>
    );
}

/* ── the day's discs ───────────────────────────────────────────────────────
   Under a day, a disc for each thing taken in each session begun on it,
   tucked well under one another so a busy day still fits its column. When
   the day is pointed at they spread apart on --ease-spring, each a little
   after the one before it from the middle out, so every colour shows
   (motion.css, .day-disc); past DISCS the rest are counted. */

const DISCS = 6;
const DISC = 9;
const REST = 4.5;
const SPREAD = 12;

function DayDiscs({ colors }: { colors: string[] }) {
    const ring = useMarkStyle() === 'ring';
    const shown = colors.slice(0, DISCS);
    const more = colors.length - shown.length;
    const n = shown.length + (more > 0 ? 1 : 0);
    const mid = (n - 1) / 2;
    const at = (i: number) => ({ '--rest': `${(i - mid) * REST}px`, '--spread': `${(i - mid) * SPREAD}px`, '--wait': `${Math.abs(i - mid) * 25}ms` }) as CSSProperties;
    return (
        <span className="relative block h-full" style={{ width: DISC + (n - 1) * REST }}>
            {shown.map((c, i) => (
                <span
                    key={i}
                    className="day-disc absolute top-1/2 left-1/2 rounded-full"
                    style={{
                        ...at(i),
                        width: DISC,
                        height: DISC,
                        margin: -DISC / 2,
                        zIndex: i,
                        background: ring ? 'var(--bg)' : c,
                        border: ring ? `1.75px solid ${c}` : undefined,
                        boxShadow: '0 0 0 1.5px var(--bg)',
                    }}
                />
            ))}
            {more > 0 && (
                <span className="day-disc absolute top-1/2 left-1/2 -mt-[0.3125rem] text-[0.625rem] leading-none font-medium text-[var(--text-muted)]" style={{ ...at(n - 1), marginLeft: -2 }}>
                    +{more > 9 ? '9' : more}
                </span>
            )}
        </span>
    );
}
