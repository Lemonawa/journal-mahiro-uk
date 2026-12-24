import { Roll } from './RollText';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DoseRow } from '../lib/data';
import { Cite } from './Cite';
import LevelRail from './LevelRail';
import { PixelNumber } from './PixelNumber';
import { Odometer } from './Odometer';
import Tick from './Tick';
import { fmt } from './SubstanceRow';
import { dataText, isZh, phraseList, tr } from '../lib/i18n';
import type { Wording } from '../lib/wording';
import { LABEL_PLACES, RECREATIONAL, TIER_TONE, extremeFrom, labelPlace, lastLevel, levelsEnd, outsideLevels, stepOf, thresholdOf } from '../lib/doseBands';

type Band = 'below' | 'under' | 'over' | 'threshold' | 'light' | 'common' | 'strong' | 'heavy' | 'extreme';

/** A level the ruler has a stretch of, not a place outside them. */
type Level = Exclude<Band, 'below' | 'under' | 'over'>;

const BANDS: Record<Band, { label: string; says: string;}> = {
  below: {
    label: 'Below threshold',
    says: 'Most people feel little or nothing at this amount.',
  },
  /* Where the source's own levels stop short (lib/doseBands.ts). */
  under: {
    label: 'Below the source’s levels',
    says: 'The source gives no level below Common.',
  },
  over: {
    label: 'Above the source’s levels',
    says: 'The source gives no level above {0}. That doesn’t mean a larger amount is safe.',
  },
  /* From the threshold up to where Light begins. */
  threshold: {
    label: 'Threshold',
    says: 'The first effects can just be felt.',
  },
  light: {
    label: 'Light',
    says: 'Noticeable but easy to manage. A good place to start, especially with a new batch.',
  },
  common: {
    label: 'Common',
    says: 'The full, typical effect for most people.',
  },
  strong: {
    label: 'Strong',
    says: 'Intense. Side effects become more likely and harder to handle.',
  },
  heavy: {
    label: 'Heavy',
    says: 'Overwhelming for most people, and the risk of serious harm climbs steeply.',
  },
  /* No source's level: where it starts is lib/doseBands.ts. */
  extreme: {
    label: 'Extreme',
    says: 'Effects may become impossible to control, with severe adverse reactions that can threaten life.',
  },
};

/* What each band means for glucose, which isn't felt: how far it lifts
   blood sugar (lib/wording.ts). */
const SUGAR_SAYS: Record<Exclude<Level | 'below', 'threshold' | 'extreme'>, string> = {
    below: 'Too little to lift blood sugar much.',
    light: 'A small lift in blood sugar, as from a few sweets.',
    common: 'What a low blood sugar is treated with: 15 to 20 g, then check again after 15 minutes.',
    strong: 'More than a low needs: blood sugar rises higher, then falls back.',
    heavy: 'As much as a glucose tolerance test gives (75 g) or more: blood sugar climbs high, more so with diabetes.',
};

const ORDER: Level[] = ['threshold', 'light', 'common', 'strong', 'heavy', 'extreme'];

/* What the sheet under Extreme's row says: that the amount is advised
   against, and what to do all the same. */
const EXTREME_WARNING =
  'Too little is known to judge the risk of an amount this large, and taking it is strongly advised against. If it is taken all the same, do not be alone. If it has already been taken, get emergency help at once for confusion, seizures, trouble breathing or chest pain.';

/* Two settings of the number at Extreme, to choose between: the page's own
   numerals in Extreme's crimson, or with ?num=pixel in the address the
   pixel digits (PixelNumber), as tall and in the same one colour. Whichever
   isn't chosen goes, and this with it. */
const PIXEL_NUMBER = typeof location !== 'undefined' && new URLSearchParams(location.search).get('num') === 'pixel';

/* What is written at Extreme, the amount and the line under the ruler:
   Extreme's crimson with a tenth of the text's own ink in it, which on the
   dark page takes it from 4.2:1 to 5:1 against the page and leaves it the
   same red to the eye. */
const EXTREME_INK = 'text-[color-mix(in_oklab,var(--tier-extreme)_90%,var(--text))]';

/* The level's colour, as a length of one spine down the left of the list:
   the ruler stood on end. One line from Threshold to Extreme that only
   changes colour; what breaks at Extreme breaks on the ruler itself. */
function TierMark({ band }: { band: Level }) {
  return <span aria-hidden="true" className={`absolute -inset-y-1.5 start-px w-[3px] bg-current ${TIER_TONE[band]}`} />;
}

/** How much, read the way hrt.mahiro.uk reads a level on its Overview: a
 *  label, the amount in large light numerals with its unit, and under it
 *  hrt's own LevelRail, the common band marked in the accent and the amount
 *  its one tall tick, the band's name flown above it. The rail can be
 *  dragged (an invisible slider lies over it); under it, the bands as rows
 *  like the Overview's plan rows, the one the amount is in ticked. */
export function DoseRuler({
  row,
  label,
  footer,
  onPick,
  aside,
  wording,
  reported = false,
}: {
  row: DoseRow;
  /** How its amounts are spoken of (lib/wording.ts): glucose's by blood sugar. */
  wording?: Wording;
  reported?: boolean;
  /** A line beside the amount, from it: the same dose per kilogram of the
   *  reader's weight, or a per-kilogram dose as an amount. */
  aside?: (value: number) => React.ReactNode;
  /** Told the amount whenever it changes, so the page can log it. */
  onPick?: (v: number) => void;
  /** The small label over the number, as "Estradiol" is on hrt's Overview: the route. */
  label: string;
  /** What closes the block, as "Medication plan >" closes hrt's. */
  footer?: React.ReactNode;
}) {
  const name = (b: Band) => tr(BANDS[b].label);

  const model = useMemo(() => {
    // Extreme, where the ruler has it: Heavy then ends where it begins, and
    // the ruler runs on far enough past it to be drawn broken.
    const extreme = reported || wording === 'sugar' ? null : extremeFrom(row);
    const seg: Partial<Record<Level, [number, number]>> = { ...(row.segments ?? {}) };
    if (extreme != null && seg.heavy) {
      seg.heavy = [seg.heavy[0], extreme];
      seg.extreme = [extreme, extreme * 3];
    }
    const threshold = thresholdOf(row);
    // The threshold is a level of its own, up to where the next one begins.
    const next = seg.light?.[0] ?? seg.common?.[0];
    if (!reported && wording !== 'sugar' && !row.says && !row.label && threshold != null && next != null && threshold < next) {
      seg.threshold = [threshold, next];
    }
    const lo = row.domain?.[0] ?? Math.max(0, (seg.light?.[0] ?? 0) * 0.8);
    const hi = seg.extreme?.[1] ?? row.domain?.[1] ?? seg.heavy?.[1] ?? (seg.strong?.[1] ?? 1) * 1.3;
    const start = threshold ?? seg.light?.[0] ?? lo;
    const initial =
      row.commonEstimate ?? (seg.common ? (seg.common[0] + seg.common[1]) / 2 : seg.light?.[0] ?? (lo + hi) / 2);
    // Stepped by the dose itself, not only by how long the ruler is: about
    // a sixtieth of the least common dose, so a common dose of 70 mg moves
    // by 1 mg and one of 200 mg by 2. Never finer than the source writes
    // its own doses (whole milligrams stay whole), nor coarser than the
    // ruler's span asks.
    const step = stepOf(row, lo, hi);
    // The reels keep one layout for the whole ruler: as many decimals as the
    // step needs, and room for the largest amount.
    const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    const places = Math.max(decimals + 1, String(Math.round(hi * 10 ** decimals)).length);
    // LevelRail spaces its ticks logarithmically, so both ends stay above zero.
    const domain: [number, number] = [Math.max(lo, hi / 400, 1e-6), hi];
    return { seg, extreme, threshold, lo, hi, start, initial, step, decimals, places, domain };
  }, [row, reported, wording]);

  const [value, setValue] = useState(model.initial);
  // Every change rolls the number (Odometer), a drag included: the reels
  // chase the finger and settle with a bounce where it stops.
  const press = useRef<number | null>(null);
  // Another route is another ladder: move to its common dose, and let the
  // reels and the tick travel there rather than jump.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setValue(model.initial);
  }, [model]);
  const { seg, extreme, lo, hi, start, domain } = model;
  useEffect(() => {
    onPick?.(value);
  }, [value, onPick]);

  const inSegment = (band: Level, value: number) => {
    const range = seg[band];
    return range && value >= range[0] &&
      (!reported || value <= range[1] || (band === 'heavy' && row.heavy?.endsWith('+') === true));
  };

  const bandOf = (v: number): Band => {
    const outside = reported ? null : outsideLevels(row, v);
    if (outside) return outside;
    if (v < start) return 'below';
    for (let i = ORDER.length - 1; i >= 0; i--) {
      if (inSegment(ORDER[i], v)) return ORDER[i];
    }
    return 'light';
  };
  const band = bandOf(value);
  const inReportedBand = !reported || (band in seg && !!inSegment(band as Level, value));
  // A label's doses have no levels: only below it, within it, or above it.
  const place = labelPlace(row, value);
  const bandLabel = row.label ? (place ? tr(LABEL_PLACES[place]) : undefined) : inReportedBand ? name(band) : tr('Outside reported bands');
  // The most the medicine's label gives (scripts/lib/prescribed.mjs): one
  // dose is held against the most at one time, or else the most in a day.
  const rx = reported ? undefined : row.prescribed;
  const most = rx ? rx.single ?? rx.daily : undefined;
  const above = (v: number) => most != null && v > most;
  const muted = 'text-[var(--text-muted)]';
  const on = 'text-[var(--text)]';
  const amount = (n: number) => `${fmt(n)} ${row.unit}`;
  // Chinese sentences follow one another with no space between.
  const gap = isZh() ? '' : ' ';
  const tone = row.label ? on : TIER_TONE[band];
  // Each level's run of ticks in its own colour.
  const zones = [...ORDER.flatMap((b) => (seg[b] ? [{ from: seg[b]![0], color: `var(--tier-${b})` }] : [])), ...levelsEnd(row)];

  // The slider runs along the same log scale the rail is drawn on.
  const [llo, lhi] = [Math.log10(domain[0]), Math.log10(domain[1])];
  const at = (v: number) => Math.min(1, Math.max(0, (Math.log10(Math.max(v, domain[0])) - llo) / (lhi - llo)));
  const valueAt = (p: number) => {
    const raw = 10 ** (llo + p * (lhi - llo));
    return Math.min(hi, Math.max(lo, Math.round(raw / model.step) * model.step));
  };

  // The ticks run from 1px in at either end (LevelRail).
  const valueAtX = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    return valueAt(Math.min(1, Math.max(0, (clientX - r.left - 1) / Math.max(1, r.width - 2))));
  };

  const rangeText = (b: Level) =>
    extreme != null && b === 'heavy'
      ? `${fmt(seg.heavy![0])}–${fmt(extreme)} ${row.unit}`
      : b === 'extreme'
        ? extreme != null ? `${fmt(extreme)} ${row.unit}+` : undefined
      : b === 'threshold'
        ? seg.threshold ? `${fmt(seg.threshold[0])}–${fmt(seg.threshold[1])} ${row.unit}` : undefined
        : ({ light: row.light, common: row.common, strong: row.strong, heavy: row.heavy })[b];
  const common = seg.common ? { low: seg.common[0], high: seg.common[1] } : { low: start, high: start };

  return (
    <div>
      {/* The route alone: the unit stands beside the number. */}
      {label && <p className={`text-xs font-medium ${muted}`}>{label}</p>}
      {/* A readout, not text: a drag along the rail that strays up over it,
          or a quick second press, must not leave the point and the unit
          highlighted (the digits are reels and never were selectable). */}
      <div className="mt-1.5 flex min-w-0 select-none flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display inline-flex items-baseline gap-x-2 font-light leading-none tracking-[-0.035em] tabular-nums text-[length:var(--text-reading-sm-size)] sm:text-[length:var(--text-reading-md-size)] md:text-[length:var(--text-reading-size)]">
          {/* At Extreme the number is the size it is at any other amount,
              and Extreme's crimson: it is the colour that says so, and the
              breaking is the scale's. */}
          {band === 'extreme' && PIXEL_NUMBER ? (
            <span className={EXTREME_INK}>
              <PixelNumber value={value} decimals={model.decimals} label={`${fmt(value)}`} />
            </span>
          ) : (
            <span className={`transition-colors ${band === 'extreme' ? EXTREME_INK : on}`}>
              <Odometer value={value} decimals={model.decimals} places={model.places} bounce />
            </span>
          )}
          <span className={`text-sm font-normal tracking-normal ${muted}`}>{row.unit}</span>
          <span className="sr-only">{bandLabel}</span>
        </span>
        {aside &&
          ((a) =>
            typeof a === 'string' ? <Roll className={`text-xs tabular-nums ${muted}`} text={a} /> : <span className={`text-xs tabular-nums ${muted}`}>{a}</span>)(aside(value))}
      </div>

      {/* The rail itself takes the finger, anywhere along it: a press moves
          the amount there, a drag carries it. Sideways only, so the page
          still scrolls under a vertical swipe. The range input is for
          keyboards and screen readers. */}
      <div
        className="relative mt-0.5 cursor-grab select-none rounded-[var(--radius-sm)] active:cursor-grabbing has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-[var(--accent-ink)]"
        style={{ touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          // A press that began in a text field or on a line of prose may
          // still be holding a selection; a drag here would stretch it.
          window.getSelection()?.removeAllRanges();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* a pointer the browser has already let go of */
          }
          press.current = e.pointerId;
          setValue(valueAtX(e.currentTarget, e.clientX));
        }}
        onPointerMove={(e) => {
          if (press.current !== e.pointerId) return;
          setValue(valueAtX(e.currentTarget, e.clientX));
        }}
        onPointerUp={() => {
          press.current = null;
        }}
        onPointerCancel={() => {
          press.current = null;
        }}
      >
        <LevelRail value={value} band={common} domain={domain} label={bandLabel} tone={inReportedBand ? tone : muted} zones={reported || row.label ? undefined : zones} breakFrom={extreme ?? undefined} />
        <input
          type="range"
          className="sr-only"
          min={0}
          max={1000}
          step={1}
          value={Math.round(at(value) * 1000)}
          aria-label={tr('Amount in {0}', { 0: row.unit })}
          aria-valuetext={`${fmt(value)} ${row.unit}${bandLabel ? `, ${bandLabel}` : ''}${above(value) ? `, ${tr(rx!.otc ? 'Above the label’s dose.' : 'Above the prescribed dose.')}` : ''}`}
          onChange={(e) => setValue(valueAt(parseFloat(e.target.value) / 1000))}
        />
      </div>

      {/* What the level means. Every level's words lie in the one grid cell,
          only the current one seen, so the block is as tall as its longest
          and the list under it stays where it is while the amount moves. */}
      {!reported && !row.label && (
        <div className="mt-3 grid text-sm">
          {(['below', 'under', ...ORDER, 'over'] as Band[]).map((b) => {
            if (b === 'under' ? !!seg.light : b === 'over' ? !lastLevel(row) : b !== 'below' && !seg[b]) return null;
            const shown = b === band;
            // Said first, in the text's own colour: "Common" isn't "what's
            // prescribed". Not at Extreme: what is said there is all there is to say.
            const over = b !== 'extreme' && (shown ? above(value) : most != null && (b === 'over' || (b in seg && seg[b as Level]![1] > most)));
            return (
              <p
                key={b}
                aria-hidden={!shown}
                className={`col-start-1 row-start-1 ${shown ? '' : 'invisible'} ${b === 'extreme' ? `${EXTREME_INK} font-medium` : muted}`}
              >
                {over && (
                  <span className={`block ${on}`}>{tr(rx!.otc ? 'Above the label’s dose.' : 'Above the prescribed dose.')}</span>
                )}
                {b === 'over' ? tr('The source gives no level above {0}. That doesn’t mean a larger amount is safe.', { 0: name(lastLevel(row) ?? 'common') }) : b === 'under' || b === 'extreme' || b === 'threshold' ? tr(BANDS[b].says) : row.says?.[b] ? dataText(row.says[b]!) : tr(wording === 'sugar' ? SUGAR_SAYS[b] : BANDS[b].says)}
              </p>
            );
          })}
        </div>
      )}

      {/* The label's doses in its own terms, each a press away on the rail. */}
      {row.label && (
        <div className="mt-3">
          {row.label.uses.map((u) => (
            <button
              type="button"
              key={u.name}
              onClick={() => setValue((u.dose[0] + u.dose[1]) / 2)}
              className="tap-target block w-full py-1.5 text-start"
            >
              <span className={`block text-sm ${on}`}>{dataText(u.name)}</span>
              <span className={`block text-sm ${muted}`}>{dataText(u.says)}</span>
            </button>
          ))}
          <div className={`py-1.5 text-sm ${muted}`}>
            {row.label.note && <p>{dataText(row.label.note)}</p>}
            <Cite className="!mt-1.5" items={row.label.sources.map((s) => ({ name: dataText(s.name), url: s.url }))} />
          </div>
        </div>
      )}

      <div className="mt-2">
        {!row.label && ORDER.map((b) => {
          const s = seg[b];
          const text = rangeText(b);
          if (!s || !text) return null;
          const target = b === 'heavy' || b === 'extreme' ? s[0] : (s[0] + s[1]) / 2;
          const here = inReportedBand && band === b;
          return (
            <button
              type="button"
              key={b}
              onClick={() => setValue(target)}
              aria-pressed={here}
              className="tap-target relative flex w-full items-center justify-between gap-3 py-1.5 text-start"
            >
              {/* The level the amount is in: its row washed in its own colour. */}
              {!reported && (
                <span
                  aria-hidden="true"
                  className="tier-wash absolute inset-y-0 start-px end-0"
                  data-on={here ? '' : undefined}
                  style={{ ['--tier' as string]: `var(--tier-${b})` }}
                />
              )}
              <span className={`relative flex min-w-0 items-start gap-2.5 ${reported ? '' : 'ps-4'}`}>
                {!reported && <TierMark band={b} />}
                <span className="min-w-0">
                  <span className={`block text-sm transition-colors ${here ? `${on} ${reported ? '' : 'font-medium'}` : muted}`}>{name(b)}</span>
                  <span className={`block text-xs tabular-nums ${muted}`}>
                    {b !== 'extreme' && most != null && s[0] >= most
                      ? tr(rx!.otc ? '{0}, above the label’s dose' : '{0}, above the prescribed dose', { 0: text })
                      : text}
                  </span>
                </span>
              </span>
              {/* Where the levels have no colours to mark the one, a tick does. */}
              {reported && (
                <span className="px-2.5">
                  <Tick on={here} size={18} />
                </span>
              )}
            </button>
          );
        })}
        {/* At Extreme, under its own row: the warnings' sheet (app.css,
            .advisories) in Extreme's colour, saying what to do. The rows
            above it stay where they are. */}
        {!reported && band === 'extreme' && (
          <div className="advisories advisory-unfold mb-2 mt-2" role="note" style={{ ['--warning' as string]: 'var(--tier-extreme)', ['--sheet' as string]: 'var(--tier-extreme)' }}>
            <div className="advisory">
              <p className="advisory-label">{tr('Warning')}</p>
              <p className="advisory-text">{tr(EXTREME_WARNING)}</p>
            </div>
          </div>
        )}
        {row.threshold && !seg.threshold && (
          <p className={`py-1.5 text-xs ${muted}`}>
            {reported ? tr('Reported threshold: {0}', { 0: row.threshold }) : tr('Threshold {0}: below it most people feel little.', { 0: row.threshold })}
          </p>
        )}
        {/* Whose levels these are, and beside them the label's own most. */}
        {!reported && RECREATIONAL.test(row.source ?? '') && (
          <div className={`py-1.5 text-xs ${muted}`}>
            <p>
              {/* A row that words its own levels isn't one taken for a high (naloxone by mouth). */}
              {row.says ? tr('These levels are from {0}.', { 0: row.source ?? '' }) : tr('These levels are from {0}: amounts taken recreationally.', { 0: row.source ?? '' })}
              {row.filled && gap + tr('{0} has no amount for {1}, so Oyama works it out from the levels it does give.', { 0: row.source ?? '', 1: phraseList(row.filled.map(name), 'and') })}
              {extreme != null && gap + tr('Extreme is a level Oyama adds for harm reduction. The source has none: here it begins at twice where Heavy does.')}
              {rx && (
                <>
                  {gap}
                  {rx.single != null && rx.daily != null && rx.single !== rx.daily
                    ? tr('Its label gives at most {0} at a time and {1} a day.', { 0: amount(rx.single), 1: amount(rx.daily) })
                    : rx.daily != null
                      ? tr('Its label gives at most {0} a day.', { 0: amount(rx.daily) })
                      : tr('Its label gives at most {0} at a time.', { 0: amount(rx.single!) })}
                  {rx.note && gap + dataText(rx.note)}
                </>
              )}
            </p>
            {rx && <Cite className="!mt-1.5" items={[{ name: dataText(rx.source), url: rx.url }]} />}
          </div>
        )}
        {footer && <div className="pt-1.5">{footer}</div>}
      </div>
    </div>
  );
}
