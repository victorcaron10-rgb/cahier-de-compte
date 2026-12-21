// Échéanciers → opérations prévues.
import { addMonths, yearOf, type YMD } from './dates';
import type { Cents } from './money';
import type { Operation, Schedule } from './types';
import { uid } from './types';

/** Les échéanciers sans fin sont générés jusqu'au 31 décembre de l'année suivante. */
export const horizon = (today: YMD) => `${yearOf(today) + 1}-12-31`;

export function occurrenceDate(s: Schedule, n: number): YMD {
  return s.dateOverrides?.[n] ?? addMonths(s.start, n * s.every, Number(s.start.slice(8, 10)));
}

/** Montant de l'échéance n (montant particulier s'il y en a un). */
export const amountAt = (s: Schedule, n: number): Cents => s.overrides?.[n] ?? s.amount;

export function occurrenceDates(s: Schedule, until: YMD): YMD[] {
  const out: YMD[] = [];
  // échéancier à durée fixe : toutes les échéances ; sans fin : jusqu'à `until`
  for (let n = 0; n < 600 && (s.count === null || n < s.count); n++) {
    const d = occurrenceDate(s, n);
    if (s.count === null && d > until) break;
    out.push(d);
  }
  return out;
}

/** Opérations prévues manquantes pour un échéancier (les échéances déjà présentes, confirmées ou écartées, ne sont pas recréées). */
export function missingOccurrences(s: Schedule, existing: Operation[], today: YMD, now = Date.now()): Operation[] {
  const have = new Set(existing.filter((o) => o.scheduleId === s.id).map((o) => o.occurrence));
  return occurrenceDates(s, horizon(today))
    .map((date, n) => ({ date, n }))
    .filter(({ n }) => !have.has(n))
    .map(({ date, n }) => ({
      id: uid(),
      date,
      amount: amountAt(s, n),
      categoryId: s.categoryId,
      note: s.label + (s.note ? ` · ${s.note}` : ''),
      status: 'planned' as const,
      loan: s.loan,
      interest: s.loan ? (s.interestOverrides?.[n] ?? s.interest ?? null) : undefined,
      scheduleId: s.id,
      occurrence: n,
      createdAt: now,
      updatedAt: now,
    }));
}

export const FREQ_LABEL: Record<number, string> = { 1: 'Tous les mois', 2: 'Tous les 2 mois', 3: 'Tous les trimestres', 12: 'Tous les ans' };
