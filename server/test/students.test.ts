import request from 'supertest';
import { createApp } from '../src/app.js';
import { AuditLog } from '../src/audit/model.js';
import { createStaff, createStudentWithAccount, loginAs, studentInput } from './helpers.js';

async function staffAgent() {
  const { user, password } = await createStaff();
  return loginAs(user, password);
}

test('create student returns temp password; student logs in with student number and must change password', async () => {
  const agent = await staffAgent();
  const res = await agent.post('/api/students').send(studentInput({ studentNumber: '2025-00042' }));
  expect(res.status).toBe(201);
  expect(res.body.student.studentNumber).toBe('2025-00042');
  expect(res.body.account.tempPassword).toHaveLength(12);
  const login = request.agent(createApp());
  const r = await login.post('/api/auth/student/login').send({ studentNumber: '2025-00042', password: res.body.account.tempPassword });
  expect(r.status).toBe(200);
  expect(r.body.user.mustChangePassword).toBe(true);
  expect(await AuditLog.countDocuments({ entityType: 'student', entityId: res.body.student._id, action: 'create' })).toBe(1);
});

test('duplicate student number returns 409', async () => {
  const agent = await staffAgent();
  await agent.post('/api/students').send(studentInput({ studentNumber: '2025-00001' }));
  const dup = await agent.post('/api/students').send(studentInput({ studentNumber: '2025-00001' }));
  expect(dup.status).toBe(409);
  expect(dup.body.error.details).toEqual([{ path: 'studentNumber', message: 'Already in use' }]);
});

test('missing guardian phone returns 400 naming guardian.phone', async () => {
  const agent = await staffAgent();
  const input = studentInput();
  const res = await agent.post('/api/students').send({ ...input, guardian: { ...input.guardian, phone: '' } });
  expect(res.status).toBe(400);
  expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain('guardian.phone');
});

test('search by student number prefix and by last name, case-insensitive', async () => {
  const agent = await staffAgent();
  await createStudentWithAccount({ studentNumber: '2023-00777', firstName: 'Maria', lastName: 'Santos' });
  await createStudentWithAccount({ studentNumber: '2024-00888', firstName: 'Jose', lastName: 'Dela Cruz' });
  const byNumber = await agent.get('/api/students?q=2023-007');
  expect(byNumber.body.students.map((s: { lastName: string }) => s.lastName)).toEqual(['Santos']);
  const byName = await agent.get('/api/students?q=dela');
  expect(byName.body.students.map((s: { lastName: string }) => s.lastName)).toEqual(['Dela Cruz']);
  const byWordStart = await agent.get('/api/students?q=CRUZ');
  expect(byWordStart.body.students).toHaveLength(1);
});

test('search with regex characters is treated literally', async () => {
  const agent = await staffAgent();
  await createStudentWithAccount({ firstName: 'Maria', lastName: 'Santos' });
  for (const q of ['(', '.*', '[a-z]']) {
    const res = await agent.get(`/api/students?q=${encodeURIComponent(q)}`);
    expect(res.status).toBe(200);
    expect(res.body.students).toEqual([]);
  }
});

test('PATCH writes audit with only changed fields', async () => {
  const agent = await staffAgent();
  const { student } = await createStudentWithAccount();
  const res = await agent.patch(`/api/students/${student._id}`).send({ yearLevel: 3, allergies: ['Penicillin'] });
  expect(res.status).toBe(200);
  const entry = await AuditLog.findOne({ entityId: student._id, action: 'update' }).lean();
  expect(entry!.changes).toEqual({ yearLevel: { from: 2, to: 3 }, allergies: { from: [], to: ['Penicillin'] } });
});

test('PATCH without allergies/conditions leaves them unchanged', async () => {
  const agent = await staffAgent();
  const { student } = await createStudentWithAccount({ allergies: ['Penicillin'], conditions: ['Asthma'] });
  const res = await agent.patch(`/api/students/${student._id}`).send({ contactNumber: '09170000000' });
  expect(res.status).toBe(200);
  expect(res.body.student.allergies).toEqual(['Penicillin']);
  expect(res.body.student.conditions).toEqual(['Asthma']);
});

test('changing studentNumber lets the student log in with the new number', async () => {
  const agent = await staffAgent();
  const { student, password } = await createStudentWithAccount();
  await agent.patch(`/api/students/${student._id}`).send({ studentNumber: '2026-12345' });
  const r = await request(createApp()).post('/api/auth/student/login').send({ studentNumber: '2026-12345', password });
  expect(r.status).toBe(200);
});

test('GET /api/students/:id returns student and account status', async () => {
  const agent = await staffAgent();
  const { student } = await createStudentWithAccount();
  const res = await agent.get(`/api/students/${student._id}`);
  expect(res.status).toBe(200);
  expect(res.body.student.studentNumber).toBe(student.studentNumber);
  expect(res.body.account).toEqual({ active: true });
});

test('student can read own profile via /api/me/profile', async () => {
  const { student, user, password } = await createStudentWithAccount();
  const agent = await loginAs(user, password);
  const res = await agent.get('/api/me/profile');
  expect(res.status).toBe(200);
  expect(res.body.student._id).toBe(String(student._id));
});

test('student gets 403 on staff student routes, including their own id', async () => {
  const own = await createStudentWithAccount();
  const other = await createStudentWithAccount();
  const agent = await loginAs(own.user, own.password);
  expect((await agent.get(`/api/students/${other.student._id}`)).status).toBe(403);
  expect((await agent.get(`/api/students/${own.student._id}`)).status).toBe(403);
  expect((await agent.get('/api/students?q=')).status).toBe(403);
});

test('staff gets 403 on /api/me/profile', async () => {
  const agent = await staffAgent();
  expect((await agent.get('/api/me/profile')).status).toBe(403);
});

test('deactivated student account cannot log in; reset-password works', async () => {
  const agent = await staffAgent();
  const { student, password } = await createStudentWithAccount();
  expect((await agent.patch(`/api/students/${student._id}/account`).send({ active: false })).status).toBe(200);
  const r = await request(createApp()).post('/api/auth/student/login').send({ studentNumber: student.studentNumber, password });
  expect(r.status).toBe(401);
  await agent.patch(`/api/students/${student._id}/account`).send({ active: true });
  const reset = await agent.post(`/api/students/${student._id}/reset-password`);
  const r2 = await request(createApp()).post('/api/auth/student/login').send({ studentNumber: student.studentNumber, password: reset.body.tempPassword });
  expect(r2.status).toBe(200);
});

test('names over 80 characters are rejected; exactly 80 is accepted', async () => {
  const agent = await staffAgent();
  const long = await agent.post('/api/students').send(studentInput({ studentNumber: '2025-00081', firstName: 'A'.repeat(81) }));
  expect(long.status).toBe(400);
  expect(long.body.error.details.map((d: { path: string }) => d.path)).toContain('firstName');
  const ok = await agent.post('/api/students').send(studentInput({ studentNumber: '2025-00080', firstName: 'A'.repeat(80) }));
  expect(ok.status).toBe(201);
});

test('an allergy over 100 characters is rejected', async () => {
  const agent = await staffAgent();
  const res = await agent.post('/api/students').send(studentInput({ studentNumber: '2025-00101', allergies: ['x'.repeat(101)] }));
  expect(res.status).toBe(400);
});
