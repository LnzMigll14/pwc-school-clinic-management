import { useState } from 'react';
import { SkeletonRows } from '../../components/Skeleton';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { CloseVisitModal } from '../../components/CloseVisitModal';
import { EmptyState } from '../../components/EmptyState';
import { FormError, inputClass } from '../../components/Field';
import { PillGroup } from '../../components/PillGroup';
import { api, errorMessage } from '../../lib/api';
import { CATEGORY_LABEL, OUTCOME_LABEL, titledName } from '../../lib/labels';
import { formatDateTime, manilaDayRange } from '../../lib/time';
import type { StaffRef, Student, Visit } from '../../lib/types';

type Tab = 'open' | 'all' | 'voided';
type ListVisit = Visit & { student: Pick<Student, '_id' | 'studentNumber' | 'firstName' | 'lastName'> };
const PAGE = 50;

export default function Visits() {
  const [tab, setTab] = useState<Tab>('open');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [closing, setClosing] = useState<ListVisit | null>(null);

  const qs = new URLSearchParams();
  if (tab !== 'all') qs.set('status', tab);
  if (from) qs.set('from', manilaDayRange(from).from);
  if (to) qs.set('to', manilaDayRange(to).to);
  qs.set('page', String(page));

  const list = useQuery({
    queryKey: ['visits', 'list', qs.toString()],
    queryFn: () => api<{ visits: ListVisit[]; total: number }>(`/api/visits?${qs}`),
    placeholderData: keepPreviousData,
  });
  const openCount = useQuery({ queryKey: ['visits', 'openCount'], queryFn: () => api<{ total: number }>('/api/visits?status=open'), refetchInterval: 60_000 });

  const reset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };
  const total = list.data?.total ?? 0;
  const first = total ? (page - 1) * PAGE + 1 : 0;
  const last = Math.min(page * PAGE, total);

  return (
    <>
      <div className="mt-7 mb-5.5 flex items-center justify-between gap-4">
        <h1 className="text-[30px] font-bold sm:text-[40px] tracking-tight">Visits</h1>
        <Link to="/visits/new" className="press inline-flex items-center gap-2 rounded-full border border-maroon bg-maroon px-5 py-3 font-semibold text-maroon-ink hover:bg-maroon-deep">
          <Plus aria-hidden="true" size={18} strokeWidth={2.25} /> New visit
        </Link>
      </div>

      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <PillGroup
          label="Status"
          options={[
            { value: 'open', label: openCount.data ? `Open (${openCount.data.total})` : 'Open' },
            { value: 'all', label: 'All' },
            { value: 'voided', label: 'Voided' },
          ]}
          value={tab}
          onChange={reset(setTab)}
        />
        <div className="flex items-end gap-3">
          {[
            ['From', from, setFrom],
            ['To', to, setTo],
          ].map(([label, value, set]) => (
            <label key={label as string} className="text-sm font-semibold">
              {label as string}
              <input type="date" className={`${inputClass} mt-1 block`} value={value as string} onChange={(e) => reset(set as (v: string) => void)(e.target.value)} />
            </label>
          ))}
          {(from || to) && (
            <Button size="sm" className="mb-2" onClick={() => (setFrom(''), setTo(''), setPage(1))}>
              Clear dates
            </Button>
          )}
        </div>
      </div>

      <Card className="md:overflow-x-auto">
        {list.error && <FormError message={errorMessage(list.error)} />}
        {!list.data && !list.error && <SkeletonRows rows={6} label="Loading visits" />}
        {list.data && total === 0 && (
          <EmptyState>{tab === 'open' && !from && !to ? 'No one is in the clinic right now.' : 'No visits match these filters.'}</EmptyState>
        )}
        {list.data && total > 0 && (
          <table className="w-full text-left text-sm max-md:block md:min-w-[720px]">
            <thead className="text-muted max-md:hidden">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">Time in</th>
                <th className="py-2 pr-3 font-semibold">Student</th>
                <th className="py-2 pr-3 font-semibold">Complaint</th>
                <th className="py-2 pr-3 font-semibold">Outcome</th>
                <th className="py-2 pr-3 font-semibold">Handled by</th>
                <th className="py-2" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="max-md:block">
              {list.data.visits.map((v) => {
                const voided = v.status === 'voided';
                return (
                  <tr key={v._id} className="border-b border-line last:border-0 max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:gap-y-2.5 max-md:py-3.5">
                    <td className="py-3 pr-3 whitespace-nowrap max-md:hidden">{formatDateTime(v.timeIn)}</td>
                    <td className="max-w-[240px] py-3 pr-3 max-md:max-w-none max-md:p-0">
                      <Link to={`/students/${v.student._id}?open=${v._id}`} className="block font-semibold break-words hover:underline">
                        {v.student.firstName} {v.student.lastName}
                      </Link>
                      <span className="text-muted">{v.student.studentNumber}</span>
                      <span className="mt-0.5 block text-muted md:hidden">
                        <span className={voided ? 'line-through' : 'font-semibold text-ink'}>{CATEGORY_LABEL[v.complaintCategory]}</span> · {formatDateTime(v.timeIn)}
                      </span>
                    </td>
                    <td className={`py-3 pr-3 max-md:hidden ${voided ? 'text-muted line-through' : ''}`}>{CATEGORY_LABEL[v.complaintCategory]}</td>
                    <td className="py-3 pr-3 max-md:max-w-[150px] max-md:p-0 max-md:text-right">
                      {voided ? (
                        <span className="press inline-flex items-center gap-2 rounded-full border border-dashed border-muted px-2.5 py-0.5 text-xs font-bold break-words text-muted">Voided · {v.voidReason}</span>
                      ) : v.status === 'open' ? (
                        <span className="rounded-full bg-maroon px-2.5 py-0.5 text-xs font-bold text-maroon-ink">Open</span>
                      ) : (
                        v.outcome && <Chip>{OUTCOME_LABEL[v.outcome]}</Chip>
                      )}
                    </td>
                    <td className="py-3 pr-3 max-md:hidden">{typeof v.handledBy === 'object' ? titledName(v.handledBy as StaffRef) : ''}</td>
                    <td className={`py-3 text-right max-md:col-span-2 max-md:p-0 max-md:text-left ${v.status === 'open' ? '' : 'max-md:hidden'}`}>
                      {v.status === 'open' && (
                        <Button size="sm" variant="primary" onClick={() => setClosing(v)}>
                          Close visit
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {total > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
            <span>
              Showing {first}–{last} of {total}
            </span>
            <div className="flex gap-2">
              <Button size="sm" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft aria-hidden="true" size={16} strokeWidth={2.25} /> Prev
              </Button>
              <Button size="sm" aria-label="Next page" disabled={last >= total} onClick={() => setPage(page + 1)}>
                Next <ChevronRight aria-hidden="true" size={16} strokeWidth={2.25} />
              </Button>
            </div>
          </div>
        )}
      </Card>
      {closing && <CloseVisitModal visitId={closing._id} studentName={`${closing.student.firstName} ${closing.student.lastName}`} onClose={() => setClosing(null)} />}
    </>
  );
}
