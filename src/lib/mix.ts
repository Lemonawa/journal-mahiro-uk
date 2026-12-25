import { aliasList, squash, type Combination, type ComboMatrix, type ComboStatus, type Detail, type IndexEntry } from './data';
import { tr } from './i18n';
import { MAOIS, mianserinWithMaoi, traitsOf, type Trait } from './traits';

/* Whether two substances are safe together. The answer comes from, in turn:
   each substance's own list of combinations (PsychonautWiki and TripSit, as
   synced), the TripSit matrix, and only then a cautious guess from what kind
   of drug each one is, which is always labelled as a guess, and failing
   that what AI makes of what each one does in the body (lib/traits.ts),
   which is always labelled as AI's. Where sources disagree the more
   serious answer wins. */

export type Verdict = ComboStatus | 'Unknown';

export const RANK: Record<Verdict, number> = {
  Dangerous: 6,
  Unsafe: 5,
  Caution: 4,
  Unknown: 3,
  Synergy: 2,
  'Low risk': 1,
  Decrease: 1,
};

export type Tone = 'danger' | 'warning' | 'info' | 'positive' | 'neutral';

export const VERDICT: Record<
  Verdict,
  { label: string;tone: Tone; meaning: string;}
> = {
  Dangerous: {
    label: 'Dangerous',
    tone: 'danger',
    meaning: 'Can cause serious harm or death. Don’t combine these.',
  },
  Unsafe: {
    label: 'Unsafe',
    tone: 'danger',
    meaning: 'A real risk of physical harm. Avoid this combination.',
  },
  Caution: {
    label: 'Caution',
    tone: 'warning',
    meaning: 'Not usually harmful in itself, but it can feel bad or overwhelming. Lower both doses.',
  },
  Synergy: {
    label: 'Stronger together',
    tone: 'info',
    meaning: 'Each makes the other stronger. Low risk if you take less of both.',
  },
  'Low risk': {
    label: 'Low risk',
    tone: 'positive',
    meaning: 'No harmful interaction is known. The effects simply add up.',
  },
  Decrease: {
    label: 'Weaker together',
    tone: 'positive',
    meaning: 'One dulls the other. Don’t take more to make up for it.',
  },
  Unknown: {
    label: 'Not documented',
    tone: 'neutral',
    meaning: 'No source covers this combination. That doesn’t mean it’s safe: start low and don’t use alone.',
  },
};

/** Entries the sync gives no group (scripts/sync-wikidata.mjs gives one only
 *  to the entries it writes itself), by what they are. The harmala plants
 *  and the brew made with them are MAOIs by what's in them. */
const SSRIS = new Set(['citalopram', 'escitalopram', 'fluoxetine', 'fluvoxamine', 'paroxetine', 'sertraline', 'dapoxetine']);

/** Every name a combination list might use for this substance: its own
 *  names, and the groups it belongs to ("Opioids", "2C-x", "MAOIs"). */
export function namesFor(e: IndexEntry): Set<string> {
  const keys = new Set<string>();
  const add = (s: string) => s && keys.add(squash(s));
  add(e.id);
  add(e.name);
  aliasList(e).forEach(add);

  // An antidote or blocker is filed with what it blocks (naloxone as an
  // opioid, flumazenil as a benzodiazepine, both as depressants), but a
  // list's rows for those families are about the drugs themselves: naloxone
  // does none of what "Opioids" does there, so it answers to its own names
  // alone, and what it meets is left to the rules below.
  const traits = traitsOf(e);
  if (traits.has('opioidblocker') || traits.has('benzoblocker')) return keys;

  const id = e.id.toLowerCase();
  const chem = (e.chemicalClass || '').toLowerCase();
  const group: Partial<Record<string, string>> = {
    Stimulant: 'stimulants',
    Depressant: 'depressants',
    Dissociative: 'dissociatives',
    Psychedelic: 'psychedelics',
    Opioid: 'opioids',
    Deliriant: 'deliriants',
  };
  if (group[e.category]) add(group[e.category]!);
  e.groups?.forEach(add);
  if (chem.includes('benzodiazepine') || chem.includes('thienodiazepine')) add('benzodiazepines');
  if (chem.includes('barbiturate')) add('barbiturates');
  if (chem.includes('amphetamine') || id.includes('amphetamine')) add('amphetamines');
  if (id.startsWith('2c-t-')) add('2c-t-x');
  else if (id.startsWith('2c-')) add('2c-x');
  if (id.startsWith('5-meo-')) add('5-meo-xxt');
  if (/nbome/.test(id)) ['nbomes', 'nbome', '25x-nbome'].forEach(add);
  if (/nboh/.test(id)) add('25x-nboh');
  if (/^do[a-z]{1,2}$/.test(id) && e.category === 'Psychedelic') add('dox');
  if (id === 'ghb' || id === 'gbl') add('ghb/gbl');
  if (id === 'dxm' || id === 'dextromethorphan') ['dxm', 'dextromethorphan'].forEach(add);
  if (id === 'mxe' || id === 'methoxetamine') ['mxe', 'methoxetamine'].forEach(add);
  if (id === 'amt') ['amt', 'αmt'].forEach(add);
  if (id === 'nitrous' || id === 'nitrous-oxide') add('nitrous');
  if (id === 'lithium-carbonate') add('lithium');
  if (id.includes('mushroom') || id === 'psilocybin' || id === 'psilocin') add('mushrooms');
  if (id === 'diphenhydramine') add('dph');
  // The antidepressants PsychonautWiki and TripSit list by name come with
  // no group and no combinations of their own, so each read "Not
  // documented" against tramadol, DXM and MDMA: the pairs they matter most
  // in. The matrix speaks of them as "SSRIs" and "MAOIs".
  if (SSRIS.has(id)) add('ssris');
  if (MAOIS.has(id)) add('maois');
  return keys;
}

/** SNRIs and tricyclics raise serotonin as SSRIs do, and TripSit's chart,
 *  which has a row for SSRIs and none for them, means them too where it
 *  warns of serotonin syndrome: with an MAOI, tramadol, DXM. They borrow
 *  that row's warnings only (Unsafe and worse), not its "low risk" cells,
 *  which were judged for SSRIs alone: a tricyclic sedates, an SSRI doesn't. */
const SEROTONERGIC_CLASSES = new Set(['snris', 'tricyclic antidepressants']);
function borrowed(e: IndexEntry): Set<string> {
  const keys = new Set<string>();
  if (SEROTONERGIC_CLASSES.has((e.chemicalClass || '').toLowerCase()) && !namesFor(e).has('ssris')) keys.add('ssris');
  return keys;
}

function fromMatrix(raw: string): ComboStatus {
  const s = raw.toLowerCase();
  if (s.includes('dangerous')) return 'Dangerous';
  if (s.includes('unsafe')) return 'Unsafe';
  if (s.includes('caution')) return 'Caution';
  if (s.includes('decrease')) return 'Decrease';
  if (s.includes('no synergy')) return 'Low risk';
  if (s.includes('synergy')) return 'Synergy';
  return 'Low risk';
}

/** Notes the sync wrote when it had nothing to say ("Documented unsafe
 *  interaction on PsychonautWiki.") say less than the verdict's own words. */
function isBoilerplate(note?: string) {
  return !note || /^(documented .* interaction on|tripsit classification|listed as a significant drug interaction on wikidata)/i.test(note);
}

export type Source = 'PsychonautWiki' | 'TripSit' | 'Wikidata' | NonNullable<Combination['from']> | 'Guess' | 'AI';

export interface PairResult {
  a: IndexEntry;
  b: IndexEntry;
  verdict: Verdict;
  note?: string;source?: Source;
}

function guess(a: IndexEntry, b: IndexEntry): PairResult | null {
  // An antidote or blocker is filed as the drug it blocks, so its kind says
  // the opposite of what it does: what it meets is left to the rules below,
  // which go by what each one does in the body (lib/traits.ts).
  const blocker = (e: IndexEntry) => {
    const t = traitsOf(e);
    return t.has('opioidblocker') || t.has('benzoblocker');
  };
  if (blocker(a) || blocker(b)) return null;
  const has = (c: string) => a.category === c || b.category === c;
  const both = (cs: string[]) => cs.includes(a.category) && cs.includes(b.category);
  if (both(['Depressant', 'Opioid']))
    return {
      a,
      b,
      verdict: 'Dangerous',
      source: 'Guess',
      note: tr('Both slow your breathing. Together they can stop it, and this is how most overdoses happen.'),
    };
  if (has('Dissociative') && (has('Depressant') || has('Opioid')))
    return {
      a,
      b,
      verdict: 'Dangerous',
      source: 'Guess',
      note: tr('Risk of passing out and vomiting while unable to protect your airway.'),
    };
  if (both(['Stimulant', 'Empathogen']))
    return {
      a,
      b,
      verdict: 'Caution',
      source: 'Guess',
      note: tr('Both push heart rate, blood pressure and body temperature up.'),
    };
  return null;
}

/* What AI makes of a pair no source covers, from what each one does
   (lib/traits.ts). The first rule that fits is the most serious. */
const RULES: { when: (x: Set<Trait>, y: Set<Trait>) => boolean; verdict: ComboStatus; note: () => string }[] = [
  {
    when: (x, y) => (x.has('maoi') && (y.has('serotonin') || y.has('maoi'))) || (y.has('maoi') && x.has('serotonin')),
    verdict: 'Dangerous',
    note: () => tr('Together they can cause serotonin syndrome: fever, shaking, confusion and a racing heart. It can kill.'),
  },
  {
    when: (x, y) => (x.has('maoi') && (y.has('stimulant') || y.has('dopamine'))) || (y.has('maoi') && (x.has('stimulant') || x.has('dopamine'))),
    verdict: 'Dangerous',
    note: () => tr('The MAOI stops the body clearing the other one, and blood pressure can climb to a dangerous level.'),
  },
  {
    when: (x, y) => (x.has('nitrate') && y.has('pde5')) || (y.has('nitrate') && x.has('pde5')),
    verdict: 'Dangerous',
    note: () => tr('Both widen blood vessels. Together blood pressure can fall far enough to faint, or to cause a heart attack or stroke.'),
  },
  // An antidote or blocker with what it blocks, before the pairs that slow
  // breathing: it takes the other one's place at the receptor instead of
  // adding to it, which is what reverses an overdose.
  {
    when: (x, y) => (x.has('opioidblocker') && y.has('opioid')) || (y.has('opioidblocker') && x.has('opioid')),
    verdict: 'Decrease',
    note: () =>
      tr(
        'One takes the other’s place on the opioid receptors without switching them on, so it undoes the opioid instead of adding to it: this is what reverses an overdose. It can bring on sudden withdrawal, and it can wear off while the opioid is still in the body, so slow breathing can come back. Taking more opioid to get past the block is how people overdose.'
      ),
  },
  {
    when: (x, y) => (x.has('benzoblocker') && y.has('benzo')) || (y.has('benzoblocker') && x.has('benzo')),
    verdict: 'Caution',
    note: () =>
      tr(
        'One takes the other’s place at the benzodiazepine site without switching it on, so it reverses the sedation instead of adding to it. In someone who takes benzodiazepines regularly it can bring on withdrawal and seizures, and it wears off first, so the sedation can come back.'
      ),
  },
  {
    when: (x, y) => x.has('breathing') && y.has('breathing'),
    verdict: 'Dangerous',
    note: () => tr('Both slow your breathing. Together they can stop it, and this is how most overdoses happen.'),
  },
  {
    when: (x, y) => (x.has('antabuse') && y.has('ethanol')) || (y.has('antabuse') && x.has('ethanol')),
    verdict: 'Unsafe',
    note: () => tr('With alcohol it causes flushing, vomiting, a pounding heart and a sharp fall in blood pressure.'),
  },
  {
    when: (x, y) => x.has('qt') && y.has('qt'),
    verdict: 'Unsafe',
    note: () => tr('Both change the heart’s rhythm in the same way. Together they can bring on a dangerous irregular heartbeat.'),
  },
  {
    when: (x, y) => (x.has('lithium') && y.has('nsaid')) || (y.has('lithium') && x.has('nsaid')),
    verdict: 'Unsafe',
    note: () => tr('The painkiller keeps lithium in the body, and lithium can build up to a poisonous level.'),
  },
  // Medicines for blood pressure and the heart (lib/traits.ts): the pairs
  // their labels warn against.
  {
    when: (x, y) => (x.has('betablocker') && y.has('cocaine')) || (y.has('betablocker') && x.has('cocaine')),
    verdict: 'Unsafe',
    note: () => tr('A beta blocker leaves cocaine free to narrow blood vessels, the heart’s own among them, so blood pressure can climb and chest pain get worse. Doctors avoid giving one for chest pain after cocaine.'),
  },
  {
    when: (x, y) => (x.has('betablocker') && y.has('ratecalcium')) || (y.has('betablocker') && x.has('ratecalcium')),
    verdict: 'Unsafe',
    note: () => tr('Both slow the heart and the passing of each beat through it. Together the pulse can fall dangerously low or the beat stop getting through: they’re combined only when a doctor is watching the heart rate.'),
  },
  {
    when: (x, y) => x.has('raas') && y.has('raas'),
    verdict: 'Unsafe',
    note: () => tr('Both block the same hormone system. Together they make kidney failure and dangerously high potassium more likely without protecting the heart any more, so they aren’t prescribed together.'),
  },
  {
    when: (x, y) => (x.has('lithium') && (y.has('raas') || y.has('diuretic'))) || (y.has('lithium') && (x.has('raas') || x.has('diuretic'))),
    verdict: 'Unsafe',
    note: () => tr('It makes the kidneys hold on to lithium, which can build up to a poisonous level. If both are prescribed, lithium levels are checked more often.'),
  },
  {
    when: (x, y) => x.has('serotonin') && y.has('serotonin'),
    verdict: 'Caution',
    note: () => tr('Both raise serotonin. Too much can cause serotonin syndrome: watch for shaking, sweating, fever and confusion.'),
  },
  {
    when: (x, y) => x.has('seizure') && y.has('seizure'),
    verdict: 'Caution',
    note: () => tr('Both make a seizure more likely.'),
  },
  {
    when: (x, y) => x.has('anticholinergic') && y.has('anticholinergic'),
    verdict: 'Caution',
    note: () => tr('Both block acetylcholine. Together they can cause confusion, overheating, a racing heart and trouble passing urine.'),
  },
  // Caffeine from more than one thing at once, and tea's with a stimulant.
  {
    when: (x, y) => x.has('caffeine') && y.has('caffeine'),
    verdict: 'Caution',
    note: () => tr('Both have caffeine, and it adds up. Count every cup and can: past about 200 mg at once or 400 mg in a day, jitters, a racing heart, sickness and lost sleep are likely. Caffeine pills or powder on top of strong tea are where people get poisoned.'),
  },
  {
    when: (x, y) => (x.has('tea') && y.has('stimulant')) || (y.has('tea') && x.has('stimulant')),
    verdict: 'Caution',
    note: () => tr('The caffeine adds to the stimulant’s push on heart rate, blood pressure and body temperature, and to the jitters and lost sleep. Keep the tea weak and the stimulant dose low, and drink water too.'),
  },
  {
    when: (x, y) => (x.has('coffee') && y.has('stimulant')) || (y.has('coffee') && x.has('stimulant')),
    verdict: 'Caution',
    note: () => tr('Coffee’s caffeine adds to the stimulant’s push on heart rate, blood pressure and body temperature, and to the jitters and lost sleep. Keep to one ordinary cup, skip the espresso, and drink water too.'),
  },
  // An energy drink with a stimulant, or with alcohol.
  {
    when: (x, y) => (x.has('energy') && y.has('stimulant')) || (y.has('energy') && x.has('stimulant')),
    verdict: 'Caution',
    note: () => tr('An energy drink’s caffeine adds to the stimulant’s push on heart rate, blood pressure and body temperature, and to the jitters and lost sleep. Energy drinks on top of a stimulant, more than one can, or with dancing in the heat, are how the heart gets pushed too far: skip the can, or keep to one, and drink water.'),
  },
  {
    when: (x, y) => (x.has('energy') && y.has('ethanol')) || (y.has('energy') && x.has('ethanol')),
    verdict: 'Caution',
    note: () => tr('Caffeine doesn’t sober you up: alcohol affects your body just as much, but you can feel less drunk than you are, so people mixing the two tend to drink more, binge and take risks, such as driving. Don’t mix them; if you do, count every drink, and drink water between them.'),
  },
  {
    when: (x, y) => x.has('stimulant') && y.has('stimulant'),
    verdict: 'Caution',
    note: () => tr('Both push heart rate, blood pressure and body temperature up.'),
  },
  {
    when: (x, y) => x.has('sedating') && y.has('sedating'),
    verdict: 'Caution',
    note: () => tr('Both make you drowsy. Together you may be slower and clumsier than you expect, so don’t drive.'),
  },
  {
    when: (x, y) => {
      const foggy = (t: Set<Trait>) => t.has('sedating') || t.has('dizzy') || t.has('anticholinergic');
      return foggy(x) && foggy(y);
    },
    verdict: 'Caution',
    note: () => tr('Both can make you dizzy, drowsy or confused. Together that adds up and falls are more likely, so start low and don’t drive.'),
  },
  {
    when: (x, y) => (x.has('dopamine') && y.has('antidopamine')) || (y.has('dopamine') && x.has('antidopamine')),
    verdict: 'Decrease',
    note: () => tr('One raises dopamine and the other blocks it, so each can undo what the other is for.'),
  },
  // What kind of drug each one is, as TripSit's chart has the kinds.
  {
    when: (x, y) => (x.has('psychedelic') && y.has('stimulant')) || (y.has('psychedelic') && x.has('stimulant')),
    verdict: 'Caution',
    note: () => tr('A stimulant can tip a trip into anxiety or paranoia, and both strain the heart.'),
  },
  {
    when: (x, y) => (x.has('psychedelic') && y.has('dissociative')) || (y.has('psychedelic') && x.has('dissociative')),
    verdict: 'Caution',
    note: () => tr('Together the trip can get much stronger and more confusing than either alone.'),
  },
  {
    when: (x, y) => (x.has('psychedelic') && y.has('cannabinoid')) || (y.has('psychedelic') && x.has('cannabinoid')),
    verdict: 'Caution',
    note: () => tr('Cannabis can make a trip much stronger and harder to predict, sometimes frightening.'),
  },
  {
    when: (x, y) => (x.has('breathing') && y.has('stimulant')) || (y.has('breathing') && x.has('stimulant')),
    verdict: 'Caution',
    note: () => tr('The stimulant can hide how much the depressant is doing. When it wears off, the depressant can hit harder.'),
  },
  {
    when: (x, y) => x.has('psychedelic') && y.has('psychedelic'),
    verdict: 'Synergy',
    note: () => tr('Both are psychedelics, so each makes the other stronger. Take much less of both.'),
  },
  {
    when: (x, y) => (x.has('psychedelic') && y.has('sedating')) || (y.has('psychedelic') && x.has('sedating')),
    verdict: 'Decrease',
    note: () => tr('A depressant dulls a trip. Don’t take more of either to make up for it.'),
  },
  // Blood pressure and the heart again: what to watch, and then, for two
  // that are often prescribed together, that their effects add up.
  {
    when: (x, y) => (x.has('betablocker') && y.has('adrenergic')) || (y.has('betablocker') && x.has('adrenergic')),
    verdict: 'Caution',
    note: () => tr('A beta blocker slows the pulse but doesn’t protect the heart from a stimulant, which can still narrow blood vessels and push blood pressure up. Keep the stimulant dose low.'),
  },
  {
    when: (x, y) => x.has('slowheart') && y.has('slowheart'),
    verdict: 'Caution',
    note: () => tr('Both slow the heart. Together the pulse can drop low enough to make you dizzy or faint.'),
  },
  {
    when: (x, y) => x.has('keepk') && y.has('keepk'),
    verdict: 'Caution',
    note: () => tr('Both make the body keep potassium. Together it can climb high enough to upset the heartbeat, so they’re prescribed together only with regular blood tests.'),
  },
  {
    when: (x, y) => (x.has('digoxin') && y.has('diuretic')) || (y.has('digoxin') && x.has('diuretic')),
    verdict: 'Caution',
    note: () => tr('The diuretic can lower potassium, and with less potassium digoxin poisons the heart more easily. Blood tests check both.'),
  },
  {
    when: (x, y) => (x.has('nsaid') && (y.has('raas') || y.has('diuretic'))) || (y.has('nsaid') && (x.has('raas') || x.has('diuretic'))),
    verdict: 'Caution',
    note: () => tr('Anti-inflammatory painkillers weaken its effect on blood pressure and, taken for more than a few days, can strain the kidneys, more so with a diuretic as well. An occasional dose is usually fine, and so is low-dose aspirin taken for the heart.'),
  },
  {
    when: (x, y) => (x.has('alpha1') && y.has('pde5')) || (y.has('alpha1') && x.has('pde5')),
    verdict: 'Caution',
    note: () => tr('Both widen blood vessels. Together blood pressure can drop sharply, more so in the first days of either: take the lowest dose of the erection medicine, hours apart from the alpha blocker.'),
  },
  {
    when: (x, y) => (x.has('bpmed') && y.has('ethanol')) || (y.has('bpmed') && x.has('ethanol')),
    verdict: 'Caution',
    note: () => tr('Alcohol lowers blood pressure for a few hours as well, so you may feel dizzy or faint, above all when standing up quickly. Drink less than usual, and sit or lie down if you feel light-headed.'),
  },
  {
    when: (x, y) => (x.has('diuretic') && y.has('overheat')) || (y.has('diuretic') && x.has('overheat')),
    verdict: 'Caution',
    note: () => tr('A diuretic dries the body out and can lower the sodium in the blood, and hours on MDMA or a stimulant do both too. Sip water steadily, no more than about 500 mL an hour, have something salty or a sports drink, and get help for a headache, vomiting or confusion.'),
  },
  {
    // Not guanfacine or clonidine, which are prescribed with stimulants for ADHD.
    when: (x, y) => (x.has('bpmed') && !x.has('sedating') && y.has('adrenergic')) || (y.has('bpmed') && !y.has('sedating') && x.has('adrenergic')),
    verdict: 'Caution',
    note: () => tr('The stimulant pushes blood pressure and heart rate up, against what this medicine is for, and strains a heart that may already need it. Keep the stimulant dose low.'),
  },
  {
    when: (x, y) => x.has('bpmed') && y.has('bpmed'),
    verdict: 'Low risk',
    note: () => tr('Medicines for blood pressure are often prescribed together, and their effects add up. In the first days of a new one, or after a dose goes up, standing up quickly can make you dizzy.'),
  },
  {
    when: (x, y) => x.has('lowbp') && y.has('lowbp'),
    verdict: 'Caution',
    note: () => tr('Both lower blood pressure. Standing up quickly can make you dizzy or faint.'),
  },
  {
    when: (x, y) => x.has('bleeding') && y.has('bleeding'),
    verdict: 'Caution',
    note: () => tr('Both make bleeding more likely. Watch for easy bruising, nosebleeds or black stools.'),
  },
  {
    when: (x, y) => x.has('liver') && y.has('liver'),
    verdict: 'Caution',
    note: () => tr('Both are hard on the liver.'),
  },
  // Metformin, which touches little but the kidneys and the blood's acid:
  // the few things that push the same way, and for the rest, what to watch.
  {
    when: (x, y) => (x.has('lactic') && y.has('ethanol')) || (y.has('lactic') && x.has('ethanol')),
    verdict: 'Caution',
    note: () => tr('Alcohol makes lactic acidosis from metformin more likely, and a lot of it without food can drop blood sugar. Keep it low and with a meal, don’t binge, and if you’ve been sick, ask a pharmacist whether to pause metformin.'),
  },
  {
    when: (x, y) => (x.has('lactic') && y.has('acidosis')) || (y.has('lactic') && x.has('acidosis')),
    verdict: 'Caution',
    note: () => tr('Both can make the blood more acidic, and together that adds up. Watch for fast deep breathing, unusual tiredness or stomach pain.'),
  },
  {
    when: (x, y) => (x.has('lactic') && y.has('overheat')) || (y.has('lactic') && x.has('overheat')),
    verdict: 'Caution',
    note: () => tr('Hours on it, in the heat with little water, dries the body out and strains the kidneys, and metformin builds up when they slow. Eat, sip water steadily, and if you’re vomiting, ask a pharmacist whether to pause metformin.'),
  },
  {
    when: (x, y) => (x.has('lactic') && y.has('nsaid')) || (y.has('lactic') && x.has('nsaid')),
    verdict: 'Caution',
    note: () => tr('Anti-inflammatory painkillers can strain the kidneys, and metformin builds up when they slow. The NHS lists them among what may not mix well with it: ask a pharmacist before taking them for more than a day or two.'),
  },
  {
    when: (x, y) => x.has('lactic') || y.has('lactic'),
    verdict: 'Low risk',
    note: () => tr('Metformin doesn’t act on the brain and isn’t broken down by the liver, so it isn’t known to change how this one works. If either makes you vomit or stop eating and drinking, ask a pharmacist whether to pause metformin until you’re eating again.'),
  },
  // And a blood pressure medicine with what it isn't known to touch. Not
  // verapamil, diltiazem, ivabradine or digoxin, which change or are
  // changed by too much to say so.
  {
    when: (x, y) => {
      const plain = (t: Set<Trait>) => t.has('bpmed') && !t.has('cyp3a4') && !t.has('digoxin');
      return plain(x) || plain(y);
    },
    verdict: 'Low risk',
    note: () => tr('This medicine isn’t known to change how the other one works. If either makes you dizzy, sit or lie down, and get up slowly.'),
  },
  // And a blocker with what it doesn't block.
  {
    when: (x, y) => [x, y].some((t) => t.has('opioidblocker') || t.has('benzoblocker')),
    verdict: 'Low risk',
    note: () =>
      tr('It blocks one kind of receptor and does nothing else there, so it isn’t known to change how the other one works.'),
  },
  // And an energy drink with what it isn't known to touch.
  {
    when: (x, y) => x.has('energy') || y.has('energy'),
    verdict: 'Low risk',
    note: () => tr('An energy drink isn’t known to change how this one works. Its caffeine can keep you awake and on edge, more so late in the day or from more than one can.'),
  },
  // And coffee with what it isn't known to touch.
  {
    when: (x, y) => x.has('coffee') || y.has('coffee'),
    verdict: 'Low risk',
    note: () => tr('Coffee isn’t known to change how this one works. Its caffeine can keep you awake and on edge, more so late in the day or from espresso.'),
  },
  // And tea with what it isn't known to touch.
  {
    when: (x, y) => x.has('tea') || y.has('tea'),
    verdict: 'Low risk',
    note: () => tr('Tea isn’t known to change how this one works. Strong tea’s caffeine can keep you awake and on edge, more so late in the day.'),
  },
];

/** Two catalogue entries for the same active drug (lithium and its carbonate
 *  salt). Not a mix: taking both is taking more of the one. */
export const sameDrug = (a: IndexEntry, b: IndexEntry) =>
  a.id === b.id ||
  (a.id === 'lithium' && b.id === 'lithium-carbonate') ||
  (a.id === 'lithium-carbonate' && b.id === 'lithium');

export function inferred(a: IndexEntry, b: IndexEntry): PairResult | null {
  if (sameDrug(a, b)) return null;
  const x = traitsOf(a);
  const y = traitsOf(b);
  const rule = RULES.find((r) => r.when(x, y));
  return rule ? { a, b, verdict: rule.verdict, source: 'AI', note: rule.note() } : null;
}

export function checkPair(
  a: IndexEntry,
  b: IndexEntry,
  detailA: Detail | undefined,
  detailB: Detail | undefined,
  matrix: ComboMatrix | undefined
): PairResult {
  if (a.id === b.id) return { a, b, verdict: 'Unknown' };
  // As serious as anything else that raises lithium (RULES).
  if (sameDrug(a, b))
    return { a, b, verdict: 'Unsafe', note: tr('These are the same drug. Taken together the doses add up, and lithium can build up to a poisonous level.') };
  const found: PairResult[] = [];
  const keysA = namesFor(a);
  const keysB = namesFor(b);
  const maoiPair = mianserinWithMaoi(a, b);
  if (maoiPair) (a.id === 'mianserin' ? keysB : keysA).add('maois');

  const scan = (d: Detail | undefined, other: Set<string>) => {
    const selfKey = d ? squash(d.id) : '';
    for (const c of d?.combinations ?? []) {
      const target = squash(c.substance);
      // Ignore stray self-entries in upstream lists (TripSit's lithium row
      // carries a misplaced MXE warning under "Lithium").
      if (selfKey && target === selfKey) continue;
      if (other.has(target))
        found.push({
          a,
          b,
          verdict: c.status,
          note: isBoilerplate(c.note) ? undefined : c.note,
          source: c.ai ? 'AI' : c.from ? c.from : c.note?.startsWith('TripSit') ? 'TripSit' : c.note?.includes('on Wikidata') ? 'Wikidata' : 'PsychonautWiki',
        });
    }
  };
  scan(detailA, keysB);
  scan(detailB, keysA);

  // Keep the label's warning while the detail page is loading.
  if (maoiPair && !found.some(r => r.source === 'UK SmPC'))
    found.push({ a, b, verdict: 'Unsafe', source: 'UK SmPC' });

  if (matrix) {
    const lentA = borrowed(a);
    const lentB = borrowed(b);
    for (const [rk, row] of Object.entries(matrix)) {
      const r = squash(rk);
      if (!keysA.has(r) && !lentA.has(r)) continue;
      for (const [ck, cell] of Object.entries(row)) {
        const c = squash(ck);
        if (!keysB.has(c) && !lentB.has(c)) continue;
        const verdict = fromMatrix(cell.status);
        const lent = !keysA.has(r) || !keysB.has(c);
        if (lent && RANK[verdict] < RANK.Unsafe) continue;
        found.push({ a, b, verdict, note: cell.note, source: 'TripSit' });
      }
    }
  }

  // Wikidata says only that two drugs interact, not how badly, and the sync
  // files every such pair as Caution. Where that is all a source has, what
  // the two are known to do (an MAOI with a stimulant) may say worse, and
  // the worse answer stands.
  if (found.length && found.every((f) => f.source === 'Wikidata')) {
    const said = Math.max(...found.map((f) => RANK[f.verdict]));
    const worse = [guess(a, b), inferred(a, b)]
      .filter((r): r is PairResult => !!r && RANK[r.verdict] > said)
      .sort((x, y) => RANK[y.verdict] - RANK[x.verdict])[0];
    if (worse) return worse;
  }

  if (found.length) {
    found.sort((x, y) => RANK[y.verdict] - RANK[x.verdict] || Number(!x.note) - Number(!y.note));
    const top = found[0];
    // Borrow a note from an agreeing source if the winner has none.
    const note = top.note ?? found.find((f) => f.verdict === top.verdict && f.note)?.note;
    return { ...top, note };
  }
  const g = guess(a, b);
  const i = inferred(a, b);
  if (g && (!i || RANK[g.verdict] >= RANK[i.verdict])) return g;
  return i ?? { a, b, verdict: 'Unknown' };
}

export function worst(results: PairResult[]): PairResult | undefined {
  return [...results].sort((x, y) => RANK[y.verdict] - RANK[x.verdict])[0];
}

/* The families TripSit's chart speaks of as one ("Opioids", "SSRIs"), as
   an entry the checker can read: its kind and family give it the traits
   the guesses and AI's rules go by (lib/traits.ts). */
const FAMILIES: Record<string, { name: string; category: IndexEntry['category']; chemicalClass: string }> = {
  opioids: { name: 'Opioids', category: 'Opioid', chemicalClass: '' },
  benzodiazepines: { name: 'Benzodiazepines', category: 'Depressant', chemicalClass: 'Benzodiazepine' },
  amphetamines: { name: 'Amphetamines', category: 'Stimulant', chemicalClass: 'Substituted amphetamines' },
  ssris: { name: 'SSRIs', category: 'Antidepressant', chemicalClass: 'SSRI' },
  maois: { name: 'MAOIs', category: 'Antidepressant', chemicalClass: 'MAOI' },
  '2c-x': { name: '2C-x', category: 'Psychedelic', chemicalClass: 'Phenethylamine' },
  '2c-t-x': { name: '2C-T-x', category: 'Psychedelic', chemicalClass: 'Phenethylamine' },
  '5-meo-xxt': { name: '5-MeO-xxT', category: 'Psychedelic', chemicalClass: 'Tryptamine' },
  dox: { name: 'DOx', category: 'Psychedelic', chemicalClass: 'Phenethylamine' },
  nbomes: { name: 'NBOMes', category: 'Psychedelic', chemicalClass: 'Phenethylamine' },
};
/** A row of the chart that is one substance under another name. */
const CHART_ID: Record<string, string> = { 'ghb/gbl': 'ghb' };

function family(key: string): IndexEntry | undefined {
  const f = FAMILIES[key];
  if (!f) return undefined;
  return {
    id: key,
    name: f.name,
    aliases: '',
    category: f.category,
    chemicalClass: f.chemicalClass,
    form: 'pill' as IndexEntry['form'],
    status: '',
    primaryBand: null,
    primaryDuration: null,
    richness: 0,
    groups: [key],
  };
}

export interface MixRow {
  /** The substance, or none for a family ("Opioids"). */
  entry?: IndexEntry;
  /** A family's name, or a name from the list that isn't in the catalogue. */
  name: string;
  verdict: Verdict;
  source?: Source;
}

/** What a substance does with each thing people most often take it with
 *  (every row of TripSit's chart), and with whatever else its own sources
 *  name: the same answer the mix checker gives for each pair, so its page
 *  says something of alcohol, an opioid or a benzodiazepine even where its
 *  own list is empty. */
export function mixRows(
  self: IndexEntry,
  detail: Detail,
  matrix: ComboMatrix | undefined,
  byId: Map<string, IndexEntry>,
  resolve: (name: string) => IndexEntry | undefined,
): MixRow[] {
  const rows = new Map<string, MixRow>();
  /** Every name a row answers to, so the list doesn't name it twice. */
  const named = new Map<string, string>();
  const put = (key: string, row: MixRow, names: string[]) => {
    rows.set(key, row);
    for (const n of names) if (n) named.set(squash(n), key);
  };
  for (const k of Object.keys(matrix ?? {})) {
    // A family is read as one, though the catalogue has a page by its name
    // ("Opioids"), which says nothing of what it does.
    const fam = family(k);
    const real = fam ? undefined : byId.get(CHART_ID[k] ?? k);
    const other = fam ?? real;
    if (!other || sameDrug(self, other) || other.learn) continue;
    const r = checkPair(self, other, detail, undefined, matrix);
    put(other.id, { entry: real, name: other.name, verdict: r.verdict, source: r.source }, [
      k,
      other.id,
      other.name,
      ...aliasList(other),
    ]);
  }
  for (const c of detail.combinations) {
    const other = resolve(c.substance);
    if (other && sameDrug(self, other)) continue;
    const source: Source | undefined = c.ai ? 'AI' : (c.from as Source | undefined);
    const at = named.get(squash(c.substance)) ?? (other && named.get(squash(other.id)));
    if (at) {
      // Named already (the chart's row read this list too): a more serious
      // word in it still counts, and any word counts over none.
      const prev = rows.get(at)!;
      if (prev.verdict === 'Unknown' || RANK[c.status] > RANK[prev.verdict]) rows.set(at, { ...prev, verdict: c.status, source });
      continue;
    }
    put(other?.id ?? squash(c.substance), { entry: other, name: other?.name ?? c.substance, verdict: c.status, source }, [c.substance, other?.id ?? '']);
  }
  return [...rows.values()];
}
