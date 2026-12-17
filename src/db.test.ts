import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { confirmOperation, deleteSchedule, ensureSeeded, exportData, getSettings, importData, LedgerDB, saveOperation, saveParams, saveSchedule, useDatabase, db as liveDb } from './db';

// Base IndexedDB simulée, isolée à chaque test : jamais la vraie base de l'utilisateur.
let i = 0;
beforeEach(async () => {
  useDatabase(new LedgerDB('test-' + i++));
  await ensureSeeded('2026-12-17');
  // échéancier fictif
  await saveSchedule({ id: 's1', label: 'Acomptes', categoryId: 'carpimko', amount: 50_000, note: '', start: '2027-01-10', every: 1, count: 9, createdAt: 0 }, '2026-12-17');
  await saveSchedule({ id: 's2', label: 'Dernier', categoryId: 'carpimko', amount: 48_000, note: '', start: '2027-10-10', every: 1, count: 1, createdAt: 0 }, '2026-12-17');
});
const db = () => liveDb;

describe('base', () => {
  it('échéanciers : 10 échéances prévues, pas recréées au lancement suivant', async () => {
    const ops = await db().operations.toArray();
    expect(ops).toHaveLength(10);
    expect(ops.every((o) => o.status === 'planned')).toBe(true);
    await ensureSeeded('2026-12-18');
    expect(await db().operations.count()).toBe(10);
  });
  it('deux réglages enregistrés en même temps ne s’écrasent pas', async () => {
    await Promise.all([saveParams(2027, { pass: 4_800_000 }), saveParams(2027, { madelin: true }), saveParams(2027, { abatRate: 26 })]);
    const s = await getSettings();
    expect(s.params['2027']).toMatchObject({ pass: 4_800_000, madelin: true, abatRate: 26 });
  });
  it('confirmer, modifier l’échéancier : les échéances confirmées restent', async () => {
    const first = (await db().operations.orderBy('date').toArray())[0];
    await confirmOperation(first.id, { amount: 49_000 });
    const s = (await db().schedules.toArray()).find((x) => x.count === 9)!;
    await saveSchedule({ ...s, amount: 51_000 }, '2027-02-01');
    const ops = await db().operations.where('scheduleId').equals(s.id).toArray();
    expect(ops).toHaveLength(9);
    expect(ops.find((o) => o.id === first.id)).toMatchObject({ status: 'done', amount: 49_000 });
    expect(ops.filter((o) => o.status === 'planned').every((o) => o.amount === 51_000)).toBe(true);
    await deleteSchedule(s.id);
    expect(await db().operations.where('scheduleId').equals(s.id).count()).toBe(1);
  });
  it('sauvegarde JSON aller-retour', async () => {
    await saveOperation({ date: '2027-01-05', amount: 123_456, categoryId: 'soins', note: '', status: 'done' });
    const json = JSON.stringify(await exportData());
    await db().operations.clear();
    await importData(json);
    expect(await db().operations.count()).toBe(11);
  });
});

