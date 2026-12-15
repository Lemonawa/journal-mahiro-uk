import { useSyncExternalStore } from 'react';

/* Whether the doses of substances controlled in mainland China are shown in
   Chinese after all: off unless the reader ticks the disclaimer on a
   substance page, kept on this device, and turned off again in Settings. */

const KEY = 'app-cn-doses';
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

export function cnDosesShown(): boolean {
    try {
        return localStorage.getItem(KEY) === 'shown';
    } catch {
        return false;
    }
}

export function setCnDosesShown(on: boolean) {
    try {
        if (on) localStorage.setItem(KEY, 'shown');
        else localStorage.removeItem(KEY);
    } catch {
        /* private mode: the choice lasts as long as the page */
    }
    listeners.forEach(fn => fn());
}

export function useCnDosesShown(): boolean {
    return useSyncExternalStore(subscribe, cnDosesShown, () => false);
}
