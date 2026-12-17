import { useApp } from '../app/context';
import { OpRow } from '../app/ui';
import { backupDue } from '../core/backup';
import { addDays, daysInMonth, monthOf, monthTitle, ymd, yearOf } from '../core/dates';
import { byDateAsc, byDateDesc, isDone, isPlanned, missingInterest, plannedToYearEnd, totals } from '../core/ledger';
import { eur } from '../core/money';
import { START_YEAR } from '../core/types';
import { confirmOperation, db } from '../db';

export default function Home() {
  const { ops, today, year, settings, go, toast, openEntry } = useApp();
  const before = yearOf(today) < START_YEAR;
  const m0 = before ? 0 : monthOf(today);
  const mFrom = ymd(year, m0 + 1, 1);
  const mTo = ymd(year, m0 + 1, daysInMonth(year, m0));
  const month = totals(ops, mFrom, mTo);
  const yr = totals(ops, `${year}-01-01`, `${year}-12-31`);
  const planned = plannedToYearEnd(ops, year);

  const toConfirm = ops.filter((o) => isPlanned(o) && o.date <= today).sort(byDateAsc);
  const soon = ops.filter((o) => isPlanned(o) && o.date > today && o.date <= addDays(today, 30)).sort(byDateAsc).slice(0, 5);
  const recent = ops.filter(isDone).sort(byDateDesc).slice(0, 6);
  const noInterest = ops.filter((o) => isDone(o) && missingInterest(o));
  const hasData = ops.some(isDone);

  const confirm = async (id: string) => {
    await confirmOperation(id);
    toast({ msg: 'Confirmé', action: { label: 'Annuler', run: () => void db.operations.update(id, { status: 'planned' }) } });
  };

  return (
    <div className="page">
      <section className="hero">
        <p className="kicker">{monthTitle(year, m0)}{before ? ' · démarrage du suivi' : ''}</p>
        <p className="hero-l">Bénéfice du mois</p>
        <p className={'hero-v num' + (month.benefice < 0 ? ' neg' : '')}>{eur(month.benefice)}</p>
        <div className="hero-row">
          <div>
            <span className="hero-l">Recettes</span>
            <b className="num pos">{eur(month.recettes)}</b>
          </div>
          <div>
            <span className="hero-l">Charges</span>
            <b className="num neg">{eur(month.charges)}</b>
          </div>
        </div>
      </section>

      <div className="kpis">
        <p className="kicker">Année {year}</p>
        <div className="kpi-grid">
          <div>
            <span className="l">Recettes</span>
            <b className="num">{eur(yr.recettes)}</b>
          </div>
          <div>
            <span className="l">Charges</span>
            <b className="num">{eur(yr.charges)}</b>
          </div>
          <div className="strong">
            <span className="l">Bénéfice</span>
            <b className={'num' + (yr.benefice < 0 ? ' neg' : '')}>{eur(yr.benefice)}</b>
          </div>
        </div>
      </div>

      <button className="planned-card" onClick={() => go('journal/prevu')}>
        <span className="l">Charges prévues d’ici fin {year}</span>
        <b className="num">{eur(planned.charges)}</b>
        <small className="muted">
          {planned.count} prélèvement{planned.count > 1 ? 's' : ''} à venir
          {planned.other > 0 ? ` · autres sorties prévues ${eur(planned.other)}` : ''}
        </small>
      </button>

      {(month.nonded !== 0 || month.hors !== 0) && (
        <p className="small muted side-line">
          Ce mois-ci, à part : non déductibles {eur(month.nonded)} · hors charges {eur(month.hors)}
        </p>
      )}

      {backupDue(settings, hasData) && (
        <div className="banner">
          <span className="t">Pas de sauvegarde depuis plus de 30 jours.</span>
          <button className="btn small" onClick={() => go('reglages')}>Exporter</button>
        </div>
      )}
      {noInterest.length > 0 && (
        <div className="banner warn">
          <span className="t">
            {noInterest.length} mensualité{noInterest.length > 1 ? 's' : ''} de prêt sans les intérêts : rien n’est déduit.
          </span>
          <button className="btn small" onClick={() => openEntry(noInterest[0])}>Compléter</button>
        </div>
      )}

      {toConfirm.length > 0 && (
        <>
          <h2 className="section">À confirmer</h2>
          <p className="small muted">Passés sur le compte ? Touche ✓ pour confirmer, ou la ligne pour corriger.</p>
          <ul className="list">
            {toConfirm.map((o) => (
              <OpRow key={o.id} o={o} onOpen={() => openEntry(o)} onConfirm={() => confirm(o.id)} />
            ))}
          </ul>
        </>
      )}

      {soon.length > 0 && (
        <>
          <h2 className="section">Prochainement</h2>
          <ul className="list">
            {soon.map((o) => (
              <OpRow key={o.id} o={o} onOpen={() => openEntry(o)} />
            ))}
          </ul>
        </>
      )}

      <h2 className="section">Dernières opérations</h2>
      {recent.length === 0 ? (
        <p className="muted empty">Aucune opération pour l’instant. Touche + pour saisir la première, ou importe un relevé dans Réglages.</p>
      ) : (
        <ul className="list">
          {recent.map((o) => (
            <OpRow key={o.id} o={o} onOpen={() => openEntry(o)} />
          ))}
        </ul>
      )}
      {recent.length > 0 && (
        <button className="link" onClick={() => go('journal')}>
          Tout le journal
        </button>
      )}
    </div>
  );
}
