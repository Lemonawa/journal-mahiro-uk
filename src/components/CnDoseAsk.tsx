import { useId, useState } from 'react';
import { tr } from '../lib/i18n';
import { setCnDosesShown } from '../lib/cnDoses';

/** Under "doses aren't shown", the way to see them anyway: a disclaimer to
 *  tick before the doses of controlled substances are shown on this device. */
export function CnDoseAsk() {
    const [open, setOpen] = useState(false);
    const [agreed, setAgreed] = useState(false);
    const id = useId();
    if (!open)
        return (
            <button type="button" className="tap-target -ml-2.5 px-2.5 text-sm text-[var(--accent)]" onClick={() => setOpen(true)}>
                {tr('Show doses')}
            </button>
        );
    return (
        <div className="max-w-prose rounded-[var(--radius-md)] border-(length:--hairline) border-[var(--border)] p-4 text-sm leading-relaxed">
            <p>{tr('This substance is controlled in mainland China. The doses are compiled from published literature and harm reduction sources for scientific research only. They are not medical advice, and they do not mean that using it is lawful or safe.')}</p>
            <p className="mt-2">{tr('Individual differences, tolerance, interactions with other drugs and unknown purity can each change the actual risk considerably.')}</p>
            <label htmlFor={id} className="mt-4 flex cursor-pointer items-start gap-2.5">
                <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
                <span>{tr('I have read this statement, understand the legal and health risks involved, and will use this information for scientific research only.')}</span>
            </label>
            <div className="mt-4 flex gap-2">
                <button type="button" className="btn-primary" disabled={!agreed} onClick={() => setCnDosesShown(true)}>
                    {tr('Show doses')}
                </button>
                <button type="button" className="btn-outline" onClick={() => setOpen(false)}>
                    {tr('Cancel')}
                </button>
            </div>
        </div>
    );
}
