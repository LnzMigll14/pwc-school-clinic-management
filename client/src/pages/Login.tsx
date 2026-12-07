import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { homeFor, safeNext } from '../auth/guards';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field, FormError } from '../components/Field';
import { Seal } from '../components/Seal';
import { errorMessage } from '../lib/api';

export default function Login() {
  const { loginStaff, loginStudent } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'staff' | 'student'>('staff');
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = mode === 'staff' ? await loginStaff(id, password) : await loginStudent(id, password);
      navigate(user.mustChangePassword ? `/change-password?${params}` : (safeNext(params.get('next')) ?? homeFor(user)), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const switchTo = (m: 'staff' | 'student') => {
    setMode(m);
    setId('');
    setError('');
  };

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Seal size={64} />
          <h1 className="mt-4 text-3xl font-bold tracking-tight">PWC Clinic</h1>
          <p className="text-muted">Philippine Women's College of Davao</p>
          <p className="mt-1 text-sm italic text-muted">Innovation is our tradition.</p>
        </div>
        <Card>
          {params.get('expired') && <p className="mb-4 rounded-[14px] bg-card-soft px-4 py-2.5 text-sm">Your session ended. Please log in again.</p>}
          <div className="mb-5 flex rounded-full bg-card-soft p-1" role="group" aria-label="Log in as">
            {(['staff', 'student'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => switchTo(m)}
                className={`flex-1 rounded-full py-2 font-semibold ${mode === m ? 'bg-card text-ink shadow-sm' : 'text-muted'}`}
              >
                {m === 'staff' ? 'Staff' : 'Student'}
              </button>
            ))}
          </div>
          <form onSubmit={submit} noValidate>
            <FormError message={error} />
            {mode === 'staff' ? (
              <Field label="Email" type="email" autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} required />
            ) : (
              <Field label="Student number" autoComplete="username" placeholder="e.g. 2024-00123" value={id} onChange={(e) => setId(e.target.value)} required />
            )}
            <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <Button type="submit" variant="primary" className="mt-2 w-full" disabled={busy || !id || !password}>
              {busy ? 'Logging in…' : 'Log in'}
            </Button>
          </form>
          <p className="mt-4 text-center text-xs text-muted">Forgot your password? Ask the clinic staff to reset it.</p>
        </Card>
      </div>
    </main>
  );
}
