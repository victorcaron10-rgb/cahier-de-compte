// CSV : lecture générique, import d'un relevé bancaire avec catégorie proposée, export des opérations.
import { CATEGORIES, catOf } from './categories';
import { diffDays, parseFrDate, type YMD } from './dates';
import { deductible } from './ledger';
import { num2, parseAmount, type Cents } from './money';
import type { Operation } from './types';

/** Détecte le séparateur (; , tabulation) sur les premières lignes. */
export function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n');
  const count = (d: string) => sample.split(d).length;
  return [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
}

/** Lit un CSV (guillemets, retours à la ligne entre guillemets, BOM). */
export function parseCSV(text: string, delim = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur !== '' || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''));
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();

// ── Relevé bancaire ─────────────────────────────────────────────────────

export interface BankMapping {
  /** index de la première ligne de données */
  first: number;
  date: number;
  label: number;
  /** colonne montant signé, ou -1 si débit / crédit séparés */
  amount: number;
  debit: number;
  credit: number;
}

/** Devine les colonnes d'un relevé (en-têtes usuels des banques françaises, sinon d'après le contenu). */
export function guessMapping(rows: string[][]): BankMapping {
  const m: BankMapping = { first: 0, date: -1, label: -1, amount: -1, debit: -1, credit: -1 };
  // ligne d'en-tête : la première qui contient « date » parmi les 15 premières
  const h = rows.slice(0, 15).findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /montant|d[ée]bit|cr[ée]dit|amount|somme/i.test(norm(c)) || /MONTANT|DEBIT|CREDIT/.test(norm(c))));
  if (h >= 0) {
    const hd = rows[h].map(norm);
    m.first = h + 1;
    const find = (re: RegExp, not?: RegExp) => hd.findIndex((c) => re.test(c) && !(not && not.test(c)));
    m.date = find(/DATE.*(OPE|COMPTA)/);
    if (m.date < 0) m.date = find(/DATE/, /VALEUR/);
    if (m.date < 0) m.date = find(/DATE/);
    m.label = find(/LIBELLE|DESCRIPTION|INTITULE|DETAIL|OPERATION|NATURE/, /DATE|TYPE/);
    m.debit = find(/DEBIT/);
    m.credit = find(/CREDIT/);
    m.amount = find(/MONTANT|AMOUNT|SOMME/);
    if (m.debit >= 0 && m.credit >= 0) m.amount = -1;
  }
  const data = rows.slice(m.first, m.first + 30);
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const share = (c: number, test: (s: string) => boolean) => data.filter((r) => r[c] !== undefined && r[c] !== '' && test(r[c])).length / Math.max(1, data.length);
  if (m.date < 0) for (let c = 0; c < cols && m.date < 0; c++) if (share(c, (s) => parseFrDate(s) !== null) > 0.8) m.date = c;
  if (m.amount < 0 && (m.debit < 0 || m.credit < 0)) {
    for (let c = cols - 1; c >= 0 && m.amount < 0; c--) if (c !== m.date && share(c, (s) => parseAmount(s) !== null && /\d/.test(s) && !parseFrDate(s)) > 0.8) m.amount = c;
  }
  if (m.label < 0) {
    // la colonne avec le texte le plus long
    let best = -1;
    let len = 0;
    for (let c = 0; c < cols; c++) {
      if ([m.date, m.amount, m.debit, m.credit].includes(c)) continue;
      const l = data.reduce((a, r) => a + (r[c]?.length ?? 0), 0);
      if (l > len) {
        len = l;
        best = c;
      }
    }
    m.label = best;
  }
  return m;
}

export interface BankLine {
  index: number;
  date: YMD;
  label: string;
  /** montant tel que sur le compte : positif = crédit, négatif = débit */
  bank: Cents;
}

export function readBankLines(rows: string[][], m: BankMapping): { lines: BankLine[]; skipped: number } {
  const lines: BankLine[] = [];
  let skipped = 0;
  rows.slice(m.first).forEach((r, i) => {
    const date = parseFrDate(r[m.date] ?? '');
    let bank: Cents | null = null;
    if (m.amount >= 0) bank = parseAmount(r[m.amount] ?? '');
    else {
      const d = parseAmount(r[m.debit] ?? '');
      const c = parseAmount(r[m.credit] ?? '');
      if (d !== null || c !== null) bank = (c ?? 0) - Math.abs(d ?? 0);
    }
    if (!date || bank === null || bank === 0) {
      skipped++;
      return;
    }
    lines.push({ index: i, date, label: (r[m.label] ?? '').replace(/\s+/g, ' ').trim(), bank });
  });
  return { lines, skipped };
}

/** Montant dans le sens de la catégorie : recette = crédit ; autre = débit. */
export const naturalAmount = (bank: Cents, categoryId: string): Cents => (catOf(categoryId).kind === 'recette' ? bank : -bank);

/** Clé d'apprentissage d'un libellé : sans chiffres, dates ni références. */
export function labelKey(label: string): string {
  return norm(label)
    .replace(/\d+/g, ' ')
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\b(PRLV|PRELEVEMENT|SEPA|VIR|VIREMENT|RECU|EMIS|CB|CARTE|FACTURE|DU|DE|LA|LE|REF|ECH|MANDAT|INST|INSTANTANE|X+)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

const RULES = CATEGORIES.flatMap((c) => (c.keywords ?? []).map((k) => ({ k, c }))).sort((a, b) => b.k.length - a.k.length);

export type Suggestion =
  | { type: 'new'; categoryId: string; why: 'appris' | 'mot-clé' | 'par défaut' }
  | { type: 'confirm'; opId: string; categoryId: string }
  | { type: 'duplicate'; opId: string; categoryId: string };

/**
 * Propose une catégorie pour une ligne de relevé.
 * 1. opération prévue du même montant à ±15 jours → la confirmer ;
 * 2. opération déjà saisie (même date, même montant) → doublon ;
 * 3. libellé déjà classé lors d'un import précédent ;
 * 4. mots-clés ; 5. crédit → soins, débit → non identifié.
 */
export function suggest(line: BankLine, ops: Operation[], learned: Map<string, string>, taken: Set<string>): Suggestion {
  const sameAmount = (o: Operation) => naturalAmount(line.bank, o.categoryId) === o.amount;
  const planned = ops
    .filter((o) => !o.deletedAt && o.status === 'planned' && !taken.has(o.id) && sameAmount(o) && Math.abs(diffDays(o.date, line.date)) <= 15)
    .sort((a, b) => Math.abs(diffDays(a.date, line.date)) - Math.abs(diffDays(b.date, line.date)))[0];
  if (planned) return { type: 'confirm', opId: planned.id, categoryId: planned.categoryId };
  const dup = ops.find((o) => !o.deletedAt && o.status === 'done' && !taken.has(o.id) && o.date === line.date && sameAmount(o));
  if (dup) return { type: 'duplicate', opId: dup.id, categoryId: dup.categoryId };

  const key = labelKey(line.label);
  const credit = line.bank > 0;
  const fits = (id: string) => (credit ? true : catOf(id).kind !== 'recette');
  const l = learned.get(key);
  if (l && fits(l)) return { type: 'new', categoryId: l, why: 'appris' };
  const text = ` ${norm(line.label)} `;
  const hits = RULES.filter((r) => text.includes(r.k) && fits(r.c.id));
  // crédit : une recette (CPAM, mutuelle…) l'emporte ; sinon remboursement d'une charge
  const hit = credit ? (hits.find((h) => h.c.kind === 'recette') ?? hits[0]) : hits[0];
  if (hit) return { type: 'new', categoryId: hit.c.id, why: 'mot-clé' };
  return { type: 'new', categoryId: credit ? 'soins' : 'non_identifie', why: 'par défaut' };
}

/** Libellés déjà classés : clé → catégorie la plus récente. */
export function learnedLabels(ops: Operation[]): Map<string, string> {
  const m = new Map<string, string>();
  [...ops]
    .filter((o) => o.bankLabel && !o.deletedAt)
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .forEach((o) => m.set(labelKey(o.bankLabel!), o.categoryId));
  return m;
}

// ── Export / restauration des opérations ────────────────────────────────

const HEAD = ['Date', 'Statut', 'Type', 'Catégorie', 'Montant', 'Mensualité de prêt', 'Dont intérêts', 'Part déductible', 'Note', 'Libellé banque', 'id', 'categorie_id', 'echeancier_id', 'echeance'];
const KIND_TXT = { recette: 'Recette', charge: 'Charge déductible', nonded: 'Non déductible', hors: 'Hors charges' };
const esc = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV des opérations (séparateur « ; », virgule décimale : s'ouvre tel quel dans Numbers / Excel). */
export function operationsToCSV(ops: Operation[]): string {
  const rows = [...ops]
    .filter((o) => !o.deletedAt)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt))
    .map((o) => {
      const c = catOf(o.categoryId);
      return [
        o.date.split('-').reverse().join('/'),
        o.status === 'done' ? 'Passée' : 'Prévue',
        KIND_TXT[c.kind],
        c.label,
        num2(o.amount),
        o.loan ? 'oui' : '',
        o.interest !== null && o.interest !== undefined ? num2(o.interest) : '',
        c.kind === 'charge' ? num2(deductible(o)) : '',
        o.note,
        o.bankLabel ?? '',
        o.id,
        o.categoryId,
        o.scheduleId ?? '',
        o.occurrence !== undefined ? String(o.occurrence) : '',
      ].map(esc).join(';');
    });
  return '﻿' + [HEAD.join(';'), ...rows].join('\r\n') + '\r\n';
}

/** Relit un CSV exporté par l'appli. Renvoie null si ce n'en est pas un. */
export function operationsFromCSV(text: string, now = Date.now()): Operation[] | null {
  const rows = parseCSV(text, ';');
  if (!rows.length) return null;
  const h = rows[0].map((c) => c.replace(/^﻿/, ''));
  const ix = (n: string) => h.indexOf(n);
  if (ix('id') < 0 || ix('categorie_id') < 0 || ix('Date') < 0 || ix('Montant') < 0) return null;
  const out: Operation[] = [];
  for (const r of rows.slice(1)) {
    const date = parseFrDate(r[ix('Date')] ?? '');
    const amount = parseAmount(r[ix('Montant')] ?? '');
    const cat = r[ix('categorie_id')];
    if (!date || amount === null || !CATEGORIES.some((c) => c.id === cat)) throw new Error(`Ligne illisible : ${r.join(' ; ')}`);
    const interest = parseAmount(r[ix('Dont intérêts')] ?? '');
    const sched = r[ix('echeancier_id')] ?? '';
    const occ = r[ix('echeance')] ?? '';
    out.push({
      id: r[ix('id')] || Math.random().toString(36).slice(2),
      date,
      amount,
      categoryId: cat,
      note: r[ix('Note')] ?? '',
      status: r[ix('Statut')] === 'Prévue' ? 'planned' : 'done',
      loan: r[ix('Mensualité de prêt')] === 'oui' || undefined,
      interest: interest,
      scheduleId: sched || undefined,
      occurrence: occ !== '' ? Number(occ) : undefined,
      bankLabel: r[ix('Libellé banque')] || undefined,
      createdAt: now,
      updatedAt: now,
    });
  }
  return out;
}
