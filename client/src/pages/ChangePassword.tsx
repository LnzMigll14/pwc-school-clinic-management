import { useState, type FormEvent } from 'react';
import { useToast } from '../components/Toast';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { homeFor, safeNext } from '../auth/guards';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field, FormError } from '../components/Field';
import { Seal } from '../components/Seal';
import { api, errorMessage } from '../lib/api';

export default function ChangePassword() {
  const { user, refresh, logout } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ next?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local = { next: next.length < 8 ? 'Use at least 8 characters' : undefined, confirm: next !== confirm ? "Passwords don't match" : undefined };
    setErrors(local);
    if (local.next || local.confirm) return;
    setBusy(true);
    try {
      await api('/api/auth/change-password', { body: { currentPassword: current, newPassword: next } });
      await refresh();
      toast('Password changed');
      navigate(safeNext(params.get('next')) ?? homeFor(user!), { replace: true });
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center gap-3">
          <Seal />
          <div>
            <h1 className="text-2xl font-bold">Change your password</h1>
            {user?.mustChangePassword && <p className="text-sm text-muted">You're using a temporary password. Choose your own to continue.</p>}
          </div>
        </div>
        <Card>
          <form onSubmit={submit} noValidate>
            <FormError message={errors.form} />
            <Field label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            <Field label="New password" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.next} value={next} onChange={(e) => setNext(e.target.value)} />
            <Field label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <Button type="submit" variant="primary" className="mt-2 w-full" disabled={busy || !current || !next || !confirm}>
              {busy ? 'Saving…' : 'Change password'}
            </Button>
          </form>
          {user && !user.mustChangePassword ? (
            <Link to={homeFor(user)} className="mt-4 block text-center text-sm text-muted underline">
              Back
            </Link>
          ) : (
            <button type="button" onClick={logout} className="mt-4 w-full text-center text-sm text-muted underline">
              Log out
            </button>
          )}
        </Card>
      </div>
    </main>
  );
}
