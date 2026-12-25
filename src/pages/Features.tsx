import React, { useEffect } from 'react';
import { Link } from '../components/Link';
import PageHeader, { PAGE_COLUMN } from '../components/PageHeader';
import { settingsSection } from '../components/SettingsListItem';
import Switch from '../components/Switch';
import { PICTURE_PARTS, setPictureLook, setPictureStyle, usePictureLook, usePictureStyle, withLook, type PictureLook, type PicturePart } from '../components/PictureExport';
import Segmented from '../components/Segmented';
import { PALETTE } from '../lib/journal';
import type { NightPicture, PictureStyle } from '../lib/picture';
import { FEATURES, useFeatures, type Feature } from '../lib/features';
import { currentLang, dateLocale, tr } from '../lib/i18n';
import { stopShare } from '../lib/watch';

/* Settings, Features: a switch for each thing the journal does beyond
   keeping doses (lib/features.ts). Off, a feature is hidden and does
   nothing; what it kept stays where it was. */

const muted = 'text-[var(--text-muted)]';

function Row({ id, label, says, checked, onChange }: { id: Feature; label: string; says: string; checked: boolean; onChange: (v: boolean) => void }) {
    const key = React.useId();
    return (
        <div className="w-full min-h-14 flex items-center justify-between gap-4 py-3.5">
            <label htmlFor={key} className="cursor-pointer">
                <span className="block text-sm text-[var(--text)]">{label}</span>
                <span id={`${key}-says`} className={`block text-xs ${muted} mt-0.5`}>
                    {says}
                </span>
            </label>
            <Switch id={key} checked={checked} onChange={onChange} label={label} describedBy={`${key}-says`} key={id} />
        </div>
    );
}

/** How a night's picture is drawn: along a line (the default), or round a
 *  dial. Each with an example under it, drawn here as the real one is, of a
 *  made-up evening of tea and coffee, with a line on what each is; tapping
 *  one picks it. */
function PictureStyleRow() {
    const style = usePictureStyle();
    const look = usePictureLook();
    const examples = useExamples(look);
    const darkPicture = look.theme === 'app' ? document.documentElement.classList.contains('dark') : look.theme === 'dark';
    return (
        <div className="w-full py-3.5">
            <span className="text-sm text-[var(--text)]">{tr('Image style')}</span>
            <div className="mt-3 grid grid-cols-2 gap-3">
                {(['lines', 'dial'] as const).map(k => (
                    <button type="button" key={k} onClick={() => setPictureStyle(k)} aria-pressed={style === k} className="group block text-start">
                        <span
                            className={`block aspect-[3/4] overflow-hidden rounded-[var(--radius-md)] outline-offset-2 ${style === k ? 'outline-2 outline-[var(--accent)]' : 'outline-1 outline-[var(--border)]'}`}
                            // A short picture sits at the top of its frame, which is filled in its page colour.
                            style={{ outlineStyle: 'solid', background: darkPicture ? 'oklch(20.5% 0.006 90)' : 'oklch(100% 0 0)' }}
                        >
                            {examples[k] && <img src={examples[k]} alt="" className="block w-full" />}
                        </span>
                        <span className={`mt-2.5 block text-sm font-medium ${style === k ? 'text-[var(--accent-ink)]' : 'text-[var(--text)]'}`}>{k === 'lines' ? tr('Timeline') : tr('Clock')}</span>
                        <span className={`mt-0.5 block text-xs ${muted}`}>
                            {k === 'lines' ? tr('Each dose’s curve along the hours.') : tr('The session round a 24-hour dial.')}
                        </span>
                    </button>
                ))}
            </div>
            <PictureLookRows look={look} />
        </div>
    );
}

const PART_LABEL: Record<PicturePart, string> = {
    title: 'Session name',
    chart: 'Chart',
    structures: 'Structures',
    doses: 'Doses',
    times: 'Peak times',
    mixes: 'Mixing',
    rating: 'Rating',
};

/** What's on the picture, a chip each, on until tapped off; and its colours. */
function PictureLookRows({ look }: { look: PictureLook }) {
    const off = new Set(look.off);
    const flip = (k: PicturePart) => setPictureLook({ off: off.has(k) ? look.off.filter(x => x !== k) : [...look.off, k] });
    return (
        <>
            <span className="mt-6 block text-sm text-[var(--text)]">{tr('On the image')}</span>
            <div className="mt-3 flex flex-wrap gap-2">
                {PICTURE_PARTS.map(k => (
                    <button
                        type="button"
                        key={k}
                        aria-pressed={!off.has(k)}
                        onClick={() => flip(k)}
                        className={`chip tap-target whitespace-nowrap ${off.has(k) ? 'chip-static' : 'chip-on'}`}
                    >
                        {tr(PART_LABEL[k])}
                    </button>
                ))}
            </div>
            <span className="mt-6 block text-sm text-[var(--text)]">{tr('Image colours')}</span>
            <Segmented
                className="mt-3"
                aria-label={tr('Image colours')}
                value={look.theme}
                onChange={theme => setPictureLook({ theme })}
                options={[
                    { id: 'app', label: tr('As the app') },
                    { id: 'light', label: tr('Light', undefined, 'theme') },
                    { id: 'dark', label: tr('Dark') },
                ]}
            />
        </>
    );
}

/** Both pictures of the example evening, as object URLs, once drawn. */
function useExamples(look: PictureLook): Partial<Record<PictureStyle, string>> {
    const [urls, setUrls] = React.useState<Partial<Record<PictureStyle, string>>>({});
    useEffect(() => {
        let gone = false;
        const made: string[] = [];
        void import('../lib/picture').then(async ({ draw }) => {
            for (const k of ['lines', 'dial'] as const) {
                try {
                    const url = URL.createObjectURL(await draw(withLook(example(k), look)));
                    made.push(url);
                    if (!gone) setUrls(u => ({ ...u, [k]: url }));
                } catch {
                    /* no canvas: no example */
                }
            }
        });
        return () => {
            gone = true;
            made.forEach(u => URL.revokeObjectURL(u));
        };
    }, [look]);
    return urls;
}

function example(style: PictureStyle): NightPicture {
    const zh = currentLang() !== 'en';
    const d = new Date();
    d.setHours(19, 30, 0, 0);
    const at = (m: number) => d.getTime() + m * 60_000;
    const hm = (m: number) => new Date(at(m)).toTimeString().slice(0, 5);
    const coffee = { id: 'caffeine', name: zh ? '咖啡因' : 'Caffeine', color: PALETTE[0] };
    const tea = { id: 'l-theanine', name: zh ? (currentLang() === 'zh-Hant' ? '茶胺酸' : '茶氨酸') : 'L-Theanine', color: PALETTE[1] };
    const cafCourse = { firstEffects: 8, peakStart: 40, peakEnd: 130, over: 300, afterEnd: null, total: null, spans: {} };
    const teaCourse = { firstEffects: 60, peakStart: 110, peakEnd: 230, over: 360, afterEnd: null, total: null, spans: {} };
    const dose = (id: string, m: number, who: typeof coffee, course: typeof cafCourse, amount: string) => ({
        id,
        time: at(m),
        course,
        strength: 1,
        group: who.id,
        color: who.color,
        name: who.name,
        detail: `${hm(m)}  ${amount}`,
    });
    return {
        style,
        title: zh ? '示例' : 'Example',
        month: d.toLocaleDateString(dateLocale(), { year: 'numeric', month: 'long' }),
        day: String(d.getDate()),
        weekday: d.toLocaleDateString(dateLocale(), { weekday: 'long' }),
        span: `${hm(0)}–${hm(150)}`,
        substances: [
            { id: 'caffeine', name: coffee.name, color: coffee.color, total: '150 mg' },
            { id: 'l-theanine', name: tea.name, color: tea.color, total: '200 mg' },
        ],
        doses: [dose('a', 0, coffee, cafCourse, '100 mg'), dose('b', 20, tea, teaCourse, '200 mg'), dose('c', 150, coffee, cafCourse, '50 mg')],
        rating: tr('{0}: {1}', { 0: tr('Shulgin rating'), 1: `++ ${tr('Clearly there, and its character is plain.')}` }),
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        words: { peak: tr('Peak'), over: tr('Mostly over by') },
        file: 'example',
    };
}

export function FeaturesPage() {
    const features = useFeatures();
    useEffect(() => {
        document.title = tr('Features');
    }, []);
    const change = (id: Feature, on: boolean) => {
        features.set(id, on);
        // A night being shared ends with the feature: nothing goes on being sent unseen.
        if (id === 'watch' && !on) void stopShare();
    };
    return (
        <div className="relative md:pb-32">
            <PageHeader backTo title={tr('Features')} />
            <div className={`${PAGE_COLUMN} mt-3 pb-10 space-y-8`}>
                <p className={`text-sm ${muted}`}>
                    {tr('Most of these are on by default. Turning one off hides it, but anything it saved (limits, medicines, products) is kept and comes back when you turn it on again.')}
                </p>
                {FEATURES.map(g => (
                    <section key={g.group}>
                        <h2 className="group-heading mb-1">{tr(g.group)}</h2>
                        <div className={settingsSection}>
                            {g.items.map(f => (
                                <React.Fragment key={f.id}>
                                    <Row id={f.id} label={tr(f.label)} says={tr(f.says)} checked={features.on(f.id)} onChange={v => change(f.id, v)} />
                                    {f.id === 'picture' && features.on('picture') && <PictureStyleRow />}
                                </React.Fragment>
                            ))}
                        </div>
                    </section>
                ))}
                <p className={`text-xs ${muted}`}>
                    {tr('The lock, the second code and the discreet name have their own switches under ')}
                    <Link to={{ page: 'settings', sub: 'privacy' }} className="underline underline-offset-[3px]">
                        {tr('Lock and privacy')}
                    </Link>
                    {tr('. Warnings about redosing too soon and risky combinations are always on.')}
                </p>
            </div>
        </div>
    );
}
