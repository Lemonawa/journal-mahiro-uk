import { useSyncExternalStore } from 'react';
import { runViewMove, type ViewMove } from '../motion/viewMove';

/* Every page has a real path, so a shared link names the page and a link
   preview can be made for it (worker/index.ts writes each page's title,
   description and picture into the HTML it serves):
   /                  search
   /s/lsd             a substance
   /mix/lsd+mdma      the mix checker
   /kind/Stimulant    one kind of substance
   /browse            every kind
   /saved             the ones saved on this device
   /settings          settings, and /settings/language and so on under it
   Links from before, in the hash (#/s/lsd), are moved to their path on load.

   Moving between pages goes through Oyama's view moves (motion/viewMove.ts):
   into a page from the one above it slides it in (push), back slides it away
   (pop), and a tab chosen from the bar simply shows its page.

   Each page in the site's history remembers how it was opened: by a link
   from another page, or from the tab bar. A tab's own page (Search, Journal,
   Mix, Saved, Settings) opened by a link, say a mix from a substance's
   warnings or the journal from Log, has a page to go back to and says so
   with a back arrow; opened from the bar, or straight from outside, it's
   where you are and has none (useOpenedFromLink). */

import { href, parse, type Route } from './routes';
import { isInstalled } from './installed';
export { href, parse };
export type { Route, SettingsSub } from './routes';

/* ── the current route, as a store ── */

function migrateLegacy() {
    // Links from before: ?substance=lsd, and the hash routes (#/s/lsd).
    const q = new URLSearchParams(location.search).get('substance');
    if (q) {
        history.replaceState(null, '', `/s/${encodeURIComponent(q)}`);
        return;
    }
    if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1) || '/');
}
migrateLegacy();

/* Opening the site at its front door opens the journal, for whoever keeps
   one here or opened it from the Home Screen: search is a tab away. A
   shared link to any other page, or / with something after it, opens as
   it says. */
function openOnJournal() {
    if (location.pathname !== '/' || location.search || location.hash) return;
    let keeps = false;
    try {
        keeps = ['journal.log.v1', 'journal.lock.v1'].some(k => localStorage.getItem(k) != null);
    } catch {
        /* storage closed off: leave it on search */
    }
    if (keeps || isInstalled()) history.replaceState(null, '', '/journal');
}
openOnJournal();

const here = () => location.pathname;
let current: Route = parse(here());
let currentPath = here();
const subs = new Set<() => void>();
const notify = () => subs.forEach(f => f());
const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
        subs.delete(f);
    };
};

/** How a page was opened: by a link from another page here, or from the tab bar. */
export type Via = 'link' | 'tab';
/** What each history entry keeps: how it was opened, and how deep it is. */
interface Entry {
    via?: Via;
    depth?: number;
}
const entry = (): Entry => (history.state && typeof history.state === 'object' ? (history.state as Entry) : {});

/** How deep in the site's own history the visitor is, so Back can leave the
 *  site's history rather than the browser's. Kept in each entry, so it's
 *  right after a reload, and going forward as well as back. */
let depth = entry().depth ?? 0;
let via: Via | null = entry().via ?? null;
let navKey = `${via}:${depth}`;

function sync() {
    if (here() === currentPath) return;
    currentPath = here();
    current = parse(currentPath);
    navKey = `${via}:${depth}`;
    notify();
}

/** Whether the page showing was come back to, by Back or Forward, rather
 *  than opened: a page come back to is put back where it was scrolled. */
let returned = false;
export const cameBack = () => returned;
/** Which history entry is showing, to keep its scroll by. */
export const entryKey = () => `${entry().depth ?? 0}:${here()}`;

/* Back by the browser's own gesture (a swipe in from the screen's edge in
   Safari on iPhone and iPad, or a swipe on a trackpad) has already slid the
   page away by the time the site hears of it. Sliding it away again here
   showed the old page come back and leave a second time, so a Back made by
   the gesture just shows the page it lands on. Browsers that say so mark it
   on the event (hasUAVisualTransition); Safari doesn't yet, so a touch that
   began at the screen's edge counts too. The back arrow's own Back always
   slides. */
const EDGE = 28;
let edgeTouch = false;
let edgeTouchEnded = 0;
window.addEventListener(
    'touchstart',
    e => {
        const x = e.touches[0]?.clientX ?? EDGE;
        edgeTouch = x < EDGE || x > window.innerWidth - EDGE;
    },
    { passive: true, capture: true },
);
const touchDone = () => {
    if (edgeTouch) edgeTouchEnded = performance.now();
    edgeTouch = false;
};
window.addEventListener('touchend', touchDone, { passive: true, capture: true });
window.addEventListener('touchcancel', touchDone, { passive: true, capture: true });
let ownBack = false;

window.addEventListener('popstate', ev => {
    const byGesture =
        !ownBack &&
        ((ev as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true ||
            edgeTouch ||
            performance.now() - edgeTouchEnded < 1000);
    ownBack = false;
    if (here() === currentPath) return;
    returned = true;
    const e = entry();
    depth = e.depth ?? 0;
    via = e.via ?? null;
    runViewMove(byGesture ? 'none' : 'pop', sync);
});

/** Opens a page. A tab chosen from the bar passes `via: 'tab'`; anything
 *  else is a link, unless it only shows another tab's page (`move: 'none'`).
 *  A replace changes the address of the page showing and keeps how it was
 *  opened (a mix with one more substance is still the mix opened from there). */
export function go(r: Route, opts: { replace?: boolean; move?: ViewMove; via?: Via } = {}) {
    const next = href(r);
    if (next === here()) {
        // The tab of the page already showing: it's that tab's own page now,
        // with no way back, as a tab bar does when its tab is tapped again.
        if (opts.via === 'tab' && via === 'link') {
            via = 'tab';
            history.replaceState({ ...entry(), via }, '', next);
            navKey = `${via}:${depth}`;
            notify();
        }
        return;
    }
    const apply = () => {
        returned = false;
        if (opts.replace) history.replaceState(history.state, '', next);
        else {
            depth += 1;
            via = opts.via ?? (opts.move === 'none' ? 'tab' : 'link');
            history.pushState({ via, depth } satisfies Entry, '', next);
        }
        sync();
    };
    runViewMove(opts.replace ? 'none' : (opts.move ?? 'push'), apply);
}

/** Whether the page showing was opened by a link from another page here,
 *  so it has one to go back to. For the tabs' own pages, which otherwise
 *  have no back arrow. */
export function useOpenedFromLink(): boolean {
    const key = useSyncExternalStore(subscribe, () => navKey);
    const [how, deep] = key.split(':');
    return how === 'link' && Number(deep) > 0;
}

export function back() {
    if (depth > 0) {
        ownBack = true;
        history.back();
    }
    else go({ page: 'home' }, { replace: true });
}

export function useRoute(): Route {
    return useSyncExternalStore(subscribe, () => current);
}
