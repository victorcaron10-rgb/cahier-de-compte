import { useMemo, useState } from 'react';
import { useApp } from '../app/context';
import { OpRow } from '../app/ui';
import { byKind, catOf, KIND_LABEL, KINDS } from '../core/categories';
import { formatNum, monthOf, monthTitle, yearOf } from '../core/dates';
import { byDateAsc, byDateDesc, deductible, isDone, isPlanned } from '../core/ledger';
import { eur } from '../core/money';
import { FREQ_LABEL } from '../core/schedule';
import type { Operation } from '../core/types';
import { confirmOperation, db } from '../db';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function groupByMonth(list: Operation[]) {
  const g: { key: string; title: string; ops: Operation[] }[] = [];
  for (const o of list) {
    const key = o.date.slice(0, 7);
    if (g[g.length - 1]?.key !== key) g.push({ key, title: monthTitle(yearOf(o.date), monthOf(o.date)), ops: [] });
    g[g.length - 1].ops.push(o);
  }
  return g;
}

export default function Journal() {
  const { ops, schedules, toast, openEntry, openSchedule } = useApp();
  const tab = window.location.hash.includes('prevu') ? 'prevu' : 'fait';
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');

  const done = useMemo(() => {
    const nq = norm(q.trim());
    return ops
      .filter(isDone)
      .filter((o) => !cat || o.categoryId === cat)
      .filter((o) => !nq || norm(`${catOf(o.categoryId).label} ${o.note} ${o.bankLabel ?? ''} ${eur(o.amount)} ${(o.amount / 100).toFixed(2)}`).includes(nq))
      .sort(byDateDesc);
  }, [ops, q, cat]);
  const planned = useMemo(() => ops.filter(isPlanned).sort(byDateAsc), [ops]);

  const confirm = async (id: string) => {
    await confirmOperation(id);
    toast({ msg: 'Confirmé', action: { label: 'Annuler', run: () => void db.operations.update(id, { status: 'planned' }) } });
  };

  return (
    <div className="page">
      <h1 className="title">Journal</h1>
      <div className="seg">
        <button className={tab === 'fait' ? 'on' : ''} onClick={() => (window.location.hash = '/journal')}>Passées</button>
        <button className={tab === 'prevu' ? 'on' : ''} onClick={() => (window.location.hash = '/journal/prevu')}>
          Prévues ({planned.length})
        </button>
      </div>

      {tab === 'fait' ? (
        <>
          <div className="filters">
            <input type="search" placeholder="Rechercher (libellé, note, montant)" value={q} onChange={(e) => setQ(e.target.value)} />
            <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie">
              <option value="">Toutes</option>
              {KINDS.map((k) => (
                <optgroup key={k} label={KIND_LABEL[k]}>
                  {byKind(k).map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          {done.length === 0 && <p className="muted empty">Aucune opération{q || cat ? ' pour ce filtre' : ''}.</p>}
          {groupByMonth(done).map((g) => {
            const rec = g.ops.filter((o) => catOf(o.categoryId).kind === 'recette').reduce((a, o) => a + o.amount, 0);
            const ch = g.ops.filter((o) => catOf(o.categoryId).kind === 'charge').reduce((a, o) => a + deductible(o), 0);
            return (
              <section key={g.key}>
                <div className="month-head">
                  <span>{g.title}</span>
                  {!cat && !q && (
                    <small>
                      <b className="pos">+{eur(rec)}</b> · <b className="neg">−{eur(ch)}</b>
                    </small>
                  )}
                </div>
                <ul className="list">
                  {g.ops.map((o) => (
                    <OpRow key={o.id} o={o} onOpen={() => openEntry(o)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      ) : (
        <>
          <h2 className="section">Échéanciers</h2>
          <ul className="list">
            {schedules
              .slice()
              .sort((a, b) => (a.start < b.start ? -1 : 1))
              .map((s) => {
                const left = ops.filter((o) => o.scheduleId === s.id && isPlanned(o)).length;
                return (
                  <li key={s.id}>
                    <button className="item" onClick={() => openSchedule(s.id)}>
                      <span className={'dot k-' + catOf(s.categoryId).kind} />
                      <span className="op-txt">
                        <b>{s.label}</b>
                        <small>
                          {s.count === 1 ? `le ${formatNum(s.start)}` : `${FREQ_LABEL[s.every].toLowerCase()} dès le ${formatNum(s.start)}`}
                          {s.count && s.count > 1 ? ` · ${s.count} échéances` : s.count === null ? ' · sans fin' : ''} · {left} à venir
                          {s.overrides && Object.keys(s.overrides).length > 0 ? ` · ${Object.keys(s.overrides).length} montant(s) particulier(s)` : ''}
                        </small>
                      </span>
                      <span className="op-amt neg">{eur(s.amount)}</span>
                    </button>
                  </li>
                );
              })}
          </ul>
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => openSchedule()}>
            + Programmer un prélèvement
          </button>

          <h2 className="section">À venir</h2>
          {planned.length === 0 && <p className="muted empty">Aucune opération prévue.</p>}
          {groupByMonth(planned).map((g) => (
            <section key={g.key}>
              <div className="month-head">
                <span>{g.title}</span>
                <small>{eur(g.ops.reduce((a, o) => a + (catOf(o.categoryId).kind === 'recette' ? -o.amount : o.amount), 0))}</small>
              </div>
              <ul className="list">
                {g.ops.map((o) => (
                  <OpRow key={o.id} o={o} onOpen={() => openEntry(o)} onConfirm={() => confirm(o.id)} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
