import { tr } from './i18n';
import type { IndexEntry } from './data';
import { RANK, type Verdict } from './mix';
import { traitsOf, type Trait } from './traits';

/* Why a pair is dangerous, unsafe or a caution, at length: the mechanism,
   what it looks like, what makes it worse, and what to watch for.

   A verdict alone ("Dangerous") and a source's one line ("High risk of
   serotonin syndrome") say what to do but not why, and the why is what
   lets someone recognise trouble early. So each pair the checker calls
   Caution or worse is matched to one of the mechanisms below, by what the
   two substances do in the body (lib/traits.ts), the same traits the
   checker's own estimates go by.

   This text lives in the code, not in the catalogue, so a data sync can't
   overwrite it: scripts/sync-substances.mjs writes only public/data. It is
   written from the sources the site already uses, TripSit's combination
   chart and PsychonautWiki, together with the standard pharmacology of
   each mechanism (the Hunter criteria for serotonin syndrome, the
   respiratory depression literature, product labels). It states no dose,
   adds no claim a source doesn't make, and is deliberately clinical: it
   describes what happens and what it looks like, not how to do it.

   Every line is a tr() written out in full so scripts/check-i18n.mjs sees
   it, with its 正體中文 in lib/zh-Hant.ts and 简体中文 in lib/zh-Hans.ts. */

export interface Mechanism {
    id: string;
    /** What the interaction is called, as a clinician would name it. */
    title: () => string;
    /** The pharmacology: what each one does, and why the two together do
     *  something neither does alone. */
    why: () => string;
    /** How it presents, in the order it tends to appear. */
    signs: () => string;
    /** What raises the risk: dose, timing, redosing, setting, the body. */
    worse: () => string;
    /** What to watch for, and what to do about it. */
    watch: () => string;
    /** Where the mechanism is described, beyond the pair's own source. */
    sources: string[];
}

const M: Mechanism[] = [
    {
        id: 'respiratory',
        title: () => tr('Synergistic respiratory depression'),
        why: () =>
            tr(
                'Both substances suppress the brainstem respiratory centres, which normally raise breathing when carbon dioxide builds up in the blood. Because they act at different sites, their effects are synergistic rather than additive: the depth of sedation reached together is greater and less predictable than either dose alone would suggest. As the response to carbon dioxide weakens, the rate and depth of breathing fall at the same time, so oxygen falls while carbon dioxide rises. This is the mechanism behind most fatal overdoses, and in post-mortem series deaths attributed to one such drug alone are uncommon: a second depressant is usually present.',
            ),
        signs: () =>
            tr(
                'Slurred speech, unsteadiness and heavy drowsiness first, often with gaps in memory afterwards. Deeper suppression shows as snoring or gurgling breathing, long pauses between breaths, blue or grey lips and fingertips, cold damp skin, and finally no response to being shaken or to pain. Vomiting while unresponsive carries a high risk of aspiration, which is a common immediate cause of death in these cases.',
            ),
        worse: () =>
            tr(
                'Risk rises with the dose of either, and with each redose. Memory loss is itself a hazard, because a dose already taken can be taken again unknowingly. A short-acting drug taken against a long-acting one leaves the longer drug still working alone once the other fades. Any third depressant multiplies the risk. Being alone, falling asleep unobserved, lost tolerance after a break, and existing lung or sleep-apnoea problems all make a given amount more dangerous.',
            ),
        watch: () =>
            tr(
                'Someone who cannot be woken, breathing fewer than about eight to ten times a minute, snoring in a way they do not normally snore, or blue at the lips, needs emergency help now. Put them on their side in the recovery position so vomit can drain, call emergency services, say what was taken, and stay with them. Where an opioid may be involved, naloxone is given; it does not reverse alcohol or benzodiazepines, so breathing still has to be watched.',
            ),
        sources: ['PsychonautWiki', 'TripSit'],
    },
    {
        id: 'airway',
        title: () => tr('Loss of consciousness and aspiration'),
        why: () =>
            tr(
                'Each substance causes ataxia and sedation, and each deepens the other, so consciousness can be lost at a point neither would reach alone. Both also provoke vomiting. The danger is the combination of the two: the gag and cough reflexes that normally keep stomach contents out of the lungs are suppressed, so someone who vomits while unresponsive can aspirate and suffocate without ever stopping breathing from the drugs themselves. Position, not dose, decides the outcome in many of these cases.',
            ),
        signs: () =>
            tr(
                'Heavy loss of coordination, difficulty standing or speaking, then sleep that looks ordinary but cannot be interrupted. Nausea and vomiting are common at this point. Aspiration shows as choking, gurgling or wet breathing, coughing while unresponsive, and afterwards fever and breathlessness from pneumonia.',
            ),
        worse: () =>
            tr(
                'Lying on the back, or being left to sleep it off alone, is what turns this from a bad night into a death. Risk rises with the dose of either, with redosing while already unsteady, and with anything else sedating. A full stomach, alcohol and a steep onset all raise the chance of vomiting while the airway is unprotected.',
            ),
        watch: () =>
            tr(
                'Anyone who cannot be roused belongs on their side, in the recovery position, with someone watching them. Call emergency services for gurgling or wet breathing, choking, blue lips, or no response. Do not leave someone face-up or face-down on a bed or sofa, and do not assume they will wake if they need to.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'serotonin',
        title: () => tr('Serotonin syndrome'),
        why: () =>
            tr(
                'Both substances raise serotonin in the synapse, by different routes: releasing it from the nerve terminal, blocking its reuptake, blocking the enzyme that breaks it down, or acting directly on its receptors. Combining two routes raises synaptic serotonin far above what either reaches alone, over-stimulating 5-HT1A and 5-HT2A receptors. The result is the triad used to recognise the syndrome clinically: autonomic instability, neuromuscular excitation and altered mental state. Onset is usually within hours of the dose that tips it over, and the severe form can be fatal.',
            ),
        signs: () =>
            tr(
                'Shivering, sweating, dilated pupils, a fast pulse and rising temperature; tremor, exaggerated reflexes, and clonus, which is rhythmic twitching most easily seen in the legs and ankles; agitation, confusion and restlessness. Severe cases progress to rigidity, a temperature above 40°C, seizures, breakdown of muscle tissue with dark urine, kidney failure and abnormal clotting.',
            ),
        worse: () =>
            tr(
                'The risk is dose-dependent and rises sharply with redosing, since each dose adds to serotonin that has not yet cleared. Heat, exertion and dehydration make hyperthermia more likely and more dangerous. A third serotonergic drug compounds it further. With an irreversible MAOI the enzyme takes about two weeks to recover, so the interaction persists for a fortnight after the last dose, and an everyday antidepressant with a long half-life keeps acting for weeks after it is stopped.',
            ),
        watch: () =>
            tr(
                'Shivering or twitching that will not settle, rigid or jerking legs, a temperature that keeps climbing, sweating with confusion or severe agitation, and a pounding headache all mean emergency help, now, with a clear account of everything taken. Cool the body actively, keep still, and take nothing further. Serotonin syndrome can worsen over hours rather than days, so early help matters more than certainty about the diagnosis.',
            ),
        sources: ['PsychonautWiki', 'Hunter criteria'],
    },
    {
        id: 'maoi-pressor',
        title: () => tr('MAOI-associated hypertensive crisis'),
        why: () =>
            tr(
                'Monoamine oxidase is the enzyme that breaks down noradrenaline, dopamine and serotonin inside the nerve terminal, and an MAOI stops it. Terminals therefore hold far more transmitter than usual. A substance that releases those stores, or blocks their reuptake, then empties an abnormally large reservoir at once. Noradrenaline floods peripheral alpha-1 receptors, blood vessels clamp down and blood pressure can climb to the point of bleeding into the brain. Where serotonin is released too, serotonin syndrome runs alongside it, and the two together are what make these pairs lethal.',
            ),
        signs: () =>
            tr(
                'A sudden severe headache, often described as the worst ever and felt at the back of the head, with a pounding pulse, chest pain, sweating, nausea and vomiting, stiff neck, visual disturbance, and a frightening sense of pressure. Blood pressure is very high. It can progress to intracranial haemorrhage, stroke, heart failure or abnormal heart rhythms.',
            ),
        worse: () =>
            tr(
                'There is no amount of this pair that is understood to be safe, and the danger does not fall away with a small dose. Irreversible MAOIs such as phenelzine and tranylcypromine need roughly fourteen days for enzyme activity to return, so the risk continues through a washout period that is easy to underestimate. Harmala alkaloids in Peganum harmala, Banisteriopsis caapi and ayahuasca inhibit MAO-A in the same way. Tyramine in aged or fermented food and in some alcoholic drinks pushes the same mechanism.',
            ),
        watch: () =>
            tr(
                'A sudden crushing headache, chest pain, a stiff neck, blurred vision, or weakness down one side after taking these together is an emergency: call for help at once and name the MAOI, because treatment is specific. Do not try to bring the pressure down with anything else taken by mouth, and do not wait to see whether it passes.',
            ),
        sources: ['TripSit', 'PsychonautWiki', 'Product labelling'],
    },
    {
        id: 'seizure',
        title: () => tr('Lowered seizure threshold'),
        why: () =>
            tr(
                'Each substance lowers the threshold at which the brain\'s electrical activity becomes a seizure, and the effects add. Tramadol does so through its action on monoamine reuptake and on inhibitory transmission, and this is documented at ordinary therapeutic doses; stimulants do so by driving cortical excitability; psychedelics have been reported to precipitate seizures occasionally; and several antidepressants and bupropion carry the same effect. Withdrawal from a depressant works in the same direction. Where two such drugs meet, a seizure can occur in someone with no history of epilepsy.',
            ),
        signs: () =>
            tr(
                'Sometimes a warning of a strange taste or smell, a jerking limb, or twitching muscles beforehand. Then a sudden loss of consciousness with stiffening and rhythmic convulsion, possibly a cry, bitten tongue, incontinence, and afterwards confusion, headache and deep exhaustion. Repeated seizures without recovery in between, or one lasting more than five minutes, is status epilepticus and is life-threatening.',
            ),
        worse: () =>
            tr(
                'Risk rises steeply with the dose of either and with redosing. Sleep deprivation, dehydration, missed meals, fever, alcohol, and withdrawal from alcohol or a benzodiazepine all lower the threshold further. Previous seizures, a head injury or a family history of epilepsy raise the baseline risk, and so does any prescribed drug known to lower the threshold.',
            ),
        watch: () =>
            tr(
                'Twitching, muscle jerks, a strange rising sensation or sudden confusion are warning signs to lie down somewhere safe with someone present. For a seizure: clear hard objects away, do not restrain or put anything in the mouth, time it, turn them on their side once the convulsion stops, and call emergency services if it lasts more than five minutes, repeats, or breathing does not recover.',
            ),
        sources: ['TripSit', 'PsychonautWiki', 'Product labelling'],
    },
    {
        id: 'cardio-stimulant',
        title: () => tr('Additive cardiovascular load'),
        why: () =>
            tr(
                'Both substances act on the sympathetic nervous system, releasing noradrenaline or preventing its reuptake. Heart rate and blood pressure rise, the heart\'s demand for oxygen rises with them, and coronary arteries narrow at the same time, so supply falls as demand climbs. Two such substances together do this more than either alone, and the dose-response is steep. The results seen clinically are arrhythmia, myocardial infarction with normal arteries, aortic dissection and haemorrhagic stroke. Body temperature rises too, because the same signalling raises heat production and reduces the ability to shed it.',
            ),
        signs: () =>
            tr(
                'A pounding or racing pulse, palpitations or a pulse that feels irregular, chest tightness or pain, breathlessness, headache, cold hands and feet, jaw clenching, tremor and heavy sweating. Anxiety and a sense of dread are common and are not only psychological here. Warning of something worse: pain spreading to the arm or jaw, fainting, one-sided weakness, slurred speech, or a tearing pain in the back.',
            ),
        worse: () =>
            tr(
                'Risk rises with the dose of each and with every redose, because the effects overlap while the drugs clear. Hours of dancing or exertion, heat, and too little water or rest all add to it. Alcohol combines with cocaine to form cocaethylene, which is more cardiotoxic than cocaine alone. Existing high blood pressure, a heart rhythm problem, a structural heart condition or a family history of sudden cardiac death raise the baseline considerably, as do caffeine on top and lack of sleep.',
            ),
        watch: () =>
            tr(
                'Chest pain or tightness, a pulse that stays very fast or feels irregular at rest, breathlessness, fainting, one-sided weakness or trouble speaking all mean emergency help, and the clinicians need to know a stimulant is involved because the treatment differs. Short of that: stop, get somewhere cool and quiet, sit down, sip water, and do not take more to steady yourself.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'overheat',
        title: () => tr('Hyperthermia and hyponatraemia'),
        why: () =>
            tr(
                'Serotonergic and sympathomimetic drugs raise the body\'s heat production and blunt its ability to lose heat, while exertion in a warm room adds more. Temperature can therefore climb well above what the setting alone would cause. Fluid loss through sweating runs alongside it, and the same drugs promote release of antidiuretic hormone, so water drunk to keep up is retained rather than passed. Drinking a lot of plain water on top of that dilutes the blood\'s sodium, and hyponatraemia causes the brain to swell. Both ends of this, overheating and dilution, have caused deaths.',
            ),
        signs: () =>
            tr(
                'Overheating: skin hot and either soaked or oddly dry, a very fast pulse, headache, cramps, nausea, exhaustion, confusion, and in severe cases collapse, seizure and dark urine from muscle breakdown. Dilution: headache, nausea and vomiting, puffiness, drowsiness and confusion that worsen despite drinking, then seizures. The two look similar at the start and both need help.',
            ),
        worse: () =>
            tr(
                'Long sessions, dancing, crowded warm rooms and no breaks; redosing, which extends the whole process; stacking another stimulant or serotonergic drug; and either drinking nothing or drinking large volumes of plain water quickly. Risk of dilution is higher in smaller and younger people. Alcohol adds to fluid loss, and some prescribed medicines, diuretics and SSRIs among them, push the balance the same way.',
            ),
        watch: () =>
            tr(
                'A temperature that keeps rising, confusion, vomiting, a headache that worsens, cramps that spread, or dark urine: stop, get somewhere cool, and get help. Sip water steadily rather than in large amounts, and include something salty or an electrolyte drink. Confusion or a seizure after drinking a lot of water is an emergency and the clinicians should be told how much was drunk.',
            ),
        sources: ['PsychonautWiki', 'TripSit'],
    },
    {
        id: 'masking',
        title: () => tr('Masking effect'),
        why: () =>
            tr(
                'A stimulant raises alertness and breathing rate and so hides how much a depressant is doing: the usual cues of being too far gone, drowsiness and clumsiness, are suppressed, and a larger amount of the depressant is taken than would otherwise feel tolerable. The two then clear at different rates. When the stimulant fades, often the shorter-acting of the pair, the depressant is left acting alone on a body that has taken more of it than it can handle, and respiratory depression can set in abruptly. The same masking runs the other way with alcohol: the sedation the body uses to gauge drunkenness is reduced, so more is drunk.',
            ),
        signs: () =>
            tr(
                'Feeling less affected than the amount taken should cause, which is the warning sign itself. Then, as the stimulant wears off, sudden heavy sedation, nodding, snoring breathing, and difficulty staying awake. With alcohol: coordination and judgement are impaired although drunkenness is not felt, which is how driving and other serious decisions get made.',
            ),
        worse: () =>
            tr(
                'A short-acting stimulant against a long-acting depressant is the worst arrangement of this. Redosing the depressant while the stimulant is still working builds a total that only becomes apparent later. Being alone when the stimulant fades, or falling asleep then, removes anyone who might notice. Caffeine or energy drinks produce the same false reading with alcohol.',
            ),
        watch: () =>
            tr(
                'Treat feeling fine as unreliable here, and count what has actually been taken rather than what is felt. Someone should stay awake and nearby through the hours after the stimulant fades. Heavy sedation, snoring breathing or being hard to rouse means the recovery position and emergency services. After drinking alongside a stimulant, do not drive, however sober it feels.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'lithium-psychedelic',
        title: () => tr('Lithium-associated seizure and psychosis'),
        why: () =>
            tr(
                'Lithium alters neuronal excitability and intracellular signalling, and in combination with a classic psychedelic or a related serotonergic drug it has been associated with seizures and prolonged psychotic reactions. The mechanism is not fully established, but the association is drawn from a large body of reports, including an analysis of online experience reports which found seizures with psychedelics taken alongside lithium but not alongside lamotrigine, and published case reports of new-onset seizure. Lithium can also contribute to serotonin syndrome with other serotonergic drugs.',
            ),
        signs: () =>
            tr(
                'Seizure, sometimes early in the experience and without any warning; or a reaction far more intense and frightening than the dose would explain, with confusion, paranoia and loss of contact with reality that persists for days or longer after the drug should have cleared. Signs of lithium toxicity itself overlap: coarse tremor, vomiting, diarrhoea, unsteadiness, slurred speech and drowsiness.',
            ),
        worse: () =>
            tr(
                'Lithium is taken daily, so the interaction is present whenever the other drug is, including at low doses of it. Dehydration, illness, a low-salt diet, diuretics and anti-inflammatory painkillers all raise lithium levels in the blood and with them the risk. Being alone is especially dangerous given the possibility of an unwitnessed seizure. Stopping lithium to avoid the interaction brings its own serious risk of relapse and is a decision for the prescriber.',
            ),
        watch: () =>
            tr(
                'Any seizure, or confusion and paranoia that do not resolve as the drug wears off, needs medical help, and lithium should be named because levels can be measured. Coarse tremor with vomiting or unsteadiness suggests lithium toxicity and needs assessment. Do not stop or alter prescribed lithium without the prescriber.',
            ),
        sources: ['TripSit', 'Erowid', 'Nayak et al. 2021'],
    },
    {
        id: 'psychedelic-stimulant',
        title: () => tr('Anxiety and cardiovascular load'),
        why: () =>
            tr(
                'The risk here is psychological first. A stimulant narrows attention and raises baseline anxiety through noradrenaline and dopamine, while a psychedelic amplifies whatever is salient through 5-HT2A agonism. Combined, an anxious thought is both magnified and held onto, which is what a thought loop is, and the experience becomes harder to steer. Paranoia and panic are commoner than with either alone, and in people predisposed to psychosis both mechanisms push the same way. Physically, both raise heart rate, blood pressure and temperature, and the long duration of a psychedelic means hours of that and of sleeplessness.',
            ),
        signs: () =>
            tr(
                'A racing pulse, restlessness, jaw clenching and sweating; anxiety that builds rather than passes, a conviction of dying or losing one\'s mind, and suspicion of the people present; circular thinking that cannot be interrupted. In warm or crowded settings, rising temperature and dehydration as well.',
            ),
        worse: () =>
            tr(
                'A higher stimulant dose, and redosing, which extends the whole thing; too little sleep beforehand; an unfamiliar, loud or crowded setting; nobody sober present; existing anxiety, or a personal or family history of bipolar disorder or psychosis, where a lasting episode can be triggered. Caffeine on top counts here too.',
            ),
        watch: () =>
            tr(
                'Move somewhere quiet and cool, with someone trusted, and let it pass without redosing; sip water. Chest pain, a pulse that stays very fast or irregular, a high temperature, or panic that cannot be settled needs emergency help. Paranoia or confusion still present a day later should be assessed by a clinician.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'vasoconstriction',
        title: () => tr('Severe vasoconstriction'),
        why: () =>
            tr(
                'Both substances narrow blood vessels, one through sympathetic noradrenaline release and the other through direct agonism at 5-HT2A receptors on vascular smooth muscle, which the NBOMes and some substituted phenethylamines do strongly. Narrowing from two directions at once can cut blood supply to the limbs, the gut or the heart muscle far enough to damage tissue, and it drives blood pressure up at the same time. Cases of severe vasospasm, ischaemic injury and infarction are reported from these combinations.',
            ),
        signs: () =>
            tr(
                'Fingers and toes that go white, mottled or blue and feel cold, numb or painfully tight; cramping leg pain on walking; severe abdominal pain out of proportion to nausea; chest pain. Blood pressure is high and the pulse fast. Tissue that stays pale and cold and then becomes painful or loses feeling is an emergency.',
            ),
        worse: () =>
            tr(
                'Dose and redosing, since the vasoconstriction outlasts much of the subjective effect; cold surroundings, which narrow vessels further; dehydration; smoking; and anything else sympathomimetic, caffeine included. Existing peripheral vascular disease, Raynaud\'s phenomenon or a prior clot raise the baseline risk, and so does ergot-type medication for migraine.',
            ),
        watch: () =>
            tr(
                'Keep warm, stop redosing, and get help for fingers or toes that stay pale, cold or numb, for severe abdominal or chest pain, or for leg pain that will not ease. Tissue starved of blood for hours can be lost, so this is assessed urgently rather than waited out.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'anticholinergic',
        title: () => tr('Anticholinergic toxicity and delirium'),
        why: () =>
            tr(
                'Both substances block muscarinic acetylcholine receptors, and the effects add. Peripherally that means sweating cannot cool the body, the heart speeds up, the gut slows and the bladder does not empty; centrally it produces true delirium, which is different from intoxication in that the person is confused about where they are and may not recognise people, with hallucinations they cannot tell from reality. Because sweating is lost, body temperature can rise dangerously in a warm room. Older people and anyone on several prescribed anticholinergic medicines are much more susceptible.',
            ),
        signs: () =>
            tr(
                'Dry mouth, blurred near vision, dilated pupils, flushed hot dry skin, a fast pulse, retention of urine, and constipation; then restlessness, muddled speech, picking at things that are not there, hallucinations taken for real, agitation and loss of memory for the episode. Severe cases bring high temperature, seizures and abnormal heart rhythms.',
            ),
        worse: () =>
            tr(
                'Dose and stacking: several medicines each with a mild effect add up to a large one. Heat and exertion, with sweating already blocked, make hyperthermia likely. Alcohol or a sedative on top adds confusion and the risk of falls. Age, dementia, prostate enlargement and glaucoma all raise the stakes, and in delirium people act on what they believe is happening, which is a hazard in itself.',
            ),
        watch: () =>
            tr(
                'Hot dry skin with confusion, a temperature that is rising, inability to pass urine, or hallucinations acted upon all need medical help, and the clinicians should be told everything taken. Keep the person cool, in a quiet room, with someone present who can prevent injury. Do not leave them alone to come round.',
            ),
        sources: ['PsychonautWiki', 'TripSit'],
    },
    {
        id: 'qt',
        title: () => tr('QT prolongation and arrhythmia'),
        why: () =>
            tr(
                'Both substances delay the heart\'s repolarisation by blocking potassium channels, which lengthens the QT interval on the electrocardiogram. The effect is additive, and one drug can also raise the other\'s blood level by inhibiting the liver enzyme that clears it, lengthening it further. A sufficiently long QT allows torsade de pointes, a chaotic ventricular rhythm that causes fainting and can become cardiac arrest. Low potassium or magnesium makes it considerably more likely.',
            ),
        signs: () =>
            tr(
                'Often nothing at all until the rhythm itself: palpitations, a fluttering chest, light-headedness, and fainting without warning, typically on exertion or fright. Torsade may stop by itself after a faint or may progress to cardiac arrest, so a faint in this setting is taken seriously.',
            ),
        worse: () =>
            tr(
                'Each additional QT-prolonging drug, including several common antiemetics, antipsychotics, methadone and some antibiotics; low potassium or magnesium from vomiting, diarrhoea, diuretics or a long session without food; bradycardia; and anything that raises blood levels of either drug, grapefruit juice and enzyme-inhibiting medicines among them. Congenital long QT syndrome, often showing as unexplained fainting or sudden death in the family, raises the risk markedly.',
            ),
        watch: () =>
            tr(
                'Fainting, near-fainting, or palpitations with light-headedness need urgent assessment and an electrocardiogram, and the clinicians need the full list of what was taken. Replacing fluid and salts lost to vomiting matters here, and anyone with a family history of sudden death or unexplained fainting should raise it with a prescriber before combining such drugs.',
            ),
        sources: ['Product labelling', 'PsychonautWiki'],
    },
    {
        id: 'psychedelic-dissociative',
        title: () => tr('Unpredictable potentiation'),
        why: () =>
            tr(
                'The two act on different systems, 5-HT2A agonism on one side and NMDA receptor antagonism or cannabinoid receptor agonism on the other, and together they produce something stronger and less recognisable than the sum of the parts. Dose-response becomes unreliable: an amount that would be moderate alone can be overwhelming in combination. The practical risk is loss of the ability to tell what is happening, which brings confusion, panic, and physical danger from moving around or acting on what is perceived. With cannabis this potentiation is well described and is a common cause of a trip turning frightening.',
            ),
        signs: () =>
            tr(
                'Effects far beyond what the dose suggests; confusion about place and time, inability to follow a conversation, losing track of having taken anything; panic, dread, or a conviction of dying; vomiting; and poor coordination with a real risk of falls, wandering or injury.',
            ),
        worse: () =>
            tr(
                'Taking the second substance on top because the first feels weak, or redosing while it is still rising, since onset times differ. Being alone or without anyone sober; an unfamiliar or unsafe setting; standing, moving around or being near water, roads or heights. Anxiety beforehand, or a history of psychosis, raises the chance of a lasting bad outcome.',
            ),
        watch: () =>
            tr(
                'Someone should be present and sober. Sit or lie down somewhere quiet and dim, do not add anything further, and wait it out; with vomiting, lie on the side. Injury, a seizure, loss of consciousness, a very fast pulse, or panic that will not settle needs emergency help, and confusion lasting into the following days should be assessed.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'vasodilator',
        title: () => tr('Severe hypotension'),
        why: () =>
            tr(
                'Nitrates donate nitric oxide, and a PDE5 inhibitor prevents the breakdown of the cyclic GMP that nitric oxide produces. Together the signal is both amplified and prolonged, so blood vessels dilate profoundly and blood pressure can fall to a level that does not perfuse the brain or the heart. This is the reason the two are contraindicated together on every product label, and deaths are documented. Alpha-blockers and alcohol push in the same direction, more mildly.',
            ),
        signs: () =>
            tr(
                'Light-headedness, visual greying, roaring in the ears and sweating, then fainting, often within minutes and typically on standing. A thready fast pulse, pallor and nausea accompany it. Where coronary or cerebral perfusion fails, chest pain, confusion, stroke or cardiac arrest can follow.',
            ),
        worse: () =>
            tr(
                'Standing or exertion when the pressure is already low; dehydration; alcohol; any other blood pressure medicine, and particularly an alpha-blocker; a long-acting PDE5 inhibitor, whose effect lasts a day or more and so covers a nitrate taken much later. Existing heart disease, where the nitrate was prescribed for angina, makes a fall in pressure more dangerous rather than less.',
            ),
        watch: () =>
            tr(
                'Lie down flat with the legs raised at the first light-headedness and call for help if it does not lift quickly, or if there is chest pain, confusion or fainting; say that both were taken, because treatment is specific and further nitrate must be avoided. Chest pain here must not be treated with another nitrate dose.',
            ),
        sources: ['Product labelling', 'PsychonautWiki'],
    },
    {
        id: 'antabuse',
        title: () => tr('Disulfiram–alcohol reaction'),
        why: () =>
            tr(
                'Alcohol is broken down first to acetaldehyde and then, by aldehyde dehydrogenase, to acetate. Disulfiram and related compounds block that second enzyme, so acetaldehyde accumulates to many times its usual level. Acetaldehyde itself causes the reaction: intense flushing, a pounding heart, vomiting and a fall in blood pressure. The reaction is the intended deterrent effect of the medicine, but it is not trivial, and severe cases have caused cardiovascular collapse, arrhythmia and death.',
            ),
        signs: () =>
            tr(
                'Within minutes: flushing of the face and chest, throbbing head and neck, a pounding fast pulse, breathlessness, nausea and heavy vomiting, sweating, chest pain, and a drop in blood pressure with light-headedness. Severe reactions bring confusion, collapse, irregular heart rhythm and seizures.',
            ),
        worse: () =>
            tr(
                'The more alcohol, the more severe, and even small hidden amounts in food, mouthwash or medicines can set it off. Disulfiram\'s effect persists for up to about two weeks after the last tablet. Existing heart disease, low blood pressure or dehydration make the cardiovascular part more dangerous, and vomiting adds to that.',
            ),
        watch: () =>
            tr(
                'Lie down, stop drinking, and get help for chest pain, fainting, confusion, persistent vomiting or an irregular pulse, naming the medicine. Treatment is supportive, with fluids, so medical assessment is the thing that helps rather than waiting it out alone.',
            ),
        sources: ['Product labelling'],
    },
    {
        id: 'bleeding',
        title: () => tr('Increased bleeding risk'),
        why: () =>
            tr(
                'Both substances interfere with clotting, by different routes: anti-inflammatory painkillers block platelet aggregation and erode the stomach lining, SSRIs deplete the serotonin platelets use to clump, and anticoagulants slow the clotting cascade itself. Combining two of these multiplies rather than adds the risk, and the best documented consequence is bleeding from the upper gastrointestinal tract, which can be heavy and is sometimes the first sign of any problem. Alcohol adds to both the platelet effect and the damage to the stomach lining.',
            ),
        signs: () =>
            tr(
                'Bruising from little or nothing, nosebleeds or gum bleeding that is slow to stop, heavier periods, and cuts that keep bleeding. From the gut: black tarry stools, vomit that looks like coffee grounds or contains blood, and indigestion or burning pain. Significant blood loss shows as breathlessness, light-headedness, pallor and a fast pulse.',
            ),
        worse: () =>
            tr(
                'Taking the painkiller regularly rather than occasionally, and taking it without food; alcohol; adding a third drug that affects clotting; steroids; and age, a past ulcer or infection with Helicobacter pylori. Low-dose aspirin taken for the heart is a deliberate exception prescribed with the risk in mind, which is not the same as adding a painkiller on top.',
            ),
        watch: () =>
            tr(
                'Black stools, blood in vomit, bleeding that will not stop, or light-headedness with breathlessness means urgent medical help. Persistent indigestion on this combination should be raised with a pharmacist or prescriber rather than treated with more painkiller, and a stomach-protecting medicine is often the answer where both are needed.',
            ),
        sources: ['Product labelling', 'PsychonautWiki'],
    },
    {
        id: 'liver',
        title: () => tr('Additive hepatotoxicity'),
        why: () =>
            tr(
                'Both substances are processed by the liver and both can injure it, by different mechanisms: paracetamol forms a toxic metabolite that is normally neutralised by glutathione, alcohol depletes glutathione while inducing the enzyme that makes that metabolite, and several other drugs cause direct hepatocellular injury. The result is that each lowers the threshold at which the other does harm, so injury can occur at amounts that would ordinarily be tolerated. Liver injury is usually silent until it is advanced, which is what makes the combination worth taking seriously.',
            ),
        signs: () =>
            tr(
                'Early on, nothing, or only nausea, loss of appetite and vague tiredness; pain under the right ribs. Later, yellowing of the eyes and skin, dark urine, pale stools, itching, easy bruising, swelling of the abdomen or legs, and confusion. By the time jaundice appears, injury is established.',
            ),
        worse: () =>
            tr(
                'Repeated or daily use rather than a single occasion; regular alcohol, which both primes and depletes the liver\'s defences; fasting or little food, which lowers glutathione; several paracetamol-containing products taken together without noticing, including cold and flu remedies; and existing hepatitis, fatty liver or cirrhosis.',
            ),
        watch: () =>
            tr(
                'Yellow eyes, dark urine, persistent vomiting, pain under the right ribs or unusual confusion needs medical assessment, and blood tests are how this is judged. Paracetamol overdose is treatable when caught early and much less so later, so suspected excess is assessed the same day rather than waited on.',
            ),
        sources: ['Product labelling', 'PsychonautWiki'],
    },
    {
        id: 'dissociative-stimulant',
        title: () => tr('Hypermanic state and masked intoxication'),
        why: () =>
            tr(
                'A dissociative blocks NMDA receptors, which loosens the sense of the body and of time and raises blood pressure a little on its own; a stimulant drives noradrenaline and dopamine. Together they produce an activated, grandiose and poorly self-aware state that reports describe as hypermanic: judgement is impaired while energy and confidence are high, which is the combination behind most of the injuries here. The stimulant also hides how far the dissociative has gone, so more is taken than intended, and when it fades the dissociation is left unopposed. Heart rate and blood pressure rise from both.',
            ),
        signs: () =>
            tr(
                'Pressured speech and racing thoughts, grandiosity, agitation, and little insight into being intoxicated; poor coordination that is not felt as such; a fast pulse and raised blood pressure; nausea and vomiting. Later, as the stimulant fades, abrupt heavy dissociation, confusion or unresponsiveness.',
            ),
        worse: () =>
            tr(
                'Redosing either, especially the dissociative while the stimulant masks it; sleep deprivation, which drives the hypermanic state hard; going out, driving or being near roads and water while coordination is impaired; bipolar disorder or a history of psychosis, where this state can persist. A third depressant adds the airway risk on top.',
            ),
        watch: () =>
            tr(
                'Someone sober should be present, and the person should not drive, swim or go out alone. Chest pain, a pulse that stays very fast or irregular, vomiting while drowsy, or an inability to be roused needs emergency help; place them on their side. Agitation or grandiosity lasting into the next days should be assessed by a clinician.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'cannabis-stimulant',
        title: () => tr('Cannabis-associated anxiety and cardiac load'),
        why: () =>
            tr(
                'THC acts at CB1 receptors and raises heart rate by ten to thirty beats a minute on its own, while lowering blood pressure on standing; a stimulant raises both heart rate and blood pressure through noradrenaline. The cardiac work of the two is additive, and cases of arrhythmia and infarction after cannabis with a stimulant are reported. Psychologically each raises anxiety at higher doses, and cannabis amplifies whatever is already present, so the anxious, suspicious state a stimulant produces is magnified and held onto. Cannabis is also the commonest reason an otherwise manageable experience becomes frightening.',
            ),
        signs: () =>
            tr(
                'A racing or pounding pulse, chest tightness, breathlessness; light-headedness on standing; anxiety building into panic, a sense of dread or of dying, suspicion of the people present, and circular thinking; nausea and sweating. Occasionally frank paranoia or transient psychotic symptoms.',
            ),
        worse: () =>
            tr(
                'A high THC dose, concentrates, or edibles whose delayed onset invites more; redosing the stimulant; lack of sleep; standing or dancing; a warm crowded setting; anxiety beforehand, and a personal or family history of psychosis or bipolar disorder. Existing heart disease matters here: the heart rate rise is real, not subjective.',
            ),
        watch: () =>
            tr(
                'Sit or lie down somewhere quiet and cool, with someone trusted, sip water, and take nothing more. Chest pain, a pulse that stays very fast or irregular, fainting or breathlessness needs emergency help. Panic that will not settle, or paranoia still present days later, should be seen by a clinician.',
            ),
        sources: ['TripSit', 'PsychonautWiki'],
    },
    {
        id: 'lithium-levels',
        title: () => tr('Altered lithium levels'),
        why: () =>
            tr(
                'Lithium is not metabolised; it is cleared by the kidneys, and anything that changes how much sodium and water the kidneys handle changes lithium with it. The therapeutic range is narrow, so a modest shift becomes a clinical one. Dehydration, a low-salt diet, diuretics, anti-inflammatory painkillers and vomiting all raise the level towards toxicity; caffeine does the opposite, increasing clearance, so a regular intake that then stops abruptly can push the level up. Lithium can also contribute to serotonin syndrome alongside other serotonergic drugs, and raises seizure risk with drugs that lower the threshold.',
            ),
        signs: () =>
            tr(
                'Rising levels show as coarse trembling of the hands, nausea, vomiting and diarrhoea, unsteadiness, slurred speech, muscle twitching, drowsiness and confusion; severe toxicity brings seizures, kidney injury and lasting neurological harm. Falling levels show as the return of the illness lithium was prescribed for, which may not be recognised as a drug interaction at all.',
            ),
        worse: () =>
            tr(
                'Long sessions without food or water, hours of sweating, vomiting or diarrhoea; a day of anti-inflammatory painkillers; starting or stopping a diuretic; abrupt changes in caffeine intake in either direction; hot weather; and existing kidney impairment or older age. Missing doses, or stopping lithium to avoid an interaction, carries its own serious risk and belongs to the prescriber.',
            ),
        watch: () =>
            tr(
                'Coarse tremor with vomiting, diarrhoea, unsteadiness or confusion suggests toxicity and needs assessment the same day, because the level can be measured. Keep fluid and salt intake steady, keep caffeine steady rather than cycling it, and ask a pharmacist before taking anti-inflammatory painkillers. Do not alter prescribed lithium without the prescriber.',
            ),
        sources: ['Product labelling', 'TripSit'],
    },
    {
        id: 'falls',
        title: () => tr('Sedation, dizziness and falls'),
        why: () =>
            tr(
                'Both substances dull the central nervous system, whether by sedation, by lowering blood pressure on standing, or by impairing balance and judgement, and the effects add. Reaction time lengthens, attention narrows and the body\'s corrections for a stumble arrive late. The consequences are mostly mechanical: falls, which cause fractures and head injuries, and driving or operating machinery while more impaired than it feels. Impairment is also poorly judged from inside, which is the part that makes it dangerous.',
            ),
        signs: () =>
            tr(
                'Drowsiness, heavy limbs, slowed thinking, slurred speech, unsteadiness, blurred vision, and light-headedness on standing up. Afterwards, patchy memory of the hours involved. Falls, bumping into things and dropping things are the practical signs that it has gone too far.',
            ),
        worse: () =>
            tr(
                'The first days of either drug, or a dose increase, before the body adjusts; standing up quickly; alcohol; the hours of the night, stairs, bathrooms and unfamiliar places; age, and anything else sedating. Taking both at once rather than spacing them concentrates the peak.',
            ),
        watch: () =>
            tr(
                'Do not drive or cycle while this is in effect. Get up slowly, sit on the edge of the bed first, and keep a light on at night. A fall with a head injury, any loss of consciousness, or inability to be roused needs medical help; persistent daytime drowsiness is worth raising with a prescriber, since a dose or timing can often be changed.',
            ),
        sources: ['Product labelling', 'PsychonautWiki'],
    },
];

/** The mechanism that explains a pair, or none where no rule fits. The
 *  order above is the order they are tried: the most serious first. */
export function mechanismFor(a: IndexEntry, b: IndexEntry, verdict: Verdict): Mechanism | undefined {
    if (RANK[verdict] < RANK.Caution || verdict === 'Unknown') return undefined;
    const x = traitsOf(a);
    const y = traitsOf(b);
    const rule = MATCH.find(m => m.when(x, y));
    return rule ? BY_ID[rule.id] : undefined;
}

const BY_ID: Record<string, Mechanism> = Object.fromEntries(M.map(m => [m.id, m]));

/** Which mechanism a pair of trait sets runs into, most serious first.
 *  Either way round, so the rules are written once. */
const MATCH: { id: string; when: (x: Set<Trait>, y: Set<Trait>) => boolean }[] = (() => {
    const both = (t: Trait) => (x: Set<Trait>, y: Set<Trait>) => x.has(t) && y.has(t);
    const pair = (p: Trait, q: Trait) => (x: Set<Trait>, y: Set<Trait>) => (x.has(p) && y.has(q)) || (y.has(p) && x.has(q));
    const either = (p: Trait, qs: Trait[]) => (x: Set<Trait>, y: Set<Trait>) =>
        (x.has(p) && qs.some(q => y.has(q))) || (y.has(p) && qs.some(q => x.has(q)));
    const foggy = (t: Set<Trait>) => t.has('sedating') || t.has('dizzy') || t.has('lowbp') || t.has('anticholinergic');
    return [
        // Lithium under two names is too much lithium, before anything else.
        { id: 'lithium-levels', when: both('lithium') },
        // The pairs that kill quickest, and the ones a label forbids outright.
        { id: 'vasodilator', when: (x, y) => pair('nitrate', 'pde5')(x, y) || pair('alpha1', 'pde5')(x, y) },
        { id: 'maoi-pressor', when: either('maoi', ['stimulant', 'dopamine', 'adrenergic']) },
        { id: 'lithium-psychedelic', when: either('lithium', ['psychedelic', 'dissociative']) },
        { id: 'serotonin', when: (x, y) => both('serotonin')(x, y) || either('maoi', ['serotonin'])(x, y) || both('maoi')(x, y) || either('lithium', ['serotonin'])(x, y) },
        { id: 'respiratory', when: both('breathing') },
        { id: 'airway', when: (x, y) => either('dissociative', ['breathing', 'sedating', 'ethanol'])(x, y) || both('dissociative')(x, y) },
        { id: 'antabuse', when: pair('antabuse', 'ethanol') },
        // Both drive the same organ harder than it can take.
        { id: 'seizure', when: both('seizure') },
        { id: 'masking', when: (x, y) => either('breathing', ['stimulant', 'adrenergic', 'caffeine'])(x, y) || either('sedating', ['stimulant', 'adrenergic', 'caffeine'])(x, y) || pair('ethanol', 'stimulant')(x, y) || pair('ethanol', 'caffeine')(x, y) },
        { id: 'dissociative-stimulant', when: either('dissociative', ['stimulant', 'adrenergic', 'caffeine']) },
        { id: 'qt', when: both('qt') },
        { id: 'overheat', when: (x, y) => either('overheat', ['diuretic', 'serotonin', 'anticholinergic', 'lactic'])(x, y) || both('overheat')(x, y) },
        { id: 'cardio-stimulant', when: (x, y) => both('stimulant')(x, y) || both('caffeine')(x, y) || pair('stimulant', 'caffeine')(x, y) || pair('stimulant', 'adrenergic')(x, y) },
        // Vasoconstriction is the warning TripSit gives where a psychedelic
        // that narrows blood vessels itself (the 2C-T-x compounds, the
        // NBOMes) meets a stimulant, not for two ordinary stimulants.
        { id: 'vasoconstriction', when: (x, y) => both('adrenergic')(x, y) && (x.has('psychedelic') || y.has('psychedelic')) },
        { id: 'anticholinergic', when: both('anticholinergic') },
        { id: 'bleeding', when: (x, y) => both('bleeding')(x, y) || pair('bleeding', 'nsaid')(x, y) },
        { id: 'liver', when: both('liver') },
        // Then the head: a trip made stronger, stranger or more anxious.
        { id: 'psychedelic-stimulant', when: either('psychedelic', ['stimulant', 'adrenergic', 'caffeine']) },
        { id: 'cannabis-stimulant', when: either('cannabinoid', ['stimulant', 'adrenergic', 'caffeine']) },
        { id: 'psychedelic-dissociative', when: (x, y) => either('psychedelic', ['dissociative', 'cannabinoid'])(x, y) || both('psychedelic')(x, y) || either('cannabinoid', ['dissociative'])(x, y) },
        { id: 'seizure', when: either('seizure', ['stimulant', 'psychedelic', 'serotonin', 'sedating']) },
        // And last, lithium's own narrow window, and what two quiet
        // medicines do between them.
        { id: 'lithium-levels', when: (x, y) => x.has('lithium') || y.has('lithium') },
        { id: 'falls', when: (x, y) => foggy(x) && foggy(y) },
    ];
})();

export const MECHANISMS = M;
