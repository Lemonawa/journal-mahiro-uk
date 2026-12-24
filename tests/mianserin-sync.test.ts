import './setup';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error: the sync scripts use plain JavaScript
import { boxOf } from '../scripts/lib/wikitext.mjs';

test('comments before an infobox field do not hide it or join it to the previous value', () => {
    const box = boxOf(`{{Infobox drug
<!--Clinical data-->| tradename = Tolvon, others
| routes_of_administration = By mouth
<!-- Pharmacokinetic data -->| bioavailability = 20–30%
}}`);
    assert.deepEqual(box, { brands: 'Tolvon, others', routes: 'By mouth', absorbed: '20–30%' });
});

test('rebuilding a Wikidata entry keeps its names, label warnings and Guide targets without a download', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-sync-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const file = (p: string) => path.join(root, p);
    const read = (p: string) => JSON.parse(fs.readFileSync(file(p), 'utf8'));
    const write = (p: string, value: unknown) => fs.writeFileSync(file(p), JSON.stringify(value));
    const cache = (name: string, value: unknown) => write(`scripts/.cache/${name}.json`, value);
    fs.mkdirSync(file('scripts/.cache'), { recursive: true });
    fs.mkdirSync(file('public/data/substances'), { recursive: true });
    for (const name of ['lib', 'sync-wikidata.mjs', 'pharmacology.mjs'])
        fs.cpSync(path.join(globalThis.__ROOT__, 'scripts', name), file('scripts/' + name), { recursive: true });
    const run = (script: string, flag = '--write', csv = '') => {
        const r = spawnSync(process.execPath, ['scripts/' + script + '.mjs', flag], {
            cwd: root, encoding: 'utf8', env: { ...process.env, GTOPDB_CSV: csv, GTP_API_KEY: '' },
        });
        assert.equal(r.status, 0, r.stderr);
    };
    const id = 'Q416701';
    const mia = { q: id, en: '(RS)-mianserin', cids: [4184], keys: [], atc: ['N06AX03'], aliasEn: [], ix: ['droperidol'], kinds: ['second-generation antidepressive agents'] };
    write('public/data/index.json', []);
    cache('candidates', [id, 'Q1']);
    cache('details', { [id]: mia, Q1: { ...mia, q: 'Q1', en: 'Excluded', cids: [1], kinds: ['human gene'] } });
    for (const k of ['controlled', 'family-only', 'existing-items']) cache(k, []);
    for (const k of ['existing-keys', 'existing-details', 'extracts-en']) cache(k, {});

    run('sync-wikidata');
    const [entry, unexpected] = read('public/data/index.json');
    assert.equal(unexpected, undefined);
    assert.equal(entry.id, 'mianserin');
    assert.match(entry.aliases, /\(RS\)-mianserin/);
    assert.match(entry.aliases, /Tolvon/);
    const detail = () => read('public/data/substances/mianserin.json');
    const combos = detail().combinations;
    for (const name of ['MAOIs', 'droperidol', 'citalopram'])
        assert.deepEqual(combos.filter(c => c.substance === name).map(c => c.status), ['Unsafe']);

    const header = 'Target,Ligand ID,Ligand,Target Species,Type,Action,Primary Target,Affinity Median';
    fs.writeFileSync(file('guide.csv'), header + '\n5-HT2A receptor,135,mianserin,Human,Antagonist,Antagonist,true,\n');
    run('pharmacology', '--write', 'guide.csv');
    const targets = detail().pharmacology;
    assert.equal(targets.guide, 135);
    assert.deepEqual(targets.acts, [{ how: 'antagonist', on: ['5-HT2A receptor'] }]);
    run('pharmacology', '--save-targets');
    run('sync-wikidata');
    assert.equal(detail().pharmacology, undefined);
    // Simulate retrying the whole refresh after an interrupted rebuild.
    run('pharmacology', '--save-targets');
    cache('pharmacology-guide', {});
    run('pharmacology');
    assert.deepEqual(detail().pharmacology, targets);
    assert.equal(fs.existsSync(file('scripts/.cache/published-targets.json')), false);

    // A changed ligand must never inherit the previous one's targets.
    cache('pharmacology-guide', { ids: { [id]: '999' } });
    run('pharmacology');
    assert.equal(detail().pharmacology?.acts, undefined);
    fs.writeFileSync(file('guide.csv'), '<html>Sign in</html>');
    assert.throws(() => run('pharmacology', '--write', 'guide.csv'), /Invalid GtoPdb/);
    assert.equal(read('scripts/.cache/pharmacology-guide.json').ids[id], '999');
});
