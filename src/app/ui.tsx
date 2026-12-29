import { useEffect, useRef, useState, type ReactNode } from 'react';
import { catOf } from '../core/categories';
import { formatShort } from '../core/dates';
import { missingInterest } from '../core/ledger';
import { centsToField, eur, num2, parseAmount, type Cents } from '../core/money';
import type { Operation } from '../core/types';

const svg = (d: ReactNode, w = 2.2) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export const Icon = {
  home: svg(<path d="M3 11 12 4l9 7v9H3Z M9 20v-6h6v6" />),
  list: svg(<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />, 2.6),
  table: svg(<path d="M3 4h18v16H3Z M3 9h18M3 14h18M9 4v16" />),
  decl: svg(<path d="M6 2h9l4 4v16H6Z M14 2v5h5 M9 12h7M9 16h7" />),
  gear: svg(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>),
  check: svg(<path d="m4 12 5 5L20 6" />, 3.2),
  plus: svg(<path d="M12 4v16M4 12h16" />, 3),
  clock: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
};

export function Sheet({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className={'sheet ' + className} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="x" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Champ montant en euros (pavé décimal iOS). `null` = vide. */
export function MoneyField({ label, value, onChange, allowNegative = false, hint }: { label: string; value: Cents | null; onChange: (v: Cents | null) => void; allowNegative?: boolean; hint?: string }) {
  const [text, setText] = useState(centsToField(value));
  useEffect(() => {
    if (parseAmount(text) !== value) setText(centsToField(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <div className="money-in">
        <input
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            const t = e.target.value.replace(allowNegative ? /[^0-9.,\s-]/g : /[^0-9.,\s]/g, '');
            setText(t);
            onChange(t.trim() === '' ? null : parseAmount(t));
          }}
        />
        <i>€</i>
      </div>
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

/** Champ nombre (pourcentage) ; vide = null. Enregistre à la sortie du champ. */
export function PercentField({ label, value, onCommit }: { label: string; value: number | null; onCommit: (v: number | null) => void }) {
  const fmt = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));
  const [t, setT] = useState(fmt(value));
  const ref = useRef<HTMLInputElement>(null);
  // valeur changée ailleurs (bouton « reprendre les taux », restauration) : on suit
  useEffect(() => {
    if (document.activeElement !== ref.current) setT(fmt(value));
  }, [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <div className={'money-in' + (value === null ? ' empty' : '')}>
        <input
          ref={ref}
          inputMode="decimal"
          value={t}
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9.,]/g, '');
            setT(v);
            // enregistré à chaque frappe : sur iPhone, changer d'onglet ne déclenche pas toujours onBlur
            const n = v === '' ? null : Number(v.replace(',', '.'));
            if (n === null || Number.isFinite(n)) onCommit(n);
          }}
          onBlur={() => {
            const s = t.trim().replace(',', '.');
            const n = s === '' ? null : Number(s);
            if (n === null || (Number.isFinite(n) && n >= 0)) onCommit(n);
            else setT(value === null ? '' : String(value).replace('.', ','));
          }}
        />
        <i>%</i>
      </div>
    </label>
  );
}

/** Montant enregistré à chaque frappe, mis en forme à la sortie du champ ; vide = null. */
export function EuroSetting({ label, value, onCommit, hint }: { label: string; value: Cents | null; onCommit: (v: Cents | null) => void; hint?: string }) {
  const fmt = (v: Cents | null) => (v === null ? '' : num2(v));
  const [t, setT] = useState(fmt(value));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (document.activeElement !== ref.current) setT(fmt(value));
  }, [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <div className={'money-in' + (value === null ? ' empty' : '')}>
        <input
          ref={ref}
          inputMode="decimal"
          value={t}
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9.,\s\u00a0]/g, '');
            setT(v);
            const n = v.trim() === '' ? null : parseAmount(v);
            if (v.trim() === '' || n !== null) onCommit(n);
          }}
          onBlur={() => {
            if (t.trim() === '') return onCommit(null);
            const n = parseAmount(t);
            if (n !== null && n >= 0) {
              onCommit(n);
              setT(fmt(n));
            } else setT(fmt(value));
          }}
        />
        <i>€</i>
      </div>
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

/** Couleur de pastille par type de catégorie. */
export const kindClass = (categoryId: string) => 'k-' + catOf(categoryId).kind;

/** Ligne d'opération (journal, accueil). */
export function OpRow({ o, onOpen, onConfirm, showDate = true }: { o: Operation; onOpen: () => void; onConfirm?: () => void; showDate?: boolean }) {
  const c = catOf(o.categoryId);
  const sign = c.kind === 'recette' ? (o.amount >= 0 ? '+' : '−') : o.amount >= 0 ? '−' : '+';
  return (
    <li className={'op' + (o.status === 'planned' ? ' planned' : '')}>
      <button className="op-main" onClick={onOpen}>
        <span className={'dot ' + kindClass(o.categoryId)} />
        <span className="op-txt">
          <b>{c.label}</b>
          <small>
            {showDate && formatShort(o.date)}
            {showDate && (o.note || o.status === 'planned') ? ' · ' : ''}
            {o.status === 'planned' ? 'prévu' : ''}
            {o.status === 'planned' && o.note ? ' · ' : ''}
            {o.note}
            {o.loan && (missingInterest(o) ? <em> · intérêts à saisir</em> : ` · dont intérêts ${eur(o.interest ?? 0)}`)}
          </small>
        </span>
        <span className={'op-amt ' + (sign === '+' ? 'pos' : 'neg')}>
          {sign}
          {eur(Math.abs(o.amount))}
        </span>
      </button>
      {onConfirm && (
        <button className="confirm" onClick={onConfirm} aria-label={`Confirmer ${c.label} ${eur(o.amount)}`}>
          {Icon.check}
        </button>
      )}
    </li>
  );
}

export function Disclaimer() {
  return <p className="disclaimer">Estimation indicative : à faire valider par TGS avant toute déclaration.</p>;
}
