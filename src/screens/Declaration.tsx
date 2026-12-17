import { useState } from 'react';
import { useApp } from '../app/context';
import { Disclaimer } from '../app/ui';
import { MONTHS } from '../core/dates';
import { estimate, type Figures } from '../core/fiscal';
import { monthsElapsed } from '../core/ledger';
import { eur, pct, type Cents } from '../core/money';
import { paramsFor } from '../core/types';
import { YearNav } from './Tableau';

const v = (c: Cents | null) => (c === null ? '—' : eur(c));

export default function Declaration() {
  const { ops, today, settings, year: cur, go } = useApp();
  const [year, setYear] = useState(cur);
  const p = paramsFor(settings, year);
  const e = estimate(ops, year, today, p);
  const el = monthsElapsed(year, today);
  const a = e.actual;
  const f = e.projected;
  const complete = el === 12;

  const line = (label: string, get: (x: Figures) => Cents | null, opts: { op?: string; strong?: boolean; sub?: string } = {}) => (
    <tr className={opts.strong ? 'res' : ''}>
      <th>
        {opts.op && <span className="op-sign">{opts.op}</span>}
        {label}
        {opts.sub && <small>{opts.sub}</small>}
      </th>
      {!complete && <td>{v(get(a))}</td>}
      <td>{v(get(f))}</td>
    </tr>
  );

  return (
    <div className="page">
      <h1 className="title">Déclaration</h1>
      <YearNav year={year} setYear={setYear} />
      <Disclaimer />

      <section className="rbs">
        <p className="kicker">Revenu brut social {year} {complete ? '' : '· projection sur l’année'}</p>
        <p className={'rbs-v num' + (f.rbs < 0 ? ' neg' : '')}>{eur(f.rbs)}</p>
        <p className="rbs-l">À saisir comme revenu estimé à l’URSSAF et à la CARPIMKO</p>
        {!complete && (
          <p className="small rbs-a">
            Réel à date : <b className="num">{eur(a.rbs)}</b>
          </p>
        )}
      </section>

      <p className="small muted method">
        {el === 0
          ? 'Aucun mois écoulé : la projection reprend seulement ce qui est saisi et prévu.'
          : complete
            ? `Année complète : montants réels.`
            : `Projection : ${el} mois écoulé${el > 1 ? 's' : ''} (jusqu’à fin ${MONTHS[el - 1]}). Les mois restants sont estimés à la moyenne de ces mois (ou au réel du mois s’il est déjà plus élevé) ; les échéanciers (CARPIMKO…) sont repris tels quels.`}
      </p>

      {e.missing.length > 0 && (
        <div className="banner warn">
          <span className="t">Valeurs de calcul à renseigner : {e.missing.join(', ')}.</span>
          <span className="small">Sans elles, l’assiette sociale, le bénéfice et le revenu imposable ne sont pas calculés.</span>
          <button className="btn small" onClick={() => go('reglages')}>Saisir dans Réglages</button>
        </div>
      )}
      {e.notes.map((n) => (
        <p key={n} className="small note-warn">{n}</p>
      ))}

      <table className="decl">
        <thead>
          <tr>
            <th />
            {!complete && <td>À date</td>}
            <td>{complete ? year : 'Projection'}</td>
          </tr>
        </thead>
        <tbody>
          {line('Recettes', (x) => x.recettes)}
          {line('Charges d’exploitation', (x) => x.chargesExploit, { op: '−', sub: p.madelin ? 'hors URSSAF, CARPIMKO, mutuelle et prévoyance' : 'hors URSSAF et CARPIMKO' })}
          {line('Amortissements', (x) => x.amortissements, { op: '−', sub: p.amortissements === null ? 'à renseigner (TGS)' : 'chiffres TGS' })}
          {line('Revenu brut social', (x) => x.rbs, { op: '=', strong: true })}
          {line('Abattement', (x) => x.abattement, { op: '−', sub: p.abatRate !== null ? `${pct(p.abatRate)}, borné par le plancher et le plafond` : undefined })}
          {line('Assiette sociale', (x) => x.assiette, { op: '=', strong: true })}
          <tr className="gap"><td colSpan={3} /></tr>
          {line('Revenu brut social', (x) => x.rbs)}
          {line('URSSAF payées', (x) => x.urssaf, { op: '−' })}
          {line('CARPIMKO payées', (x) => x.carpimko, { op: '−' })}
          {line('CSG-CRDS non déductible', (x) => x.csgNonDed, { op: '+', sub: p.csgRate !== null ? `${pct(p.csgRate)} de l’assiette` : undefined })}
          {line('Bénéfice imposable', (x) => x.benefice, { op: '=', strong: true })}
          {line('Versements PER', (x) => x.per, { op: '−' })}
          {line('Mutuelle et prévoyance', (x) => x.madelin, { op: '−', sub: p.madelin === true ? 'contrats Madelin' : p.madelin === false ? 'non retirées (pas Madelin)' : 'Madelin non précisé' })}
          {line('CESU', (x) => x.cesuRetenu, { op: '−', sub: p.cesuCap !== null ? `dans la limite de ${eur(p.cesuCap)}` : undefined })}
          {line('Revenu imposable estimé', (x) => x.revenuImposable, { op: '=', strong: true })}
        </tbody>
      </table>
      <Disclaimer />
    </div>
  );
}
