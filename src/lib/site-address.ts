import { useSyncExternalStore } from 'react';

/* Whether a phone shows the site's address over every page, as
   hrt.mahiro.uk does: a look, kept on this device like the session marks'
   (lib/session-mark.ts). Off until it's turned on in Settings, General. */

const KEY = 'app-site-address';
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

function read(): boolean {
    try {
        return localStorage.getItem(KEY) === 'on';
    } catch {
        return false;
    }
}

export function setSiteAddressShown(on: boolean) {
    try {
        if (on) localStorage.setItem(KEY, 'on');
        else localStorage.removeItem(KEY);
    } catch {
        /* storage unavailable: it stays off */
    }
    listeners.forEach(fn => fn());
}

export function useSiteAddressShown(): boolean {
    return useSyncExternalStore(subscribe, read, () => false);
}
