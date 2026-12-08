import { CATEGORY_LABEL, OUTCOME_LABEL, titledName, type ComplaintCategory, type Outcome } from './labels';
import { formatDateTime } from './time';
import type { AuditEntry, Student, Vitals } from './types';

export const fullName = (s: Pick<Student, 'firstName' | 'lastName'> & { middleName?: string }) => [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');
export const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
/** "42 tablets", but "500 mL": only plain lowercase words get an s. */
export const unitCount = (n: number, unit: string) => (/^[a-z]+$/.test(unit) ? plural(n, unit) : `${n.toLocaleString('en-US')} ${unit}`);
export const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export function ageYears(birthIso: string, now = new Date()) {
  const b = new Date(birthIso);
  const had = now.getMonth() > b.getUTCMonth() || (now.getMonth() === b.getUTCMonth() && now.getDate() >= b.getUTCDate());
  return now.getFullYear() - b.getUTCFullYear() - (had ? 0 : 1);
}

/** "BP 108/70 · 36.9 °C · Pulse 88 · RR 18"; empty string when none recorded. */
export function formatVitals(v?: Vitals) {
  if (!v) return '';
  return [
    v.bpSystolic && v.bpDiastolic ? `BP ${v.bpSystolic}/${v.bpDiastolic}` : '',
    v.temperatureC ? `${v.temperatureC} °C` : '',
    v.pulse ? `Pulse ${v.pulse}` : '',
    v.respiratoryRate ? `RR ${v.respiratoryRate}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

const FIELD: Record<string, string> = {
  complaintCategory: 'complaint',
  complaintText: 'description',
  referralNote: 'referral note',
  medicines: 'medicine given',
  timeIn: 'time in',
  timeOut: 'time out',
};

function show(field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (field === 'complaintCategory') return CATEGORY_LABEL[v as ComplaintCategory] ?? String(v);
  if (field === 'outcome') return OUTCOME_LABEL[v as Outcome] ?? String(v);
  if (field === 'vitals') return formatVitals(v as Vitals) || '—';
  if (field === 'timeIn' || field === 'timeOut') return formatDateTime(String(v));
  if (Array.isArray(v)) return v.join(', ') || '—';
  return String(v);
}

/** One edit-history line, e.g. "Dec 2, 10:05 AM · Nurse Ramon Villanueva changed assessment: “Headache” → “Tension headache”". */
export function describeAudit(e: AuditEntry) {
  const who = titledName(e.actor);
  const when = formatDateTime(e.at);
  const changes = e.changes ?? {};
  const diff = Object.entries(changes)
    .filter(([k]) => k !== 'status')
    .map(([k, c]) => `${FIELD[k] ?? k}: “${show(k, c.from)}” → “${show(k, c.to)}”`)
    .join('; ');
  const what =
    e.action === 'create'
      ? `Created by ${who}`
      : e.action === 'close'
        ? `${who} closed the visit: outcome → ${show('outcome', changes.outcome?.to)}`
        : e.action === 'void'
          ? `${who} voided the visit: “${e.note ?? ''}”`
          : `${who} changed ${diff || 'nothing'}`;
  return `${when} · ${what}`;
}
