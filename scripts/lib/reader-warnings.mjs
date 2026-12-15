// Warnings from what readers have written in about their own use, set
// beside a substance's doses as a case report's are.
//
// A letter has no page online to link, so each names it and carries no
// url, and nothing in it says who wrote it. scripts/sync-substances.mjs adds
// these to the entry's `warnings`, so a data refresh keeps them. Their words
// in 正體中文 and 简体中文 are in src/lib/zh-Hant-data.ts and
// zh-Hans-data.ts, under "Readers' letters".

export const READER_WARNINGS = {
  // A reader's email of 2026-12-11, sent in to warn others.
  pregabalin: [
    {
      text: 'Long-term overdosing may lower the seizure threshold. A reader who had overdosed on pregabalin for a long time wrote in: at 85 kg, they had two seizures in a row after 600 mg, and three or four more this year, at doses not what anyone would call very large. The last one left seven stitches in their face.',
      source: 'From a reader’s letter, December 2026.',
    },
  ],
};
