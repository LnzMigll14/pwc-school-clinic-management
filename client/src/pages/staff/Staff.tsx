import { useRef, useState, type FormEvent } from 'react';
import { useToast } from '../../components/Toast';
import { SkeletonRows } from '../../components/Skeleton';
import { Plus } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthProvider';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { Field, FormError } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PillGroup } from '../../components/PillGroup';
import { TempPasswordModal } from '../../components/TempPasswordModal';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { STAFF_TITLES, titledName } from '../../lib/labels';
import type { User } from '../../lib/types';
import { LIMITS } from '../../lib/limits';

type Title = (typeof STAFF_TITLES)[number];

export default function Staff() {
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<{ title: string; who: string; password: string }>();
  const [confirm, setConfirm] = useState<{ kind: 'reset' | 'deactivate'; u: User }>();
  const list = useQuery({ queryKey: ['staff'], queryFn: () => api<{ staff: User[] }>('/api/staff') });

  const toast = useToast();
  const toggle = useMutation({
    mutationFn: (u: User) => api(`/api/staff/${u._id}`, { method: 'PATCH', body: { active: !u.active } }),
    onSuccess: (_r, u) => {
      qc.invalidateQueries({ queryKey: ['staff'] });
      toast(`${titledName(u)} ${u.active ? 'deactivated' : 'reactivated'}`, { label: 'Undo', onClick: () => toggle.mutate({ ...u, active: !u.active }) });
    },
  });
  const reset = useMutation({
    mutationFn: (u: User) => api<{ tempPassword: string }>(`/api/staff/${u._id}/reset-password`, { method: 'POST' }),
    onSuccess: (r, u) => setShown({ title: 'Password reset', who: titledName(u), password: r.tempPassword }),
  });
  const actionError = toggle.error ?? reset.error;

  return (
    <>
      <div className="mt-7 mb-5.5 flex items-center justify-between gap-4">
        <h1 className="text-[30px] font-bold sm:text-[40px] tracking-tight">Staff accounts</h1>
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" size={18} strokeWidth={2.25} /> Add staff
        </Button>
      </div>
      <Card className="max-w-[860px]">
        {list.error && <FormError message={errorMessage(list.error)} />}
        {actionError && <FormError message={errorMessage(actionError)} />}
        {!list.data && !list.error && <SkeletonRows rows={4} label="Loading staff" />}
        <ul>
          {list.data?.staff.map((u) => {
            const isMe = u._id === me?._id;
            return (
              <li key={u._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3.5 first:border-0">
                <div className="min-w-0 flex-1">
                  <b className="break-words">{titledName(u)}</b> {isMe && <span className="text-muted">(you)</span>}
                  <span className="block text-sm break-all text-muted">{u.email}</span>
                </div>
                <Chip tone={u.active ? 'ok' : 'neutral'}>{u.active ? 'Active' : 'Deactivated'}</Chip>
                <div className="flex gap-1.5">
                  {/* Your own password: Change password in the account menu. */}
                  {!isMe && (
                    <Button size="sm" disabled={reset.isPending} onClick={() => setConfirm({ kind: 'reset', u })}>
                      Reset password
                    </Button>
                  )}
                  {!isMe && (
                    <Button size="sm" disabled={toggle.isPending} onClick={() => (u.active ? setConfirm({ kind: 'deactivate', u }) : toggle.mutate(u))}>
                      {u.active ? 'Deactivate' : 'Activate'}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      {adding && (
        <AddStaffModal
          onClose={() => setAdding(false)}
          onAdded={(u, password) => {
            setAdding(false);
            qc.invalidateQueries({ queryKey: ['staff'] });
            setShown({ title: 'Staff account added', who: titledName(u), password });
          }}
        />
      )}
      {confirm?.kind === 'deactivate' && (
        <ConfirmModal title={`Deactivate ${titledName(confirm.u)}?`} confirmLabel="Deactivate" onConfirm={() => toggle.mutate(confirm.u)} onClose={() => setConfirm(undefined)}>
          They won't be able to log in until their account is activated again. Their records stay as they are.
        </ConfirmModal>
      )}
      {confirm?.kind === 'reset' && (
        <ConfirmModal title={`Reset ${titledName(confirm.u)}'s password?`} confirmLabel="Reset password" onConfirm={() => reset.mutate(confirm.u)} onClose={() => setConfirm(undefined)}>
          Their current password stops working right away. You'll get a temporary password to give them.
        </ConfirmModal>
      )}
      {shown && <TempPasswordModal title={shown.title} who={shown.who} password={shown.password} onDone={() => setShown(undefined)} />}
    </>
  );
}

function AddStaffModal({ onClose, onAdded }: { onClose: () => void; onAdded: (u: User, password: string) => void }) {
  const [name, setName] = useState('');
  const [title, setTitle] = useState<Title>();
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = 'Enter a name';
    if (!title) local.title = 'Choose a title';
    if (!email.trim()) local.email = 'Enter an email';
    setErrors(local);
    if (Object.keys(local).length) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const r = await api<{ user: User; tempPassword: string }>('/api/staff', { body: { name: name.trim(), title, email: email.trim() } });
      onAdded(r.user, r.tempPassword);
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(Object.keys(f).length ? f : { form: errorMessage(err) });
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal title="Add staff" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <FormError message={errors.form} />
        <Field label="Name" maxLength={LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="off" />
        <p id="title-label" className="mb-2 text-sm font-semibold">
          Title
        </p>
        <PillGroup variant="pills" labelledBy="title-label" options={STAFF_TITLES.map((t) => ({ value: t, label: t }))} value={title} onChange={setTitle} />
        {errors.title && <p role="alert" className="mt-1 text-xs text-alert">{errors.title}</p>}
        <Field label="Email" type="email" maxLength={LIMITS.email} value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} className="mt-4" autoComplete="off" />
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            Add staff
          </Button>
        </div>
      </form>
    </Modal>
  );
}
