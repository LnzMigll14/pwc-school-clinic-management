import request from 'supertest';
import { createApp } from '../src/app.js';
import { User } from '../src/users/model.js';
import { createStaff, loginAs, TEST_PASSWORD } from './helpers.js';

const app = () => createApp();

test('staff logs in with email (case-insensitive) and gets httpOnly cookie', async () => {
  const { user } = await createStaff({ email: 'nurse.santos@test.local' });
  const res = await request(app()).post('/api/auth/staff/login').send({ email: 'Nurse.Santos@TEST.local', password: TEST_PASSWORD });
  expect(res.status).toBe(200);
  const cookie = String(res.headers['set-cookie']);
  expect(cookie).toContain('token=');
  expect(cookie).toContain('HttpOnly');
  expect(res.body.user._id).toBe(String(user._id));
  expect(res.body.user.passwordHash).toBeUndefined();
});

test('wrong password and unknown email both return 401 INVALID_CREDENTIALS', async () => {
  const { user } = await createStaff();
  const wrongPw = await request(app()).post('/api/auth/staff/login').send({ email: user.email, password: 'nope-nope' });
  const unknown = await request(app()).post('/api/auth/staff/login').send({ email: 'ghost@test.local', password: TEST_PASSWORD });
  expect(wrongPw.status).toBe(401);
  expect(unknown.status).toBe(401);
  expect(wrongPw.body.error.code).toBe('INVALID_CREDENTIALS');
  expect(unknown.body.error).toEqual(wrongPw.body.error);
});

test('inactive staff cannot log in', async () => {
  const { user } = await createStaff({ active: false });
  const res = await request(app()).post('/api/auth/staff/login').send({ email: user.email, password: TEST_PASSWORD });
  expect(res.status).toBe(401);
});

test('GET /api/auth/me without cookie returns 401', async () => {
  const res = await request(app()).get('/api/auth/me');
  expect(res.status).toBe(401);
  expect(res.body.error.code).toBe('UNAUTHENTICATED');
});

test('deactivated user with valid cookie gets 401 on next request', async () => {
  const { user, password } = await createStaff();
  const agent = await loginAs(user, password);
  expect((await agent.get('/api/auth/me')).status).toBe(200);
  await User.updateOne({ _id: user._id }, { active: false });
  expect((await agent.get('/api/auth/me')).status).toBe(401);
});

test('mustChangePassword user is blocked from other routes until changing password', async () => {
  const { user, password } = await createStaff({ mustChangePassword: true });
  const agent = await loginAs(user, password);
  const blocked = await agent.get('/api/staff');
  expect(blocked.status).toBe(403);
  expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  expect((await agent.get('/api/auth/me')).status).toBe(200);
  const changed = await agent.post('/api/auth/change-password').send({ currentPassword: password, newPassword: 'BrandNew456!' });
  expect(changed.status).toBe(204);
  expect((await agent.get('/api/staff')).status).toBe(200);
});

test('change-password rejects wrong current password (401) and short new password (400)', async () => {
  const { user, password } = await createStaff();
  const agent = await loginAs(user, password);
  const wrong = await agent.post('/api/auth/change-password').send({ currentPassword: 'wrong-one', newPassword: 'BrandNew456!' });
  expect(wrong.status).toBe(401);
  const short = await agent.post('/api/auth/change-password').send({ currentPassword: password, newPassword: 'short' });
  expect(short.status).toBe(400);
  const same = await agent.post('/api/auth/change-password').send({ currentPassword: password, newPassword: password });
  expect(same.status).toBe(400);
});

test('logout clears cookie', async () => {
  const { user, password } = await createStaff();
  const agent = await loginAs(user, password);
  expect((await agent.post('/api/auth/logout')).status).toBe(204);
  expect((await agent.get('/api/auth/me')).status).toBe(401);
});

test('rate limit counts only failed logins, so a shared campus IP is not locked out by successful ones', async () => {
  process.env.RATE_LIMIT_IN_TESTS = '1';
  try {
    const { user } = await createStaff();
    const login = (password: string) => request(app()).post('/api/auth/staff/login').send({ email: user.email, password });
    for (let i = 0; i < 12; i++) expect((await login(TEST_PASSWORD)).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await login('wrong-password')).status).toBe(401);
    expect((await login(TEST_PASSWORD)).status).toBe(429);
  } finally {
    delete process.env.RATE_LIMIT_IN_TESTS;
  }
});

test('changing your password ends your other sessions but keeps this one', async () => {
  const { user, password } = await createStaff();
  const here = await loginAs(user, password);
  const elsewhere = await loginAs(user, password);
  expect((await here.post('/api/auth/change-password').send({ currentPassword: password, newPassword: 'BrandNew456!' })).status).toBe(204);
  expect((await here.get('/api/staff')).status).toBe(200);
  expect((await elsewhere.get('/api/auth/me')).status).toBe(401);
});
