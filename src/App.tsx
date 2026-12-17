import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EntrySheet from './app/EntrySheet';
import ScheduleSheet from './app/ScheduleSheet';
import { Ctx, type AppData, type Theme, type Toast } from './app/context';
import { Icon } from './app/ui';
import { todayParis, yearOf } from './core/dates';
import { DEFAULT_SETTINGS, START_YEAR, type Operation, type Settings } from './core/types';
import { db, extendSchedules } from './db';
import BankImport from './screens/BankImport';
import Declaration from './screens/Declaration';
import Home from './screens/Home';
import Journal from './screens/Journal';
import SettingsScreen from './screens/SettingsScreen';
import Tableau from './screens/Tableau';

const readHash = () => window.location.hash.replace(/^#\/?/, '');

function useToday() {
  const [today, setToday] = useState(todayParis());
  useEffect(() => {
    const tick = () => setToday(todayParis());
    const id = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return today;
}

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() => (localStorage.getItem('theme') as Theme) || 'auto');
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101315' : '#f3f1ec');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return [
    theme,
    (t: Theme) => {
      localStorage.setItem('theme', t);
      setThemeState(t);
    },
  ];
}

export default function App() {
  const [route, setRoute] = useState(readHash());
  useEffect(() => {
    const on = () => {
      setRoute(readHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((p: string) => {
    window.location.hash = '/' + p;
  }, []);

  const today = useToday();
  // le jour change (appli restée ouverte) : prolonge les échéanciers sans fin
  useEffect(() => {
    void extendSchedules(today);
  }, [today]);
  const [theme, setTheme] = useTheme();
  const ops = useLiveQuery(() => db.operations.toArray());
  const schedules = useLiveQuery(() => db.schedules.toArray());
  const settingsRow = useLiveQuery(() => db.kv.get('settings'));
  const settings: Settings = useMemo(() => ({ ...DEFAULT_SETTINGS(), ...((settingsRow?.value as Settings) ?? {}) }), [settingsRow]);

  const [toastState, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((t: Toast) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), t.action ? 6000 : 3000);
  }, []);

  // Saisie : sur iPhone, le clavier ne s'ouvre que si le champ reçoit le focus pendant le toucher.
  // On donne d'abord le focus à un champ caché, puis la feuille le passe au champ montant.
  const proxy = useRef<HTMLInputElement>(null);
  const [entry, setEntry] = useState<Partial<Operation> | null>(null);
  const openEntry = useCallback((o?: Partial<Operation>) => {
    if (!o?.id) proxy.current?.focus();
    setEntry(o ?? {});
  }, []);
  const [sched, setSched] = useState<{ id?: string } | null>(null);
  const openSchedule = useCallback((id?: string) => setSched({ id }), []);

  if (!ops || !schedules || settingsRow === undefined) return null;

  const year = Math.max(yearOf(today), START_YEAR);
  const data: AppData = { ops, schedules, settings, today, year, go, toast, theme, setTheme, openEntry, openSchedule };
  const [screen] = route.split('/');
  const full = screen === 'import';

  let content;
  if (screen === 'journal') content = <Journal />;
  else if (screen === 'tableau') content = <Tableau />;
  else if (screen === 'declaration') content = <Declaration />;
  else if (screen === 'reglages') content = <SettingsScreen />;
  else if (screen === 'import') content = <BankImport />;
  else content = <Home />;

  const tabs: [string, string, keyof typeof Icon][] = [
    ['', 'Accueil', 'home'],
    ['journal', 'Journal', 'list'],
    ['tableau', 'Tableau', 'table'],
    ['declaration', 'Déclar.', 'decl'],
    ['reglages', 'Réglages', 'gear'],
  ];

  return (
    <Ctx.Provider value={data}>
      <div className={'app' + (full ? ' no-tabs' : '')}>
        <input ref={proxy} className="kbd-proxy" inputMode="decimal" aria-hidden tabIndex={-1} />
        {content}
        {!full && (
          <button className="fab" aria-label="Nouvelle opération" onClick={() => openEntry()}>
            {Icon.plus}
          </button>
        )}
        {!full && (
          <nav className="tabs">
            {tabs.map(([p, label, ic]) => (
              <button key={p} className={(screen || '') === p ? 'on' : ''} onClick={() => go(p)}>
                {Icon[ic]}
                {label}
              </button>
            ))}
          </nav>
        )}
        {entry && <EntrySheet key={entry.id ?? 'new'} initial={entry} onClose={() => setEntry(null)} />}
        {sched && <ScheduleSheet id={sched.id} onClose={() => setSched(null)} />}
        {toastState && (
          <div className="toast" role="status">
            <span>{toastState.msg}</span>
            {toastState.action && (
              <button
                onClick={() => {
                  toastState.action!.run();
                  setToast(null);
                }}
              >
                {toastState.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
