import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { AppRoutes } from '../src/App';
import { AuthProvider } from '../src/auth/AuthProvider';

type Handler = (body: any, url: string) => [number, unknown?];
export type Routes = Record<string, Handler | [number, unknown?]>; // key: "GET /api/x" (query ignored unless included)

/** Stubs fetch. Keys match "METHOD path" exactly with query first, then without query. */
export function mockApi(routes: Routes) {
  const calls: { method: string; url: string; body: any }[] = [];
  const f = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    const r = routes[`${method} ${url}`] ?? routes[`${method} ${url.split('?')[0]}`];
    const [status, data] = typeof r === 'function' ? r(body, url) : (r ?? [404, { error: { code: 'NOT_FOUND', message: `unmocked ${method} ${url}` } }]);
    return new Response(status === 204 ? null : JSON.stringify(data ?? {}), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', f);
  return { calls, f };
}

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

export function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <AppRoutes />
          <Where />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const where = () => screen.getByTestId('where').textContent;

export const staffUser = { _id: 's1', role: 'staff', name: 'Ana Santos', title: 'Nurse', email: 'ana@x.test', mustChangePassword: false, active: true };
export const studentUser = { _id: 'u1', role: 'student', name: 'Maria Santos', studentNumber: '2024-00001', student: 'st1', mustChangePassword: false, active: true };
export const loggedOut = { 'GET /api/auth/me': [401, { error: { code: 'UNAUTHENTICATED', message: 'Please log in' } }] } as Routes;
