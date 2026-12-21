import { useEffect } from 'react';
import { pushRecent, useSaved } from '../lib/store';
import { HU_ID, HU_PICTURE, HU_PORTRAIT, huAliases, huName, huSections, huWhat, isHuBirthday } from '../lib/hujintao';
import { sparkleFrom, toast } from '../lib/eggs';
import PageHeader, { PAGE_COLUMN, headerAction, headerActionAccent } from '../components/PageHeader';
import { Cake, Heart, Share } from '../components/icons';
import { sharePage, substanceUrl } from '../lib/share';
import { PixelBalloons } from '../components/PixelBalloons';
import { Lollipop } from '../components/Lollipop';
import { tr } from '../lib/i18n';

/* 胡锦涛's page, set out as 寻寻's is (pages/Xunxun.tsx) and so as a
   substance's: the name as the title with the heart to save it, the
   reading block with his portrait where the structure is drawn, what he is
   and what else he's called with a lollipop to give him
   (components/Lollipop.tsx, counted apart from 寻寻's), then the sections (lib/hujintao.ts). The whole
   portrait closes it, at the size it was given. No dose and nothing to log.

   On his birthday, as one-among.us marks one on a person's page: a cake
   beside the heart, and a tap on it says happy birthday; and pixel balloons
   rise up the screen once as the page opens (components/PixelBalloons.tsx). */

export function Hujintao() {
    const saved = useSaved();
    const isSaved = saved.ids.includes(HU_ID);
    const name = huName();

    useEffect(() => {
        pushRecent(HU_ID);
        document.title = huName();
    }, []);

    return (
        <>
            {isHuBirthday() && <PixelBalloons />}
            <PageHeader
                title={name}
                backTo
                actions={
                    <>
                    {isHuBirthday() && (
                        <button
                            type="button"
                            className={`${headerAction} tap-target max-sm:w-9 max-sm:justify-center max-sm:px-0`}
                            aria-label={tr('Happy birthday')}
                            onClick={e => {
                                sparkleFrom(e.currentTarget);
                                toast(tr('Happy birthday, {0}', { 0: name }));
                            }}
                        >
                            <Cake size={18} />
                            <span className="max-sm:hidden">{tr('Happy birthday')}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        className={`${headerAction} tap-target max-sm:w-9 max-sm:justify-center max-sm:px-0`}
                        aria-label={tr('Share')}
                        onClick={() => void sharePage(name, substanceUrl(HU_ID))}
                    >
                        <Share size={18} />
                        <span className="max-sm:hidden">{tr('Share')}</span>
                    </button>
                    <button
                        type="button"
                        className={`${isSaved ? headerActionAccent : headerAction} tap-target max-sm:w-9 max-sm:justify-center max-sm:px-0`}
                        aria-pressed={isSaved}
                        aria-label={isSaved ? tr('Saved', undefined, 'bookmark') : tr('Save', undefined, 'bookmark')}
                        onClick={() => saved.toggle(HU_ID)}
                    >
                        <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} />
                        <span className="max-sm:hidden">{isSaved ? tr('Saved', undefined, 'bookmark') : tr('Save', undefined, 'bookmark')}</span>
                    </button>
                    </>
                }
            />

            <header className="pt-2 pb-5 border-b-(length:--hairline) border-[var(--border)]">
                <div className={PAGE_COLUMN}>
                    <div className="flex items-stretch gap-4">
                        <img
                            src={HU_PICTURE}
                            alt=""
                            width={112}
                            height={112}
                            decoding="async"
                            draggable={false}
                            className="block size-28 flex-none rounded-3xl select-none"
                        />
                        {/* As on 寻寻's page: what he is above, and below it a
                            band 112/φ² tall that the lollipop exactly fills. */}
                        <div className="min-w-0 flex-1 grid grid-rows-[1.618fr_1fr] gap-0">
                            <p className="self-center text-sm text-[var(--text)]">{huWhat()}</p>
                            <div className="flex items-end justify-between gap-3">
                                <p className="self-center text-xs text-[var(--text-muted)] min-w-0">
                                    {tr('Also called ')}
                                    {huAliases()}
                                </p>
                                <Lollipop name={name} to={HU_ID} />
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            <main className={`${PAGE_COLUMN} pt-5 pb-10 md:pb-32 flex flex-col gap-10`}>
                {huSections().map(s => (
                    <section key={s.title}>
                        <h2 className="text-sm font-medium text-[var(--text)] mb-2">{s.title}</h2>
                        {/* Each line is a sentence of its own, so each is its own paragraph. */}
                        <div className="flex flex-col gap-2 text-sm leading-relaxed text-[var(--text)]">
                            {s.lines.map(l => (
                                <p key={l}>{l}</p>
                            ))}
                        </div>
                    </section>
                ))}
                <img
                    src={HU_PORTRAIT}
                    alt={name}
                    width={402}
                    height={497}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="block w-full max-w-[402px] h-auto rounded-3xl select-none"
                />
            </main>
        </>
    );
}
