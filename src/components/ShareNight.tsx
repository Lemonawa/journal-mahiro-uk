import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { IndexEntry } from '../lib/data';
import { tr } from '../lib/i18n';
import { checkIn, dueAt, setCheckInEvery, setShareWhat, shareLink, startShare, stopShare, useShare, type Share, type ShareScope, type ShareWhat } from '../lib/watch';
import Segmented from './Segmented';
import Switch from './Switch';
import { useFeature } from '../lib/features';
import { toast } from '../lib/eggs';

/* On the Now screen: sharing tonight with someone trusted (lib/watch.ts),
   and answering their check-ins.

   Sharing is one tap: the link is made on this device, so the share sheet
   opens with it straight away (on a computer it's copied), and the copy
   follows it to the server. A check-in is asked for every 30 minutes to
   begin with; that, and stopping, are there once it's shared. */

const muted = 'text-[var(--text-muted)]';
const clock = (t: number) => {
    const d = new Date(t);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function useTick(ms: number) {
    const [, setN] = useState(0);
    useEffect(() => {
        const t = window.setInterval(() => setN(n => n + 1), ms);
        return () => window.clearInterval(t);
    }, [ms]);
}

/** While a night is shared with check-ins asked for: one large button that
 *  answers them, and when the next is due. Late, it says so. */
export function CheckIn() {
    const share = useShare();
    const wanted = useFeature('watch');
    useTick(20_000);
    const due = share && dueAt(share);
    if (!wanted || !share || due == null) return null;
    const late = Date.now() > due;
    return (
        <div className="mt-5">
            <button
                type="button"
                className={`w-full min-h-14 rounded-[var(--radius-lg)] px-5 text-base font-semibold ${late ? 'bg-[var(--danger-fill)] text-[var(--on-danger)]' : 'border-(length:--hairline) border-[var(--border-strong)] text-[var(--text)] hover:bg-[var(--surface-hover)]'}`}
                onClick={checkIn}
            >
                {tr('I’m okay')}
            </button>
            <p className={`mt-2 text-sm ${late ? 'text-[var(--danger)]' : muted}`} role="status">
                {late
                    ? tr('A check-in was due at {0}. The person watching sees it as missed until you tap.', { 0: clock(due) })
                    : tr('Checked in at {0}. The next is due by {1}.', { 0: clock(share.checked), 1: clock(due) })}
            </p>
        </div>
    );
}

const EVERY = [
    { id: '0', label: 'Off' },
    { id: '30', label: '30 min' },
    { id: '60', label: '1 h' },
] as const;

/** Hands the link over, called straight from the tap: the share sheet on a
 *  phone, else the link is copied. */
async function handOver(link: string) {
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ url: link });
            return;
        } catch (e) {
            if ((e as Error).name === 'AbortError') return;
        }
    }
    try {
        await navigator.clipboard.writeText(link);
        toast(tr('Link copied.'));
    } catch {
        /* the link is on the Now screen, to copy by hand */
    }
}

const SCOPES = [
    { id: 'session', label: 'This session' },
    { id: 'day', label: 'Last 24 hours' },
] as const;

/** Shares tonight, or hands the link over again if it's shared already. */
export function shareTonight(current: Share | null, what: ShareWhat & Pick<Share, 'session'> = { scope: 'session' }) {
    if (!current && !navigator.onLine) {
        toast(tr('Sharing needs an internet connection.'));
        return;
    }
    void handOver(shareLink(current ?? startShare({ hours: 12, every: 30, ...what })));
}

/** What the person watching sees: which doses, and whether the body weight
 *  and the medicines taken every day go with them. */
function ShareOptions({ value, onChange }: { value: ShareWhat; onChange: (v: ShareWhat) => void }) {
    const scope: ShareScope = value.scope ?? 'session';
    const row = 'flex items-center justify-between gap-3';
    return (
        <div className="mt-4 space-y-3">
            <div>
                <div className={row}>
                    <span className="text-sm text-[var(--text)]">{tr('Shared content')}</span>
                    <Segmented
                        aria-label={tr('Shared content')}
                        options={SCOPES.map(o => ({ id: o.id, label: tr(o.label) }))}
                        value={scope}
                        onChange={v => onChange({ ...value, scope: v as ShareScope })}
                    />
                </div>
                <p className={`mt-1.5 text-xs ${muted}`}>
                    {scope === 'session'
                        ? tr('Only the doses in the session going on now.')
                        : tr('Every dose from the last 24 hours, from other sessions too.')}
                </p>
            </div>
            <div className={row}>
                <label htmlFor="share-weight" className="text-sm text-[var(--text)]">{tr('Weight')}</label>
                <Switch id="share-weight" checked={!!value.withWeight} onChange={v => onChange({ ...value, withWeight: v })} />
            </div>
            <div className={row}>
                <label htmlFor="share-medicines" className="text-sm text-[var(--text)]">{tr('Daily medicines')}</label>
                <Switch id="share-medicines" checked={!!value.withMedicines} onChange={v => onChange({ ...value, withMedicines: v })} />
            </div>
            <p className={`text-xs ${muted}`}>{tr('Either can help paramedics if something goes wrong.')}</p>
        </div>
    );
}

/** `session`: the one whose page this is. `other`: it isn't the one that's
 *  shared, being an older one still going on beside a newer, or one logged for
 *  later. Nothing is offered or handed over there, but a share under way can
 *  be stopped, or its check-ins changed. */
export function ShareNight({ session, other = false }: { byId: Map<string, IndexEntry>; session: string; other?: boolean }) {
    const share = useShare();
    const wanted = useFeature('watch');
    const [what, setWhat] = useState<ShareWhat>({ scope: 'session', withWeight: false, withMedicines: false });
    useTick(60_000);

    if (!wanted || (other && !share)) return null;
    if (!share)
        return (
            <section className="mt-10" aria-labelledby="share-night">
                <h2 id="share-night" className="group-heading mb-1">
                    {tr('Request a watcher')}
                </h2>
                <p className={`text-sm ${muted}`}>
                    {tr('A link for someone you trust. They’ll see what you log in this session, how far along each dose is, and whether you’ve checked in. It’s encrypted on this device, and the key is in the link: the server keeps a copy it can’t read for 12 hours.')}
                </p>
                <ShareOptions value={what} onChange={setWhat} />
                <button type="button" className="btn-primary mt-4" onClick={() => shareTonight(null, { ...what, session })}>
                    {tr('Share this session')}
                </button>
            </section>
        );

    const link = shareLink(share);
    return (
        <section className="mt-10" aria-labelledby="share-night">
            <h2 id="share-night" className="group-heading mb-1">
                {!other
                    ? tr('Shared until {0}', { 0: clock(share.expires) })
                    : share.scope === 'day'
                      ? tr('The last 24 hours are shared until {0}', { 0: clock(share.expires) })
                      : tr('Another session is shared until {0}', { 0: clock(share.expires) })}
            </h2>
            {!other && (
                <>
                    <p className={`text-sm ${muted}`}>
                        {tr('Anyone with this link can see this session’s doses until then, so it’s meant only for the person watching. They’ll see updates while this site is open on your device.')}
                    </p>
                    <ShareOptions value={share} onChange={setShareWhat} />
                </>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-sm text-[var(--text)]">{tr('Check-in reminders')}</span>
                <Segmented
                    aria-label={tr('Check-in reminders')}
                    options={EVERY.map(o => ({ id: o.id, label: tr(o.label, undefined, 'every') }))}
                    value={String(share.every) as (typeof EVERY)[number]['id']}
                    onChange={v => setCheckInEvery(Number(v))}
                />
            </div>
            {!other && (
                <>
                    <div className="mt-4 flex justify-center rounded-[var(--radius-lg)] bg-white p-4">
                        <QRCodeSVG value={link} size={176} level="M" />
                    </div>
                    <input className="input-base is-inked mt-3 w-full text-xs" readOnly value={link} aria-label={tr('The link')} onFocus={e => e.currentTarget.select()} />
                </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
                {!other && (
                    <button type="button" className="btn-primary btn-sm" onClick={() => shareTonight(share)}>
                        {tr('Send again')}
                    </button>
                )}
                <button type="button" className="btn-danger btn-sm" onClick={() => void stopShare()}>
                    {tr('Stop sharing')}
                </button>
            </div>
            <p className={`mt-3 text-xs ${muted}`}>
                {share.pending ? tr('Not sent yet. It will be sent once there’s a connection.') : share.sent ? tr('Last sent at {0}.', { 0: clock(share.sent) }) : null}
            </p>
        </section>
    );
}
