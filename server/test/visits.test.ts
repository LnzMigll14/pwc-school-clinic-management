import { Visit } from '../src/visits/model.js';
import { AuditLog } from '../src/audit/model.js';
import { createStaff, createStudentWithAccount, loginAs } from './helpers.js';

async function setup() {
  const { user: nurse, password } = await createStaff({ name: 'Nurse Santos', title: 'Nurse' });
  const agent = await loginAs(nurse, password);
  const { student, user: studentUser, password: studentPassword } = await createStudentWithAccount();
  return { nurse, agent, student, studentUser, studentPassword };
}

const base = (studentId: unknown) => ({ studentId: String(studentId), complaintCategory: 'headache', complaintText: 'Headache since morning' });

afterEach(() => {
  vi.useRealTimers();
});

test('create stamps timeIn and handledBy from session, ignoring timeIn/handledBy in body', async () => {
  const { agent, nurse, student } = await setup();
  const other = await createStaff();
  const before = Date.now();
  const res = await agent.post('/api/visits').send({ ...base(student._id), timeIn: '2020-01-01T00:00:00Z', handledBy: String(other.user._id) });
  expect(res.status).toBe(201);
  expect(new Date(res.body.visit.timeIn).getTime()).toBeGreaterThanOrEqual(before - 1000);
  expect(res.body.visit.handledBy._id ?? res.body.visit.handledBy).toBe(String(nurse._id));
  expect(res.body.visit.status).toBe('open');
  expect(await AuditLog.countDocuments({ entityType: 'visit', entityId: res.body.visit._id, action: 'create' })).toBe(1);
});

test('unknown student returns 404', async () => {
  const { agent } = await setup();
  expect((await agent.post('/api/visits').send(base('64b7f0000000000000000000'))).status).toBe(404);
});

test('two visits for the same student are two records; history returns both newest first', async () => {
  const { agent, student } = await setup();
  const first = await agent.post('/api/visits').send({ ...base(student._id), complaintText: 'first' });
  await new Promise((r) => setTimeout(r, 10));
  const second = await agent.post('/api/visits').send({ ...base(student._id), complaintText: 'second' });
  expect(first.body.visit._id).not.toBe(second.body.visit._id);
  const res = await agent.get(`/api/students/${student._id}/visits`);
  expect(res.status).toBe(200);
  expect(res.body.visits.map((v: { complaintText: string }) => v.complaintText)).toEqual(['second', 'first']);
  expect(res.body.counts.total).toBe(2);
  expect(res.body.visits[0].handledBy).toMatchObject({ name: 'Nurse Santos', title: 'Nurse' });
});

test('create with outcome closes the visit immediately', async () => {
  const { agent, student } = await setup();
  const res = await agent.post('/api/visits').send({ ...base(student._id), outcome: 'back_to_class' });
  expect(res.body.visit.status).toBe('closed');
  expect(res.body.visit.timeOut).toBeTruthy();
});

test.each([
  [{ temperatureC: 368 }, 'vitals.temperatureC'],
  [{ pulse: 0 }, 'vitals.pulse'],
  [{ bpSystolic: 80, bpDiastolic: 90 }, 'vitals.bpDiastolic'],
])('vitals %o are rejected naming %s', async (vitals, path) => {
  const { agent, student } = await setup();
  const res = await agent.post('/api/visits').send({ ...base(student._id), vitals });
  expect(res.status).toBe(400);
  expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
  expect(await Visit.countDocuments()).toBe(0);
});

test('valid vitals are stored', async () => {
  const { agent, student } = await setup();
  const res = await agent.post('/api/visits').send({ ...base(student._id), vitals: { temperatureC: 36.8, pulse: 82, bpSystolic: 110, bpDiastolic: 70, respiratoryRate: 18 } });
  expect(res.status).toBe(201);
  expect(res.body.visit.vitals.temperatureC).toBe(36.8);
});

test('referred without referralNote is rejected on create, PATCH and close', async () => {
  const { agent, student } = await setup();
  expect((await agent.post('/api/visits').send({ ...base(student._id), outcome: 'referred' })).status).toBe(400);
  const closed = (await agent.post('/api/visits').send({ ...base(student._id), outcome: 'back_to_class' })).body.visit;
  expect((await agent.patch(`/api/visits/${closed._id}`).send({ outcome: 'referred' })).status).toBe(400);
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  expect((await agent.post(`/api/visits/${v._id}/close`).send({ outcome: 'referred' })).status).toBe(400);
  const ok = await agent.post(`/api/visits/${v._id}/close`).send({ outcome: 'referred', referralNote: 'Davao Doctors Hospital ER' });
  expect(ok.status).toBe(200);
});

test('close sets outcome and timeOut; closing twice returns 409', async () => {
  const { agent, student } = await setup();
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  const res = await agent.post(`/api/visits/${v._id}/close`).send({ outcome: 'sent_home' });
  expect(res.body.visit).toMatchObject({ status: 'closed', outcome: 'sent_home' });
  expect(res.body.visit.timeOut).toBeTruthy();
  expect((await agent.post(`/api/visits/${v._id}/close`).send({ outcome: 'sent_home' })).status).toBe(409);
});

test('PATCH writes audit with from/to of changed fields only', async () => {
  const { agent, student } = await setup();
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  const res = await agent.patch(`/api/visits/${v._id}`).send({ assessment: 'Tension headache', complaintText: 'Headache since morning' });
  expect(res.status).toBe(200);
  const entry = await AuditLog.findOne({ entityId: v._id, action: 'update' }).lean();
  expect(entry!.changes).toEqual({ assessment: { from: null, to: 'Tension headache' } });
});

test('void requires a reason, sets voided fields, writes audit with note; second void and PATCH return 409', async () => {
  const { agent, nurse, student } = await setup();
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  expect((await agent.post(`/api/visits/${v._id}/void`).send({})).status).toBe(400);
  const res = await agent.post(`/api/visits/${v._id}/void`).send({ reason: 'Entered for wrong student' });
  expect(res.status).toBe(200);
  expect(res.body.visit).toMatchObject({ status: 'voided', voidReason: 'Entered for wrong student' });
  expect(res.body.visit.voidedBy._id ?? res.body.visit.voidedBy).toBe(String(nurse._id));
  const entry = await AuditLog.findOne({ entityId: v._id, action: 'void' }).lean();
  expect(entry!.note).toBe('Entered for wrong student');
  expect((await agent.post(`/api/visits/${v._id}/void`).send({ reason: 'again' })).status).toBe(409);
  const patch = await agent.patch(`/api/visits/${v._id}`).send({ assessment: 'x' });
  expect(patch.status).toBe(409);
  expect(patch.body.error.code).toBe('VISIT_VOIDED');
});

test('counts.thisMonth excludes voided and visits before the Manila month start', async () => {
  const { agent, nurse, student } = await setup();
  const make = (timeIn: string, status = 'closed') =>
    Visit.create({ student: student._id, handledBy: nurse._id, timeIn: new Date(timeIn), complaintCategory: 'fever', complaintText: 'x', status });
  await make('2026-11-30T15:59:00Z'); // Nov 30 23:59 Manila
  await make('2026-11-30T16:01:00Z'); // Dec 1 00:01 Manila
  await make('2026-12-03T02:00:00Z', 'voided');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-05T02:00:00Z'));
  const res = await agent.get(`/api/students/${student._id}/visits`);
  expect(res.body.counts).toEqual({ total: 2, thisMonth: 1 });
  expect(res.body.visits).toHaveLength(3);
});

test('GET /api/visits lists newest first with status filter and populated student', async () => {
  const { agent, student } = await setup();
  await agent.post('/api/visits').send({ ...base(student._id), outcome: 'back_to_class' });
  await agent.post('/api/visits').send(base(student._id));
  const open = await agent.get('/api/visits?status=open');
  expect(open.body.total).toBe(1);
  expect(open.body.visits[0].student).toMatchObject({ studentNumber: student.studentNumber, lastName: student.lastName });
  const all = await agent.get('/api/visits');
  expect(all.body.total).toBe(2);
});

test('student sees own visits via /api/me/visits including voided', async () => {
  const { agent, student, studentUser, studentPassword } = await setup();
  const other = await createStudentWithAccount();
  await agent.post('/api/visits').send(base(student._id));
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  await agent.post(`/api/visits/${v._id}/void`).send({ reason: 'duplicate entry' });
  await agent.post('/api/visits').send(base(other.student._id));
  const me = await loginAs(studentUser, studentPassword);
  const res = await me.get('/api/me/visits');
  expect(res.status).toBe(200);
  expect(res.body.visits).toHaveLength(2);
  expect(res.body.visits.map((x: { status: string }) => x.status).sort()).toEqual(['open', 'voided']);
  expect(res.body.counts.total).toBe(1);
});

test('student gets 403 on staff visit routes', async () => {
  const { agent, student, studentUser, studentPassword } = await setup();
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  const me = await loginAs(studentUser, studentPassword);
  expect((await me.get(`/api/visits/${v._id}`)).status).toBe(403);
  expect((await me.get('/api/visits')).status).toBe(403);
  expect((await me.get(`/api/students/${student._id}/visits`)).status).toBe(403);
  expect((await me.post('/api/visits').send(base(student._id))).status).toBe(403);
});

test('student view of a voided visit carries no clinical details or void reason', async () => {
  const staff = await createStaff();
  const agent = await loginAs(staff.user, staff.password);
  const own = await createStudentWithAccount();
  const v = (await agent.post('/api/visits').send({ studentId: own.student._id, complaintCategory: 'fever', complaintText: 'Another student note', assessment: 'Secret', treatment: 'Secret' })).body.visit;
  await agent.post(`/api/visits/${v._id}/void`).send({ reason: 'Entered for the wrong student' });
  const me = await loginAs(own.user, own.password);
  const [voided] = (await me.get('/api/me/visits')).body.visits;
  expect(voided.status).toBe('voided');
  for (const k of ['complaintText', 'assessment', 'treatment', 'vitals', 'voidReason', 'voidedBy', 'referralNote']) expect(voided).not.toHaveProperty(k);
});

test('complaint text over 2,000 characters is rejected', async () => {
  const { agent, student } = await setup();
  const res = await agent.post('/api/visits').send({ ...base(student._id), complaintText: 'x'.repeat(2001) });
  expect(res.status).toBe(400);
  expect((await agent.post('/api/visits').send({ ...base(student._id), complaintText: 'x'.repeat(2000) })).status).toBe(201);
});

test('an open visit cannot get an outcome by editing; it must be closed', async () => {
  const { agent, student } = await setup();
  const v = (await agent.post('/api/visits').send(base(student._id))).body.visit;
  const res = await agent.patch(`/api/visits/${v._id}`).send({ outcome: 'sent_home' });
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('VISIT_OPEN');
  expect((await Visit.findById(v._id))!.outcome).toBeUndefined();
});
