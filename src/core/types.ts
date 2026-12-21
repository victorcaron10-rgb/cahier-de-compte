import type { YMD } from './dates';
import type { Cents } from './money';

/**
 * Une opération du cahier de compte.
 * `amount` est dans le sens naturel de sa catégorie : positif = recette encaissée (soins)
 * ou dépense payée (autres catégories). Négatif = remboursement / avoir, qui vient en déduction
 * de sa catégorie (un remboursement d'achat ne compte jamais en recette).
 */
export interface Operation {
  id: string;
  date: YMD;
  amount: Cents;
  categoryId: string;
  note: string;
  /** 'planned' = prévue, pas encore passée sur le compte */
  status: 'done' | 'planned';
  /** mensualité de prêt : seuls les intérêts sont déductibles */
  loan?: boolean;
  /** dont intérêts (mensualité de prêt) */
  interest?: Cents | null;
  /** échéancier d'origine et rang de l'échéance */
  scheduleId?: string;
  occurrence?: number;
  /** libellé du relevé bancaire, quand l'opération vient d'un import */
  bankLabel?: string;
  createdAt: number;
  updatedAt: number;
  /** corbeille */
  deletedAt?: number;
}

export type Freq = 1 | 2 | 3 | 12; // mensuel, bimestriel, trimestriel, annuel

/** Échéancier : génère des opérations prévues. */
export interface Schedule {
  id: string;
  label: string;
  categoryId: string;
  amount: Cents;
  loan?: boolean;
  interest?: Cents | null;
  note: string;
  /** première échéance */
  start: YMD;
  /** tous les n mois */
  every: Freq;
  /** nombre d'échéances ; null = sans fin */
  count: number | null;
  /** montants particuliers : rang de l'échéance (0 = première) → montant (ex. dernier acompte différent) */
  overrides?: Record<number, Cents>;
  /** intérêts particuliers par échéance (prêt : tableau d'amortissement) */
  interestOverrides?: Record<number, Cents>;
  /** dates particulières par échéance (ex. URSSAF le 20 ou le 22 selon les mois) */
  dateOverrides?: Record<number, YMD>;
  createdAt: number;
}

/** Valeurs de calcul de la déclaration, par année. Tout est vide tant que l'utilisateur ne l'a pas saisi. */
export interface FiscalParams {
  /** plafond annuel de la sécurité sociale */
  pass: Cents | null;
  /** taux d'abattement en % (ex. 26) */
  abatRate: number | null;
  /** plancher de l'abattement en % du PASS */
  floorRate: number | null;
  /** plafond de l'abattement en % du PASS */
  ceilRate: number | null;
  /** taux de CSG-CRDS non déductible en % de l'assiette */
  csgRate: number | null;
  /** plafond annuel CESU retenu */
  cesuCap: Cents | null;
  /** dotation aux amortissements (chiffres TGS) */
  amortissements: Cents | null;
  /** mutuelle et prévoyance en contrats Madelin */
  madelin: boolean | null;
}

export const EMPTY_PARAMS = (): FiscalParams => ({
  pass: null,
  abatRate: null,
  floorRate: null,
  ceilRate: null,
  csgRate: null,
  cesuCap: null,
  amortissements: null,
  madelin: null,
});

export interface Settings {
  params: Record<string, FiscalParams>;
  createdAt: number;
  lastBackup?: number;
}

export const DEFAULT_SETTINGS = (now = Date.now()): Settings => ({ params: {}, createdAt: now });

export const paramsFor = (s: Settings, year: number): FiscalParams => ({ ...EMPTY_PARAMS(), ...(s.params[String(year)] ?? {}) });

/** Première année suivie : on repart de zéro au 1er janvier 2027. */
export const START_YEAR = 2027;

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
