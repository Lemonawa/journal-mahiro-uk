// Which of a ladder's levels its source has an amount for.
//
// PsychonautWiki, TripSit and FreeODwiki often leave some of a route's
// levels out, and the ladders built from them were filled up to all four:
// TripSit's whole entry for ibuprofen is "Common: 400-800mg", and the page
// showed Light from 160 mg, Strong to 1280 and Heavy past it as TripSit's.
//
// A source that says nothing above Common has nothing to work Strong and
// Heavy out from, so such a row keeps only the levels it was given
// (src/components/DoseRuler.tsx says where they stop). Any other row keeps
// the ones filled in, named in its `filled`, and the page says they are
// worked out here.

const LEVELS = ['light', 'common', 'strong', 'heavy'];

const round = (v) => Number(v.toPrecision(4));

/** `row`, a full ladder, told which levels (`given`, a Set) are its source's. */
export function asSourced(row, given) {
  const missing = LEVELS.filter((k) => !given.has(k));
  if (!missing.length) return row;
  if (given.has('strong') || given.has('heavy')) return { ...row, filled: missing };

  const out = { ...row, segments: { ...row.segments } };
  for (const k of missing) {
    delete out[k];
    delete out.segments[k];
  }
  // With no common dose either (valerylfentanyl's only level is Light), there
  // is none to show in the lists.
  if (!given.has('common')) {
    delete out.band;
    delete out.commonEstimate;
  }
  // The rail runs a little past the last level there is.
  const top = out.segments.common ?? out.segments.light;
  out.domain = [row.domain[0], round(top[1] * 2.2)];
  return out;
}
