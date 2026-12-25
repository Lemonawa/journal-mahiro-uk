import { useSyncExternalStore } from 'react';
import { speak, type Lang } from './i18n';

/* Which language the site speaks on this device: the one chosen in
   Settings, or else the browser's. The choice is kept in this browser, like
   the theme. A Chinese writing's words are fetched only when it's the one
   in use, and only that one of the two. */

/** What the visitor picked in Settings: a language, or to follow the browser. */
export type LangChoice = Lang | 'system';

const KEY = 'journal.lang.v1';

/** Each language under its own name, whichever one the page is in. */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', 'zh-Hant': '正體中文', 'zh-Hans': '简体中文' };

function readChoice(): LangChoice {
    try {
        const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
        return raw === 'en' || raw === 'zh-Hant' || raw === 'zh-Hans' ? raw : 'system';
    } catch {
        return 'system';
    }
}

/** The first of the browser's languages the site has. Taiwan, Hong Kong
 *  and Macau read 正體中文; the mainland and Singapore 简体中文. Chinese
 *  that says nothing of where gets 简体中文, which more readers of it use,
 *  and either is nearer than English. */
function systemLang(): Lang {
    const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const p of prefs) {
        if (/^zh\b/i.test(p)) return /\b(Hant|TW|HK|MO)\b/i.test(p) ? 'zh-Hant' : 'zh-Hans';
        if (/^en\b/i.test(p)) return 'en';
    }
    return 'en';
}

/** The page's language tag, which picks the Chinese typeface (index.css):
 *  Hong Kong's and Macau's forms for readers there, Taiwan's otherwise,
 *  and the mainland's for 简体中文. */
function pageTag(l: Lang): string {
    if (l === 'en') return 'en';
    if (l === 'zh-Hans') return 'zh-Hans';
    const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
    return prefs.some(p => /^zh\b.*-(HK|MO)\b/i.test(p)) ? 'zh-Hant-HK' : 'zh-Hant';
}

let choice: LangChoice = readChoice();
let lang: Lang = 'en';
/** The language being switched to, from the tap until its words are here;
 *  the rest of the time, the one in use. */
let going: Lang = 'en';
let snap = `${choice}|${lang}|${going}`;
const subs = new Set<() => void>();

function tell() {
    const next = `${choice}|${lang}|${going}`;
    if (next === snap) return;
    snap = next;
    subs.forEach(f => f());
}

/** Each writing's words, once they've been asked for. */
type Words = { words: Record<string, string>; catalogue: Record<string, string>; vocabulary: [string, string][] };
const fetched: Partial<Record<Lang, Promise<Words>>> = {};

function wordsFor(l: Lang): Promise<Words | null> {
    if (l === 'en') return Promise.resolve(null);
    return (fetched[l] ??= (
        l === 'zh-Hant'
            ? Promise.all([import('./zh-Hant'), import('./zh-Hant-data')])
            : Promise.all([import('./zh-Hans'), import('./zh-Hans-data')])
    ).then(
        ([w, c]) => ({ words: w.default, catalogue: c.default, vocabulary: c.terms }),
        e => {
            // Asked for again the next time it's picked.
            delete fetched[l];
            throw e;
        },
    ));
}

/** Fetches a language's words ahead of its being picked: its row is under
 *  the pointer or has the focus. */
export function warmLang(l: Lang) {
    wordsFor(l).catch(() => {});
}

/** Once what has just changed is on the screen, or soon after where nothing
 *  is being drawn (a page out of sight). */
const drawn = () =>
    new Promise<void>(done => {
        const t = setTimeout(done, 80);
        requestAnimationFrame(() =>
            setTimeout(() => {
                clearTimeout(t);
                done();
            }),
        );
    });

async function apply() {
    const next = choice === 'system' ? systemLang() : choice;
    going = next;
    tell();
    let w: Words | null;
    try {
        // The tick first, then every word on the page: put in one frame, the
        // tick waited for the words.
        [w] = await Promise.all([wordsFor(next), subs.size ? drawn() : null]);
    } catch {
        // Offline before its words were ever fetched: the page stays as it is.
        if (going === next) going = lang;
        tell();
        return;
    }
    // Another was picked while these were on their way: that one counts.
    if (going !== next) return;
    lang = next;
    speak(lang, w?.words ?? null, w?.catalogue ?? null, w?.vocabulary ?? null);
    document.documentElement.lang = pageTag(lang);
    tell();
}

/** Settles the language before the first page is drawn. */
export const initLang = () => apply();

export async function setLangChoice(next: LangChoice) {
    choice = next;
    try {
        if (next === 'system') localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
        /* private mode or full: it lasts until the page is closed */
    }
    await apply();
}

function subscribe(f: () => void) {
    subs.add(f);
    return () => {
        subs.delete(f);
    };
}

/** The language in use, the choice behind it, and the one being switched to
 *  (`going`), so a tap's tick moves at once and not when the words arrive. */
export function useLang() {
    const s = useSyncExternalStore(subscribe, () => snap);
    const [c, l, g] = s.split('|') as [LangChoice, Lang, Lang];
    return { lang: l, choice: c, going: g, setChoice: setLangChoice };
}

/** Only the language in use. The app is drawn again from the top when it
 *  changes (App.tsx). */
export const useSpoken = () => useSyncExternalStore(subscribe, () => lang);
