import type { ReactNode } from 'react';
import { useWeights } from '../lib/journal';
import { useWeight } from '../lib/store';
import { dateLocale, tr } from '../lib/i18n';
import { Link } from './Link';
import { ChevronRight } from './icons';
import { Odometer } from './Odometer';
import { RollText } from './RollText';
import { WeightChart, type RangeId } from './WeightLog';

/* The journal's first tab, after PsychonautWiki Journal's: the session
   going on (only here, not under Log), then the numbers that
   were the Stats tab: sessions over time and a card a substance, and last
   the weight on a chart over the same range (OverviewWeight). Each
   thing is in one place only: the session list is Log's, a substance's
   tolerance in detail the Tolerance tab's. */

const muted = 'text-[var(--text-muted)]';
const LB_PER_KG = 2.20462;

const dayText = (t: number) =>
    new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });

export function JournalOverview({
    current,
    stats,
}: {
    now: number;
    /** The session going on, with its curve and what goes with it. */
    current: ReactNode;
    /** Sessions over a span, the most used and each substance. */
    stats: ReactNode;
}) {
    return (
        <div>
            {current}

            {stats}
        </div>
    );
}

/** Overview's last section: the latest weight as a big number, opening the
    Weight tab, over its chart for the page's range. */
export function OverviewWeight({ range }: { range: RangeId }) {
    const { weights } = useWeights();
    const { unit } = useWeight();
    const latest = weights[weights.length - 1];
    if (!latest) return null;
    const shown = (Math.round((unit === 'lb' ? latest.kg * LB_PER_KG : latest.kg) * 10) / 10).toFixed(1);
    return (
        <section className="mt-9">
            <h2 className="group-heading mb-1">{tr('Weight')}</h2>
            <Link to={{ page: 'journal', view: 'weight' }} className="flex items-baseline gap-2 no-underline">
                <span className="inline-flex items-baseline gap-[0.25em] text-[var(--text)]">
                    <span className="font-display font-light text-[2.5rem] leading-none tracking-[-0.03em] tabular-nums">
                        <Odometer value={Number(shown)} decimals={1} places={shown.length - 1} bounce />
                    </span>
                    <RollText dir={unit === 'lb' ? 1 : -1} className="text-sm" text={unit} />
                </span>
                <RollText dir={1} className={`flex-1 min-w-0 truncate text-sm ${muted}`} text={dayText(latest.time)} />
                <ChevronRight size={16} className={`${muted} shrink-0 self-center opacity-70 rtl:-scale-x-100`} />
            </Link>
            <div className="mt-4">
                <WeightChart weights={weights} unit={unit} range={range} />
            </div>
        </section>
    );
}
