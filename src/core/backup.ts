import { CATEGORIES } from './categories';
import { isYMD } from './dates';
import { DEFAULT_SETTINGS, type Operation, type Schedule, type Settings } from './types';

/** Version du format des données. À incrémenter avec une migration, jamais en effaçant. */
export const SCHEMA_VERSION = 1;
export const APP_ID = 'cahier-de-compte';

export interface BackupData {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  operations: Operation[];
  schedules: Schedule[];
  settings: Settings;
}

export function makeBackup(d: Omit<BackupData, 'app' | 'schemaVersion' | 'exportedAt'>, now = new Date()): BackupData {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), ...d };
}

/** Migrations successives : migrations[n] transforme la version n en n+1. */
const migrations: Record<number, (d: any) => any> = {};

export class BackupError extends Error {}

const CAT_IDS = new Set(CATEGORIES.map((c) => c.id));

/** Valide et met à niveau un fichier de sauvegarde. Lève BackupError si invalide. */
export function parseBackup(text: string): BackupData {
  let d: any;
  try {
    d = JSON.parse(text);
  } catch {
    throw new BackupError('Ce fichier n’est pas un JSON valide.');
  }
  if (!d || d.app !== APP_ID) throw new BackupError('Ce fichier n’est pas une sauvegarde du Cahier de compte.');
  let v = Number(d.schemaVersion);
  if (!Number.isInteger(v) || v < 1) throw new BackupError('Version de sauvegarde inconnue.');
  if (v > SCHEMA_VERSION) throw new BackupError('Sauvegarde créée par une version plus récente de l’app : mets l’app à jour.');
  while (v < SCHEMA_VERSION) d = migrations[v++](d);
  if (!Array.isArray(d.operations) || !Array.isArray(d.schedules)) throw new BackupError('Sauvegarde incomplète.');
  for (const o of d.operations) {
    if (typeof o?.id !== 'string' || !isYMD(o.date) || !Number.isInteger(o.amount) || !CAT_IDS.has(o.categoryId) || !['done', 'planned'].includes(o.status)) {
      throw new BackupError('Opération invalide dans la sauvegarde.');
    }
  }
  for (const s of d.schedules) {
    if (typeof s?.id !== 'string' || !isYMD(s.start) || !Number.isInteger(s.amount) || !CAT_IDS.has(s.categoryId)) throw new BackupError('Échéancier invalide dans la sauvegarde.');
  }
  const settings: Settings = { ...DEFAULT_SETTINGS(), ...(d.settings ?? {}) };
  return { ...d, schemaVersion: SCHEMA_VERSION, settings };
}

export const BACKUP_REMINDER_DAYS = 30;

export function backupDue(settings: Pick<Settings, 'lastBackup' | 'createdAt'>, hasData: boolean, now = Date.now()): boolean {
  if (!hasData) return false;
  const ref = settings.lastBackup ?? settings.createdAt;
  return now - ref >= BACKUP_REMINDER_DAYS * 86_400_000;
}
