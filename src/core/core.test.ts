// Tests de la logique, sur des données fictives en mémoire uniquement.
import { describe, expect, it } from 'vitest';
import { parseBackup } from './backup';
import { guessMapping, labelKey, learnedLabels, operationsFromCSV, operationsToCSV, parseCSV, readBankLines, suggest } from './csv';
import { addMonths, parseFrDate } from './dates';
import { estimate, figures } from './fiscal';
import { deductible, monthsElapsed, plannedToYearEnd, projectRow, yearGrid } from './ledger';
import { eur, parseAmount } from './money';
import { missingOccurrences, occurrenceDates } from './schedule';
import { EMPTY_PARAMS, type FiscalParams, type Operation, type Schedule } from './types';

// Échéancier fictif : 9 acomptes de 500 € puis un dernier de 480 €, le 10 du mois.
const SCHED = (): Schedule[] => [
  { id: 'a', label: 'Acomptes', categoryId: 'carpimko', amount: 50_000, note: '', start: '2027-01-10', every: 1, count: 9, createdAt: 0 },
  { id: 'b', label: 'Dernier acompte', categoryId: 'carpimko', amount: 48_000, note: '', start: '2027-10-10', every: 1, count: 1, createdAt: 0 },
];

let n = 0;
const op = (date: string, categoryId: string, amount: number, extra: Partial<Operation> = {}): Operation => ({
  id: 'o' + n++,
  date,
  categoryId,
  amount,
  note: '',
  status: 'done',
  createdAt: n,
  updatedAt: n,
  ...extra,
});

describe('montants', () => {
  it('formate en euros à la française', () => {
    expect(eur(123456)).toBe('1 234,56 €');
    expect(eur(-1200)).toBe('-12,00 €');
  });
  it('lit les formats usuels', () => {
    expect(parseAmount('1 234,56')).toBe(123456);
    expect(parseAmount('-12.3')).toBe(-1230);
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('1,234.56')).toBe(123456);
    expect(parseAmount('500,00 €')).toBe(50000);
    expect(parseAmount('+45')).toBe(4500);
    expect(parseAmount('12,5')).toBe(1250);
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
});

describe('dates', () => {
  it('ajoute des mois en gardant le jour', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-01-31', 2, 31)).toBe('2027-03-31');
    expect(addMonths('2027-11-10', 3)).toBe('2028-02-10');
  });
  it('lit les dates de relevé', () => {
    expect(parseFrDate('10/02/2027')).toBe('2027-02-10');
    expect(parseFrDate('10/02/27')).toBe('2027-02-10');
    expect(parseFrDate('2027-02-10')).toBe('2027-02-10');
    expect(parseFrDate('31/02/2027')).toBeNull();
  });
});

describe('échéanciers', () => {
  it('9 × 500 € puis 480 € en octobre, le 10, total 4 980 €', () => {
    const all = SCHED().flatMap((s) => missingOccurrences(s, [], '2026-12-17'));
    expect(all).toHaveLength(10);
    expect(all.every((o) => o.date.endsWith('-10') && o.status === 'planned')).toBe(true);
    expect(all.map((o) => o.date.slice(5, 7))).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
    expect(all.reduce((a, o) => a + o.amount, 0)).toBe(498_000);
  });
  it('ne recrée pas une échéance confirmée ou écartée', () => {
    const s = SCHED()[0];
    const first = missingOccurrences(s, [], '2027-01-01');
    const kept = [{ ...first[0], status: 'done' as const }, { ...first[1], deletedAt: 1 }];
    expect(missingOccurrences(s, kept, '2027-01-01')).toHaveLength(7);
  });
  it('un seul échéancier avec un montant particulier pour une échéance', () => {
    const s: Schedule = { id: 'c', label: 'Acomptes', categoryId: 'carpimko', amount: 50_000, note: '', start: '2027-01-10', every: 1, count: 10, overrides: { 9: 48_000 }, createdAt: 0 };
    const all = missingOccurrences(s, [], '2026-12-17');
    expect(all.map((o) => o.amount)).toEqual([...Array(9).fill(50_000), 48_000]);
    expect(all.reduce((a, o) => a + o.amount, 0)).toBe(498_000);
  });
  it('échéancier tous les 2 mois', () => {
    const s: Schedule = { id: 'b', label: 'Assurance', categoryId: 'rcp', amount: 1_000, note: '', start: '2027-01-06', every: 2, count: 3, createdAt: 0 };
    expect(missingOccurrences(s, [], '2026-12-17').map((o) => o.date)).toEqual(['2027-01-06', '2027-03-06', '2027-05-06']);
  });
  it('dates et intérêts particuliers par échéance', () => {
    const s: Schedule = { id: 'p', label: 'Prêt', categoryId: 'pret_patientele', amount: 40_000, loan: true, interest: null, note: '', start: '2027-01-20', every: 1, count: 3, dateOverrides: { 1: '2027-02-22' }, interestOverrides: { 0: 5_000, 1: 4_900, 2: 4_800 }, createdAt: 0 };
    const all = missingOccurrences(s, [], '2026-12-17');
    expect(all.map((o) => [o.date, o.interest])).toEqual([['2027-01-20', 5_000], ['2027-02-22', 4_900], ['2027-03-20', 4_800]]);
  });
  it('échéancier sans fin : jusqu’à fin de l’année suivante', () => {
    const s = { ...SCHED()[0], count: null, every: 3 as const, start: '2027-01-05' };
    expect(occurrenceDates(s, '2028-12-31')).toHaveLength(8);
  });
});

describe('agrégats', () => {
  it('remboursement en déduction, prêt : intérêts seuls', () => {
    const ops = [
      op('2027-01-05', 'soins', 500_000),
      op('2027-01-06', 'materiel', 20_000),
      op('2027-01-20', 'materiel', -5_000), // remboursement d'achat
      op('2027-01-15', 'pret_patientele', 80_000, { loan: true, interest: 12_000 }),
      op('2027-01-16', 'impot', 30_000),
      op('2027-01-17', 'per', 10_000),
      op('2027-02-10', 'carpimko', 50_000, { status: 'planned' }),
    ];
    const g = yearGrid(ops, 2027);
    expect(g.recettes[0]).toBe(500_000);
    expect(g.byCat.materiel[0]).toBe(15_000);
    expect(g.byCat.pret_patientele[0]).toBe(12_000);
    expect(g.capital[0]).toBe(68_000);
    expect(g.charges[0]).toBe(27_000);
    expect(g.benefice[0]).toBe(473_000);
    expect(g.nonded[0]).toBe(98_000);
    expect(g.hors[0]).toBe(10_000);
    expect(g.charges[1]).toBe(0);
    expect(yearGrid(ops, 2027, true).charges[1]).toBe(50_000);
    expect(plannedToYearEnd(ops, 2027).charges).toBe(50_000);
    expect(deductible(op('2027-01-01', 'voiture', 30_000))).toBe(30_000);
  });
  it('projection : moyenne des mois écoulés, échéancier tel quel', () => {
    expect(monthsElapsed(2027, '2027-04-15')).toBe(3);
    const done = [100, 200, 300, 50, 0, 0, 0, 0, 0, 0, 0, 0];
    const none = Array(12).fill(0);
    // 600 + avril max(50, 200) + 8 × 200
    expect(projectRow(done, none, 3, false)).toBe(600 + 200 + 1600);
    const planned = [0, 0, 0, 500, 500, 500, 500, 500, 500, 480, 0, 0];
    expect(projectRow([500, 500, 500, 0, 0, 0, 0, 0, 0, 0, 0, 0], planned, 3, true)).toBe(4980);
  });
});

describe('estimation de la déclaration', () => {
  const p: FiscalParams = { pass: 4_800_000, abatRate: 26, floorRate: 1.76, ceilRate: 130, csgRate: 2.9, cesuCap: 1_200_000, amortissements: 100_000, madelin: true };
  const cat = (o: Record<string, number>) => {
    const base: Record<string, number> = Object.fromEntries(['soins', 'recharge', 'rcp', 'mutuelle', 'prevoyance', 'materiel', 'voiture', 'assurance_voiture', 'telephone', 'repas', 'loyer', 'pret_patientele', 'facturiere', 'medicalib', 'tgs', 'urssaf', 'carpimko', 'impot', 'perso', 'cheques_vacances', 'cesu', 'non_identifie', 'salaires', 'per'].map((k) => [k, 0]));
    return { ...base, ...o };
  };
  it('enchaîne revenu brut social, assiette, bénéfice, revenu imposable', () => {
    const f = figures(cat({ soins: 8_000_000, materiel: 1_000_000, mutuelle: 100_000, urssaf: 600_000, carpimko: 500_000, per: 200_000, cesu: 50_000 }), p);
    expect(f.chargesExploit).toBe(1_000_000); // mutuelle Madelin et cotisations exclues
    expect(f.rbs).toBe(8_000_000 - 1_000_000 - 100_000);
    expect(f.abattement).toBe(Math.round(6_900_000 * 0.26));
    expect(f.assiette).toBe(6_900_000 - 1_794_000);
    expect(f.csgNonDed).toBe(Math.round(5_106_000 * 0.029));
    expect(f.benefice).toBe(6_900_000 - 600_000 - 500_000 + 148_074);
    expect(f.revenuImposable).toBe(f.benefice! - 200_000 - 100_000 - 50_000);
  });
  it('abattement borné par le plancher et le plafond', () => {
    expect(figures(cat({ soins: 100_000 }), p).abattement).toBe(Math.round(4_800_000 * 0.0176));
    expect(figures(cat({ soins: 100_000_000 }), p).abattement).toBe(Math.round(4_800_000 * 1.3));
  });
  it('sans Madelin, mutuelle reste en charges et n’est pas retirée ensuite', () => {
    const f = figures(cat({ soins: 1_000_000, mutuelle: 100_000 }), { ...p, madelin: false });
    expect(f.chargesExploit).toBe(100_000);
    expect(f.madelin).toBe(0);
  });
  it('valeurs vides : revenu brut social seul, et liste de ce qui manque', () => {
    const e = estimate([op('2027-01-05', 'soins', 500_000)], 2027, '2027-02-01', EMPTY_PARAMS());
    expect(e.actual.rbs).toBe(500_000);
    expect(e.actual.assiette).toBeNull();
    expect(e.actual.benefice).toBeNull();
    expect(e.missing).toContain('PASS 2027');
    expect(e.projected.rbs).toBe(500_000 * 12);
  });
});

describe('relevé bancaire', () => {
  const csv = `Compte pro;;;
Date opération;Date valeur;Libellé;Débit;Crédit
10/01/2027;10/01/2027;PRLV SEPA CARPIMKO ECH 01/2027;500,00;
12/01/2027;12/01/2027;VIR CPAM DE LILLE 123456;;2 345,67
13/01/2027;13/01/2027;CB NORAUTO 12/01;-89,90;
14/01/2027;14/01/2027;REMBOURSEMENT NORAUTO;;20,00
15/01/2027;15/01/2027;PRLV ORANGE SA;45,99;`;
  it('devine les colonnes et lit les lignes', () => {
    const rows = parseCSV(csv);
    const m = guessMapping(rows);
    expect([m.date, m.label, m.debit, m.credit, m.amount]).toEqual([0, 2, 3, 4, -1]);
    const { lines } = readBankLines(rows, m);
    expect(lines.map((l) => l.bank)).toEqual([-50_000, 234_567, -8_990, 2_000, -4_599]);
  });
  it('propose : prévu à confirmer, mots-clés, remboursement', () => {
    const rows = parseCSV(csv);
    const { lines } = readBankLines(rows, guessMapping(rows));
    const planned = op('2027-01-10', 'carpimko', 50_000, { status: 'planned' });
    const s = lines.map((l) => suggest(l, [planned], new Map(), new Set()));
    expect(s[0]).toEqual({ type: 'confirm', opId: planned.id, categoryId: 'carpimko' });
    expect(s[1]).toMatchObject({ categoryId: 'soins' });
    expect(s[2]).toMatchObject({ categoryId: 'voiture' });
    expect(s[3]).toMatchObject({ categoryId: 'voiture' }); // crédit → remboursement de la charge
    expect(s[4]).toMatchObject({ categoryId: 'telephone' });
  });
  it('apprend des libellés déjà classés', () => {
    expect(labelKey('PRLV SEPA DUPONT MARIE 01/2027')).toBe('DUPONT MARIE');
    const learned = learnedLabels([op('2027-01-01', 'facturiere', 1000, { bankLabel: 'VIR DUPONT MARIE 12/2026' })]);
    expect(suggest({ index: 0, date: '2027-02-01', label: 'VIR DUPONT MARIE 01/2027', bank: -50_000 }, [], learned, new Set())).toMatchObject({ categoryId: 'facturiere', why: 'appris' });
  });
  it('relève un relevé à montant signé sans en-tête', () => {
    const rows = parseCSV('2027-03-01,"PRLV URSSAF",-1200.50\n2027-03-02,"VIR MUTUELLE XYZ",88.00\n');
    const m = guessMapping(rows);
    const { lines } = readBankLines(rows, m);
    expect(lines.map((l) => [l.date, l.bank])).toEqual([['2027-03-01', -120_050], ['2027-03-02', 8_800]]);
    expect(suggest(lines[1], [], new Map(), new Set())).toMatchObject({ categoryId: 'soins' });
  });
});

describe('export / restauration', () => {
  it('CSV aller-retour', () => {
    const ops = [op('2027-01-05', 'soins', 123_456, { note: 'CPAM; janvier' }), op('2027-01-15', 'pret_patientele', 80_000, { loan: true, interest: 12_000 })];
    const back = operationsFromCSV(operationsToCSV(ops))!;
    expect(back.map((o) => [o.id, o.date, o.amount, o.categoryId, o.note, o.loan, o.interest])).toEqual([
      [ops[0].id, '2027-01-05', 123_456, 'soins', 'CPAM; janvier', undefined, null],
      [ops[1].id, '2027-01-15', 80_000, 'pret_patientele', '', true, 12_000],
    ]);
  });
  it('refuse un JSON étranger', () => {
    expect(() => parseBackup('{"app":"ppl-trail"}')).toThrow();
  });
});
