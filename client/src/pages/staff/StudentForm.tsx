import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useToast } from '../../components/Toast';
import { SkeletonPage } from '../../components/Skeleton';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Field, FormError, inputClass } from '../../components/Field';
import { TagInput } from '../../components/TagInput';
import { TempPasswordModal } from '../../components/TempPasswordModal';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import type { Student } from '../../lib/types';
import { LIMITS } from '../../lib/limits';

interface Form {
  studentNumber: string;
  firstName: string;
  middleName: string;
  lastName: string;
  sex: string;
  birthDate: string;
  program: string;
  yearLevel: string;
  contactNumber: string;
  guardian: { name: string; relationship: string; phone: string; email: string };
  allergies: string[];
  conditions: string[];
}

const EMPTY: Form = {
  studentNumber: '',
  firstName: '',
  middleName: '',
  lastName: '',
  sex: '',
  birthDate: '',
  program: '',
  yearLevel: '',
  contactNumber: '',
  guardian: { name: '', relationship: '', phone: '', email: '' },
  allergies: [],
  conditions: [],
};

const fromStudent = (s: Student): Form => ({
  studentNumber: s.studentNumber,
  firstName: s.firstName,
  middleName: s.middleName ?? '',
  lastName: s.lastName,
  sex: s.sex,
  birthDate: s.birthDate.slice(0, 10),
  program: s.program,
  yearLevel: String(s.yearLevel),
  contactNumber: s.contactNumber ?? '',
  guardian: { ...s.guardian, email: s.guardian.email ?? '' },
  allergies: s.allergies,
  conditions: s.conditions,
});

/** API body. Blank optional text is sent as '' (the API treats it as unset). */
const toBody = (f: Form) => ({ ...f, yearLevel: f.yearLevel ? Number(f.yearLevel) : undefined, sex: f.sex || undefined });

/** Only keys whose value differs; guardian goes whole because the API validates it as one object. */
function changed(before: Form, after: Form) {
  const a = toBody(before) as Record<string, unknown>;
  const b = toBody(after) as Record<string, unknown>;
  return Object.fromEntries(Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, b[k]]));
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="mb-5">
      <h2 className="mb-4 text-[19px] font-bold">{title}</h2>
      <div className="grid grid-cols-2 gap-x-5 max-[700px]:grid-cols-1">{children}</div>
    </Card>
  );
}

function Select({ label, value, onChange, error, children }: { label: string; value: string; onChange: (v: string) => void; error?: string; children: ReactNode }) {
  const id = `sel-${label.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined}>
        {children}
      </select>
      {error && <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-alert">{error}</p>}
    </div>
  );
}

export default function StudentForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const existing = useQuery({
    queryKey: ['student', id],
    queryFn: () => api<{ student: Student }>(`/api/students/${id}`),
    enabled: !!id,
  });
  const [form, setForm] = useState<Form>(EMPTY);
  const [original, setOriginal] = useState<Form>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; password: string }>();

  useEffect(() => {
    if (existing.data && !original) {
      const f = fromStudent(existing.data.student);
      setForm(f);
      setOriginal(f);
    }
  }, [existing.data, original]);

  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setG = (k: keyof Form['guardian']) => (v: string) => setForm((f) => ({ ...f, guardian: { ...f.guardian, [k]: v } }));
  const text = (k: Exclude<keyof Form, 'guardian' | 'allergies' | 'conditions'>, label: string, extra: Record<string, unknown> = {}) => (
    <Field label={label} value={form[k]} onChange={(e) => set(k)(e.target.value)} error={errors[k]} {...extra} />
  );
  const gText = (k: keyof Form['guardian'], label: string, extra: Record<string, unknown> = {}) => (
    <Field label={label} value={form.guardian[k]} onChange={(e) => setG(k)(e.target.value)} error={errors[`guardian.${k}`]} {...extra} />
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      if (id && original) {
        const patch = changed(original, form);
        if (Object.keys(patch).length) await api(`/api/students/${id}`, { method: 'PATCH', body: patch });
        await qc.invalidateQueries({ queryKey: ['student', id] });
        qc.invalidateQueries({ queryKey: ['students'] });
        toast('Profile saved');
        navigate(`/students/${id}`);
      } else {
        const r = await api<{ student: Student; account: { tempPassword: string } }>('/api/students', { body: toBody(form) });
        qc.invalidateQueries({ queryKey: ['students'] });
        setCreated({ id: r.student._id, name: `${r.student.firstName} ${r.student.lastName}`, password: r.account.tempPassword });
      }
    } catch (err) {
      setErrors({ ...fieldErrors(err), form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  if (id && existing.error) return <FormError message={errorMessage(existing.error)} />;
  if (id && !original) return <SkeletonPage fields={6} />;

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-[860px]">
      <div className="mt-7 mb-1.5 text-sm text-muted">
        <Link to="/students" className="hover:underline">
          Students
        </Link>
        {id && original && (
          <>
            {' / '}
            <Link to={`/students/${id}`} className="hover:underline">
              {original.studentNumber}
            </Link>
          </>
        )}
      </div>
      <h1 className="mb-5.5 text-[30px] font-bold sm:text-[40px] tracking-tight">{id ? 'Edit student' : 'Add student'}</h1>
      <FormError message={errors.form} />

      <Section title="Student">
        {text('studentNumber', 'Student number', { maxLength: LIMITS.studentNumber, placeholder: 'e.g. 2024-00123', autoComplete: 'off' })}
        {text('program', 'Program', { maxLength: LIMITS.program, placeholder: 'e.g. BS Nursing' })}
        {text('firstName', 'First name', { maxLength: LIMITS.name })}
        {text('middleName', 'Middle name', { maxLength: LIMITS.name, hint: 'Optional' })}
        {text('lastName', 'Last name', { maxLength: LIMITS.name })}
        {text('birthDate', 'Birth date', { type: 'date' })}
        <Select label="Sex" value={form.sex} onChange={set('sex')} error={errors.sex}>
          <option value="">Choose…</option>
          <option value="F">Female</option>
          <option value="M">Male</option>
        </Select>
        <Select label="Year level" value={form.yearLevel} onChange={set('yearLevel')} error={errors.yearLevel}>
          <option value="">Choose…</option>
          {[1, 2, 3, 4, 5].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
        {text('contactNumber', 'Contact number', { type: 'tel', maxLength: LIMITS.phone, hint: 'Optional' })}
      </Section>

      <Section title="Health">
        <TagInput label="Allergies" value={form.allergies} onChange={set('allergies')} error={errors.allergies} placeholder="e.g. Penicillin" />
        <TagInput label="Conditions" value={form.conditions} onChange={set('conditions')} error={errors.conditions} placeholder="e.g. Asthma" />
      </Section>

      <Section title="Guardian">
        {gText('name', 'Guardian name', { maxLength: LIMITS.name })}
        {gText('relationship', 'Relationship', { maxLength: LIMITS.relationship, placeholder: 'e.g. Mother' })}
        {gText('phone', 'Guardian phone', { type: 'tel', maxLength: LIMITS.phone })}
        {gText('email', 'Guardian email', { type: 'email', maxLength: LIMITS.email, hint: 'Optional. Used for clinic notices.' })}
      </Section>

      <div className="flex justify-end gap-2.5">
        <Link to={id ? `/students/${id}` : '/students'} className="press inline-flex items-center gap-2 rounded-full border border-line bg-card px-5 py-3 font-semibold hover:bg-cream">
          Cancel
        </Link>
        <Button type="submit" variant="primary" disabled={busy}>
          {id ? 'Save changes' : 'Create student'}
        </Button>
      </div>

      {created && (
        <TempPasswordModal title="Student added" who={created.name} password={created.password} onDone={() => navigate(`/students/${created.id}`, { replace: true })} />
      )}
    </form>
  );
}
