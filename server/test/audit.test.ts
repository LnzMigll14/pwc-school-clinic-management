import { Types } from 'mongoose';
import { computeChanges, recordAudit } from '../src/audit/record.js';
import { withTransaction } from '../src/db.js';
import { createStaff, loginAs } from './helpers.js';

test('computeChanges returns only changed fields', () => {
  expect(computeChanges({ a: 1, b: 2 }, { a: 1, b: 3 }, ['a', 'b'])).toEqual({ b: { from: 2, to: 3 } });
});

test('computeChanges treats equal dates and equal arrays as unchanged', () => {
  const before = { d: new Date('2026-01-01'), list: ['x', 'y'], o: { p: 1 } };
  const after = { d: new Date('2026-01-01'), list: ['x', 'y'], o: { p: 1 } };
  expect(computeChanges(before, after, ['d', 'list', 'o'])).toEqual({});
});

test('computeChanges with no before records every field from null', () => {
  expect(computeChanges(null, { a: 1, b: undefined }, ['a'])).toEqual({ a: { from: null, to: 1 } });
});

test('computeChanges never includes passwordHash', () => {
  expect(computeChanges({ passwordHash: 'a' }, { passwordHash: 'b' }, ['passwordHash'])).toEqual({});
});

test('GET /api/audit returns entries newest first with actor name and title', async () => {
  const { user, password } = await createStaff({ name: 'Maria Reyes', title: 'Doctor' });
  const entityId = new Types.ObjectId();
  await withTransaction((session) =>
    recordAudit({ actorId: user._id, action: 'create', entityType: 'visit', entityId, changes: { a: { from: null, to: 1 } } }, session),
  );
  await new Promise((r) => setTimeout(r, 5));
  await withTransaction((session) =>
    recordAudit({ actorId: user._id, action: 'update', entityType: 'visit', entityId, changes: { a: { from: 1, to: 2 } } }, session),
  );
  const agent = await loginAs(user, password);
  const res = await agent.get(`/api/audit?entityType=visit&entityId=${entityId}`);
  expect(res.status).toBe(200);
  expect(res.body.entries.map((e: { action: string }) => e.action)).toEqual(['update', 'create']);
  expect(res.body.entries[0].actor).toMatchObject({ name: 'Maria Reyes', title: 'Doctor' });
  expect(res.body.entries[0].actor.passwordHash).toBeUndefined();
  expect(res.body.entries[0].actor.email).toBeUndefined();
});

test('missing entityId returns 400', async () => {
  const { user, password } = await createStaff();
  const agent = await loginAs(user, password);
  expect((await agent.get('/api/audit?entityType=visit')).status).toBe(400);
});

test('student gets 403 on /api/audit', async () => {
  const { user, password } = await createStaff({ role: 'student', title: undefined, email: undefined, studentNumber: '2024-99999' });
  const agent = await loginAs(user, password);
  const res = await agent.get(`/api/audit?entityType=visit&entityId=${new Types.ObjectId()}`);
  expect(res.status).toBe(403);
});
