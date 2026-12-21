import Dexie, { type Table } from 'dexie';
import { makeBackup, parseBackup, type BackupData } from './core/backup';
import { operationsFromCSV } from './core/csv';
import { todayParis, type YMD } from './core/dates';
import { missingOccurrences } from './core/schedule';
import { DEFAULT_SETTINGS, uid, type FiscalParams, type Operation, type Schedule, type Settings } from './core/types';

interface KV {
  key: string;
  value: unknown;
}

export class LedgerDB extends Dexie {
  operations!: Table<Operation, string>;
  schedules!: Table<Schedule, string>;
  kv!: Table<KV, string>;

  constructor(name = 'cahier-de-compte') {
    super(name);
    // Schéma versionné. Pour évoluer : ajouter this.version(2).stores(...).upgrade(...)
    // sans jamais supprimer de table contenant l'historique.
    this.version(1).stores({
      operations: 'id, date, categoryId, status, scheduleId',
      schedules: 'id',
      kv: 'key',
    });
  }
}

export let db = new LedgerDB();
/** Pour les tests uniquement. */
export function useDatabase(d: LedgerDB) {
  db = d;
}

/** Premier lancement : réglages vides, aucune opération. */
export async function ensureSeeded(today: YMD, now = Date.now()) {
  await db.transaction('rw', db.operations, db.schedules, db.kv, async () => {
    if (!(await db.kv.get('seeded'))) {
      await db.kv.put({ key: 'settings', value: DEFAULT_SETTINGS(now) });
      await db.kv.put({ key: 'seeded', value: now });
    }
    await extendSchedules(today, now);
  });
}

/** Génère les échéances prévues manquantes (échéanciers sans fin : jusqu'à fin de l'année suivante). */
export async function extendSchedules(today: YMD, now = Date.now()) {
  const [schedules, ops] = await Promise.all([db.schedules.toArray(), db.operations.toArray()]);
  const add = schedules.flatMap((s) => missingOccurrences(s, ops, today, now));
  if (add.length) await db.operations.bulkPut(add);
}

export async function getSettings(): Promise<Settings> {
  const r = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS(), ...((r?.value as Settings) ?? {}) };
}
// Lecture + écriture dans une même transaction : deux enregistrements rapprochés (sortie d'un champ
// puis toucher d'un bouton) ne s'écrasent pas.
export async function saveSettings(patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) {
  await db.transaction('rw', db.kv, async () => {
    const s = await getSettings();
    await db.kv.put({ key: 'settings', value: { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } });
  });
}
export async function saveParams(year: number, patch: Partial<FiscalParams>) {
  const k = String(year);
  await saveSettings((s) => ({ params: { ...s.params, [k]: { ...(s.params[k] ?? {}), ...patch } as FiscalParams } }));
}

// ── Opérations ────────────────────────────────────────────────────────────

export type OpDraft = Omit<Operation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export async function saveOperation(d: OpDraft, now = Date.now()): Promise<Operation> {
  const prev = d.id ? await db.operations.get(d.id) : undefined;
  const op: Operation = { ...prev, ...d, id: d.id ?? uid(), createdAt: prev?.createdAt ?? now, updatedAt: now } as Operation;
  await db.operations.put(op);
  return op;
}

export async function confirmOperation(id: string, patch: Partial<Operation> = {}, now = Date.now()) {
  await db.operations.update(id, { ...patch, status: 'done', updatedAt: now });
}

export async function softDelete(id: string, now = Date.now()) {
  await db.operations.update(id, { deletedAt: now, updatedAt: now });
}
export async function restore(id: string, now = Date.now()) {
  const o = await db.operations.get(id);
  if (o) {
    delete o.deletedAt;
    o.updatedAt = now;
    await db.operations.put(o);
  }
}

// ── Échéanciers ───────────────────────────────────────────────────────────

/** Enregistre un échéancier et régénère ses échéances non confirmées. Les échéances déjà passées sur le compte sont conservées. */
export async function saveSchedule(s: Schedule, today: YMD, now = Date.now()) {
  await db.transaction('rw', db.operations, db.schedules, async () => {
    await db.schedules.put(s);
    await db.operations.where('scheduleId').equals(s.id).filter((o) => o.status === 'planned').delete();
    const ops = await db.operations.where('scheduleId').equals(s.id).toArray();
    await db.operations.bulkPut(missingOccurrences(s, ops, today, now));
  });
}

/** Supprime un échéancier et ses échéances prévues ; garde celles déjà passées sur le compte. */
export async function deleteSchedule(id: string) {
  await db.transaction('rw', db.operations, db.schedules, async () => {
    await db.schedules.delete(id);
    await db.operations.where('scheduleId').equals(id).filter((o) => o.status === 'planned').delete();
  });
}

// ── Import d'un relevé ────────────────────────────────────────────────────

export async function bulkSave(ops: Operation[], confirms: { id: string; patch: Partial<Operation> }[], now = Date.now()) {
  await db.transaction('rw', db.operations, async () => {
    await db.operations.bulkPut(ops);
    for (const c of confirms) await db.operations.update(c.id, { ...c.patch, status: 'done', updatedAt: now });
  });
}

// ── Sauvegarde ────────────────────────────────────────────────────────────

export async function exportData(now = new Date()): Promise<BackupData> {
  const [operations, schedules, settings] = await Promise.all([db.operations.toArray(), db.schedules.toArray(), getSettings()]);
  return makeBackup({ operations, schedules, settings }, now);
}

export async function markBackedUp(now = Date.now()) {
  await saveSettings({ lastBackup: now });
}

/** Remplace toutes les données par celles du fichier JSON (après confirmation côté UI). */
export async function importData(text: string) {
  const d = parseBackup(text);
  await db.transaction('rw', [db.operations, db.schedules, db.kv], async () => {
    await Promise.all([db.operations.clear(), db.schedules.clear()]);
    await db.operations.bulkPut(d.operations);
    await db.schedules.bulkPut(d.schedules);
    await db.kv.put({ key: 'settings', value: d.settings });
    await db.kv.put({ key: 'seeded', value: Date.now() });
  });
  // échéances prévues des échéanciers importés, tout de suite
  await extendSchedules(todayParis());
  return d;
}

/** Ajoute (ou met à jour, même identifiant) des échéanciers sans toucher au reste. */
export async function addSchedules(list: Schedule[], today: YMD) {
  for (const s of list) await saveSchedule(s, today);
}

/** Remplace les opérations par celles d'un CSV exporté par l'appli (échéanciers et réglages conservés). */
export async function importOperationsCSV(ops: Operation[]) {
  await db.transaction('rw', db.operations, async () => {
    await db.operations.clear();
    await db.operations.bulkPut(ops);
  });
}
export { operationsFromCSV };
