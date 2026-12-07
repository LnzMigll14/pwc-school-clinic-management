import { api, ApiError, fieldErrors, setOnUnauthenticated } from '../src/lib/api';

const respond = (status: number, body?: unknown) =>
  vi.fn().mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => {
  vi.unstubAllGlobals();
  setOnUnauthenticated(null);
});

test('api throws ApiError with code and details from the error body', async () => {
  vi.stubGlobal('fetch', respond(400, { error: { code: 'VALIDATION_ERROR', message: 'Invalid', details: [{ path: 'guardian.phone', message: 'Required' }] } }));
  const err = await api('/api/students', { body: {} }).catch((e) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', details: [{ path: 'guardian.phone', message: 'Required' }] });
});

test('api sends JSON with cookies and returns undefined on 204', async () => {
  const f = respond(204);
  vi.stubGlobal('fetch', f);
  expect(await api('/api/auth/logout', { body: {} })).toBeUndefined();
  expect(f).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST', credentials: 'include', body: '{}' }));
});

test('api calls onUnauthenticated on 401 from a data route but not from login or change-password', async () => {
  const handler = vi.fn();
  setOnUnauthenticated(handler);
  vi.stubGlobal('fetch', respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Please log in' } }));
  await api('/api/students').catch(() => {});
  expect(handler).toHaveBeenCalledTimes(1);
  await api('/api/auth/staff/login', { body: {} }).catch(() => {});
  await api('/api/auth/change-password', { body: {} }).catch(() => {});
  expect(handler).toHaveBeenCalledTimes(1);
});

test('network failure becomes a readable ApiError', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
  await expect(api('/api/students')).rejects.toMatchObject({ code: 'NETWORK' });
});

test('fieldErrors maps details paths to messages', () => {
  const err = new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'vitals.pulse', message: 'too low' }]);
  expect(fieldErrors(err)).toEqual({ 'vitals.pulse': 'too low' });
  expect(fieldErrors(new Error('x'))).toEqual({});
});
