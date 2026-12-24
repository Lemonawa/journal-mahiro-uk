import type { IndexEntry } from './data';

/* What a substance does in the body that matters when it meets another one,
   for the pairs no source covers (lib/mix.ts, `inferred`). Many prescription
   medicines have no combination list anywhere the sync reads, so a mix like
   amantadine with pregabalin read "Not documented" though a pharmacist would
   say at once that both make you dizzy.

   A substance's traits come from what kind of drug it is, and for the
   medicines below from a list Claude (Anthropic's AI) wrote on 2026-11-28
   from what is well known of each one. A substance on that list takes its
   traits from the list alone, because its kind can mislead (bromocriptine
   is filed as an antipsychotic).
   Whatever these traits lead to is always shown as AI's estimate. */

export type Trait =
    /** Makes you drowsy and slows you down. */
    | 'sedating'
    /** Can slow breathing in itself, at a high enough dose. */
    | 'breathing'
    /** Switches the opioid receptors on. */
    | 'opioid'
    /** A benzodiazepine, or one of its kin at the same receptor. */
    | 'benzo'
    /** Sits on the opioid receptors without switching them on: naloxone and
     *  its kin, which undo an opioid rather than add to it. */
    | 'opioidblocker'
    /** Does the same at the benzodiazepine site (flumazenil). */
    | 'benzoblocker'
    /** Raises serotonin. */
    | 'serotonin'
    /** Blocks the enzyme that clears serotonin, dopamine and noradrenaline. */
    | 'maoi'
    /** Pushes heart rate, blood pressure and body temperature up. */
    | 'stimulant'
    /** Blocks acetylcholine: dry mouth, heat, confusion. */
    | 'anticholinergic'
    /** Raises dopamine or acts like it. */
    | 'dopamine'
    /** Blocks dopamine. */
    | 'antidopamine'
    /** Can make you dizzy, unsteady or muddled without being a sedative. */
    | 'dizzy'
    /** Stretches the heart's QT interval. */
    | 'qt'
    /** Makes a seizure more likely. */
    | 'seizure'
    /** Lowers blood pressure. */
    | 'lowbp'
    /** A nitrate, which widens blood vessels at once (poppers, nitroglycerin). */
    | 'nitrate'
    /** Sildenafil and the like. */
    | 'pde5'
    /** Makes bleeding more likely. */
    | 'bleeding'
    /** An NSAID, which keeps lithium in the body. */
    | 'nsaid'
    | 'lithium'
    /** Makes alcohol poisonous (disulfiram). */
    | 'antabuse'
    /** Alcohol itself. */
    | 'ethanol'
    /** Hard on the liver. */
    | 'liver'
    /** Metformin: builds up and turns the blood acidic (lactic acidosis)
     *  when the kidneys slow or the body runs short of water or oxygen. */
    | 'lactic'
    /** Makes the blood more acidic itself (topiramate, zonisamide). */
    | 'acidosis'
    /** Can overheat and dry the body out over a long night (MDMA, the
     *  amphetamines and cathinones), which strains the kidneys. */
    | 'overheat'
    /** Releases noradrenaline or keeps it acting, which drives the heart and
     *  narrows blood vessels: cocaine, the amphetamines and cathinones, MDMA. */
    | 'adrenergic'
    /** Cocaine itself, which a beta blocker leaves free to narrow the
     *  heart's own arteries. */
    | 'cocaine'
    /** A medicine for blood pressure or the heart, taken every day. */
    | 'bpmed'
    /** A beta blocker. */
    | 'betablocker'
    /** Verapamil and diltiazem: slow the heart and how each beat passes
     *  through it, and slow the liver enzyme CYP3A4. */
    | 'ratecalcium'
    /** Slows the heart (beta blockers, verapamil, diltiazem, ivabradine,
     *  digoxin, clonidine, guanfacine). */
    | 'slowheart'
    /** Blocks the renin–angiotensin system: an ACE inhibitor or a sartan. */
    | 'raas'
    /** Makes the body keep potassium (spironolactone, ACE inhibitors, sartans). */
    | 'keepk'
    /** A diuretic: the body loses water and salt, and lithium stays. */
    | 'diuretic'
    /** An alpha-1 blocker (doxazosin, prazosin). */
    | 'alpha1'
    /** Digoxin, whose poisoning low potassium makes more likely. */
    | 'digoxin'
    /** Changes how other drugs are cleared (verapamil, diltiazem) or is
     *  itself changed a lot by that (ivabradine): no blanket "low risk". */
    | 'cyp3a4'
    /** Has caffeine in it (caffeine, yerba mate, black and green tea,
     *  Monster Energy, coffee). */
    | 'caffeine'
    /** Black or green tea (scripts/lib/teas.mjs): caffeine in a drink. */
    | 'tea'
    /** An energy drink (scripts/lib/energy-drinks.mjs): a lot of caffeine in a can. */
    | 'energy'
    /** Coffee (scripts/lib/coffee.mjs): caffeine in a cup or an espresso. */
    | 'coffee'
    /** What kind of drug it is, for the pairs nothing above covers. */
    | 'psychedelic'
    | 'dissociative'
    | 'cannabinoid';

const T = (s: string) => s.split(' ') as Trait[];

/** Written by Claude (AI), 2026-11-28. Ids as the catalogue has them. */
export const AI_TRAITS: Record<string, Trait[]> = {
    // SSRIs and SNRIs
    citalopram: T('serotonin qt bleeding'),
    escitalopram: T('serotonin qt bleeding'),
    fluoxetine: T('serotonin bleeding'),
    fluvoxamine: T('serotonin bleeding'),
    paroxetine: T('serotonin bleeding anticholinergic'),
    sertraline: T('serotonin bleeding'),
    vilazodone: T('serotonin bleeding'),
    vortioxetine: T('serotonin bleeding'),
    dapoxetine: T('serotonin dizzy'),
    venlafaxine: T('serotonin bleeding seizure'),
    desvenlafaxine: T('serotonin bleeding'),
    duloxetine: T('serotonin bleeding liver'),
    milnacipran: T('serotonin bleeding'),
    // Tricyclics
    amitriptyline: T('serotonin anticholinergic sedating qt seizure lowbp'),
    nortriptyline: T('serotonin anticholinergic qt seizure lowbp'),
    imipramine: T('serotonin anticholinergic qt seizure lowbp'),
    desipramine: T('anticholinergic qt seizure'),
    clomipramine: T('serotonin anticholinergic sedating qt seizure lowbp'),
    trimipramine: T('serotonin anticholinergic sedating qt seizure lowbp'),
    protriptyline: T('serotonin anticholinergic qt seizure'),
    dothiepin: T('serotonin anticholinergic sedating qt seizure'),
    lofepramine: T('serotonin anticholinergic qt'),
    // Other antidepressants
    mirtazapine: T('sedating dizzy'),
    mianserin: T('sedating dizzy lowbp seizure qt'),
    trazodone: T('serotonin sedating qt lowbp'),
    bupropion: T('stimulant seizure'),
    agomelatine: T('liver'),
    buspirone: T('serotonin dizzy'),
    lithium: T('lithium serotonin'),
    'lithium-carbonate': T('lithium serotonin'),
    '5-htp': T('serotonin'),
    // MAOIs the catalogue gives no group
    moclobemide: T('maoi'),
    safinamide: T('maoi dopamine'),
    // Antipsychotics
    haloperidol: T('antidopamine qt'),
    quetiapine: T('sedating anticholinergic qt lowbp'),
    ziprasidone: T('antidopamine qt'),
    thioridazine: T('antidopamine anticholinergic sedating qt lowbp'),
    pimozide: T('antidopamine qt'),
    chlorpromazine: T('antidopamine anticholinergic sedating qt lowbp seizure'),
    sertindole: T('antidopamine qt'),
    iloperidone: T('antidopamine qt lowbp'),
    droperidol: T('antidopamine sedating qt'),
    clozapine: T('antidopamine anticholinergic sedating seizure lowbp'),
    olanzapine: T('antidopamine anticholinergic sedating'),
    risperidone: T('antidopamine lowbp'),
    aripiprazole: T('antidopamine'),
    lurasidone: T('antidopamine sedating'),
    amisulpride: T('antidopamine qt'),
    prochlorperazine: T('antidopamine sedating'),
    promazine: T('antidopamine anticholinergic sedating lowbp'),
    levomepromazine: T('antidopamine anticholinergic sedating lowbp'),
    fluphenazine: T('antidopamine'),
    perphenazine: T('antidopamine sedating'),
    ondansetron: T('serotonin qt'),
    quinidine: T('qt'),
    // Parkinson's medicines and the dopamine agonists
    amantadine: T('dopamine anticholinergic dizzy'),
    levodopa: T('dopamine lowbp dizzy'),
    melevodopa: T('dopamine lowbp dizzy'),
    bromocriptine: T('dopamine lowbp dizzy'),
    cabergoline: T('dopamine lowbp dizzy'),
    pramipexole: T('dopamine sedating lowbp'),
    ropinirol: T('dopamine sedating lowbp'),
    '6s-rotigotine': T('dopamine sedating lowbp'),
    piribedil: T('dopamine sedating lowbp'),
    apomorphine: T('dopamine lowbp'),
    trihexyphenidyl: T('anticholinergic dizzy'),
    biperiden: T('anticholinergic dizzy'),
    procyclidine: T('anticholinergic dizzy'),
    // Antihistamines and muscle relaxers
    diphenhydramine: T('anticholinergic sedating'),
    hydroxyzine: T('anticholinergic sedating qt'),
    promethazine: T('anticholinergic sedating antidopamine'),
    // The cough syrups' antihistamine (scripts/lib/cough-medicines.mjs): it
    // also blocks serotonin's reuptake, which DrugBank files among the drugs
    // that raise the risk of serotonin syndrome.
    chlorphenamine: T('anticholinergic sedating serotonin'),
    doxylamine: T('anticholinergic sedating'),
    cyclobenzaprine: T('anticholinergic sedating serotonin'),
    orphenadrine: T('anticholinergic sedating'),
    tizanidine: T('sedating lowbp'),
    // Opioids with something more
    tramadol: T('opioid sedating breathing serotonin seizure'),
    tapentadol: T('opioid sedating breathing serotonin seizure'),
    methadone: T('opioid sedating breathing qt'),
    fentanyl: T('opioid sedating breathing serotonin'),
    loperamide: T('opioid qt'),
    dextromethorphan: T('serotonin dizzy'),
    // Stimulants
    yohimbine: T('stimulant'),
    epinephrine: T('stimulant'),
    atomoxetine: T('stimulant'),
    // The chart's own family pages (2C-x, 2C-T-x), which the catalogue files
    // as Other with no traits of their own, so a mix with one of them read as
    // nothing in particular. TripSit's chart warns of vasoconstriction and
    // strain where the 2C-T-x compounds meet a stimulant, so they carry that.
    '2c-x': T('psychedelic'),
    '2c-t-x': T('psychedelic stimulant adrenergic'),
    // Caffeine, and what it's drunk in. Tea isn't a stimulant here, so a cup
    // of it with a psychedelic or a sedative isn't called Caution.
    caffeine: T('stimulant caffeine'),
    'yerba-mate': T('stimulant caffeine'),
    'black-tea': T('caffeine tea'),
    'green-tea': T('caffeine tea'),
    // An energy drink, like tea not a stimulant here, though its caffeine
    // with alcohol or a stimulant is Caution (lib/mix.ts).
    'monster-energy': T('caffeine energy'),
    // Coffee, like tea not a stimulant here.
    coffee: T('caffeine coffee'),
    // The heart
    amiodarone: T('qt'),
    clonidine: T('sedating lowbp bpmed slowheart'),
    ibogaine: T('qt'),
    viagra: T('pde5 lowbp'),
    cialis: T('pde5 lowbp'),
    poppers: T('nitrate lowbp'),
    // Pain
    aspirin: T('bleeding nsaid'),
    ibuprofen: T('bleeding nsaid'),
    naproxen: T('bleeding nsaid'),
    diclofenac: T('bleeding nsaid'),
    apap: T('liver'),
    // Herbs that slow clotting (scripts/lib/herbs.mjs)
    ginkgo: T('bleeding'),
    reishi: T('bleeding'),
    // Alcohol's own
    alcohol: T('ethanol sedating breathing liver'),
    disulfiram: T('antabuse'),
    cyanamide: T('antabuse'),
    // Anticonvulsants filed as depressants
    lamotrigine: T('dizzy'),
    topiramate: T('dizzy sedating acidosis'),
    zonisamide: T('dizzy sedating acidosis'),
    // Diabetes
    metformin: T('lactic'),
    // Blood pressure and the heart (scripts/lib/heart-medicines.mjs)
    propranolol: T('bpmed lowbp betablocker slowheart dizzy'),
    metoprolol: T('bpmed lowbp betablocker slowheart'),
    atenolol: T('bpmed lowbp betablocker slowheart'),
    bisoprolol: T('bpmed lowbp betablocker slowheart'),
    carvedilol: T('bpmed lowbp betablocker slowheart'),
    nebivolol: T('bpmed lowbp betablocker slowheart'),
    labetalol: T('bpmed lowbp betablocker slowheart'),
    arotinolol: T('bpmed lowbp betablocker slowheart'),
    amlodipine: T('bpmed lowbp'),
    nifedipine: T('bpmed lowbp'),
    felodipine: T('bpmed lowbp'),
    diltiazem: T('bpmed lowbp ratecalcium slowheart cyp3a4'),
    verapamil: T('bpmed lowbp ratecalcium slowheart cyp3a4'),
    captopril: T('bpmed lowbp raas keepk'),
    enalapril: T('bpmed lowbp raas keepk'),
    lisinopril: T('bpmed lowbp raas keepk'),
    ramipril: T('bpmed lowbp raas keepk'),
    perindopril: T('bpmed lowbp raas keepk'),
    benazepril: T('bpmed lowbp raas keepk'),
    losartan: T('bpmed lowbp raas keepk'),
    valsartan: T('bpmed lowbp raas keepk'),
    irbesartan: T('bpmed lowbp raas keepk'),
    telmisartan: T('bpmed lowbp raas keepk'),
    candesartan: T('bpmed lowbp raas keepk'),
    olmesartan: T('bpmed lowbp raas keepk'),
    hydrochlorothiazide: T('bpmed lowbp diuretic'),
    chlortalidone: T('bpmed lowbp diuretic'),
    indapamide: T('bpmed lowbp diuretic'),
    furosemide: T('bpmed lowbp diuretic'),
    spironolactone: T('bpmed lowbp diuretic keepk'),
    doxazosin: T('bpmed lowbp alpha1 dizzy'),
    prazosin: T('bpmed lowbp alpha1 dizzy'),
    methyldopa: T('bpmed lowbp sedating'),
    guanfacine: T('bpmed lowbp sedating slowheart'),
    hydralazine: T('bpmed lowbp'),
    minoxidil: T('bpmed lowbp'),
    ivabradine: T('bpmed slowheart cyp3a4'),
    digoxin: T('bpmed slowheart digoxin'),
    'valproic-acid': T('sedating liver bleeding'),
};

const ADRENERGIC = new Set(['cocaine', 'ephedrine', 'pseudoephedrine', 'methylphenidate']);

const RESPIRATORY = /benzodiazepine|thienodiazepine|barbiturate|gabapentinoid/i;

// Entries TripSit groups as MAOIs even without a catalogue group.
export const MAOIS: ReadonlySet<string> = new Set(['moclobemide', 'tetrahydroharmine', 'peganum-harmala', 'banisteriopsis-caapi', 'ayahuasca']);

/** The UK mianserin label covers MAOIs even when the catalogue has
 *  only the trait for one of them (no TripSit group or detail page). */
export function mianserinWithMaoi(a: IndexEntry, b: IndexEntry): boolean {
    const other = a.id === 'mianserin' ? b : b.id === 'mianserin' ? a : undefined;
    return !!other && (MAOIS.has(other.id.toLowerCase()) || other.groups?.includes('maois') || traitsOf(other).has('maoi'));
}

const BENZO = /benzodiazepine|thienodiazepine/i;

/* Antidotes and blockers. Each sits on a receptor without switching it on,
   so it doesn't sedate or slow breathing, and with the drug it blocks it
   undoes the effect instead of adding to it. The catalogue files them with
   what they block (naloxone as an opioid, flumazenil as a benzodiazepine),
   which is why their kind can't answer for them: naloxone with an opioid
   read "Dangerous: both slow your breathing", of the medicine given to
   reverse an opioid overdose. Only the ones that do nothing but block are
   here; a mixed agonist antagonist (nalorphine, levallorphan, eptazocine)
   still sedates and is left to its kind. */
const BLOCKS: Partial<Record<string, Trait>> = {
    flumazenil: 'benzoblocker',
    ...Object.fromEntries(
        (
            'naloxone naltrexone nalmefene naloxegol samidorphan alvimopan methylnaltrexone-bromide methocinnamox' +
            ' cyprodime naltrindole norbinaltorphimine naloxazone naloxonazine nalodeine 6a-6-naloxol 6b-naltrexol' +
            ' b-funaltrexamine chlornaltrexamine 5-guanidinonaltrindole gemazocine ly-255-582 quadazocine'
        )
            .split(' ')
            .map(id => [id, 'opioidblocker' as Trait])
    ),
};

/** What one substance does that a mix can run into. */
export function traitsOf(e: IndexEntry): Set<Trait> {
    // A blocker keeps what AI judged of it (flumazenil brings on seizures),
    // and takes nothing from the kind it is filed under.
    const blocks = BLOCKS[e.id];
    if (blocks) return new Set<Trait>([...((e.traits ?? []) as Trait[]), blocks]);
    const listed = AI_TRAITS[e.id];
    if (listed) return new Set(listed);
    // What AI judged of each substance in the catalogue (scripts/ai-check.mjs).
    const out = new Set<Trait>((e.traits ?? []) as Trait[]);
    const groups = e.groups ?? [];
    // A reference entry's kind is the sync's guess from Wikidata, often
    // wrong (flecainide filed as a stimulant), so what AI judged of the
    // compound itself stands in for it; only the groups its interactions
    // are listed under (an MAOI) still count. Elsewhere a trait either one
    // gives counts.
    if (e.src === 'wd' && e.traits) {
        if (groups.includes('maois')) out.add('maoi');
        if (groups.includes('ssris')) out.add('serotonin');
        if (groups.includes('opioids')) out.add('opioid');
        if (groups.includes('benzodiazepines')) out.add('benzo');
        return out;
    }
    switch (e.category) {
        case 'Opioid':
            out.add('opioid').add('sedating').add('breathing');
            break;
        case 'Depressant':
            out.add('sedating');
            if (RESPIRATORY.test(e.chemicalClass) || groups.includes('benzodiazepines') || groups.includes('barbiturates') || ['ghb', 'gbl', '1-4-butanediol'].includes(e.id))
                out.add('breathing');
            break;
        case 'Stimulant':
            out.add('stimulant');
            break;
        case 'Empathogen':
            out.add('stimulant').add('serotonin');
            break;
        case 'Deliriant':
            out.add('anticholinergic').add('sedating');
            break;
        case 'Dissociative':
            out.add('dizzy').add('dissociative');
            break;
        case 'Psychedelic':
            out.add('psychedelic');
            break;
        case 'Cannabinoid':
            out.add('cannabinoid');
            break;
    }
    if (BENZO.test(e.chemicalClass) || groups.includes('benzodiazepines')) out.add('benzo');
    if (groups.includes('maois') || /MAOI/.test(e.chemicalClass)) out.add('maoi');
    if (/SSRI/.test(e.chemicalClass)) out.add('serotonin').add('bleeding');
    if (/Tricyclic/.test(e.chemicalClass)) out.add('serotonin').add('anticholinergic').add('qt').add('seizure');
    if (/Phenothiazine/.test(e.chemicalClass)) out.add('antidopamine').add('sedating');
    if (e.category === 'Empathogen' || /MDxx|amphetamine|cathinone/i.test(e.chemicalClass)) out.add('overheat');
    // What drives the heart and narrows the arteries through noradrenaline:
    // what overheats, cocaine and its kin, the phenidates and ephedrine.
    if (out.has('overheat') || (out.has('stimulant') && (/tropane|phenidate/i.test(e.chemicalClass) || ADRENERGIC.has(e.id)))) out.add('adrenergic');
    if (e.id === 'cocaine') out.add('cocaine');
    return out;
}

/** What does the work in it, for tolerance: a cup of tea, a can of Monster
 *  and a cup of coffee are all caffeine, and each one's tolerance is the
 *  others'. Anything else is its own. (A product of several ingredients
 *  is already logged as its ingredients, so it needs nothing here.) */
export function activeIngredientOf(id: string): string {
    return id !== 'caffeine' && AI_TRAITS[id]?.includes('caffeine') ? 'caffeine' : id;
}
