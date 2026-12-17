import { createContext, useContext } from 'react';
import type { YMD } from '../core/dates';
import type { Operation, Schedule, Settings } from '../core/types';

export interface Toast {
  msg: string;
  action?: { label: string; run: () => void };
}
export type Theme = 'auto' | 'light' | 'dark';

export interface AppData {
  ops: Operation[];
  schedules: Schedule[];
  settings: Settings;
  today: YMD;
  /** année affichée par défaut : l'année en cours, au plus tôt 2027 */
  year: number;
  go: (path: string) => void;
  toast: (t: Toast) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** ouvre la saisie : nouvelle opération (éventuellement préremplie) ou modification */
  openEntry: (o?: Partial<Operation>) => void;
  openSchedule: (id?: string) => void;
}

export const Ctx = createContext<AppData | null>(null);
export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('Contexte manquant');
  return c;
};
