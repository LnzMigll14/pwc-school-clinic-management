export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

let onUnauthenticated: (() => void) | null = null;
export const setOnUnauthenticated = (fn: (() => void) | null) => {
  onUnauthenticated = fn;
};

// Someone reset this user's password while they were logged in: the server now refuses everything but auth routes.
let onPasswordChangeRequired: (() => void) | null = null;
export const setOnPasswordChangeRequired = (fn: (() => void) | null) => {
  onPasswordChangeRequired = fn;
};

// A 401 on these means "wrong credentials" or "not logged in yet", not "your session ended".
const AUTH_PROBES = /^\/api\/auth\/(staff\/login|student\/login|me|change-password)$/;

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = init.body !== undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (hasBody ? 'POST' : 'GET'),
      credentials: 'include',
      headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
      body: hasBody ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !AUTH_PROBES.test(path.split('?')[0])) onUnauthenticated?.();
    const e = data?.error;
    if (res.status === 403 && e?.code === 'PASSWORD_CHANGE_REQUIRED') onPasswordChangeRequired?.();
    throw new ApiError(res.status, e?.code ?? 'NETWORK', e?.message ?? `Request failed (${res.status})`, Array.isArray(e?.details) ? e.details : undefined);
  }
  return data as T;
}

/** API validation details → { "guardian.phone": "message" } for showing under fields. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.details) return {};
  return Object.fromEntries(err.details.map((d) => [d.path, d.message]));
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');
