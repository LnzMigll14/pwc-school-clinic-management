import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Loading, Skeleton, SkeletonRows } from '../../components/Skeleton';
import { useAuth } from '../../auth/AuthProvider';
import { AllergyBox } from '../../components/AllergyBox';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { FormError } from '../../components/Field';
import { Seal } from '../../components/Seal';
import { api, errorMessage } from '../../lib/api';
import { CATEGORY_LABEL, OUTCOME_LABEL, medicineGiven } from '../../lib/labels';
import { formatDateTime } from '../../lib/time';
import type { Student, VisitHistory } from '../../lib/types';

/** The student's read-only view: phone-first, no staff navigation, no edit controls. */
export default function MyRecords() {
  const { logout } = useAuth();
  const profile = useQuery({ queryKey: ['me', 'profile'], queryFn: () => api<{ student: Student }>('/api/me/profile') });
  const history = useQuery({ queryKey: ['me', 'visits'], queryFn: () => api<VisitHistory>('/api/me/visits') });
  const s = profile.data?.student;

  return (
    <main className="mx-auto max-w-[480px] px-4.5 pt-6 pb-10">
      <div className="mb-4.5 flex items-center justify-between">
        <Seal size={38} />
        <div className="flex items-center gap-4">
          <Link to="/change-password" className="font-semibold text-muted underline-offset-4 hover:underline">
            Change password
          </Link>
          <button type="button" className="font-semibold text-muted underline-offset-4 hover:underline" onClick={() => logout()}>
            Log out
          </button>
        </div>
      </div>
      {profile.error && <FormError message={errorMessage(profile.error)} />}
      {!s && !profile.error && (
        <Loading label="Loading your records">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-3 mb-4.5 h-4 w-3/4" />
          <div className="mb-3.5 space-y-3 rounded-3xl bg-maroon-deep p-4.5">
            <Skeleton dark className="h-3.5 w-2/3" />
            <Skeleton dark className="h-3.5 w-1/2" />
            <Skeleton dark className="h-3.5 w-3/5" />
          </div>
        </Loading>
      )}
      {s && (
        <>
          <h1 className="text-[28px] font-bold tracking-tight break-words">Hi, {s.firstName}</h1>
          <p className="mt-1.5 mb-4.5 text-muted">Your clinic records. Only you and clinic staff can see these.</p>
          <Card tone="dark" className="mb-3.5 !rounded-3xl !p-4.5">
            <AllergyBox allergies={s.allergies} prefix="Allergy on file" />
            <dl className="grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-maroon-muted">Student no.</dt>
              <dd>{s.studentNumber}</dd>
              <dt className="text-maroon-muted">Program</dt>
              <dd className="break-words">
                {s.program} {s.yearLevel}
              </dd>
              <dt className="text-maroon-muted">Guardian</dt>
              <dd className="break-words">{s.guardian.name}</dd>
            </dl>
            <p className="mt-3 text-xs text-maroon-muted">Something wrong? Tell the clinic staff.</p>
          </Card>
        </>
      )}
      <Card className="!rounded-3xl !p-4.5">
        <h2 className="mb-2 text-[17px] font-bold">
          My visits {history.data && history.data.counts.total > 0 && <span className="text-[15px] font-normal text-muted">· {history.data.counts.total} total</span>}
        </h2>
        {history.error && <FormError message={errorMessage(history.error)} />}
        {!history.data && !history.error && <SkeletonRows rows={3} label="Loading visits" />}
        {history.data?.visits.length === 0 && <EmptyState>You haven't visited the clinic yet.</EmptyState>}
        {history.data?.visits.map((v) => {
          const voided = v.status === 'voided';
          return (
            <div key={v._id} className="border-t border-line py-3 text-sm first-of-type:border-0">
              <div className="flex items-start justify-between gap-3">
                <b className={voided ? 'text-muted line-through' : ''}>{formatDateTime(v.timeIn)}</b>
                {voided ? (
                  <span className="rounded-full border border-dashed border-muted px-2.5 py-0.5 text-xs font-bold text-muted">Voided</span>
                ) : v.status === 'open' ? (
                  <span className="rounded-full bg-maroon px-2.5 py-0.5 text-xs font-bold text-maroon-ink">In clinic</span>
                ) : (
                  v.outcome && <Chip>{OUTCOME_LABEL[v.outcome]}</Chip>
                )}
              </div>
              {voided ? (
                <>
                  <p className="mt-1 text-muted line-through">{CATEGORY_LABEL[v.complaintCategory]}</p>
                  <p className="text-muted">Entered by mistake. Not part of your record.</p>
                </>
              ) : (
                <>
                  <p className="mt-1 font-semibold">{CATEGORY_LABEL[v.complaintCategory]}</p>
                  {v.assessment && <p className="break-words text-muted">{v.assessment}</p>}
                  {v.treatment && <p className="break-words text-muted">{v.treatment}</p>}
                  {v.medicines?.map((m) => (
                    <p key={m.medicine._id} className="text-muted">
                      {medicineGiven(m)}
                    </p>
                  ))}
                </>
              )}
            </div>
          );
        })}
      </Card>
    </main>
  );
}
