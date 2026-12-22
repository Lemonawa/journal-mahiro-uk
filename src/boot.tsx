import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { watchInputMode } from './utils/inputMode';
import { startSync } from './lib/account';
import { initLang } from './lib/lang';
import { askToKeep } from './lib/installed';
import { startOffline } from './lib/offline';
import { startUpdateCheck } from './lib/update';
import { endSplash } from './lib/splash';
import { startWatchSharing } from './lib/watch';

/* The app itself. main.tsx loads this only once the journal can be read:
   straight away without a lock, after the code with one (lib/kv.ts), since
   everything below reads the journal as it's loaded. */

watchInputMode();
// Signed in to an account: keep the journal in step with it.
startSync();
// Opened from the Home Screen: ask for the journal's storage to be kept.
askToKeep();
// Kept on the device, so it opens without a connection (public/sw.js).
startOffline();
// A newer version deployed while this page is open: reload into it.
startUpdateCheck();
// A night being shared with someone: keep their copy up to date.
startWatchSharing();

/** Once the first page is drawn, the opening picture over it goes. */
function Opening({ children }: { children: React.ReactNode }) {
    useEffect(() => {
        const raf = requestAnimationFrame(endSplash);
        return () => cancelAnimationFrame(raf);
    }, []);
    return children;
}

// The language is settled first, so the first page is drawn in it.
void initLang().finally(() =>
    ReactDOM.createRoot(document.getElementById('root')!).render(
        <React.StrictMode>
            <Opening>
                <App />
            </Opening>
        </React.StrictMode>,
    ),
);
