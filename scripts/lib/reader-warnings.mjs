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
  // 寻寻, 2026-12-21: "美金刚很容易让人头晕". Dizziness is also among the
  // most common adverse reactions on memantine's US label.
  memantine: [
    {
      text: 'Memantine commonly causes dizziness. On its US label, dizziness is among the most common adverse reactions, alongside headache, confusion and constipation, and higher doses are likely to make it stronger. Do not drive, operate machinery or work at heights while affected; rise slowly from sitting or lying, and sit down at once if dizziness begins.',
      source: 'From the FDA label.',
      url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=007d4cb9-3fa9-40f3-b5ca-4083eccd6038',
    },
  ],
  // 寻寻, 2026-12-21: amantadine is much the same ("变为一只鸡").
  amantadine: [
    {
      text: 'Amantadine commonly causes dizziness. On its US label, dizziness (lightheadedness) is among the adverse reactions reported most often at the recommended dose, alongside nausea and insomnia, and higher doses are likely to make it stronger; people who have taken it jokingly call this state “turning into a chicken”. Do not drive, operate machinery or work at heights while affected; rise slowly from sitting or lying, and sit down at once if dizziness begins.',
      source: 'From the FDA label.',
      url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=0fcf5182-a666-4f38-879f-47f19de30dd5',
    },
  ],
};
