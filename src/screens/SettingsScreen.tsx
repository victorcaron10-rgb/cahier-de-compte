import { useRef, useState } from 'react';
import { useApp, type Theme } from '../app/context';
import { Disclaimer, EuroSetting, OpRow, PercentField } from '../app/ui';
import { BackupError, parseBackup } from '../core/backup';
import { operationsToCSV } from '../core/csv';
import { eur } from '../core/money';
import { missingParams } from '../core/fiscal';
import { paramsFor, type FiscalParams } from '../core/types';
import { addSchedules, exportData, importData, importOperationsCSV, markBackedUp, operationsFromCSV, restore, saveParams } from '../db';
import { YearNav } from './Tableau';

async function shareFile(name: string, content: string, type: string) {
  const file = new File([content], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: name });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}

export default function SettingsScreen() {
  const { settings, ops, schedules, today, year: cur, toast, theme, setTheme, go, openEntry } = useApp();
  const [year, setYear] = useState(cur);
  const [pending, setPending] = useState<{ kind: 'json' | 'csv' | 'sched'; text: string; summary: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const p = paramsFor(settings, year);
  const set = (patch: Partial<FiscalParams>) =>
    void saveParams(year, patch).catch((e: Error) => toast({ msg: 'Non enregistré : ' + e.message }));
  const missing = missingParams(p, year, true);
  const trash = ops.filter((o) => o.deletedAt).sort((a, b) => b.deletedAt! - a.deletedAt!).slice(0, 20);

  const run = async (f: () => Promise<void>, ok: string) => {
    try {
      await f();
      toast({ msg: ok });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast({ msg: 'Impossible : ' + (e as Error).message });
    }
  };

  const exportJSON = () =>
    run(async () => {
      await shareFile(`cahier-de-compte-${today}.json`, JSON.stringify(await exportData(), null, 2), 'application/json');
      await markBackedUp();
    }, 'Sauvegarde exportée');
  const exportCSV = () =>
    run(async () => {
      await shareFile(`cahier-de-compte-${today}.csv`, operationsToCSV(ops), 'text/csv');
      await markBackedUp();
    }, 'CSV exporté');

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    if (fileRef.current) fileRef.current.value = '';
    try {
      if (text.trimStart().startsWith('{')) {
        const d = parseBackup(text);
        // fichier d'échéanciers seuls : on les ajoute, sans rien effacer
        if (d.operations.length === 0 && d.schedules.length > 0)
          return setPending({ kind: 'sched', text, summary: d.schedules.map((x) => `${x.label} (${x.count ?? '∞'} × ${eur(x.amount)})`).join(' · ') });
        setPending({ kind: 'json', text, summary: `${d.operations.filter((o) => !o.deletedAt).length} opérations, ${d.schedules.length} échéanciers, réglages (exporté le ${new Date(d.exportedAt).toLocaleDateString('fr-FR')}).` });
      } else {
        const list = operationsFromCSV(text);
        if (!list) throw new BackupError('Ce CSV n’est pas un export du Cahier de compte. Pour un relevé bancaire, utilise « Importer un relevé ».');
        setPending({ kind: 'csv', text, summary: `${list.length} opérations (échéanciers et réglages actuels conservés).` });
      }
    } catch (e) {
      toast({ msg: e instanceof Error ? e.message : 'Fichier illisible.' });
    }
  };

  return (
    <div className="page">
      <h1 className="title">Réglages</h1>

      <h2 className="section">Valeurs de calcul</h2>
      <YearNav year={year} setYear={setYear} />
      {missing.length > 0 ? (
        <p className="small note-warn">Non renseigné pour {year} : {missing.join(', ')}.</p>
      ) : (
        <p className="small muted">Toutes les valeurs {year} sont renseignées.</p>
      )}
      <div key={year}>
        <EuroSetting label={`PASS ${year}`} value={p.pass} onCommit={(v) => set({ pass: v })} hint="Plafond annuel de la sécurité sociale" />
        <div className="grid3">
          <PercentField label="Abattement" value={p.abatRate} onCommit={(v) => set({ abatRate: v })} />
          <PercentField label="Plancher (PASS)" value={p.floorRate} onCommit={(v) => set({ floorRate: v })} />
          <PercentField label="Plafond (PASS)" value={p.ceilRate} onCommit={(v) => set({ ceilRate: v })} />
        </div>
        <div className="grid2">
          <PercentField label="CSG-CRDS non déd." value={p.csgRate} onCommit={(v) => set({ csgRate: v })} />
          <EuroSetting label="Plafond CESU" value={p.cesuCap} onCommit={(v) => set({ cesuCap: v })} />
        </div>
        {(p.abatRate === null || p.floorRate === null || p.ceilRate === null || p.csgRate === null) && (
          <button
            className="btn small block"
            onClick={() =>
              set({
                abatRate: p.abatRate ?? 26,
                floorRate: p.floorRate ?? 1.76,
                ceilRate: p.ceilRate ?? 130,
                csgRate: p.csgRate ?? 2.9,
              })
            }
          >
            Reprendre les taux de ma note (26 %, 1,76 %, 130 %, 2,9 %)
          </button>
        )}
        <p className="small muted">Le PASS et le plafond CESU sont à saisir toi-même. Vérifie chaque valeur avec TGS.</p>

        <p className="kicker" style={{ marginTop: 16 }}>Mutuelle et prévoyance en contrats Madelin</p>
        <div className="seg" style={{ marginTop: 6 }}>
          {([['Oui', true], ['Non', false], ['?', null]] as [string, boolean | null][]).map(([l, val]) => (
            <button key={l} className={p.madelin === val ? 'on' : ''} onClick={() => set({ madelin: val })}>
              {l}
            </button>
          ))}
        </div>
        <p className="small muted">Oui : elles sortent des charges d’exploitation et sont retirées du bénéfice pour le revenu imposable.</p>

        <EuroSetting label={`Amortissements ${year} (chiffres TGS)`} value={p.amortissements} onCommit={(v) => set({ amortissements: v })} />
        <button className="btn primary block" onClick={() => run(() => saveParams(year, {}), `Réglages ${year} enregistrés`)}>
          Enregistrer
        </button>
        <p className="small muted">Chaque valeur est aussi enregistrée dès que tu la tapes.</p>
      </div>
      <Disclaimer />

      <h2 className="section">Données</h2>
      <p className="small muted">
        Tout reste sur ce téléphone ({ops.filter((o) => !o.deletedAt).length} opérations, {schedules.length} échéanciers). Exporte régulièrement
        une sauvegarde (Fichiers, iCloud Drive, mail…).
        {settings.lastBackup ? ` Dernière sauvegarde : ${new Date(settings.lastBackup).toLocaleDateString('fr-FR')}.` : ' Aucune sauvegarde pour l’instant.'}
      </p>
      <div className="stack">
        <button className="btn primary block" onClick={() => go('import')}>Importer un relevé bancaire (CSV)</button>
        <div className="grid2">
          <button className="btn block" onClick={exportJSON}>Exporter JSON</button>
          <button className="btn block" onClick={exportCSV}>Exporter CSV</button>
        </div>
        <button className="btn block" onClick={() => fileRef.current?.click()}>Restaurer une sauvegarde</button>
        <input ref={fileRef} type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      <p className="small muted">JSON : sauvegarde complète (opérations, échéanciers, réglages). CSV : opérations seules, lisible dans Numbers ou Excel ; il peut aussi servir à restaurer.</p>
      {pending && (
        <div className="banner warn">
          <span className="t">
            {pending.kind === 'sched'
              ? `Ajouter ${JSON.parse(pending.text).schedules.length} échéancier(s) ? Tes opérations sont conservées ; un échéancier déjà présent est mis à jour.`
              : 'Remplacer toutes les opérations actuelles par ce fichier ?'}
          </span>
          <span className="small">{pending.summary}</span>
          <div className="row-actions">
            <button
              className={'btn small' + (pending.kind === 'sched' ? ' primary' : ' danger')}
              onClick={() =>
                run(async () => {
                  if (pending.kind === 'sched') await addSchedules(parseBackup(pending.text).schedules, today);
                  else if (pending.kind === 'json') await importData(pending.text);
                  else await importOperationsCSV(operationsFromCSV(pending.text)!);
                  setPending(null);
                }, pending.kind === 'sched' ? 'Échéanciers ajoutés' : 'Données restaurées')
              }
            >
              {pending.kind === 'sched' ? 'Ajouter' : 'Remplacer'}
            </button>
            <button className="btn small" onClick={() => setPending(null)}>Annuler</button>
          </div>
        </div>
      )}

      {trash.length > 0 && (
        <>
          <h2 className="section">Corbeille</h2>
          <p className="small muted">Opérations supprimées et échéances écartées : touche une ligne pour la restaurer.</p>
          <ul className="list">
            {trash.map((o) => (
              <OpRow key={o.id} o={o} onOpen={() => void restore(o.id).then(() => toast({ msg: 'Restaurée', action: { label: 'Ouvrir', run: () => openEntry(o) } }))} />
            ))}
          </ul>
        </>
      )}

      <h2 className="section">Affichage</h2>
      <div className="seg">
        {([['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']] as [Theme, string][]).map(([t, l]) => (
          <button key={t} className={theme === t ? 'on' : ''} onClick={() => setTheme(t)}>
            {l}
          </button>
        ))}
      </div>
      <p className="small muted about">Cahier de compte · infirmier libéral · suivi en trésorerie, déclaration contrôlée (2035).</p>
    </div>
  );
}
