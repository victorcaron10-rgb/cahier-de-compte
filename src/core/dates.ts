// Dates "locales" au format YYYY-MM-DD (heure de Paris).
// L'arithmétique passe par des timestamps UTC à minuit : aucun effet des changements d'heure.

export type YMD = string;

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = 86_400_000;

function toUTC(s: YMD): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function fromUTC(t: number): YMD {
  const dt = new Date(t);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function isYMD(s: unknown): s is YMD {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return fromUTC(toUTC(s)) === s;
}

export const ymd = (y: number, m: number, d: number): YMD => `${y}-${pad(m)}-${pad(d)}`;
export const addDays = (s: YMD, n: number): YMD => fromUTC(toUTC(s) + n * DAY);
/** a - b en jours */
export const diffDays = (a: YMD, b: YMD): number => Math.round((toUTC(a) - toUTC(b)) / DAY);
export const yearOf = (s: YMD) => Number(s.slice(0, 4));
/** 0 = janvier … 11 = décembre */
export const monthOf = (s: YMD) => Number(s.slice(5, 7)) - 1;
export const daysInMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

/** Ajoute n mois en gardant le jour voulu (ramené au dernier jour du mois si besoin : 31 → 28/30). */
export function addMonths(s: YMD, n: number, wantedDay = Number(s.slice(8, 10))): YMD {
  const y = yearOf(s);
  const t = monthOf(s) + n;
  const ny = y + Math.floor(t / 12);
  const nm = ((t % 12) + 12) % 12;
  return ymd(ny, nm + 1, Math.min(wantedDay, daysInMonth(ny, nm)));
}

export function todayParis(now: Date = new Date()): YMD {
  // en-CA formate en YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const MONTHS_INI = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

const fmtShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtNum = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
/** « 10 févr. » */
export const formatShort = (s: YMD) => fmtShort.format(new Date(toUTC(s)));
/** « mercredi 10 février 2027 » */
export const formatLong = (s: YMD) => fmtLong.format(new Date(toUTC(s)));
/** « 10/02/2027 » */
export const formatNum = (s: YMD) => fmtNum.format(new Date(toUTC(s)));
export const monthTitle = (y: number, m0: number) => `${MONTHS[m0]} ${y}`;

/** Lit une date de relevé bancaire : 10/02/2027, 10-02-27, 2027-02-10, 10.02.2027 */
export function parseFrDate(raw: string): YMD | null {
  const s = raw.trim().replace(/^"|"$/g, '');
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return isYMD(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s.split(' ')[0]);
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = ymd(y, Number(m[2]), Number(m[1]));
  return isYMD(d) ? d : null;
}
