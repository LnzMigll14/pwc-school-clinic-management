import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useToast } from '../../components/Toast';
import { Loading, Skeleton, SkeletonPage } from '../../components/Skeleton';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AllergyBox } from '../../components/AllergyBox';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Field, FormError, inputClass } from '../../components/Field';
import { PillGroup } from '../../components/PillGroup';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { initials, unitCount } from '../../lib/format';
import { CATEGORY_LABEL, COMPLAINT_CATEGORIES, OUTCOMES, OUTCOME_LABEL, VITAL_RANGES, medicineName, type ComplaintCategory, type Outcome } from '../../lib/labels';
import { formatDate, formatDateTime, formatLongDate } from '../../lib/time';
import type { MedicineRef, MedicineWithStock, Student, Visit, VisitHistory } from '../../lib/types';
import { X } from 'lucide-react';
import { StudentRow, useStudentSearch } from './Students';
import { LIMITS } from '../../lib/limits';

type VitalKey = keyof typeof VITAL_RANGES;
const VITAL_KEYS = Object.keys(VITAL_RANGES) as VitalKey[];

interface Form {
  complaintCategory?: ComplaintCategory;
  complaintText: string;
  vitals: Record<VitalKey, string>;
  assessment: string;
  treatment: string;
  outcome?: Outcome;
  referralNote: string;
  medicines: MedicineRow[];
}

interface MedicineRow {
  key: number;
  medicineId: string;
  quantity: string;
}

let rowKey = 0;
const MAX_PER_MEDICINE = 1000;

const EMPTY: Form = {
  complaintText: '',
  vitals: { bpSystolic: '', bpDiastolic: '', temperatureC: '', pulse: '', respiratoryRate: '' },
  assessment: '',
  treatment: '',
  referralNote: '',
  medicines: [],
};

const fromVisit = (v: Visit): Form => ({
  complaintCategory: v.complaintCategory,
  complaintText: v.complaintText,
  vitals: Object.fromEntries(VITAL_KEYS.map((k) => [k, v.vitals?.[k] === undefined ? '' : String(v.vitals[k])])) as Form['vitals'],
  assessment: v.assessment ?? '',
  treatment: v.treatment ?? '',
  outcome: v.outcome,
  referralNote: v.referralNote ?? '',
  medicines: (v.medicines ?? []).map((m) => ({ key: rowKey++, medicineId: m.medicine._id, quantity: String(m.quantity) })),
});

const vitalsOf = (f: Form) => Object.fromEntries(VITAL_KEYS.filter((k) => f.vitals[k].trim()).map((k) => [k, Number(f.vitals[k])]));

/** Full body for comparing edits: every key present, blanks as '' (the API treats '' as unset). */
const editBody = (f: Form): Record<string, unknown> => ({
  complaintCategory: f.complaintCategory,
  complaintText: f.complaintText.trim(),
  vitals: vitalsOf(f),
  assessment: f.assessment.trim(),
  treatment: f.treatment.trim(),
  outcome: f.outcome,
  referralNote: f.outcome === 'referred' ? f.referralNote.trim() : '',
  medicines: f.medicines.map((m) => ({ medicineId: m.medicineId, quantity: Number(m.quantity) })),
});

/** Create body: blanks left out. */
const createBody = (f: Form) => Object.fromEntries(Object.entries(editBody(f)).filter(([, v]) => v !== '' && v !== undefined && !(typeof v === 'object' && !Object.keys(v as object).length)));

/** `available` is what the server would let this visit hold: on hand now plus what the visit already took. */
function validate(f: Form, available: (medicineId: string) => number | undefined) {
  const e: Record<string, string> = {};
  f.medicines.forEach((m, i) => {
    if (!m.medicineId) e[`medicines.${i}.medicineId`] = 'Choose a medicine or remove this row';
    else if (f.medicines.findIndex((o) => o.medicineId === m.medicineId) !== i) e[`medicines.${i}.medicineId`] = 'Already listed above: change that row instead';
    const n = Number(m.quantity);
    const max = m.medicineId ? available(m.medicineId) : undefined;
    if (!m.quantity.trim() || !Number.isInteger(n) || n < 1 || n > MAX_PER_MEDICINE) e[`medicines.${i}.quantity`] = 'Enter a whole number, 1 or more';
    else if (max !== undefined && n > max) e[`medicines.${i}.quantity`] = `Only ${max} on hand`;
  });
  for (const k of VITAL_KEYS) {
    const raw = f.vitals[k].trim();
    const [lo, hi] = VITAL_RANGES[k];
    if (raw && !(Number(raw) >= lo && Number(raw) <= hi)) e[`vitals.${k}`] = `Check this: ${lo}–${hi}`;
  }
  if (f.outcome === 'referred' && !f.referralNote.trim()) e.referralNote = 'Add a referral note';
  return e;
}

function TextArea({ label, value, onChange, error, rows = 3 }: { label: ReactNode; value: string; onChange: (v: string) => void; error?: string; rows?: number }) {
  const id = useId();
  return (
    <div className="mb-4.5">
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">
        {label}
      </label>
      <textarea id={id} rows={rows} maxLength={LIMITS.note} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} />
      {error && <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-alert">{error}</p>}
    </div>
  );
}

export default function VisitForm() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const existing = useQuery({ queryKey: ['visit', id], queryFn: () => api<{ visit: Visit }>(`/api/visits/${id}`), enabled: !!id });
  const visit = existing.data?.visit;
  const studentId = id ? (visit && typeof visit.student === 'object' ? visit.student._id : undefined) : (params.get('student') ?? undefined);

  if (id && existing.error) return <FormError message={errorMessage(existing.error)} />;
  if (id && !visit) return <SkeletonPage fields={5} />;
  if (visit?.status === 'voided')
    return (
      <Card className="mt-7">
        <p className="font-semibold">This visit was voided and can't be edited.</p>
        <p className="mt-1 text-sm text-muted">Reason: {visit.voidReason}</p>
      </Card>
    );
  if (!studentId) return <PickStudent onPick={(sid) => setParams({ student: sid })} />;
  return <VisitEditor key={studentId} studentId={studentId} visit={visit} navigate={navigate} qc={qc} />;
}

function VisitEditor({ studentId, visit, navigate, qc }: { studentId: string; visit?: Visit; navigate: ReturnType<typeof useNavigate>; qc: ReturnType<typeof useQueryClient> }) {
  const toast = useToast();
  const student = useQuery({ queryKey: ['student', studentId], queryFn: () => api<{ student: Student }>(`/api/students/${studentId}`) });
  const history = useQuery({ queryKey: ['student', studentId, 'visits'], queryFn: () => api<VisitHistory>(`/api/students/${studentId}/visits`) });
  // Same cache as the inventory list. If it fails, the picker says so and the rest of the form still works.
  const stock = useQuery({ queryKey: ['medicines', { inactive: false }], queryFn: () => api<{ medicines: MedicineWithStock[] }>('/api/medicines') });
  const original = useRef(visit ? fromVisit(visit) : EMPTY);
  const [form, setForm] = useState<Form>(original.current);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false); // state updates too late to stop a double click
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setVital = (k: VitalKey) => (v: string) => setForm((f) => ({ ...f, vitals: { ...f.vitals, [k]: v } }));

  useEffect(() => {
    if (student.error) setErrors((e) => ({ ...e, form: errorMessage(student.error) }));
  }, [student.error]);

  const s = student.data?.student;
  const name = s ? `${s.firstName} ${s.lastName}` : '';
  const editingOpen = visit?.status === 'open';
  const stockOf = (medicineId: string) => stock.data?.medicines.find((m) => m._id === medicineId);
  const alreadyTaken = (medicineId: string) => visit?.medicines?.find((m) => m.medicine._id === medicineId)?.quantity ?? 0;
  const available = (medicineId: string) => {
    const m = stockOf(medicineId);
    return m && m.onHand + alreadyTaken(medicineId);
  };
  // A medicine no longer stocked stays pickable on the visit that already has it.
  const options: MedicineRef[] = [...(stock.data?.medicines ?? []), ...(visit?.medicines ?? []).map((m) => m.medicine).filter((m) => !stockOf(m._id))];
  const setRow = (key: number, patch: Partial<MedicineRow>) => setForm((f) => ({ ...f, medicines: f.medicines.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  const ready = !!form.complaintCategory && !!form.complaintText.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current || !ready) return;
    const local = validate(form, available);
    setErrors(local);
    if (Object.keys(local).length) return;
    inFlight.current = true;
    setBusy(true);
    try {
      let visitId = visit?._id;
      if (visit) {
        const before = editBody(original.current);
        const after = editBody(form);
        const patch = Object.fromEntries(Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => [k, after[k]]));
        if (Object.keys(patch).length) await api(`/api/visits/${visit._id}`, { method: 'PATCH', body: patch });
      } else {
        const r = await api<{ visit: Visit }>('/api/visits', { body: { studentId, ...createBody(form) } });
        visitId = r.visit._id;
      }
      for (const key of ['dashboard', 'visits', 'student', 'visit', 'audit']) qc.invalidateQueries({ queryKey: [key] });
      toast(visit ? 'Visit updated' : 'Visit saved');
      navigate(`/students/${studentId}?open=${visitId}`);
    } catch (err) {
      setErrors({ ...fieldErrors(err), form: errorMessage(err) });
      inFlight.current = false;
      setBusy(false);
    }
  }

  const vital = (k: VitalKey, label: string, step = '1') => (
    <Field label={label} type="number" inputMode="decimal" step={step} value={form.vitals[k]} onChange={(e) => setVital(k)(e.target.value)} error={errors[`vitals.${k}`]} className="!mb-0" />
  );
  const bpError = errors['vitals.bpSystolic'] ?? errors['vitals.bpDiastolic'];
  const last = history.data?.visits.find((v) => v.status !== 'voided' && v._id !== visit?._id);

  return (
    <>
      <div className="mt-7 mb-1.5 text-sm text-muted">
        <Link to="/students" className="hover:underline">
          Students
        </Link>
        {' / '}
        <Link to={`/students/${studentId}`} className="hover:underline">
          {name || '…'}
        </Link>
        {visit ? ' / Edit visit' : ' / New visit'}
      </div>
      <div className="mb-5.5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[30px] font-bold sm:text-[40px] tracking-tight">{visit ? 'Edit visit' : 'New visit'}</h1>
        <span className="text-[15px] text-muted">{visit ? `Time in ${formatDateTime(visit.timeIn)}` : 'Time in is stamped when you save.'}</span>
      </div>

      <div className="grid grid-cols-[1fr_360px] items-start gap-5 max-[1000px]:grid-cols-1">
        <Card>
          <form onSubmit={submit} noValidate>
            <FormError message={errors.form} />
            <div className="mb-4.5">
              <p id="cat-label" className="mb-2 text-sm font-semibold">
                What brings the student in?
              </p>
              <PillGroup
                variant="pills"
                labelledBy="cat-label"
                options={COMPLAINT_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
                value={form.complaintCategory}
                onChange={set('complaintCategory')}
              />
              {errors.complaintCategory && <p role="alert" className="mt-1 text-xs text-alert">{errors.complaintCategory}</p>}
            </div>
            <TextArea
              label={
                <>
                  Describe it <small className="font-normal text-muted">· in the student's words</small>
                </>
              }
              value={form.complaintText}
              onChange={set('complaintText')}
              error={errors.complaintText}
            />

            <fieldset className="mb-4.5">
              <legend className="mb-2 text-sm font-semibold">
                Vitals <small className="font-normal text-muted">· optional</small>
              </legend>
              <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] items-start gap-2.5 max-[600px]:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-sm font-semibold">Blood pressure</span>
                  <div className="flex items-center gap-1.5">
                    {(['bpSystolic', 'bpDiastolic'] as const).map((k, i) => (
                      <span key={k} className="contents">
                        {i === 1 && <span aria-hidden="true">/</span>}
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label={i ? 'Diastolic' : 'Systolic'}
                          className={`${inputClass} min-w-0`}
                          value={form.vitals[k]}
                          onChange={(e) => setVital(k)(e.target.value)}
                          aria-invalid={errors[`vitals.${k}`] ? true : undefined}
                          aria-describedby={errors[`vitals.${k}`] ? 'bp-err' : undefined}
                        />
                      </span>
                    ))}
                  </div>
                  {bpError && <p id="bp-err" role="alert" className="mt-1 text-xs text-alert">{bpError}</p>}
                </div>
                {vital('temperatureC', 'Temp °C', '0.1')}
                {vital('pulse', 'Pulse')}
                {vital('respiratoryRate', 'Resp. rate')}
              </div>
            </fieldset>

            <Field label="Assessment" maxLength={LIMITS.note} value={form.assessment} onChange={(e) => set('assessment')(e.target.value)} error={errors.assessment} />
            <Field label="Other treatment" maxLength={LIMITS.note} value={form.treatment} onChange={(e) => set('treatment')(e.target.value)} error={errors.treatment} />

            <fieldset className="mb-4.5">
              <legend className="mb-2 text-sm font-semibold">
                Medicine given <small className="font-normal text-muted">· taken from stock, earliest expiry first</small>
              </legend>
              {stock.error && <p className="mb-2 text-sm text-alert">Couldn't load medicines: {errorMessage(stock.error)}</p>}
              <ul>
                {form.medicines.map((row, i) => (
                  <MedicineRowEditor
                    key={row.key}
                    row={row}
                    options={options}
                    stock={stockOf(row.medicineId)}
                    extra={alreadyTaken(row.medicineId)}
                    allergyName={name.split(' ')[0]}
                    allergies={s?.allergies ?? []}
                    medicineError={errors[`medicines.${i}.medicineId`] ?? errors[`medicines.${i}`]}
                    quantityError={errors[`medicines.${i}.quantity`]}
                    onChange={(patch) => setRow(row.key, patch)}
                    onRemove={() => setForm((f) => ({ ...f, medicines: f.medicines.filter((r) => r.key !== row.key) }))}
                  />
                ))}
              </ul>
              {form.medicines.length < 20 && (
                <Button size="sm" onClick={() => setForm((f) => ({ ...f, medicines: [...f.medicines, { key: rowKey++, medicineId: '', quantity: '1' }] }))}>
                  Add medicine
                </Button>
              )}
              {errors.medicines && <p role="alert" className="mt-1 text-xs text-alert">{errors.medicines}</p>}
            </fieldset>

            {editingOpen ? (
              <p className="mb-4.5 text-sm text-muted">This visit is still open. To record the outcome, use Close visit on the student's profile.</p>
            ) : (
              <div className="mb-4.5">
                <p id="outcome-label" className="mb-2 text-sm font-semibold">
                  Outcome {!visit && <small className="font-normal text-muted">· leave empty to keep the visit open</small>}
                </p>
                <PillGroup variant="pills" labelledBy="outcome-label" options={OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))} value={form.outcome} onChange={set('outcome')} />
                {!visit && form.outcome && (
                  <button type="button" className="mt-2 text-sm font-semibold text-muted underline underline-offset-4" onClick={() => set('outcome')(undefined)}>
                    Clear outcome
                  </button>
                )}
                {form.outcome === 'referred' && (
                  <div className="mt-3">
                    <TextArea
                      label={
                        <>
                          Referral note <small className="font-normal text-muted">· where and why</small>
                        </>
                      }
                      rows={2}
                      value={form.referralNote}
                      onChange={set('referralNote')}
                      error={errors.referralNote}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2.5">
              <Link to={`/students/${studentId}`} className="press inline-flex items-center gap-2 rounded-full border border-line bg-card px-5 py-3 font-semibold hover:bg-cream">
                Cancel
              </Link>
              <Button type="submit" variant="primary" disabled={!ready || busy}>
                {visit ? 'Save changes' : form.outcome ? 'Save and close visit' : 'Save as open visit'}
              </Button>
            </div>
          </form>
        </Card>

        <div className="sticky top-6 max-[1000px]:static max-[1000px]:order-first">
          <Card tone="dark">
            {s ? (
              <>
                <div className="mb-4 flex items-center gap-4">
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-maroon-ink text-lg font-bold text-maroon-deep">{initials(name)}</div>
                  <div className="min-w-0">
                    <b className="block text-lg break-words">{name}</b>
                    <small className="text-maroon-muted">
                      {s.studentNumber} · {s.program} {s.yearLevel}
                    </small>
                  </div>
                </div>
                <AllergyBox allergies={s.allergies} />
                <dl className="grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-sm">
                  <dt className="text-maroon-muted">Conditions</dt>
                  <dd className="break-words">{s.conditions.length ? s.conditions.join(', ') : 'None recorded'}</dd>
                  <dt className="text-maroon-muted">This month</dt>
                  <dd>{history.data ? `${history.data.counts.thisMonth} visit${history.data.counts.thisMonth === 1 ? '' : 's'}` : '…'}</dd>
                  <dt className="text-maroon-muted">Last visit</dt>
                  <dd>{last ? `${formatDate(last.timeIn)} · ${CATEGORY_LABEL[last.complaintCategory]}` : history.data ? 'None' : '…'}</dd>
                </dl>
              </>
            ) : (
              <Loading label="Loading student" className="space-y-3">
                <Skeleton dark className="h-5 w-3/5" />
                <Skeleton dark className="h-3.5 w-2/5" />
                <Skeleton dark className="h-3.5 w-1/2" />
              </Loading>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function MedicineRowEditor({
  row,
  options,
  stock,
  extra,
  allergyName,
  allergies,
  medicineError,
  quantityError,
  onChange,
  onRemove,
}: {
  row: MedicineRow;
  options: MedicineRef[];
  stock?: MedicineWithStock;
  extra: number;
  allergyName: string;
  allergies: string[];
  medicineError?: string;
  quantityError?: string;
  onChange: (patch: Partial<MedicineRow>) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const picked = options.find((m) => m._id === row.medicineId);
  const allergy = picked && allergies.find((a) => a.trim() && (picked.name.toLowerCase().includes(a.trim().toLowerCase()) || a.toLowerCase().includes(picked.name.toLowerCase())));
  return (
    <li className="mb-3 border-b border-line pb-3">
      <div className="grid grid-cols-[1fr_96px_auto] items-start gap-2.5">
        <div className="min-w-0">
          <label htmlFor={`${id}-m`} className="mb-1.5 block text-sm font-semibold">
            Medicine
          </label>
          <select
            id={`${id}-m`}
            className={inputClass}
            value={row.medicineId}
            onChange={(e) => onChange({ medicineId: e.target.value })}
            aria-invalid={medicineError ? true : undefined}
            aria-describedby={medicineError ? `${id}-m-err` : undefined}
          >
            <option value="">Choose…</option>
            {options.map((m) => (
              <option key={m._id} value={m._id}>
                {medicineName(m)} · {m.form}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-q`} className="mb-1.5 block text-sm font-semibold">
            Quantity
          </label>
          <input
            id={`${id}-q`}
            type="number"
            inputMode="numeric"
            min={1}
            className={inputClass}
            value={row.quantity}
            onChange={(e) => onChange({ quantity: e.target.value })}
            aria-invalid={quantityError ? true : undefined}
            aria-describedby={quantityError ? `${id}-q-err` : undefined}
          />
        </div>
        <button type="button" aria-label={`Remove ${picked ? medicineName(picked) : 'this medicine'}`} onClick={onRemove} className="press mt-7 grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-cream">
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      {medicineError && (
        <p id={`${id}-m-err`} role="alert" className="mt-1 text-xs text-alert">
          {medicineError}
        </p>
      )}
      {quantityError && (
        <p id={`${id}-q-err`} role="alert" className="mt-1 text-xs text-alert">
          {quantityError}
        </p>
      )}
      {stock && (
        <p className="mt-1 text-xs text-muted">
          {unitCount(stock.onHand, stock.unit)} on hand{extra ? ` (plus ${extra} already on this visit)` : ''}
          {stock.nearestExpiry && ` · next expiry ${formatLongDate(stock.nearestExpiry)}`}
        </p>
      )}
      {allergy && (
        <p role="alert" className="mt-2 rounded-[14px] bg-[#F9D9D5] px-3 py-2 text-sm font-semibold text-[#7A1A12]">
          {allergyName} is allergic to {allergy}. Check before giving it.
        </p>
      )}
    </li>
  );
}

function PickStudent({ onPick }: { onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const { data, error, term } = useStudentSearch(q);
  return (
    <>
      <h1 className="mt-7 mb-1.5 text-[30px] font-bold sm:text-[40px] tracking-tight">New visit</h1>
      <p className="mb-5.5 text-muted">First, find the student.</p>
      <Card className="max-w-[720px]">
        <input type="search" enterKeyHint="search" aria-label="Search students" placeholder="Name or student number" className={`${inputClass} mb-4 text-base`} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        {error && <FormError message={errorMessage(error)} />}
        {data && data.students.length === 0 && <EmptyState>{term ? `No students match “${term}”.` : 'No students yet.'}</EmptyState>}
        <ul>
          {data?.students.map((s) => (
            <li key={s._id} className="border-t border-line first:border-0">
              <button type="button" onClick={() => onPick(s._id)} className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-2 py-3 text-left hover:bg-cream">
                <StudentRow s={s} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
