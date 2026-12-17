import { useState } from 'react';
import { byKind, catOf, KIND_LABEL, KINDS } from '../core/categories';
import { formatNum } from '../core/dates';
import { eur } from '../core/money';
import { horizon, occurrenceDates } from '../core/schedule';
import { uid, type Freq, type Schedule } from '../core/types';
import { deleteSchedule, saveSchedule } from '../db';
import { useApp } from './context';
import { MoneyField, Sheet } from './ui';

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
  const final: Schedule = { ...s, count, loan: isLoan || undefined, interest: isLoan ? (s.interest ?? null) : undefined, label: s.label.trim() || cat.label };
  const dates = occurrenceDates(final, horizon(today));
  const valid = s.amount > 0 && !!s.start;
  const confirmedCount = prev ? ops.filter((o) => o.scheduleId === prev.id && o.status === 'done' && !o.deletedAt).length : 0;

  const save = async () => {
    await saveSchedule(final, today);
    onClose();
    toast({ msg: `Échéancier enregistré : ${dates.length} échéance${dates.length > 1 ? 's' : ''}` });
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
        {([['Une fois', 0], ['Mensuel', 1], ['Trimestriel', 3], ['Annuel', 12]] as [string, number][]).map(([l, f]) => (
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
        <p className="small sched-preview">
          {dates.length} échéance{dates.length > 1 ? 's' : ''} de {eur(s.amount)} du {formatNum(dates[0])} au {formatNum(dates[dates.length - 1])}
          {count === null ? ' (prolongé automatiquement)' : ''} · total {eur(s.amount * dates.length)}
        </p>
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
