// Estimation de la déclaration (2035 + revenu à déclarer à l'URSSAF et à la CARPIMKO).
// Estimation indicative, à faire valider par le comptable.
import { CATEGORIES } from './categories';
import type { YMD } from './dates';
import { yearByCategory } from './ledger';
import type { Cents } from './money';
import type { FiscalParams, Operation } from './types';

export interface Figures {
  recettes: Cents;
  /** charges d'exploitation : charges déductibles hors URSSAF, CARPIMKO (et mutuelle / prévoyance si Madelin) */
  chargesExploit: Cents;
  amortissements: Cents;
  /** revenu brut social = recettes − charges d'exploitation − amortissements */
  rbs: Cents;
  abattement: Cents | null;
  assiette: Cents | null;
  urssaf: Cents;
  carpimko: Cents;
  csgNonDed: Cents | null;
  benefice: Cents | null;
  per: Cents;
  madelin: Cents;
  cesu: Cents;
  cesuRetenu: Cents | null;
  revenuImposable: Cents | null;
}

export interface Estimate {
  actual: Figures;
  projected: Figures;
  /** valeurs de calcul manquantes */
  missing: string[];
  /** remarques (Madelin non précisé…) */
  notes: string[];
}

const pctOf = (c: Cents, rate: number) => Math.round((c * rate) / 100);

export function figures(cat: Record<string, Cents>, p: FiscalParams): Figures {
  const madelinCats = CATEGORIES.filter((c) => c.madelin).map((c) => c.id);
  const excluded = new Set(['urssaf', 'carpimko', ...(p.madelin === true ? madelinCats : [])]);
  const recettes = CATEGORIES.filter((c) => c.kind === 'recette').reduce((a, c) => a + cat[c.id], 0);
  const chargesExploit = CATEGORIES.filter((c) => c.kind === 'charge' && !excluded.has(c.id)).reduce((a, c) => a + cat[c.id], 0);
  const amortissements = p.amortissements ?? 0;
  const rbs = recettes - chargesExploit - amortissements;

  let abattement: Cents | null = null;
  let assiette: Cents | null = null;
  if (p.pass !== null && p.abatRate !== null && p.floorRate !== null && p.ceilRate !== null) {
    const floor = pctOf(p.pass, p.floorRate);
    const ceil = pctOf(p.pass, p.ceilRate);
    abattement = Math.min(ceil, Math.max(floor, pctOf(rbs, p.abatRate)));
    assiette = Math.max(0, rbs - abattement);
  }
  const urssaf = cat.urssaf;
  const carpimko = cat.carpimko;
  const csgNonDed = assiette !== null && p.csgRate !== null ? pctOf(assiette, p.csgRate) : null;
  const benefice = csgNonDed !== null ? rbs - urssaf - carpimko + csgNonDed : null;

  const per = cat.per;
  const madelin = p.madelin === true ? madelinCats.reduce((a, id) => a + cat[id], 0) : 0;
  const cesu = cat.cesu;
  const cesuRetenu = cesu <= 0 ? 0 : p.cesuCap !== null ? Math.min(cesu, p.cesuCap) : null;
  const revenuImposable = benefice !== null && cesuRetenu !== null ? benefice - per - madelin - cesuRetenu : null;

  return { recettes, chargesExploit, amortissements, rbs, abattement, assiette, urssaf, carpimko, csgNonDed, benefice, per, madelin, cesu, cesuRetenu, revenuImposable };
}

export function missingParams(p: FiscalParams, year: number, cesuUsed: boolean): string[] {
  const m: string[] = [];
  if (p.pass === null) m.push(`PASS ${year}`);
  if (p.abatRate === null) m.push("taux d'abattement");
  if (p.floorRate === null) m.push("plancher de l'abattement");
  if (p.ceilRate === null) m.push("plafond de l'abattement");
  if (p.csgRate === null) m.push('taux de CSG-CRDS non déductible');
  if (cesuUsed && p.cesuCap === null) m.push('plafond CESU');
  return m;
}

export function estimate(ops: Operation[], year: number, today: YMD, p: FiscalParams): Estimate {
  const cats = yearByCategory(ops, year, today);
  const actual = figures(Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.actual])), p);
  const projected = figures(Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v.projected])), p);
  const notes: string[] = [];
  if (p.madelin === null) notes.push('Contrats Madelin non précisés : mutuelle et prévoyance restent dans les charges d’exploitation.');
  if (p.amortissements === null) notes.push('Amortissements non renseignés (chiffres TGS) : comptés à 0.');
  return { actual, projected, missing: missingParams(p, year, projected.cesu > 0), notes };
}
