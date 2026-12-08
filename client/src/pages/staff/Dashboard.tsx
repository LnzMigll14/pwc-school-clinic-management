import { plural } from '../../lib/format';
import { useState } from 'react';
import { Loading, Skeleton } from '../../components/Skeleton';
import { ArrowDown, ArrowUp, Clock, Download, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AllergyBox } from '../../components/AllergyBox';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { CloseVisitModal } from '../../components/CloseVisitModal';
import { EmptyState } from '../../components/EmptyState';
import { FormError } from '../../components/Field';
import { PillGroup } from '../../components/PillGroup';
import { api, errorMessage } from '../../lib/api';
import { CATEGORY_LABEL, type ComplaintCategory } from '../../lib/labels';
import { formatFullDate, formatTime } from '../../lib/time';
import type { Student } from '../../lib/types';
import { ComplaintsDonut, Heatmap, MiniBars, MiniRing, MonthlyChart, type ComplaintCount, type Monthly } from './DashboardCharts';
import { CountUp } from '../../components/CountUp';

type Range = 'today' | 'week' | 'month';

interface OpenVisit {
  _id: string;
  timeIn: string;
  complaintCategory: ComplaintCategory;
  student: Pick<Student, '_id' | 'studentNumber' | 'firstName' | 'lastName' | 'program' | 'yearLevel' | 'allergies'>;
}

interface DashboardData {
  kpis: {
    visits: number;
    visitsPrev: number;
    sentHome: number;
    referred: number;
    avgMinutes: number | null;
  };
  openVisits: OpenVisit[];
  topComplaint: ComplaintCount | null;
  monthly: Monthly;
  heatmap: { counts: number[][] };
  topComplaints: ComplaintCount[];
}

const RANGES = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
] as const;
const RANGE_NOUN: Record<Range, string> = {
  today: 'today',
  week: 'this week',
  month: 'this month',
};

const manila = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', ...opts });
const weekday = manila({ weekday: 'long' });
const monthIndex = (d: Date) => Number(manila({ month: 'numeric' }).format(d)) - 1;

function compareLabel(range: Range, now: Date) {
  return range === 'today' ? `vs last ${weekday.format(now)}` : range === 'week' ? 'vs last week' : 'vs last month';
}

function Delta({ now, prev }: { now: number; prev: number }) {
  const d = now - prev;
  return (
    <Chip tone="onDark">
      {d === 0 ? (
        'No change'
      ) : (
        <span className="inline-flex items-center gap-1">
          {d > 0 ? <ArrowUp aria-hidden="true" size={14} strokeWidth={2.5} /> : <ArrowDown aria-hidden="true" size={14} strokeWidth={2.5} />}
          <span className="sr-only">{d > 0 ? 'Up' : 'Down'}</span> {Math.abs(d)}
        </span>
      )}
    </Chip>
  );
}

const label = 'text-[15px] font-semibold';
const big = 'text-[38px] leading-none font-bold tracking-tight whitespace-nowrap';
const figure = 'mt-4 mb-3 flex items-end justify-between gap-3';
const foot = 'mt-4.5 block border-t border-dashed border-line pt-3.5 text-[15px] font-semibold underline underline-offset-4';

export default function Dashboard() {
  const [range, setRange] = useState<Range>('today');
  const [closing, setClosing] = useState<OpenVisit | null>(null);
  const { data, error, isPending } = useQuery({
    queryKey: ['dashboard', range],
    queryFn: () => api<DashboardData>(`/api/dashboard?range=${range}`),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
  const now = new Date();
  const m = monthIndex(now);
  const recentMonths = data ? data.monthly.visits.slice(Math.max(0, m - 5), m + 1) : [];
  // Share of the period's visits that didn't go back to class.
  const leftClass = data && data.kpis.visits ? (data.kpis.sentHome + data.kpis.referred) / data.kpis.visits : 0;

  return (
    <>
      <div className="mt-7 mb-5.5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[32px] font-bold tracking-tight sm:text-[44px]">Dashboard</h1>
        {data && (
          <div className="flex items-center gap-2.5 rounded-full bg-card px-4.5 py-2.5 font-semibold whitespace-nowrap">
            <span className="h-2.5 w-2.5 rounded-full bg-maroon shadow-[0_0_0_4px_#6E303322]" />
            {data.openVisits.length} in clinic now
          </div>
        )}
      </div>

      <div className="mb-5.5 flex flex-wrap items-center justify-between gap-4">
        <PillGroup label="Period" options={RANGES} value={range} onChange={setRange} />
        <div className="flex items-center gap-2 text-muted">
          <Clock aria-hidden="true" size={17} />
          {formatFullDate(now)}
        </div>
        <div className="flex gap-2.5">
          <Button disabled title="Coming with exports">
            <Download aria-hidden="true" size={18} strokeWidth={2.25} /> Export
          </Button>
          <Link to="/visits/new" className="press inline-flex items-center gap-2 rounded-full border border-maroon bg-maroon px-5 py-3 font-semibold text-maroon-ink hover:bg-maroon-deep">
            <Plus aria-hidden="true" size={18} strokeWidth={2.25} /> New visit
          </Link>
        </div>
      </div>

      {error && <FormError message={errorMessage(error)} />}
      {isPending && <DashboardSkeleton />}

      {data && (
        <>
          <section className="grid grid-cols-4 gap-5 max-[1100px]:grid-cols-2 max-[640px]:grid-cols-1">
            <Card tone="dark">
              <div className={`${label} text-maroon-muted`}>Visits {RANGE_NOUN[range]}</div>
              <div className={figure}>
                <div className={big}>
                  <CountUp value={data.kpis.visits} />
                </div>
                <MiniBars dark values={recentMonths} label={`Visits per month, last ${recentMonths.length} months`} />
              </div>
              <Delta now={data.kpis.visits} prev={data.kpis.visitsPrev} /> <span className="ml-1.5 text-sm text-maroon-muted">{compareLabel(range, now)}</span>
              <Link to="/visits" className={`${foot} border-white/30`}>
                See visits
              </Link>
            </Card>
            <Card>
              <div className={`${label} text-muted`}>Sent home · Referred</div>
              <div className={figure}>
                <div className={big}>
                  <CountUp value={data.kpis.sentHome} /> · <CountUp value={data.kpis.referred} />
                </div>
                <MiniRing share={leftClass} label={`${Math.round(leftClass * 100)}% of visits ${RANGE_NOUN[range]} ended in sent home or referred`} />
              </div>
              <span className="text-sm text-muted">{RANGE_NOUN[range]}</span>
              <Link to="/visits" className={foot}>
                See outcomes
              </Link>
            </Card>
            <Card tone="soft">
              <div className={`${label} text-muted`}>Avg time in clinic</div>
              <div className={figure}>
                <div className={big}>
                  {data.kpis.avgMinutes === null ? (
                    '—'
                  ) : (
                    <>
                      <CountUp value={data.kpis.avgMinutes} /> min
                    </>
                  )}
                </div>
                {data.kpis.avgMinutes !== null && <MiniRing share={data.kpis.avgMinutes / 60} label={`${data.kpis.avgMinutes} of 60 minutes`} />}
              </div>
              <span className="text-sm text-muted">closed visits {RANGE_NOUN[range]}</span>
              <Link to="/visits" className={foot}>
                See visits
              </Link>
            </Card>
            <Card tone="soft">
              {/* Chart sits beside the title here: the complaint name needs the full width. */}
              <div className="flex items-start justify-between gap-3">
                <div className={`${label} text-muted`}>Top complaint</div>
                {data.topComplaints.length > 1 && (
                  <MiniBars small values={data.topComplaints.map((c) => c.count)} highlight={0} label="Visits per complaint this month, most common first" />
                )}
              </div>
              <div className={`${big} mt-1.5 mb-3 truncate`} title={data.topComplaint ? CATEGORY_LABEL[data.topComplaint.category] : undefined}>
                {data.topComplaint ? CATEGORY_LABEL[data.topComplaint.category] : '—'}
              </div>
              {data.topComplaint && <Chip>{plural(data.topComplaint.count, 'visit')}</Chip>}
              <span className="ml-1.5 text-sm text-muted">this month</span>
              <Link to="/visits" className={foot}>
                See visits
              </Link>
            </Card>
          </section>

          <section className="mt-5 grid grid-cols-[1fr_1.65fr] gap-5 max-[1100px]:grid-cols-1">
            <Card tone="dark">
              <h2 className="flex items-center gap-2.5 text-[19px] font-bold">
                In the clinic now <span className="text-[15px] font-normal text-maroon-muted">· open visits</span>
              </h2>
              {data.openVisits.length === 0 ? (
                <EmptyState className="text-left text-maroon-muted">No one is in the clinic right now.</EmptyState>
              ) : (
                <ul className="mt-4.5">
                  {data.openVisits.map((v, i) => (
                    <li key={v._id} style={{ ['--i' as string]: i }} className="animate-rise grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-b border-white/20 py-3.5 last:border-0">
                      <div className="min-w-0">
                        <Link to={`/students/${v.student._id}`} className="block truncate text-base font-bold hover:underline">
                          {v.student.firstName} {v.student.lastName}
                        </Link>
                        <div className="text-[13px] text-maroon-muted">
                          {v.student.studentNumber} · {v.student.program} {v.student.yearLevel} · {CATEGORY_LABEL[v.complaintCategory]}
                        </div>
                        <AllergyBox allergies={v.student.allergies} variant="chip" />
                      </div>
                      <div className="text-right text-[13px] text-maroon-muted">in {formatTime(v.timeIn)}</div>
                      <Button size="sm" variant="light" className="col-start-2 justify-self-end self-start" onClick={() => setClosing(v)}>
                        Close visit
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <MonthlyChart monthly={data.monthly} nowMonth={monthIndex(now)} />
            </Card>
          </section>

          <section className="mt-5 grid grid-cols-[1.4fr_1fr] gap-5 max-[1100px]:grid-cols-1">
            <Card>
              <Heatmap counts={data.heatmap.counts} />
            </Card>
            <Card>
              <ComplaintsDonut items={data.topComplaints} />
            </Card>
          </section>
        </>
      )}

      {closing && <CloseVisitModal visitId={closing._id} studentName={`${closing.student.firstName} ${closing.student.lastName}`} onClose={() => setClosing(null)} />}
    </>
  );
}

/** Same grid as the loaded dashboard, so nothing jumps when the numbers arrive. */
function DashboardSkeleton() {
  return (
    <Loading label="Loading dashboard">
      <div className="grid grid-cols-4 gap-5 max-[1100px]:grid-cols-2 max-[640px]:grid-cols-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-[180px] rounded-[28px] px-6 py-6 ${i === 0 ? 'bg-maroon-deep' : i === 1 ? 'bg-card' : 'bg-card-soft'}`}>
            <Skeleton dark={i === 0} className="h-4 w-28" />
            <Skeleton dark={i === 0} className="mt-5 h-9 w-20" />
            <Skeleton dark={i === 0} className="mt-4 h-3.5 w-32" />
          </div>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-[2fr_1fr] gap-5 max-[1100px]:grid-cols-1">
        <div className="h-[340px] rounded-[28px] bg-card p-6">
          <Skeleton className="h-5 w-40" />
          <div className="mt-8 flex h-[230px] items-end gap-3">
            {[30, 45, 38, 60, 52, 70, 64, 80, 58, 72, 66, 40].map((h, i) => (
              <Skeleton key={i} className="flex-1 rounded-full" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
        <div className="h-[340px] rounded-[28px] bg-card p-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mx-auto mt-10 h-[190px] w-[190px] rounded-full" />
        </div>
      </div>
    </Loading>
  );
}
