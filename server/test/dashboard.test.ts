import { Visit } from '../src/visits/model.js';
import { createStaff, createStudentWithAccount, loginAs } from './helpers.js';

const NOW = new Date('2026-12-07T03:00:00Z'); // Monday 11:00 Manila

async function setup() {
  const { user: nurse, password } = await createStaff();
  const agent = await loginAs(nurse, password);
  const { student, user, password: sp } = await createStudentWithAccount({ allergies: ['Penicillin'] });
  const add = (timeIn: string, extra: Record<string, unknown> = {}) =>
    Visit.create({ student: student._id, handledBy: nurse._id, timeIn: new Date(timeIn), complaintCategory: 'headache', complaintText: 'x', status: 'open', ...extra });
  const closed = (timeIn: string, minutes: number, outcome: string, extra: Record<string, unknown> = {}) =>
    add(timeIn, { status: 'closed', outcome, timeOut: new Date(new Date(timeIn).getTime() + minutes * 60_000), referralNote: outcome === 'referred' ? 'ER' : undefined, ...extra });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  return { agent, student, add, closed, studentUser: user, studentPassword: sp };
}

afterEach(() => vi.useRealTimers());

test("today kpis count today's non-voided visits and compare with last Monday up to the same time", async () => {
  const { agent, add } = await setup();
  await add('2026-12-07T01:00:00Z');
  await add('2026-12-07T02:00:00Z');
  await add('2026-12-07T02:30:00Z', { status: 'voided', voidReason: 'dup' });
  await add('2026-11-30T01:00:00Z'); // last Monday 09:00 — counts
  await add('2026-11-30T04:00:00Z'); // last Monday 12:00 — after "now" time of day
  const res = await agent.get('/api/dashboard');
  expect(res.status).toBe(200);
  expect(res.body.range).toBe('today');
  expect(res.body.kpis.visits).toBe(2);
  expect(res.body.kpis.visitsPrev).toBe(1);
});

test('sentHome, referred and avgMinutes come from closed visits in range', async () => {
  const { agent, closed } = await setup();
  await closed('2026-12-07T00:30:00Z', 30, 'sent_home');
  await closed('2026-12-07T01:00:00Z', 50, 'referred');
  const res = await agent.get('/api/dashboard?range=today');
  expect(res.body.kpis).toMatchObject({ sentHome: 1, referred: 1, avgMinutes: 40 });
});

test('avgMinutes is null when no visit is closed', async () => {
  const { agent, add } = await setup();
  await add('2026-12-07T01:00:00Z');
  expect((await agent.get('/api/dashboard')).body.kpis.avgMinutes).toBeNull();
});

test('openVisits lists open visits oldest first with student allergies', async () => {
  const { agent, add, closed } = await setup();
  await add('2026-12-07T02:00:00Z', { complaintCategory: 'fever' });
  await add('2026-12-07T01:00:00Z', { complaintCategory: 'dizziness' });
  await closed('2026-12-07T00:00:00Z', 10, 'back_to_class');
  const { openVisits } = (await agent.get('/api/dashboard')).body;
  expect(openVisits.map((v: { complaintCategory: string }) => v.complaintCategory)).toEqual(['dizziness', 'fever']);
  expect(openVisits[0].student.allergies).toEqual(['Penicillin']);
});

test('monthly has 12 numbers for this year and last year; voided excluded', async () => {
  const { agent, add, closed } = await setup();
  await add('2026-03-10T02:00:00Z');
  await add('2026-03-11T02:00:00Z', { status: 'voided', voidReason: 'dup' });
  await add('2025-03-10T02:00:00Z');
  await closed('2026-03-12T02:00:00Z', 20, 'sent_home');
  await add('2026-11-30T16:30:00Z'); // Dec 1 00:30 Manila → December
  const { monthly } = (await agent.get('/api/dashboard')).body;
  expect(monthly.year).toBe(2026);
  expect(monthly.visits).toHaveLength(12);
  expect(monthly.visits[2]).toBe(2);
  expect(monthly.sentHome[2]).toBe(1);
  expect(monthly.lastYear[2]).toBe(1);
  expect(monthly.visits[11]).toBe(1);
  expect(monthly.visits[10]).toBe(0);
});

test('heatmap puts a Tuesday 11:30 Manila visit in row 2 col 1 and skips weekends', async () => {
  const { agent, add } = await setup();
  await add('2026-12-01T03:30:00Z'); // Tue 11:30 Manila
  await add('2026-12-05T02:00:00Z'); // Sat
  const { heatmap } = (await agent.get('/api/dashboard')).body;
  expect(heatmap.counts[2][1]).toBe(1);
  expect(heatmap.counts.flat().reduce((a: number, b: number) => a + b, 0)).toBe(1);
});

test('topComplaints groups beyond the top 5 into others', async () => {
  const { agent, add } = await setup();
  const cats = { headache: 5, fever: 4, stomach_ache: 3, dysmenorrhea: 3, dizziness: 2, cough_colds: 1, toothache: 1 };
  for (const [c, n] of Object.entries(cats)) for (let i = 0; i < n; i++) await add('2026-12-02T02:00:00Z', { complaintCategory: c });
  const { topComplaints, topComplaint } = (await agent.get('/api/dashboard?range=month')).body;
  expect(topComplaints).toHaveLength(6);
  expect(topComplaints[0]).toEqual({ category: 'headache', count: 5 });
  expect(topComplaints[5]).toEqual({ category: 'others', count: 2 });
  expect(topComplaint).toEqual({ category: 'headache', count: 5 });
});

test('student gets 403 and an unknown range gets 400', async () => {
  const { agent, studentUser, studentPassword } = await setup();
  expect((await agent.get('/api/dashboard?range=year')).status).toBe(400);
  const me = await loginAs(studentUser, studentPassword);
  expect((await me.get('/api/dashboard')).status).toBe(403);
});
