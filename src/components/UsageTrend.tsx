import { useMemo } from 'react';
import { colorOf, useJournal } from '../lib/journal';
import { fmtDose } from '../lib/data';
import { dateLocale, tr } from '../lib/i18n';
import { DAY, RECENT_WEEKS, WEEKS, trendOf, type Change, type Trend } from '../lib/intervals';

/* How often a substance is used lately, and how much a week, on its
   history: its Interval chart and Weekly amount line. The numbers come from
   lib/intervals.ts; Overview's cards show the gap lately in one line. */

const muted = 'text-[var(--text-muted)]';
/** Gaps clearly shorter than before are the one thing here worth a colour. */
export const SHORTER = 'text-[oklch(58%_0.15_25)] dark:text-[oklch(72%_0.14_25)]';

const tone = (c: Change) => (c === 'shorter' ? SHORTER : muted);
export const dayNumber = (d: number) => (d < 1 ? '<1' : fmtDose(Math.round(d * 10) / 10));
const daysText = (d: number | null) => (d == null ? '–' : tr('{0} days', { 0: dayNumber(d) }));
const shortDay = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });

/* ── a substance's history ──────────────────────────────────────────── */

const CHANGE_LONG: Record<Change, () => string> = {
    shorter: () => tr('Interval shorter'),
    longer: () => tr('Interval longer'),
    same: () => tr('Interval steady'),
};

/** One substance's last twelve weeks: the average gap lately and before,
 *  each gap as a point (days since the use before), and the amount a week. */
export function SubstanceInterval({ id, now }: { id: string; now: number }) {
    const { data } = useJournal();
    const t: Trend = useMemo(() => trendOf(data.ingestions, id, now), [data.ingestions, id, now]);
    const color = colorOf(data, id);
    if (t.uses.length < 2 || !t.gaps.length) return null;
    const recentWeeks = t.weeks.slice(-RECENT_WEEKS);
    const figures: [string, string][] = [
        [daysText(t.recent), tr('Interval, last 4 weeks')],
        [daysText(t.before), tr('Interval before')],
        t.unit
            ? [`${fmtDose(recentWeeks.reduce((a, w) => a + w.amount, 0) / RECENT_WEEKS)} ${t.unit}`, tr('A week, last 4 weeks')]
            : [fmtDose(recentWeeks.reduce((a, w) => a + w.uses, 0) / RECENT_WEEKS), tr('Uses a week, last 4 weeks')],
    ];

    const W = 340;
    const H = 132;
    const top = Math.max(7, Math.ceil(Math.max(...t.gaps.map(g => g.days)) / 7) * 7);
    const gx = (time: number) => 8 + ((time - t.from) / (now - t.from)) * (W - 16);
    const gy = (d: number) => 20 + (1 - d / top) * (H - 40);
    const step = top > 28 ? 14 : 7;
    const split = now - RECENT_WEEKS * 7 * DAY;
    const path = t.gaps.map((g, k) => `${k ? 'L' : 'M'}${gx(g.time).toFixed(1)},${gy(g.days).toFixed(1)}`).join(' ');

    const value = (w: Trend['weeks'][number]) => (t.unit ? w.amount : w.uses);
    const peak = Math.max(1, ...t.weeks.map(value));
    const last = t.weeks[t.weeks.length - 1];
    const LH = 112;
    const wx = (k: number) => 14 + (k / (WEEKS - 1)) * (W - 28);
    const wy = (v: number) => LH - 8 - (v / peak) * (LH - 32);
    const line = t.weeks.map((w, k) => `${k ? 'L' : 'M'}${wx(k).toFixed(1)},${wy(value(w)).toFixed(1)}`).join(' ');

    return (
        <>
            <section className="mb-9">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                    <h2 className="group-heading">{tr('Interval')}</h2>
                    <span className={`text-xs font-medium ${tone(t.change)}`}>{CHANGE_LONG[t.change]()}</span>
                </div>
                <div className="mb-5 grid grid-cols-3 gap-3">
                    {figures.map(([v, l]) => (
                        <div key={l} className="min-w-0">
                            <div className="truncate font-display text-[1.5rem] font-light leading-tight tracking-[-0.02em] tabular-nums text-[var(--text)] max-sm:text-[1.25rem]">{v}</div>
                            <div className={`mt-0.5 text-xs ${muted}`}>{l}</div>
                        </div>
                    ))}
                </div>
                <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={tr('Days between uses')}>
                    <rect x={gx(split)} y={6} width={gx(now) - gx(split)} height={H - 22} fill={`color-mix(in oklch, ${color} 8%, transparent)`} />
                    {Array.from({ length: top / step + 1 }, (_, k) => k * step).map(d => (
                        <g key={d}>
                            <line x1={8} x2={W - 8} y1={gy(d)} y2={gy(d)} stroke="var(--chart-grid)" strokeWidth={1} />
                            {d > 0 && (
                                <text x={W - 8} y={gy(d) - 4} textAnchor="end" fontSize={10} fill="var(--text-muted)">
                                    {tr('{0} days', { 0: d })}
                                </text>
                            )}
                        </g>
                    ))}
                    <path d={path} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
                    {t.gaps.map(g => (
                        <circle key={g.time} cx={gx(g.time)} cy={gy(g.days)} r={3.2} fill={color} />
                    ))}
                    <text x={8} y={H - 2} fontSize={10} fill="var(--text-muted)">{shortDay(t.from)}</text>
                    <text x={gx(split) + 4} y={H - 2} fontSize={10} fill="var(--text-muted)">{tr('Last 4 weeks')}</text>
                    <text x={W - 8} y={H - 2} textAnchor="end" fontSize={10} fill="var(--text-muted)">{tr('Today')}</text>
                </svg>
            </section>

            <section className="mb-9">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                    <h2 className="group-heading">{t.unit ? tr('Weekly amount') : tr('Uses a week')}</h2>
                    <span className={`text-xs ${muted}`}>{tr('Last 12 weeks')}</span>
                </div>
                <svg viewBox={`0 0 ${W} ${LH}`} className="block w-full" role="img" aria-label={t.unit ? tr('Weekly amount') : tr('Uses a week')}>
                    <rect x={wx(WEEKS - RECENT_WEEKS) - 6} y={6} width={wx(WEEKS - 1) - wx(WEEKS - RECENT_WEEKS) + 12} height={LH - 12} fill={`color-mix(in oklch, ${color} 8%, transparent)`} />
                    <line x1={8} x2={W - 8} y1={wy(0)} y2={wy(0)} stroke="var(--chart-grid)" strokeWidth={1} />
                    <path d={line} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
                    {t.weeks.map((w, k) => (
                        <circle key={w.start} cx={wx(k)} cy={wy(value(w))} r={value(w) ? 3.2 : 2.2} fill={value(w) ? color : 'var(--chart-grid)'} />
                    ))}
                    {value(last) > 0 && (
                        <text x={wx(WEEKS - 1)} y={wy(value(last)) - 8} textAnchor="end" fontSize={10} fill="var(--text)">
                            {t.unit ? `${fmtDose(value(last))} ${t.unit}` : fmtDose(value(last))}
                        </text>
                    )}
                </svg>
                <div className={`mt-1.5 flex justify-between text-[11px] ${muted}`}>
                    <span>{shortDay(t.weeks[0].start)}</span>
                    <span>{tr('This week')}</span>
                </div>
            </section>
        </>
    );
}
