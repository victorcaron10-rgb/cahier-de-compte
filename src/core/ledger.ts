// Agrégats du cahier de compte : par catégorie, par mois, par année. Logique pure.
import { CATEGORIES, catOf, type Kind } from './categories';
import { monthOf, yearOf, type YMD } from './dates';
import type { Cents } from './money';
import type { Operation } from './types';

export const live = (o: Operation) => !o.deletedAt;
export const isDone = (o: Operation) => !o.deletedAt && o.status === 'done';
export const isPlanned = (o: Operation) => !o.deletedAt && o.status === 'planned';

/** Part déductible d'une opération. Prêt : seuls les intérêts. */
export function deductible(o: Operation): Cents {
  if (catOf(o.categoryId).kind === 'charge' && o.loan) return o.interest ?? 0;
  return o.amount;
}
/** Capital d'emprunt remboursé (non déductible). */
export const capital = (o: Operation): Cents => (catOf(o.categoryId).kind === 'charge' && o.loan ? o.amount - (o.interest ?? 0) : 0);

/** Mensualité de prêt sans les intérêts renseignés. */
export const missingInterest = (o: Operation) => catOf(o.categoryId).kind === 'charge' && !!o.loan && (o.interest === null || o.interest === undefined);

export type Row = number[]; // 12 mois, en centimes
const zero = (): Row => Array(12).fill(0);
export const sum = (r: Row) => r.reduce((a, b) => a + b, 0);

export interface YearGrid {
  /** par catégorie : charges = part déductible ; autres = montant */
  byCat: Record<string, Row>;
  /** capital d'emprunt remboursé (non déductible) */
  capital: Row;
  recettes: Row;
  charges: Row;
  benefice: Row;
  nonded: Row;
  hors: Row;
}

/** Tableau d'une année. `withPlanned` ajoute les opérations prévues. */
export function yearGrid(ops: Operation[], year: number, withPlanned = false): YearGrid {
  const byCat: Record<string, Row> = Object.fromEntries(CATEGORIES.map((c) => [c.id, zero()]));
  const cap = zero();
  for (const o of ops) {
    if (o.deletedAt || yearOf(o.date) !== year) continue;
    if (o.status === 'planned' && !withPlanned) continue;
    const m = monthOf(o.date);
    const id = catOf(o.categoryId).id;
    byCat[id][m] += deductible(o);
    cap[m] += capital(o);
  }
  const kindRow = (k: Kind) => {
    const r = zero();
    for (const c of CATEGORIES) if (c.kind === k) byCat[c.id].forEach((v, i) => (r[i] += v));
    return r;
  };
  const recettes = kindRow('recette');
  const charges = kindRow('charge');
  const nonded = kindRow('nonded');
  nonded.forEach((_, i) => (nonded[i] += cap[i]));
  return { byCat, capital: cap, recettes, charges, benefice: recettes.map((r, i) => r - charges[i]), nonded, hors: kindRow('hors') };
}

/** Totaux recettes / charges / bénéfice sur un intervalle de dates (inclus). */
export function totals(ops: Operation[], from: YMD, to: YMD) {
  let recettes = 0;
  let charges = 0;
  let nonded = 0;
  let hors = 0;
  for (const o of ops) {
    if (!isDone(o) || o.date < from || o.date > to) continue;
    const k = catOf(o.categoryId).kind;
    if (k === 'recette') recettes += o.amount;
    else if (k === 'charge') {
      charges += deductible(o);
      nonded += capital(o);
    } else if (k === 'nonded') nonded += o.amount;
    else hors += o.amount;
  }
  return { recettes, charges, benefice: recettes - charges, nonded, hors };
}

/** Nombre de mois complets écoulés dans l'année (0 à 12). */
export function monthsElapsed(year: number, today: YMD): number {
  const ty = yearOf(today);
  if (year < ty) return 12;
  if (year > ty) return 0;
  return monthOf(today);
}

/**
 * Projection d'une catégorie sur l'année.
 * - mois écoulés : le réel ;
 * - mois restants (dont le mois en cours) : la moyenne des mois écoulés, ou le réel + prévu du mois
 *   s'il est plus élevé ; pour une catégorie avec échéancier (CARPIMKO…), le réel + prévu tel quel.
 */
export function projectRow(done: Row, planned: Row, elapsed: number, scheduled: boolean): Cents {
  let total = 0;
  for (let m = 0; m < elapsed; m++) total += done[m];
  const avg = elapsed > 0 ? Math.round(total / elapsed) : 0;
  for (let m = elapsed; m < 12; m++) {
    const known = done[m] + planned[m];
    total += scheduled || elapsed === 0 ? known : Math.max(known, avg);
  }
  return total;
}

export interface CatYear {
  /** réel à date (opérations passées sur le compte) */
  actual: Cents;
  /** projection sur l'année complète */
  projected: Cents;
}

/** Réel et projection par catégorie (part déductible pour les charges). */
export function yearByCategory(ops: Operation[], year: number, today: YMD, value: (o: Operation) => Cents = deductible): Record<string, CatYear> {
  const done: Record<string, Row> = {};
  const planned: Record<string, Row> = {};
  const scheduled = new Set<string>();
  for (const c of CATEGORIES) {
    done[c.id] = zero();
    planned[c.id] = zero();
  }
  for (const o of ops) {
    if (o.deletedAt || yearOf(o.date) !== year) continue;
    const id = catOf(o.categoryId).id;
    if (o.scheduleId) scheduled.add(id);
    (o.status === 'done' ? done : planned)[id][monthOf(o.date)] += value(o);
  }
  const el = monthsElapsed(year, today);
  return Object.fromEntries(
    CATEGORIES.map((c) => [c.id, { actual: sum(done[c.id]), projected: projectRow(done[c.id], planned[c.id], el, scheduled.has(c.id)) }]),
  );
}

/** Charges prévues (non encore confirmées) d'ici la fin de l'année. */
export function plannedToYearEnd(ops: Operation[], year: number) {
  let charges = 0;
  let other = 0;
  let count = 0;
  for (const o of ops) {
    if (!isPlanned(o) || yearOf(o.date) !== year) continue;
    const k = catOf(o.categoryId).kind;
    if (k === 'charge') {
      charges += o.amount;
      count++;
    } else if (k !== 'recette') other += o.amount;
  }
  return { charges, other, count };
}

/** Catégories classées par fréquence d'usage (365 derniers jours), puis ordre par défaut. */
export function categoriesByUsage(ops: Operation[], today: YMD): string[] {
  const from = `${yearOf(today) - 1}${today.slice(4)}`;
  const n: Record<string, number> = {};
  for (const o of ops) {
    if (o.deletedAt || o.status !== 'done' || o.scheduleId || o.date < from) continue;
    n[o.categoryId] = (n[o.categoryId] ?? 0) + 1;
  }
  return CATEGORIES.map((c, i) => ({ id: c.id, i, n: n[c.id] ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.id);
}

export const byDateDesc = (a: Operation, b: Operation) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt);
export const byDateAsc = (a: Operation, b: Operation) => -byDateDesc(a, b);
