import request from 'supertest';
import { createApp } from '../src/app.js';
import { AuditLog } from '../src/audit/model.js';
import { createStaff, loginAs } from './helpers.js';

async function staffAgent() {
  const { user, password } = await createStaff({ name: 'Head Nurse Cruz', title: 'Head Nurse' });
  return { me: user, agent: await loginAs(user, password) };
}

test('create staff returns a temp password once; new user must change it after login', async () => {
  const { agent } = await staffAgent();
  const res = await agent.post('/api/staff').send({ name: 'Ana Lim', title: 'Nurse', email: 'Ana.Lim@test.local' });
  expect(res.status).toBe(201);
  expect(res.body.tempPassword).toMatch(/^.{12}$/);
  expect(res.body.user.email).toBe('ana.lim@test.local');
  expect(res.body.user.passwordHash).toBeUndefined();

  const login = request.agent(createApp());
  expect((await login.post('/api/auth/staff/login').send({ email: 'ana.lim@test.local', password: res.body.tempPassword })).status).toBe(200);
  expect((await login.get('/api/staff')).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
});

test('duplicate staff email returns 409', async () => {
  const { agent } = await staffAgent();
  await agent.post('/api/staff').send({ name: 'Ana Lim', title: 'Nurse', email: 'ana@test.local' });
  const dup = await agent.post('/api/staff').send({ name: 'Other', title: 'Doctor', email: 'ANA@test.local' });
  expect(dup.status).toBe(409);
});

test('invalid title returns 400', async () => {
  const { agent } = await staffAgent();
  expect((await agent.post('/api/staff').send({ name: 'X', title: 'Janitor', email: 'x@test.local' })).status).toBe(400);
});

test('creating staff writes an audit entry without passwordHash', async () => {
  const { agent, me } = await staffAgent();
  const res = await agent.post('/api/staff').send({ name: 'Ana Lim', title: 'Nurse', email: 'ana@test.local' });
  const entry = await AuditLog.findOne({ entityType: 'user', entityId: res.body.user._id }).lean();
  expect(entry).toMatchObject({ action: 'create', actor: me._id });
  expect(Object.keys(entry!.changes)).toEqual(expect.arrayContaining(['name', 'title', 'email', 'active']));
  expect(entry!.changes.passwordHash).toBeUndefined();
});

test('list staff sorted by name', async () => {
  const { agent } = await staffAgent();
  await createStaff({ name: 'Zeny Diaz' });
  await createStaff({ name: 'Ben Uy' });
  const res = await agent.get('/api/staff');
  expect(res.body.staff.map((s: { name: string }) => s.name)).toEqual(['Ben Uy', 'Head Nurse Cruz', 'Zeny Diaz']);
});

test('staff cannot deactivate themselves', async () => {
  const { agent, me } = await staffAgent();
  const res = await agent.patch(`/api/staff/${me._id}`).send({ active: false });
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');
});

test('deactivating another staff member blocks their login and is audited', async () => {
  const { agent } = await staffAgent();
  const { user: other, password } = await createStaff();
  const res = await agent.patch(`/api/staff/${other._id}`).send({ active: false });
  expect(res.status).toBe(200);
  expect(res.body.user.active).toBe(false);
  expect((await request(createApp()).post('/api/auth/staff/login').send({ email: other.email, password })).status).toBe(401);
  expect(await AuditLog.countDocuments({ entityId: other._id, action: 'deactivate' })).toBe(1);
});

test('patching a non-staff or unknown id returns 404', async () => {
  const { agent } = await staffAgent();
  const { user: student } = await createStaff({ role: 'student', title: undefined, email: undefined, studentNumber: '2024-11111' });
  expect((await agent.patch(`/api/staff/${student._id}`).send({ name: 'X' })).status).toBe(404);
  expect((await agent.patch('/api/staff/not-an-id').send({ name: 'X' })).status).toBe(404);
});

test('reset-password issues a new temp password that works', async () => {
  const { agent } = await staffAgent();
  const { user: other } = await createStaff();
  const res = await agent.post(`/api/staff/${other._id}/reset-password`);
  expect(res.status).toBe(200);
  const login = await request(createApp()).post('/api/auth/staff/login').send({ email: other.email, password: res.body.tempPassword });
  expect(login.status).toBe(200);
  expect(login.body.user.mustChangePassword).toBe(true);
});

test('student gets 403 on staff routes', async () => {
  const { user, password } = await createStaff({ role: 'student', title: undefined, email: undefined, studentNumber: '2024-22222' });
  const agent = await loginAs(user, password);
  expect((await agent.get('/api/staff')).status).toBe(403);
  expect((await agent.post('/api/staff').send({ name: 'X', title: 'Nurse', email: 'x@test.local' })).status).toBe(403);
});

test('staff name over 80 characters returns 400', async () => {
  const { agent } = await staffAgent();
  expect((await agent.post('/api/staff').send({ name: 'A'.repeat(81), title: 'Nurse', email: 'long@test.local' })).status).toBe(400);
});
