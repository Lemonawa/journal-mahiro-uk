// The UK SmPC (§4.5) covers MAOIs. The French label (§4.3) rules out
// QT-prolonging medicines and names the ones in `qt`. It doesn't name
// droperidol, which Wikidata pairs with mianserin without saying how badly:
// that one is the site's own estimate, from what the two do, and says so.
export function addMianserinLabels(detail) {
    const qt = ['amiodarone', 'citalopram', 'escitalopram', 'hydroxyzine', 'mequitazine', 'quinidine'];
    const note = 'Combining mianserin with a medicine that prolongs the QT interval can cause a dangerous heart rhythm.';
    detail.combinations = [
        {
            substance: 'MAOIs',
            status: 'Unsafe',
            from: 'UK SmPC',
            note: 'Do not combine mianserin with an MAOI. Ask your prescriber about the waiting period before switching in either direction.',
        },
        ...qt.map(substance => ({
            substance,
            status: 'Unsafe',
            from: 'ANSM',
            note,
        })),
        { substance: 'droperidol', status: 'Unsafe', ai: true, note },
        ...detail.combinations.filter(c => ![...qt, 'droperidol'].includes(c.substance.toLowerCase())),
    ];
    detail.helpfulLinks.push(
        { title: 'UK SmPC', description: 'Drug interaction', url: 'https://www.medicines.org.uk/emc/product/8476/smpc' },
        { title: 'ANSM', description: 'Drug interaction', url: 'https://base-donnees-publique.medicaments.gouv.fr/medicament/63896696/extrait' },
    );
}
