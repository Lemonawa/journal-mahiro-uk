// Medicines whose doses are their label's, in place of a recreational
// source's ladder: painkillers, an antidepressant and naloxone, which nobody
// takes for a high. TripSit and PsychonautWiki list them, mostly with a
// single "Common" amount, and filled up to a ladder that said naloxone was
// "Strong" from 4 mg up the nose, one ordinary spray, and paracetamol
// "Heavy" from 800 mg, under the 1000 mg its packet gives.
//
// Each figure is from the dosing section of a current US label, read through
// openFDA on 2026-12-23, in milligrams. A row has:
//
//   usual   the ordinary amount at one time: the band on the ruler, and what
//           the lists and the bot give
//   single  the most the label gives at one time, for any use; left out
//           where it sets none (naloxone is given until it works)
//   uses    what the label says, by how it is sold or what it is for
//   note    what it says of taking more
//
// A route no label covers keeps its source's row, and `says` is what the
// page says there of every level.

const DAILYMED = 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=';

const NSAID_NOTE = 'Taking more than the label says, or for longer, raises the risk of stomach bleeding and can harm the kidneys.';

const NALOXONE_INJECTED = {
  usual: [0.4, 2],
  uses: [
    {
      name: 'Opioid overdose',
      dose: [0.4, 2],
      says: '0.4 to 2 mg to start with, given again every 2 to 3 minutes if breathing doesn’t improve.',
    },
  ],
  note: 'If nothing has changed after 10 mg, the label says to question whether opioids are the cause.',
  sources: [{ name: 'FDA label', url: `${DAILYMED}201fdedf-1736-4e52-9d7d-de14292547fd` }],
};

export const LABEL_DOSES = {
  ibuprofen: {
    rows: {
      Oral: {
        usual: [200, 400],
        single: 800,
        uses: [
          {
            name: 'Without a prescription',
            dose: [200, 400],
            says: '200 mg every 4 to 6 hours, or 400 mg if that isn’t enough, at most 1200 mg in 24 hours.',
          },
          {
            name: 'Prescribed',
            dose: [400, 800],
            says: 'For pain, 400 mg every 4 to 6 hours. For arthritis, up to 800 mg three or four times a day, at most 3200 mg a day.',
          },
        ],
        note: `For pain, more than 400 mg at a time works no better than 400 mg. ${NSAID_NOTE}`,
        sources: [
          { name: 'FDA label (Advil)', url: `${DAILYMED}1a665e64-9f30-be37-4a83-38789f1f1e89` },
          { name: 'FDA label (prescription)', url: `${DAILYMED}00872852-680a-41b3-901b-b991b12a176d` },
        ],
      },
    },
  },
  naproxen: {
    rows: {
      Oral: {
        usual: [250, 500],
        single: 750,
        uses: [
          {
            name: 'Without a prescription',
            dose: [200, 400],
            says: 'A tablet of 220 mg naproxen sodium has 200 mg of naproxen. One every 8 to 12 hours, two for the first dose if needed, at most three in 24 hours.',
          },
          {
            name: 'Prescribed',
            dose: [250, 500],
            says: '250 to 500 mg twice a day, at most 1500 mg a day for a limited time. For an attack of gout, 750 mg to start with.',
          },
        ],
        note: NSAID_NOTE,
        sources: [
          { name: 'FDA label (Aleve)', url: `${DAILYMED}00ef5b30-71d0-4cb4-84a3-48c67d1cea2a` },
          { name: 'FDA label (prescription)', url: `${DAILYMED}000155a8-709c-44e5-a75f-cd890f3a7caf` },
        ],
      },
    },
  },
  apap: {
    rows: {
      Oral: {
        usual: [650, 1000],
        single: 1000,
        uses: [
          { name: '325 mg tablets', dose: [650, 650], says: '650 mg every 4 to 6 hours, at most 3250 mg in 24 hours.' },
          { name: '500 mg tablets', dose: [1000, 1000], says: '1000 mg every 6 hours, at most 3000 mg in 24 hours.' },
        ],
        note: 'More than 4000 mg in 24 hours can cause severe liver damage. So can taking it with other medicines that contain paracetamol, or with three or more alcoholic drinks a day.',
        sources: [
          { name: 'FDA label (Tylenol Regular Strength)', url: `${DAILYMED}01f41fae-4abb-4b96-ab09-a7d3dfc286cd` },
          { name: 'FDA label (Tylenol Extra Strength)', url: `${DAILYMED}015a6179-bacb-452d-b594-4de628ddc11d` },
        ],
      },
    },
  },
  aspirin: {
    rows: {
      Oral: {
        usual: [325, 650],
        single: 975,
        uses: [
          {
            name: 'Without a prescription',
            dose: [325, 975],
            says: '325 to 650 mg every 4 hours, or 975 mg every 6 hours, at most 3900 mg in 24 hours.',
          },
        ],
        note: 'Taking more than the label says, or for longer, raises the risk of stomach bleeding.',
        sources: [{ name: 'FDA label (Bayer)', url: `${DAILYMED}356e4ff4-a7f1-4a50-9b86-2555e232b300` }],
      },
    },
  },
  citalopram: {
    rows: {
      Oral: {
        usual: [20, 40],
        single: 40,
        uses: [
          {
            name: 'Prescribed',
            dose: [20, 40],
            says: '20 mg once a day to start with, at most 40 mg once a day. Over 60, or with liver disease, at most 20 mg.',
          },
        ],
        note: 'Above 40 mg a day it can disturb the heart’s rhythm (QT prolongation).',
        sources: [{ name: 'FDA label', url: `${DAILYMED}0109f365-bebd-4810-a56f-4451e10245db` }],
      },
    },
  },
  naloxone: {
    rows: {
      Insufflated: {
        usual: [4, 4],
        uses: [
          {
            name: 'Opioid overdose',
            dose: [4, 4],
            says: 'One 4 mg spray in one nostril, then a new spray every 2 to 3 minutes until the person wakes up.',
          },
        ],
        note: 'An ambulance is called right after the first spray. The label says it’s safe to keep giving doses.',
        sources: [{ name: 'FDA label', url: `${DAILYMED}1766a7f1-d301-945f-e063-6294a90ac6f4` }],
      },
      Intramuscular: NALOXONE_INJECTED,
      Intravenous: NALOXONE_INJECTED,
    },
    // PsychonautWiki's, and no label's.
    says: { Oral: 'Swallowed, only about 2% of it reaches the blood, so it doesn’t reverse an overdose.' },
  },
};

const n = (v) => Number(v.toPrecision(4));

/** A dose row holding a label's doses: one band, no levels. */
function labelRow(roa, { usual: [low, high], single, uses, note, sources }) {
  return {
    roa,
    source: 'FDA label',
    unit: 'mg',
    common: low === high ? `${low} mg` : `${low}–${high} mg`,
    commonEstimate: n((low + high) / 2),
    band: { low, high },
    domain: [n(Math.min(low, ...uses.map((u) => u.dose[0])) * 0.4), n(Math.max(high, single ?? 0) * 2.5)],
    segments: { common: [low, high] },
    label: { ...(single != null ? { single } : {}), uses, note, sources },
  };
}

/** `entry` with its label's doses, those routes first; any other entry as it is. */
export function withLabelDoses(entry) {
  const table = LABEL_DOSES[entry.id];
  if (!table) return entry;
  const doseRows = Object.entries(table.rows).map(([roa, row]) => {
    const { absorbed } = entry.doseRows.find((r) => r.roa === roa) ?? {};
    return { ...labelRow(roa, row), ...(absorbed ? { absorbed } : {}) };
  });
  for (const row of entry.doseRows) {
    if (table.rows[row.roa]) continue;
    const says = table.says?.[row.roa];
    doseRows.push(says ? { ...row, says: Object.fromEntries(['below', 'light', 'common', 'strong', 'heavy'].map((k) => [k, says])) } : row);
  }
  const at = (roa) => {
    const i = doseRows.findIndex((r) => r.roa === roa);
    return i < 0 ? doseRows.length : i;
  };
  // They come as tablets, sprays and vials of a set strength: nothing to weigh.
  return { ...entry, preMeasured: true, doseRows, durationRows: [...entry.durationRows].sort((a, b) => at(a.roa) - at(b.roa)) };
}
