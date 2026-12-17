import { useState } from 'react';
import { useApp } from '../app/context';
import { OpRow, Sheet } from '../app/ui';
import { byKind, catOf, CATEGORIES } from '../core/categories';
import { monthOf, MONTHS, MONTHS_INI, MONTHS_SHORT, yearOf } from '../core/dates';
import { byDateAsc, sum, yearGrid, type Row, type YearGrid } from '../core/ledger';
import { eur, eur0 } from '../core/money';
import { START_YEAR } from '../core/types';

export function YearNav({ year, setYear }: { year: number; setYear: (y: number) => void }) {
  const { ops, year: cur } = useApp();
  const max = Math.max(cur, ...ops.filter((o) => !o.deletedAt).map((o) => yearOf(o.date)));
  return (
    <div className="year-nav">
      <button disabled={year <= START_YEAR} onClick={() => setYear(year - 1)} aria-label="Année précédente">‹</button>
      <span className="num">{year}</span>
      <button disabled={year >= max} onClick={() => setYear(year + 1)} aria-label="Année suivante">›</button>
    </div>
  );
}

const cell = (v: number) => (v === 0 ? '–' : eur(v));

export default function Tableau() {
  const { ops, year: cur, openEntry } = useApp();
  const [year, setYear] = useState(cur);
  const [view, setView] = useState<'table' | 'charts'>('table');
  const [withPlanned, setWithPlanned] = useState(false);
  const [detail, setDetail] = useState<{ cat: string | null; m: number | null } | null>(null);
  const g = yearGrid(ops, year, withPlanned);

  const detailOps = detail
    ? ops
        .filter((o) => !o.deletedAt && yearOf(o.date) === year && (withPlanned || o.status === 'done'))
        .filter((o) => (detail.cat ? o.categoryId === detail.cat : true) && (detail.m === null || monthOf(o.date) === detail.m))
        .sort(byDateAsc)
    : [];

  const catRow = (id: string) => (
    <tr key={id}>
      <th>{catOf(id).short}</th>
      {g.byCat[id].map((v, m) => (
        <td key={m} className={v === 0 ? 'z' : ''} onClick={() => v !== 0 && setDetail({ cat: id, m })}>
          {cell(v)}
        </td>
      ))}
      <td className="tot" onClick={() => sum(g.byCat[id]) !== 0 && setDetail({ cat: id, m: null })}>{cell(sum(g.byCat[id]))}</td>
    </tr>
  );
  const totalRow = (label: string, r: Row, cls = '') => (
    <tr className={'total ' + cls}>
      <th>{label}</th>
      {r.map((v, m) => (
        <td key={m} className={v < 0 ? 'neg' : ''}>{cell(v)}</td>
      ))}
      <td className={'tot' + (sum(r) < 0 ? ' neg' : '')}>{cell(sum(r))}</td>
    </tr>
  );
  const groupHead = (label: string) => (
    <tr className="ghead">
      <th>{label}</th>
      <td colSpan={13} />
    </tr>
  );

  return (
    <div className="page">
      <h1 className="title">Tableau</h1>
      <YearNav year={year} setYear={setYear} />
      <div className="seg" style={{ marginTop: 12 }}>
        <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>Par mois</button>
        <button className={view === 'charts' ? 'on' : ''} onClick={() => setView('charts')}>Graphiques</button>
      </div>
      <label className="toggle" style={{ marginTop: 10 }}>
        <input type="checkbox" checked={withPlanned} onChange={(e) => setWithPlanned(e.target.checked)} />
        <span>Inclure les opérations prévues</span>
      </label>

      {view === 'table' ? (
        <>
          <div className="grid-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th />
                  {MONTHS_SHORT.map((m) => (
                    <td key={m}>{m}</td>
                  ))}
                  <td className="tot">Total {year}</td>
                </tr>
              </thead>
              <tbody>
                {groupHead('Recettes')}
                {byKind('recette').map((c) => catRow(c.id))}
                {groupHead('Charges déd.')}
                {byKind('charge').map((c) => catRow(c.id))}
                {totalRow('Total charges', g.charges)}
                {totalRow('Bénéfice', g.benefice, 'benef')}
                {groupHead('Non déductibles')}
                {byKind('nonded').map((c) => catRow(c.id))}
                <tr>
                  <th>Capital emprunts</th>
                  {g.capital.map((v, m) => (
                    <td key={m} className={v === 0 ? 'z' : ''}>{cell(v)}</td>
                  ))}
                  <td className="tot">{cell(sum(g.capital))}</td>
                </tr>
                {totalRow('Total non déd.', g.nonded)}
                {groupHead('Hors charges')}
                {byKind('hors').map((c) => catRow(c.id))}
              </tbody>
            </table>
          </div>
          <p className="small muted">
            Charges : part déductible (prêts : intérêts seuls ; le capital remboursé figure à part). Les remboursements d’achats viennent en
            déduction de leur catégorie. Touche une case pour voir le détail.
          </p>
        </>
      ) : (
        <Charts g={g} year={year} onMonth={(m) => setDetail({ cat: null, m })} />
      )}

      {detail && (
        <Sheet
          title={`${detail.cat ? catOf(detail.cat).short : 'Opérations'} · ${detail.m === null ? year : MONTHS[detail.m]}`}
          onClose={() => setDetail(null)}
        >
          <ul className="list">
            {detailOps.map((o) => (
              <OpRow
                key={o.id}
                o={o}
                onOpen={() => {
                  setDetail(null);
                  openEntry(o);
                }}
              />
            ))}
          </ul>
          {detailOps.length === 0 && <p className="muted">Rien ce mois-ci.</p>}
        </Sheet>
      )}
    </div>
  );
}

// ── Graphiques ─────────────────────────────────────────────────────────────

const niceStep = (range: number) => {
  const raw = range / 4;
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return ([1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p);
};
const kEur = (c: number) => (Math.abs(c) >= 100_000 ? `${(c / 100_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€` : eur0(c));

/** Suites de mois consécutifs ayant des données. */
function segments(has: boolean[]): number[][] {
  const out: number[][] = [];
  has.forEach((h, m) => {
    if (!h) return;
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === m - 1) last.push(m);
    else out.push([m]);
  });
  return out;
}

function Charts({ g, year, onMonth }: { g: YearGrid; year: number; onMonth: (m: number) => void }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 360;
  const H = 230;
  const L = 46;
  const T = 10;
  const B = 24;
  const maxV = Math.max(1, ...g.recettes, ...g.charges, ...g.benefice);
  const minV = Math.min(0, ...g.benefice, ...g.recettes, ...g.charges);
  const step = niceStep(maxV - minV);
  const top = Math.ceil(maxV / step) * step;
  const bot = Math.floor(minV / step) * step;
  const y = (v: number) => T + ((top - v) / (top - bot)) * (H - T - B);
  const slot = (W - L) / 12;
  const bw = Math.min(11, (slot - 6) / 2);
  const ticks: number[] = [];
  for (let v = bot; v <= top + 1; v += step) ticks.push(v);
  const cx = (m: number) => L + slot * m + slot / 2;
  const has = g.recettes.map((r, m) => r !== 0 || g.charges[m] !== 0);
  const bar = (v: number, x: number, cls: string) => {
    const y0 = y(0);
    const y1 = y(v);
    const h = Math.abs(y1 - y0);
    if (h < 0.5) return null;
    const r = Math.min(3, h / 2, bw / 2);
    // coins arrondis côté valeur, droits côté ligne de base
    const up = v >= 0;
    const yt = up ? y1 : y0;
    const d = up
      ? `M${x},${y0} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + bw - r} Q${x + bw},${yt} ${x + bw},${yt + r} V${y0} Z`
      : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 - r} V${y0} Z`;
    return <path d={d} className={cls} />;
  };

  const charges = CATEGORIES.filter((c) => c.kind === 'charge')
    .map((c) => ({ c, v: sum(g.byCat[c.id]) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);
  const totalCh = charges.reduce((a, x) => a + x.v, 0);
  const maxCh = charges[0]?.v ?? 1;

  return (
    <div className="charts">
      <h2 className="section">Par mois</h2>
      <div className="legend">
        <span><i className="sw rec" /> Recettes</span>
        <span><i className="sw chg" /> Charges</span>
        <span><i className="sw ben" /> Bénéfice</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Recettes, charges et bénéfice par mois en ${year}`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? 'base' : 'grid'} />
            <text x={L - 6} y={y(v) + 4} className="axis" textAnchor="end">{kEur(v)}</text>
          </g>
        ))}
        {sel !== null && <rect x={L + slot * sel} y={T} width={slot} height={H - T - B} className="hl" />}
        {g.recettes.map((v, m) => (
          <g key={m}>
            {bar(v, cx(m) - bw - 1, 'b-rec')}
            {bar(g.charges[m], cx(m) + 1, 'b-chg')}
            <text x={cx(m)} y={H - 7} className="axis" textAnchor="middle">{MONTHS_INI[m]}</text>
          </g>
        ))}
        {/* bénéfice : seulement les mois qui ont des opérations (pas de chute à 0 sur les mois à venir) */}
        {segments(has).map((seg) => (
          <polyline key={seg[0]} className="l-ben" points={seg.map((m) => `${cx(m)},${y(g.benefice[m])}`).join(' ')} />
        ))}
        {g.benefice.map((v, m) => has[m] && <circle key={m} cx={cx(m)} cy={y(v)} r={4} className="d-ben" />)}
        {g.recettes.map((_, m) => (
          <rect key={m} x={L + slot * m} y={0} width={slot} height={H} fill="transparent" onClick={() => setSel(sel === m ? null : m)} />
        ))}
      </svg>
      {sel !== null ? (
        <button className="chart-detail" onClick={() => onMonth(sel)}>
          <b>{MONTHS[sel]} {year}</b>
          <span>Recettes <b className="num">{eur(g.recettes[sel])}</b></span>
          <span>Charges <b className="num">{eur(g.charges[sel])}</b></span>
          <span>Bénéfice <b className="num">{eur(g.benefice[sel])}</b></span>
          <small className="muted">Voir les opérations ›</small>
        </button>
      ) : (
        <p className="small muted">Touche un mois pour le détail.</p>
      )}

      <h2 className="section">Répartition des charges</h2>
      {charges.length === 0 ? (
        <p className="muted">Aucune charge en {year}.</p>
      ) : (
        <ul className="hbars">
          {charges.map(({ c, v }) => (
            <li key={c.id}>
              <div className="hb-top">
                <span>{c.short}</span>
                <span className="num">
                  {eur(v)} <small className="muted">{Math.round((v / totalCh) * 100)} %</small>
                </span>
              </div>
              <div className="hb-track">
                <i style={{ width: `${Math.max(1, (v / maxCh) * 100)}%` }} />
              </div>
            </li>
          ))}
          <li className="hb-total">
            <span>Total charges déductibles</span>
            <span className="num">{eur(totalCh)}</span>
          </li>
        </ul>
      )}
    </div>
  );
}
