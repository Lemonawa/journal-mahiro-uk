/* The last few days of the journal as plain text, to paste somewhere else
   and think it over: into a note, to a friend, to an AI. It is made here,
   on the device, and goes nowhere until it's pasted.

   What could say who wrote it is left out. The days are numbered, not
   dated, and unless asked for, nothing typed by hand is in it: no notes, no
   session names. What's left is what was taken, how much, which way, at
   what time of day, and how it was marked.

   Copying a few days out for an AI to read is an idea met in Valence
   (Mizauka). The text and what it leaves out are this journal's own. */

import { dateLocale, isZh, tr } from './i18n';
import { RATINGS, sessionsOf, type Ingestion, type JournalData } from './journal';

const DAY = 86_400_000;

export interface SummaryOptions {
    days: number;
    now: number;
    /** Also what was typed by hand: notes, and the names given to sessions. */
    words: boolean;
    /** "Caffeine 100 mg, oral": a dose as the journal shows it. */
    dose: (i: Ingestion) => string;
    /** A substance's name, for the totals. */
    name: (i: Ingestion) => string;
    /** The amounts added up, "300 mg", or '' when they can't be. */
    sum: (total: number, unit: string) => string;
}

const startOfDay = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
};
const clock = (t: number) => new Date(t).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });
const weekday = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { weekday: 'short' });
/** Between the parts of a line, as the page's language writes it. */
export const summaryComma = () => (isZh() ? '，' : ', ');
const said = (note: string | undefined, words: boolean) => {
    const text = words ? note?.trim().replace(/\s+/g, ' ') : '';
    return text ? (isZh() ? `（${text}）` : ` (${text})`) : '';
};

export function summaryText(d: JournalData, o: SummaryOptions): string {
    // Whole days: the first of them starts at its midnight, the last is today.
    const first = new Date(startOfDay(o.now));
    first.setDate(first.getDate() - (o.days - 1));
    const from = first.getTime();
    const inside = (t: number) => t >= from && t <= o.now;
    // Days are counted on the calendar, so a night the clocks change is still one day.
    const dayOf = (t: number) => Math.round((startOfDay(t) - from) / DAY) + 1;

    // Each line with its time; a line that stands after another at the same
    // minute (a session's mark after its last dose) is a touch later.
    const lines: { t: number; text: string }[] = [];
    const put = (t: number, text: string) => lines.push({ t, text });

    const doses = d.ingestions.filter(i => inside(i.time));
    for (const i of doses) put(i.time, `${clock(i.time)} ${o.dose(i)}${said(i.note, o.words)}`);

    for (const f of d.feels ?? []) {
        if (!inside(f.time)) continue;
        const mark = f.rating && (RATINGS as readonly string[]).includes(f.rating) ? f.rating : '';
        const note = said(f.note, o.words);
        if (!mark && !note) continue;
        put(f.time, `${clock(f.time)} ${mark ? tr('Felt {0}', { 0: mark }) : tr('Felt')}${note}`);
    }

    for (const s of sessionsOf(d.ingestions)) {
        if (!inside(s.end)) continue;
        const m = d.meta?.[s.id];
        if (!m) continue;
        const title = o.words && m.title?.trim() ? m.title.trim() : '';
        const note = said(m.note, o.words);
        if (!m.rating && !title && !note) continue;
        const head = title
            ? m.rating
                ? tr('Session “{0}”, marked {1}', { 0: title, 1: m.rating })
                : tr('Session “{0}”', { 0: title })
            : m.rating
              ? tr('The session, marked {0}', { 0: m.rating })
              : tr('The session');
        put(s.end + 1, `${head}${note}`);
    }

    const c = summaryComma();
    const out: string[] = [tr('My journal over the last {0} days. Times are local. Marks are on Shulgin’s scale, from - to ++++.', { 0: o.days })];
    if (!lines.length) return `${out[0]}\n\n${tr('Nothing was logged in these days.')}\n`;

    lines.sort((a, b) => a.t - b.t);
    let day = 0;
    for (const l of lines) {
        const n = dayOf(l.t);
        if (n !== day) {
            day = n;
            out.push('', tr('Day {0}, {1}', { 0: n, 1: weekday(l.t) }));
        }
        out.push(l.text);
    }

    // What it comes to, each substance once. Amounts in different units, or
    // taken different ways, aren't added up.
    const all = new Map<string, { name: string; n: number; total: number; unit: string; route: string; mixed: boolean }>();
    for (const i of doses) {
        const r = all.get(i.substance) ?? { name: o.name(i), n: 0, total: 0, unit: i.unit, route: i.route, mixed: false };
        r.n++;
        if (i.dose == null || i.unit !== r.unit || i.route !== r.route) r.mixed = true;
        else r.total += i.dose;
        all.set(i.substance, r);
    }
    if (all.size) {
        out.push('', tr('In all'));
        for (const r of [...all.values()].sort((a, b) => b.n - a.n)) {
            const times = r.n === 1 ? tr('1 dose') : tr('{0} doses', { 0: r.n });
            const total = !r.mixed && r.total ? o.sum(r.total, r.unit) : '';
            out.push(`${r.name}${c}${times}${total ? `${c}${total}` : ''}`);
        }
    }
    return out.join('\n') + '\n';
}
