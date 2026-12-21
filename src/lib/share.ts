import { toast } from './eggs';
import { currentLang, tr } from './i18n';

/** Hands a page's address over, straight from the tap: the share sheet
 *  where there is one, else the address is copied. */
export async function sharePage(title: string, url: string) {
    if (typeof navigator.share === 'function') {
        try {
            await navigator.share({ title, url });
            return;
        } catch (e) {
            if ((e as Error).name === 'AbortError') return;
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        toast(tr('Link copied.'));
    } catch {
        /* nothing to copy with: the address bar has it */
    }
}

/** A substance page's address (寻寻's and 胡锦涛's too), saying the language
 *  it was shared in, so its preview follows (worker/index.ts). */
export const substanceUrl = (id: string) => `${location.origin}/s/${id}?lang=${currentLang()}`;
