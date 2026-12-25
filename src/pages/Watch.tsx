import { Roll } from '../components/RollText';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '../components/Link';
import PageHeader, { PAGE_COLUMN } from '../components/PageHeader';
import { SessionChart, untimed, whereEach, whereLine, whereSummary, type ChartDose } from '../components/SessionChart';
import { SOMEONE_KG } from '../lib/advice';
import { alcoholGrams } from '../lib/alcohol';
import { doseText, loadCombos, nameOf, type ComboMatrix, type IndexEntry } from '../lib/data';
import { dateLocale, roaName, tr } from '../lib/i18n';
import { PALETTE, type Ingestion, type Session } from '../lib/journal';
import { RANK } from '../lib/mix';
import { formatWeight, useWeight } from '../lib/store';
import { formatMinutes } from '../lib/time';
import { WatchError, dueAt, fetchWatch, type Watched } from '../lib/watch';
import { Interactions, chartDoses, clock, pairsOf, useTimes } from './Journal';

/* Someone else's night, shared with a link (lib/watch.ts): what they've
   logged and where it is on its course, how long since their device last
   spoke, and whether they answered their check-in. The key that opens it
   is in the address after the #, and is read here on the device. This
   page writes nothing and keeps nothing. */

const muted = 'text-[var(--text-muted)]';
const POLL = 30_000;
/** Their device sends every two minutes while its page is open. Past this,
 *  it has gone quiet. */
const QUIET = 6 * 60_000;

function when(t: number, now: number) {
    const d = new Date(t);
    const today = new Date(now);
    if (d.toDateString() === today.toDateString()) return clock(t);
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return `${tr('Yesterday')} ${clock(t)}`;
    return `${d.toLocaleDateString(dateLocale(), { weekday: 'short' })} ${clock(t)}`;
}

/** A short tone, for a missed check-in. */
function beep() {
    try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 660;
        gain.gain.setValueAtTime(0.4, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.85);
        window.setTimeout(() => void ctx.close(), 1200);
    } catch {
        /* no sound here */
    }
}

export function Watch({ id, index, byId }: { id: string; index: IndexEntry[] | null; byId: Map<string, IndexEntry> }) {
    // Read once: the key never changes, and the address keeps it.
    const key = useMemo(() => window.location.hash.replace(/^#/, ''), []);
    const [night, setNight] = useState<Watched | null>(null);
    // The unit this reader has their own weight in.
    const { unit } = useWeight();
    const [state, setState] = useState<'loading' | 'ok' | 'gone' | 'key' | 'offline'>('loading');
    const [now, setNow] = useState(Date.now());
    const [alerts, setAlerts] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted');
    const [matrix, setMatrix] = useState<ComboMatrix>();
    const told = useRef(0);

    useEffect(() => {
        document.title = tr('Session watch');
        loadCombos()
            .then(setMatrix)
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (!key) {
            setState('key');
            return;
        }
        let live = true;
        const load = () =>
            fetchWatch(id, key)
                .then(got => {
                    if (!live) return;
                    setNight(got.night);
                    setState('ok');
                })
                .catch(e => {
                    if (!live) return;
                    const code = e instanceof WatchError ? e.code : 'OFFLINE';
                    // What was read stays on screen when the connection drops.
                    setState(code === 'GONE' ? 'gone' : code === 'KEY' ? 'key' : 'offline');
                });
        void load();
        const poll = window.setInterval(load, POLL);
        const tick = window.setInterval(() => setNow(Date.now()), 15_000);
        return () => {
            live = false;
            window.clearInterval(poll);
            window.clearInterval(tick);
        };
    }, [id, key]);

    const doses = useMemo(() => (night?.doses ?? []).map(d => ({ ...d }) as Ingestion), [night]);
    const { details, waiting } = useTimes(doses, byId, index);
    const session: Session | null = doses.length ? { id: doses[0].id, start: doses[0].time, end: doses[doses.length - 1].time, ingestions: doses } : null;
    const colors = useMemo(() => {
        const m = new Map<string, string>();
        for (const d of doses) if (!m.has(d.substance)) m.set(d.substance, PALETTE[m.size % PALETTE.length]);
        return m;
    }, [doses]);
    const chart: ChartDose[] = session ? chartDoses(session, details, s => colors.get(s) ?? PALETTE[0], night?.weightKg ?? null) : [];
    const where = whereEach(chart, now);

    const due = night ? dueAt(night) : null;
    const missed = due != null && now > due;
    const quiet = night ? now - night.sent > QUIET : false;
    // Once for each check-in that's missed, while this page is open.
    useEffect(() => {
        if (!missed || due == null || told.current === due) return;
        told.current = due;
        beep();
        if (alerts)
            try {
                new Notification(tr('Missed check-in'), { body: tr('Last checked in at {0}.', { 0: clock(night!.checked) }), tag: 'watch-missed' });
            } catch {
                /* the page itself still says so */
            }
    }, [missed, due, alerts, night]);

    const who = night?.name;
    const title = who ? tr('Watching over {0}', { 0: who }) : tr('Session watch');
    const local = (substance: string, name: string) => (byId.get(substance) ? nameOf(byId.get(substance)!) : name);

    if (state === 'gone' || state === 'key' || (state !== 'ok' && !night))
        return (
            <div>
                <PageHeader title={tr('Session watch')} />
                <div className={`${PAGE_COLUMN} mt-3 pb-12 text-base leading-7`}>
                    <p className="font-semibold text-[var(--text)]">
                        {state === 'gone'
                            ? tr('This link has ended.')
                            : state === 'key'
                              ? tr('This link is incomplete.')
                              : state === 'offline'
                                ? tr('Couldn’t connect to the server.')
                                : tr('Opening…')}
                    </p>
                    <p className={`mt-1 text-sm ${muted}`}>
                        {state === 'gone'
                            ? tr('They stopped sharing, or the 12 hours are up. A phone call is the way to reach them now.')
                            : state === 'key'
                              ? tr('The part after the # is the key, and it’s missing. The full link is needed.')
                              : state === 'offline'
                                ? tr('No connection, or the server didn’t respond. This page retries every 30 seconds.')
                                : ''}
                    </p>
                    <p className="mt-6">
                        <Link to={{ page: 'emergency' }} className="font-semibold text-[var(--danger)] underline underline-offset-[3px]">
                            {tr('In an emergency')}
                        </Link>
                    </p>
                </div>
            </div>
        );
    if (!night) return null;

    const alarm = missed || quiet;
    return (
        <div className="md:pb-32">
            <PageHeader title={title} subtitle={tr('Shared until {0}', { 0: when(night.expires, now) })} />
            <div className={`${PAGE_COLUMN} mt-3 pb-12`}>
                {/* How they are: the check-in and their device, first, in a card
                    that turns red when either has gone quiet. */}
                <section
                    className={`rounded-[var(--radius-lg)] border-(length:--hairline) p-4 text-base leading-7 ${alarm ? 'border-[var(--danger)] bg-[color-mix(in_oklab,var(--danger)_8%,transparent)]' : 'border-[var(--border)]'}`}
                    aria-live="polite"
                >
                    {due != null && (
                        <p className={`text-lg font-semibold leading-snug ${missed ? 'text-[var(--danger)]' : 'text-[var(--text)]'}`}>
                            {missed
                                ? tr('Missed a check-in. Last checked in at {0}, {1} ago.', { 0: clock(night.checked), 1: formatMinutes(Math.max(1, Math.round((now - night.checked) / 60000))) })
                                : tr('Checked in at {0}. The next is due by {1}.', { 0: clock(night.checked), 1: clock(due) })}
                        </p>
                    )}
                    <p className={`${due != null ? 'mt-1 text-sm' : ''} ${quiet ? 'font-semibold text-[var(--warning)]' : muted}`}>
                        {quiet
                            ? tr('No updates from their device for {0}. The page may be closed, the screen off, or the signal lost.', { 0: formatMinutes(Math.round((now - night.sent) / 60000)) })
                            : tr('Last update from their device: {0}.', { 0: clock(night.sent) })}
                        {state === 'offline' && ` ${tr('This device has no connection now.')}`}
                    </p>
                    {alarm && <p className="mt-2">{tr('Call them, or go to them. If they can’t be woken or aren’t breathing normally, call an ambulance.')}</p>}
                    <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                        <Link to={{ page: 'emergency' }} className="font-semibold text-[var(--danger)] underline underline-offset-[3px]">
                            {tr('In an emergency')}
                        </Link>
                        {due != null && typeof Notification !== 'undefined' && !alerts && Notification.permission !== 'denied' && (
                            <button type="button" className="link-button text-sm" onClick={() => void Notification.requestPermission().then(p => setAlerts(p === 'granted'))}>
                                {tr('Missed check-in alerts')}
                            </button>
                        )}
                    </p>
                    {due != null && <p className={`mt-2 text-xs leading-5 ${muted}`}>{tr('While this page is open, it plays a sound when a check-in is missed.')}</p>}
                </section>

                {/* Where each dose is: what someone watching wants next. */}
                {chart.length > 0 && (
                    <section className="mt-8">
                        <h2 className="group-heading mb-2">{tr('Current phase')}</h2>
                        <SessionChart doses={chart} now={now} />
                        <div className="mt-2 space-y-1">
                            <p className={`text-sm font-medium text-[var(--text)] ${waiting ? 'wait-quiet' : ''}`}>{waiting ? tr('Loading…') : whereSummary(chart, now)}</p>
                            {where.map(w => (
                                <p key={w.d.id} className="flex items-center gap-2 text-sm text-[var(--text)]">
                                    <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: w.d.color }} aria-hidden />
                                    <span className={w.over ? muted : ''}>{whereLine(w, now)}</span>
                                </p>
                            ))}
                            {/* With nothing else going on, the line above has named them. */}
                            {!waiting && where.some(w => !w.over) && untimed(chart).map(d => (
                                <p key={d.id} className="flex items-center gap-2 text-sm text-[var(--text)]">
                                    <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden />
                                    <span>{tr('{0}: no data on duration', { 0: d.label ?? '' })}</span>
                                </p>
                            ))}
                            <p className={`pt-1 text-xs ${muted}`}>{tr('Times are estimates based on typical durations and may differ for them.')}</p>
                            {night?.weightKg == null && doses.some(d => alcoholGrams(d) != null) && (
                                <p className={`text-xs ${muted}`}>
                                    {tr('Alcohol is worked out for {0}, as their body weight isn’t shared. For someone lighter it can last longer.', { 0: formatWeight(SOMEONE_KG, unit) })}
                                </p>
                            )}
                        </div>
                    </section>
                )}

                <section className="mt-8">
                    <h2 className="group-heading mb-1">{tr('Doses taken')}</h2>
                    {doses.length ? (
                        <ul className="settings-section">
                            {[...doses].reverse().map(i => (
                                <li key={i.id} className="flex items-start gap-3 py-3">
                                    <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ background: colors.get(i.substance) }} aria-hidden />
                                    <span className="min-w-0 flex-1">
                                        <Link to={{ page: 'substance', id: i.substance }} className="block font-semibold leading-snug text-[var(--text)] no-underline [overflow-wrap:anywhere]">
                                            {local(i.substance, i.name)}
                                        </Link>
                                        <span className={`mt-0.5 block text-sm leading-snug [overflow-wrap:anywhere] ${muted}`}>
                                            {doseText(i)}, {roaName(i.route)}
                                        </span>
                                    </span>
                                    <Roll className={`shrink-0 whitespace-nowrap text-sm tabular-nums ${muted}`} text={when(i.time, now)} />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className={`text-sm ${muted}`}>{tr('Nothing logged in this session yet.')}</p>
                    )}
                </section>

                {/* What they chose to send about themselves, for paramedics. */}
                {(night.medicines.length > 0 || night.weightKg) && (
                    <section className="mt-8">
                        <h2 className="group-heading mb-1">{tr('About them')}</h2>
                        <div className="settings-section">
                            {night.weightKg && (
                                <div className="fact-row">
                                    <span>{tr('Body weight')}</span>
                                    <span className="tabular">{Number(night.weightKg.toFixed(1))} kg</span>
                                </div>
                            )}
                            {night.medicines.length > 0 && (
                                <div className="fact-row">
                                    <span>{tr('Takes every day')}</span>
                                    <span>{night.medicines.map(m => local(m.id, m.name)).join(tr(', '))}</span>
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {session && (
                    <section className="mt-6">
                        <Interactions pairs={pairsOf(session, byId, details, matrix).filter(p => RANK[p.verdict] >= RANK.Caution)} />
                    </section>
                )}

                <p className={`mt-10 text-xs ${muted}`}>
                    {tr('Decrypted on this device with the key in the link. The server that relays it can’t read it, and this page doesn’t store any of it.')}
                </p>
            </div>
        </div>
    );
}
