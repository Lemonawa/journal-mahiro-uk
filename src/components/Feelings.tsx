import { useRef, useState } from 'react';
import { RATINGS, feelsOf, useFeels, type Feeling, type Session } from '../lib/journal';
import { dateLocale, tr } from '../lib/i18n';
import LevelRail from './LevelRail';
import { Plus } from './icons';

/* How it felt along the way: a mark on Shulgin's scale, a few words, or
   both, written down at the moment and drawn on the session's chart where
   it was felt, so what was felt reads against what the doses were doing.
   The scale is the one the session's own rating uses. (That feelings belong
   beside the curve is an idea owed to Valence; the way of writing them here
   is the journal's own.) */

const muted = 'text-[var(--text-muted)]';
const on = 'text-[var(--text)]';

const clock = (t: number) => new Date(t).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });
/** "2025-11-25T21:40", local time, as datetime-local reads and writes it. */
function toLocalInput(t: number) {
    const d = new Date(t);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** A session's feelings, oldest first. */
export function useSessionFeels(s: Session | undefined, sessions: Session[]): Feeling[] {
    const { feels } = useFeels();
    return s ? feelsOf(s, sessions, feels) : [];
}

/* The scale as an instrument, the way the dose ruler is one: a press on the
   rail sets the mark there, a drag carries it, and a press on the mark it
   already shows takes it off again. Six equal stretches, one for each mark. */
const LEVELS = RATINGS.length;
function MarkRail({ value, onChange }: { value: string | undefined; onChange: (r: string | undefined) => void }) {
    const at = value ? (RATINGS as readonly string[]).indexOf(value) : -1;
    const press = useRef<{ id: number; from: number; moved: boolean } | null>(null);
    const levelAt = (el: HTMLElement, clientX: number) => {
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (clientX - r.left - 1) / Math.max(1, r.width - 2)));
        return Math.min(LEVELS - 1, Math.floor(p * LEVELS));
    };
    const set = (i: number) => onChange(RATINGS[Math.min(LEVELS - 1, Math.max(0, i))]);
    return (
        <div
            role="slider"
            tabIndex={0}
            aria-label={tr('Shulgin rating')}
            aria-valuemin={0}
            aria-valuemax={LEVELS - 1}
            aria-valuenow={Math.max(0, at)}
            aria-valuetext={value ?? tr('Not marked')}
            className="relative cursor-grab select-none rounded-[var(--radius-sm)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            style={{ touchAction: 'pan-y' }}
            onKeyDown={e => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set(at + 1);
                else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(at < 0 ? 0 : at - 1);
                else if (e.key === 'Backspace' || e.key === 'Delete') onChange(undefined);
                else return;
                e.preventDefault();
            }}
            onPointerDown={e => {
                if (e.button !== 0) return;
                try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                    /* a pointer the browser has already let go of */
                }
                const i = levelAt(e.currentTarget, e.clientX);
                press.current = { id: e.pointerId, from: at, moved: i !== at };
                set(i);
            }}
            onPointerMove={e => {
                const p = press.current;
                if (p?.id !== e.pointerId) return;
                const i = levelAt(e.currentTarget, e.clientX);
                if (i !== p.from) p.moved = true;
                set(i);
            }}
            onPointerUp={e => {
                const p = press.current;
                press.current = null;
                // Pressed where the mark already was, and let go there: off it comes.
                if (p?.id === e.pointerId && !p.moved) onChange(undefined);
            }}
            onPointerCancel={() => (press.current = null)}
        >
            <LevelRail
                domain={[1, 10 ** LEVELS]}
                value={at < 0 ? 1 : 10 ** (at + 0.5)}
                band={at < 0 ? { low: 1, high: 1 } : { low: 10 ** at, high: 10 ** (at + 1) }}
                marks={['', '']}
                label={value}
                tone={at < 0 ? 'text-[var(--border-strong)]' : 'text-[var(--accent-ink)]'}
            />
            {/* Each stretch's mark under its middle, where the rail leaves room for its own numbers. */}
            <div dir="ltr" className="pointer-events-none absolute inset-x-0 bottom-0 flex" aria-hidden="true">
                {RATINGS.map(r => (
                    <span key={r} className={`flex-1 text-center text-xs leading-none tabular-nums ${r === value ? 'font-semibold text-[var(--accent-ink)]' : muted}`}>
                        {r}
                    </span>
                ))}
            </div>
        </div>
    );
}

export function Feelings({ s, sessions, live }: { s: Session; sessions: Session[]; live: boolean }) {
    const { feels, add, remove } = useFeels();
    const mine = feelsOf(s, sessions, feels);
    // On one session's page a feeling is noted as it's felt (`live`;
    // pages/Journal.tsx says which), and the rail is there to be touched. On any
    // other, over or not, it's filled in afterwards, on asking, with its time.
    const [open, setOpen] = useState(false);
    const [rating, setRating] = useState<string>();
    const [note, setNote] = useState('');
    const [time, setTime] = useState(() => s.end);
    // The line pressed, which then offers to be deleted.
    const [picked, setPicked] = useState<string>();
    const ready = !!rating || !!note.trim();
    const save = () => {
        const words = note.trim();
        if (!rating && !words) return;
        add({ time: live ? Date.now() : time, ...(rating ? { rating } : {}), ...(words ? { note: words } : {}) });
        setRating(undefined);
        setNote('');
        setOpen(false);
    };
    const writing = live || open;
    // Nothing can have been felt yet along one that hasn't begun.
    if (!live && !mine.length && s.start > Date.now()) return null;
    return (
        <section className="mt-8">
            <h2 className="group-heading mb-2">{tr('Along the way')}</h2>
            {writing && (
                <div className={live ? '' : 'm-appear'}>
                    <MarkRail value={rating} onChange={setRating} />
                    <div className="mt-3 flex items-end gap-3">
                        <input
                            className={`input-base min-w-0 flex-1 ${note ? 'is-inked' : ''}`}
                            placeholder={tr('A few words')}
                            aria-label={tr('A few words')}
                            value={note}
                            onChange={e => setNote(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && save()}
                        />
                        <button
                            type="button"
                            className={`tap-target shrink-0 px-1 text-sm font-medium ${ready ? 'text-[var(--accent-ink)]' : `${muted} opacity-60`}`}
                            disabled={!ready}
                            onClick={save}
                        >
                            {tr('Note it')}
                        </button>
                    </div>
                    {!live && (
                        <input
                            type="datetime-local"
                            className="input-base mt-3 w-auto text-sm tabular-nums is-inked"
                            aria-label={tr('When')}
                            value={toLocalInput(time)}
                            onChange={e => {
                                const t = new Date(e.target.value).getTime();
                                if (Number.isFinite(t)) setTime(t);
                            }}
                        />
                    )}
                </div>
            )}
            {mine.length > 0 && (
                <ul className={writing ? 'mt-4' : ''}>
                    {mine.map(f => (
                        <li key={f.id} className="flex items-baseline gap-3">
                            <button
                                type="button"
                                className="flex min-w-0 flex-1 items-baseline gap-3 py-1.5 text-start"
                                aria-expanded={picked === f.id}
                                onClick={() => setPicked(picked === f.id ? undefined : f.id)}
                            >
                                <span className={`w-11 shrink-0 text-xs tabular-nums ${muted}`}>{clock(f.time)}</span>
                                <span className="w-10 shrink-0 text-sm font-semibold tabular-nums text-[var(--accent-ink)]">{f.rating}</span>
                                <span className={`min-w-0 flex-1 break-words text-sm ${on}`}>{f.note}</span>
                            </button>
                            {picked === f.id && (
                                <button type="button" className="shrink-0 text-sm font-medium text-[var(--danger)]" onClick={() => remove(f.id)}>
                                    {tr('Delete')}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {!writing && (
                <button
                    type="button"
                    className="mt-1 inline-flex h-8 items-center gap-1 px-2.5 -ms-2.5 text-sm font-medium rounded-full text-[var(--accent-ink)] hover:bg-[var(--accent-subtle)]"
                    onClick={() => setOpen(true)}
                >
                    <Plus size={16} />
                    {tr('Add feeling')}
                </button>
            )}
        </section>
    );
}
