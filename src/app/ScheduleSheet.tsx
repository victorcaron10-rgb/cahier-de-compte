import { useState } from 'react';
import { byKind, catOf, KIND_LABEL, KINDS } from '../core/categories';
import { formatNum } from '../core/dates';
import { centsToField, eur, parseAmount, type Cents } from '../core/money';
import { amountAt, horizon, occurrenceDates } from '../core/schedule';
import { uid, type Freq, type Schedule } from '../core/types';
import { deleteSchedule, saveSchedule } from '../db';
import { useApp } from './context';
import { MoneyField, Sheet } from './ui';

/** Montant d'une échéance : vide = montant habituel. */
function OccurrenceAmount({ value, base, onChange }: { value: Cents | undefined; base: Cents; onChange: (v: Cents | undefined) => void }) {
  const [t, setT] = useState(centsToField(value));
  return (
    <div className={'occ-in' + (value !== undefined ? ' set' : '')}>
      <input
        inputMode="decimal"
        aria-label="Montant de l’échéance"
        placeholder={centsToField(base)}
        value={t}
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9.,\s]/g, '');
          setT(v);
          const n = parseAmount(v);
          onChange(v.trim() === '' || n === null || n <= 0 ? undefined : n);
        }}
      />
      <i>€</i>
    </div>
  );
}

export default function ScheduleSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { schedules, ops, today, toast } = useApp();
  const prev = schedules.find((s) => s.id === id);
  const [s, setS] = useState<Schedule>(
    prev ?? { id: uid(), label: '', categoryId: 'urssaf', amount: 0, note: '', start: today, every: 1, count: 12, createdAt: Date.now() },
  );
  const [once, setOnce] = useState(prev?.count === 1);
  const [countText, setCountText] = useState(prev ? (prev.count === null ? '' : String(prev.count)) : '12');
  const set = (p: Partial<Schedule>) => setS((x) => ({ ...x, ...p }));
  const cat = catOf(s.categoryId);
  const isLoan = cat.loan === 'always' || (cat.loan === 'optional' && !!s.loan);

  const count = once ? 1 : countText.trim() === '' ? null : Math.max(1, Math.floor(Number(countText)) || 1);
  const base: Schedule = { ...s, count, loan: isLoan || undefined, interest: isLoan ? (s.interest ?? null) : undefined, label: s.label.trim() || cat.label };
  const dates = occurrenceDates(base, horizon(today));
  // montants particuliers : seulement ceux qui existent encore et diffèrent du montant habituel
  const kept = Object.entries(s.overrides ?? {}).filter(([n, v]) => Number(n) < dates.length && v !== s.amount);
  const final: Schedule = { ...base, overrides: kept.length ? Object.fromEntries(kept) : undefined };
  const total = dates.reduce((a, _, n) => a + amountAt(final, n), 0);
  const [showList, setShowList] = useState(kept.length > 0);
  const doneOcc = new Set(prev ? ops.filter((o) => o.scheduleId === prev.id && o.status === 'done' && !o.deletedAt).map((o) => o.occurrence) : []);
  const setOverride = (n: number, v: Cents | undefined) =>
    setS((x) => {
      const o = { ...(x.overrides ?? {}) };
      if (v === undefined) delete o[n];
      else o[n] = v;
      return { ...x, overrides: o };
    });
  const valid = s.amount > 0 && !!s.start;
  const confirmedCount = prev ? ops.filter((o) => o.scheduleId === prev.id && o.status === 'done' && !o.deletedAt).length : 0;

  const save = async () => {
    await saveSchedule(final, today);
    onClose();
    toast({ msg: `Échéancier enregistré : ${dates.length} échéance${dates.length > 1 ? 's' : ''}, ${eur(total)}` });
  };

  return (
    <Sheet title={prev ? 'Échéancier' : 'Programmer'} onClose={onClose}>
      <label className="field">
        <span>Catégorie</span>
        <select value={s.categoryId} onChange={(e) => set({ categoryId: e.target.value, loan: catOf(e.target.value).loan === 'always' || undefined })}>
          {KINDS.map((k) => (
            <optgroup key={k} label={KIND_LABEL[k]}>
              {byKind(k).map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Libellé</span>
        <input value={s.label} placeholder={cat.label} onChange={(e) => set({ label: e.target.value })} />
      </label>
      <MoneyField label="Montant de chaque échéance" value={s.amount || null} onChange={(v) => set({ amount: v ?? 0 })} />
      {cat.loan === 'optional' && (
        <label className="toggle">
          <input type="checkbox" checked={!!s.loan} onChange={(e) => set({ loan: e.target.checked || undefined })} />
          <span>Mensualité de prêt</span>
        </label>
      )}
      {isLoan && (
        <MoneyField label="dont intérêts (si connu)" value={s.interest ?? null} onChange={(v) => set({ interest: v })} hint="Les intérêts changent chaque mois : tu pourras les corriger à la confirmation." />
      )}
      <label className="field">
        <span>Première échéance</span>
        <input type="date" value={s.start} onChange={(e) => e.target.value && set({ start: e.target.value })} />
      </label>
      <div className="seg seg-wrap" style={{ marginBottom: 12 }}>
        {([['Une fois', 0], ['Mensuel', 1], ['2 mois', 2], ['Trimestriel', 3], ['Annuel', 12]] as [string, number][]).map(([l, f]) => (
          <button
            key={l}
            className={(f === 0 ? once : !once && s.every === f) ? 'on' : ''}
            onClick={() => {
              setOnce(f === 0);
              if (f) set({ every: f as Freq });
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {!once && (
        <label className="field">
          <span>Nombre d’échéances (vide = sans fin)</span>
          <input inputMode="numeric" value={countText} onChange={(e) => setCountText(e.target.value.replace(/\D/g, ''))} />
        </label>
      )}
      <label className="field">
        <span>Note</span>
        <input value={s.note} onChange={(e) => set({ note: e.target.value })} />
      </label>

      {valid && dates.length > 0 && (
        <div className="sched-preview">
          <p className="small" style={{ margin: 0 }}>
            {dates.length} échéance{dates.length > 1 ? 's' : ''} du {formatNum(dates[0])} au {formatNum(dates[dates.length - 1])}
            {count === null ? ' (prolongé automatiquement)' : ''} · total <b>{eur(total)}</b>
            {kept.length > 0 ? ` · ${kept.length} montant${kept.length > 1 ? 's' : ''} particulier${kept.length > 1 ? 's' : ''}` : ''}
          </p>
          {dates.length > 1 && (
            <button className="link" onClick={() => setShowList(!showList)}>
              {showList ? 'Masquer les échéances' : 'Un montant différent pour certaines échéances ?'}
            </button>
          )}
          {showList && dates.length > 1 && (
            <>
              <p className="small muted" style={{ margin: '0 0 4px' }}>Laisse vide pour garder {eur(s.amount)}.</p>
              <ul className="occ-list">
                {dates.map((d, n) => (
                  <li key={n}>
                    <span>{formatNum(d)}</span>
                    {doneOcc.has(n) ? (
                      <span className="muted small">déjà passée</span>
                    ) : (
                      <OccurrenceAmount key={`${n}-${s.amount}`} value={s.overrides?.[n]} base={s.amount} onChange={(v) => setOverride(n, v)} />
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {confirmedCount > 0 && <p className="small muted">{confirmedCount} échéance(s) déjà passée(s) sur le compte : elles ne sont pas modifiées.</p>}

      <div className="sheet-actions">
        <button className="btn primary block" disabled={!valid} onClick={save}>
          Enregistrer
        </button>
        {prev && (
          <button
            className="link danger-link"
            onClick={async () => {
              if (!confirm('Supprimer cet échéancier et ses échéances encore prévues ? Les échéances déjà passées sur le compte restent.')) return;
              await deleteSchedule(prev.id);
              onClose();
              toast({ msg: 'Échéancier supprimé' });
            }}
          >
            Supprimer l’échéancier
          </button>
        )}
      </div>
    </Sheet>
  );
}
