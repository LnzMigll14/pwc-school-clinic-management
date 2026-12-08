import { useState } from 'react';
import { useToast } from '../../components/Toast';
import { SkeletonPage, SkeletonRows } from '../../components/Skeleton';
import { Plus } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AllergyBox } from '../../components/AllergyBox';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { CloseVisitModal } from '../../components/CloseVisitModal';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState } from '../../components/EmptyState';
import { FormError } from '../../components/Field';
import { PillGroup } from '../../components/PillGroup';
import { TempPasswordModal } from '../../components/TempPasswordModal';
import { VoidVisitModal } from '../../components/VoidVisitModal';
import { api, errorMessage } from '../../lib/api';
import { ageYears, describeAudit, formatVitals, fullName, initials, ordinal } from '../../lib/format';
import { CATEGORY_LABEL, OUTCOME_LABEL, medicineGiven, titledName } from '../../lib/labels';
import { formatDate, formatDateTime, formatTime } from '../../lib/time';
import type { AuditEntry, StaffRef, Student, Visit, VisitHistory } from '../../lib/types';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'sent_home', label: 'Sent home' },
  { value: 'referred', label: 'Referred' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-maroon-muted">{k}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

export default function StudentProfile() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [tempPassword, setTempPassword] = useState<string>();
  const [confirm, setConfirm] = useState<'reset' | 'deactivate'>();
  const profile = useQuery({
    queryKey: ['student', id],
    queryFn: () => api<{ student: Student; account: { active: boolean } }>(`/api/students/${id}`),
  });
  const history = useQuery({
    queryKey: ['student', id, 'visits'],
    queryFn: () => api<VisitHistory>(`/api/students/${id}/visits`),
  });

  const reset = useMutation({
    mutationFn: () =>
      api<{ tempPassword: string }>(`/api/students/${id}/reset-password`, {
        method: 'POST',
      }),
    onSuccess: (r) => setTempPassword(r.tempPassword),
  });
  const toast = useToast();
  const toggle = useMutation({
    mutationFn: (active: boolean) => api(`/api/students/${id}/account`, { method: 'PATCH', body: { active } }),
    onSuccess: (_r, active) => {
      qc.invalidateQueries({ queryKey: ['student', id] });
      toast(`Login ${active ? 'reactivated' : 'deactivated'}`, { label: 'Undo', onClick: () => toggle.mutate(!active) });
    },
  });

  if (profile.error) return <FormError message={errorMessage(profile.error)} />;
  if (!profile.data) return <SkeletonPage fields={3} />;
  const { student: s, account } = profile.data;
  const visits = history.data?.visits ?? [];
  const shown = filter === 'all' ? visits : visits.filter((v) => v.outcome === filter && v.status !== 'voided');
  const last = visits.find((v) => v.status !== 'voided');

  return (
    <>
      <div className="mt-7 mb-1.5 text-sm text-muted">
        <Link to="/students" className="hover:underline">
          Students
        </Link>{' '}
        / {s.studentNumber}
      </div>
      <div className="mb-5.5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="min-w-0 text-[30px] font-bold sm:text-[40px] tracking-tight break-words">
          {s.firstName} {s.lastName}
        </h1>
        <div className="flex gap-2.5">
          <Link to={`/students/${id}/edit`} className="press inline-flex items-center gap-2 rounded-full border border-line bg-card px-5 py-3 font-semibold hover:bg-cream">
            Edit profile
          </Link>
          <Link
            to={`/visits/new?student=${id}`}
            className="press inline-flex items-center gap-2 rounded-full border border-maroon bg-maroon px-5 py-3 font-semibold text-maroon-ink hover:bg-maroon-deep"
          >
            <Plus aria-hidden="true" size={18} strokeWidth={2.25} /> New visit
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-[380px_1fr] items-start gap-5 max-[1100px]:grid-cols-1">
        <Card tone="dark">
          <div className="mb-4.5 flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-maroon-ink text-xl font-bold text-maroon-deep">{initials(`${s.firstName} ${s.lastName}`)}</div>
            <div className="min-w-0">
              <b className="block text-xl break-words">{fullName(s)}</b>
              <small className="text-maroon-muted">
                {s.studentNumber} · {s.sex === 'F' ? 'Female' : 'Male'} · {ageYears(s.birthDate)} yrs
              </small>
            </div>
          </div>
          <AllergyBox allergies={s.allergies} hint="Check before giving any medicine" />
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-sm">
            <Row k="Program">
              {s.program} · {ordinal(s.yearLevel)} year
            </Row>
            <Row k="Conditions">{s.conditions.length ? s.conditions.join(', ') : 'None recorded'}</Row>
            <Row k="Contact">{s.contactNumber || '—'}</Row>
          </dl>
          <hr className="my-4.5 border-t border-dashed border-white/30" />
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 text-sm">
            <Row k="Guardian">
              {s.guardian.name} ({s.guardian.relationship})
            </Row>
            <Row k="Phone">{s.guardian.phone}</Row>
            {s.guardian.email && <Row k="Email">{s.guardian.email}</Row>}
          </dl>
          <hr className="my-4.5 border-t border-dashed border-white/30" />
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 text-sm">
            <Row k="Login">{account.active ? 'Active' : 'Deactivated'}</Row>
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="light" disabled={reset.isPending} onClick={() => setConfirm('reset')}>
              Reset password
            </Button>
            <Button size="sm" variant="light" disabled={toggle.isPending} onClick={() => (account.active ? setConfirm('deactivate') : toggle.mutate(true))}>
              {account.active ? 'Deactivate login' : 'Activate login'}
            </Button>
          </div>
          {(reset.error || toggle.error) && (
            <p role="alert" className="mt-2 text-sm text-maroon-muted">
              {errorMessage(reset.error ?? toggle.error)}
            </p>
          )}
        </Card>

        <div className="min-w-0">
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
            <Card>
              <div className="text-[15px] text-muted">Visits this month</div>
              <div className="mt-2 text-[34px] font-bold">{history.data?.counts.thisMonth ?? '–'}</div>
            </Card>
            <Card tone="soft">
              <div className="text-[15px] text-muted">Total visits</div>
              <div className="mt-2 text-[34px] font-bold">{history.data?.counts.total ?? '–'}</div>
            </Card>
            <Card tone="soft" className="max-sm:col-span-2">
              <div className="text-[15px] text-muted">Last visit</div>
              <div className="mt-3.5 text-2xl font-bold">{last ? formatDateTime(last.timeIn) : '—'}</div>
            </Card>
          </div>
          <Card>
            <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
              <h2 className="text-[19px] font-bold">
                Visit history <span className="text-[15px] font-normal text-muted max-sm:block">· newest first, click to expand</span>
              </h2>
              <PillGroup label="Filter visits" className="text-sm sm:ml-auto" options={FILTERS} value={filter} onChange={setFilter} />
            </div>
            {history.error && <FormError message={errorMessage(history.error)} />}
            {history.data && visits.length === 0 && <EmptyState>No visits yet</EmptyState>}
            {visits.length > 0 && shown.length === 0 && <EmptyState>No visits with this outcome.</EmptyState>}
            {shown.map((v) => (
              <VisitItem key={v._id} v={v} studentName={`${s.firstName} ${s.lastName}`} startOpen={v._id === params.get('open')} />
            ))}
          </Card>
        </div>
      </div>
      {confirm === 'deactivate' && (
        <ConfirmModal title={`Deactivate ${s.firstName} ${s.lastName}'s login?`} confirmLabel="Deactivate login" onConfirm={() => toggle.mutate(false)} onClose={() => setConfirm(undefined)}>
          They won't be able to see their clinic records until the login is activated again. Their records stay as they are.
        </ConfirmModal>
      )}
      {confirm === 'reset' && (
        <ConfirmModal title={`Reset ${s.firstName} ${s.lastName}'s password?`} confirmLabel="Reset password" onConfirm={() => reset.mutate()} onClose={() => setConfirm(undefined)}>
          Their current password stops working right away. You'll get a temporary password to give them.
        </ConfirmModal>
      )}
      {tempPassword && <TempPasswordModal title="Password reset" who={`${s.firstName} ${s.lastName}`} password={tempPassword} onDone={() => setTempPassword(undefined)} />}
    </>
  );
}

function VisitItem({ v, studentName, startOpen = false }: { v: Visit; studentName: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [modal, setModal] = useState<'close' | 'void' | null>(null);
  const voided = v.status === 'voided';
  const staff = typeof v.handledBy === 'object' ? (v.handledBy as StaffRef) : null;
  const vitals = formatVitals(v.vitals);
  return (
    <div className="border-t border-line py-4 first-of-type:border-0">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 max-sm:grid-cols-1 max-sm:gap-3">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="grid grid-cols-[110px_minmax(0,1fr)] gap-4 text-left max-sm:grid-cols-[84px_minmax(0,1fr)] max-sm:gap-3">
          <span>
            <b className="block">{formatDate(v.timeIn)}</b>
            <small className="text-muted">
              {formatTime(v.timeIn)}
              {voided ? '' : v.timeOut ? ` – ${formatTime(v.timeOut)}` : ' – now'}
            </small>
          </span>
          <span className="min-w-0">
            <b className={`block text-base ${voided ? 'text-muted line-through' : ''}`}>{CATEGORY_LABEL[v.complaintCategory]}</b>
            <span className={`mt-1 mb-2 block text-sm break-words text-muted ${voided ? 'line-through' : ''} ${open ? '' : 'line-clamp-3'}`}>{v.complaintText}</span>
            <span className="flex flex-wrap gap-1.5">
              {voided ? (
                <span className="inline-flex items-center gap-2 rounded-xl border border-dashed border-muted px-2.5 py-0.5 text-xs font-bold text-muted">Voided · {v.voidReason}</span>
              ) : v.status === 'open' ? (
                <span className="rounded-full bg-maroon px-2.5 py-0.5 text-xs font-bold text-maroon-ink">Open</span>
              ) : (
                v.outcome && <Chip>{OUTCOME_LABEL[v.outcome]}</Chip>
              )}
              {staff && !voided && <Chip>{titledName(staff)}</Chip>}
            </span>
          </span>
        </button>
        {!voided && (
          <div className="flex flex-wrap justify-end gap-1.5 max-sm:justify-start">
            {v.status === 'open' && (
              <Button size="sm" variant="primary" onClick={() => setModal('close')}>
                Close visit
              </Button>
            )}
            <Link to={`/visits/${v._id}/edit`} className="press inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-[13px] font-semibold hover:bg-cream">
              Edit
            </Link>
            <Button size="sm" onClick={() => setModal('void')}>
              Void
            </Button>
          </div>
        )}
      </div>
      {open && (
        <div className="animate-unfold mt-3.5 ml-[126px] max-[700px]:ml-0">
          <div>
            <div className="rounded-[18px] bg-bg px-4.5 py-4 text-sm">
              <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2">
                <dt className="text-muted">Vitals</dt>
                <dd>{vitals || 'Not taken'}</dd>
                <dt className="text-muted">Assessment</dt>
                <dd className="break-words">{v.assessment || '—'}</dd>
                <dt className="text-muted">Treatment</dt>
                <dd className="break-words">{v.treatment || '—'}</dd>
                {!!v.medicines?.length && (
                  <>
                    <dt className="text-muted">Medicine</dt>
                    <dd>
                      {v.medicines.map((m) => (
                        <span key={m.medicine._id} className="block">
                          {medicineGiven(m)}
                        </span>
                      ))}
                    </dd>
                  </>
                )}
                {v.referralNote && (
                  <>
                    <dt className="text-muted">Referral note</dt>
                    <dd className="break-words">{v.referralNote}</dd>
                  </>
                )}
              </dl>
              <EditHistory visitId={v._id} />
            </div>
          </div>
        </div>
      )}
      {modal === 'close' && <CloseVisitModal visitId={v._id} studentName={studentName} onClose={() => setModal(null)} />}
      {modal === 'void' && <VoidVisitModal visitId={v._id} hasMedicines={!!v.medicines?.length} onClose={() => setModal(null)} />}
    </div>
  );
}

function EditHistory({ visitId }: { visitId: string }) {
  const { data, error } = useQuery({
    queryKey: ['audit', 'visit', visitId],
    queryFn: () => api<{ entries: AuditEntry[] }>(`/api/audit?entityType=visit&entityId=${visitId}`),
  });
  return (
    <div className="mt-3 border-t border-dashed border-line pt-2.5 text-[13px] text-muted">
      <b className="text-ink">Edit history</b>
      {error && <p role="alert">{errorMessage(error)}</p>}
      {!data && !error && <SkeletonRows rows={2} label="Loading edit history" />}
      {data && (
        <ul className="mt-1.5 list-disc pl-4.5">
          {[...data.entries].reverse().map((e) => (
            <li key={e._id} className="my-1 break-words">
              {describeAudit(e)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
