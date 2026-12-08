import { useState } from 'react';
import { EmptyState } from '../../components/EmptyState';
import { PillGroup } from '../../components/PillGroup';
import { plural } from '../../lib/format';
import { CATEGORY_LABEL } from '../../lib/labels';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHADES = ['#EEE8E2', '#D9C3BF', '#B98C8B', '#8E5154', '#4A1D20'];
const DONUT = ['#4A1D20', '#6E3033', '#8E5154', '#B98C8B', '#D9C3BF', '#E8E2DB'];
const BLOCKS = ['7:30 – 9 AM', '9 – 11 AM', '11 AM – 1 PM', '1 – 3 PM', '3 – 5 PM'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** Smallest 1/2/5 × 10^k step so that 4 steps cover max. */
function niceStep(max: number) {
  const raw = Math.max(max, 4) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
}

export interface Monthly {
  year: number;
  visits: number[];
  lastYear: number[];
  sentHome: number[];
}

/** Bars per month: current month solid, past hatched, future dashed; dashed line = average of finished months. */
export function MonthlyChart({ monthly, nowMonth }: { monthly: Monthly; nowMonth: number }) {
  const [year, setYear] = useState(monthly.year);
  const [hover, setHover] = useState<number | null>(null);
  const isCurrent = year === monthly.year;
  const values = isCurrent ? monthly.visits : monthly.lastYear;
  const done = isCurrent ? nowMonth : 12; // months finished in the shown year
  const step = niceStep(Math.max(...values));
  const max = step * 4;
  const avg = done ? values.slice(0, done).reduce((a, b) => a + b, 0) / done : 0;
  const total = values.reduce((a, b) => a + b, 0);

  function tip(i: number) {
    const v = values[i];
    const prev = monthly.lastYear[i];
    const pct = isCurrent && prev ? Math.round(((v - prev) / prev) * 100) : null;
    return (
      <>
        <b className="mb-1.5 block text-[15px]">
          {MONTHS[i]} {year}
          {isCurrent && i === nowMonth ? ' (so far)' : ''}
        </b>
        <TipRow k="Visits" v={v} />
        {isCurrent && <TipRow k="Sent home" v={monthly.sentHome[i]} />}
        {pct !== null && <TipRow k="vs last year" v={`${pct > 0 ? '+' : ''}${pct}%`} />}
      </>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2.5">
        <h2 className="min-w-0 text-[19px] font-bold">
          Visits per month <span className="text-[15px] font-normal text-muted max-sm:block">{isCurrent ? `${total.toLocaleString()} so far this year` : `${total.toLocaleString()} in ${year}`}</span>
        </h2>
        <PillGroup
          label="Year"
          className="ml-auto text-sm"
          options={[monthly.year - 1, monthly.year].map((y) => ({
            value: String(y),
            label: String(y),
          }))}
          value={String(year)}
          onChange={(y) => setYear(Number(y))}
        />
      </div>
      <div className="mt-5 grid h-[330px] grid-cols-[40px_1fr]">
        <div className="flex flex-col justify-between pb-7 text-[13px] text-muted" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((k) => (
            <span key={k}>{k * step}</span>
          ))}
        </div>
        <div className="relative flex items-end gap-[clamp(6px,1.2vw,14px)] border-b border-dashed border-line px-1.5 pb-7">
          {[1, 2, 3].map((k) => (
            <div key={k} className="absolute inset-x-0 border-t border-line" style={{ bottom: `calc(28px + ${k * 25}% - ${k * 7}px)` }} aria-hidden="true" />
          ))}
          {avg > 0 && (
            <div className="absolute inset-x-0 z-[2] border-t-[1.5px] border-dashed border-[#9C9088]" style={{ bottom: `calc(28px + ${avg / max} * (100% - 28px))` }}>
              <em className="absolute right-0 -top-3.5 rounded-full border border-line bg-card px-2.5 py-0.5 text-xs not-italic">avg {Math.round(avg)}</em>
            </div>
          )}
          {values.map((v, i) => {
            const kind = isCurrent && i === nowMonth ? 'now' : isCurrent && i > nowMonth ? 'future' : 'past';
            return (
              <div
                key={`${year}-${i}`}
                tabIndex={0}
                role="img"
                aria-label={`${MONTHS[i]} ${year}: ${plural(v, 'visit')}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="animate-bar relative flex-1 rounded-full"
                style={{
                  ['--i' as string]: i,
                  height: kind === 'future' ? '100%' : `max(${(v / max) * 100}%, 6px)`,
                  maxHeight: '100%',
                  background:
                    kind === 'now'
                      ? 'linear-gradient(to top, var(--maroon-deep), var(--maroon) 70%, #9C5A5D)'
                      : kind === 'past'
                        ? 'repeating-linear-gradient(135deg, #CFC6BE 0 2px, #EEE9E3 2px 8px)'
                        : undefined,
                  border: kind === 'future' ? '1.5px dashed #C9C0B8' : undefined,
                }}
              >
                <span className={`absolute -bottom-[26px] left-1/2 -translate-x-1/2 text-[13px] ${kind === 'now' ? 'font-bold text-ink' : 'text-muted'}`} aria-hidden="true">
                  <span className="sm:hidden">{MONTHS[i][0]}</span>
                  <span className="max-sm:hidden">{MONTHS[i]}</span>
                </span>
                {hover === i && (
                  <div
                    className={`pointer-events-none absolute bottom-full z-10 mb-2 min-w-[190px] rounded-2xl bg-maroon-deep px-4 py-3 text-[13px] text-maroon-ink ${i > 8 ? 'right-0' : i < 3 ? 'left-0' : 'left-1/2 -translate-x-1/2'}`}
                  >
                    {tip(i)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function TipRow({ k, v }: { k: string; v: number | string }) {
  return (
    <div className="flex justify-between gap-4 py-0.5 text-maroon-muted">
      {k} <i className="font-semibold not-italic text-maroon-ink">{v}</i>
    </div>
  );
}

/** Weekday × school-hour blocks, shaded relative to the busiest cell. */
export function Heatmap({ counts }: { counts: number[][] }) {
  const max = Math.max(...counts.flat());
  const shade = (n: number) => SHADES[max ? Math.min(4, Math.ceil((n / max) * 4)) : 0];
  return (
    <>
      <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[19px] font-bold">
        Busiest times <span className="text-[15px] font-normal text-muted">· this month</span>
        <span className="ml-auto flex items-center gap-1 text-[13px] font-normal text-muted" aria-hidden="true">
          0
          {SHADES.map((c) => (
            <i key={c} className="inline-block h-[18px] w-[18px] rounded-md" style={{ background: c }} />
          ))}
          {max}
        </span>
      </h2>
      <div className="mt-4.5 grid grid-cols-[88px_repeat(5,1fr)] items-center gap-1.5 sm:grid-cols-[110px_repeat(5,1fr)] sm:gap-2 text-[13px] text-muted">
        <span />
        {DAYS.map((d) => (
          <span key={d} className="text-center">
            {d}
          </span>
        ))}
        {counts.map((row, r) => (
          <Row key={r} label={BLOCKS[r]} row={row} shade={shade} day={DAYS} />
        ))}
      </div>
    </>
  );
}

function Row({ label, row, shade, day }: { label: string; row: number[]; shade: (n: number) => string; day: string[] }) {
  return (
    <>
      <span>{label}</span>
      {row.map((n, c) => (
        <div key={c} className="h-10 rounded-xl" style={{ background: shade(n) }} title={plural(n, 'visit')} role="img" aria-label={`${day[c]} ${label}: ${plural(n, 'visit')}`} />
      ))}
    </>
  );
}

export interface ComplaintCount {
  category: keyof typeof CATEGORY_LABEL;
  count: number;
}

export function ComplaintsDonut({ items }: { items: ComplaintCount[] }) {
  const total = items.reduce((s, c) => s + c.count, 0);
  const C = 2 * Math.PI * 70;
  let off = 0;
  return (
    <>
      <h2 className="flex items-center gap-2.5 text-[19px] font-bold">
        Top complaints <span className="text-[15px] font-normal text-muted">· this month</span>
      </h2>
      {total === 0 ? (
        <EmptyState>No visits this month yet.</EmptyState>
      ) : (
        <div className="mt-3.5 grid items-center gap-4 sm:grid-cols-[1fr_190px]">
          <ul className="text-sm">
            {items.map((c, i) => (
              <li key={c.category} className="flex items-center gap-2.5 border-b border-line py-1.5">
                <i
                  className="h-3 w-3 shrink-0 rounded"
                  style={{
                    background: c.category === 'others' ? DONUT[5] : DONUT[i],
                  }}
                />
                <span>{CATEGORY_LABEL[c.category]}</span>
                <span className="ml-auto font-semibold">{c.count}</span>
              </li>
            ))}
          </ul>
          <svg viewBox="0 0 200 200" width="190" height="190" className="justify-self-center max-sm:order-first max-sm:h-40 max-sm:w-40" role="img" aria-label={`${plural(total, 'visit')} this month by complaint`}>
            {items.map((c, i) => {
              const len = (c.count / total) * C;
              const seg = (
                <circle
                  key={c.category}
                  cx="100"
                  cy="100"
                  r="70"
                  fill="none"
                  stroke={c.category === 'others' ? DONUT[5] : DONUT[i]}
                  strokeWidth="30"
                  strokeDasharray={`${Math.max(len - (items.length > 1 ? 3 : 0), 0)} ${C}`}
                  strokeDashoffset={-off}
                  transform="rotate(-90 100 100)"
                  className="animate-ring"
                  style={{ ['--i' as string]: i }}
                />
              );
              off += len;
              return seg;
            })}
            <text x="100" y="98" textAnchor="middle" fontSize="30" fontWeight="700" fill="var(--ink)">
              {total}
            </text>
            <text x="100" y="122" textAnchor="middle" fontSize="13" fill="var(--muted)">
              visits
            </text>
          </svg>
        </div>
      )}
    </>
  );
}

/** Small bar strip for a stat card; the last (or `highlight`) bar is the one that matters. */
export function MiniBars({ values, label, dark = false, small = false, highlight = values.length - 1 }: { values: number[]; label: string; dark?: boolean; small?: boolean; highlight?: number }) {
  const max = Math.max(...values, 1);
  return (
    <div role="img" aria-label={label} className={`flex shrink-0 items-end gap-1 ${small ? 'h-8' : 'h-12'}`}>
      {values.map((v, i) => (
        <span
          key={i}
          style={{ height: `max(${(v / max) * 100}%, 14px)`, ['--i' as string]: i }}
          className={`animate-bar w-2 rounded-full ${i === highlight ? (dark ? 'bg-maroon-ink' : 'bg-maroon') : dark ? 'bg-white/25' : 'bg-maroon/25'}`}
        />
      ))}
    </div>
  );
}

/** Small progress ring for a stat card. `share` runs 0–1. */
export function MiniRing({ share, label }: { share: number; label: string }) {
  const C = 2 * Math.PI * 17;
  const len = Math.min(Math.max(share, 0), 1) * C;
  return (
    <svg viewBox="0 0 44 44" width="48" height="48" role="img" aria-label={label} className="shrink-0">
      <circle cx="22" cy="22" r="17" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="6" />
      <circle cx="22" cy="22" r="17" fill="none" stroke="var(--maroon)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${len} ${C}`} transform="rotate(-90 22 22)" className="animate-ring" />
    </svg>
  );
}
