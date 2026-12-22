/* The opening picture: index.html draws it before any of the app is here,
   and this takes it away. It covers the page, so what the app draws first is
   drawn under it, whole, and shows as it fades (motion.css). */

const box = () => document.getElementById('splash');

/** While something else has the screen (the code being asked for), and back
 *  again for what's still to load after it. */
export function hideSplash(hidden: boolean) {
    const el = box();
    if (el) el.hidden = hidden;
}

/** The first page is on the screen. */
export function endSplash() {
    const el = box();
    if (!el || el.dataset.done !== undefined) return;
    el.dataset.done = '';
    const mark = el.firstElementChild;
    // Loaded before it ever showed: there is nothing to fade.
    if (!mark || Number(getComputedStyle(mark).opacity) < 0.05) return el.remove();
    // The label goes at once: the page has its own words for a screen reader.
    el.removeAttribute('role');
    window.setTimeout(() => el.remove(), 400);
}

const FAILED: Record<string, [string, string]> = {
    en: ['Couldn’t load. Check your connection.', 'Reload'],
    'zh-Hant': ['載入失敗，請檢查網路連線', '重新載入'],
    'zh-Hans': ['加载失败，请检查网络连接', '重新加载'],
};

/** The app couldn't be fetched: said here, instead of a curve that never
 *  ends. None of the site's words are here yet, so these are its own. */
export function failSplash() {
    const el = box();
    const mark = el?.firstElementChild;
    if (!el || !mark) return;
    let lang: unknown = null;
    try {
        lang = JSON.parse(localStorage.getItem('journal.lang.v1') ?? 'null');
    } catch {
        /* the browser's, then */
    }
    if (typeof lang !== 'string' || !(lang in FAILED)) {
        const first = (navigator.languages ?? [navigator.language]).find(p => /^(zh|en)\b/i.test(p)) ?? 'en';
        lang = !/^zh/i.test(first) ? 'en' : /\b(Hant|TW|HK|MO)\b/i.test(first) ? 'zh-Hant' : 'zh-Hans';
    }
    const [line, again] = FAILED[lang as string];
    const p = document.createElement('p');
    p.className = 'text-sm text-[var(--text-muted)]';
    p.textContent = line;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = again;
    button.onclick = () => window.location.reload();
    el.hidden = false;
    el.removeAttribute('aria-label');
    mark.querySelector('.wait-rail')?.replaceWith(p, button);
}
