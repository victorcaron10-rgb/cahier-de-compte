import { useEffect, useMemo, useRef, useState } from 'react';
import { byKind, catOf, KIND_LABEL, KINDS } from '../core/categories';
import { addDays, formatLong } from '../core/dates';
import { categoriesByUsage } from '../core/ledger';
import { centsToField, eur, parseAmount } from '../core/money';
import type { Operation } from '../core/types';
import { restore, saveOperation, softDelete } from '../db';
import { useApp } from './context';
import { MoneyField, Sheet } from './ui';

const TOP = 8;

export default function EntrySheet({ initial, onClose }: { initial?: Partial<Operation>; onClose: () => void }) {
  const { ops, today, toast } = useApp();
  const editing = !!initial?.id;
  const planned = initial?.status === 'planned';
  const [amountText, setAmountText] = useState(initial?.amount !== undefined ? centsToField(Math.abs(initial.amount)) : '');
  const [refund, setRefund] = useState((initial?.amount ?? 0) < 0);
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null);
  const [date, setDate] = useState(initial?.date ?? today);
  const [note, setNote] = useState(initial?.note ?? '');
  const [loan, setLoan] = useState<boolean>(initial?.loan ?? false);
  const [interest, setInterest] = useState<number | null>(initial?.interest ?? null);
  const [showAll, setShowAll] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) amountRef.current?.focus();
  }, [editing]);

  const order = useMemo(() => categoriesByUsage(ops, today), [ops, today]);
  const top = order.slice(0, TOP);
  if (categoryId && !top.includes(categoryId)) top[TOP - 1] = categoryId;

  const cat = categoryId ? catOf(categoryId) : null;
  const isLoan = cat?.loan === 'always' ? true : cat?.loan === 'optional' ? loan : false;
  const cents = parseAmount(amountText);
  const valid = cents !== null && cents > 0 && !!categoryId && !!date;

  const pick = (id: string) => {
    setCategoryId(id);
    setShowAll(false);
    const c = catOf(id);
    if (c.loan === 'always') setLoan(true);
    else if (c.loan === 'optional' && !editing) {
      // reprend le dernier choix fait pour cette catégorie
      const last = ops.filter((o) => o.categoryId === id && !o.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      setLoan(!!last?.loan);
    }
  };

  const draft = () => ({
    ...(initial?.id ? { id: initial.id } : {}),
    date,
    amount: refund ? -cents! : cents!,
    categoryId: categoryId!,
    note: note.trim(),
    status: (initial?.status ?? 'done') as Operation['status'],
    loan: isLoan || undefined,
    interest: isLoan ? interest : undefined,
    scheduleId: initial?.scheduleId,
    occurrence: initial?.occurrence,
    bankLabel: initial?.bankLabel,
  });

  const save = async (confirm = false) => {
    if (!valid) return;
    const d = draft();
    const o = await saveOperation(confirm ? { ...d, status: 'done' } : d);
    onClose();
    toast({
      msg: confirm ? `Confirmé : ${catOf(o.categoryId).label}` : editing ? 'Modifié' : `${catOf(o.categoryId).label} · ${eur(Math.abs(o.amount))}`,
      action: editing ? undefined : { label: 'Annuler', run: () => void softDelete(o.id) },
    });
  };

  const remove = async () => {
    if (!initial?.id) return;
    await softDelete(initial.id);
    onClose();
    const id = initial.id;
    toast({ msg: planned ? 'Échéance écartée' : 'Opération supprimée', action: { label: 'Annuler', run: () => void restore(id) } });
  };

  const refundLabel = cat?.kind === 'recette' ? 'Montant en moins (rejet, indu)' : 'Remboursement / avoir (en déduction)';
  const title = planned ? 'Opération prévue' : editing ? 'Modifier' : 'Nouvelle opération';

  return (
    <Sheet title={title} onClose={onClose} className="entry">
      <div className={'amount-big' + (refund ? ' refund' : '')}>
        {refund && <span className="sign">−</span>}
        <input
          ref={amountRef}
          aria-label="Montant"
          inputMode="decimal"
          enterKeyHint="done"
          placeholder="0,00"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.,\s]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (valid) void save();
              else (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className="cur">€</span>
      </div>

      <div className="cat-grid">
        {(showAll ? [] : top).map((id) => (
          <button key={id} className={'cat ' + 'k-' + catOf(id).kind + (id === categoryId ? ' on' : '')} onClick={() => pick(id)}>
            {catOf(id).short}
          </button>
        ))}
        {!showAll && (
          <button className="cat more" onClick={() => setShowAll(true)}>
            Toutes…
          </button>
        )}
      </div>
      {showAll && (
        <div className="cat-all">
          {KINDS.map((k) => (
            <div key={k}>
              <p className="kicker">{KIND_LABEL[k]}</p>
              <div className="cat-grid">
                {byKind(k).map((c) => (
                  <button key={c.id} className={'cat k-' + c.kind + (c.id === categoryId ? ' on' : '')} onClick={() => pick(c.id)}>
                    {c.short}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {cat && (
        <p className="cat-chosen">
          <span className={'dot k-' + cat.kind} /> {cat.label} <span className="muted">· {KIND_LABEL[cat.kind].toLowerCase()}</span>
        </p>
      )}

      {cat?.loan && (
        <div className="loan">
          {cat.loan === 'optional' && (
            <label className="toggle">
              <input type="checkbox" checked={loan} onChange={(e) => setLoan(e.target.checked)} />
              <span>Mensualité de prêt (seuls les intérêts sont déductibles)</span>
            </label>
          )}
          {isLoan && (
            <MoneyField
              label="dont intérêts"
              value={interest}
              onChange={setInterest}
              hint={interest === null ? 'À renseigner : sans les intérêts, rien n’est déduit.' : cents ? `Capital non déductible : ${eur(cents - interest)}` : undefined}
            />
          )}
        </div>
      )}

      <div className="date-row">
        <button className={date === today ? 'on' : ''} onClick={() => setDate(today)}>Aujourd’hui</button>
        <button className={date === addDays(today, -1) ? 'on' : ''} onClick={() => setDate(addDays(today, -1))}>Hier</button>
        <input type="date" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>
      <p className="small muted date-long">{formatLong(date)}</p>

      <label className="toggle">
        <input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />
        <span>{refundLabel}</span>
      </label>

      <label className="field" style={{ marginTop: 10 }}>
        <span>Note (facultatif)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {initial?.bankLabel && <p className="small muted">Relevé : {initial.bankLabel}</p>}

      <div className="sheet-actions">
        {planned ? (
          <>
            <button className="btn primary block" disabled={!valid} onClick={() => save(true)}>
              Passé sur le compte
            </button>
            <div className="row-actions">
              <button className="btn small" disabled={!valid} onClick={() => save(false)}>Garder en prévu</button>
              <button className="btn small danger" onClick={remove}>Écarter</button>
            </div>
          </>
        ) : (
          <>
            <button className="btn primary block" disabled={!valid} onClick={() => save(false)}>
              Enregistrer
            </button>
            {editing && (
              <button className="link danger-link" onClick={remove}>
                Supprimer l’opération
              </button>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
