// The most each medicine's label gives, for the entries whose dose levels
// come from PsychonautWiki, TripSit or FreeODwiki. Those levels are what
// people take for the effects, so "Common" on zolpidem is 20 to 30 mg while
// its label stops at 10 mg a night. The page says where the levels are from
// and marks every amount above the label's (src/components/DoseRuler.tsx).
//
// Each figure is from the dosing section of a current label, read through
// openFDA on 2026-12-01, in the unit of the entry's own dose rows:
//
//   single  the most the label gives at one time
//   daily   the most it gives in a day
//
// Where a label has several uses, the figure is the highest it gives an
// adult for any of them (alprazolam's 4 mg a day, chlordiazepoxide's 300 mg
// in alcohol withdrawal), so nothing a label allows is marked as above it.
// A medicine sold without a prescription has `otc`, and its figures are the
// packet's directions, in milligrams. `label` is the label's set id on DailyMed.
// Bupropion has no `single`: its levels here are amounts for a day.
//
// The medicines whose rows are their label's own doses (ibuprofen, naproxen,
// paracetamol, aspirin, citalopram) are in scripts/lib/label-doses.mjs.
//
// Left out: opioids whose labels set no ceiling (oxycodone, morphine,
// hydromorphone, methadone, fentanyl), doses set by body weight (ketamine,
// propofol, cannabidiol), routes no label covers, medicines no longer sold,
// and ones with no US label (zopiclone, etizolam, nitrazepam and the like),
// whose own countries' labels haven't been read yet.
//
//   node scripts/prescribed.mjs    write them into public/data/substances

const DAILYMED = 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=';

export const PRESCRIBED = {
  zolpidem: { Oral: { single: 10, daily: 10, label: '021153ce-fe27-4ed1-8d88-b4157b0ed734' } },
  sonata: { Oral: { single: 20, daily: 20, label: '2cc7adee-2c4c-4fed-9914-545e70dba773' } },
  eszopiclone: { Oral: { single: 3, daily: 3, label: '00fc3250-3e29-4a4b-ac0c-74910659337c' } },
  estazolam: { Oral: { single: 2, daily: 2, label: '2f349a44-6d04-01d1-c8b7-12254aead77d' } },
  flurazepam: { Oral: { single: 30, daily: 30, label: '8f476891-1346-4e8c-ac1b-f8cbdc64f5a1' } },
  quazepam: { Oral: { single: 15, daily: 15, label: 'f7d63f3f-5303-48ab-bce2-35fd62c45799' } },
  temazepam: { Oral: { single: 30, daily: 30, label: '066e25b2-8a1b-4b08-b585-ce36753bf104' } },
  triazolam: { Oral: { single: 0.5, daily: 0.5, label: '0a96c618-1869-4cb6-b9f3-549e8581af72' } },
  doxylamine: { Oral: { single: 25, daily: 25, otc: true, label: '005b5ad8-d762-46b5-a7a5-e0ff11ba936a' } },
  alprazolam: { Oral: { daily: 4, label: '02840ea6-e4a0-96a0-e063-6394a90a19ae' } },
  chlordiazepoxide: { Oral: { single: 100, daily: 300, label: '1eb5eb7a-8c5f-43a3-9b9f-6321cdb6f6c7' } },
  librium: { Oral: { single: 100, daily: 300, label: '1eb5eb7a-8c5f-43a3-9b9f-6321cdb6f6c7' } },
  clobazam: { Oral: { daily: 40, label: '07e0ae51-cc71-427f-83cb-311b7fcc5993' } },
  clonazepam: { Oral: { daily: 20, label: '00f323c0-e007-40df-ae7f-e6b3c7ba0aa8' } },
  clorazepate: { Oral: { daily: 90, label: '11b72861-64c9-4cdc-9289-c7fa9ea23bf6' } },
  diazepam: { Oral: { single: 10, daily: 40, label: '01f04ee4-fff9-499a-8213-984e16368084' } },
  lorazepam: { Oral: { daily: 10, label: '00960fbd-a5da-408b-9867-62982f20906f' } },
  oxazepam: { Oral: { single: 30, daily: 120, label: '03440821-831c-4085-98f9-faa88e98c503' } },
  hydroxyzine: { Oral: { single: 100, daily: 400, label: '083e3545-8fa9-418c-ad42-5b2186c26816' } },
  phenobarbital: { Oral: { daily: 400, label: '057992c1-29a0-4229-9c30-d787cb632eac' } },
  carisoprodol: { Oral: { single: 350, daily: 1400, label: '03c3455f-e217-4a7e-908f-609333dc35fc' } },
  cyclobenzaprine: { Oral: { single: 10, daily: 30, label: '00b20a8c-debd-e930-e063-6394a90a7ed0' } },
  metaxalone: { Oral: { single: 800, daily: 3200, label: '01199953-8124-4ace-947f-7b11989b44c3' } },
  baclofen: { Oral: { single: 20, daily: 80, label: '00c6c924-ddfd-4a75-afd7-f6561ff9abbc' } },
  gabapentin: { Oral: { daily: 3600, label: '01b810b7-f4c8-4412-bbc5-b9220d8770d8' } },
  pregabalin: { Oral: { single: 300, daily: 600, label: '0101cd1f-4a95-40e9-86a8-ccde8d656e3d' } },
  clonidine: { Oral: { daily: 2400, label: '00c6d67a-bb11-4884-9eeb-4e1b8701a08b' } },
  trazodone: { Oral: { daily: 600, label: '007f38e0-653b-43e4-a1c1-b59997b2762a' } },
  mirtazapine: { Oral: { single: 45, daily: 45, label: '0f19ab40-1a30-4ac2-9bd7-c2f8199e29e1' } },
  bupropion: { Oral: { daily: 450, label: '0961f83e-25e9-4ffc-8669-44e4e9169978' } },
  quetiapine: { Oral: { daily: 800, label: '02b19885-2987-4c46-8d2a-5e59656f72e8' } },
  olanzapine: { Oral: { daily: 20, label: '002dd00f-7946-ea4f-e063-6294a90a5916' } },
  risperidone: { Oral: { daily: 16, label: '03d3b52d-3a7d-4595-84c9-332da6ca9171' } },
  haloperidol: { Oral: { daily: 100, label: '00bb61c8-db35-4c04-9ef7-47d447d2496b' } },
  clozapine: { Oral: { single: 450, daily: 900, label: '09231d80-6343-4a34-bd5b-100c547fd3c9' } },
  prochlorperazine: { Oral: { daily: 150, label: '052d351a-978b-6fc3-e063-6294a90aef55' } },
  promethazine: { Oral: { single: 50, label: '05907a49-537f-4bf2-8a5f-5e905f19fece' } },
  amphetamine: { Oral: { daily: 60, label: 'f469fb38-0380-4621-9db3-a4f429126156' } },
  adderall: { Oral: { daily: 60, label: '09a109a6-6cfc-4f20-a958-90f0fe386bf5' } },
  dexedrine: { Oral: { daily: 60, label: '0ef920a9-c5b9-4d31-a478-ee18d22a3c5b' } },
  methamphetamine: { Oral: { daily: 25, label: '90c02ac6-e5e2-4c97-8c68-81e4e389a195' } },
  methylphenidate: { Oral: { daily: 60, label: 'd6fb2750-cdab-4749-ba0d-7534840a5892' } },
  focalin: { Oral: { single: 10, daily: 20, label: '2016f5c2-95d2-4655-af65-c588c2bf5e6d' } },
  vyvanse: { Oral: { single: 70, daily: 70, label: '704e4378-ca83-445c-8b45-3cfa51c1ecad' } },
  atomoxetine: { Oral: { daily: 100, label: '132852a6-5bff-15dd-255c-98309dd83630' } },
  viloxazine: { Oral: { single: 600, daily: 600, label: 'aedf408d-0f84-418d-9416-7c39ddb0d29a' } },
  modafinil: { Oral: { single: 200, daily: 200, label: '013450dd-cd42-46c7-98d6-9a2925761978' } },
  armodafinil: { Oral: { single: 250, daily: 250, label: '23da56b8-7552-4362-a1ab-e794c131194c' } },
  phentermine: { Oral: { single: 37.5, daily: 37.5, label: '02b8f684-b1ca-4ab7-9567-bcacc6a92779' } },
  memantine: { Oral: { single: 28, daily: 28, label: '007d4cb9-3fa9-40f3-b5ca-4083eccd6038' } },
  galantamine: { Oral: { daily: 24, label: '0f74a146-f6ee-4910-82a3-177153526dd0' } },
  amantadine: { Oral: { daily: 400, label: '0fcf5182-a666-4f38-879f-47f19de30dd5' } },
  tramadol: { Oral: { single: 100, daily: 400, label: '007bf37f-0e46-426a-ac8c-be63d4b7414c' } },
  tapentadol: { Oral: { single: 100, daily: 600, label: '80938c30-9fe3-4c7d-9d9c-5476638cfb2d' } },
  codeine: { Oral: { single: 60, daily: 360, label: '010905f9-3bcb-4b50-9fe8-a3ad0010f14c' } },
  demerol: { Oral: { single: 150, label: '15bc51a8-1e24-4d33-9a2f-05a41c29acf0' } },
  buprenorphine: { Sublingual: { daily: 24, label: '11686845-f5fd-4e96-8a4f-9b132bf48840' } },
  loperamide: { Oral: { single: 4, daily: 16, label: '03c907d5-87f8-47a6-9544-5a24f5272739' } },
  diphenhydramine: { Oral: { single: 50, daily: 300, otc: true, label: '224ba2a3-1a93-29c8-e063-6394a90a9bef' } },
  dramamine: { Oral: { single: 100, daily: 400, otc: true, label: 'f9302a5a-295a-4501-9332-e3f5eb387362' } },
  dextromethorphan: { Oral: { single: 30, daily: 120, otc: true, label: '472c5c1f-eb5a-444b-a17e-f0d71007fb15' } },
  pseudoephedrine: { Oral: { single: 120, daily: 240, otc: true, label: '0e4717a1-914b-466d-8bf0-d37ebc32fdb3' } },
  ephedrine: { Oral: { single: 25, daily: 150, otc: true, label: '9a0b792a-caee-41f6-9400-922a5ebd592f' } },
  cialis: { Oral: { single: 20, daily: 20, label: 'bcd8f8ab-81a2-4891-83db-24a0b0e25895' } },
  viagra: { Oral: { single: 100, daily: 100, label: '0b0be196-0c62-461c-94f4-9a35339b4501' } },
  marinol: { Oral: { single: 10, daily: 20, label: 'd0efeeec-640d-43c3-8f0a-d31324a11c68' } },
  ghb: { Oral: { single: 4.5, daily: 9, label: '926eb076-a4a8-45e4-91ef-411f0aa4f3ca' } },
};

// What a label adds that the page should say beside its maximum.
const NOTES = {
  zolpidem: 'Women start at 5 mg.',
};

/** The levels are a recreational source's, not a label's or a health body's. */
export const recreational = (source) => /PsychonautWiki|TripSit|FreeODwiki/.test(source ?? '');

/** A dose row's `prescribed`, or nothing where no label covers its route. */
export function prescribedFor(id, row) {
  const p = PRESCRIBED[id]?.[row.roa];
  if (!p || !recreational(row.source)) return undefined;
  const { label, ...figures } = p;
  return { ...figures, ...(NOTES[id] ? { note: NOTES[id] } : {}), source: 'FDA label', url: DAILYMED + label };
}
