import { Router } from 'express';
import { z } from 'zod';
import { startOfManilaDay, startOfManilaMonth, startOfManilaWeek } from '../lib/manilaTime.js';
import { parseQuery } from '../lib/validate.js';
import { Visit } from '../visits/model.js';

const DAY = 86_400_000;
const MANILA = 8 * 3_600_000;
const NOT_VOIDED = { status: { $ne: 'voided' as const } };
// Heatmap rows as minutes after Manila midnight: 07:30–9, 9–11, 11–1, 1–3, 3–5.
const BLOCKS = [450, 540, 660, 780, 900, 1020];

/** Current period [start, now) and the same span one period earlier. */
function periods(range: 'today' | 'week' | 'month', now: Date) {
  const start = range === 'today' ? startOfManilaDay(now) : range === 'week' ? startOfManilaWeek(now) : startOfManilaMonth(now);
  const span = now.getTime() - start.getTime();
  const prevStart = range === 'month' ? startOfManilaMonth(new Date(start.getTime() - 1)) : new Date(start.getTime() - 7 * DAY);
  const prevEnd = new Date(Math.min(prevStart.getTime() + span, start.getTime()));
  return { start, prevStart, prevEnd };
}

export const dashboardRouter = Router();

dashboardRouter.get('/', async (req, res) => {
  const { range } = parseQuery(z.object({ range: z.enum(['today', 'week', 'month']).default('today') }), req.query);
  const now = new Date();
  const { start, prevStart, prevEnd } = periods(range, now);
  const monthStart = startOfManilaMonth(now);
  const year = new Date(now.getTime() + MANILA).getUTCFullYear();
  const lastYearStart = new Date(Date.UTC(year - 1, 0, 1) - MANILA);

  const [inPeriod, visitsPrev, openVisits, monthVisits, byMonth] = await Promise.all([
    Visit.find({ ...NOT_VOIDED, timeIn: { $gte: start, $lte: now } }, 'status outcome timeIn timeOut').lean(),
    Visit.countDocuments({ ...NOT_VOIDED, timeIn: { $gte: prevStart, $lt: prevEnd } }),
    Visit.find({ status: 'open' }, 'timeIn complaintCategory student')
      .sort({ timeIn: 1 })
      .populate('student', 'studentNumber firstName lastName program yearLevel allergies')
      .lean(),
    Visit.find({ ...NOT_VOIDED, timeIn: { $gte: monthStart, $lte: now } }, 'timeIn complaintCategory').lean(),
    Visit.aggregate<{ _id: { y: number; m: number }; visits: number; sentHome: number }>([
      { $match: { ...NOT_VOIDED, timeIn: { $gte: lastYearStart } } },
      { $addFields: { local: { $add: ['$timeIn', MANILA] } } },
      {
        $group: {
          _id: { y: { $year: '$local' }, m: { $month: '$local' } },
          visits: { $sum: 1 },
          sentHome: { $sum: { $cond: [{ $eq: ['$outcome', 'sent_home'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const closed = inPeriod.filter((v) => v.status === 'closed' && v.timeOut);
  const avgMinutes = closed.length
    ? Math.round(closed.reduce((s, v) => s + (v.timeOut!.getTime() - v.timeIn.getTime()), 0) / closed.length / 60_000)
    : null;

  const monthly = { year, visits: Array(12).fill(0), lastYear: Array(12).fill(0), sentHome: Array(12).fill(0) };
  for (const r of byMonth) {
    if (r._id.y === year) {
      monthly.visits[r._id.m - 1] = r.visits;
      monthly.sentHome[r._id.m - 1] = r.sentHome;
    } else if (r._id.y === year - 1) monthly.lastYear[r._id.m - 1] = r.visits;
  }

  // shortcut: heatmap and complaint counts are computed in JS over this month's visits (a few hundred rows);
  // move to aggregation if a month ever holds many thousands.
  const counts = BLOCKS.slice(0, 5).map(() => Array(5).fill(0));
  const byCategory = new Map<string, number>();
  for (const v of monthVisits) {
    byCategory.set(v.complaintCategory, (byCategory.get(v.complaintCategory) ?? 0) + 1);
    const local = new Date(v.timeIn.getTime() + MANILA);
    const col = local.getUTCDay() - 1; // Mon = 0
    const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
    const row = BLOCKS.findIndex((b, i) => i < 5 && minutes >= b && minutes < BLOCKS[i + 1]);
    if (col >= 0 && col < 5 && row >= 0) counts[row][col]++;
  }
  const sorted = [...byCategory].sort((a, b) => b[1] - a[1]).map(([category, count]) => ({ category, count }));
  const others = sorted.slice(5).reduce((s, c) => s + c.count, 0);

  res.json({
    range,
    kpis: {
      visits: inPeriod.length,
      visitsPrev,
      sentHome: inPeriod.filter((v) => v.outcome === 'sent_home').length,
      referred: inPeriod.filter((v) => v.outcome === 'referred').length,
      avgMinutes,
    },
    openVisits,
    topComplaint: sorted[0] ?? null,
    monthly,
    heatmap: { counts },
    topComplaints: others ? [...sorted.slice(0, 5), { category: 'others', count: others }] : sorted.slice(0, 5),
  });
});
