import { useCallback, useSyncExternalStore } from 'react';

/* The things the journal does beyond keeping doses, each of which can be
   turned off in Settings, Features. All are on to begin with, but for the
   few in DEFAULT_OFF, which wait to be turned on. Turning one
   off hides it and stops what it does; nothing it kept is deleted, so
   turning it back on finds the limits, the medicines and the products as
   they were.

   Kept on this device, like the theme, and outside the lock: the page
   needs it as it's drawn, and it says nothing of what was taken.

   Not here: the lock, the other code and the plain name, which have their
   own switches under Lock and privacy; and the warnings the journal always
   gave (a redose too soon, a bad mix in the last day), which stay. */

export type Feature =
    | 'lastTime'
    | 'limits'
    | 'medicines'
    | 'lingering'
    | 'patterns'
    | 'products'
    | 'packs'
    | 'paracetamol'
    | 'now'
    | 'doseLink'
    | 'watch'
    | 'crewCard'
    | 'emergencyTools'
    | 'volumetric'
    | 'picture'
    | 'report'
    | 'together'
    | 'shade'
    | 'levels';

/** Off until turned on: an estimate some would rather not see unasked; a
 *  shade that makes every chart longer to say what's written under it too;
 *  and blood levels, which most who keep a journal here have no use for. */
const DEFAULT_OFF: ReadonlySet<Feature> = new Set(['together', 'shade', 'levels']);

/** Every feature, grouped as Settings lists them, with what its switch says. */
export const FEATURES: { group: string; items: { id: Feature; label: string; says: string }[] }[] = [
    {
        group: 'Dose form',
        items: [
            { id: 'lastTime', label: 'Notes from last time', says: 'Before you log a substance again, your notes from the last time are shown.' },
            { id: 'limits', label: 'Limits', says: 'A maximum per session and a minimum gap between sessions, set for each substance. The dose form warns you when a dose would go over.' },
            { id: 'medicines', label: 'Daily medicines', says: 'They’re treated as already taken in the mix checker, on substance pages and in the dose form.' },
            { id: 'lingering', label: 'Drugs still active', says: 'A dose from a few days ago is still checked against new doses while it’s in your body.' },
            { id: 'products', label: 'Products with several ingredients', says: 'A product’s ingredients are entered once from the box. After that, logging how many you took counts each ingredient.' },
            { id: 'packs', label: 'Dose packs', says: 'Group doses you regularly take together into a pack, so you can pick and log them all at once.' },
            { id: 'paracetamol', label: 'Paracetamol’s total', says: 'Paracetamol is added up over 24 hours, with a warning past 4 g.' },
        ],
    },
    {
        group: 'Journal',
        items: [
            { id: 'now', label: 'The Now screen', says: 'Shows the current session on one screen, in large type.' },
            { id: 'patterns', label: 'Days in a row', says: 'Drugs that shouldn’t be stopped suddenly get a note after seven days in a row.' },
            { id: 'doseLink', label: 'Dose links', says: 'Each dose has a link that opens the dose form already filled in.' },
            {
                id: 'together',
                label: 'Drugs of one kind added up',
                says: 'When two different depressants or opioids, or two stimulants, are active at once, the session chart adds them up in a dashed line, each against its own common dose. An estimate.',
            },
            {
                id: 'shade',
                label: 'Shaded range',
                says: 'After a time curve, a paler shade runs on from where it usually ends to the longest time its source gives: in the journal, on substance pages and in a session’s image. The time axis gets longer to fit it.',
            },
            {
                id: 'levels',
                label: 'Drug levels',
                says: 'A tab in the journal for blood levels of psychiatric medicines measured by a laboratory, such as lithium, valproic acid or clozapine. Each result is shown against the therapeutic reference range of the AGNP consensus guidelines.',
            },
            { id: 'watch', label: 'Session watch', says: 'Share a session with someone through a link, with check-ins. Turning this off stops sharing; links others send you still open.' },
        ],
    },
    {
        group: 'Emergency page',
        items: [
            { id: 'crewCard', label: 'Doses taken', says: 'Shows paramedics your doses from the last 24 hours, your daily medicines and your body weight.' },
            { id: 'emergencyTools', label: 'The beat, reading aloud and position', says: 'A beat for chest compressions, steps read aloud, and your location.' },
        ],
    },
    {
        group: 'Substance page',
        items: [
            {
                id: 'volumetric',
                label: 'Volumetric dosing',
                says: 'When a dose is too small to weigh, the substance page works out the liquid’s strength and how much liquid each dose is.',
            },
            { id: 'report', label: 'Reporting a mistake', says: 'Each page has a link at the bottom to report a mistake on GitHub.' },
        ],
    },
    {
        group: 'Images',
        items: [
            {
                id: 'picture',
                label: 'Save as image',
                says: 'Save a session from your journal as an image in one tap, as a timeline or a clock. It’s made on your device and isn’t uploaded.',
            },
        ],
    },
];

const KEY = 'journal.features.v1';
/** What was chosen: true turned off, false turned on (for one off by default). */
type Off = Partial<Record<Feature, boolean>>;

const isOff = (o: Off, f: Feature) => o[f] ?? DEFAULT_OFF.has(f);
const allFeatures = () => FEATURES.flatMap(g => g.items.map(i => i.id));

function read(): Off {
    try {
        const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Off;
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
        return {};
    }
}

let off = read();
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
        subs.delete(f);
    };
};

/** Whether a feature is on. For code outside a component. */
export const featureOn = (f: Feature) => !isOff(off, f);


export function setFeature(f: Feature, on: boolean) {
    const next = { ...off };
    if (on === !DEFAULT_OFF.has(f)) delete next[f];
    else next[f] = !on;
    off = next;
    try {
        if (Object.keys(next).length) localStorage.setItem(KEY, JSON.stringify(next));
        else localStorage.removeItem(KEY);
    } catch {
        /* for this visit only */
    }
    subs.forEach(s => s());
}

/** The features, for a component: it is drawn again when one changes. */
export function useFeatures() {
    const snapshot = useSyncExternalStore(subscribe, () => off);
    const on = useCallback((f: Feature) => !isOff(snapshot, f), [snapshot]);
    return { on, set: setFeature, off: allFeatures().filter(f => isOff(snapshot, f)).length };
}

/** One feature, for a component. */
export function useFeature(f: Feature): boolean {
    return !isOff(useSyncExternalStore(subscribe, () => off), f);
}
