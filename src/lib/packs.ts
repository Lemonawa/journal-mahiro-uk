import { aliasList, fmtAmount, nameOf, squash, unitText, type IndexEntry } from './data';
import { tr } from './i18n';
import type { Ingestion, Stomach } from './journal';
import type { Pack, PackItem } from './person';

/* Dose packs: fixed combinations of medicines or doses regularly taken
   together (morning meds, bedtime pack, etc.). Unlike a multi-ingredient
   product (lib/products.ts), each item in a pack has its own route, amount
   and unit, and logging a pack writes each selected item as its own dose
   at the chosen time. */

/** The saved packs matching a search query, best first: pack name exact
 *  before prefix before substring, then matches against any item's name. */
export function searchPacks(packs: Pack[], query: string, byId?: Map<string, IndexEntry>): Pack[] {
    const q = squash(query);
    if (!q) return [];
    const cjk = /[\u3400-\u9fff]/.test(q);
    const scored: { pack: Pack; score: number }[] = [];
    for (const pack of packs) {
        let score = 0;
        const pn = squash(pack.name);
        if (pn === q) score = Math.max(score, 6);
        else if (pn.startsWith(q)) score = Math.max(score, 5);
        else if ((cjk || q.length >= 2) && pn.includes(q)) score = Math.max(score, 4);

        for (const item of pack.items) {
            const entry = byId?.get(item.substance);
            const names = [item.name, item.substance];
            if (entry) {
                names.push(entry.name);
                if (entry.zh) names.push(entry.zh);
                if (entry.zhHans) names.push(entry.zhHans);
                if (entry.aliases) names.push(...aliasList(entry));
                if (entry.zhAliases) names.push(...entry.zhAliases.split(',').map(s => s.trim()).filter(Boolean));
            }
            for (const raw of names) {
                const s = squash(raw);
                if (!s) continue;
                if (s === q) score = Math.max(score, 3);
                else if (s.startsWith(q)) score = Math.max(score, 2);
                else if ((cjk || q.length >= 2) && s.includes(q)) score = Math.max(score, 1);
            }
        }
        if (score) scored.push({ pack, score });
    }
    return scored.sort((a, b) => b.score - a.score || a.pack.name.localeCompare(b.pack.name)).map(x => x.pack);
}

/** One line naming the items in a pack ("Sertraline 50 mg, Bupropion 150 mg"). */
export function packSummary(pack: Pack, byId?: Map<string, IndexEntry>): string {
    return pack.items
        .map(item => {
            const entry = byId?.get(item.substance);
            const label = entry ? nameOf(entry) : item.name;
            if (item.dose == null) return label;
            return `${label} ${item.estimate ? '~' : ''}${fmtAmount(item.dose)} ${unitText(item.unit)}`;
        })
        .join(tr(', '));
}

/** Builds a pack's items from a session's ingestions (oldest first), keeping
 *  the first dose of each substance+route pair so redoses aren't duplicated. */
export function packFromSession(ingestions: Ingestion[], byId?: Map<string, IndexEntry>): PackItem[] {
    const seen = new Set<string>();
    const out: PackItem[] = [];
    for (const i of [...ingestions].sort((a, b) => a.time - b.time)) {
        const route = i.route || 'Oral';
        const key = `${i.substance}|${route}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const entry = byId?.get(i.substance);
        out.push({
            substance: i.substance,
            name: entry?.name ?? i.name,
            route,
            dose: i.dose,
            unit: i.unit || 'mg',
            ...(i.estimate ? { estimate: true } : {}),
            ...(i.purity != null && i.purity > 0 && i.purity < 100 ? { purity: i.purity } : {}),
        });
    }
    return out;
}

/** Weighed amount as typed in a form, reconstructed from a stored pure dose
 *  and its purity (identical to IngestionForm). */
export function weighedTextOf(dose: number | null, purity?: number): string {
    if (dose == null) return '';
    return String(purity && purity > 0 && purity < 100 ? parseFloat(((dose * 100) / purity).toPrecision(6)) : dose);
}

/** Pure amount from what was weighed and an optional purity percent. */
export function pureDoseOf(doseText: string, purityText: string): number | null {
    const dt = doseText.trim();
    if (dt === '') return null;
    const typed = Number(dt.replace(',', '.'));
    if (!Number.isFinite(typed)) return null;
    const pt = purityText.trim();
    if (pt === '') return typed;
    const purity = Number(pt.replace(',', '.').replace('%', ''));
    if (Number.isFinite(purity) && purity > 0 && purity <= 100) return parseFloat(((typed * purity) / 100).toPrecision(6));
    return typed;
}

export interface PackLogItem {
    item: PackItem;
    /** Pure dose to log (overrides `item.dose`). */
    dose: number | null;
    /** Overrides `item.unit` for this logging when provided. */
    unit?: string;
    /** Overrides `item.estimate` for this logging when provided. */
    estimate?: boolean;
    /** Overrides `item.purity`: undefined keeps `item.purity`, null clears it. */
    purity?: number | null;
}

/** Builds the ingestions to write when logging a pack. Items are spaced 1 ms
 *  apart (`time + k`) so order and `withoutDoses` session-head promotion stay
 *  strictly deterministic across `syncMerge`. When starting a new session
 *  (`startsNew`), the first dose carries `fresh: true`. `stomach` applies only
 *  to swallowed (Oral) items in the pack. */
export function packDosesToLog({
    packName,
    items,
    time,
    startsNew,
    extraNote,
    stomach,
    end,
    who,
    byId,
}: {
    packName: string;
    items: PackLogItem[];
    time: number;
    startsNew: boolean;
    extraNote?: string;
    stomach?: Stomach;
    end?: number;
    who?: string;
    byId?: Map<string, IndexEntry>;
}): (Omit<Ingestion, 'id'> & { who?: string })[] {
    const cleanPack = packName.trim();
    const cleanExtra = extraNote?.trim();
    const cleanWho = who?.trim() || undefined;
    const newSession = startsNew && !cleanWho;
    const note = cleanPack && cleanExtra ? `${cleanPack} · ${cleanExtra}` : cleanPack || cleanExtra || undefined;
    return items.map(({ item, dose, unit, estimate, purity }, k) => {
        const route = item.route || 'Oral';
        const swallowed = /^oral$/i.test(route);
        const itemTime = time + k;
        const finalPurity = purity === undefined ? item.purity : (purity ?? undefined);
        return {
            substance: item.substance,
            name: byId?.get(item.substance)?.name ?? item.name,
            route,
            dose,
            unit: unit || item.unit || 'mg',
            estimate: estimate ?? !!item.estimate,
            time: itemTime,
            ...(note ? { note } : {}),
            ...(newSession && k === 0 ? { fresh: true } : {}),
            ...(end != null && end > itemTime ? { end } : {}),
            ...(swallowed && stomach ? { stomach } : {}),
            ...(finalPurity != null && finalPurity > 0 && finalPurity < 100 && dose != null ? { purity: finalPurity } : {}),
            ...(cleanWho ? { who: cleanWho } : {}),
        };
    });
}
