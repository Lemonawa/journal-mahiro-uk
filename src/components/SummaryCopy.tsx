import { useState } from 'react';
import { useJournal } from '../lib/journal';
import { doseText, fmtDose, unitText, nameOf as shownName, type IndexEntry } from '../lib/data';
import { roaName, tr } from '../lib/i18n';
import { toast } from '../lib/eggs';
import { summaryComma, summaryText } from '../lib/summary';
import Switch from './Switch';
import { Copy } from './icons';

/* The last days as plain text, to copy out and think over somewhere else
   (lib/summary.ts): a row for each stretch of days, copied at a press.
   Nothing typed by hand is in it unless the switch under them says so. */

const muted = 'text-[var(--text-muted)]';
const SPANS = [7, 30] as const;

export function SummaryCopy({ byId, now }: { byId: Map<string, IndexEntry>; now: number }) {
    const { data } = useJournal();
    const [words, setWords] = useState(false);
    // The text of the stretch that couldn't be put on the clipboard, shown to be selected by hand.
    const [shown, setShown] = useState<string>();

    const textOf = (days: number) => {
        const c = summaryComma();
        const name = (i: { substance: string; name: string }) => (byId.get(i.substance) && shownName(byId.get(i.substance)!)) || i.name || i.substance;
        return summaryText(data, {
            days,
            now,
            words,
            name,
            dose: i => `${name(i)} ${doseText(i)}${i.route ? `${c}${roaName(i.route)}` : ''}`,
            sum: (total, unit) => `${fmtDose(total)} ${unitText(unit)}`,
        });
    };

    const copy = async (days: number) => {
        const text = textOf(days);
        try {
            await navigator.clipboard.writeText(text);
            setShown(undefined);
            toast(tr('Copied'));
        } catch {
            setShown(text);
        }
    };

    return (
        <section className="mt-9">
            <h2 className="group-heading mb-1">{tr('Summary')}</h2>
            <div className="settings-section">
                {SPANS.map(days => (
                    <button key={days} type="button" className="flex min-h-12 w-full items-center gap-3 py-2.5 text-start" onClick={() => copy(days)}>
                        <span className="min-w-0 flex-1 text-sm text-[var(--text)]">{tr('Copy the last {0} days', { 0: days })}</span>
                        <Copy size={16} className={`${muted} shrink-0 opacity-70`} />
                    </button>
                ))}
                <div className="flex min-h-12 items-center justify-between gap-3 py-2.5">
                    <label htmlFor="summary-words" className="text-sm text-[var(--text)]">
                        {tr('With my notes')}
                    </label>
                    <Switch id="summary-words" checked={words} onChange={setWords} />
                </div>
            </div>
            {shown && (
                <pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-[var(--border)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text)] select-text font-[inherit] tabular-nums">
                    {shown}
                </pre>
            )}
        </section>
    );
}
