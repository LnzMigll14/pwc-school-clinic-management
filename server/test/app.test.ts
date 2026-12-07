import request from 'supertest';
import { createApp } from '../src/app.js';

test('GET /api/health returns ok', async () => {
  const res = await request(createApp()).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});

test('unknown route returns 404 in error shape', async () => {
  const res = await request(createApp()).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body.error.code).toBe('NOT_FOUND');
});

test('malformed JSON returns 400 not 500', async () => {
  const res = await request(createApp())
    .post('/api/health')
    .set('Content-Type', 'application/json')
    .send('{bad');
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('BAD_JSON');
});
