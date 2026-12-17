// Tous les montants sont stockés en centimes (entiers) : aucune erreur d'arrondi.
export type Cents = number;

const fmt = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const fmt0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const fmtN = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Intl met une espace fine insécable entre les milliers : on garde une espace insécable classique,
// mieux rendue partout (1 234,56 €).
const clean = (s: string) => s.replace(/ /g, ' ');

/** 1 234,56 € */
export const eur = (c: Cents) => clean(fmt.format(c / 100));
/** 1 235 € (arrondi, pour les graphiques) */
export const eur0 = (c: Cents) => clean(fmt0.format(c / 100));
/** 1 234,56 (sans symbole, pour les tableaux et le CSV) */
export const num2 = (c: Cents) => clean(fmtN.format(c / 100));
/** Montant signé pour l'affichage : +1 234,56 € / −12,00 € */
export const eurSigned = (c: Cents) => (c > 0 ? '+' : c < 0 ? '−' : '') + eur(Math.abs(c));

/**
 * Lit un montant saisi ou issu d'un relevé : « 1 234,56 », « -12.3 », « 1.234,56 », « 1,234.56 », « 12,30 € ».
 * Renvoie des centimes, ou null si illisible.
 */
export function parseAmount(raw: string): Cents | null {
  let s = String(raw).trim().replace(/^"|"$/g, '').replace(/[\s  €]/g, '').replace(/EUR$/i, '');
  if (s === '') return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('-') || s.startsWith('−')) {
    neg = !neg;
    s = s.slice(1);
  }
  if (s.endsWith('-')) {
    neg = !neg;
    s = s.slice(0, -1);
  }
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // le dernier séparateur est le séparateur décimal
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) && s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (lastDot >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s) && s.split('.').length > 2) {
    s = s.replace(/\./g, '');
  }
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return null;
  const n = Math.round(Number(s) * 100);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** Pourcentage saisi (« 26 », « 1,76 ») → nombre, ou null. */
export function parsePercent(raw: string): number | null {
  const s = raw.trim().replace(',', '.').replace('%', '').trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const pct = (n: number) => String(n).replace('.', ',') + ' %';
/** Centimes → texte de champ (« 120,00 ») */
export const centsToField = (c: Cents | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));
