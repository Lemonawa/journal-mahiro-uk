import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    aliasList,
    describe,
    resolveName,
    nameOf,
    squash,
    type ActHow,
    type BodyStep,
    type Combination,
    type ComboMatrix,
    type Detail,
    type Quoted,
    type AiText,
    type Translated,
    type IndexEntry,
    convertAmount,
    doseText,
    fmtAmount,
    isPerKg,
    loadCombos,
} from '../lib/data';
import { historyOf, logFrom, useJournal } from '../lib/journal';
import { RANK, mixRows, type MixRow, type Verdict } from '../lib/mix';
import { pushRecent, useSaved, formatWeight, useWeight } from '../lib/store';
import { courseForDose, formatMinutes } from '../lib/time';
import { useDetail } from '../lib/useIndex';
import { DOSE_BANDS, reportedRuler } from '../lib/reportedDose';
import { DoseRuler } from '../components/DoseRuler';
import { Absorption } from '../components/Absorption';
import { Volumetric } from '../components/Volumetric';
import { tooSmallToWeigh } from '../lib/volumetric';
import { cnControlled, cnHidesDose } from '../lib/cnControlled';
import { useCnDosesShown } from '../lib/cnDoses';
import { CnDoseAsk } from '../components/CnDoseAsk';
import { hrtLine, isHrt, sparkleFrom, toast } from '../lib/eggs';
import { SongCard } from '../components/SongCard';
import { Route } from '../components/Doodle';
import { Fold } from '../components/Fold';
import { WithMedicines } from './Medicines';
import { REPO } from './Credits';
import { SITE } from '../lib/preview';
import { useFeature } from '../lib/features';
import { Link } from '../components/Link';
import { Molecule, useStructure } from '../components/Molecule';
import { MixGroups } from '../components/MixGroups';
import { EnzymeFacts } from '../components/Enzymes';
import { useHasShape } from '../components/StructureViewer';
import { Formula } from '../components/Formula';
import PageHeader, { PAGE_COLUMN, headerAction, headerActionAccent, headerActionSolid } from '../components/PageHeader';
import Segmented from '../components/Segmented';
import { RouteName } from '../components/RouteName';
import { rowBleed } from '../components/SettingsListItem';
import { ElapsedTimeline, Timeline } from '../components/Timeline';
import { ChevronRight, External, Heart, Info, Plus, Share } from '../components/icons';
import { Waiting } from '../components/Waiting';
import { Linked } from '../components/Linked';
import { AiCite, Cite, citeNames, citeSentence, type CiteItem } from '../components/Cite';
import { currentLang, dataText, dataWhole, dateLocale, isZh, roaName, termText, tr } from '../lib/i18n';
import { wordingOf } from '../lib/wording';

/** Hands a page's address over, straight from the tap: the share sheet
 *  where there is one, else the address is copied. */
async function sharePage(title: string, url: string) {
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

/** A link's line. The sync writes a handful of these, in English. */
const linkSays = (d: string) => {
    if (d.startsWith('zh:')) return tr(d.slice(3));
    const m = d.match(/^Structured data on (.+)$/);
    return m ? tr('Structured data on {0}', { 0: m[1] }) : tr(d);
};

const MIX_GROUPS: {
    title: string;
    says: string;statuses: Verdict[];
}[] = [
    {
        title: 'Don’t mix with',
        says: 'Combinations that can cause serious harm.',
        statuses: ['Dangerous', 'Unsafe'],
    },
    {
        title: 'Take care with',
        says: 'Can feel bad or overwhelming. Lower both doses.',
        statuses: ['Caution'],
    },
    {
        title: 'Stronger together',
        says: 'Low risk if you take less of each.',
        statuses: ['Synergy'],
    },
    {
        title: 'Low risk',
        says: 'No harmful interaction known.',
        statuses: ['Low risk', 'Decrease'],
    },
    {
        title: 'Not documented',
        says: 'No source covers these. That doesn’t mean they’re safe.',
        statuses: ['Unknown'],
    },
];


function routesOf(d: Detail): string[] {
    const seen: string[] = [];
    for (const r of [...(d.routeEvidence ?? []), ...d.doseRows, ...d.durationRows]) if (!seen.includes(r.roa)) seen.push(r.roa);
    return seen;
}

/** One entry per name, keeping the most serious status any source gave. */
function dedupe(combos: Combination[]): Combination[] {
    const best = new Map<string, Combination>();
    for (const c of combos) {
        const k = squash(c.substance);
        const prev = best.get(k);
        if (!prev || RANK[c.status] > RANK[prev.status]) best.set(k, c);
    }
    return [...best.values()].sort((a, b) => a.substance.localeCompare(b.substance));
}

/** A row's name in the reader's language: a substance's own, a family's
 *  ("Opioids"), or a name from its list the catalogue doesn't have. */
function mixName(r: MixRow): string {
    if (r.entry) return nameOf(r.entry);
    const t = tr(r.name);
    return t !== r.name ? t : dataText(r.name);
}

/** Ends a line from the data with a full stop if it has none. */
function sentence(s: string) {
    const t = s.trim();
    return /[.!?。！？]$/.test(t) ? t : `${t}${/[\u3000-\u9fff]/.test(t) ? '。' : '.'}`;
}

function cap(s: string) {
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "1 - 2 weeks", "7 days", "2.5 months" as milliseconds, taking the longer
 *  end of a range: when it should surely be back to normal. */
function resetAfter(s?: string): number | null {
    const m = s?.match(/([\d.]+)(?:\s*[-–]\s*([\d.]+))?\s*(hour|day|week|month)/i);
    if (!m) return null;
    const n = parseFloat(m[2] ?? m[1]);
    const unit = { hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 }[m[3].toLowerCase() as 'hour'];
    return Number.isFinite(n) ? n * unit : null;
}

/** What a substance does to the things it binds to: the plain word, and
 *  the pharmacologist's under it where that says more. Said through tr(). */
const ACTS: Record<ActHow, [string, string]> = {
    agonist: ['Activates', 'agonist'],
    'partial agonist': ['Partly activates', 'partial agonist'],
    activator: ['Activates', 'activator'],
    'positive modulator': ['Strengthens', 'positive modulator'],
    inhibitor: ['Inhibits', 'inhibitor'],
    antagonist: ['Blocks', 'antagonist'],
    'inverse agonist': ['Turns down', 'inverse agonist'],
    'negative modulator': ['Weakens', 'negative modulator'],
    blocker: ['Blocks', 'channel blocker'],
    modulator: ['Modulates', ''],
    ligand: ['Binds to', ''],
};

/** The targets as they read in a line: the receptors together, said once
 *  ("5-HT1A, 5-HT2A, Dopamine D2 receptors"), then the rest. */
function targetNames(on: string[]): string[] {
    // In Chinese each is named whole, as the catalogue's words have it.
    if (isZh()) return on.map(termText);
    const receptors = on.filter(t => / receptor$/.test(t)).map(t => t.replace(/ receptor$/, ''));
    const rest = on.filter(t => !/ receptor$/.test(t));
    if (receptors.length) receptors[receptors.length - 1] += receptors.length > 1 ? ' receptors' : ' receptor';
    return [...receptors, ...rest];
}

/** What the body does with a dose: the plain word, and the pharmacologist's under it. Said through tr(). */
const BODY: Record<BodyStep, [string, string]> = {
    absorbed: ['Gets into the blood', 'bioavailability'],
    onset: ['Starts working', 'onset'],
    lasts: ['Lasts', 'duration of action'],
    halfLife: ['Half-life', 'time for half of it to go'],
    brokenDown: ['Broken down', 'metabolism'],
    turnsInto: ['Turns into', 'metabolites'],
    leaves: ['Leaves the body', 'excretion'],
};

const wikipedia = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

/** What a mixture with no one structure is made of (air): each part, its
 *  formula and its share, over a bar of the shares. */
function Parts({ parts, basis }: { parts: NonNullable<Detail['parts']>; basis?: string }) {
    const hans = currentLang() === 'zh-Hans';
    const named = (p: (typeof parts)[number]) => (isZh() ? (hans ? p.zhHans ?? p.zh : p.zh) : '') || p.name;
    const share = (n: number) => `${n.toLocaleString(dateLocale(), { maximumFractionDigits: 2 })}%`;
    return (
        <div className="mt-2">
            <p className="text-sm text-[var(--text)]">
                {parts.map((p, k) => (
                    <React.Fragment key={p.name}>
                        {k > 0 && tr(', ')}
                        {p.id ? <Link to={{ page: 'substance', id: p.id }}>{named(p)}</Link> : named(p)}{' '}
                        <span className="text-xs text-[var(--text-muted)]">
                            <Formula of={p.formula} /> {share(p.share)}
                        </span>
                    </React.Fragment>
                ))}
            </p>
            <div className="mt-1.5 flex h-1.5 w-full max-w-60 overflow-hidden rounded-full bg-[var(--border)]" aria-hidden="true">
                {parts.map((p, k) => (
                    <span
                        key={p.name}
                        style={{ width: `${p.share}%`, minWidth: 2, opacity: 1 - k * 0.22 }}
                        className="h-full bg-[var(--accent)] first:bg-[var(--text-muted)] border-r border-[var(--bg)] last:border-r-0"
                    />
                ))}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-1">{basis ? dataText(basis) : tr('Dry air, by volume.')}</p>
        </div>
    );
}

/** A row of facts: what it's about, a smaller word under it, and what's said. */
function Fact({ about, sub, children }: { about: string; sub?: string; children: React.ReactNode }) {
    return (
        <div className="fact-row">
            <dt>
                {about}
                {sub && <span className="fact-sub block">{sub}</span>}
            </dt>
            <dd>{children}</dd>
        </div>
    );
}

/** What an AI wrote (Detail.ai), in the reader's language. */
function aiSays(t?: AiText): string {
    if (!t) return '';
    const l: string = currentLang();
    if (l === 'en') return t.en;
    return (l === 'zh-Hans' && t.zhHans) || t.zh;
}

/** A source's English in the reader's Chinese, where AI put it there; ''
 *  in English, or where it hasn't. */
function inZh(t?: Translated): string {
    if (!t || !isZh()) return '';
    return (currentLang() === 'zh-Hans' && t.zhHans) || t.zh;
}

/** A passage from a source in the reader's language: the catalogue's own
 *  Chinese for a line written by hand, else AI's translation, else as the
 *  source wrote it. */
function said(q?: Quoted): string {
    if (!q?.text) return '';
    return dataWhole(q.text) || inZh(q.tr) || q.text;
}

function effectName(effect: Detail['subjectiveEffects'][number]) {
    if (currentLang() === 'zh-Hans' && effect.zhHans) return effect.zhHans;
    return isZh() && effect.zh ? effect.zh : dataText(effect.name);
}

function EvidenceNote({ passage }: { passage: Quoted }) {
    return (
        <div className="mt-3 max-w-prose">
            <p className="text-sm leading-relaxed">{said(passage)}</p>
            <Cite items={[{ name: passage.source, url: passage.url }]} />
        </div>
    );
}

/** The line under a source's words that AI put into Chinese. */
function TranslatedNote() {
    return (
        <p className="footnote">
            <span className="ai-tag">AI</span>
            {tr('Translated from the English by AI. It may be wrong.')}
        </p>
    );
}

/** The line under anything an AI wrote, so it's never taken for a source. */
function AiNote({ fact }: { fact?: boolean }) {
    return (
        <AiCite>
            {fact
                ? tr('Written by AI. It may be wrong.')
                : tr('Written by AI because no source had this. It may be wrong, so check before relying on it.')}
        </AiCite>
    );
}

/** Where a quote is from, linked to the place in the article; and where the
 *  rows beside it are from (`figures`: a Wikipedia article's infobox), if
 *  that's somewhere else; and `also`, whatever else the section drew on.
 *  Under a passage AI put into Chinese, a line saying so comes first. */
function QuotedFrom(props: { q: Quoted; figures?: string; also?: CiteItem[] }) {
    const q = props.q;
    const translated = !!q.text && !dataWhole(q.text) && !!inZh(q.tr);
    return (
        <>
            {translated && <TranslatedNote />}
            <Source {...props} />
        </>
    );
}

function Source({ q, figures, also = [] }: { q: Quoted; figures?: string; also?: CiteItem[] }) {
    // Words written by hand for the catalogue (oxygen's), from the sources named.
    if (q.text && q.source && !q.page) return <Cite items={citeNames(q.source).map(i => ({ name: dataText(String(i.name)), url: q.url }))} />;
    const same = !!q.text && q.source === 'Wikipedia' && q.page === figures;
    const items: CiteItem[] = [];
    if (q.text) items.push({ name: q.source === 'PsychonautWiki' ? 'PsychonautWiki' : 'Wikipedia', page: q.page, url: q.url });
    if (figures && !same) items.push({ what: q.text ? tr('Rows') : undefined, name: 'Wikipedia', page: figures, url: wikipedia(figures) });
    return <Cite items={[...items, ...also]} />;
}

/** Up to the first full stop that ends a sentence: not the ones in "e.g.",
 *  "vs." or an initial, nor one with no new sentence after it. */
function firstSentence(s: string) {
    const zhStop = s.indexOf('。');
    if (/[\u3400-\u9fff]/.test(s.slice(0, 8)) && zhStop > 0) return s.slice(0, zhStop + 1);
    const stop = /[.!?]["”’)]*(?=\s+["“‘(]?[A-Z0-9]|\s*$)/g;
    for (let m = stop.exec(s); m; m = stop.exec(s)) {
        if (s[m.index] === '.' && /(?:\b(?:e\.g|i\.e|vs|etc|approx|ca|cf|Dr|St|No|al)|\b[A-Z])$/.test(s.slice(0, m.index))) continue;
        return s.slice(0, m.index + m[0].length).trim();
    }
    return s;
}

/** A warning: its sentence on the warnings' warm sheet with a thin rule
 *  down its side, and where it's from and the report just under it. */
function Advisory({ children, meta }: { children: React.ReactNode; meta?: React.ReactNode }) {
    return (
        <div className="advisory">
            <p className="advisory-text">{children}</p>
            {meta && <div className="advisory-meta">{meta}</div>}
        </div>
    );
}

/** A section's small title, with whatever controls it on the right, as hrt
 *  titles its timeline. */
function SectionTitle({ title, aside }: { title: string; aside?: React.ReactNode }) {
    return (
        <div className="sticky-title flex items-center justify-between gap-3 mb-1">
            <h2 className="text-sm font-medium text-[var(--text)] truncate">{title}</h2>
            {aside}
        </div>
    );
}

export function Substance({ id, index, byId }: { id: string; index: IndexEntry[] | null; byId: Map<string, IndexEntry> }) {
    // Ticking the disclaimer for controlled substances' doses shows them at once.
    useCnDosesShown();
    const { detail, failed, loading } = useDetail(id);
    const saved = useSaved();
    const entry = byId.get(id);
    const reportOn = useFeature('report');

    useEffect(() => {
        if (detail) {
            pushRecent(detail.id);
            document.title = nameOf(detail);
        }
        // Not loaded: without this the title is whatever page was kept last.
        else if (entry) document.title = nameOf(entry);
    }, [detail, entry]);

    const routes = useMemo(() => (detail ? routesOf(detail) : []), [detail]);
    const [route, setRoute] = useState<string | null>(null);
    const [infoOpen, setInfoOpen] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const journal = useJournal();
    const structure = useStructure(id);
    /** The compound drawn, in the reader's language where the catalogue has
     *  its name (咖啡因 for caffeine, shown on tea's page). */
    const structureName = useMemo(() => {
        if (!structure) return '';
        const shown = isZh() ? index?.find(e => e.name.toLowerCase() === structure.name.toLowerCase()) : undefined;
        return shown ? nameOf(shown) : structure.name;
    }, [structure, index]);
    const inkRef = useRef<HTMLParagraphElement>(null);
    /** What the drawing is of, where it isn't the substance itself. */
    const shownNote =
        !structure || !structure.role || structure.role === 'self'
            ? ''
            : structure.role === 'active'
              ? tr('Shown: its main active compound, {0}. ', { 0: structureName })
              : structure.role === 'core'
                ? tr('Shown: the family’s parent structure, {0}. ', { 0: structureName })
                : structure.role === 'example'
                  ? tr('Shown: the family’s best-known member, {0}. ', { 0: structureName })
                  : structure.role === 'unit'
                    ? tr('Shown: the unit its chains are built from, {0}. ', { 0: structureName })
                    : '';
    const hasShape = useHasShape(structure ? structure.cid ?? id : undefined);
    const weight = useWeight();
    /** The amount per kilogram of the reader's weight, or a per-kilogram dose
     *  as an amount; nothing for units that aren't a mass. */
    const weightAside = (unit: string, v: number): React.ReactNode => {
        const mass = unit.split('/')[0].trim();
        const isMass = /^(g|mg|μg|µg)$/.test(mass);
        if (!isMass) return null;
        if (isPerKg(unit)) {
            if (!weight.kg)
                return (
                    <Link to={{ page: 'settings', sub: 'weight' }} className="text-[var(--accent-ink)] no-underline">
                        {tr('Set your body weight to see this as an amount')}
                    </Link>
                );
            return tr('≈ {0} {1} at {2}', { 0: fmtAmount(v * weight.kg), 1: mass, 2: formatWeight(weight.kg, weight.unit) });
        }
        if (!weight.kg) return null;
        return tr('{0} {1}/kg at {2}', { 0: fmtAmount(v / weight.kg), 1: unit, 2: formatWeight(weight.kg, weight.unit) });
    };
    const taps = useRef(0);
    const roa = route && routes.includes(route) ? route : routes[0];
    const volumetricOn = useFeature('volumetric');


    const [matrix, setMatrix] = useState<ComboMatrix>();
    useEffect(() => {
        loadCombos().then(setMatrix, () => {});
    }, []);
    // What it does with each thing people most often take it with, and with
    // what its own sources name: the mix checker's answer for each pair.
    const mix = useMemo<MixRow[]>(() => {
        if (!detail) return [];
        const self = entry ?? byId.get(detail.id);
        if (!self || !index) return dedupe(detail.combinations).map(c => ({ name: c.substance, verdict: c.status, source: c.ai ? 'AI' : undefined }));
        return mixRows(self, detail, matrix, byId, n => resolveName(index, n));
    }, [detail, entry, byId, index, matrix]);

    if (loading)
        return (
            <>
                <PageHeader title={entry?.name ?? ''} backTo />
                <div className={`${PAGE_COLUMN} py-8`}>
                    <Waiting wide />
                </div>
            </>
        );
    // In the list, but its own page didn't come: that's the connection, not
    // the name. Without one, a substance opens only if it's kept on this
    // device (lib/offline.ts).
    if (!detail && entry)
        return (
            <>
                <PageHeader title={nameOf(entry)} backTo />
                <div className={`${PAGE_COLUMN} py-8`}>
                    <p className="text-sm font-semibold">{tr('Couldn’t load this page')}</p>
                    <p className="text-sm text-[var(--text-muted)] mt-1">
                        {tr('Offline, you can only open substances you’ve opened, saved or logged on this device before. Check your connection and try again.')}
                    </p>
                </div>
            </>
        );
    if (failed || !detail)
        return (
            <>
                <PageHeader title={tr('Not found')} backTo />
                <div className={`${PAGE_COLUMN} py-8`}>
                    <p className="text-sm font-semibold">{tr('We don’t have “{0}”', { 0: id })}</p>
                    <p className="text-sm text-[var(--text-muted)] mt-1">
                        {tr('It may be spelled differently here. ')}
                        <Link to={{ page: 'home' }} move="none">
                            {tr('Search')}
                        </Link>
                    </p>
                </div>
            </>
        );

    const evidence = detail.routeEvidence?.find(r => r.roa === roa);
    const reportedDose = evidence?.reportedDose;
    const ruler = reportedDose ? reportedRuler(roa, reportedDose) : null;
    const mixLink = (
        <Link to={{ page: 'mix', ids: [detail.id] }} className={`${headerActionAccent} tap-target -ml-2.5 no-underline`}>
            {tr('Check what it mixes with')}
            <ChevronRight size={15} />
        </Link>
    );
    const dose = detail.doseRows.find(r => r.roa === roa);
    const time = detail.durationRows.find(r => r.roa === roa) ?? (evidence?.phases && { roa, ...evidence.phases });
    // A medicine for the heart, or a hormone, comes as tablets, gel, patches
    // or vials of a set strength, not as a powder to weigh: what's said of
    // scales isn't for it, nor for anything else that comes ready measured.
    const tablets = detail.category === 'Cardiovascular' || detail.category === 'Endocrine' || !!detail.preMeasured;
    // A dose of this, taken this way, is too small for a milligram scale.
    const tooSmall = !tablets && tooSmallToWeigh(dose);
    const isSaved = saved.ids.includes(detail.id);
    // Controlled in mainland China: in Chinese, no street names, and no doses
    // or measuring in a liquid unless the reader has ticked the disclaimer
    // (lib/cnControlled.ts, lib/cnDoses.ts).
    const cnHidden = cnHidesDose(detail.id);
    const cnNoAliases = isZh() && cnControlled(detail.id);
    const aliases = aliasList(detail)
        .filter(a => a && squash(a) !== squash(detail.name));
    // Under its Chinese name, the other Chinese names come first among the
    // others, then the name the sources use, then the names they list. Each
    // is in the writing being read.
    const hans = currentLang() === 'zh-Hans';
    if (cnNoAliases) aliases.splice(0, aliases.length, ...(squash(nameOf(detail)) !== squash(detail.name) ? [detail.name] : []));
    else if (isZh() && (hans ? detail.zhHans ?? detail.zh : detail.zh)) {
        const other = (hans ? detail.zhHansOther ?? detail.zhOther : detail.zhOther) ?? '';
        aliases.unshift(...other.split(',').map(a => a.trim()).filter(Boolean), detail.name);
    }
    const limited = detail.status === 'Limited data';
    // In Chinese, an entry written by hand (water, metformin, the heart
    // medicines) says what its English says, as the catalogue's words put
    // it; else zh.wikipedia's opening in that writing, where it has one;
    // else the English sources'; else, where none has any, an AI's words.
    const handSummary = detail.summary ? dataWhole(detail.summary) : '';
    const zhSummary = (!handSummary && isZh() && (hans ? detail.summaryZhHans ?? detail.summaryZh : detail.summaryZh)) || '';
    // Else the English sources' words, as AI put them into Chinese.
    const trSummary = !handSummary && !zhSummary ? inZh(detail.summaryTr) : '';
    const ai = detail.ai;
    const aiSummary = !zhSummary && !detail.summary ? aiSays(ai?.summary) : '';
    const summary = handSummary || zhSummary || trSummary || detail.summary || aiSummary;
    const whatItIs = describe(
        { category: detail.category, chemicalClass: detail.chemicalClass ?? entry?.chemicalClass ?? '' },
    );

    const safety = [
        detail.toxicity?.length && [tr('Toxicity'), cap(detail.toxicity.map(dataText).join(tr('. ')))],
        detail.addictionPotential && [tr('Addiction'), cap(dataText(detail.addictionPotential))],
        detail.halfLife && [tr('Half-life'), dataText(detail.halfLife)],
        detail.marquis && [tr('Marquis reagent'), dataText(detail.marquis)],
    ].filter(Boolean) as [string, string][];

    const selectRoute = (next: string) => {
        setPicked(null);
        setRoute(next);
    };
    const routePicker =
        routes.length > 1 ? (
            <Segmented
                options={routes.map(r => ({ id: r, label: <RouteName roa={r} swatch={detail.doseRows.find(d => d.roa === r)?.swatch} /> }))}
                value={roa}
                onChange={selectRoute}
                aria-label={tr('How it’s taken')}
            />
        ) : null;

    const muted = 'text-[var(--text-muted)]';
    // A reference entry (from Wikidata) has no doses, unless FreeODwiki gave it some
    // (scripts/freeodwiki.mjs): then it's read as any other, with a word on where they're from.
    const dosed = detail.doseRows.length > 0;
    const reference = (detail.source === 'Wikidata' || detail.status === 'Reference') && !dosed && !detail.routeEvidence?.length;
    const unchecked = detail.doseRows.some(r => r.source === 'FreeODwiki');
    const how = detail.pharmacology;
    const uses = detail.uses;
    const side = detail.sideEffects;
    // AI words only where the sources have none (scripts/ai-fill.mjs).
    const aiHow = how?.text ? '' : aiSays(ai?.pharmacology);
    const aiUses = uses?.text ? '' : aiSays(ai?.uses);
    const aiSide = side?.text ? '' : aiSays(ai?.sideEffects);
    const aiFact = aiSays(ai?.fact);
    const hrt = isHrt(detail.id);

    // What the journal says: the last time it was logged, and whether that's still working.
    const last = historyOf(journal.data.ingestions, detail.id)[0];
    // By the route it was taken; if that isn't documented, the longest any route lasts.
    const lastC = last ? courseForDose(detail.durationRows, last) : null;
    const lastCourse = lastC?.course ?? null;
    const sinceLast = last ? Math.max(1, Math.round((Date.now() - last.time) / 60000)) : 0;
    const stillOn = !!(last && lastCourse && sinceLast < lastCourse.over && last.time <= Date.now());
    const lastAmount = last ? (last.dose != null ? doseText(last) : tr('an unknown amount')) : '';
    // Tolerance from that dose: when it should be gone, if that's still ahead.
    const resetMs = resetAfter(detail.tolerance?.reset);
    const baseline = last && resetMs ? last.time + resetMs : null;
    const baselineText =
        baseline && baseline > Date.now() && !stillOn
            ? tr(' Tolerance should be back to normal around {0}.', { 0: new Date(baseline).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' }) })
            : '';

    return (
        <>
            <PageHeader
                title={nameOf(detail)}
                backTo
                actions={
                    <>
                        {/* Nothing to log of one that's only read about (oxygen, air). */}
                        {!detail.learn && (
                        <button
                            type="button"
                            className={`${headerActionSolid} tap-target`}
                            onClick={() => {
                                // A dose given per kilogram goes in the journal as the amount.
                                const asMg = dose && picked != null && isPerKg(dose.unit) && weight.kg ? convertAmount(picked, dose.unit, 'mg', weight.kg) : null;
                                logFrom({
                                    id: detail.id,
                                    route: roa,
                                    dose: asMg != null ? Math.round(asMg) : (picked ?? undefined),
                                    unit: asMg != null ? 'mg' : dose?.unit ?? ruler?.unit,
                                });
                            }}
                        >
                            <Plus size={16} />
                            {tr('Log')}
                        </button>
                        )}
                        {/* The page's own address, to send: the share sheet on a phone, else copied. */}
                        <button
                            type="button"
                            className={`${headerAction} tap-target max-sm:w-9 max-sm:justify-center max-sm:px-0`}
                            aria-label={tr('Share')}
                            onClick={() =>
                                void sharePage(
                                    nameOf(detail),
                                    // The link says the language it was shared in, and its preview
                                    // follows (worker/index.ts): a bare link previews in 简体中文.
                                    `${location.origin}/s/${detail.id}?lang=${currentLang()}`,
                                )
                            }
                        >
                            <Share size={18} />
                            <span className="max-sm:hidden">{tr('Share')}</span>
                        </button>
                        <button
                            type="button"
                            className={`${isSaved ? headerActionAccent : headerAction} tap-target max-sm:w-9 max-sm:justify-center max-sm:px-0`}
                            aria-pressed={isSaved}
                            aria-label={isSaved ? tr('Saved', undefined, 'bookmark') : tr('Save', undefined, 'bookmark')}
                            onClick={() => saved.toggle(detail.id)}
                        >
                            <Heart size={18} fill={isSaved ? 'currentColor' : 'none'} />
                            <span className="max-sm:hidden">{isSaved ? tr('Saved', undefined, 'bookmark') : tr('Save', undefined, 'bookmark')}</span>
                        </button>
                    </>
                }
            />

            {/* The reading block, as hrt's Overview header: what it is, any
                warning, then the dose read off its rail, and the way on. */}
            <header className="pt-2 pb-5 border-b-(length:--hairline) border-[var(--border)]">
                <div className={PAGE_COLUMN}>
                    <div className="flex items-center gap-4">
                        {hrt && structure ? (
                            // A hormone: its structure in the flag's colours, opening
                            // its structure page like any other. (Five taps on the
                            // line under its name still make a burst.)
                            <Link
                                to={{ page: 'substance', id: detail.id, structure: true }}
                                className="structure-open trans-ink"
                                aria-label={tr('View the structure of {0}', { 0: structureName })}
                            >
                                <Molecule id={detail.id} form={detail.form} size="lg" />
                                {hasShape && <span className="structure-badge" aria-hidden="true">3D</span>}
                            </Link>
                        ) : structure ? (
                            // Tapped, the structure large, and in 3D where it can be.
                            <Link
                                to={{ page: 'substance', id: detail.id, structure: true }}
                                className="structure-open"
                                aria-label={tr('View the structure of {0}', { 0: structureName })}
                            >
                                <Molecule id={detail.id} form={detail.form} size="lg" />
                                {hasShape && <span className="structure-badge" aria-hidden="true">3D</span>}
                            </Link>
                        ) : (
                            <Molecule id={detail.id} form={detail.form} size="lg" />
                        )}
                        <div className="min-w-0">
                            <p className="text-sm text-[var(--text)]">{whatItIs}</p>
                            {hrt && hrtLine(detail.id) && (
                                <p
                                    ref={inkRef}
                                    className="trans-text mt-1 text-xs font-semibold"
                                    onClick={() => {
                                        taps.current += 1;
                                        if (taps.current % 5 === 0) {
                                            sparkleFrom(inkRef.current);
                                            toast(tr('You found it.'));
                                        }
                                    }}
                                >
                                    {hrtLine(detail.id)}
                                </p>
                            )}
                            {aliases.length > 0 && (
                                <p className={`text-xs ${muted} mt-1`}>
                                    {tr('Also called ')}
                                    {aliases.slice(0, 6).join(', ')}
                                </p>
                            )}
                            {detail.formula && (
                                <p className="text-sm text-[var(--text)] mt-1">
                                    {structure ? (
                                        <Link to={{ page: 'substance', id: detail.id, structure: true }} className="formula-open" aria-label={tr('View the structure of {0}', { 0: structureName })}>
                                            <Formula of={detail.formula} />
                                        </Link>
                                    ) : (
                                        <Formula of={detail.formula} />
                                    )}
                                    {detail.molarMass != null && <span className={`text-xs ${muted}`}>{tr(', {0} g/mol', { 0: detail.molarMass })}</span>}
                                </p>
                            )}
                            {detail.cas && (
                                <p className={`text-xs ${muted} mt-0.5`}>
                                    <button
                                        type="button"
                                        className="cas-copy tabular-nums"
                                        aria-label={tr('CAS number {0}, tap to copy', { 0: detail.cas })}
                                        onClick={async () => {
                                            try {
                                                await navigator.clipboard.writeText(detail.cas!);
                                                toast(tr('CAS number copied.'));
                                            } catch {
                                                /* no clipboard: the number is there to read */
                                            }
                                        }}
                                    >
                                        {tr('CAS {0}', { 0: detail.cas })}
                                    </button>
                                </p>
                            )}
                            {cnControlled(detail.id) && <p className="text-xs text-[var(--text)] mt-0.5">{tr('Controlled in mainland China')}</p>}
                            {detail.parts && detail.parts.length > 0 && <Parts parts={detail.parts} basis={detail.partsBasis} />}
                            {!detail.formula && !detail.parts && ai?.contains && ai.contains.length > 0 && (
                                <p className="text-sm text-[var(--text)] mt-1">
                                    {tr('Mainly ')}
                                    {ai.contains.map((c, k) => (
                                        <React.Fragment key={c.id}>
                                            {k > 0 && tr(', ')}
                                            <Link to={{ page: 'substance', id: c.id }}>{(isZh() && c.zh) || c.name}</Link>{' '}
                                            <span className={`text-xs ${muted}`}>
                                                <Formula of={c.formula} />
                                            </span>
                                        </React.Fragment>
                                    ))}
                                </p>
                            )}
                            {!detail.formula && !detail.parts && ai?.contains && ai.contains.length > 0 && (
                                <AiCite className="!mt-2">{tr('Compounds listed by AI; formulas from PubChem.')}</AiCite>
                            )}
                            {shownNote && <p className={`text-xs ${muted} mt-1`}>{shownNote}</p>}
                            {structure && (
                                <Cite
                                    className="!mt-2"
                                    items={
                                        // Drawn here with RDKit: the drawing is RDKit's, the compound PubChem's.
                                        // One PubChem doesn't list has its formula worked out by RDKit too.
                                        structure.drawn && !structure.cid
                                            ? [{ what: detail.formula ? tr('Structure and formula') : tr('Structure'), name: 'RDKit', url: 'https://www.rdkit.org/' }]
                                            : structure.drawn
                                            ? [
                                                  { what: tr('Structure'), name: 'RDKit', url: 'https://www.rdkit.org/' },
                                                  ...(detail.formula
                                                      ? [{ what: detail.cas ? tr('Formula and CAS number') : tr('Formula'), name: 'PubChem', url: `https://pubchem.ncbi.nlm.nih.gov/compound/${structure.cid}` }]
                                                      : []),
                                              ]
                                            : [
                                                  {
                                                      what: detail.cas ? tr('Structure, formula and CAS number') : detail.formula ? tr('Structure and formula') : tr('Structure'),
                                                      name: 'PubChem',
                                                      url: `https://pubchem.ncbi.nlm.nih.gov/compound/${structure.cid}`,
                                                  },
                                              ]
                                    }
                                />
                            )}
                        </div>
                    </div>

                    {last && (
                        <Link
                            to={{ page: 'journal', session: last.id }}
                            className={`mt-4 flex items-start gap-2 text-sm leading-relaxed no-underline ${stillOn ? 'text-[var(--warning)]' : muted}`}
                        >
                            <span>
                                {stillOn
                                    ? lastCourse!.fromHalfLife
                                        ? tr('Probably still in your body: you took {0} {1} ago. By its half-life, it takes about {2} to mostly clear, an estimate.', { 0: lastAmount, 1: formatMinutes(sinceLast), 2: formatMinutes(lastCourse!.over) })
                                        : lastC!.exact
                                        ? tr('Still active: you took {0} {1} ago, and it lasts about {2}.', { 0: lastAmount, 1: formatMinutes(sinceLast), 2: formatMinutes(lastCourse!.over) })
                                        : tr('May still be active: you took {0} {1} ago. There’s no timing data for this route; by other routes, it lasts up to {2}.', { 0: lastAmount, 1: formatMinutes(sinceLast), 2: formatMinutes(lastCourse!.over) })
                                    : tr('You last logged {0} {1}.', { 0: lastAmount, 1: sinceLast < 2880 ? tr('{0} ago', { 0: formatMinutes(sinceLast) }) : tr('on {0}', { 0: new Date(last.time).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' }) }) })}
                                {baselineText}
                            </span>
                        </Link>
                    )}

                    {(limited || unchecked || detail.advisory || detail.warnings?.length) && (
                        <div className="advisories mt-4">
                            {limited && (
                                <Advisory>
                                    {tr('Little is known about this one. Treat any dose as stronger than you expect.')}
                                </Advisory>
                            )}
                            {detail.advisory && <Advisory><Linked text={dataText(detail.advisory)} /></Advisory>}
                            {unchecked && (
                                <Advisory>
                                    {tr('These doses and timings come from FreeODwiki, a community wiki, and no other source here confirms them. Treat them as rough guides and start lower.')}
                                </Advisory>
                            )}
                            {detail.warnings?.map(w => (
                                <Advisory
                                    key={(w.url ?? w.source) + w.text.slice(0, 24)}
                                    meta={
                                        <>
                                            <Cite className="!mt-0" items={[{ name: citeSentence(dataText(w.source)), url: w.url || undefined }]} />
                                            {w.report && (
                                                <Link to={{ page: 'report', id: w.report }} className="advisory-report">
                                                    {tr('Read the full report')}
                                                    <ChevronRight size={14} />
                                                </Link>
                                            )}
                                        </>
                                    }
                                >
                                    <Linked text={dataText(w.text)} />
                                </Advisory>
                            ))}
                        </div>
                    )}

                    {entry && <WithMedicines entry={entry} byId={byId} />}

                    <SongCard id={detail.id} category={detail.category} />

                    {reference && (
                        <p className={`mt-5 text-sm leading-relaxed ${muted} max-w-prose`}>
                            {detail.source !== 'Wikidata' ? tr('No doses are given for it here.') : tr('Reference entry from Wikidata and Wikipedia: what it is, how it works, what it’s used for and known interactions. No doses are given here. If it’s prescribed to you, follow your prescription.')}
                        </p>
                    )}

                    {/* Title row: the title unfolds what the numbers rest on;
                        the route is chosen on the right. */}
                    {detail.learn && (
                        <p className={`mt-5 text-sm leading-relaxed ${muted} max-w-prose`}>
                            {tr('Here to read about, not to log: there’s no dose of it to measure and no curve to draw.')}
                        </p>
                    )}

                    {!reference && !detail.learn && cnHidden && (
                        <div className="mt-6">
                            <p className="text-sm">{tr('Doses aren’t shown for a controlled substance.')}</p>
                            <div className="mt-3"><CnDoseAsk /></div>
                            <div className="mt-3">{mixLink}</div>
                        </div>
                    )}

                    {!reference && !detail.learn && !cnHidden && (
                    <>
                    {/* The routes sit beside the heading while they fit, and take a
                        line of their own under it when there are too many. */}
                    <div className="sticky-title mt-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 mb-4">
                        {evidence && !dose ? (
                            <h2 className="text-sm font-semibold">{tr('How much')}</h2>
                        ) : <button
                            type="button"
                            onClick={() => setInfoOpen(o => !o)}
                            aria-expanded={infoOpen}
                            aria-controls="dose-explainer"
                            className={`tap-target group inline-flex shrink-0 items-center gap-1.5 text-left text-sm ${infoOpen ? 'text-[var(--text)]' : muted} hover:text-[var(--text)]`}
                        >
                            <span className="truncate">{tr('How much')}</span>
                            <Info size={13} className="shrink-0 opacity-70 transition-opacity group-hover:opacity-100" />
                        </button>}
                        {routePicker ?? (evidence && roa !== 'General' && <span className={muted}>{roaName(roa)}</span>)}
                    </div>
                    {(!evidence || dose) && <div
                        id="dose-explainer"
                        className="disclosure"
                        data-open={infoOpen}
                        {...(infoOpen ? {} : { inert: '' })}
                    >
                        <div className="disclosure-inner">
                            <div className="pb-5 space-y-3 text-sm leading-relaxed text-[var(--text-muted)] max-w-prose">
                                {detail.doseBasis && (
                                    <p className="callout text-[var(--text)] font-medium">
                                        <Linked text={sentence(dataText(detail.doseBasis.replace(/^Note:\s*/i, '')))} />
                                    </p>
                                )}
                                {/* Not for a dose measured some other way than by weight (water, in mL), or a tablet. */}
                                {!tablets && (!dose || /^(g|mg|μg|µg)\b/.test(dose.unit)) && (
                                    <p>
                                        {tooSmall
                                            ? tr('A milligram scale is too coarse for a dose of this, so it’s measured as a liquid. Start with a light dose, especially with a new batch.')
                                            : tr('Use a milligram scale. Eyeballing powder is how people get hurt. Start with a light dose, especially with a new batch.')}
                                    </p>
                                )}
                                <Cite className="!mt-0" label={tr('Dose source')} items={citeNames(dose?.source ?? 'PsychonautWiki')} />
                            </div>
                        </div>
                    </div>}

                    {/* What's in this can, where the routes are a drink's cans, or in this tablet (methylphenidate's Concerta). */}
                    {dose?.note && <p className={`mb-4 text-sm leading-relaxed max-w-prose ${muted}`}>{dataText(dose.note)}</p>}
                    {dose ? (
                        <DoseRuler
                            key={detail.id}
                            row={dose}
                            wording={wordingOf(detail)}
                            onPick={setPicked}
                            aside={v => weightAside(dose.unit, v)}
                            label={roa ? roaName(roa) : ''}
                            footer={mixLink}
                        />
                    ) : ruler ? (
                        // The same ruler as LSD's, labelled the same way; the
                        // note under it says the bands are the source's.
                        <DoseRuler
                            key={`${detail.id}-${roa}`}
                            row={ruler}
                            onPick={setPicked}
                            label={roa ? roaName(roa) : ''}
                            footer={mixLink}
                            reported
                        />
                    ) : !evidence && (
                        <p className={`text-sm ${muted}`}>
                            {tr('No dosage is documented for this route.')}
                        </p>
                    )}
                    {reportedDose && (dose || !ruler) && (
                        <dl className="settings-section mt-3">
                            {DOSE_BANDS.map(([key, label]) => reportedDose[key] && (
                                <div className="fact-row" key={key}>
                                    <dt>{tr(label)}</dt>
                                    <dd className="tabular">{reportedDose[key]}</dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    {evidence && <EvidenceNote passage={evidence.amount} />}
                    {evidence?.study && <EvidenceNote passage={evidence.study} />}
                    {dose && tooSmall && volumetricOn && (
                        <Volumetric
                            key={`liquid-${detail.id}`}
                            row={dose}
                            substance={detail.id}
                            name={nameOf(detail)}
                            benzo={/benzodiazepine/i.test(detail.chemicalClass ?? '')}
                        />
                    )}
                    <Absorption rows={detail.doseRows} roa={roa} onPick={selectRoute} />
                    </>
                    )}
                </div>
            </header>

            <main className={`${PAGE_COLUMN} pt-5 pb-10 md:pb-32 flex flex-col gap-10`}>
                {!detail.learn && (
                    <div>
                        {time ? (
                            <Timeline key={`${detail.id}-${roa}`} row={time} wording={wordingOf(detail)} />
                        ) : evidence?.elapsed ? (
                            <ElapsedTimeline row={evidence.elapsed} />
                        ) : (
                            <SectionTitle title={tr('Duration')} />
                        )}
                        {time?.source && <Cite items={[{ name: time.source.name, url: time.source.url }]} />}
                        {evidence && <EvidenceNote passage={evidence.timing} />}
                        {!evidence && !time && <p className={`text-sm ${muted}`}>{tr('No timing is documented for this route.')}</p>}
                    </div>
                )}

                {!detail.learn && (
                <section>
                    <SectionTitle title={tr('Mixing')} />
                    {detail.mixEvidence && <EvidenceNote passage={detail.mixEvidence} />}
                    {mix.length === 0 && !detail.mixEvidence && (
                        <p className={`text-sm ${muted}`}>
                            {tr('No combinations are documented. That doesn’t mean any are safe.')}
                        </p>
                    )}
                    {mix.length > 0 && (
                        <div className="grid gap-5 mt-3">
                            <MixGroups
                                groups={MIX_GROUPS.map(g => ({
                                    ...g,
                                    items: mix
                                        .filter(r => g.statuses.includes(r.verdict))
                                        .sort((a, b) => RANK[b.verdict] - RANK[a.verdict] || mixName(a).localeCompare(mixName(b))),
                                })).filter(g => g.items.length)}
                                self={detail.id}
                                name={mixName}
                            />
                            {(mix.some(r => r.source === 'AI') || mix.some(r => r.source === 'Guess')) && (
                                <div>
                                    {mix.some(r => r.source === 'AI') && (
                                        <p className="footnote">
                                            <span className="ai-tag">AI</span>
                                            {tr('No source covers the pairs marked AI, so AI worked them out from what each one does in the body. They may be wrong.')}
                                        </p>
                                    )}
                                    {mix.some(r => r.source === 'Guess') && (
                                        <p className="footnote">
                                            {tr('Where no source covers a pair, some answers are cautious estimates from what kind of drug each one is.')}
                                        </p>
                                    )}
                                </div>
                            )}
                            <p className={`footnote !mt-0`}>
                                {tr('A substance’s name opens the mix checker, which says where its answer comes from.')}
                            </p>
                            {/* Pairs written by hand from a source (estradiol valerate's, MtF.wiki's). */}
                            {detail.combinations.some(c => c.from) && (
                                <Cite items={[...new Set(detail.combinations.map(c => c.from).filter(Boolean))].map(name => ({ name: name as string }))} />
                            )}
                        </div>
                    )}
                    {/* The metabolic-enzyme (CYP450) layer: which enzymes clear it,
                        and which it slows or speeds for other drugs. */}
                    <EnzymeFacts e={detail} />
                </section>
                )}

                <section>
                    <SectionTitle title={tr('More about {0}', { 0: nameOf(detail) })} />
                    <div className="settings-section">
                        {(summary) && (
                            <Fold
                                title={tr('Introduction')}
                                icon="molecule"
                                hint={(() => {
                                    const first = firstSentence(summary);
                                    return first.length < summary.trim().length - 2 ? first : undefined;
                                })()}
                            >
                                <p className="text-sm max-w-prose" lang={zhSummary || handSummary || trSummary || aiSummary ? undefined : 'en'}><Linked text={summary} /></p>
                                {trSummary && <TranslatedNote />}
                                {aiSummary ? (
                                    <AiNote />
                                ) : zhSummary ? (
                                    <Cite items={[{ name: tr('Chinese Wikipedia') }]} />
                                ) : (
                                    <Cite items={citeNames(detail.summarySources).map(i => ({ name: dataText(String(i.name)), url: detail.helpfulLinks.find(link => link.title === i.name)?.url }))} />
                                )}
                            </Fold>
                        )}
                        {aiFact && (
                            <Fold title={tr('Trivia')} icon="flask" hint={firstSentence(aiFact)}>
                                <p className="text-sm max-w-prose">{aiFact}</p>
                                <AiNote fact />
                            </Fold>
                        )}
                        {(how || aiHow) && (
                            <Fold
                                title={tr('How it works')}
                                icon="question"
                                hint={
                                    !how || aiHow
                                        ? firstSentence(how?.text || aiHow)
                                        : how.text
                                        ? firstSentence(said(how))
                                        : how.acts
                                          ? how.acts.map(a => `${tr(ACTS[a.how][0])} ${targetNames(a.on.slice(0, 3)).join(', ')}`).join('; ')
                                          : (termText(how.kind ?? '') || how.body?.map(r => tr('{0}: {1}', { 0: tr(BODY[r.what][0]), 1: termText(r.says) })).join(tr('. ')))
                                }
                            >
                                {aiHow && <p className="text-sm max-w-prose">{aiHow}</p>}
                                {how && (<>
                                {how.text && <p className="text-sm max-w-prose">{said(how)}</p>}
                                {(how.kind || how.acts) && (
                                    <dl className={how.text || aiHow ? 'mt-2' : undefined}>
                                        {how.kind && <Fact about={tr('Kind of drug')}>{termText(how.kind)}</Fact>}
                                        {how.acts?.map(a => (
                                            <Fact key={a.how} about={tr(ACTS[a.how][0])} sub={ACTS[a.how][1] && tr(ACTS[a.how][1])}>
                                                {/* One name never breaks across lines ("5-" / "HT2A"). */}
                                                <span>
                                                    {targetNames(a.on).map((t, k, all) => (
                                                        <React.Fragment key={t}>
                                                            <span className="whitespace-nowrap">{t}</span>
                                                            {k < all.length - 1 ? ', ' : ''}
                                                        </React.Fragment>
                                                    ))}
                                                </span>
                                            </Fact>
                                        ))}
                                    </dl>
                                )}
                                {how.body && (
                                    <>
                                        <h3 className={`group-heading mb-1 ${how.text || how.kind || how.acts ? 'mt-5' : ''}`}>{tr('In the body')}</h3>
                                        <dl>
                                            {how.body.map(r => (
                                                <Fact key={r.what} about={tr(BODY[r.what][0])} sub={tr(BODY[r.what][1])}>
                                                    {termText(r.says)}
                                                </Fact>
                                            ))}
                                        </dl>
                                    </>
                                )}
                                <QuotedFrom
                                    q={how}
                                    figures={how.figures}
                                    also={
                                        how.acts
                                            ? [
                                                  {
                                                      what: tr('Binding'),
                                                      name: 'Guide to Pharmacology',
                                                      url: `https://www.guidetopharmacology.org/GRAC/LigandDisplayForward?ligandId=${how.guide}`,
                                                  },
                                              ]
                                            : undefined
                                    }
                                />
                                </>)}
                                {aiHow && <AiNote />}
                            </Fold>
                        )}
                        {(uses || aiUses) && (
                            <Fold
                                title={tr('What it’s used for')}
                                icon={Route.oral}
                                hint={
                                    !uses || aiUses
                                        ? firstSentence(uses?.text || aiUses)
                                        : uses.text
                                        ? firstSentence(said(uses))
                                        : uses.treats
                                          ? cap(uses.treats.slice(0, 4).map(termText).join(tr(', ')))
                                          : uses.brands
                                            ? tr('Sold as {0}', { 0: uses.brands })
                                            : termText(uses.routes ?? "")
                                }
                            >
                                {aiUses && <p className="text-sm max-w-prose">{aiUses}</p>}
                                {uses && (<>
                                {uses.text && <p className="text-sm max-w-prose">{said(uses)}</p>}
                                {uses.recreational && <p className="text-sm max-w-prose mt-3">{dataWhole(uses.recreational) || inZh(uses.recreationalTr) || uses.recreational}</p>}
                                {(uses.treats || uses.brands || uses.routes) && (
                                    <dl className={uses.text || aiUses ? 'mt-2' : undefined}>
                                        {uses.treats && <Fact about={tr('Listed as a treatment for')}>{cap(uses.treats.map(termText).join(tr(', ')))}</Fact>}
                                        {uses.brands && <Fact about={tr('Sold as')}>{uses.brands}</Fact>}
                                        {uses.routes && <Fact about={tr('Taken')}>{termText(uses.routes)}</Fact>}
                                    </dl>
                                )}
                                <QuotedFrom q={uses} figures={uses.figures} also={uses.treats ? [{ what: tr('Treats'), name: 'Wikidata' }] : undefined} />
                                </>)}
                                {aiUses && <AiNote />}
                            </Fold>
                        )}
                        {(side || aiSide) && (
                            <Fold
                                title={tr('Side effects')}
                                icon="caution"
                                hint={
                                    !side || aiSide
                                        ? firstSentence(side?.text || aiSide)
                                        : side.text
                                        ? firstSentence(said(side))
                                        : [side.addiction && tr('Addiction: {0}', { 0: dataText(side.addiction) }), side.dependence && tr('Dependence: {0}', { 0: dataText(side.dependence) })].filter(Boolean).join(tr('. '))
                                }
                            >
                                {aiSide && <p className="text-sm max-w-prose">{aiSide}</p>}
                                {side && (<>
                                {side.text && <p className="text-sm max-w-prose">{said(side)}</p>}
                                {(side.addiction || side.dependence) && (
                                    <dl className={side.text || aiSide ? 'mt-2' : undefined}>
                                        {side.addiction && (
                                            <Fact about={tr('Addiction')} sub={tr('how likely')}>
                                                {dataText(side.addiction)}
                                            </Fact>
                                        )}
                                        {side.dependence && (
                                            <Fact about={tr('Dependence')} sub={tr('how likely')}>
                                                {dataText(side.dependence)}
                                            </Fact>
                                        )}
                                    </dl>
                                )}
                                <QuotedFrom q={side} figures={side.figures} />
                                </>)}
                                {aiSide && <AiNote />}
                            </Fold>
                        )}
                        {safety.length > 0 && (
                            <Fold title={tr('Safety')} icon="shield" hint={safety.map(([k, v]) => tr('{0}: {1}', { 0: k, 1: v.replace(/[.。]\s*$/, '') })).join(tr('. '))}>
                                <dl>
                                    {safety.map(([k, v]) => (
                                        <div className="fact-row" key={k}>
                                            <dt>{k}</dt>
                                            <dd>{v}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </Fold>
                        )}
                        {/* What a medicine's own label warns of, in full (gabapentin's, from its leaflet). */}
                        {detail.labelWarnings?.length ? (
                            <Fold title={tr('Label')} icon="leaflet" hint={firstSentence(dataText(detail.labelWarnings[0].text))}>
                                <div className="advisories">
                                    {detail.labelWarnings.map((w, i, all) => (
                                        <Advisory
                                            key={w.text.slice(0, 24)}
                                            meta={i === all.length - 1 || all[i + 1].source !== w.source ? <Cite className="!mt-0" items={[{ name: citeSentence(dataText(w.source)), url: w.url || undefined }]} /> : undefined}
                                        >
                                            <Linked text={dataText(w.text)} />
                                        </Advisory>
                                    ))}
                                </div>
                            </Fold>
                        ) : null}
                        {detail.availability && detail.availability.length > 0 && (
                            <Fold title={tr('Where it’s sold')} hint={detail.availability.map(a => dataText(a.where)).join(tr(', '))}>
                                <div className="grid gap-5">
                                    {detail.availability.map(a => (
                                        <div key={a.where}>
                                            <h3 className="text-sm font-medium">{dataText(a.where)}</h3>
                                            <p className="text-sm max-w-prose mt-1"><Linked text={dataText(a.rule)} /></p>
                                            <Cite className="!mt-2" items={[{ name: dataText(a.source), url: a.url }]} />
                                        </div>
                                    ))}
                                </div>
                            </Fold>
                        )}
                        {(detail.toleranceEvidence || detail.tolerance?.buildUp || detail.tolerance?.reset) && (
                            <Fold
                                title={tr('Tolerance')}
                                icon="chart"
                                hint={
                                    detail.tolerance?.reset
                                        ? /\d/.test(detail.tolerance.reset)
                                            ? tr('Back to normal after about {0}', { 0: dataText(detail.tolerance.reset) })
                                            : dataText(detail.tolerance.reset)
                                        : undefined
                                }
                            >
                                <dl>
                                    {detail.tolerance?.buildUp && (
                                        <div className="fact-row">
                                            <dt>{tr('Builds up')}</dt>
                                            <dd>{cap(dataText(detail.tolerance.buildUp))}</dd>
                                        </div>
                                    )}
                                    {detail.tolerance?.reset && (
                                        <div className="fact-row">
                                            <dt>{tr('Back to normal')}</dt>
                                            <dd>
                                                {/\d/.test(detail.tolerance.reset)
                                                    ? tr('After about {0}', { 0: dataText(detail.tolerance.reset) })
                                                    : dataText(detail.tolerance.reset)}
                                            </dd>
                                        </div>
                                    )}
                                    {detail.tolerance?.crossTolerances?.map(c => (
                                        <div className="fact-row" key={c.group}>
                                            <dt>{tr('Cross-tolerance')}</dt>
                                            <dd>{c.items.map(dataText).join(tr(', '))}</dd>
                                        </div>
                                    ))}
                                </dl>
                                {detail.toleranceEvidence && <EvidenceNote passage={detail.toleranceEvidence} />}
                            </Fold>
                        )}
                        {(detail.subjectiveEffects.length > 0 || detail.effectsEvidence) && (
                            <Fold
                                title={tr('Subjective effects')}
                                icon="person"
                                hint={(() => {
                                    const shown = detail.subjectiveEffects.slice(0, 4).map(effectName).join(tr(', '));
                                    const rest = detail.subjectiveEffects.length - 4;
                                    return rest > 0 ? tr('{0} and {1} more', { 0: shown, 1: rest }) : shown;
                                })()}
                            >
                                {detail.effectsEvidence && <EvidenceNote passage={detail.effectsEvidence} />}
                                {detail.subjectiveEffects.length > 0 && <ul className="effect-list">
                                    {detail.subjectiveEffects.map(e => (
                                        <li key={e.name}>
                                            {e.url ? (
                                                <a href={e.url} target="_blank" rel="noreferrer">
                                                    {effectName(e)}
                                                </a>
                                            ) : (
                                                effectName(e)
                                            )}
                                        </li>
                                    ))}
                                </ul>}
                            </Fold>
                        )}
                        {(detail.helpfulLinks.length > 0 || detail.citations.length > 0) && (
                            <Fold title={tr('Sources and further reading')} icon="report">
                                {detail.helpfulLinks.length > 0 && (
                                    <div className="settings-section">
                                        {/* The zh.wikipedia article, for a reader in Chinese only, in
                                            their own writing, and first. */}
                                        {[...detail.helpfulLinks]
                                            .filter(l =>
                                                l.description.startsWith('zh:')
                                                    ? isZh() && l.url.includes(currentLang() === 'zh-Hans' ? '/zh-cn/' : '/zh-tw/')
                                                    : true,
                                            )
                                            .sort((a, b) => Number(b.description.startsWith('zh:')) - Number(a.description.startsWith('zh:')))
                                            .map(l => (
                                            <a
                                                key={l.url}
                                                href={l.url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className={`w-full min-h-14 flex items-center gap-3 py-3 text-[var(--text)] no-underline ${rowBleed}`}
                                            >
                                                <span className="flex-1 min-w-0">
                                                    <span className="block text-sm font-medium">{dataText(l.title)}</span>
                                                    <span className={`block text-xs ${muted} mt-0.5`}>{linkSays(l.description)}</span>
                                                </span>
                                                <External size={18} className={muted} />
                                            </a>
                                        ))}
                                    </div>
                                )}
                                {detail.citations.length > 0 && (
                                    <>
                                        <h3 className="group-heading mt-5 mb-2">{tr('Research')}</h3>
                                        <ol className="cites">
                                            {detail.citations.map((c, k) => (
                                                <li key={`${k}-${c.title}`}>
                                                    {c.url ? (
                                                        <a href={c.url} target="_blank" rel="noreferrer">
                                                            {c.title}
                                                        </a>
                                                    ) : (
                                                        c.title
                                                    )}
                                                </li>
                                            ))}
                                        </ol>
                                    </>
                                )}
                            </Fold>
                        )}
                    </div>
                </section>

                {/* 3,000 pages put together by scripts: some of it will be
                    wrong, and the reader who notices is the one who can say. */}
                {reportOn && <p className="footnote">
                    <a
                        href={`${REPO}/issues/new?title=${encodeURIComponent(`${detail.name}: `)}&body=${encodeURIComponent(`Page: ${SITE.origin}/s/${detail.id}\n\nWhat is wrong:\n\nWhere it says otherwise (a link, if you have one):\n`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {tr('A mistake on this page can be reported on GitHub')}
                    </a>
                </p>}
            </main>
        </>
    );
}
