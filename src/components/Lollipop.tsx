import { useEffect, useRef, useState } from 'react';
import { accountState } from '../lib/account';
import { sparkleFrom } from '../lib/eggs';
import { tr } from '../lib/i18n';
import { Lollipop as LollipopIcon } from './icons';
import { Odometer } from './Odometer';

/* A lollipop for 寻寻, on her page (pages/Xunxun.tsx): a rounded square
   with the sweet drawn in it, and beside it how many have been given, by
   everyone (worker/api.ts, /api/lollipop). One a day for each giver: the
   account when signed in, otherwise the connection, by the day in
   Singapore time. Blank until today's is given, washed with the accent
   after; a tap then only makes the sweet hop. The server is what counts;
   this device remembers the day it gave so the wash shows at once.

   胡锦涛's page has one too (pages/Hujintao.tsx), counted apart: `to`
   names whose it is, and with none it is 寻寻's, as it always was. */

const GIVEN_KEY = 'journal.lollipop.day';

/** Today, as the server counts days (UTC+8). */
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

const keyFor = (to?: string) => (to ? `${GIVEN_KEY}.${to}` : GIVEN_KEY);

const givenHere = (to?: string) => {
    try {
        return localStorage.getItem(keyFor(to)) === today();
    } catch {
        return false;
    }
};

const remember = (day: string, to?: string) => {
    try {
        localStorage.setItem(keyFor(to), day);
    } catch {
        /* a private window: the server still knows */
    }
};

type Answer = { count?: number; given?: boolean; day?: string };

async function call(method: 'GET' | 'POST', to?: string): Promise<Answer | null> {
    const token = accountState().account?.token;
    try {
        const r = await fetch(to ? `/api/lollipop?to=${encodeURIComponent(to)}` : '/api/lollipop', {
            method,
            headers: token ? { authorization: `Bearer ${token}` } : {},
            cache: 'no-store',
        });
        return r.ok ? ((await r.json()) as Answer) : null;
    } catch {
        return null;
    }
}

/** `name` is who it is given to, as the button says; `to` is whose count, none for 寻寻's. */
export function Lollipop({ name, to }: { name: string; to?: string }) {
    const [count, setCount] = useState<number | null>(null);
    const [pop, setPop] = useState(0);
    const [given, setGiven] = useState(() => givenHere(to));
    const sending = useRef(false);
    const button = useRef<HTMLButtonElement>(null);

    const take = (b: Answer | null) => {
        if (!b) return;
        if (typeof b.count === 'number') setCount(b.count);
        if (typeof b.given === 'boolean') {
            setGiven(b.given);
            if (b.given && b.day) remember(b.day, to);
        }
    };

    useEffect(() => {
        let live = true;
        void call('GET', to).then(b => live && take(b));
        return () => {
            live = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [to]);

    const give = async () => {
        setPop(p => p + 1);
        if (given || sending.current) return;
        sending.current = true;
        setGiven(true);
        setCount(c => (c ?? 0) + 1);
        sparkleFrom(button.current);
        const b = await call('POST', to);
        sending.current = false;
        if (b) take(b);
        else {
            // Not reached: take it back, so it can be given again.
            setGiven(false);
            setCount(c => (c === null ? c : Math.max(0, c - 1)));
        }
    };

    const shown = count ?? 0;

    // Sized by φ from the 112px picture beside it (pages/Xunxun.tsx): the
    // button 112/φ² (43px) with its corners in the picture's proportion,
    // the sweet 43/φ (26px), the count 43/φ² (16px).

    return (
        <div className="flex flex-none items-center gap-2">
            <button
                ref={button}
                type="button"
                onClick={() => void give()}
                aria-label={tr('Give {0} a lollipop', { 0: name })}
                aria-pressed={given}
                className={`lollipop-button tap-target grid place-items-center size-[43px] rounded-[9px] border-[1.5px] border-[var(--accent-ink)] text-[var(--accent-ink)] transition-[transform,background-color] duration-300 active:scale-90 ${given ? 'bg-[var(--accent-subtle)]' : 'bg-transparent'}`}
            >
                <span key={pop} className={pop ? 'lollipop-pop' : undefined}>
                    <LollipopIcon size={26} strokeWidth={1.75} />
                </span>
            </button>
            <span
                className={`text-base font-medium tabular-nums text-[var(--accent-ink)] min-w-[2ch] transition-opacity ${count === null ? 'opacity-0' : ''}`}
                role="status"
                aria-label={tr('{0} lollipops', { 0: shown })}
            >
                <Odometer value={shown} decimals={0} places={String(shown).length} bounce />
            </span>
        </div>
    );
}
