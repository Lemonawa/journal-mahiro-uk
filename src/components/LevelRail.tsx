import { RollText } from './RollText';
import React from 'react';
import { useElementSize } from '../hooks/useElementSize';

interface LevelRailProps {
    value: number;
    /** The reference band, in the reading's own unit. Same band the chart shades. */
    band: { low: number; high: number };
    /** Ends of the scale. Spaced logarithmically, so both must be above zero. */
    domain: [number, number];
    /** Status text flown from the top of the current tick. */
    label?: string;
    /** Text colour class for the current tick and its label, from currentStatus. */
    tone?: string;
    /** What to write under the band's two ends, when not the band's own values
     *  (the intro draws each substance's scale on one shared rail). */
    marks?: [React.ReactNode, React.ReactNode];
    /** Runs of ticks in colours of their own, each from a value up to the
     *  next one's (the dose ruler's levels). Without it, only the band is tinted. */
    zones?: { from: number; color: string }[];
    /** From this value on the scale is drawn broken: no level is charted there. */
    breakFrom?: number;
    /** Evenly spaced, from a domain that may start at zero (a percentage). */
    linear?: boolean;
}

/* The broken stretch, tick by tick: how tall, how far off the baseline, how
   far sideways, or missing (0). Written out, not random, so it is the same
   scale on every visit; square-ended, like pixels knocked out of line. */
const SHARDS: [h: number, up: number, dx: number][] = [
    [9, 0, 0],
    [5, 7, 1],
    [13, -3, 0],
    [0, 0, 0],
    [4, 11, -1],
    [11, 2, 1],
    [6, -4, 0],
    [15, 4, 0],
    [3, 1, 2],
    [0, 0, 0],
    [8, 9, -1],
    [12, -2, 0],
    [4, 5, 1],
    [10, 0, -1],
];

// Roughly one tick per this many pixels, so the scale keeps the same grain on
// a phone and across a wide desktop column.
const TICK_PITCH = 7;
// Delay between neighbouring ticks as the scale rises in, left to right — the
// same direction the chart below draws its line on.
const WAVE_MS = 7;

// "You are here" on a fine tick scale, read like an instrument rather than a
// progress bar: the target band is the run of ticks tinted terracotta, the
// ticks up to the current reading are inked in, and the reading itself is the
// one tall tick in the status colour with the status flown from its top. The
// status used to sit on its own in the header's corner, disconnected from the
// number it described and hidden on phones.
//
// Log-spaced because hormone levels are read in ratios: 50 → 100 is as big a
// move as 400 → 800, and a linear scale let a single high reading squash the
// whole target band against the left edge.
// The ticks rise once per visit to the app, like the chart under them, not
// every time the Overview is come back to.
let entrancePlayed = false;

const LevelRail: React.FC<LevelRailProps> = ({ value, band, domain, label, tone = '', marks, zones, breakFrom, linear }) => {
    // Still from the start where the entrance has been seen, and still once
    // it is over: a tick that then changes what it is (a shard that stops
    // twitching as the amount leaves the broken stretch) must not rise in
    // again, gone for the wave's delay first.
    const [still, setStill] = React.useState(() => entrancePlayed);
    React.useEffect(() => {
        entrancePlayed = true;
        if (still) return;
        const t = window.setTimeout(() => setStill(true), 1400);
        return () => window.clearTimeout(t);
    }, [still]);
    const [row, setRow] = React.useState<HTMLDivElement | null>(null);
    const { width } = useElementSize(row);
    const count = width ? Math.min(96, Math.max(24, Math.round(width / TICK_PITCH))) : 48;
    const last = count - 1;

    const [lo, hi] = linear ? domain : [Math.log10(domain[0]), Math.log10(domain[1])];
    const at = (v: number) => Math.min(1, Math.max(0, ((linear ? v : Math.log10(Math.max(v, domain[0]))) - lo) / (hi - lo)));
    // Where the reading is, between ticks as much as on them: the marker and
    // its label glide with the value rather than hopping tick to tick.
    const pos = at(value) * last;
    const cur = Math.round(pos);
    const bandL = Math.ceil(at(band.low) * last);
    const bandR = Math.floor(at(band.high) * last);

    // The first tick of the broken stretch, and each tick's zone colour.
    const breakAt = breakFrom != null ? Math.ceil(at(breakFrom) * last) : Infinity;
    // The amount is in the broken stretch: its shards won't keep still.
    const live = breakFrom != null && value >= breakFrom;
    // The entrance is over the moment the shards are set twitching.
    React.useEffect(() => {
        if (live) setStill(true);
    }, [live]);
    const zoneStarts = zones?.map(z => Math.ceil(at(z.from) * last));
    const zoneOf = (i: number) => {
        if (!zones || !zoneStarts) return null;
        let z: { color: string } | null = null;
        for (let n = 0; n < zones.length; n++) if (i >= zoneStarts[n]) z = zones[n];
        return z;
    };

    // Centre of tick i. Each tick sits in a 2px slot spread edge to edge.
    const x = (i: number) => `calc(1px + ${(i / last).toFixed(4)} * (100% - 2px))`;

    return (
        // A scale reads left to right whatever the page direction.
        <div
            dir="ltr"
            className={`relative select-none pt-5 pb-[18px] ${still ? 'rail-still' : ''}`}
            aria-hidden="true"
        >
            {/* The label's own anchor slides from its left edge to its right edge
                along the scale, so it always sits over the current tick and never
                runs off either end. It moves with the tick, frame for frame
                (.rail-flag), and lands once the wave has reached its tick. */}
            {label && (
                <span
                    className={`rail-label rail-flag absolute top-0 whitespace-nowrap text-xs font-semibold leading-none ${tone}`}
                    style={{
                        left: x(pos),
                        transform: `translateX(-${((pos / last) * 100).toFixed(2)}%)`,
                        animationDelay: `${cur * WAVE_MS + 180}ms`,
                    }}
                >
                    <RollText text={label} />
                </span>
            )}

            <div ref={setRow} className="flex h-[18px] items-end justify-between">
                {Array.from({ length: count }, (_, i) => {
                    const reached = i <= pos;
                    const zone = zoneOf(i);
                    if (i >= breakAt) {
                        // Two shards to a slot, the second between this tick and
                        // the next: broken, but as close-set as the ticks before it.
                        const k = i - breakAt;
                        const pair = [SHARDS[k % SHARDS.length], SHARDS[(k * 3 + 5) % SHARDS.length]];
                        return (
                            <span key={i} className="relative flex w-0.5 justify-center">
                                {pair.map(([h, up, dx], n) =>
                                    h > 0 && (n === 1 || i !== cur) ? (
                                        <span
                                            key={n}
                                            className={`rail-shard w-0.5 shrink-0 ${live ? 'rail-shard-live' : ''} ${n === 1 ? 'absolute bottom-0' : ''}`}
                                            style={{
                                                height: n === 1 ? Math.max(3, h - 3) : h,
                                                left: n === 1 ? 'calc(50% + 2.5px)' : undefined,
                                                translate: `${dx}px ${-up}px`,
                                                backgroundColor: zone?.color ?? 'currentColor',
                                                opacity: reached ? 1 : 0.55,
                                                animationDelay: live ? `${-((k * 7 + n * 4) % 11) * 110}ms` : undefined,
                                            }}
                                        />
                                    ) : null,
                                )}
                            </span>
                        );
                    }
                    if (zone && i !== cur) {
                        return (
                            <span key={i} className="flex w-0.5 justify-center">
                                <span
                                    className={`rail-tick rounded-full w-[1.5px] ${i >= bandL && i <= bandR ? 'h-[11px]' : 'h-2'}`}
                                    style={{ animationDelay: `${i * WAVE_MS}ms`, backgroundColor: zone.color, opacity: reached ? 1 : 0.4 }}
                                />
                            </span>
                        );
                    }
                    // Where the scale has levels, the ticks before the first of
                    // them stay faint, reached or not: the first level's own run
                    // may be grey (the dose ruler's Threshold), and has to begin
                    // somewhere the eye can find.
                    const look =
                        i === cur
                            ? 'h-2 w-[1.5px] bg-transparent'
                            : i >= bandL && i <= bandR
                              ? `h-[11px] w-[1.5px] ${reached ? 'bg-[var(--accent-ink)]' : 'bg-[var(--accent-ink)]/40'}`
                              : `h-2 w-[1.5px] ${reached && !zones?.length ? 'bg-[var(--text-muted)]' : 'bg-[var(--border)]'}`;
                    return (
                        <span key={i} className="flex w-0.5 justify-center">
                            <span
                                className={`rail-tick rounded-full ${look}`}
                                style={{ animationDelay: `${i * WAVE_MS}ms` }}
                            />
                        </span>
                    );
                })}
            </div>

            {/* The reading: one tall tick in the status colour, wherever the value is. */}
            <span
                className={`rail-tick pointer-events-none absolute bottom-[18px] w-[3px] -translate-x-1/2 bg-current ${live ? 'h-[24px]' : 'h-[18px] rounded-full'} ${tone}`}
                style={{ left: x(pos), animationDelay: `${cur * WAVE_MS}ms` }}
            />

            {(
                // A band of one amount (a 4 mg spray) is marked once.
                (band.low === band.high && !marks
                    ? [[bandL, band.low]]
                    : [
                          [bandL, marks ? marks[0] : band.low],
                          [bandR, marks ? marks[1] : band.high],
                      ]) as [number, React.ReactNode][]
            ).map(([i, v], n, all) => (
                <span
                    key={n}
                    // Two ends too near for both numbers to sit centred: each
                    // stands to its own side of its tick.
                    className={`rail-label absolute bottom-0 ${all.length > 1 && bandR - bandL < 7 ? (n === 0 ? '-translate-x-full pe-0.5' : 'ps-0.5') : '-translate-x-1/2'} text-xs font-medium leading-none tabular-nums text-[var(--text-muted)]`}
                    style={{ left: x(i), animationDelay: `${i * WAVE_MS + 120}ms` }}
                >
                    {v}
                </span>
            ))}
        </div>
    );
};

export default LevelRail;
