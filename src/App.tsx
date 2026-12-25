import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PixelTree from './components/PixelTree';
import { PixelCatProvider } from './contexts/PixelCatContext';
import { cameBack, entryKey, go, useRoute, type Route } from './lib/router';
import { useIndex } from './lib/useIndex';
import { useSpoken } from './lib/lang';
import { useSiteAddressShown } from './lib/site-address';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import Doodle, { NAV_DOODLES } from './components/Doodle';
import { Browse } from './pages/Browse';
import { Emergency } from './pages/Emergency';
import { Safer } from './pages/Safer';
import { Home } from './pages/Home';
import { Journal } from './pages/Journal';
import { useSplit } from './hooks/useWide';
import { useJournalLook } from './lib/journal-look';
import { Kind } from './pages/Kind';
import { Mix } from './pages/Mix';
import { Saved } from './pages/Saved';
import { Onboarding, useOnboarding } from './pages/Onboarding';
import { Settings } from './pages/Settings';
import { Substance } from './pages/Substance';
import { StructurePage } from './components/StructureViewer';
import { Xunxun } from './pages/Xunxun';
import { XUNXUN_ID } from './lib/xunxun';
import { Hujintao } from './pages/Hujintao';
import { HU_ID } from './lib/hujintao';
import { Report } from './pages/Report';
import { StructuresGuide } from './pages/Structures';
import { Now } from './pages/Now';
import { Watch } from './pages/Watch';
import { LogFromAddress } from './components/DoseLink';
import { tr } from './lib/i18n';
import { NEW_HOME, onOldHost } from './lib/oldHost';
import { UpdatePrompt } from './components/UpdatePrompt';

/* Oyama's app shell, as hrt.mahiro.uk has it: the sidebar on a wide window,
   the page area that scrolls on its own (and is what moves between pages),
   and the floating island of tabs on a phone. */

type Tab = 'search' | 'journal' | 'mix' | 'saved' | 'settings';

const TAB_ROUTE: Record<Tab, Route> = {
    search: { page: 'home' },
    journal: { page: 'journal' },
    mix: { page: 'mix', ids: [] },
    saved: { page: 'saved' },
    settings: { page: 'settings' },
};

/* Browsing by kind lives under Search (its page lists the kinds); the
   journal has the notebook, as PsychonautWiki Journal puts the log first. */
function tabOf(r: Route): Tab {
    switch (r.page) {
        case 'journal':
        case 'now':
        case 'log':
            return 'journal';
        case 'mix':
            return 'mix';
        case 'saved':
            return 'saved';
        case 'settings':
            return 'settings';
        default:
            return 'search';
    }
}

/** A tab's doodle, sized for the bottom bar's 30px mark. */
const doodleTab = (id: string) => {
    const DoodleTab = () => <Doodle name={NAV_DOODLES[id]} size={1.875} className="-my-1" />;
    DoodleTab.displayName = `DoodleTab(${id})`;
    return DoodleTab;
};
const TAB_DOODLES: Record<Tab, () => JSX.Element> = {
    search: doodleTab('search'),
    journal: doodleTab('journal'),
    mix: doodleTab('mix'),
    saved: doodleTab('saved'),
    settings: doodleTab('settings'),
};

function AppContent() {
    const route = useRoute();
    const { index, byId, failed } = useIndex();
    const tab = tabOf(route);
    const scroller = useRef<HTMLDivElement>(null);
    const split = useSplit();
    const look = useJournalLook();
    const address = useSiteAddressShown();

    // A new page remounts and starts at its top; adding to the mix keeps the
    // same page, so it stays where it is with the cursor in its field. The
    // Journal's tabs (Log, Stats, Weight) are panels of one page too: keyed
    // apart, choosing one rebuilt the page, so the underline was redrawn under
    // the new tab instead of sliding there and the panel never slid in.
    const key =
        route.page === 'substance'
            ? `s:${route.id}${route.structure ? ':structure' : ''}`
            : route.page === 'report'
            ? `r:${route.id}`
            : route.page === 'kind'
              ? `k:${route.category}`
              : route.page === 'settings'
                ? `settings:${route.sub ?? ''}`
                : route.page === 'safer'
                  ? `safer:${route.topic ?? ''}`
                : route.page === 'journal'
                  ? // Side by side, a session chosen in the Log is the Log page still.
                    `journal:${(split && look === 'list' ? undefined : route.session) ?? route.substance ?? ''}`
                  : route.page;
    // Each page in the history keeps how far down it was scrolled, so going
    // back to it puts it where it was left. Its content may still be loading
    // (the index, the journal), so the place is tried again for a moment
    // until the page is long enough, unless the reader scrolls first.
    const scrolled = useRef(new Map<string, number>());
    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el) return;
        const at = entryKey();
        const top = cameBack() ? (scrolled.current.get(at) ?? 0) : 0;
        if (!cameBack()) scrolled.current.delete(at);
        el.scrollTo(0, top);
        let raf = 0;
        let stop = false;
        const quit = () => {
            stop = true;
        };
        const save = () => scrolled.current.set(at, el.scrollTop);
        if (top > 0) {
            const until = performance.now() + 1500;
            const again = () => {
                if (stop || performance.now() > until) return;
                if (Math.abs(el.scrollTop - top) > 1) el.scrollTo(0, top);
                if (Math.abs(el.scrollTop - top) > 1) raf = requestAnimationFrame(again);
            };
            raf = requestAnimationFrame(again);
        }
        el.addEventListener('scroll', save, { passive: true });
        for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) el.addEventListener(t, quit, { passive: true });
        return () => {
            cancelAnimationFrame(raf);
            el.removeEventListener('scroll', save);
            for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) el.removeEventListener(t, quit);
        };
    }, [key]);
    useEffect(() => {
        if (route.page === 'home') document.title = 'Oyama Journal';
    }, [key, route.page]);

    // Each tab is one of the hand-drawn doodles, the same the sidebar shows.
    const navItems = (
        [
            ['journal', tr('Journal')],
            ['search', tr('Search')],
            ['mix', tr('Mix')],
            ['saved', tr('Saved')],
            ['settings', tr('Settings')],
        ] as const
    ).map(([id, label]) => ({ id, label, icon: TAB_DOODLES[id] }));
    const select = (id: string) => go(TAB_ROUTE[id as Tab], { move: 'none', via: 'tab' });

    return (
        <div className="h-[100dvh] w-full bg-[var(--bg)] flex flex-col md:flex-row font-sans text-[var(--text)] overflow-hidden">
            <Sidebar navItems={navItems} currentView={tab} onViewChange={select} />
            <div className="flex-1 flex flex-col overflow-hidden w-full bg-[var(--bg)] relative">
                {/* On a phone, what keeps the page clear of a notch. The site's
                    address sits in it, as on hrt.mahiro.uk, once it's turned on
                    in Settings, General (lib/site-address.ts). */}
                {address ? (
                    <div className="md:hidden shrink-0 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pb-1 text-center text-xs font-medium tracking-wide text-[var(--text-muted)] select-none">
                        {window.location.hostname}
                    </div>
                ) : (
                    <div aria-hidden="true" className="md:hidden shrink-0 h-[env(safe-area-inset-top,0px)]" />
                )}
                {/* od. and trip. are closing; one with a journal there is told how to move it (lib/oldHost.ts). */}
                {onOldHost() && (
                    <p className="shrink-0 px-4 py-2 text-xs text-center border-b-(length:--hairline) border-[var(--border)]">
                        {tr('This address is closing. Export your journal in Settings, then import it at ')}
                        <a href={NEW_HOME}>journal.mahiro.uk</a>
                    </p>
                )}

                <div
                    ref={scroller}
                    key={key}
                    className="main-view flex-1 flex flex-col overflow-y-auto scrollbar-hide scroll-pb-nav bg-[var(--bg)]"
                >
                    {/* The Christmas tree, behind the page and taken with it when pages slide. */}
                    <PixelTree />
                    <div className="flex-1">
                        {route.page === 'emergency' ? (
                            // First, and whatever else failed: it needs nothing but itself.
                            <Emergency byId={byId} />
                        ) : failed ? (
                            <div className="mx-auto w-full max-w-2xl px-6 md:px-8 py-16">
                                <p className="text-sm font-semibold">
                                    {tr('Couldn’t load the substance list')}
                                </p>
                                <p className="text-sm text-[var(--text-muted)]">
                                    {tr('Check your connection and reload the page.')}
                                </p>
                            </div>
                        ) : route.page === 'substance' && route.id === XUNXUN_ID ? (
                            <Xunxun />
                        ) : route.page === 'substance' && route.id === HU_ID ? (
                            <Hujintao />
                        ) : route.page === 'substance' && route.structure ? (
                            <StructurePage id={route.id} index={index} />
                        ) : route.page === 'substance' ? (
                            <Substance id={route.id} index={index} byId={byId} />
                        ) : route.page === 'report' ? (
                            <Report id={route.id} />
                        ) : route.page === 'safer' ? (
                            <Safer topic={route.topic} />
                        ) : route.page === 'structures' ? (
                            <StructuresGuide />
                        ) : route.page === 'mix' ? (
                            <Mix ids={route.ids} index={index} byId={byId} />
                        ) : route.page === 'kind' ? (
                            <Kind category={route.category} index={index} />
                        ) : route.page === 'browse' ? (
                            <Browse index={index} />
                        ) : route.page === 'now' ? (
                            <Now index={index} byId={byId} />
                        ) : route.page === 'watch' ? (
                            <Watch id={route.id} index={index} byId={byId} />
                        ) : route.page === 'log' ? (
                            <LogFromAddress route={route} index={index} byId={byId} />
                        ) : route.page === 'journal' ? (
                            <Journal index={index} byId={byId} session={route.session} view={route.view} substance={route.substance} />
                        ) : route.page === 'saved' ? (
                            <Saved byId={byId} />
                        ) : route.page === 'settings' ? (
                            <Settings sub={route.sub} />
                        ) : (
                            <Home index={index} byId={byId} />
                        )}
                    </div>
                </div>

                <BottomNav tabs={navItems} activeTab={tab} onSelect={select} pageKey={key} />
            </div>
            {/* The site updated under this page: reloaded before it's used on. */}
            <UpdatePrompt />
        </div>
    );
}

/** The introduction, over whatever page is open. Never over the emergency
 *  page: whoever opens that first has no time for one. It waits for the next
 *  page. Nor over a night someone shared, opened by a person who came to
 *  watch. It isn't keyed by the language as the pages are: it's where the
 *  language is chosen, and rebuilt under the finger it lost the tick being
 *  drawn. */
function Intro() {
    useSpoken();
    const { page } = useRoute();
    const intro = useOnboarding();
    return intro && page !== 'emergency' && page !== 'watch' ? <Onboarding /> : null;
}

/** The language the pages are drawn in, a moment behind the one spoken.
 *  Changing it draws every page again in its words, a whole page's work, so
 *  whatever was tapped answers first. Under the introduction nobody sees the
 *  pages: they wait until its tick has been drawn, or it's closed. */
function usePagesLang() {
    const spoken = useSpoken();
    const intro = useOnboarding();
    const [lang, setLang] = useState(spoken);
    useEffect(() => {
        const t = setTimeout(() => startTransition(() => setLang(spoken)), intro ? 600 : 0);
        return () => clearTimeout(t);
    }, [spoken, intro]);
    return lang;
}

export default function App() {
    const lang = usePagesLang();
    // Kept as they are until that language changes, and keyed by it.
    const pages = useMemo(() => <AppContent key={lang} />, [lang]);
    return (
        <PixelCatProvider>
            {pages}
            <Intro />
        </PixelCatProvider>
    );
}
