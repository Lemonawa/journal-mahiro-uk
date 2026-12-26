import { useEffect, useMemo, useState } from 'react';
import { DangerAsk } from '../components/DangerAsk';
import { Link } from '../components/Link';
import { Molecule } from '../components/Molecule';
import { PackEditor } from '../components/PackForm';
import PageHeader, { PAGE_COLUMN, headerAction, headerActionAccent } from '../components/PageHeader';
import { rowBleed } from '../components/SettingsListItem';
import { ChevronRight, Close, Plus } from '../components/icons';
import { useAccount } from '../lib/account';
import { fmtAmount, nameOf, unitText, type IndexEntry } from '../lib/data';
import { roaName, tr } from '../lib/i18n';
import { VERDICT } from '../lib/mix';
import { packsOf, usePerson, type Pack } from '../lib/person';
import { useKept } from '../lib/spring';
import { toPageTop } from '../lib/scroll';
import { useIndex } from '../lib/useIndex';
import { useMedicinePairs } from './Medicines';

/* Settings, Dose packs: manage bundles of medicines or doses regularly taken
   together (morning meds, bedtime pack, etc.) away from the logging flow. */

const muted = 'text-[var(--text-muted)]';

function PackCard({
    pack,
    byId,
    onEdit,
    onDelete,
}: {
    pack: Pack;
    byId: Map<string, IndexEntry>;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const [asking, setAsking] = useState(false);
    const entries = useMemo(() => {
        const seen = new Set<string>();
        const out: IndexEntry[] = [];
        for (const item of pack.items) {
            const e = byId.get(item.substance);
            if (e && !seen.has(e.id)) {
                seen.add(e.id);
                out.push(e);
            }
        }
        return out;
    }, [pack.items, byId]);
    const pairs = useMedicinePairs(entries);

    return (
        <section className="mt-7">
            <div className="mb-1 flex items-baseline justify-between gap-3">
                <h2 className="group-heading">{pack.name}</h2>
                <span className="flex items-center gap-4 text-xs">
                    <button type="button" className="link-button !text-[var(--text-muted)]" onClick={onEdit}>
                        {tr('Edit')}
                    </button>
                    <button type="button" className="link-button !text-[var(--text-muted)]" onClick={() => setAsking(a => !a)}>
                        {tr('Delete')}
                    </button>
                </span>
            </div>
            <div className="settings-section">
                {pack.items.map((item, idx) => {
                    const e = byId.get(item.substance);
                    const shown = e ? nameOf(e) : item.name;
                    const doseStr = item.dose != null ? `${item.estimate ? '~' : ''}${fmtAmount(item.dose)} ${unitText(item.unit)}` : '—';
                    return (
                        <div key={`${item.substance}-${idx}`} className="flex min-h-12 items-center gap-3 py-2">
                            {e && <Molecule id={e.id} form={e.form} size="xs" />}
                            <div className="min-w-0 flex-1">
                                {e ? (
                                    <Link to={{ page: 'substance', id: e.id }} className="block truncate text-sm font-medium text-[var(--text)] no-underline">
                                        {shown}
                                    </Link>
                                ) : (
                                    <span className="block truncate text-sm font-medium text-[var(--text)]">{shown}</span>
                                )}
                                <span className={`block text-xs ${muted}`}>{roaName(item.route)}</span>
                            </div>
                            <span className={`shrink-0 text-sm tabular-nums ${muted}`}>{doseStr}</span>
                        </div>
                    );
                })}
                {pairs.map(p => {
                    const v = VERDICT[p.verdict];
                    return (
                        <Link
                            key={`${p.a.id}+${p.b.id}`}
                            to={{ page: 'mix', ids: [p.a.id, p.b.id] }}
                            className={`w-full min-h-11 flex items-center gap-3 py-2 text-start no-underline ${rowBleed}`}
                        >
                            <span className="min-w-0 flex-1 text-xs text-[var(--text-muted)]">
                                {nameOf(p.a)} + {nameOf(p.b)}
                            </span>
                            <span className={`shrink-0 text-xs font-semibold tone-${v.tone}`}>{tr(v.label)}</span>
                            <ChevronRight size={15} className={`${muted} shrink-0 opacity-70`} />
                        </Link>
                    );
                })}
            </div>
            {pairs.length > 0 && (
                <p className={`mt-2 text-xs ${muted}`}>
                    {tr('What the sources say about taking these together. If they were prescribed together, that was your prescriber’s call. Don’t stop either one because of this; ask your prescriber.')}
                </p>
            )}
            {asking && (
                <DangerAsk
                    className="mt-3"
                    title={tr('Delete “{0}”?', { 0: pack.name })}
                    message={tr('Doses you’ve already logged stay in your journal.')}
                    action={tr('Delete')}
                    onKeep={() => setAsking(false)}
                    onConfirm={() => {
                        onDelete();
                        setAsking(false);
                    }}
                />
            )}
        </section>
    );
}

export function PacksPage() {
    const { index, byId } = useIndex();
    const { person, savePack, removePack } = usePerson();
    const { account } = useAccount();
    const [editing, setEditing] = useState<Pack | 'new' | null>(null);
    const [openSeq, setOpenSeq] = useState(0);
    const open = editing !== null;
    const editorKept = useKept(open);
    const [lastDraft, setLastDraft] = useState<Pack | 'new' | null>(null);
    useEffect(() => {
        if (editing !== null) setLastDraft(editing);
    }, [editing]);
    const openEditor = (target: Pack | 'new') => {
        setOpenSeq(n => n + 1);
        setEditing(target);
    };

    useEffect(() => {
        document.title = tr('Dose packs');
    }, []);

    const packs = useMemo(() => packsOf(person), [person]);
    const current = editing ?? lastDraft;

    return (
        <div className="relative md:pb-32">
            <PageHeader
                backTo
                title={tr('Dose packs')}
                actions={
                    <button
                        type="button"
                        className={`${open ? headerAction : headerActionAccent} tap-target`}
                        aria-expanded={open}
                        onClick={() => (open ? setEditing(null) : openEditor('new'))}
                    >
                        {open ? <Close size={16} /> : <Plus size={16} />}
                        {open ? tr('Close') : tr('New pack')}
                    </button>
                }
            />
            <div className={`${PAGE_COLUMN} mt-3 pb-10`}>
                <p className={`text-sm ${muted} mb-4`}>
                    {tr('Group doses you regularly take together, such as morning or bedtime medicines. When you log in the journal, you can pick a pack and log them all at once.')}
                </p>

                <div className="disclosure disclosure-bleed" data-open={open} {...(open ? {} : { inert: '' })}>
                    <div className="disclosure-inner">
                        {editorKept && current && (
                            <div className="pt-1 pb-6">
                                <PackEditor
                                    key={`${openSeq}:${current === 'new' ? 'new' : current.id}`}
                                    index={index}
                                    byId={byId}
                                    initial={current === 'new' ? undefined : { id: current.id, name: current.name, items: current.items }}
                                    onSave={saved => {
                                        savePack(saved);
                                        setEditing(null);
                                    }}
                                    onCancel={() => setEditing(null)}
                                />
                            </div>
                        )}
                    </div>
                </div>

                {packs.length === 0 && !open ? (
                    <div className="pt-4">
                        <p className={`text-sm ${muted}`}>{tr('No dose packs yet.')}</p>
                        <button type="button" className="btn-primary mt-4" onClick={() => openEditor('new')}>
                            {tr('New pack')}
                        </button>
                    </div>
                ) : (
                    packs.map(pack => (
                        <PackCard
                            key={pack.id}
                            pack={pack}
                            byId={byId}
                            onEdit={() => {
                                openEditor(pack);
                                toPageTop();
                            }}
                            onDelete={() => {
                                if (editing && editing !== 'new' && editing.id === pack.id) setEditing(null);
                                removePack(pack.id);
                            }}
                        />
                    ))
                )}

                <p className={`mt-8 text-xs ${muted}`}>
                    {account
                        ? tr('Stored in this browser and, encrypted, in your account.')
                        : tr('Kept in this browser only.')}
                </p>
            </div>
        </div>
    );
}
