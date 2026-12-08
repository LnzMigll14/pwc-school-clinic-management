import { useId, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState } from '../../components/EmptyState';
import { Field, FormError, inputClass } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { SkeletonPage } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { unitCount } from '../../lib/format';
import { MOVEMENT_LABEL, medicineName, titledName } from '../../lib/labels';
import { LIMITS } from '../../lib/limits';
import { formatDateTime, formatLongDate } from '../../lib/time';
import type { Batch, Medicine, Movement, StockSummary } from '../../lib/types';
import { MedicineModal, StockChips, invalidateStock } from './Inventory';

interface Detail {
  medicine: Medicine;
  summary: StockSummary;
  batches: Batch[];
  movements: Movement[];
}

export default function MedicinePage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [modal, setModal] = useState<'edit' | 'restock' | 'deactivate' | { remove: Batch } | null>(null);
  const detail = useQuery({ queryKey: ['medicine', id], queryFn: () => api<Detail>(`/api/medicines/${id}`) });
  const toggle = useMutation({
    mutationFn: (active: boolean) => api(`/api/medicines/${id}`, { method: 'PATCH', body: { active } }),
    onSuccess: (_r, active) => {
      invalidateStock(qc);
      toast(active ? 'Stocked again' : 'Marked as no longer stocked', { label: 'Undo', onClick: () => toggle.mutate(!active) });
    },
  });

  if (detail.error) return <FormError message={errorMessage(detail.error)} />;
  if (!detail.data) return <SkeletonPage fields={4} />;
  const { medicine: m, summary: s, batches, movements } = detail.data;
  const done = (message: string) => {
    setModal(null);
    invalidateStock(qc);
    toast(message);
  };

  return (
    <>
      <div className="mt-7 mb-1.5 text-sm text-muted">
        <Link to="/inventory" className="hover:underline">
          Inventory
        </Link>
        {` / ${m.name}`}
      </div>
      <div className="mb-5.5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[30px] font-bold tracking-tight break-words sm:text-[40px]">{medicineName(m)}</h1>
          <p className="text-muted">
            {m.form} · counted in {m.unit}
            {!m.active && ' · no longer stocked'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setModal('edit')}>Edit</Button>
          <Button disabled={toggle.isPending} onClick={() => (m.active ? setModal('deactivate') : toggle.mutate(true))}>
            {m.active ? 'Stop stocking' : 'Stock again'}
          </Button>
          {m.active && (
            <Button variant="primary" onClick={() => setModal('restock')}>
              Restock
            </Button>
          )}
        </div>
      </div>
      {toggle.error && <FormError message={errorMessage(toggle.error)} />}

      <section className="mb-5 grid grid-cols-3 gap-5 max-[800px]:grid-cols-1">
        <Card tone="dark">
          <div className="text-sm text-maroon-muted">On hand</div>
          <div className="mt-1 text-[34px] leading-tight font-bold tabular-nums">{unitCount(s.onHand, m.unit)}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">{s.lowStock ? <Chip tone="onDark">Low: alert at {m.lowStockThreshold}</Chip> : <span className="text-sm text-maroon-muted">Alert at {m.lowStockThreshold}</span>}</div>
        </Card>
        <Card tone="soft">
          <div className="text-sm text-muted">Next to expire</div>
          <div className="mt-1 text-[26px] leading-tight font-bold">{s.nearestExpiry ? formatLongDate(s.nearestExpiry) : '—'}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">{s.expiringSoon ? <Chip tone="alert">Within 30 days</Chip> : <span className="text-sm text-muted">usable stock only</span>}</div>
        </Card>
        <Card tone="soft">
          <div className="text-sm text-muted">Expired, still on the shelf</div>
          <div className="mt-1 text-[26px] leading-tight font-bold tabular-nums">{s.expiredQuantity ? unitCount(s.expiredQuantity, m.unit) : 'None'}</div>
          <div className="mt-2 text-sm text-muted">{s.hasExpired ? 'Remove it from the batch below once disposed of' : 'Nothing to dispose of'}</div>
        </Card>
      </section>

      <div className="grid grid-cols-[1fr_1fr] items-start gap-5 max-[1000px]:grid-cols-1">
        <Card>
          <section aria-labelledby="batches-h">
            <h2 id="batches-h" className="mb-1 text-[19px] font-bold">
              Batches
            </h2>
            <p className="mb-3 text-sm text-muted">Used earliest expiry first. Expired batches are never given out.</p>
            {batches.length === 0 && <EmptyState>No stock on hand. Restock to add a batch.</EmptyState>}
            <ul>
              {batches.map((b) => (
                <li key={b._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3.5 first:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className={b.expired ? 'text-alert' : undefined}>Expires {formatLongDate(b.expiryDate)}</b>
                      {b.expired && <Chip tone="alert">Expired</Chip>}
                    </div>
                    <span className="text-sm text-muted">
                      {b.batchNo ? `Batch ${b.batchNo} · ` : ''}received {formatLongDate(b.receivedAt)}
                    </span>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {unitCount(b.quantity, m.unit)} <span className="font-normal text-muted">of {b.initialQuantity}</span>
                  </span>
                  <Button size="sm" onClick={() => setModal({ remove: b })}>
                    Remove stock
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </Card>
        <Card>
          <section aria-labelledby="history-h">
            <h2 id="history-h" className="mb-3 text-[19px] font-bold">
              Stock history <span className="text-[15px] font-normal text-muted">· latest 50</span>
            </h2>
            {movements.length === 0 && <EmptyState>No stock changes yet.</EmptyState>}
            <ul>
              {movements.map((mv) => (
                <li key={mv._id} className="grid grid-cols-[1fr_auto] gap-x-3 border-t border-line py-3 text-sm first:border-0">
                  <div className="min-w-0">
                    <b>{typeof mv.visit === 'object' ? <Link to={`/students/${mv.visit.student}?open=${mv.visit._id}`} className="underline underline-offset-4">{MOVEMENT_LABEL[mv.type]}</Link> : MOVEMENT_LABEL[mv.type]}</b>
                    <span className="block text-muted">
                      {formatDateTime(mv.at)} · {titledName(mv.actor)}
                    </span>
                    {mv.reason && <span className="block break-words text-muted">“{mv.reason}”</span>}
                  </div>
                  <span className={`font-bold tabular-nums ${mv.quantity < 0 ? 'text-alert' : 'text-ok'}`}>{mv.quantity > 0 ? `+${mv.quantity}` : `−${-mv.quantity}`}</span>
                </li>
              ))}
            </ul>
          </section>
        </Card>
      </div>

      {modal === 'edit' && <MedicineModal medicine={m} onClose={() => setModal(null)} onSaved={() => done('Medicine updated')} />}
      {modal === 'restock' && <RestockModal medicine={m} onClose={() => setModal(null)} onDone={() => done('Stock added')} />}
      {modal === 'deactivate' && (
        <ConfirmModal title={`Stop stocking ${medicineName(m)}?`} confirmLabel="Stop stocking" onConfirm={() => toggle.mutate(false)} onClose={() => setModal(null)}>
          It won't be offered on new visits or restocked. Past visits keep showing it, and you can stock it again later.
        </ConfirmModal>
      )}
      {modal && typeof modal === 'object' && <RemoveStockModal medicine={m} batch={modal.remove} onClose={() => setModal(null)} onDone={() => done('Stock removed')} />}
    </>
  );
}

/** Shared submit plumbing for the two stock forms: one request at a time, server errors under the right field. */
function useStockForm(onDone: () => void) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  async function send(local: Record<string, string>, request: () => Promise<unknown>) {
    if (inFlight.current) return;
    setErrors(local);
    if (Object.keys(local).length) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await request();
      onDone();
    } catch (err) {
      setErrors({ ...fieldErrors(err), _: errorMessage(err) });
      inFlight.current = false;
      setBusy(false);
    }
  }
  return { errors, busy, send };
}

const wholeNumber = (raw: string, max: number) => {
  const n = Number(raw);
  return raw.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

function RestockModal({ medicine, onClose, onDone }: { medicine: Medicine; onClose: () => void; onDone: () => void }) {
  const [quantity, setQuantity] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const { errors, busy, send } = useStockForm(onDone);

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = wholeNumber(quantity, LIMITS.quantity);
    const local: Record<string, string> = {};
    if (n === null) local.quantity = 'Enter a whole number, 1 or more';
    if (!expiryDate) local.expiryDate = 'Enter the expiry date on the pack';
    send(local, () => api(`/api/medicines/${medicine._id}/restock`, { body: { quantity: n, expiryDate, ...(batchNo.trim() && { batchNo: batchNo.trim() }) } }));
  }

  return (
    <Modal title={`Restock ${medicineName(medicine)}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <FormError message={errors._} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantity" hint={`In ${medicine.unit}`} type="number" inputMode="numeric" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} error={errors.quantity} autoFocus />
          <Field label="Expiry date" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} error={errors.expiryDate} />
        </div>
        <Field label="Batch no. (optional)" maxLength={LIMITS.batchNo} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} error={errors.batchNo} autoComplete="off" />
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            Add stock
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RemoveStockModal({ medicine, batch, onClose, onDone }: { medicine: Medicine; batch: Batch; onClose: () => void; onDone: () => void }) {
  const [quantity, setQuantity] = useState(String(batch.quantity));
  const [reason, setReason] = useState('');
  const { errors, busy, send } = useStockForm(onDone);
  const reasonId = useId();

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = wholeNumber(quantity, batch.quantity);
    const local: Record<string, string> = {};
    if (n === null) local.quantity = `Enter 1 to ${batch.quantity}`;
    if (reason.trim().length < 3) local.reason = 'Give a reason (at least 3 characters)';
    send(local, () => api(`/api/medicines/${medicine._id}/adjust`, { body: { batchId: batch._id, quantity: -n!, reason: reason.trim() } }));
  }

  return (
    <Modal title="Remove stock from this batch" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p className="mb-4 text-sm text-muted">
          Batch expiring {formatLongDate(batch.expiryDate)}, {unitCount(batch.quantity, medicine.unit)} left. For disposed, damaged or missing stock. Medicine given to a student is recorded on the visit instead.
        </p>
        <FormError message={errors._} />
        <Field label="Quantity" type="number" inputMode="numeric" min={1} max={batch.quantity} value={quantity} onChange={(e) => setQuantity(e.target.value)} error={errors.quantity} />
        <label htmlFor={reasonId} className="mb-1.5 block text-sm font-semibold">
          Reason
        </label>
        <textarea
          id={reasonId}
          rows={2}
          maxLength={LIMITS.reason}
          className={inputClass}
          placeholder={batch.expired ? 'e.g. Disposed: expired' : 'e.g. Damaged, count correction'}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? `${reasonId}-err` : undefined}
        />
        {errors.reason && (
          <p id={`${reasonId}-err`} role="alert" className="mt-1 text-xs text-alert">
            {errors.reason}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            Remove
          </Button>
        </div>
      </form>
    </Modal>
  );
}
