import { useState } from 'react';
import { tr } from '../lib/i18n';
import { headerAction } from './PageHeader';
import { Close, Pin } from './icons';
import { WaitMark } from './Waiting';

/* Where a session was: a few words, and, if asked for, where the device was
   then, kept to three decimals (about a hundred metres), which is enough to
   find it on the journal's map and no more. The device is asked only when
   the pin is pressed. */

/** Three decimals of a degree: about 110 m. */
const round = (x: number) => Math.round(x * 1000) / 1000;

export function PlaceField({
    place,
    lat,
    lon,
    onChange,
}: {
    place?: string;
    lat?: number;
    lon?: number;
    onChange: (p: { place?: string; lat?: number; lon?: number }) => void;
}) {
    const [asking, setAsking] = useState(false);
    const [failed, setFailed] = useState(false);
    const pinned = lat != null && lon != null;
    const ask = () => {
        if (!navigator.geolocation) return setFailed(true);
        setAsking(true);
        setFailed(false);
        navigator.geolocation.getCurrentPosition(
            p => {
                setAsking(false);
                onChange({ lat: round(p.coords.latitude), lon: round(p.coords.longitude) });
            },
            () => {
                setAsking(false);
                setFailed(true);
            },
            { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
        );
    };
    // One rule under the whole row: the pin leads the words, and the button
    // to pin the device sits on the same line at its end, so this field and
    // the name above it are the same width.
    return (
        <div>
            <div className="relative">
                <span className={`pointer-events-none absolute start-0 inset-y-0 flex items-center pt-[0.625rem] pb-2 ${pinned ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
                    <Pin size={15} />
                </span>
                <input
                    className={`input-base ps-[1.375rem] pe-24 text-sm ${place ? 'is-inked' : ''}`}
                    placeholder={tr('Place')}
                    aria-label={tr('Place')}
                    value={place ?? ''}
                    onChange={e => onChange({ place: e.target.value })}
                />
                <div className="absolute end-0 inset-y-0 flex items-center pt-[0.625rem] pb-2">
                    {pinned ? (
                        <button type="button" className={`${headerAction} -me-2.5 h-7 tabular-nums text-xs`} onClick={() => onChange({ lat: undefined, lon: undefined })} aria-label={tr('Clear location')}>
                            {tr('Pinned')}
                            <Close size={13} />
                        </button>
                    ) : (
                        <button type="button" className={`${headerAction} -me-2.5 h-7 text-xs text-[var(--text-muted)]`} onClick={ask} disabled={asking}>
                            {asking && <WaitMark />}
                            {tr('Pin location')}
                        </button>
                    )}
                </div>
            </div>
            {failed && <p className="mt-1.5 text-xs text-[var(--text-muted)]">{tr('This device didn’t say where it is. You can allow location for this site in the browser’s settings.')}</p>}
        </div>
    );
}
