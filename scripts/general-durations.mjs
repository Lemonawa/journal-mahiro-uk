// TripSit times some substances for no route in particular: its duration
// table then has a `value` where the routes would be, and
// scripts/sync-substances.mjs keeps it as a duration row on the route
// "General". Wikipedia's infobox does the same where it names no route
// (scripts/infobox-durations.mjs). The page showed that row as a way of
// taking it of its own, so ibuprofen read as two: "Oral", with the doses and
// no times, and "General", with the times and no doses.
//
// "General" isn't a way of taking it, only what the source says of all of
// them. So here it becomes part of each route the substance has:
//
//   - a route with no times of its own takes the general row as its own;
//   - a route timed by the same kind of row keeps its own times and takes
//     the general row's only where its own has none ("—" or missing);
//   - a route timed by another kind of row (timed from the dose, or drawn
//     by its half-life) keeps its own, since the two don't add up.
//
// The general row is then dropped. A substance with no route but "General"
// keeps it as it is. No dose is touched.
//
//   node scripts/general-durations.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIELDS = ['onset', 'comeup', 'peak', 'offset', 'afterEffects', 'total'];

const said = v => v != null && v !== '' && v !== '—';

/** A row drawn its own way: from the dose's time, or by the half-life. */
const kind = r => (r.halfLife ? 'halfLife' : r.elapsed ? 'elapsed' : 'phases');

/** Whether a row times anything at all, as src/lib/time.ts courseOf reads it. */
const timed = r => !!r.halfLife || said(r.total) || said(r.peak);

/** The detail with its "General" duration row made part of each route. */
export function mergeGeneral(detail) {
    const rows = detail.durationRows ?? [];
    const general = rows.find(r => r.roa === 'General');
    if (!general) return detail;
    const routes = [];
    for (const r of [...(detail.routeEvidence ?? []), ...(detail.doseRows ?? []), ...rows]) {
        if (r.roa !== 'General' && !routes.includes(r.roa)) routes.push(r.roa);
    }
    if (!routes.length) return detail;
    const { roa: _, ...rest } = general;
    const merged = routes.map(roa => {
        const own = rows.find(r => r.roa === roa);
        if (!own) return { roa, ...rest };
        if (kind(own) === kind(general) && !own.halfLife && !general.halfLife) {
            const filled = { ...own };
            for (const f of FIELDS) if (!said(own[f]) && said(general[f])) filled[f] = general[f];
            // The source goes with the times it gave, where the route had none.
            if (!own.source && general.source && !timed(own)) filled.source = general.source;
            return filled;
        }
        return timed(own) ? own : { roa, ...rest };
    });
    // Rows for routes the substance has, in their order, then any the routes
    // above don't name (there are none, but nothing is lost if there are).
    const named = new Set(routes);
    return { ...detail, durationRows: [...merged, ...rows.filter(r => r.roa !== 'General' && !named.has(r.roa))] };
}

const DIR = 'public/data/substances';

// Run as a script, not when a test imports mergeGeneral (bundled, the
// test's own file is this module's too).
if (process.argv[1] && path.basename(process.argv[1]) === 'general-durations.mjs') {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const dir = path.join(root, DIR);
    let changed = 0;
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
        const file = path.join(dir, f);
        const d = JSON.parse(fs.readFileSync(file, 'utf8'));
        const m = mergeGeneral(d);
        if (JSON.stringify(m.durationRows) !== JSON.stringify(d.durationRows)) {
            fs.writeFileSync(file, JSON.stringify(m));
            changed++;
        }
    }
    console.log(`${changed} substances had their general duration row made part of each route`);
}
