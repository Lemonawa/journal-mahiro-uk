import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEART_MEDICINES } from './lib/heart-medicines.mjs';
import { TEAS } from './lib/teas.mjs';
import { ENERGY_DRINKS } from './lib/energy-drinks.mjs';
import { COFFEE } from './lib/coffee.mjs';
import { SUGARS } from './lib/sugars.mjs';
import { VITAMINS } from './lib/vitamins.mjs';
import { HERBS } from './lib/herbs.mjs';
import { AVIZAFONE } from './lib/avizafone.mjs';
import { COUGH_MEDICINES } from './lib/cough-medicines.mjs';
import { ISRIB } from './lib/isrib.mjs';
import { CAFFEINE_TOLERANCE, TOLERANCE_WARNINGS } from './lib/caffeine-tolerance.mjs';
import { GABAPENTIN_LABEL_WARNINGS } from './lib/gabapentin-label.mjs';
import { READER_WARNINGS } from './lib/reader-warnings.mjs';
import { withExtendedRelease } from './lib/extended-release.mjs';
import { asSourced } from './lib/dose-levels.mjs';
import { withLabelDoses } from './lib/label-doses.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'data');
const SUB_DIR = path.join(OUT_DIR, 'substances');

const TRIPSIT_DRUGS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/drugs.json';
const TRIPSIT_COMBOS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/combos.json';
const PW_GRAPHQL_URL = 'https://api.psychonautwiki.org/';

const PW_QUERY = `{
  substances(limit: 1000) {
    name
    url
    toxicity
    addictionPotential
    class {
      chemical
      psychoactive
    }
    tolerance {
      full
      half
      zero
    }
    crossTolerances
    roas {
      name
      dose {
        units
        threshold
        light { min max }
        common { min max }
        strong { min max }
        heavy
      }
      duration {
        onset { min max units }
        comeup { min max units }
        peak { min max units }
        offset { min max units }
        afterglow { min max units }
        total { min max units }
      }
      bioavailability { min max }
    }
    uncertainInteractions { name }
    unsafeInteractions { name }
    dangerousInteractions { name }
  }
}`;

function slugify(str) {
  return String(str)
    .toLowerCase()
    .trim()
    .replace(/[()]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normKey(str) {
  return String(str).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function formatNum(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(2)));
}

function formatUnit(u) {
  if (!u) return 'mg';
  const low = u.toLowerCase().trim();
  if (low === 'ug' || low === 'µg' || low === 'μg' || low === 'mcg') return 'μg';
  if (low === 'mg') return 'mg';
  if (low === 'g' || low === 'grams') return 'g';
  if (low === 'ml') return 'mL';
  return u;
}

function formatDurationRange(range) {
  if (!range) return null;
  const { min, max, units } = range;
  if (min == null && max == null) return null;
  const unitMap = {
    seconds: 's',
    second: 's',
    minutes: 'min',
    minute: 'min',
    hours: 'h',
    hour: 'h',
    days: 'd',
    day: 'd',
  };
  const u = unitMap[(units || '').toLowerCase()] || units || '';
  if (min != null && max != null && min !== max) {
    return `${formatNum(min)}–${formatNum(max)} ${u}`.trim();
  }
  const val = min != null ? min : max;
  return `${formatNum(val)} ${u}`.trim();
}

function capitalizeRoa(name) {
  const map = {
    oral: 'Oral',
    sublingual: 'Sublingual',
    buccal: 'Buccal',
    insufflated: 'Insufflated',
    intranasal: 'Insufflated',
    inhaled: 'Inhaled',
    smoked: 'Smoked',
    vaporized: 'Vaporized',
    rectal: 'Rectal',
    intramuscular: 'Intramuscular',
    im: 'Intramuscular',
    intravenous: 'Intravenous',
    iv: 'Intravenous',
    subcutaneous: 'Subcutaneous',
    transdermal: 'Transdermal',
  };
  const low = String(name || 'oral').toLowerCase().trim();
  return map[low] || name.charAt(0).toUpperCase() + name.slice(1);
}

function parseRangeNumbers(str) {
  if (!str) return null;
  const clean = String(str).replace(/,/g, '');
  const nums = clean.match(/\d+(\.\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const a = parseFloat(nums[0]);
  const b = nums.length > 1 ? parseFloat(nums[1]) : a;
  const unitMatch = clean.match(/(µg|μg|ug|mcg|mg|ml|g)\b/i);
  const unit = unitMatch ? formatUnit(unitMatch[1]) : null;
  return { low: Math.min(a, b), high: Math.max(a, b), unit };
}

function mapCategory(pwClasses = [], tsCategories = []) {
  const all = [...pwClasses, ...tsCategories].map((c) => String(c).toLowerCase());
  const has = (kw) => all.some((x) => x.includes(kw));

  if (has('endocrine') || has('hormone')) return 'Endocrine';
  // A sleeping pill that can make one see things (zolpidem, zopiclone,
  // eszopiclone, gaboxadol: "Hallucinogens, Depressant") is a depressant
  // first. Filed as a psychedelic, the mix checker didn't count it among the
  // depressants, and zolpidem with alcohol read "Not documented".
  if (has('hallucinogen') && !has('psychedelic') && !has('lysergamide') && (has('depressant') || has('hypnotic') || has('sedative')))
    return 'Depressant';
  if (has('psychedelic') || has('hallucinogen') || has('lysergamide')) return 'Psychedelic';
  if (has('dissociative')) return 'Dissociative';
  if (has('empathogen') || has('entactogen')) return 'Empathogen';
  if (has('opioid') || has('opiate')) return 'Opioid';
  if (has('depressant') || has('benzodiazepine') || has('barbiturate') || has('sedative') || has('gabapentinoid') || has('gaba')) {
    return 'Depressant';
  }
  if (has('stimulant') || has('amphetamine') || has('cathinone') || has('phenidate') || has('eugeroic')) {
    return 'Stimulant';
  }
  if (has('cannabinoid')) return 'Cannabinoid';
  if (has('nootropic') || has('racetam')) return 'Nootropic';
  if (has('deliriant') || has('anticholinergic')) return 'Deliriant';
  return 'Other';
}

function formatDoseText(str) {
  if (!str) return '';
  return String(str)
    .replace(/µg|ug|mcg/gi, 'μg')
    .replace(/(\d)(μg|mg|ml|g)\b/gi, '$1 $2')
    .replace(/\s*-\s*/g, '–')
    .replace(/\s+/g, ' ')
    .trim();
}

function niceCeiling(val) {
  if (!Number.isFinite(val) || val <= 0) return 100;
  const exp = Math.pow(10, Math.floor(Math.log10(val)));
  const frac = val / exp;
  let nice;
  if (frac <= 1) nice = 1;
  else if (frac <= 1.2) nice = 1.2;
  else if (frac <= 1.5) nice = 1.5;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 3) nice = 3;
  else if (frac <= 4) nice = 4;
  else if (frac <= 5) nice = 5;
  else if (frac <= 6) nice = 6;
  else if (frac <= 8) nice = 8;
  else nice = 10;
  return Number((nice * exp).toFixed(2));
}

function roaPriority(roaName, preferSublingual = false) {
  const r = String(roaName || '').toLowerCase();
  if (preferSublingual && r.includes('sublingual')) return 0;
  if (r.includes('oral')) return 1;
  if (r.includes('sublingual')) return 2;
  if (r.includes('buccal')) return 3;
  if (r.includes('transdermal')) return 4;
  if (r.includes('insufflat') || r.includes('intranasal')) return 5;
  if (r.includes('vaporiz') || r.includes('inhal') || r.includes('smok')) return 6;
  if (r.includes('rectal')) return 7;
  if (r.includes('intramuscular') || r.includes('subcutaneous')) return 8;
  if (r.includes('intravenous')) return 9;
  return 10;
}

/* TripSit's notes as whole sentences where they read as fragments: what to
   avoid and why, so a warning says all of what it means. */
const ADVISORY_WORDING = new Map([
  ["Combining with any medications or substance contraindicated with MAOI's particuarly SSRI's, MDxx compounds and Amphetamines. Refer to http://wiki.tripsit.me/images/d/d6/TripSitDrugComboChart.gif for more info.", "Don't take it with any medicine or substance that mustn't be mixed with an MAOI, above all SSRIs, MDxx compounds such as MDMA, and amphetamines: together they can cause serotonin syndrome or a dangerous rise in blood pressure. TripSit's chart of drug combinations has more: http://wiki.tripsit.me/images/d/d6/TripSitDrugComboChart.gif"],
  ["Combining with any medications or substance contraindicated with MAOI's particuarly SSRI's, MDxx compounds and Amphetamines. Refer to http://wiki.tripsit.me/wiki/Drug_combinations for more information.", "Don't take it with any medicine or substance that mustn't be mixed with an MAOI, above all SSRIs, MDxx compounds such as MDMA, and amphetamines: together they can cause serotonin syndrome or a dangerous rise in blood pressure. TripSit's page on drug combinations has more: http://wiki.tripsit.me/wiki/Drug_combinations"],
  ["Avoid: All other CNS depressants.", "Don't take it with alcohol, opioids, benzodiazepines or any other depressant: together they slow breathing, and the mix can be fatal."],
  ["Insufflating does not appear to raise the bioavailability than oral ingestion, and can cause damage to nasal cavities.", "Snorting it doesn't make more of it reach the body than swallowing it, and it can damage the inside of the nose."],
  ["Avoid: Other psychedelics, stimulants, redosing", "Don't take it with other psychedelics or stimulants, and don't redose: each adds to the strain on the heart and the mind."],
  ["Do not exceed 1500ug.", "Don't take more than 1500 µg: NBOMes work at well under a milligram, and a little too much can be dangerous."],
  ["Avoid: Other psychedelics, stimulants, and compulsive redosing", "Don't take it with other psychedelics or stimulants, and don't keep redosing: each adds to the strain on the heart and the mind."],
  ["Avoid: Other psychedelics, stimulants, and redosing", "Don't take it with other psychedelics or stimulants, and don't redose: each adds to the strain on the heart and the mind."],
  ["Avoid: Other psychedelics, stimulants, and redosing.", "Don't take it with other psychedelics or stimulants, and don't redose: each adds to the strain on the heart and the mind."],
  ["Potentially fatal at heavy dosages.", "A heavy dose can kill."],
  ["Avoid: MAOI's as the dangers with 2C-T-7 could also fall into this substance as well (for example serotonin syndrome)", "Don't take it with an MAOI: like 2C-T-7, it may carry the same dangers with one, such as serotonin syndrome."],
  ["Avoid: It is likely that this also has the MAO-A properties of the likes of 2c-t-7.", "Don't take it with an MAOI or anything that mustn't be mixed with one: like 2C-T-7, it probably acts on MAO-A itself."],
  ["Do not take if currently taking a MAOI.", "Don't take it if you're taking an MAOI."],
  ["Rapid onset. 3-fmc is very harsh on the nasal membranes", "It comes on fast, and it is very harsh on the inside of the nose."],
  ["Repeated dosing appears to lengthen after-effects of sleeplessness/insomnia.", "Taking more doses seems to make the sleeplessness afterwards last longer."],
  ["Avoid: Other stimulants.", "Don't take it with other stimulants: together they push the heart rate and blood pressure up and strain the heart."],
  ["The freebase salt form of 4-AcO-DiPT is 10% more potent than the HC1 salt form. These dosages are provided for the freebase salt", "The freebase is about 10% stronger than the hydrochloride salt, and the doses here are for the freebase."],
  ["Avoid: This tryptamine may work differently than other tryptamines. Caution is recommended for all mixes with it.", "Be careful mixing it with anything: this tryptamine may work differently from others."],
  ["Avoid: Drugs that can raise blood pressure, such as stimulants.", "Don't take it with anything that raises blood pressure, such as stimulants."],
  ["Avoid: Other stimulants and depressants. MXE is also to be avoided (possibility of serotonin syndrome). See combination information for more.", "Don't take it with other stimulants or with depressants, and avoid MXE too, which may cause serotonin syndrome with it. The combinations below say more."],
  ["Tentative data as of writing.", "The dose data here is tentative: little was known when it was written."],
  ["As of writing this note, this substance has not been reported on dosages past 2mg. Caution should be given when dosing. The drug is near eqipotent to DOI.", "Nobody had reported taking more than 2 mg when this was written, so dose with care. It is about as strong as DOI."],
  ["The drug does not appear to be active rectally.", "It doesn't seem to work rectally."],
  ["These doses are very tentative.", "These doses are very tentative."],
  ["Avoid: Anything which releases serotonin, such as MDMA and DXM.", "Don't take it with anything that releases serotonin, such as MDMA or DXM: together they can cause serotonin syndrome."],
  ["Hospitalizations have occured with as doses as low as 8mg", "People have been taken to hospital after as little as 8 mg."],
  ["Avoid: MAOI's.", "Don't take it with an MAOI."],
  ["It is not recommended to consume more than 200mg in a night", "Don't take more than 200 mg in a night."],
  ["There are some users that report to be fatigued for the following days.", "Some people feel tired for days afterwards."],
  ["Avoid: Other stimulants and drugs that raise blood pressure.", "Don't take it with other stimulants or anything that raises blood pressure: together they strain the heart."],
  ["~3.75mg Freebase = ~125ug Fentanyl IV = ~10mg Morphine IV'd.", "About 3.75 mg of the freebase is as strong as about 125 µg of fentanyl or about 10 mg of morphine, both injected into a vein."],
  ["Please exercise extreme caution with this substance.", "Take great care with this one."],
  ["Adderall XR is extended release. Effects take a while to begin, and last much longer", "Adderall XR is extended release: it takes a while to start working, and lasts much longer."],
  ["Avoid: It can induce serotonergic neurotoxicity similar to the likes of MDMA. Do not combine this drug if you take an MAOi.", "Don't take it with an MAOI. It can damage serotonin nerve cells, as MDMA can."],
  ["Alcohol consumption should be spread out over a few hours and ideally separated by water breaks. Check the label on alcohol for unit content", "Spread drinks out over a few hours, ideally with water in between, and check the label for how many units each one has."],
  ["Avoid: cannabis (can potentiate effects)", "Be careful with cannabis: it can make the effects stronger."],
  ["Avoid: When taken for a long period of time, abrupt discontinuation is highly unadvised. Avoid combining other depressants such as alcohol.", "Don't stop suddenly after taking it for a long time, and don't take it with alcohol or other depressants: together they slow breathing."],
  ["Avoid: other stimulants, and depressants. Mixing depressants and stimulants is not good for the heart. MXE is also to be avoided (possibility of serotonin syndrome).", "Don't take it with other stimulants or with depressants: mixing the two is hard on the heart. Avoid MXE too, which may cause serotonin syndrome with it."],
  ["Avoid: Other MAOIs http://www.erowid.org/chemicals/maois/maois_info3.shtml", "Don't take it with another MAOI. Erowid explains why: http://www.erowid.org/chemicals/maois/maois_info3.shtml"],
  ["Rapid onset.", "It comes on fast."],
  ["Maximum daily dose is 4g", "Don't take more than 4 g a day."],
  ["The median lethal dose at which 50% of participants die (LD50) from either armodafinil or modafinil for human beings has never been reached.", "No dose of armodafinil or modafinil has been found that kills half of the people who take it (the LD50)."],
  ["Avoid: Acetazolamide, Ammonium Chloride, Alcohol, Tolbutamide, Chlorpropamide, Warfarin, Methotrexate, Phenytoin, Probenecid, Valproic Acid, Other NSAIDs, Corticosteroids, Spironolactone, Penicillin G, Vitamin C", "Don't take it with alcohol, other NSAIDs, corticosteroids, warfarin, methotrexate, phenytoin, valproic acid, probenecid, spironolactone, tolbutamide, chlorpropamide, acetazolamide, ammonium chloride, penicillin G or vitamin C: each can change how much of one or the other is in the blood, or add to the harm to the stomach and kidneys."],
  ["Potentially lethality increases significantly when mixed with depressants like alcohol or opioids.", "Taken with alcohol, opioids or other depressants, it becomes far more likely to kill: together they slow breathing until it can stop."],
  ["Anticholinergic effects at high doses (around 500mg)", "High doses, around 500 mg, have anticholinergic effects: a dry mouth, a fast heartbeat, trouble passing urine and confusion."],
  ["Efects can last up to many days.", "The effects can last for days."],
  ["Avoid all other CNS depressants.", "Don't take it with alcohol, opioids, benzodiazepines or any other depressant: together they slow breathing, and the mix can be fatal."],
  ["Tolerance raises very fast", "Tolerance builds very fast."],
  ["Rapid onset. Typically taken up to three times a day.", "It comes on fast, and is usually taken up to three times a day."],
  ["Avoid CNS depressants and smoking", "Don't take it with alcohol or other depressants, and don't smoke while using it: heated, its vapour can turn into a poisonous gas."],
  ["Caution: Do not mix with any CNS depressants. The combination can prove to be fatal and also increases likelihood of blacking out.", "Don't take it with alcohol or any other depressant: the mix can be fatal, and makes blacking out more likely."],
  ["Avoid: All other CNS depressants", "Don't take it with alcohol, opioids, benzodiazepines or any other depressant: together they slow breathing, and the mix can be fatal."],
  ["Avoid: All CNS depressants.", "Don't take it with alcohol, opioids, benzodiazepines or any other depressant: together they slow breathing, and the mix can be fatal."],
  ["Rapid onset. Depending on purity, dosage will vary", "It comes on fast, and how much to take depends on how pure it is."],
  ["Avoid: Dosing other medications/drugs that contain acetaminophen or consuming too high dosages of acetaminophen that is often found mixed with codeine. Acetaminophen is also known as Tylenol, Panadol, and paracetamol.", "Don't take anything else with paracetamol in it, and don't take too much: it is often mixed with codeine, and too much harms the liver. Paracetamol is also called acetaminophen, Tylenol and Panadol."],
  ["Avoid: Yes. Just avoid it.", "Don't take it at all."],
  ["See http://dxm.tripsit.me for mg/weight doses, among other things. Deaths have been reported at 25mg/kg", "Deaths have been reported at 25 mg/kg. TripSit has doses by body weight, and more: http://dxm.tripsit.me"],
  ["Avoid: All CNS depressants. And all together if you have a history of issues with your Kidneys, Liver, Heart and any Respiratory Disorders.", "Don't take it with alcohol or any other depressant, and don't take it at all if you've had problems with your kidneys, liver, heart or breathing."],
  ["Potentially lethal when mixed with depressants like alcohol or opioids.", "Taken with alcohol, opioids or other depressants, it can kill: together they slow breathing until it can stop."],
  ["Avoid CNS depressants and smoking.", "Don't take it with alcohol or other depressants, and keep cigarettes and flames well away: the vapour catches fire very easily."],
  ["It is recommended to cold water extract the dihydrocodeine out if the pills are in combination with other substances", "If the pills also contain other drugs, such as paracetamol, a cold water extraction can separate the dihydrocodeine out."],
  ["Dimethocaine shows strong inter-individual variability due to NAT2 polymorphism. Redosing and high doses substantially increase cardiovascular and tissue toxicity risk.", "It affects people very differently, because a gene (NAT2) that breaks it down varies. Redosing and high doses greatly raise the risk to the heart and the body's tissues."],
  ["Avoid: Many oral diphenhydramine preparations contain analgesics such as acetaminophen or aspirin, which can be toxic to the liver in high doses.", "Many diphenhydramine pills also contain a painkiller such as paracetamol or aspirin, which harms the liver in high doses: check the label before taking more."],
  ["Avoid: Double dosing as it has a fairly long onset. Also any stimulant that's stronger than caffeine, and even then it can get quite uncomfortable.", "Don't take a second dose because the first seems slow: it takes a while to come on. Don't take it with any stimulant stronger than caffeine, and even caffeine can make it quite uncomfortable."],
  ["Avoid: cannabis (Can potentiate effects)", "Be careful with cannabis: it can make the effects stronger."],
  ["Avoid: Redosing/double dosing the drug. It is recommended to avoid all other amphetamines.", "Don't redose, and don't take it with any other amphetamine."],
  ["Avoid: A fair amount of oral dramamine preparations contain NSAID's which can be toxic to your liver at high doses.", "Many dimenhydrinate pills also contain a painkiller, which can harm the liver at high doses: check the label before taking more."],
  ["Avoid: Other dissociatives, alcohol, benzodiazepines, opioids, and other CNS depressants.", "Don't take it with other dissociatives, alcohol, benzodiazepines, opioids or any other depressant."],
  ["Avoid: Other depressants such as Alcohol and Opioids.", "Don't take it with alcohol, opioids or other depressants: together they slow breathing."],
  ["Potentially lethal when mixed with depressants like alcohol, benzodiazepines or opioids.", "Taken with alcohol, benzodiazepines, opioids or other depressants, it can kill: together they slow breathing until it can stop."],
  ["Very potent opioid, be very careful while dosing.", "It is a very potent opioid, so measure every dose with great care."],
  ["Avoid: Alcohol and other depressants.", "Don't take it with alcohol or other depressants: together they slow breathing."],
  ["Avoid: Alcohol, benzodiazepines, and other depressants", "Don't take it with alcohol, benzodiazepines or other depressants: together they slow breathing."],
  ["Heroin dose varies greatly depending on quality and tolerance.", "How much heroin to take varies a great deal with how pure it is and your tolerance."],
  ["Avoid: Stimulants, 2C-X compounds, CNS depressants, Tramadol, DXM, MXE.", "Don't take it with stimulants, 2C-x compounds, depressants, tramadol, DXM or MXE."],
  ["Avoid: The drug is reported to have traces of 2C-T-2 in imperfect synthesis. As a result, individuals ingesting HOT-2 may run the risk of additionally ingesting 2C-T-2, which notably has MAOI properties.", "Be careful mixing it with anything: badly made HOT-2 is reported to contain traces of 2C-T-2, which acts as an MAOI."],
  ["The dose curve is reported to be abnormal. As such, additional caution is advised when dosing. It is suggested that there may be MAOI effects as similiar with 2C-T-7.", "Its effects are reported not to rise evenly with the dose, so take extra care. It may act as an MAOI, as 2C-T-7 does."],
  ["Avoid: Anticholinergic drugs, including first-generation antihistamines, acetylcholinesterase inhibitors, cholinergic drugs- as it may add to the negative side-effects.", "Don't take it with anticholinergic drugs, including older antihistamines, or with acetylcholinesterase inhibitors or other cholinergic drugs: they can add to its side effects."],
  ["Avoid: Alcohol due to CNS depression. Grapefruit juice, which inhibits enzymes that leads to increased abosrbtion rate, risking possible overdose.", "Don't take it with alcohol, which adds to the sedation, or with grapefruit juice, which slows how fast the body clears it and so can lead to an overdose."],
  ["Avoid: Alcoholic beverages, other NSAIDs.", "Don't take it with alcohol or other NSAIDs: together they are harder on the stomach."],
  ["Very atypical dosing curve, caution is advised.", "Its effects don't rise with the dose in the usual way, so take care."],
  ["Avoid: Other CNS depressants.", "Don't take it with alcohol, opioids, benzodiazepines or other depressants: together they slow breathing."],
  ["Doses are given for pure kavalactones, usually 5-20% of kava.", "The doses are for kavalactones themselves, which make up about 5 to 20% of kava."],
  ["Avoid: Driving, walking, motor activity. Mixing with other depressants such as alcohol, benzodiazepines, and opioids.", "Don't drive, and move about as little as you can while on it. Don't take it with alcohol, benzodiazepines, opioids or other depressants: together they slow breathing."],
  ["Avoid: Other stimulants", "Don't take it with other stimulants: together they push the heart rate and blood pressure up and strain the heart."],
  ["There is a risk of blacking out at higher dosages. 1mg Lorazepam ~= 10mg Diazepam.", "Higher doses can make you black out. 1 mg of lorazepam is about as strong as 10 mg of diazepam."],
  ["Caution is recommended for cannabis due to potentiation and related change in effects.", "Be careful with cannabis: it can make the effects stronger and change them."],
  ["Higher dosages may increase neurotoxic effects", "Higher doses may do more harm to the brain's serotonin nerve cells."],
  ["The dosage data is tentative. Potency and composition of batches vary significantly and as such caution should be used when taking MDPHP. See ~mdphp summary", "The dose data is tentative, and batches vary a lot in strength and in what's in them, so take care with MDPHP."],
  ["Doses are for Mescaline HCl", "The doses are for mescaline hydrochloride."],
  ["Avoid: Rinsing mouth with mouthwash high in alcohol due to drying effects; using sugar filled chewing gum; usage within 14 days of MAOI ingestion.", "Don't rinse with a mouthwash high in alcohol, which dries the mouth further, or chew sugary gum, and don't take it within 14 days of an MAOI."],
  ["The drug is reported to have caused a high amount of seizures, caution is strongly recommended.", "It is reported to have caused many seizures, so take great care."],
  ["Avoid: Unnecessary movement due to risk of injury. Mixing with other depressants such as alcohol, benzodiazepines, and opiods.", "Move about as little as you can while on it, since falls and injuries are likely. Don't take it with alcohol, benzodiazepines, opioids or other depressants: together they slow breathing."],
  ["The median lethal dose at which 50% of participants die (LD50) from modafinil for human beings has never been reached.", "No dose of modafinil has been found that kills half of the people who take it (the LD50)."],
  ["Avoid: CNS depressants such as alcohol, benzodiazepines, and opioids. Additionally substances that have an effect on serotonin such as MDMA, methamphetamine, and dextromethorphan (DXM).", "Don't take it with alcohol, benzodiazepines, opioids or other depressants, or with anything that acts on serotonin, such as MDMA, methamphetamine or DXM."],
  ["Avoid: CNS depressants.", "Don't take it with alcohol, opioids, benzodiazepines or other depressants: together they slow breathing."],
  ["Is neurotoxic.", "It is toxic to the nerves."],
  ["Avoid: Alcohol", "Don't take it with alcohol."],
  ["The drug is typically divided into three doses. Roughly 0.5mg-1.6mg/kg.", "It is usually split into three doses a day, of roughly 0.5 to 1.6 mg per kg of body weight."],
  ["Avoid: Due to noopept modulating AMPA and NMDA receptors, dissociative drugs such as ketamine will have diminished effects. The drug is reported to have unpredictable potentiating effects on drugs such as alcohol, cannabis, psychedelics, and stimulants. Caution is advised when mixing.", "Be careful mixing it with anything. Because it acts on AMPA and NMDA receptors, it weakens dissociatives such as ketamine, and it is reported to strengthen alcohol, cannabis, psychedelics and stimulants unpredictably."],
  ["Avoid: The drug has a high rate of overdoses and it is strongly recommended against using foil to smoke it.", "Overdoses are common with it. Don't smoke it off foil."],
  ["This is for the course over a 24 hour period. 2-3x times daily, such as 400mg-800mg/3x day.", "These doses are for a whole day, split into two or three: for example 400 to 800 mg three times a day."],
  ["Caution is strongly recommended, there are a high amount of reports for the drug inducing manic episodes and or related psychosis.", "Take great care: many reports say it has brought on mania or psychosis."],
  ["Avoid: All other stimulants.", "Don't take it with other stimulants: together they push the heart rate and blood pressure up and strain the heart."],
  ["Avoid: All other CNS depressants. It is additionally recommended to be avoided if one has respiratory or liver issues as barbiturates are harsh on the liver.", "Don't take it with alcohol, opioids, benzodiazepines or any other depressant: together they slow breathing, and the mix can be fatal. Avoid it too if you have breathing or liver problems, as barbiturates are hard on the liver."],
  ["Avoid: CNS depressants such as alcohol, opioids, and benzodiazepines.", "Don't take it with alcohol, opioids, benzodiazepines or other depressants: together they slow breathing."],
  ["Doses are typically split up to be taken 3x a day.", "The day's dose is usually split into three."],
  ["Usually taken two or three times a day. 400mg taken three times a day, or 600mg three times a day.", "It is usually taken two or three times a day: for example 400 mg or 600 mg, three times a day."],
  ["Avoid: All other CNS depressants, and Cimetidine", "Don't take it with alcohol, opioids, benzodiazepines or any other depressant, or with cimetidine, which keeps more of it in the blood."],
  ["It is strongly recommend to start with low dosages and increase slowly.", "Start with a low dose and raise it slowly."],
  ["The drug has deliriant effects at higher dosages.", "At higher doses it can cause delirium."],
  ["Avoid: If in a non-hospital setting, nearly all substances should be avoided. If one is to use this drug outside of a medical setting, it is strongly recommended having another experienced individual in-person to monitor ones pulse and breathing among other concerns. If your pulse drops below 50, or if you are taking less than 10 breaths per minute, it is strongly recommended to call an ambulance. In some cases the user's body may be discoloured, in which case they are likely unconscious.", "Outside a hospital, don't take it with almost anything else. If it is used outside a medical setting at all, have another experienced person there to watch the pulse and breathing. Call an ambulance if the pulse drops below 50 beats a minute or breathing below 10 breaths a minute. If the skin turns a different colour, the person is probably unconscious."],
  ["Avoid: Stimulants due to side effect concerns such as heart rate.", "Don't take it with stimulants: together they push the heart rate up."],
  ["Avoid: If one is prone to or has a pre-exisiting condition relating to the heart.", "Don't take it if you have, or are prone to, a heart condition."],
  ["Avoid: All CNS depressants. The antidepressant fluvoxamine (Luvox) may potentiate the adverse effects.", "Don't take it with alcohol, opioids, benzodiazepines or other depressants: together they slow breathing. The antidepressant fluvoxamine (Luvox) may make its side effects worse."],
  ["Note, the drug is reportedly painful to insufflate. The duration between oral and insufflation are roughly around the same.", "It is reported to be painful to snort, and lasts about as long snorted as swallowed."],
  ["Avoid: One of the active substances in datura, caution is strongly recommended with this drug.", "Take great care: it is one of the active substances in datura."],
  ["Avoid: benzos, alcohol, and other opiates", "Don't take it with benzodiazepines, alcohol or other opioids: together they slow breathing until it can stop."],
  ["Potentially lethal when mixed with depressants like benzodiazepines, alcohol or opioids.", "Taken with benzodiazepines, alcohol, opioids or other depressants, it can kill: together they slow breathing until it can stop."],
]);

function formatAdvisory(avoid, doseNote, toxicity) {
  const said = formatAdvisoryAsGiven(avoid, doseNote, toxicity);
  return ADVISORY_WORDING.get(said) ?? said;
}

function formatAdvisoryAsGiven(avoid, doseNote, toxicity) {
  if (avoid) {
    const clean = String(avoid).trim();
    if (/^(avoid|do not|never|caution|warning|be careful|combining|mixing)/i.test(clean)) {
      return clean.charAt(0).toUpperCase() + clean.slice(1);
    }
    return `Avoid: ${clean}`;
  }
  if (doseNote) {
    const clean = String(doseNote).trim().replace(/^note:\s*/i, '');
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  if (Array.isArray(toxicity)) {
    const serious = toxicity.find((t) =>
      /(fatal|lethal|overdose|seizure|cardiotoxic|neurotoxic|hepatotoxic|nephrotoxic|vasoconstriction|serotonin|respiratory|high toxicity|dangerous)/i.test(
        String(t)
      )
    );
    if (serious) {
      const clean = String(serious).trim();
      const s = clean.charAt(0).toUpperCase() + clean.slice(1);
      return s.endsWith('.') ? s : `${s}.`;
    }
  }
  return undefined;
}

function inferForm(id, name, category, roas, pwChem = []) {
  const lowName = `${id} ${name}`.toLowerCase();
  const chem = pwChem.map((c) => c.toLowerCase()).join(' ');
  const roaNames = roas.map((r) => r.roa.toLowerCase());
  const firstUnit = roas[0]?.unit || '';

  if (lowName.includes('gel')) return 'gel';
  if (lowName.includes('patch') || roaNames[0] === 'transdermal') return 'patch';
  if (
    lowName.includes('enanthate') ||
    lowName.includes('cypionate') ||
    lowName.includes('undecylate') ||
    lowName.includes('morphine') ||
    lowName.includes('heroin') ||
    roaNames[0] === 'intramuscular' ||
    roaNames[0] === 'intravenous'
  ) {
    return 'injection';
  }
  if (
    chem.includes('lysergamide') ||
    lowName.includes('lsd') ||
    lowName.includes('-lad') ||
    lowName.includes('nbome') ||
    lowName.includes('nboh') ||
    /\bdo[mbcie]\b/.test(lowName) ||
    (category === 'Psychedelic' && firstUnit === 'μg')
  ) {
    return 'blotter';
  }
  if (
    lowName.includes('spray') ||
    lowName.includes('naloxone') ||
    lowName.includes('ketamine') ||
    lowName.includes('nitrous') ||
    lowName.includes('dmt') ||
    lowName.includes('poppers') ||
    lowName.includes('amyl') ||
    roaNames[0] === 'insufflated' ||
    roaNames[0] === 'inhaled' ||
    roaNames[0] === 'vaporized' ||
    roaNames[0] === 'smoked'
  ) {
    return 'spray';
  }
  if (
    lowName.includes('ghb') ||
    lowName.includes('gbl') ||
    lowName.includes('butanediol') ||
    lowName.includes('alcohol') ||
    lowName.includes('ethanol') ||
    lowName.includes('dextromethorphan') ||
    lowName.includes('dxm') ||
    lowName.includes('ayahuasca') ||
    lowName.includes('kava') ||
    lowName.includes('tincture') ||
    firstUnit === 'mL'
  ) {
    return 'dropper';
  }
  if (
    category === 'Depressant' ||
    category === 'Opioid' ||
    category === 'Endocrine' ||
    chem.includes('benzodiazepine') ||
    lowName.includes('2c-b') ||
    lowName.includes('caffeine') ||
    lowName.includes('modafinil') ||
    lowName.includes('methylphenidate')
  ) {
    return 'tablet';
  }
  return 'capsule';
}

/** Slips in what PsychonautWiki's API gives, by substance and route. Its
 *  tizanidine is in μg with a threshold of 25, where the page itself has mg
 *  and 0.25, as the drug's label does (tablets of 2 and 4 mg). */
const PW_DOSE_SLIPS = {
  'tizanidine|oral': { units: 'mg', threshold: 0.25 },
};

function mendedRoa(id, roa) {
  const fix = PW_DOSE_SLIPS[`${id}|${roa.name?.toLowerCase()}`];
  return fix && roa.dose ? { ...roa, dose: { ...roa.dose, ...fix } } : roa;
}

function buildDoseRowFromPW(roa) {
  const d = roa.dose;
  if (!d || !d.units) return null;
  const unit = formatUnit(d.units);
  const commonMin = d.common?.min ?? d.light?.max ?? d.threshold;
  const commonMax = d.common?.max ?? d.strong?.min ?? (commonMin ? commonMin * 1.5 : null);
  if (commonMin == null && commonMax == null) return null;

  const lo = commonMin ?? commonMax * 0.7;
  const hi = commonMax ?? commonMin * 1.5;
  const commonEst = Number(((lo + hi) / 2).toFixed(lo < 5 ? 2 : 0));

  const lightMin = d.light?.min ?? d.threshold ?? Math.max(0.1, lo * 0.4);
  const lightMax = d.light?.max ?? lo;
  const strongMin = d.strong?.min ?? hi;
  const strongMax = d.strong?.max ?? d.heavy ?? hi * 1.75;
  const heavyMin = d.heavy ?? strongMax;
  const domainMin = Math.max(0.05, Math.min(d.threshold ?? lightMin, lightMin) * 0.8);
  const domainMax = Math.max(heavyMin * 1.35, hi * 2.2);

  const bio = roa.bioavailability;
  const bioavailability =
    bio && (bio.min != null || bio.max != null)
      ? bio.min === bio.max || bio.max == null
        ? `Bioavailability ~${formatNum(bio.min)}%`
        : `Bioavailability ${formatNum(bio.min)}–${formatNum(bio.max)}%`
      : 'PsychonautWiki ladder';

  const given = new Set(['light', 'common', 'strong'].filter((k) => d[k]?.min != null || d[k]?.max != null));
  if (d.heavy != null) given.add('heavy');

  return asSourced({
    roa: capitalizeRoa(roa.name),
    bioavailability,
    source: 'PsychonautWiki',
    unit,
    threshold: d.threshold != null ? `${formatNum(d.threshold)} ${unit}` : undefined,
    light: `${formatNum(lightMin)}–${formatNum(lightMax)} ${unit}`,
    common: `${formatNum(lo)}–${formatNum(hi)} ${unit}`,
    strong: `${formatNum(strongMin)}–${formatNum(strongMax)} ${unit}`,
    heavy: `${formatNum(heavyMin)} ${unit}+`,
    commonEstimate: commonEst,
    band: { low: Number(formatNum(lo)), high: Number(formatNum(hi)) },
    domain: [Number(formatNum(domainMin)), Number(formatNum(domainMax))],
    segments: {
      light: [Number(formatNum(lightMin)), Number(formatNum(lightMax))],
      common: [Number(formatNum(lo)), Number(formatNum(hi))],
      strong: [Number(formatNum(strongMin)), Number(formatNum(strongMax))],
      heavy: [Number(formatNum(heavyMin)), Number(formatNum(domainMax * 0.96))],
    },
  }, given);
}

function buildDoseRowsFromTripSit(formattedDose) {
  if (!formattedDose || typeof formattedDose !== 'object') return [];
  const rows = [];
  for (const [roaRaw, tiers] of Object.entries(formattedDose)) {
    if (!tiers || typeof tiers !== 'object') continue;
    const commonP = parseRangeNumbers(tiers.Common);
    const lightP = parseRangeNumbers(tiers.Light);
    const strongP = parseRangeNumbers(tiers.Strong);
    const heavyP = parseRangeNumbers(tiers.Heavy);
    const threshP = parseRangeNumbers(tiers.Threshold);

    const unit = commonP?.unit || lightP?.unit || strongP?.unit || heavyP?.unit || 'mg';
    if (!commonP && !lightP) continue;

    const lo = commonP?.low ?? lightP?.high ?? 10;
    const hi = commonP?.high ?? strongP?.low ?? lo * 1.5;
    const lightLo = lightP?.low ?? threshP?.low ?? Math.max(0.1, lo * 0.4);
    const lightHi = lightP?.high ?? lo;
    const strongLo = strongP?.low ?? hi;
    const strongHi = strongP?.high ?? heavyP?.low ?? hi * 1.6;
    const heavyLo = heavyP?.low ?? strongHi;
    const domainMin = Math.max(0.05, Math.min(threshP?.low ?? lightLo, lightLo) * 0.8);
    const domainMax = Math.max(heavyLo * 1.35, hi * 2.2);
    const commonEst = Number(((lo + hi) / 2).toFixed(lo < 5 ? 2 : 0));

    const given = new Set(Object.entries({ light: lightP, common: commonP, strong: strongP, heavy: heavyP }).filter(([, p]) => p).map(([k]) => k));

    rows.push(asSourced({
      roa: capitalizeRoa(roaRaw),
      bioavailability: 'TripSit reference',
      source: 'TripSit',
      unit,
      threshold: tiers.Threshold ? formatDoseText(tiers.Threshold) : undefined,
      light: tiers.Light ? formatDoseText(tiers.Light) : `${formatNum(lightLo)}–${formatNum(lightHi)} ${unit}`,
      common: tiers.Common ? formatDoseText(tiers.Common) : `${formatNum(lo)}–${formatNum(hi)} ${unit}`,
      strong: tiers.Strong ? formatDoseText(tiers.Strong) : `${formatNum(strongLo)}–${formatNum(strongHi)} ${unit}`,
      heavy: tiers.Heavy ? formatDoseText(tiers.Heavy) : `${formatNum(heavyLo)} ${unit}+`,
      commonEstimate: commonEst,
      band: { low: Number(formatNum(lo)), high: Number(formatNum(hi)) },
      domain: [Number(formatNum(domainMin)), Number(formatNum(domainMax))],
      segments: {
        light: [Number(formatNum(lightLo)), Number(formatNum(lightHi))],
        common: [Number(formatNum(lo)), Number(formatNum(hi))],
        strong: [Number(formatNum(strongLo)), Number(formatNum(strongHi))],
        heavy: [Number(formatNum(heavyLo)), Number(formatNum(domainMax * 0.96))],
      },
    }, given));
  }
  return rows;
}

function buildDurationRowsFromPW(roas = []) {
  const rows = [];
  for (const r of roas) {
    const dur = r.duration;
    if (!dur) continue;
    const onset = formatDurationRange(dur.onset);
    const comeup = formatDurationRange(dur.comeup);
    const peak = formatDurationRange(dur.peak);
    const offset = formatDurationRange(dur.offset);
    const afterEffects = formatDurationRange(dur.afterglow);
    const total = formatDurationRange(dur.total);
    if (!onset && !peak && !total) continue;
    rows.push({
      roa: capitalizeRoa(r.name),
      onset: onset || '—',
      comeup: comeup || '—',
      peak: peak || '—',
      offset: offset || '—',
      afterEffects: afterEffects || '—',
      total: total || '—',
    });
  }
  return rows;
}

function buildDurationRowsFromTripSit(ts) {
  const onsetObj = ts.formatted_onset;
  const durObj = ts.formatted_duration;
  const afterObj = ts.formatted_aftereffects;
  if (!onsetObj && !durObj && !afterObj) return [];

  const fmt = (obj, key) => {
    if (!obj) return null;
    const raw = obj[key] ?? obj.value;
    if (!raw) return null;
    const unit = obj._unit || '';
    const shortU = unit === 'hours' ? 'h' : unit === 'minutes' ? 'min' : unit;
    return `${String(raw).replace('-', '–')} ${shortU}`.trim();
  };

  const keys = new Set([
    ...Object.keys(onsetObj || {}),
    ...Object.keys(durObj || {}),
    ...Object.keys(afterObj || {}),
  ]);
  keys.delete('_unit');

  if (keys.size === 0) return [];
  const rows = [];
  for (const k of keys) {
    const roa = k === 'value' ? 'General' : capitalizeRoa(k);
    const onset = fmt(onsetObj, k) || '—';
    const total = fmt(durObj, k) || '—';
    const afterEffects = fmt(afterObj, k) || '—';
    if (onset === '—' && total === '—' && afterEffects === '—') continue;
    rows.push({
      roa,
      onset,
      comeup: '—',
      peak: '—',
      offset: '—',
      afterEffects,
      total,
    });
  }
  return rows;
}

function mapTripSitComboStatus(statusRaw) {
  const s = String(statusRaw || '').toLowerCase();
  if (s.includes('dangerous')) return { status: 'Dangerous', tone: 'danger' };
  if (s.includes('unsafe')) return { status: 'Unsafe', tone: 'danger' };
  if (s.includes('caution')) return { status: 'Caution', tone: 'warning' };
  if (s.includes('synergy') && !s.includes('no synergy')) return { status: 'Synergy', tone: 'info' };
  if (s.includes('decrease')) return { status: 'Decrease', tone: 'neutral' };
  return { status: 'Low risk', tone: 'positive' };
}

function parseCitation(line) {
  const urlMatch = String(line).match(/https?:\/\/\S+/);
  const url = urlMatch ? urlMatch[0].replace(/[.,;)]+$/, '') : undefined;
  const title = String(line)
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\s\-–]+$/, '')
    .trim();
  return { title: title || url || line, url };
}

function prettyLabel(key) {
  const special = {
    '2c-t-x': '2C-T-x',
    '2c-x': '2C-x',
    '5-meo-xxt': '5-MeO-xxT',
    amt: 'AMT',
    dmt: 'DMT',
    dox: 'DOx',
    'ghb/gbl': 'GHB / GBL',
    lsd: 'LSD',
    maois: 'MAOIs',
    mdma: 'MDMA',
    mxe: 'MXE',
    nbomes: 'NBOMes',
    pcp: 'PCP',
    ssris: 'SSRIs',
  };
  const low = String(key).toLowerCase();
  if (special[low]) return special[low];
  return low.charAt(0).toUpperCase() + low.slice(1);
}

/* ── the estradiol family ───────────────────────────────────────────────
   Estradiol by every route, retold from MtF.wiki (its pages on each
   medicine, on monitoring and on risk, read on 2026-11-29), with the
   Transfeminine Science figures MtF.wiki cites. What every estradiol says
   alike is said once, here, so it is translated once. Pairs marked `from`
   are MtF.wiki's; pairs marked `ai` are AI's. */
const MTF = (p) => `https://mtf.wiki/zh-cn/docs/medicine/${p}`;

const E2_ADVISORY =
  'Doses here are ranges, not a prescription. Levels are checked with blood drawn just before the next dose, and not from an arm with gel or a patch on it. Except on injections, estradiol (E2) is usually kept at 100–200 pg/mL on average, with a trough of at least 55 and better over 100 pg/mL; on injections, a trough over 200 pg/mL. On cyproterone acetate, testosterone under 0.55 ng/mL (the female range) is enough. Spironolactone and bicalutamide block testosterone rather than lower it, so on them its level says little.';

const E2_WARN = {
  clots: {
    text: 'Estrogen makes blood clot more easily. A clot in a deep vein (VTE) can travel to the lungs, and clots can cause a heart attack or stroke. Swallowed estradiol carries more of this than a patch or gel: about 1.2 times the usual risk at 1 mg a day or less and 1.4 times above it, against 0.9 to 1.1 times through the skin, and 4 times or more for the ethinylestradiol in birth control pills. High-dose cyproterone acetate on its own raises it 3 to 5 times. A swollen, painful calf on one side, sudden breathlessness, chest pain, or a face, arm or leg suddenly weak on one side needs an ambulance.',
    source: 'From MtF.wiki and Transfeminine Science.',
    url: MTF('risk'),
  },
  surgery: {
    text: 'Before an operation, tell the team you take estrogen. MtF.wiki suggests stopping estrogen and progestogens a month before surgery and while you’re in bed after it, and asking a doctor about cyproterone acetate. A clot in the past is a reason not to take estrogen at all.',
    source: 'From MtF.wiki.',
    url: MTF('monitoring'),
  },
  breast: {
    text: 'Over years, estrogen raises the chance of breast cancer: for trans women on hormones about 46 times that of cis men, but still below cis women’s. Follow the screening cis women get, and with breast cancer in the family (BRCA1 or BRCA2 above all), the screening your close female relatives get.',
    source: 'From MtF.wiki.',
    url: MTF('risk'),
  },
  liver: {
    text: 'The liver deals with estrogen and the anti-androgens, and severe liver disease is a reason not to take them. Have liver function checked before starting and every three months; on cyproterone acetate or bicalutamide, every month for the first six months, since both have caused liver failure.',
    source: 'From MtF.wiki.',
    url: MTF('monitoring'),
  },
  prolactin: {
    text: 'Estrogen raises prolactin, and cyproterone acetate raises it much more. At three times the upper limit or more (the female range is about 4.8 to 23 ng/mL), a doctor may lower the dose, change the medicine, or look for a pituitary tumour (prolactinoma) with an MRI.',
    source: 'From MtF.wiki.',
    url: MTF('monitoring'),
  },
  injecting: {
    text: 'Don’t inject if you haven’t been shown how. Use a new sterile needle every time and never share one; change sites each time; keep clear of blood vessels and nerves, in the outer thigh or the upper arm where vaccines go. Oil is thick, so a wider needle (18G) draws it up and a fresh thinner one (23–25G) goes in. Severe pain or a lot of blood as the needle goes in means pull it out, change the needle and choose another site.',
    source: 'From MtF.wiki.',
    url: MTF('estrogen/injection/estrogen-injection'),
  },
  skin: {
    text: 'Never put it on or around the breasts. Keep it off broken skin and mucous membranes, and away from flames until it’s dry, since it holds alcohol. Let it dry before dressing, keep water and sunscreen off the spot for an hour, and keep others, children above all, from touching it.',
    source: 'From MtF.wiki.',
    url: MTF('estrogen/gel'),
  },
  patch: {
    text: 'Never put a patch on the breasts. Stick it on the inner thigh, buttock or belly (the buttock takes it up a little better), on unbroken skin out of direct sun, and use a new spot each time, coming back to one no sooner than a month later. Swimming and showers are fine with it on.',
    source: 'From MtF.wiki.',
    url: MTF('estrogen/estradiol-patch'),
  },
};
const E2_WARNINGS = [E2_WARN.clots, E2_WARN.surgery, E2_WARN.breast, E2_WARN.liver, E2_WARN.prolactin];

const E2_SLOWER = 'It speeds up how fast the liver breaks estradiol down, so levels can fall. Have them checked after starting or stopping it.';
const E2_PAIRS = [
  { substance: 'Cyproterone acetate', status: 'Low risk', from: 'MtF.wiki', note: 'The usual pairing. With estradiol, 10 mg a day suppresses testosterone as fully as more, and many need only 5–6.25 mg; more adds to the risk of liver damage, high prolactin and, over years, meningioma. Both add to the chance of clots.' },
  { substance: 'Spironolactone', status: 'Low risk', from: 'MtF.wiki', note: 'A common pairing. It blocks testosterone rather than lowering it, so it takes 100–300 mg a day, split. Don’t add potassium supplements or low-sodium salt, and have potassium and the kidneys checked.' },
  { substance: 'Bicalutamide', status: 'Caution', from: 'MtF.wiki', note: 'Blocks testosterone strongly at 25–50 mg a day, but the WPATH Standards of Care (SOC-8) don’t yet recommend it. It has caused severe, even fatal, liver damage, mostly in the first six months, and rarely lung damage, more often in Asian people. Have liver tests before and through the first six months, and stop and see a doctor with yellow skin or eyes, dark urine, or breathlessness.' },
  { substance: 'Nicotine', status: 'Caution', ai: true, note: 'Smoking and estrogen each make clots, heart attack and stroke more likely, and together they add up. If you smoke, think about stopping, and tell whoever checks your hormones.' },
  { substance: 'Carbamazepin', status: 'Caution', ai: true, note: E2_SLOWER },
  { substance: 'Phenytoin', status: 'Caution', ai: true, note: E2_SLOWER },
  { substance: 'Modafinil', status: 'Caution', ai: true, note: E2_SLOWER },
];

const E2_SIDE =
  'The most common are sore or tender breasts, stomach pain, bloating or nausea, swelling from held water, headache and a change in weight. Some people feel low or anxious, or more or less interested in sex. Erections and sperm fade, and fertility may not come back in full after stopping, so bank sperm first if you may want children. The serious ones are blood clots and, over years, a higher chance of breast cancer. Too much makes all of these more likely, which is why levels are checked and the dose fitted to them.';

const E2_LINKS = {
  monitoring: { title: 'MtF.wiki: 治疗期间的监测', description: 'Blood tests and target levels', url: MTF('monitoring') },
  risk: { title: 'MtF.wiki: 用药风险', description: 'Risks of estrogen and anti-androgens', url: MTF('risk') },
  injection: { title: 'MtF.wiki: 雌激素针剂', description: 'Injections and injecting', url: MTF('estrogen/injection/estrogen-injection') },
  simulator: { title: 'Transfeminine Science Injectable Simulator', description: 'Compartmental PK model for estradiol esters', url: 'https://transfemscience.org/misc/injectable-e2-simulator/' },
};

// Curated clinical Endocrine / HRT entries to keep alongside TripSit + PsychonautWiki
const ENDOCRINE_ENTRIES = [
  {
    id: 'estradiol-valerate',
    name: 'Estradiol valerate',
    aliases: 'Progynova, Climen, Delestrogen, Progynon Depot, EV',
    category: 'Endocrine',
    form: 'tablet',
    chemicalClass: 'Estrogen ester (17β-estradiol 17-valerate)',
    psychoactiveClass: 'Endocrine / Hormone therapy',
    halfLife: '12–20 h (oral) · 8–18 h (sublingual) · about 3.5 d (injected)',
    summarySources: 'MtF.wiki, Transfeminine Science',
    summary:
      'Estradiol valerate (EV) is estradiol with a valerate ester attached. Soon after it’s absorbed, enzymes in the liver and blood cut the ester off and leave estradiol, the body’s own main estrogen. It’s one of the estrogens most used in feminising hormone therapy, and in mainland China the usual tablet: Bayer’s Progynova (补佳乐), and since 2024 Xianju’s 仙静. It’s also used for menopause and low estrogen and, injected, for prostate cancer. It comes as tablets swallowed or held under the tongue, and as an oil injected into a muscle or under the skin. It’s a prescription medicine.',
    pharmacology: {
      text: 'Estradiol valerate does nothing by itself: esterases, mostly in the liver but also in the blood and other tissues, split it into estradiol and valeric acid, and the estradiol acts on the body’s estrogen receptors. Swallowed, most of it is changed in the gut wall and liver before it reaches the blood, much of it into the weaker estrone, so only about 3 to 5% arrives as estradiol: Bayer’s label puts the peak from 1 mg of Progynova at about 15 pg/mL. Held under the tongue, more skips the liver, though how much is less certain. Injected in oil, it forms a depot that lets it out over about a week. Enough estradiol tells the brain to stop signalling the testes, so testosterone falls; an anti-androgen is often added to bring it lower.',
      source: 'MtF.wiki, Transfeminine Science',
      kind: 'Estrogen; Estrogen ester (prodrug of estradiol)',
      body: [
        { what: 'absorbed', says: 'Swallowed about 3–5%; under the tongue about 6–25% (estimated); injected 100%' },
        { what: 'halfLife', says: 'Swallowed 12–20 h; under the tongue 8–18 h; injected about 3.5 days (1.2–7.2)' },
        { what: 'brokenDown', says: 'Split by esterases in the liver, blood and tissues' },
        { what: 'turnsInto', says: 'Estradiol and valeric acid, then estrone and the other metabolites of estradiol' },
        { what: 'leaves', says: 'Urine (about 80%)' },
      ],
    },
    uses: {
      text: 'Feminising hormone therapy for trans women and transfeminine people, usually with an anti-androgen such as cyproterone acetate or spironolactone; menopause symptoms and low estrogen; and, injected, prostate cancer. In mainland China the tablets are Bayer’s Progynova (补佳乐), 1 mg, pale yellow and sugar-coated, so they taste sweet, 21 to a box, in a pink box since mid-2025; Climen (克龄蒙), whose 10 pink tablets add 1 mg of cyproterone acetate each, far too little to work as an anti-androgen; and Xianju’s 仙静, 1 mg, film-coated, 21 to a box, new, and not yet known to work under the tongue. Thailand’s Progynova is 2 mg, white-coated since late 2021 where older ones were blue. Injections include Progynon Depot (10 mg in 1 mL) and, in the US, Delestrogen and its generics (20 or 40 mg/mL).',
      source: 'MtF.wiki',
      brands: 'Progynova, Climen, 仙静, Progynon Depot, Delestrogen',
      routes: 'By mouth, under the tongue, intramuscular injection, subcutaneous injection',
    },
    sideEffects: { text: E2_SIDE, source: 'MtF.wiki, Progynova label' },
    advisory: E2_ADVISORY,
    warnings: [...E2_WARNINGS, E2_WARN.injecting],
    doseBasis:
      'Amounts are for one dose. Swallowed, MtF.wiki gives 2–6 mg a day, at once or split. Under the tongue, take one tablet at a time and spread more than one through the day; the day’s total can be a little lower than swallowed, though there’s less evidence for it. Injected, 5 mg every 5 to 7 days or 10 mg every 1 to 2 weeks. Fit the dose to blood tests: more than needed only adds to the risks.',
    doseMaxTick: 10,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Oral',
        source: 'MtF.wiki',
        unit: 'mg',
        absorbed: { min: 3, max: 5, source: 'MtF.wiki' },
        light: '1–2 mg',
        common: '2–6 mg',
        strong: '6–8 mg',
        heavy: '8 mg+',
        commonEstimate: 4,
        band: { low: 2, high: 6 },
        domain: [0.5, 10],
        segments: { light: [1, 2], common: [2, 6], strong: [6, 8], heavy: [8, 9.6] },
      },
      {
        roa: 'Sublingual',
        source: 'MtF.wiki',
        unit: 'mg',
        absorbed: { min: 6, max: 25, source: 'MtF.wiki (estimated)' },
        light: '0.5–1 mg',
        common: '1–2 mg',
        strong: '2–4 mg',
        heavy: '4 mg+',
        commonEstimate: 1.5,
        band: { low: 1, high: 2 },
        domain: [0.25, 6],
        segments: { light: [0.5, 1], common: [1, 2], strong: [2, 4], heavy: [4, 5.8] },
      },
      {
        roa: 'Intramuscular / SubQ',
        source: 'MtF.wiki',
        unit: 'mg',
        absorbed: { min: 100, max: 100, source: 'MtF.wiki' },
        light: '3–5 mg',
        common: '5–10 mg',
        strong: '10–20 mg',
        heavy: '20 mg+',
        commonEstimate: 7.5,
        band: { low: 5, high: 10 },
        domain: [2, 30],
        segments: { light: [3, 5], common: [5, 10], strong: [10, 20], heavy: [20, 28.8] },
      },
    ],
    durationSources: 'MtF.wiki, Transfeminine Science',
    durationRows: [
      { roa: 'Oral', onset: '1–2 h', comeup: '1–3 h', peak: '3–6 h', offset: '8–14 h', afterEffects: '—', total: '12–24 h' },
      { roa: 'Sublingual', onset: '15–30 min', comeup: '30–60 min', peak: '1–2 h', offset: '4–8 h', afterEffects: '—', total: '6–12 h' },
      { roa: 'Intramuscular / SubQ', onset: '6–12 h', comeup: '1–2 d', peak: '2–3 d', offset: '3–6 d', afterEffects: '—', total: '5–10 d' },
    ],
    combinations: E2_PAIRS,
    helpfulLinks: [
      { title: 'MtF.wiki: 戊酸雌二醇片', description: 'Tablets, brands and doses', url: MTF('estrogen/estradiol-valerate') },
      E2_LINKS.injection,
      E2_LINKS.monitoring,
      E2_LINKS.risk,
      { title: 'Transfeminine Science', description: 'Estradiol pharmacokinetics and injectable simulator', url: 'https://transfemscience.org/' },
      { title: 'UCSF Transgender Care', description: 'Clinical hormone monitoring protocols', url: 'https://transcare.ucsf.edu/' },
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Estradiol_valerate' },
    ],
  },
  {
    id: 'estradiol',
    name: 'Estradiol',
    aliases: 'Estradiol hemihydrate, E2, Estrofem, Femoston, Estrace',
    category: 'Endocrine',
    form: 'tablet',
    chemicalClass: 'Bioidentical 17β-estradiol',
    psychoactiveClass: 'Endocrine / Hormone therapy',
    halfLife: '13–20 h (oral) · 8–18 h (sublingual)',
    summarySources: 'MtF.wiki, Transfeminine Science',
    summary:
      'Estradiol is the body’s own main estrogen. As a tablet it’s usually estradiol hemihydrate, which is estradiol itself with water in its crystal, so a milligram does what a milligram of the body’s own does, a little more than a milligram of estradiol valerate. It’s used in feminising hormone therapy and for menopause, swallowed or held under the tongue. Novo Nordisk’s Estrofem (诺坤复) isn’t sold in mainland China; Femoston (芬吗通) is, but half its tablets add dydrogesterone. Patches, gel, spray and injected esters have pages of their own. It’s a prescription medicine.',
    pharmacology: {
      text: 'Estradiol acts on the estrogen receptors directly. Swallowed, most of it is changed in the gut wall and liver before it reaches the blood, much of it into the weaker estrone; under the tongue more of it skips the liver, so levels rise faster and higher, then fall sooner. Enough estradiol tells the brain to stop signalling the testes, so testosterone falls; an anti-androgen is often added to bring it lower.',
      source: 'MtF.wiki, Transfeminine Science',
      kind: 'Estrogen',
      body: [
        { what: 'halfLife', says: 'Swallowed 13–20 h; under the tongue 8–18 h' },
        { what: 'turnsInto', says: 'Estrone and estrone sulfate, and back again' },
        { what: 'leaves', says: 'Urine, mostly as glucuronides and sulfates' },
      ],
    },
    uses: {
      text: 'Feminising hormone therapy, usually with an anti-androgen, and menopause symptoms. Estrofem (诺坤复) comes as 2 mg blue and 1 mg red film-coated tablets, 28 to a box, marked NOVO 280 and NOVO 282; it’s sold in Hong Kong, Singapore and Thailand. Femoston (芬吗通) comes in 1 mg and 2 mg boxes of 28, where 14 tablets are estradiol alone and 14 add 10 mg of dydrogesterone, a progestogen with no anti-androgen effect and an unclear place in feminising therapy.',
      source: 'MtF.wiki',
      brands: 'Estrofem, Femoston, Estrace',
      routes: 'By mouth, under the tongue',
    },
    sideEffects: { text: E2_SIDE, source: 'MtF.wiki, Estrofem label' },
    advisory: E2_ADVISORY,
    warnings: E2_WARNINGS,
    doseBasis:
      'Amounts are for one dose. MtF.wiki gives 2–6 mg a day, swallowed or under the tongue. Under the tongue (it tastes of little, a bit dry), take one tablet at a time and spread more than one through the day; the day’s total can be a little lower than swallowed. Fit the dose to blood tests: more than needed only adds to the risks.',
    doseMaxTick: 10,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Oral',
        source: 'MtF.wiki',
        unit: 'mg',
        light: '1–2 mg',
        common: '2–6 mg',
        strong: '6–8 mg',
        heavy: '8 mg+',
        commonEstimate: 4,
        band: { low: 2, high: 6 },
        domain: [0.5, 10],
        segments: { light: [1, 2], common: [2, 6], strong: [6, 8], heavy: [8, 9.6] },
      },
      {
        roa: 'Sublingual',
        source: 'MtF.wiki',
        unit: 'mg',
        light: '0.5–1 mg',
        common: '1–2 mg',
        strong: '2–4 mg',
        heavy: '4 mg+',
        commonEstimate: 1.5,
        band: { low: 1, high: 2 },
        domain: [0.25, 6],
        segments: { light: [0.5, 1], common: [1, 2], strong: [2, 4], heavy: [4, 5.8] },
      },
    ],
    durationSources: 'MtF.wiki, Transfeminine Science',
    durationRows: [
      { roa: 'Oral', onset: '1–2 h', comeup: '1–3 h', peak: '3–6 h', offset: '8–14 h', afterEffects: '—', total: '12–24 h' },
      { roa: 'Sublingual', onset: '15–30 min', comeup: '30–60 min', peak: '1–2 h', offset: '4–8 h', afterEffects: '—', total: '6–12 h' },
    ],
    combinations: E2_PAIRS,
    helpfulLinks: [
      { title: 'MtF.wiki: 雌二醇片', description: 'Tablets, brands and doses', url: MTF('estrogen/estradiol') },
      E2_LINKS.monitoring,
      E2_LINKS.risk,
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Estradiol_(medication)' },
    ],
  },
  {
    id: 'estradiol-enanthate',
    name: 'Estradiol enanthate',
    aliases: 'EEn, Perlutan, Estradiol heptanoate',
    category: 'Endocrine',
    form: 'injection',
    chemicalClass: 'Estrogen ester (17β-estradiol 17-enanthate)',
    psychoactiveClass: 'Endocrine / Injectable depot',
    halfLife: '5.6–7.5 days (in oil depot)',
    summarySources: 'MtF.wiki, Transfeminine Science',
    summary:
      'Estradiol enanthate is a long-acting estradiol ester in oil, injected into a muscle or under the skin, that lets estradiol out over a week or more. MtF.wiki notes it’s rarely used: it’s mostly found in monthly injectable birth control (with a progestogen, as in Perlutan), and there’s no way to get it in mainland China. Where it’s used for feminising therapy, it’s given every 7 to 10 days.',
    advisory: E2_ADVISORY,
    warnings: [...E2_WARNINGS, E2_WARN.injecting],
    doseBasis:
      'Weekly 3.5–5 mg subcutaneous or intramuscular dosing typically maintains steady-state trough 17β-estradiol in the monotherapy range without sharp peak-to-trough swings.',
    doseMaxTick: 10,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Intramuscular / SubQ',
        source: 'Transfeminine Science',
        unit: 'mg',
        absorbed: { min: 100, max: 100, source: 'MtF.wiki' },
        light: '2–3 mg',
        common: '3.5–5 mg',
        strong: '5–7 mg',
        heavy: '7 mg+',
        commonEstimate: 4,
        band: { low: 3.5, high: 5 },
        domain: [1, 10],
        segments: { light: [2, 3], common: [3.5, 5], strong: [5, 7], heavy: [7, 9.5] },
      },
    ],
    durationSources: 'Transfeminine Science, Clinical Pharmacokinetics',
    durationRows: [
      { roa: 'Intramuscular / SubQ', onset: '12–24 h', comeup: '1–2 d', peak: '2–3 d', offset: '4–7 d', afterEffects: '—', total: '7–10 d' },
    ],
    combinations: E2_PAIRS,
    helpfulLinks: [E2_LINKS.injection, E2_LINKS.monitoring, E2_LINKS.risk, E2_LINKS.simulator],
  },
  {
    id: 'estradiol-cypionate',
    name: 'Estradiol cypionate',
    aliases: 'Depo-Estradiol, EC',
    category: 'Endocrine',
    form: 'injection',
    chemicalClass: 'Estrogen ester (17β-estradiol 17-cypionate)',
    psychoactiveClass: 'Endocrine / Injectable depot',
    halfLife: '8–10 days (in oil depot)',
    summarySources: 'MtF.wiki, Transfeminine Science',
    summary:
      'Estradiol cypionate is a long-acting estradiol ester in oil, injected into a muscle or under the skin. It lets estradiol out more slowly than estradiol valerate, so levels swing less and injections can be a week or two apart. Pfizer sells it as Depo-Estradiol (5 mg in 1 mL, 5 mL vials); in Thailand, Depo monat pairs it with medroxyprogesterone as birth control.',
    advisory: E2_ADVISORY,
    warnings: [...E2_WARNINGS, E2_WARN.injecting],
    doseBasis:
      'Amounts are for one injection. MtF.wiki gives 5–6 mg every 7 days or 10–12 mg every 14 days. Fit the dose to a trough blood test: more than needed only adds to the risks.',
    doseMaxTick: 14,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Intramuscular / SubQ',
        source: 'MtF.wiki',
        unit: 'mg',
        absorbed: { min: 100, max: 100, source: 'MtF.wiki' },
        light: '2.5–5 mg',
        common: '5–6 mg',
        strong: '6–12 mg',
        heavy: '12 mg+',
        commonEstimate: 5.5,
        band: { low: 5, high: 6 },
        domain: [1.5, 16],
        segments: { light: [2.5, 5], common: [5, 6], strong: [6, 12], heavy: [12, 15.4] },
      },
    ],
    durationSources: 'MtF.wiki, Transfeminine Science',
    durationRows: [
      { roa: 'Intramuscular / SubQ', onset: '8–18 h', comeup: '1–2 d', peak: '2–4 d', offset: '5–10 d', afterEffects: '—', total: '7–14 d' },
    ],
    combinations: E2_PAIRS,
    helpfulLinks: [E2_LINKS.injection, E2_LINKS.monitoring, E2_LINKS.risk, E2_LINKS.simulator],
  },
  {
    id: 'estradiol-benzoate',
    name: 'Estradiol benzoate',
    aliases: 'EB, Progynon B, Benzo-Gynoestryl',
    category: 'Endocrine',
    form: 'injection',
    chemicalClass: 'Estrogen ester (17β-estradiol 3-benzoate)',
    psychoactiveClass: 'Endocrine / Injectable depot',
    halfLife: '2–5 days (in oil depot)',
    summarySources: 'MtF.wiki, Wikipedia',
    summary:
      'Estradiol benzoate is a short-acting estradiol ester in oil, injected into a muscle. MtF.wiki advises against it for feminising therapy: it has to be injected every 2 to 3 days, its levels can swing four-fold or more within three days, which can blunt its effect and bring side effects and risk for nothing, and no transgender health guideline recommends it. It’s used more in veterinary medicine.',
    sideEffects: { text: E2_SIDE, source: 'MtF.wiki' },
    advisory: E2_ADVISORY,
    warnings: [...E2_WARNINGS, E2_WARN.injecting],
    doseBasis:
      'Amounts are for one injection. Wikipedia gives 0.5–1.5 mg two to three times a week for trans women, and 1.66 mg two to three times a week for low estrogen; one dose of 0.3–1.7 mg lasts 2 to 3 days. MtF.wiki doesn’t give a dose, since it advises against it. Fit the dose to blood tests: more than needed only adds to the risks.',
    doseMaxTick: 4,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Intramuscular',
        source: 'Wikipedia',
        unit: 'mg',
        absorbed: { min: 100, max: 100, source: 'MtF.wiki' },
        light: '0.33–0.5 mg',
        common: '0.5–1.5 mg',
        strong: '1.5–2.5 mg',
        heavy: '2.5 mg+',
        commonEstimate: 1,
        band: { low: 0.5, high: 1.5 },
        domain: [0.25, 3.5],
        segments: { light: [0.33, 0.5], common: [0.5, 1.5], strong: [1.5, 2.5], heavy: [2.5, 3.36] },
      },
    ],
    // A 5 mg dose peaks at about 2 days; 0.3–1.7 mg lasts 2 to 3 days.
    durationSources: 'Wikipedia',
    durationRows: [
      { roa: 'Intramuscular', onset: '6–12 h', comeup: '12–24 h', peak: '1–2 d', offset: '1–2 d', afterEffects: '—', total: '2–3 d' },
    ],
    combinations: E2_PAIRS,
    helpfulLinks: [
      E2_LINKS.injection,
      E2_LINKS.monitoring,
      E2_LINKS.risk,
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Estradiol_benzoate' },
    ],
  },
  {
    id: 'estradiol-gel',
    name: 'Estradiol transdermal gel',
    aliases: 'Oestrogel, Estrogel, Gynokadin, Divigel, Sandrena, Estreva',
    category: 'Endocrine',
    form: 'gel',
    chemicalClass: 'Bioidentical 17β-estradiol (hydroalcoholic gel)',
    psychoactiveClass: 'Endocrine / Transdermal',
    halfLife: 'About 36.5 h (through the skin)',
    summarySources: 'MtF.wiki, Transfeminine Science',
    summary:
      'Estradiol gel is estradiol in an alcohol gel, rubbed on the skin, which takes it straight into the blood past the liver. Of the ways to take estradiol it carries the least risk of clots, and it’s easy to use, but costs more. In mainland China it’s Besins’ Oestrogel (爱斯妥, 0.06%, 30 g or 80 g) and Jianmin’s 雌二醇凝胶 (0.06%, 40 g). Some health products and disinfectants sold as estradiol gel aren’t medicines: in mainland China, look for a 国药准字 approval number.',
    sideEffects: {
      text: 'Much the same as other estradiol, but with far less risk of clots than tablets: sore breasts, nausea, stomach pain or bloating, weight change, lower sex drive and fertility, and over years a higher chance of breast cancer, plus rash or itching where it goes on.',
      source: 'MtF.wiki',
    },
    advisory: E2_ADVISORY,
    warnings: [E2_WARN.skin, ...E2_WARNINGS],
    doseBasis:
      'Amounts are of estradiol, a day. MtF.wiki gives 1–2 rulers (2–4 pumps), 2.5–5 g of a 0.06% gel, which is 1.5–3 mg of estradiol; one ruler a day averages about 60–80 pg/mL. About half a ruler can be used beside tablets, to keep levels from dipping. A small patch of skin takes up as much as a large one, or more.',
    doseMaxTick: 6,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Transdermal',
        source: 'MtF.wiki',
        unit: 'mg',
        absorbed: { min: 10, max: 10, source: 'MtF.wiki' },
        light: '0.75–1.5 mg',
        common: '1.5–3 mg',
        strong: '3–4.5 mg',
        heavy: '4.5 mg+',
        commonEstimate: 2.25,
        band: { low: 1.5, high: 3 },
        domain: [0.5, 6],
        segments: { light: [0.75, 1.5], common: [1.5, 3], strong: [3, 4.5], heavy: [4.5, 5.8] },
      },
    ],
    durationSources: 'MtF.wiki, Clinical Pharmacokinetics',
    durationRows: [
      { roa: 'Transdermal', onset: '2–4 h', comeup: '2–6 h', peak: '6–10 h', offset: '12–18 h', afterEffects: '—', total: '24 h' },
    ],
    combinations: [
      ...E2_PAIRS,
      { substance: 'Alcohol-based sunscreens', status: 'Caution', tone: 'warning', note: 'Applying over the same skin area within 1 hour alters transdermal flux.' },
    ],
    helpfulLinks: [
      { title: 'MtF.wiki: 雌二醇凝胶', description: 'Brands, how to apply, doses', url: MTF('estrogen/gel') },
      E2_LINKS.monitoring,
      E2_LINKS.risk,
      { title: 'Transfeminine Science', description: 'Transdermal estradiol absorption review', url: 'https://transfemscience.org/' },
    ],
  },
  {
    id: 'estradiol-patch',
    name: 'Estradiol transdermal patch',
    aliases: 'Estradot, Vivelle-Dot, Climara, Estramon, Estrana, Estraderm, Evorel, Progynova TS',
    category: 'Endocrine',
    form: 'patch',
    chemicalClass: 'Bioidentical 17β-estradiol (transdermal matrix)',
    psychoactiveClass: 'Endocrine / Transdermal',
    halfLife: 'Steady release while worn; 1–2 h once removed',
    summarySources: 'MtF.wiki, Endocrine Society',
    summary:
      'An estradiol patch lets estradiol through the skin at a steady rate for 3 to 7 days, past the liver, so it carries less risk of clots than tablets. It isn’t approved in mainland China, though imported ones are sold online. One 100 μg/day patch gives about 67–106 pg/mL by its label, which with the body’s own may just reach the low end of the range aimed for; smaller ones may not be enough for an adult.',
    sideEffects: {
      text: 'Much the same as other estradiol, with less risk of clots than tablets: redness, irritation or darker skin where it sits, sore or tight breasts, nausea or bloating, weight change, changes in sex drive, low mood or restlessness, headache or poor sleep, and over years a higher chance of breast cancer.',
      source: 'MtF.wiki',
    },
    advisory: E2_ADVISORY,
    warnings: [E2_WARN.patch, ...E2_WARNINGS],
    doseBasis:
      'Amounts are what a patch lets out each day. Most are changed twice a week; Climara once a week, Estrana every other day. Follow the label, and fit the dose to blood tests: what a patch gives differs from person to person.',
    doseMaxTick: 300,
    doseUnit: 'μg',
    doseRows: [
      {
        roa: 'Transdermal (μg/day)',
        source: 'MtF.wiki',
        unit: 'μg',
        light: '37.5–50 μg',
        common: '75–200 μg',
        strong: '200–250 μg',
        heavy: '300 μg+',
        commonEstimate: 100,
        band: { low: 75, high: 200 },
        domain: [25, 300],
        segments: { light: [37.5, 50], common: [75, 200], strong: [200, 250], heavy: [250, 290] },
      },
    ],
    durationSources: 'MtF.wiki, Endocrine Society',
    durationRows: [
      { roa: 'Transdermal', onset: '4–8 h', comeup: '8–24 h', peak: '24–48 h', offset: '12–24 h', afterEffects: '—', total: '84–168 h' },
    ],
    combinations: [
      ...E2_PAIRS,
      { substance: 'Direct heat sources', status: 'Caution', tone: 'warning', note: 'Saunas or heating pads over the patch accelerate dermal absorption.' },
    ],
    helpfulLinks: [
      { title: 'MtF.wiki: 外用雌二醇贴片', description: 'Brands, where to stick it, levels', url: MTF('estrogen/estradiol-patch') },
      E2_LINKS.monitoring,
      E2_LINKS.risk,
      { title: 'UCSF Transgender Care', description: 'Transdermal patch dosing guidelines', url: 'https://transcare.ucsf.edu/' },
    ],
  },
  {
    id: 'estradiol-spray',
    name: 'Estradiol transdermal spray',
    aliases: 'Lenzetto, Evamist',
    category: 'Endocrine',
    form: 'spray',
    chemicalClass: 'Bioidentical 17β-estradiol (metered dermal spray)',
    psychoactiveClass: 'Endocrine / Transdermal',
    halfLife: '24 h (dermal reservoir)',
    summarySources: 'EMA SmPC, Transfeminine Science',
    summary:
      'Metered transdermal spray delivering 1.53 mg 17β-estradiol per actuation with octisalate penetration enhancer.',
    sideEffects: { text: E2_SIDE, source: 'MtF.wiki' },
    advisory: E2_ADVISORY,
    warnings: [E2_WARN.skin, ...E2_WARNINGS],
    doseMaxTick: 8,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Transdermal spray',
        source: 'EMA SmPC',
        unit: 'mg',
        light: '1.53 mg',
        common: '3.06–4.59 mg',
        strong: '4.59–6.12 mg',
        heavy: '6.12 mg+',
        commonEstimate: 3.06,
        band: { low: 1.53, high: 4.59 },
        domain: [0.75, 7.65],
        segments: { light: [0.75, 1.53], common: [1.53, 4.59], strong: [4.59, 6.12], heavy: [6.12, 7.4] },
      },
    ],
    durationSources: 'EMA SmPC',
    durationRows: [
      { roa: 'Transdermal spray', onset: '1–3 h', comeup: '2–4 h', peak: '4–8 h', offset: '12–18 h', afterEffects: '—', total: '24 h' },
    ],
    combinations: E2_PAIRS,
    helpfulLinks: [
      E2_LINKS.monitoring,
      E2_LINKS.risk,
      { title: 'Transfeminine Science', description: 'Transdermal estradiol pharmacokinetics', url: 'https://transfemscience.org/' },
    ],
  },
  {
    id: 'cyproterone-acetate',
    name: 'Cyproterone acetate',
    aliases: 'Androcur, Cyprostat, CPA',
    category: 'Endocrine',
    form: 'tablet',
    chemicalClass: 'Steroidal progestogen / antiandrogen',
    psychoactiveClass: 'Endocrine / Antigonadotropin',
    halfLife: '38–96 h (terminal)',
    summarySources: 'Transfeminine Science, EMA PRAC',
    summary:
      'Potent steroidal progestogen and antiandrogen achieving maximal LH/FSH and testosterone suppression at low doses (5–12.5 mg/day) when combined with estradiol.',
    advisory:
      'Keep chronic daily doses at or below 10–12.5 mg; high cumulative lifetime exposure increases meningioma and hyperprolactinemia risk.',
    doseMaxTick: 50,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Oral',
        bioavailability: 'Bioavailability ~88%',
        source: 'Clinical Pharmacokinetics',
        unit: 'mg',
        light: '5–6.25 mg',
        common: '6.25–12.5 mg',
        strong: '12.5–25 mg',
        heavy: '25 mg+',
        commonEstimate: 10,
        band: { low: 5, high: 12.5 },
        domain: [2.5, 50],
        segments: { light: [2.5, 6.25], common: [6.25, 12.5], strong: [12.5, 25], heavy: [25, 48] },
      },
    ],
    durationSources: 'Clinical Pharmacokinetics',
    durationRows: [
      { roa: 'Oral', onset: '1–2 h', comeup: '1–3 h', peak: '3–4 h', offset: '36–48 h', afterEffects: '—', total: '24–48 h' },
    ],
    combinations: [
      { substance: 'Estradiol', status: 'Low risk', tone: 'positive', note: 'Synergistic antigonadotropic action suppresses testosterone at 5–12.5 mg/day.' },
    ],
    helpfulLinks: [
      { title: 'Transfeminine Science (CPA Review)', description: 'Low-dose cyproterone acetate efficacy and meningioma safety review', url: 'https://transfemscience.org/articles/cpa-dosage/' },
    ],
  },
  {
    id: 'progesterone',
    name: 'Progesterone (micronized)',
    aliases: 'Prometrium, Utrogestan, P4',
    category: 'Endocrine',
    form: 'capsule',
    chemicalClass: 'Bioidentical pregnane steroid',
    psychoactiveClass: 'Endocrine / Neurosteroid precursor',
    halfLife: '16–18 h (oral) · 12–24 h (rectal)',
    summarySources: 'Transfeminine Science, Clinical Pharmacokinetics',
    summary:
      'Micronized bioidentical progesterone in oil capsules; oral intake converts heavily into sedative GABA-A neurosteroids (allopregnanolone), while rectal administration yields higher unmetabolized serum P4.',
    advisory:
      "Taken by mouth it makes you drowsy, through what the body turns it into, so take it just before sleep.",
    doseMaxTick: 300,
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Oral',
        bioavailability: 'Bioavailability <5% (high first-pass)',
        source: 'Clinical Pharmacokinetics',
        unit: 'mg',
        light: '50–100 mg',
        common: '100–200 mg',
        strong: '200–300 mg',
        heavy: '300 mg+',
        commonEstimate: 100,
        band: { low: 100, high: 200 },
        domain: [50, 300],
        segments: { light: [50, 100], common: [100, 200], strong: [200, 280], heavy: [280, 295] },
      },
      {
        roa: 'Rectal',
        bioavailability: 'Higher unmetabolized serum P4',
        source: 'Transfeminine Science',
        unit: 'mg',
        light: '50–100 mg',
        common: '100–200 mg',
        strong: '200–300 mg',
        heavy: '300 mg+',
        commonEstimate: 100,
        band: { low: 100, high: 200 },
        domain: [50, 300],
        segments: { light: [50, 100], common: [100, 200], strong: [200, 280], heavy: [280, 295] },
      },
    ],
    durationSources: 'Clinical Pharmacokinetics',
    durationRows: [
      { roa: 'Oral', onset: '1–2 h', comeup: '1–2 h', peak: '2–3 h', offset: '8–12 h', afterEffects: '—', total: '10–18 h' },
      { roa: 'Rectal', onset: '1–3 h', comeup: '2–4 h', peak: '4–8 h', offset: '12–18 h', afterEffects: '—', total: '12–24 h' },
    ],
    combinations: [
      { substance: 'CNS depressants & Benzodiazepines', status: 'Caution', tone: 'warning', note: 'Oral allopregnanolone metabolites add to GABA-A sedation.' },
    ],
    helpfulLinks: [
      { title: 'Transfeminine Science', description: 'Oral vs rectal progesterone pharmacokinetics', url: 'https://transfemscience.org/' },
    ],
  },
];

// Water, written by hand: what it is, how much the body can handle in an
// hour, and the one way it harms, for a journal that logs a night's water
// beside what else was taken. Its words in 正體中文 and 简体中文 are in
// src/lib/zh-Hant-data.ts and src/lib/zh-Hans-data.ts, under `passages`.
const OTHER_ENTRIES = [
  {
    id: 'water',
    name: 'Water',
    aliases: 'H2O, aqua, drinking water',
    category: 'Other',
    form: 'dropper',
    status: 'Documented',
    summarySources: 'EFSA, FRANK',
    summary:
      'Water is what most of the body is made of: about 60% of an adult’s weight. It carries what the blood carries, keeps body temperature steady through sweat, and leaves mostly as urine. An adult needs about 2 to 2.5 litres a day from everything drunk and eaten, food giving about a fifth of it, and more in heat, with exercise or with a fever.',
    advisory:
      'Too much water, too fast, dilutes the sodium in the blood (hyponatremia, or water intoxication). It starts with a headache, nausea, vomiting and confusion, can go on to seizures and coma, and can kill. MDMA makes the body hold on to water: sip no more than about 500 mL an hour while dancing, less while resting. Someone who is confused or vomiting after drinking a lot of water needs an ambulance, not more water.',
    doseBasis:
      'Amounts are for one hour. Healthy kidneys pass about 0.8 to 1 litre an hour at most, so drinking more than that, hour after hour, waters down the blood.',
    doseMaxTick: 1500,
    doseUnit: 'mL',
    doseRows: [
      {
        roa: 'Oral',
        source: 'EFSA, FRANK',
        unit: 'mL',
        light: '100–250 mL',
        common: '250–500 mL',
        strong: '500–1000 mL',
        heavy: '1000 mL+',
        commonEstimate: 375,
        band: { low: 250, high: 500 },
        domain: [80, 1350],
        segments: { light: [100, 250], common: [250, 500], strong: [500, 1000], heavy: [1000, 1296] },
      },
    ],
    // How long a glass takes: in the blood within minutes, the blood at its
    // thinnest after about half an hour, and the kidneys done with it in two
    // or three hours.
    durationRows: [
      { roa: 'Oral', onset: '5–15 min', comeup: '10–20 min', peak: '20–40 min', offset: '1–2 h', afterEffects: '—', total: '2–3 h' },
    ],
    combinations: [],
    formula: 'H2O',
    molarMass: 18.02,
    helpfulLinks: [
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Water' },
      { title: 'Wikipedia: Water intoxication', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Water_intoxication' },
    ],
  },
  // Oxygen and air, written by hand to be read about, not logged (`learn`):
  // the page has no doses, no curve and no mixing, and the journal's forms
  // don't offer them. Their words in Chinese are in the same `passages`.
  {
    id: 'oxygen',
    name: 'Oxygen',
    aliases: 'O2, dioxygen, medical oxygen, canned oxygen, oxygen bar',
    category: 'Other',
    form: 'spray',
    status: 'Documented',
    learn: true,
    summarySources: 'NHS',
    summary:
      'Oxygen (O₂) is the gas the body runs on, about 21% of the air. The lungs pass it into the blood, where haemoglobin carries it to every cell to release the energy in food, and without it the brain is harmed within minutes. It has no colour, smell or taste. A healthy person’s blood is already 95 to 100% full of it on ordinary air, so breathing extra oxygen does nothing for them.',
    uses: {
      text: 'Medical oxygen, from a cylinder or a concentrator and measured in litres a minute, is given when the blood is short of it: in pneumonia, COPD and severe asthma, after a heart attack or near drowning, and for carbon monoxide poisoning. In hospitals and ambulances nitrous oxide is given mixed with it (Entonox is half and half), so the gas never leaves the lungs short of oxygen. Climbers above about 8,000 m breathe it because the thin air holds too little, and divers breathe air with extra oxygen in it (nitrox), within a depth limit. Canned oxygen and oxygen bars, sold for energy, hangovers or recovery, give a few breaths that are gone from the blood a minute later: there’s no good evidence they do anything for a healthy person.',
      source: 'NHS, BOC',
    },
    advisory:
      'Nitrous oxide breathed straight from a balloon takes the place of oxygen in the lungs. Breathing it again and again with no air in between, from a bag or a mask over the face, or in a car or a small closed room can starve the brain of oxygen: people have passed out and died this way. Sit down, take a few normal breaths of air between balloons, and never put anything over the face. Medical nitrous is never given with less than 30% oxygen for this reason.',
    warnings: [
      {
        text: 'Too much, for too long, harms. Near pure oxygen breathed for more than about a day can inflame the lungs, and under pressure, in a dive deeper than the gas allows or a hyperbaric chamber, it can bring on a seizure with no warning. Some people with COPD breathe less on high-flow oxygen and build up carbon dioxide, so oxygen at home is breathed at the rate it’s prescribed, not more.',
        source: 'From the NHS.',
        url: 'https://www.nhs.uk/conditions/home-oxygen/',
      },
      {
        text: 'Oxygen doesn’t burn, but everything burns faster and hotter in it, and hair, clothes and bedding soaked in it catch fire easily. No smoking, vaping, candles or gas cookers near a cylinder or concentrator, no oil or grease on its fittings, and water-based creams instead of petroleum jelly under a mask.',
        source: 'From the NHS.',
        url: 'https://www.nhs.uk/conditions/home-oxygen/#safety',
      },
    ],
    doseUnit: '',
    doseRows: [],
    durationRows: [],
    combinations: [],
    formula: 'O2',
    molarMass: 32.0,
    helpfulLinks: [
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Oxygen' },
      { title: 'Wikipedia: Oxygen toxicity', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Oxygen_toxicity' },
      { title: 'NHS: Home oxygen', description: 'Health service guide', url: 'https://www.nhs.uk/conditions/home-oxygen/' },
    ],
  },
  {
    id: 'air',
    name: 'Air',
    aliases: 'atmosphere, atmospheric air, fresh air',
    category: 'Other',
    form: 'spray',
    status: 'Documented',
    learn: true,
    summarySources: 'NOAA, NHS',
    summary:
      'Air is the mixture of gases around the Earth. Dry air is about 78% nitrogen, 21% oxygen, 0.93% argon and 0.04% carbon dioxide, with traces of neon, helium, methane and others, and it holds up to about 4% water vapour as well, depending on the weather. Of all of it the body uses only the oxygen: a resting adult breathes 6 to 8 litres a minute, keeps about a quarter of the oxygen in each breath and breathes out a little carbon dioxide in its place.',
    // A mixture has no one structure: what dry air is made of, by volume.
    parts: [
      { name: 'Nitrogen', zh: '氮氣', zhHans: '氮气', formula: 'N2', share: 78.08 },
      { id: 'oxygen', name: 'Oxygen', zh: '氧氣', zhHans: '氧气', formula: 'O2', share: 20.95 },
      { name: 'Argon', zh: '氬氣', zhHans: '氩气', formula: 'Ar', share: 0.93 },
      { name: 'Carbon dioxide', zh: '二氧化碳', zhHans: '二氧化碳', formula: 'CO2', share: 0.04 },
    ],
    advisory:
      'Any gas breathed in place of air leaves less oxygen in each breath: nitrous from a balloon, helium, butane, aerosols or solvents. Breathe air between hits, never with a bag over the head or a mask over the face, and get anyone who faints out to fresh air at once. Canned “compressed air” for dusting keyboards isn’t air: it’s a liquefied gas such as difluoroethane, and breathing it in can stop the heart, even the first time.',
    warnings: [
      {
        text: 'Up a mountain the air is still 21% oxygen, but thinner: at 2,500 m each breath carries about a quarter less of it, and at 5,500 m half. Above about 2,500 m altitude sickness can start, with a headache, nausea and poor sleep, and going higher with it can lead to fluid on the lungs or the brain. Climb slowly, skip alcohol and sleeping pills up there, and go down if it gets worse.',
        source: 'From the NHS.',
        url: 'https://www.nhs.uk/conditions/altitude-sickness/',
      },
      {
        text: 'Carbon monoxide, from a faulty boiler or heater, a car engine, or a barbecue or charcoal burning indoors, has no colour or smell and can kill in a closed room. A headache, dizziness and nausea that ease outside are the sign: get out into fresh air and call for help.',
        source: 'From the NHS.',
        url: 'https://www.nhs.uk/conditions/carbon-monoxide-poisoning/',
      },
    ],
    doseUnit: '',
    doseRows: [],
    durationRows: [],
    combinations: [],
    helpfulLinks: [
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Atmosphere_of_Earth' },
      { title: 'FRANK: Solvents and gases', description: 'Drug information', url: 'https://www.talktofrank.com/drug/solvents' },
    ],
  },
  // Metformin, written by hand: a medicine taken every day, for diabetes
  // and PCOS, that nothing the sync reads covers. Its doses and timings are
  // from the NHS and the US label, by tablet (immediate or extended
  // release), and its words in Chinese are in the same `passages`. What it
  // does with other things is AI's (src/lib/traits.ts, `lactic`).
  {
    id: 'metformin',
    name: 'Metformin',
    aliases: 'Glucophage, Glucophage XR, Glumetza, Fortamet, Riomet, metformin hydrochloride, metformin ER, metformin XR, metformin SR, dimethylbiguanide',
    category: 'Other',
    form: 'tablet',
    status: 'Well-documented',
    chemicalClass: 'Biguanide',
    psychoactiveClass: 'Antidiabetic',
    halfLife: 'About 6 h in the blood, about 18 h in red blood cells',
    summarySources: 'NHS, FDA label',
    summary:
      'Metformin is the medicine most often prescribed for type 2 diabetes, and the first one tried for it. It lowers blood sugar by making the liver release less glucose and the body more sensitive to its own insulin, and on its own it seldom pushes blood sugar too low. It’s also prescribed for diabetes in pregnancy, for polyendocrine metabolic ovarian syndrome (PMOS, until recently called polycystic ovary syndrome or PCOS), and with insulin for type 1 diabetes. It does nothing to mood or the mind: a dose isn’t felt. It’s only available with a prescription.',
    pharmacology: {
      text: 'How it works isn’t fully settled. In the liver it slows the making of new glucose, in part by acting on the cells’ mitochondria and switching on an enzyme called AMPK; in the gut it changes how sugar is taken up and raises the hormone GLP-1; and muscle takes up more glucose for the same insulin. It doesn’t make the pancreas release insulin, which is why it rarely causes low blood sugar by itself.',
      source: 'FDA label, Wikipedia',
      kind: 'Biguanide',
      body: [
        { what: 'absorbed', says: 'About 50–60% of a dose, less with food' },
        { what: 'halfLife', says: 'About 6 h in the blood, about 18 h in red blood cells' },
        { what: 'brokenDown', says: 'Not broken down at all' },
        { what: 'leaves', says: 'Through the kidneys, unchanged, in urine' },
      ],
    },
    uses: {
      text: 'Type 2 diabetes, on its own or with other diabetes medicines; diabetes in pregnancy; the symptoms of PMOS (polycystic ovary syndrome), where it can bring periods back and help with ovulation; and type 1 diabetes, alongside insulin. It comes as tablets, a liquid, or a powder mixed into 150 mL of water, and most people take it one to three times a day with food, often starting on a lower dose that’s raised week by week to keep the stomach settled. Blood sugar falls over the first days and the full effect takes about two weeks. Stopping it lets blood sugar rise again. It has been studied for ageing and cancer, but there’s no proof it lengthens life in people without diabetes.',
      source: 'NHS, FDA label',
      brands: 'Glucophage, Glucophage XR, Glumetza, Fortamet, Riomet',
      routes: 'Oral',
    },
    sideEffects: {
      text: 'Most side effects are in the gut: feeling or being sick, diarrhoea, tummy pain, a smaller appetite and a change in how things taste. Most ease after a couple of weeks as the body gets used to it; taking it with food, raising the dose slowly or changing to extended release helps. Over time it can cause vitamin B12 deficiency, which can make you very tired. Rarely it causes an allergic reaction (anaphylaxis), with a swollen throat or tongue, an itchy rash and trouble breathing, which needs an ambulance, or an inflamed liver (hepatitis), which can turn the skin and the whites of the eyes yellow.',
      source: 'NHS, FDA label',
    },
    advisory:
      'Rarely, metformin builds up and causes lactic acidosis, which can kill. It’s most likely when the kidneys fail or the body is short of oxygen or water: severe dehydration, vomiting or diarrhoea that won’t stop, a serious infection, heart failure, heavy drinking, or an overdose. The signs are feeling very unwell with vomiting, stomach pain, muscle pain or cramps, fast deep breathing, feeling cold, a slow or uneven heartbeat, and drowsiness. Anyone who takes metformin and has these needs an ambulance.',
    warnings: [
      {
        text: 'Try to keep alcohol low: it makes lactic acidosis and other serious side effects more likely, and metformin may not suit someone who drinks a lot. A lot of alcohol on an empty stomach can also drop blood sugar, more so with other diabetes medicines. If you’ve been sick from drinking, ask a pharmacist or doctor whether to pause metformin until you’re eating and drinking again.',
        source: 'From the NHS.',
        url: 'https://www.nhs.uk/medicines/metformin/',
      },
      {
        text: 'Being ill with vomiting, diarrhoea or a fever on metformin risks dehydration: talk to a pharmacist or doctor, or follow what they’ve already told you, which is often to pause metformin until you’ve been eating and drinking normally for a day or two (the sick day rule). A long night dancing in the heat, on MDMA or another stimulant above all, dries the body out the same way, so eat, and sip water steadily, no more than about 500 mL an hour.',
        source: 'From the NHS.',
        url: 'https://www.nhs.uk/medicines/metformin/',
      },
      {
        text: 'Metformin may not suit people with liver or kidney problems, a severe infection such as a lung or kidney infection, or heart failure. It leaves the body only through the kidneys, so the dose depends on how well they work: it’s usually lowered when kidney function (eGFR) falls below 45 and stopped below 30, and a blood test checks them at least once a year.',
        source: 'From the NHS and the FDA label.',
        url: 'https://www.nhs.uk/medicines/metformin/',
      },
      {
        text: 'Before a CT scan or X-ray with an iodine contrast dye, an angiogram, or an operation under general anaesthetic, tell the team you take metformin. It’s often paused on the day and for 48 hours after, until a blood test shows the kidneys are fine.',
        source: 'From the FDA label.',
        url: 'https://en.wikipedia.org/wiki/Metformin',
      },
      {
        text: 'Taken for years, metformin can lower vitamin B12. Too little B12 causes tiredness, anaemia, a sore tongue, and numbness or tingling in the hands and feet, so it’s worth a blood test every year or two, and sooner with any of these.',
        source: 'From the MHRA.',
        url: 'https://www.gov.uk/drug-safety-update/metformin-and-reduced-vitamin-b12-levels-new-advice-for-monitoring-patients-at-risk',
      },
      {
        text: 'On its own metformin rarely causes low blood sugar. With insulin or a sulfonylurea such as gliclazide, after hard exercise, or after drinking without eating, it can: shaking, sweating, hunger, a racing heart and confusion. Eat or drink something sugary at once, then something starchy.',
        source: 'From Wikipedia.',
        url: 'https://en.wikipedia.org/wiki/Metformin',
      },
    ],
    doseBasis:
      'Amounts are for one dose, taken with food. Immediate release is taken one to three times a day, up to 2,000 to 3,000 mg a day in all depending on the country (2,550 mg in the US); extended release once a day with the evening meal, usually up to 2,000 mg. Take it as it’s prescribed: an extra dose can be dangerous, and more doesn’t do more that you’d notice. Don’t take two doses to make up for a missed one.',
    doseUnit: 'mg',
    doseRows: [
      {
        roa: 'Oral',
        source: 'NHS, FDA label',
        unit: 'mg',
        absorbed: { min: 50, max: 60, source: 'FDA label' },
        light: '250–500 mg',
        common: '500–1000 mg',
        strong: '1000–1500 mg',
        heavy: '1500 mg+',
        commonEstimate: 750,
        band: { low: 500, high: 1000 },
        domain: [200, 2200],
        segments: { light: [250, 500], common: [500, 1000], strong: [1000, 1500], heavy: [1500, 2112] },
      },
      {
        roa: 'Oral (extended release)',
        source: 'NHS, FDA label',
        unit: 'mg',
        absorbed: { min: 50, max: 60, source: 'FDA label' },
        light: '500–1000 mg',
        common: '1000–2000 mg',
        strong: '2000–2500 mg',
        heavy: '2500 mg+',
        commonEstimate: 1500,
        band: { low: 1000, high: 2000 },
        domain: [400, 4400],
        segments: { light: [500, 1000], common: [1000, 2000], strong: [2000, 2500], heavy: [2500, 4224] },
      },
    ],
    // In the blood: immediate release at its highest after 2 to 3 hours,
    // extended release after 4 to 8, as long as a day for one taken once.
    durationSources: 'FDA label',
    durationRows: [
      { roa: 'Oral', onset: '30–60 min', comeup: '1–2 h', peak: '2–3 h', offset: '4–6 h', afterEffects: '—', total: '8–12 h' },
      { roa: 'Oral (extended release)', onset: '1–2 h', comeup: '2–4 h', peak: '4–8 h', offset: '8–14 h', afterEffects: '—', total: '16–24 h' },
    ],
    subjectiveEffects: [
      { name: 'Nausea' },
      { name: 'Diarrhea' },
      { name: 'Stomach discomfort' },
      { name: 'Stomach bloating' },
      { name: 'Taste change' },
      { name: 'Appetite suppression' },
      { name: 'Weight loss' },
    ],
    // AI's, the same as lib/mix.ts works out from what each one does, so
    // the page can name them; the mix checker labels them as AI's.
    combinations: [
      { substance: 'Alcohol', status: 'Caution', ai: true, note: 'Alcohol makes lactic acidosis from metformin more likely, and a lot of it without food can drop blood sugar. Keep it low and with a meal, don’t binge, and if you’ve been sick, ask a pharmacist whether to pause metformin.' },
      { substance: 'MDMA', status: 'Caution', ai: true, note: 'A long night on it, in the heat with little water, dries the body out and strains the kidneys, and metformin builds up when they slow. Eat, sip water steadily, and if you’re vomiting, ask a pharmacist whether to pause metformin.' },
      { substance: 'Amphetamine', status: 'Caution', ai: true, note: 'A long night on it, in the heat with little water, dries the body out and strains the kidneys, and metformin builds up when they slow. Eat, sip water steadily, and if you’re vomiting, ask a pharmacist whether to pause metformin.' },
      { substance: 'Methamphetamine', status: 'Caution', ai: true, note: 'A long night on it, in the heat with little water, dries the body out and strains the kidneys, and metformin builds up when they slow. Eat, sip water steadily, and if you’re vomiting, ask a pharmacist whether to pause metformin.' },
      { substance: 'Topiramate', status: 'Caution', ai: true, note: 'Both can make the blood more acidic, and together that adds up. Watch for fast deep breathing, unusual tiredness or stomach pain.' },
      { substance: 'Zonisamide', status: 'Caution', ai: true, note: 'Both can make the blood more acidic, and together that adds up. Watch for fast deep breathing, unusual tiredness or stomach pain.' },
      { substance: 'Ibuprofen', status: 'Caution', ai: true, note: 'Anti-inflammatory painkillers can strain the kidneys, and metformin builds up when they slow. The NHS lists them among what may not mix well with it: ask a pharmacist before taking them for more than a day or two.' },
      { substance: 'Diclofenac', status: 'Caution', ai: true, note: 'Anti-inflammatory painkillers can strain the kidneys, and metformin builds up when they slow. The NHS lists them among what may not mix well with it: ask a pharmacist before taking them for more than a day or two.' },
      { substance: 'Naproxen', status: 'Caution', ai: true, note: 'Anti-inflammatory painkillers can strain the kidneys, and metformin builds up when they slow. The NHS lists them among what may not mix well with it: ask a pharmacist before taking them for more than a day or two.' },
    ],
    formula: 'C4H11N5',
    molarMass: 129.16,
    helpfulLinks: [
      { title: 'NHS: Metformin', description: 'Health service guide', url: 'https://www.nhs.uk/medicines/metformin/' },
      { title: 'Wikipedia', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Metformin' },
      { title: 'Wikipedia: Lactic acidosis', description: 'Encyclopedia article', url: 'https://en.wikipedia.org/wiki/Lactic_acidosis' },
      { title: '維基百科', description: 'zh:Encyclopedia article', url: 'https://zh.wikipedia.org/zh-tw/%E4%BA%8C%E7%94%B2%E9%9B%99%E8%83%8D' },
      { title: '维基百科', description: 'zh:Encyclopedia article', url: 'https://zh.wikipedia.org/zh-cn/%E4%BA%8C%E7%94%B2%E5%8F%8C%E8%83%8D' },
    ],
  },
];

async function main() {
  console.log('Fetching TripSit drugs.json, combos.json, and PsychonautWiki GraphQL...');
  const [tsDrugsRes, tsCombosRes, pwRes] = await Promise.all([
    fetch(TRIPSIT_DRUGS_URL),
    fetch(TRIPSIT_COMBOS_URL),
    fetch(PW_GRAPHQL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: PW_QUERY }),
    }),
  ]);

  if (!tsDrugsRes.ok) throw new Error(`TripSit drugs fetch failed: ${tsDrugsRes.status}`);
  if (!tsCombosRes.ok) throw new Error(`TripSit combos fetch failed: ${tsCombosRes.status}`);
  if (!pwRes.ok) throw new Error(`PsychonautWiki fetch failed: ${pwRes.status}`);

  const tsDrugs = await tsDrugsRes.json();
  const tsCombos = await tsCombosRes.json();
  const pwJson = await pwRes.json();
  const pwList = pwJson?.data?.substances ?? [];

  console.log(`Loaded TripSit: ${Object.keys(tsDrugs).length}, PsychonautWiki: ${pwList.length}`);

  // Build alias/key lookup for PsychonautWiki
  const pwByKey = new Map();
  for (const s of pwList) {
    if (!s?.name) continue;
    pwByKey.set(normKey(s.name), s);
  }

  const matchedPwKeys = new Set();
  const mergedMap = new Map(); // id -> full detail object

  // 1. Merge TripSit entries + matching PsychonautWiki data
  for (const [tsKey, ts] of Object.entries(tsDrugs)) {
    const rawName = ts.pretty_name || ts.name || tsKey;
    const id = slugify(ts.name || rawName);
    if (!id) continue;

    // Match PW by name, tsKey, or any alias
    let pw = pwByKey.get(normKey(rawName)) || pwByKey.get(normKey(tsKey));
    if (!pw && Array.isArray(ts.aliases)) {
      for (const al of ts.aliases) {
        const hit = pwByKey.get(normKey(al));
        if (hit) {
          pw = hit;
          break;
        }
      }
    }
    if (pw) matchedPwKeys.add(normKey(pw.name));

    const pwDoseRows = (pw?.roas || []).map((roa) => buildDoseRowFromPW(mendedRoa(id, roa))).filter(Boolean);
    const tsDoseRows = buildDoseRowsFromTripSit(ts.formatted_dose);

    // Combine doseRows without duplicating same ROA + source
    const doseRows = [...pwDoseRows];
    for (const tr of tsDoseRows) {
      const sameRoa = doseRows.find((r) => r.roa.toLowerCase() === tr.roa.toLowerCase());
      if (!sameRoa) {
        doseRows.push(tr);
      } else if (id === 'lsd') {
        doseRows.push(tr);
      }
    }

    const preferSub = /lsd|-lad|nbome|nboh/i.test(`${id} ${rawName}`);
    doseRows.sort((a, b) => roaPriority(a.roa, preferSub) - roaPriority(b.roa, preferSub));

    const pwDurRows = buildDurationRowsFromPW(pw?.roas || []);
    const tsDurRows = buildDurationRowsFromTripSit(ts);
    const durationRows = (pwDurRows.length > 0 ? pwDurRows : tsDurRows).sort(
      (a, b) => roaPriority(a.roa, preferSub) - roaPriority(b.roa, preferSub)
    );

    const category = mapCategory(pw?.class?.psychoactive || [], ts.categories || []);
    const form = inferForm(id, rawName, category, doseRows, pw?.class?.chemical || []);

    const sources = [];
    if (pw) sources.push('PsychonautWiki');
    sources.push('TripSit');

    // Real subjective effects (TripSit pweffects with URLs + formatted_effects)
    const effMap = new Map();
    if (ts.pweffects && typeof ts.pweffects === 'object') {
      for (const [eName, eUrl] of Object.entries(ts.pweffects)) {
        effMap.set(eName.toLowerCase(), { name: eName, url: eUrl });
      }
    }
    if (Array.isArray(ts.formatted_effects)) {
      for (const eName of ts.formatted_effects) {
        const clean = String(eName).trim();
        if (!clean) continue;
        const cap = clean.charAt(0).toUpperCase() + clean.slice(1);
        if (!effMap.has(cap.toLowerCase())) {
          effMap.set(cap.toLowerCase(), { name: cap });
        }
      }
    }
    const subjectiveEffects = Array.from(effMap.values());

    // Real combinations (PW + TripSit)
    const comboMap = new Map();
    const addCombo = (subName, status, tone, note) => {
      const k = normKey(subName);
      if (!k) return;
      const existing = comboMap.get(k);
      const rank = { danger: 4, warning: 3, info: 2, neutral: 1, positive: 0 };
      if (!existing || rank[tone] > rank[existing.tone] || (!existing.note && note)) {
        comboMap.set(k, {
          substance: prettyLabel(subName),
          status,
          tone,
          note: note || existing?.note || '',
        });
      }
    };

    if (pw) {
      for (const c of pw.dangerousInteractions || []) {
        addCombo(c.name, 'Dangerous', 'danger', 'Documented dangerous interaction on PsychonautWiki.');
      }
      for (const c of pw.unsafeInteractions || []) {
        addCombo(c.name, 'Unsafe', 'danger', 'Documented unsafe interaction on PsychonautWiki.');
      }
      for (const c of pw.uncertainInteractions || []) {
        addCombo(c.name, 'Caution', 'warning', 'Uncertain or unpredictable interaction on PsychonautWiki.');
      }
    }
    if (ts.combos && typeof ts.combos === 'object') {
      for (const [cKey, cVal] of Object.entries(ts.combos)) {
        const mapped = mapTripSitComboStatus(cVal.status);
        addCombo(
          prettyLabel(cKey),
          mapped.status,
          mapped.tone,
          cVal.note || `TripSit classification: ${cVal.status}.`
        );
      }
    }
    const toneOrder = { danger: 0, warning: 1, info: 2, positive: 3, neutral: 4 };
    const combinations = Array.from(comboMap.values()).sort(
      (a, b) => (toneOrder[a.tone] ?? 9) - (toneOrder[b.tone] ?? 9) || a.substance.localeCompare(b.substance)
    );

    // Real tolerance from PW
    let tolerance = undefined;
    const pwTol = pw?.tolerance;
    const pwCross = (pw?.crossTolerances || []).filter(Boolean);
    if (pwTol && (pwTol.full || pwTol.half || pwTol.zero || pwCross.length > 0)) {
      const milestones = [];
      if (pwTol.full) milestones.push({ label: 'Full tolerance', value: pwTol.full, tone: 'danger' });
      if (pwTol.half) milestones.push({ label: 'Half tolerance', value: pwTol.half, tone: 'warning' });
      if (pwTol.zero) milestones.push({ label: 'Baseline', value: pwTol.zero, tone: 'positive' });
      tolerance = {
        buildUp: pwTol.full || 'Tolerance builds with repeated administration',
        reset: pwTol.zero || 'Varies by dose and frequency',
        milestones,
        crossTolerances:
          pwCross.length > 0
            ? [{ group: 'Cross-tolerance', items: pwCross.map((x) => x.charAt(0).toUpperCase() + x.slice(1)) }]
            : [],
      };
    }

    // Citations from TripSit sources._general
    const citations = Array.isArray(ts.sources?._general)
      ? ts.sources._general.map(parseCitation).filter((c) => c.title)
      : [];

    // Links
    const helpfulLinks = [];
    if (pw?.url) {
      helpfulLinks.push({
        title: 'PsychonautWiki',
        description: 'Pharmacology, subjective effects, and dosage reference',
        url: pw.url,
      });
    }
    helpfulLinks.push({
      title: 'TripSit Factsheet',
      description: 'Rapid harm-reduction summary and combination data',
      url: `https://drugs.tripsit.me/${encodeURIComponent(ts.name || id)}`,
    });
    if (ts.links?.experiences) {
      helpfulLinks.push({
        title: 'Erowid Experience Vaults',
        description: 'First-person experience reports and archives',
        url: ts.links.experiences,
      });
    }
    if (ts.links?.tihkal) {
      helpfulLinks.push({
        title: 'TiHKAL Entry',
        description: 'Alexander & Ann Shulgin tryptamine monograph',
        url: ts.links.tihkal,
      });
    }
    if (ts.links?.pihkal) {
      helpfulLinks.push({
        title: 'PiHKAL Entry',
        description: 'Alexander & Ann Shulgin phenethylamine monograph',
        url: ts.links.pihkal,
      });
    }

    const aliasesArr = Array.from(
      new Set([...(Array.isArray(ts.aliases) ? ts.aliases : []), ...(pw && pw.name !== rawName ? [pw.name] : [])])
    ).filter((a) => a && a.toLowerCase() !== rawName.toLowerCase());

    const summary =
      ts.properties?.summary ||
      (pw?.class?.chemical?.length
        ? `${rawName} is a ${category.toLowerCase()} compound of the ${pw.class.chemical.join(', ')} chemical class.`
        : `${rawName} is a documented ${category.toLowerCase()} substance.`);

    const advisory = formatAdvisory(ts.properties?.avoid, ts.dose_note, pw?.toxicity);

    const primaryUnit = doseRows[0]?.unit || 'mg';
    const sameUnitRows = doseRows.filter((r) => r.unit === primaryUnit);
    const maxTick =
      sameUnitRows.length > 0
        ? niceCeiling(Math.max(...sameUnitRows.map((r) => r.domain[1])))
        : 100;

    // Richness score for sensible ordering in directory
    const richness =
      (pw ? 4 : 0) +
      (doseRows.length > 0 ? 4 : 0) +
      (durationRows.length > 0 ? 3 : 0) +
      (combinations.length >= 5 ? 3 : combinations.length > 0 ? 1 : 0) +
      (subjectiveEffects.length >= 10 ? 3 : subjectiveEffects.length > 0 ? 1 : 0) +
      (ts.categories?.includes('common') ? 5 : 0);

    const status =
      richness >= 14 ? 'Well-documented' : richness >= 7 ? 'Documented' : 'Limited data';

    mergedMap.set(id, {
      id,
      name: rawName,
      form,
      status,
      aliases: aliasesArr.join(', '),
      category,
      chemicalClass: pw?.class?.chemical?.join(', ') || undefined,
      psychoactiveClass: pw?.class?.psychoactive?.join(', ') || undefined,
      halfLife: ts.properties?.['half-life'] || undefined,
      marquis: ts.properties?.marquis || undefined,
      addictionPotential: pw?.addictionPotential || undefined,
      toxicity: Array.isArray(pw?.toxicity) && pw.toxicity.length > 0 ? pw.toxicity : undefined,
      summarySources: sources.join(', '),
      summary,
      advisory: advisory || undefined,
      doseBasis: ts.dose_note ? ts.dose_note.trim() : undefined,
      doseMaxTick: Number(formatNum(maxTick)),
      doseUnit: doseRows[0]?.unit || 'mg',
      doseRows,
      durationSources: durationRows.length > 0 ? sources.join(', ') : undefined,
      durationRows,
      tolerance,
      subjectiveEffects,
      combinations,
      citations,
      helpfulLinks,
      _richness: richness,
    });
  }

  // 2. Add PsychonautWiki-only substances that weren't in TripSit
  for (const pw of pwList) {
    if (!pw?.name) continue;
    if (matchedPwKeys.has(normKey(pw.name))) continue;
    const id = slugify(pw.name);
    if (!id || mergedMap.has(id)) continue;

    const preferSub = /lsd|-lad|nbome|nboh/i.test(`${id} ${pw.name}`);
    const doseRows = (pw.roas || [])
      .map((roa) => buildDoseRowFromPW(mendedRoa(id, roa)))
      .filter(Boolean)
      .sort((a, b) => roaPriority(a.roa, preferSub) - roaPriority(b.roa, preferSub));
    const durationRows = buildDurationRowsFromPW(pw.roas || []).sort(
      (a, b) => roaPriority(a.roa, preferSub) - roaPriority(b.roa, preferSub)
    );
    const category = mapCategory(pw.class?.psychoactive || [], []);
    const form = inferForm(id, pw.name, category, doseRows, pw.class?.chemical || []);

    const combinations = [];
    for (const c of pw.dangerousInteractions || []) {
      combinations.push({
        substance: c.name,
        status: 'Dangerous',
        tone: 'danger',
        note: 'Documented dangerous interaction on PsychonautWiki.',
      });
    }
    for (const c of pw.unsafeInteractions || []) {
      combinations.push({
        substance: c.name,
        status: 'Unsafe',
        tone: 'danger',
        note: 'Documented unsafe interaction on PsychonautWiki.',
      });
    }
    for (const c of pw.uncertainInteractions || []) {
      combinations.push({
        substance: c.name,
        status: 'Caution',
        tone: 'warning',
        note: 'Uncertain or unpredictable interaction on PsychonautWiki.',
      });
    }

    let tolerance = undefined;
    const pwTol = pw.tolerance;
    const pwCross = (pw.crossTolerances || []).filter(Boolean);
    if (pwTol && (pwTol.full || pwTol.half || pwTol.zero || pwCross.length > 0)) {
      const milestones = [];
      if (pwTol.full) milestones.push({ label: 'Full tolerance', value: pwTol.full, tone: 'danger' });
      if (pwTol.half) milestones.push({ label: 'Half tolerance', value: pwTol.half, tone: 'warning' });
      if (pwTol.zero) milestones.push({ label: 'Baseline', value: pwTol.zero, tone: 'positive' });
      tolerance = {
        buildUp: pwTol.full || 'Tolerance builds with repeated use',
        reset: pwTol.zero || 'Varies by dose and frequency',
        milestones,
        crossTolerances:
          pwCross.length > 0
            ? [{ group: 'Cross-tolerance', items: pwCross.map((x) => x.charAt(0).toUpperCase() + x.slice(1)) }]
            : [],
      };
    }

    const primaryUnit = doseRows[0]?.unit || 'mg';
    const sameUnitRows = doseRows.filter((r) => r.unit === primaryUnit);
    const maxTick =
      sameUnitRows.length > 0
        ? niceCeiling(Math.max(...sameUnitRows.map((r) => r.domain[1])))
        : 100;
    const richness =
      4 +
      (doseRows.length > 0 ? 4 : 0) +
      (durationRows.length > 0 ? 3 : 0) +
      (combinations.length > 0 ? 2 : 0);

    mergedMap.set(id, {
      id,
      name: pw.name,
      form,
      status: richness >= 11 ? 'Well-documented' : 'Documented',
      aliases: '',
      category,
      chemicalClass: pw.class?.chemical?.join(', ') || undefined,
      psychoactiveClass: pw.class?.psychoactive?.join(', ') || undefined,
      addictionPotential: pw.addictionPotential || undefined,
      toxicity: Array.isArray(pw.toxicity) && pw.toxicity.length > 0 ? pw.toxicity : undefined,
      summarySources: 'PsychonautWiki',
      summary: pw.class?.chemical?.length
        ? `${pw.name} is a ${category.toLowerCase()} substance belonging to the ${pw.class.chemical.join(', ')} chemical class.`
        : `${pw.name} is a documented ${category.toLowerCase()} compound on PsychonautWiki.`,
      advisory: formatAdvisory(undefined, undefined, pw.toxicity),
      doseMaxTick: Number(formatNum(maxTick)),
      doseUnit: doseRows[0]?.unit || 'mg',
      doseRows,
      durationSources: durationRows.length > 0 ? 'PsychonautWiki' : undefined,
      durationRows,
      tolerance,
      subjectiveEffects: [],
      combinations,
      citations: [],
      helpfulLinks: pw.url
        ? [{ title: 'PsychonautWiki', description: 'Pharmacology, subjective effects, and routes', url: pw.url }]
        : [],
      _richness: richness,
    });
  }

  // Extended-release forms of the sourced ones, written by hand
  // (scripts/lib/extended-release.mjs): methylphenidate's Concerta.
  for (const [id, entry] of mergedMap) mergedMap.set(id, withExtendedRelease(entry));

  // 3. Add curated clinical Endocrine / HRT entries
  for (const endo of ENDOCRINE_ENTRIES) {
    mergedMap.set(endo.id, {
      ...endo,
      status: 'Well-documented',
      subjectiveEffects: [],
      citations: [],
      _richness: 18,
    });
  }

  // Caffeine and yerba mate say what caffeine's tolerance is, and what
  // stopping it does, in the same words as the teas and Monster Energy
  // (scripts/lib/caffeine-tolerance.mjs), with the studies behind them.
  for (const id of ['caffeine', 'yerba-mate']) {
    const e = mergedMap.get(id);
    if (!e) continue;
    e.tolerance = CAFFEINE_TOLERANCE;
    e.warnings = [...(e.warnings ?? []).filter((w) => !TOLERANCE_WARNINGS.some((t) => t.url === w.url)), ...TOLERANCE_WARNINGS];
  }

  // Gabapentin's warnings from its Chinese label (scripts/lib/gabapentin-label.mjs).
  const gabapentin = mergedMap.get('gabapentin');
  if (gabapentin) gabapentin.labelWarnings = GABAPENTIN_LABEL_WARNINGS;

  // What readers have written in about their own use (scripts/lib/reader-warnings.mjs).
  for (const [id, said] of Object.entries(READER_WARNINGS)) {
    const e = mergedMap.get(id);
    if (!e) continue;
    e.warnings = [...(e.warnings ?? []).filter((w) => !said.some((s) => s.text === w.text)), ...said];
  }

  // 4. And the hand-written ones that fit no group (water, oxygen, air,
  // metformin), glucose, sugar and starch (scripts/lib/sugars.mjs), the vitamins
  // (scripts/lib/vitamins.mjs), the herbs and mushrooms (scripts/lib/herbs.mjs),
  // black and green tea (scripts/lib/teas.mjs), coffee (scripts/lib/coffee.mjs), Monster Energy
  // (scripts/lib/energy-drinks.mjs), the medicines for blood pressure and the heart
  // (scripts/lib/heart-medicines.mjs), avizafone (scripts/lib/avizafone.mjs),
  // chlorphenamine and guaifenesin (scripts/lib/cough-medicines.mjs), and
  // ISRIB (scripts/lib/isrib.mjs). Propranolol's, written there, takes
  // the place of TripSit's.
  for (const entry of [...OTHER_ENTRIES, ...SUGARS, ...VITAMINS, ...HERBS, ...TEAS, ...COFFEE, ...ENERGY_DRINKS, ...HEART_MEDICINES, ...AVIZAFONE, ...COUGH_MEDICINES, ...ISRIB]) {
    mergedMap.set(entry.id, { ...entry, subjectiveEffects: entry.subjectiveEffects ?? [], citations: [], _richness: 10 });
  }

  // Write files
  await fs.rm(SUB_DIR, { recursive: true, force: true });
  await fs.mkdir(SUB_DIR, { recursive: true });

  const allEntries = Array.from(mergedMap.values()).sort((a, b) => {
    if (b._richness !== a._richness) return b._richness - a._richness;
    return a.name.localeCompare(b.name);
  });

  const indexEntries = [];

  for (const entry of allEntries) {
    // Six medicines have their label's doses (scripts/lib/label-doses.mjs).
    const { _richness, ...clean } = withLabelDoses(entry);
    await fs.writeFile(
      path.join(SUB_DIR, `${clean.id}.json`),
      JSON.stringify(clean),
      'utf8'
    );

    const primaryDose = clean.doseRows[0];
    const primaryDur = clean.durationRows[0];
    indexEntries.push({
      id: clean.id,
      name: clean.name,
      aliases: clean.aliases,
      category: clean.category,
      form: clean.form,
      status: clean.status,
      chemicalClass: clean.chemicalClass || '',
      primaryBand: primaryDose?.band
        ? {
            low: primaryDose.band.low,
            high: primaryDose.band.high,
            unit: primaryDose.unit,
            roa: primaryDose.roa,
          }
        : null,
      primaryDuration: primaryDur
        ? {
            onset: primaryDur.onset,
            peak: primaryDur.peak,
            offset: primaryDur.offset,
            total: primaryDur.total,
          }
        : null,
      richness: _richness,
      // To read about, not to log (oxygen, air).
      ...(clean.learn ? { learn: true } : {}),
    });
  }

  await fs.writeFile(path.join(OUT_DIR, 'index.json'), JSON.stringify(indexEntries), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'combos.json'), JSON.stringify(tsCombos), 'utf8');

  // Print category breakdown
  const byCat = {};
  for (const x of indexEntries) {
    byCat[x.category] = (byCat[x.category] || 0) + 1;
  }
  console.log(`Generated ${indexEntries.length} substance detail JSON files in public/data/substances/`);
  console.log('Category counts:', byCat);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
