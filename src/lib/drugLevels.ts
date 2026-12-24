import { currentLang, isZh } from './i18n';

/* Blood levels of psychiatric drugs (therapeutic drug monitoring): the
   drugs a doctor has measured, and what each measurement is read against.

   Every range below is the therapeutic reference range and laboratory alert
   level of the AGNP consensus guidelines (Hiemke C et al., Consensus
   Guidelines for Therapeutic Drug Monitoring in Neuropsychopharmacology:
   Update 2017, Pharmacopsychiatry 2018;51:9–62, doi:10.1055/s-0043-116492),
   copied from its tables as printed. No range here is estimated; a drug the
   guideline gives no range for isn't listed, and can be logged as Other,
   which is drawn without one.

   The reference range is for a trough level at steady state (just before
   the next dose, after at least five half-lives on the same dose), which is
   why each reading may carry when the last dose was. */

export type LevelUnit = 'mmol/L' | 'µg/mL' | 'ng/mL';

export type LevelGroup = 'mood' | 'antipsychotic' | 'antidepressant';

export interface LevelDrug {
    id: string;
    group: LevelGroup;
    /** English, 正體, 简体. */
    name: [string, string, string];
    /** What the laboratory measures, where it is more than the drug itself. */
    measured?: [string, string, string];
    unit: LevelUnit;
    /** Therapeutic reference range. */
    low: number;
    high: number;
    /** Laboratory alert level. */
    alert: number;
    /** The guideline's level of recommendation to use TDM, 1 (strongly
     *  recommended) to 4 (potentially useful). */
    grade: 1 | 2 | 3 | 4;
    /** A narrower range the guideline gives for a particular use. */
    also?: { label: [string, string, string]; low: number; high: number };
    /** Catalogue ids whose doses in the journal count as this drug's, to
     *  find when the last dose before a blood draw was. */
    ids: string[];
}

export const LEVEL_SOURCE = {
    title: 'Hiemke C, et al. Consensus Guidelines for Therapeutic Drug Monitoring in Neuropsychopharmacology: Update 2017. Pharmacopsychiatry 2018;51:9–62',
    short: 'AGNP TDM consensus guidelines, 2017',
    url: 'https://doi.org/10.1055/s-0043-116492',
};

export const LEVEL_DRUGS: LevelDrug[] = [
    // Mood stabilisers and anticonvulsants
    {
        id: 'lithium',
        group: 'mood',
        name: ['Lithium', '鋰鹽', '锂盐'],
        unit: 'mmol/L',
        low: 0.5,
        high: 1.2,
        alert: 1.2,
        grade: 1,
        also: { label: ['Long-term treatment', '長期治療', '长期治疗'], low: 0.5, high: 0.8 },
        ids: ['lithium', 'lithium-carbonate'],
    },
    { id: 'valproic-acid', group: 'mood', name: ['Valproic acid', '丙戊酸', '丙戊酸'], unit: 'µg/mL', low: 50, high: 100, alert: 120, grade: 1, ids: ['valproic-acid', 'valpromide'] },
    { id: 'carbamazepine', group: 'mood', name: ['Carbamazepine', '卡馬西平', '卡马西平'], unit: 'µg/mL', low: 4, high: 10, alert: 20, grade: 1, ids: ['carbamazepin'] },
    {
        id: 'lamotrigine',
        group: 'mood',
        name: ['Lamotrigine', '拉莫三嗪', '拉莫三嗪'],
        unit: 'µg/mL',
        low: 1,
        high: 6,
        alert: 20,
        grade: 2,
        also: { label: ['As an anticonvulsant', '用於抗癲癇', '用于抗癫痫'], low: 3, high: 15 },
        ids: ['lamotrigine'],
    },
    {
        id: 'oxcarbazepine',
        group: 'mood',
        name: ['Oxcarbazepine', '奧卡西平', '奥卡西平'],
        measured: ['10-Hydroxycarbazepine', '10-羥基卡馬西平', '10-羟基卡马西平'],
        unit: 'µg/mL',
        low: 10,
        high: 35,
        alert: 40,
        grade: 2,
        ids: ['oxcarbazepine', 'licarbazepine'],
    },
    { id: 'topiramate', group: 'mood', name: ['Topiramate', '托吡酯', '托吡酯'], unit: 'µg/mL', low: 2, high: 10, alert: 16, grade: 3, ids: ['topiramate'] },
    { id: 'pregabalin', group: 'mood', name: ['Pregabalin', '普瑞巴林', '普瑞巴林'], unit: 'µg/mL', low: 2, high: 5, alert: 10, grade: 3, ids: ['pregabalin'] },
    { id: 'gabapentin', group: 'mood', name: ['Gabapentin', '加巴噴丁', '加巴喷丁'], unit: 'µg/mL', low: 2, high: 20, alert: 25, grade: 3, ids: ['gabapentin', 'gabapentin-enacarbil'] },

    // Antipsychotics
    { id: 'clozapine', group: 'antipsychotic', name: ['Clozapine', '氯氮平', '氯氮平'], unit: 'ng/mL', low: 350, high: 600, alert: 1000, grade: 1, ids: ['clozapine'] },
    { id: 'olanzapine', group: 'antipsychotic', name: ['Olanzapine', '奧氮平', '奥氮平'], unit: 'ng/mL', low: 20, high: 80, alert: 100, grade: 1, ids: ['olanzapine'] },
    { id: 'quetiapine', group: 'antipsychotic', name: ['Quetiapine', '喹硫平', '喹硫平'], unit: 'ng/mL', low: 100, high: 500, alert: 1000, grade: 2, ids: ['quetiapine'] },
    {
        id: 'risperidone',
        group: 'antipsychotic',
        name: ['Risperidone', '利培酮', '利培酮'],
        measured: ['Risperidone + 9-hydroxyrisperidone', '利培酮＋9-羥基利培酮', '利培酮＋9-羟基利培酮'],
        unit: 'ng/mL',
        low: 20,
        high: 60,
        alert: 120,
        grade: 2,
        ids: ['risperidone'],
    },
    { id: 'paliperidone', group: 'antipsychotic', name: ['Paliperidone', '帕利哌酮', '帕利哌酮'], unit: 'ng/mL', low: 20, high: 60, alert: 120, grade: 2, ids: ['paliperidone-palmitate'] },
    {
        id: 'aripiprazole',
        group: 'antipsychotic',
        name: ['Aripiprazole', '阿立哌唑', '阿立哌唑'],
        unit: 'ng/mL',
        low: 100,
        high: 350,
        alert: 1000,
        grade: 2,
        also: { label: ['With dehydroaripiprazole', '含脫氫阿立哌唑', '含脱氢阿立哌唑'], low: 150, high: 500 },
        ids: ['aripiprazole', 'aripiprazole-lauroxil'],
    },
    { id: 'amisulpride', group: 'antipsychotic', name: ['Amisulpride', '氨磺必利', '氨磺必利'], unit: 'ng/mL', low: 100, high: 320, alert: 640, grade: 1, ids: ['amisulpride'] },
    { id: 'haloperidol', group: 'antipsychotic', name: ['Haloperidol', '氟哌啶醇', '氟哌啶醇'], unit: 'ng/mL', low: 1, high: 10, alert: 15, grade: 1, ids: ['haloperidol', 'haloperidol-decanoate'] },
    { id: 'ziprasidone', group: 'antipsychotic', name: ['Ziprasidone', '齊拉西酮', '齐拉西酮'], unit: 'ng/mL', low: 50, high: 200, alert: 400, grade: 2, ids: ['ziprasidone'] },
    { id: 'lurasidone', group: 'antipsychotic', name: ['Lurasidone', '魯拉西酮', '鲁拉西酮'], unit: 'ng/mL', low: 15, high: 40, alert: 120, grade: 3, ids: ['lurasidone'] },
    { id: 'chlorpromazine', group: 'antipsychotic', name: ['Chlorpromazine', '氯丙嗪', '氯丙嗪'], unit: 'ng/mL', low: 30, high: 300, alert: 600, grade: 2, ids: ['chlorpromazine'] },
    { id: 'perphenazine', group: 'antipsychotic', name: ['Perphenazine', '奮乃靜', '奋乃静'], unit: 'ng/mL', low: 0.6, high: 2.4, alert: 5, grade: 1, ids: ['perphenazine', 'perphenazine-enantate'] },
    { id: 'sulpiride', group: 'antipsychotic', name: ['Sulpiride', '舒必利', '舒必利'], unit: 'ng/mL', low: 200, high: 1000, alert: 1000, grade: 2, ids: ['sulpiride', 'levosulpiride'] },

    // Antidepressants
    { id: 'sertraline', group: 'antidepressant', name: ['Sertraline', '舍曲林', '舍曲林'], unit: 'ng/mL', low: 10, high: 150, alert: 300, grade: 2, ids: ['sertraline'] },
    { id: 'escitalopram', group: 'antidepressant', name: ['Escitalopram', '艾司西酞普蘭', '艾司西酞普兰'], unit: 'ng/mL', low: 15, high: 80, alert: 160, grade: 2, ids: ['escitalopram'] },
    { id: 'citalopram', group: 'antidepressant', name: ['Citalopram', '西酞普蘭', '西酞普兰'], unit: 'ng/mL', low: 50, high: 110, alert: 220, grade: 1, ids: ['citalopram'] },
    {
        id: 'fluoxetine',
        group: 'antidepressant',
        name: ['Fluoxetine', '氟西汀', '氟西汀'],
        measured: ['Fluoxetine + norfluoxetine', '氟西汀＋去甲氟西汀', '氟西汀＋去甲氟西汀'],
        unit: 'ng/mL',
        low: 120,
        high: 500,
        alert: 1000,
        grade: 3,
        ids: ['fluoxetine'],
    },
    { id: 'paroxetine', group: 'antidepressant', name: ['Paroxetine', '帕羅西汀', '帕罗西汀'], unit: 'ng/mL', low: 20, high: 65, alert: 120, grade: 3, ids: ['paroxetine'] },
    { id: 'fluvoxamine', group: 'antidepressant', name: ['Fluvoxamine', '氟伏沙明', '氟伏沙明'], unit: 'ng/mL', low: 60, high: 230, alert: 500, grade: 2, ids: ['fluvoxamine'] },
    {
        id: 'venlafaxine',
        group: 'antidepressant',
        name: ['Venlafaxine', '文拉法辛', '文拉法辛'],
        measured: ['Venlafaxine + O-desmethylvenlafaxine', '文拉法辛＋O-去甲基文拉法辛', '文拉法辛＋O-去甲基文拉法辛'],
        unit: 'ng/mL',
        low: 100,
        high: 400,
        alert: 800,
        grade: 2,
        ids: ['venlafaxine', 'desvenlafaxine'],
    },
    { id: 'duloxetine', group: 'antidepressant', name: ['Duloxetine', '度洛西汀', '度洛西汀'], unit: 'ng/mL', low: 30, high: 120, alert: 240, grade: 2, ids: ['duloxetine'] },
    { id: 'mirtazapine', group: 'antidepressant', name: ['Mirtazapine', '米氮平', '米氮平'], unit: 'ng/mL', low: 30, high: 80, alert: 160, grade: 2, ids: ['mirtazapine'] },
    { id: 'mianserin', group: 'antidepressant', name: ['Mianserin', '米安色林', '米安色林'], unit: 'ng/mL', low: 15, high: 70, alert: 140, grade: 3, ids: ['mianserin'] },
    {
        id: 'bupropion',
        group: 'antidepressant',
        name: ['Bupropion', '安非他酮', '安非他酮'],
        measured: ['Bupropion + hydroxybupropion', '安非他酮＋羥基安非他酮', '安非他酮＋羟基安非他酮'],
        unit: 'ng/mL',
        low: 850,
        high: 1500,
        alert: 2000,
        grade: 2,
        ids: ['bupropion'],
    },
    {
        id: 'amitriptyline',
        group: 'antidepressant',
        name: ['Amitriptyline', '阿米替林', '阿米替林'],
        measured: ['Amitriptyline + nortriptyline', '阿米替林＋去甲替林', '阿米替林＋去甲替林'],
        unit: 'ng/mL',
        low: 80,
        high: 200,
        alert: 300,
        grade: 1,
        ids: ['amitriptyline'],
    },
    {
        id: 'clomipramine',
        group: 'antidepressant',
        name: ['Clomipramine', '氯米帕明', '氯米帕明'],
        measured: ['Clomipramine + N-desmethylclomipramine', '氯米帕明＋N-去甲基氯米帕明', '氯米帕明＋N-去甲基氯米帕明'],
        unit: 'ng/mL',
        low: 230,
        high: 450,
        alert: 450,
        grade: 1,
        ids: ['clomipramine'],
    },
    { id: 'trazodone', group: 'antidepressant', name: ['Trazodone', '曲唑酮', '曲唑酮'], unit: 'ng/mL', low: 700, high: 1000, alert: 1200, grade: 2, ids: ['trazodone'] },
    { id: 'vortioxetine', group: 'antidepressant', name: ['Vortioxetine', '伏硫西汀', '伏硫西汀'], unit: 'ng/mL', low: 10, high: 40, alert: 80, grade: 2, ids: ['vortioxetine'] },
];

export const OTHER_DRUG = 'other';

const BY_ID = new Map(LEVEL_DRUGS.map(d => [d.id, d]));
export const levelDrug = (id: string): LevelDrug | undefined => BY_ID.get(id);

/** One of the three, in the language being read. */
export function said(t: [string, string, string]): string {
    if (!isZh()) return t[0];
    return currentLang() === 'zh-Hans' ? t[2] : t[1];
}

/** One measured blood level. */
export interface LevelEntry {
    id: string;
    /** A LEVEL_DRUGS id, or OTHER_DRUG with `name` and `unit` as typed. */
    drug: string;
    name?: string;
    unit?: string;
    value: number;
    /** When the blood was drawn, ms since 1970. */
    time: number;
    /** When the dose before it was taken, ms; for how long after a dose the
     *  blood was drawn. */
    lastDose?: number;
    note?: string;
    /** When it was logged or last changed, ms; for merging copies. */
    at?: number;
}

export function validLevel(e: unknown): e is LevelEntry {
    const x = e as LevelEntry;
    return (
        !!x &&
        typeof x === 'object' &&
        typeof x.id === 'string' &&
        typeof x.drug === 'string' &&
        (x.drug !== OTHER_DRUG || (typeof x.name === 'string' && !!x.name.trim())) &&
        typeof x.value === 'number' &&
        Number.isFinite(x.value) &&
        x.value >= 0 &&
        typeof x.time === 'number' &&
        Number.isFinite(x.time)
    );
}

/** Which drug a reading is of: the same for every reading of one drug, so
 *  readings of an Other drug typed the same way are drawn together. */
export const drugKey = (e: Pick<LevelEntry, 'drug' | 'name' | 'unit'>) =>
    e.drug === OTHER_DRUG ? `${OTHER_DRUG}:${(e.name ?? '').trim().toLowerCase()}|${(e.unit ?? '').trim()}` : e.drug;

export const nameOfLevel = (e: Pick<LevelEntry, 'drug' | 'name'>) => {
    const d = levelDrug(e.drug);
    return d ? said(d.name) : (e.name ?? '').trim();
};
export const unitOfLevel = (e: Pick<LevelEntry, 'drug' | 'unit'>) => levelDrug(e.drug)?.unit ?? (e.unit ?? '').trim();

export type LevelStatus = 'below' | 'within' | 'above' | 'alert';

/** Where a reading falls against its drug's range. At or over the alert
 *  level counts as the alert, even where that is the range's top. */
export function statusOf(d: LevelDrug, v: number): LevelStatus {
    if (v >= d.alert) return 'alert';
    if (v > d.high) return 'above';
    if (v < d.low) return 'below';
    return 'within';
}

export const STATUS_COLOR: Record<LevelStatus, string> = {
    below: 'var(--tier-threshold)',
    within: 'var(--tier-light)',
    above: 'var(--tier-strong)',
    alert: 'var(--tier-heavy)',
};

/** The stretches of the scale in their status colours, from zero up. */
export function zonesOf(d: LevelDrug): { from: number; color: string }[] {
    const z = [
        { from: 0, color: STATUS_COLOR.below },
        { from: d.low, color: STATUS_COLOR.within },
    ];
    if (d.alert > d.high) z.push({ from: d.high, color: STATUS_COLOR.above });
    z.push({ from: d.alert, color: STATUS_COLOR.alert });
    return z;
}

/** A number as a laboratory would write it: no more places than it needs. */
export function fmtLevel(v: number): string {
    if (v >= 100) return String(Math.round(v));
    if (v >= 10) return String(Math.round(v * 10) / 10);
    return String(Math.round(v * 100) / 100);
}
