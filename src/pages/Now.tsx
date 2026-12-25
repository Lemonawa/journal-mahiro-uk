import { Roll } from '../components/RollText';
import { useEffect, useMemo, useState } from 'react';
import { AlcoholLine } from '../components/AlcoholLine';
import { ParacetamolLine } from '../components/JournalNotes';
import { Link } from '../components/Link';
import { Molecule } from '../components/Molecule';
import PageHeader, { PAGE_COLUMN } from '../components/PageHeader';
import { SessionChart, stackPhaseAt } from '../components/SessionChart';
import { ShareNight, CheckIn } from '../components/ShareNight';
import { Waiting } from '../components/Waiting';
import { loadCombos, type ComboMatrix, type IndexEntry } from '../lib/data';
import type { Going } from '../lib/advice';
import { stackEnd, stackLatest, stacks } from '../lib/curve';
import { tr } from '../lib/i18n';
import { colorOf, logFrom, sessionsOf, useJournal } from '../lib/journal';
import { RANK } from '../lib/mix';
import { useFeature } from '../lib/features';
import { go } from '../lib/router';
import { clockBy } from '../lib/time';
import { Interactions, ago, clock, pairsOf, since, sessionOver, useGoing, useNow } from './Journal';

/* The night that's going on, on one screen, for someone who isn't at their
   sharpest: the time, where each thing taken is on its course and about
   when it's over, what's still active from a session before it too, and two
   large buttons. The journal's own page says the
   same in smaller type between other things.

   "I don't feel right" asks first whether it's an emergency, with the
   emergency page's own signs. If it isn't, it says what FRANK says to do
   for someone panicking or hallucinating, turned to the reader, and keeps
   a slow breath going on screen. */

const muted = 'text-[var(--text-muted)]';
const big = 'w-full min-h-14 rounded-[var(--radius-lg)] px-5 text-base font-semibold';
const FRANK = 'https://www.talktofrank.com/get-help/what-to-do-in-an-emergency';

/** Keeps the screen on while this page shows, where the browser can. */
function useScreenOn(on: boolean) {
    useEffect(() => {
        if (!on) return;
        type Lock = { release(): Promise<void> };
        const wake = (navigator as Navigator & { wakeLock?: { request(kind: 'screen'): Promise<Lock> } }).wakeLock;
        if (!wake) return;
        let lock: Lock | null = null;
        let gone = false;
        const take = () => {
            if (document.visibilityState !== 'visible') return;
            wake.request('screen')
                .then(l => {
                    if (gone) void l.release();
                    else lock = l;
                })
                .catch(() => {});
        };
        take();
        document.addEventListener('visibilitychange', take);
        return () => {
            gone = true;
            document.removeEventListener('visibilitychange', take);
            void lock?.release().catch(() => {});
        };
    }, [on]);
}

/** A slow breath to follow: in for four seconds, out for six. */
function Breath() {
    const [inward, setInward] = useState(true);
    useEffect(() => {
        const t = window.setTimeout(() => setInward(i => !i), inward ? 4000 : 6000);
        return () => window.clearTimeout(t);
    }, [inward]);
    return (
        <div className="flex flex-col items-center py-6" aria-live="off">
            <div className="grid size-40 place-items-center">
                <div className="breath-ring size-40 rounded-full border-2 border-[var(--accent)]" data-in={inward} />
            </div>
            <p className="mt-4 text-lg text-[var(--text)]">{inward ? tr('Breathe in') : tr('Breathe out')}</p>
        </div>
    );
}

function NotRight({ ends }: { ends: { label: string; words: string }[] }) {
    return (
        <section className="mt-6 space-y-5 text-base leading-7 text-[var(--text)]" aria-label={tr('I don’t feel right')}>
            <div>
                <p className="font-semibold text-[var(--danger)]">{tr('Call an ambulance now if you, or someone with you:')}</p>
                <ul className="list-disc ps-5 mt-2 space-y-1.5">
                    <li>{tr('can’t be woken')}</li>
                    <li>{tr('is struggling to breathe, breathing very slowly, or not breathing')}</li>
                    <li>{tr('has blue or grey lips or fingertips')}</li>
                    <li>{tr('is having a seizure')}</li>
                    <li>{tr('is very hot and confused, or hot with dry skin')}</li>
                </ul>
                <Link to={{ page: 'emergency' }} className={`${big} mt-4 flex items-center justify-center bg-[var(--danger-fill)] text-[var(--on-danger)] no-underline`}>
                    {tr('In an emergency')}
                </Link>
            </div>
            <div>
                <p className="font-semibold">{tr('If it’s fear, and none of those:')}</p>
                <ul className="list-disc ps-5 mt-2 space-y-1.5">
                    <li>{tr('Go somewhere quiet and calm.')}</li>
                    <li>{tr('Keep away from bright lights and loud noise.')}</li>
                    <li>{tr('Breathe slowly and deeply.')}</li>
                    <li>{tr('Ask someone to stay with you until you feel better.')}</li>
                </ul>
                {ends.map(e => (
                    <p key={e.label} className="mt-3">
                        {e.words}
                    </p>
                ))}
                <Breath />
                <p className={`text-sm ${muted}`}>
                    <a href={FRANK} target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px]" lang="en">
                        FRANK: What to do in an emergency
                    </a>
                    {tr('. To talk to someone now: ')}
                    <a href="https://tripsit.me/webchat" target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px]">
                        tripsit.me/webchat
                    </a>
                    {tr(' (in English).')}
                </p>
            </div>
        </section>
    );
}

/** Splits what's active on Now into the newest session (only while it is still
 *  going on, whole) and what remains active from earlier sessions. Something
 *  taken again in the newest session counts with it. */
export function splitNow<T extends { ds: { id: string }[] }>(going: Going[], courses: T[]): { main?: Going; current: T[]; earlier: T[] } {
    const main = going[0]?.whole ? going[0] : undefined;
    if (!main) return { current: [], earlier: courses };
    const ids = new Set(main.doses.map(i => i.id));
    const inMain = (d: T) => d.ds.some(x => ids.has(x.id));
    return { main, current: courses.filter(inMain), earlier: courses.filter(d => !inMain(d)) };
}

export function Now({ index, byId }: { index: IndexEntry[] | null; byId: Map<string, IndexEntry> }) {
    const { data } = useJournal();
    const now = useNow();
    const [matrix, setMatrix] = useState<ComboMatrix>();
    const [help, setHelp] = useState(false);
    useEffect(() => {
        document.title = tr('Now');
        loadCombos()
            .then(setMatrix)
            .catch(() => {});
    }, []);

    const sessions = useMemo(() => sessionsOf(data.ingestions), [data.ingestions]);
    const { going, live, details, doses, charted, waiting } = useGoing(sessions, byId, index, now, s => colorOf(data, s));
    // Turned off in Settings: the journal's own page is where the night is.
    const wanted = useFeature('now');
    useEffect(() => {
        if (!wanted) go({ page: 'journal' }, { replace: true });
    }, [wanted]);
    useScreenOn(!!live && wanted);
    if (!wanted) return null;

    // Each thing taken, all its doses together, says where it is.
    const courses = stacks(doses).map(ds => ({ ...ds[ds.length - 1], ds, end: stackEnd(ds), latest: stackLatest(ds) }));
    // Water, glucose and sugar aren't things that wear off like a drug does, and a half-life says
    // when a level is gone, days on, not when a feeling is: they aren't named here.
    const ends = courses
        .filter(d => d.latest != null && now < d.latest && d.wording !== 'absorb' && d.wording !== 'sugar' && !d.course?.fromHalfLife)
        .map(d => ({
            label: d.label ?? '',
            words:
                now < d.end!
                    ? tr('It will pass. {0} usually wears off around {1}.', { 0: d.label ?? '', 1: clockBy(d.end!, now) })
                    : tr('It will pass. {0} can last until around {1}.', { 0: d.label ?? '', 1: clockBy(d.latest!, now) }),
        }));
    const { main, current, earlier } = splitNow(going, courses);
    // What's shared is the newest session that has begun (lib/watch.ts), as on
    // a session's own page: with that one over, there's nothing to offer beside
    // an older one, but there is for one about to begin.
    const begun = sessions.find(s => s.start <= Date.now());
    const listed = !!begun && going.some(g => g.session.id === begun.id);
    const planned = !!main && main.session.start > Date.now();
    const other = !!begun && !listed && (!planned || !sessionOver(begun, details, now));
    const shared = listed ? begun : going[0]?.session;
    const t = new Date(now);
    const time = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;

    const row = (d: (typeof courses)[number], taken = false) => {
        const { end, latest } = d;
        const phase = stackPhaseAt(d.ds, now).replace(/^./, c => c.toUpperCase());
        // Its structure beside its name, as everywhere a substance is shown.
        const e = byId.get(live?.ingestions.find(i => i.id === d.id)?.substance ?? '');
        return (
            <li key={d.id} className="flex items-start gap-3">
                {e && (
                    <span className="mt-1 shrink-0">
                        <Molecule id={e.id} form={e.form} size="sm" />
                    </span>
                )}
                <div className="min-w-0">
                    <p className="text-xl font-semibold leading-7 [overflow-wrap:anywhere]" style={{ color: d.color }}>
                        {d.label}
                    </p>
                    {waiting && end == null ? (
                        <Waiting className="h-7" />
                    ) : (
                        <p className="text-lg leading-7 text-[var(--text)]">
                            {end == null || latest == null
                                ? tr('No data on how long it lasts.')
                                : now >= latest
                                  ? tr('Over.')
                                  : d.course?.fromHalfLife
                                    ? // A half-life says when the body is rid of it, not when it stops working.
                                      phase
                                    : now >= end
                                      ? tr('{0} until {1}', { 0: phase, 1: clockBy(latest, now) })
                                      : tr('{0}, over around {1}', { 0: phase, 1: clockBy(end, now) })}
                        </p>
                    )}
                    {taken && <p className={`text-sm ${muted}`}>{tr('Taken {0}', { 0: ago(d.time, now) })}</p>}
                </div>
            </li>
        );
    };

    return (
        <div className="md:pb-32">
            <PageHeader backTo title={tr('Now')} />
            <div className={`${PAGE_COLUMN} mt-2 pb-12`}>
                <p className="font-display font-light text-[4.5rem] leading-none tracking-[-0.04em] tabular-nums text-[var(--text)]" aria-label={tr('The time is {0}', { 0: time })}>
                    <Roll text={time} />
                </p>

                {!live ? (
                    <>
                        {/* Not said before the times are in: something that lasts a day may still be going on. */}
                        {waiting ? (
                            <Waiting className="mt-4 h-6" />
                        ) : (
                            <p className={`mt-4 text-base ${muted}`}>{tr('No active session.')}</p>
                        )}
                        <button type="button" className={`${big} mt-6 bg-[var(--accent)] text-[var(--on-accent,white)]`} onClick={() => logFrom({ time: Date.now() })}>
                            {tr('Log a dose')}
                        </button>
                    </>
                ) : (
                    <>
                        {main && (
                            <p className={`mt-2 text-base ${muted}`}>{tr('Started {0}, {1} in', { 0: clock(main.session.start), 1: since(main.session.start, now) })}</p>
                        )}

                        <CheckIn />

                        {current.length > 0 && <ul className="mt-6 space-y-4">{current.map(d => row(d))}</ul>}
                        {earlier.length > 0 && (
                            <>
                                <h2 className={`group-heading ${current.length > 0 ? 'mt-7' : 'mt-6'} mb-2`}>{tr('From an earlier session')}</h2>
                                <ul className="space-y-4">{earlier.map(d => row(d, true))}</ul>
                            </>
                        )}

                        <div className="mt-6">
                            {charted.length > 0 && <SessionChart doses={charted} now={now} />}
                            <AlcoholLine s={live} now={now} />
                            <ParacetamolLine doses={live.ingestions} now={now} />
                        </div>
                        <div className="mt-3">
                            <Interactions across={going.length > 1 || !main} pairs={pairsOf(live, byId, details, matrix).filter(p => RANK[p.verdict] >= RANK.Caution)} />
                        </div>

                        <div className="mt-8 flex flex-col gap-3">
                            <button type="button" className={`${big} bg-[var(--accent)] text-[var(--on-accent,white)]`} onClick={() => logFrom({ time: Date.now() })}>
                                {tr('Log a dose')}
                            </button>
                            <button
                                type="button"
                                className={`${big} border-(length:--hairline) border-[var(--border-strong)] text-[var(--text)] hover:bg-[var(--surface-hover)]`}
                                aria-expanded={help}
                                onClick={() => setHelp(h => !h)}
                            >
                                {tr('I don’t feel right')}
                            </button>
                        </div>
                        {help && <NotRight ends={ends} />}

                        <ShareNight byId={byId} session={shared.id} other={other} />

                        <p className={`mt-8 text-xs ${muted}`}>{tr('Times are estimates based on typical durations and may differ for you. If your browser allows it, the screen stays on while this page is open.')}</p>
                    </>
                )}
            </div>
        </div>
    );
}
