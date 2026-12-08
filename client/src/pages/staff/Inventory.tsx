import { useRef, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { Field, FormError, inputClass } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { PillGroup } from '../../components/PillGroup';
import { SkeletonRows } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { unitCount } from '../../lib/format';
import { MEDICINE_FORMS, type MedicineForm } from '../../lib/labels';
import { LIMITS } from '../../lib/limits';
import { formatLongDate } from '../../lib/time';
import type { Medicine, MedicineWithStock, StockSummary } from '../../lib/types';

/** Everything that shows stock: refresh it all after any stock change. */
export const invalidateStock = (qc: ReturnType<typeof useQueryClient>) => {
  for (const key of ['medicines', 'medicine', 'inventory']) qc.invalidateQueries({ queryKey: [key] });
};

export function StockChips({ s }: { s: StockSummary }) {
  return (
    <>
      {s.lowStock && <Chip tone="alert">Low stock</Chip>}
      {s.expiringSoon && <Chip tone="alert">Expiring soon</Chip>}
      {s.hasExpired && <Chip tone="alert">Expired stock</Chip>}
    </>
  );
}

type Filter = 'all' | 'low' | 'expiring' | 'expired';
const MATCH: Record<Filter, (m: MedicineWithStock) => boolean> = {
  all: () => true,
  low: (m) => m.lowStock,
  expiring: (m) => m.expiringSoon,
  expired: (m) => m.hasExpired,
};

export default function Inventory() {
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [inactive, setInactive] = useState(false);
  const [adding, setAdding] = useState(false);
  const list = useQuery({
    queryKey: ['medicines', { inactive }],
    queryFn: () => api<{ medicines: MedicineWithStock[] }>(`/api/medicines${inactive ? '?includeInactive=true' : ''}`),
    placeholderData: keepPreviousData,
  });
  const all = list.data?.medicines ?? [];
  const count = (f: Filter) => all.filter(MATCH[f]).length;
  const label = (text: string, f: Filter) => (list.data && count(f) ? `${text} (${count(f)})` : text);
  const term = q.trim().toLowerCase();
  const shown = all.filter((m) => MATCH[filter](m) && (!term || `${m.name} ${m.strength}`.toLowerCase().includes(term)));

  return (
    <>
      <div className="mt-7 mb-5.5 flex items-center justify-between gap-4">
        <h1 className="text-[30px] font-bold tracking-tight sm:text-[40px]">Inventory</h1>
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" size={18} strokeWidth={2.25} /> Add medicine
        </Button>
      </div>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <PillGroup
            label="Show"
            options={[
              { value: 'all', label: 'All' },
              { value: 'low', label: label('Low stock', 'low') },
              { value: 'expiring', label: label('Expiring soon', 'expiring') },
              { value: 'expired', label: label('Expired stock', 'expired') },
            ]}
            value={filter}
            onChange={setFilter}
            className="max-w-full overflow-x-auto"
          />
          <input type="search" enterKeyHint="search" aria-label="Search medicines" placeholder="Search medicines" className={`${inputClass} min-w-0 flex-1 basis-56`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="mb-2 inline-flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} className="h-4 w-4 accent-[var(--color-maroon)]" />
          Include medicines no longer stocked
        </label>
        {list.error && <FormError message={errorMessage(list.error)} />}
        {!list.data && !list.error && <SkeletonRows label="Loading medicines" />}
        {list.data && shown.length === 0 && <EmptyState>{all.length === 0 ? 'No medicines yet. Add the first one.' : 'No medicines match.'}</EmptyState>}
        <ul>
          {shown.map((m) => (
            <li key={m._id} className="border-t border-line first:border-0">
              <Link to={`/inventory/${m._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl px-2 py-3 transition-colors duration-150 hover:bg-cream">
                <div className="min-w-0 flex-1 basis-56">
                  <b className="block break-words">{m.name}</b>
                  <span className="text-sm text-muted">
                    {m.strength} · {m.form}
                    {!m.active && ' · no longer stocked'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <StockChips s={m} />
                </div>
                <div className="w-40 text-right tabular-nums max-sm:w-auto max-sm:text-left">
                  <b className="block">{unitCount(m.onHand, m.unit)}</b>
                  <span className="text-sm whitespace-nowrap text-muted">{m.nearestExpiry ? `next expiry ${formatLongDate(m.nearestExpiry)}` : 'none on hand'}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      {adding && (
        <MedicineModal
          onClose={() => setAdding(false)}
          onSaved={(m) => {
            setAdding(false);
            invalidateStock(qc);
            toast(`${m.name} added. Restock it to record what's on the shelf.`);
          }}
        />
      )}
    </>
  );
}

/** Add a medicine, or edit one when `medicine` is given. */
export function MedicineModal({ medicine, onClose, onSaved }: { medicine?: Medicine; onClose: () => void; onSaved: (m: Medicine) => void }) {
  const [f, setF] = useState({
    name: medicine?.name ?? '',
    strength: medicine?.strength ?? '',
    form: (medicine?.form ?? '') as MedicineForm | '',
    unit: medicine?.unit ?? '',
    lowStockThreshold: medicine ? String(medicine.lowStockThreshold) : '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const local: Record<string, string> = {};
    if (!f.name.trim()) local.name = 'Enter a name';
    if (!f.strength.trim()) local.strength = 'Enter the strength, e.g. 500 mg';
    if (!f.form) local.form = 'Choose a form';
    if (!f.unit.trim()) local.unit = 'Enter the unit you count in, e.g. tablet';
    const threshold = Number(f.lowStockThreshold);
    if (f.lowStockThreshold.trim() === '' || !Number.isInteger(threshold) || threshold < 0) local.lowStockThreshold = 'Enter a whole number, 0 or more';
    setErrors(local);
    if (Object.keys(local).length) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const body = { name: f.name.trim(), strength: f.strength.trim(), form: f.form, unit: f.unit.trim(), lowStockThreshold: threshold };
      const r = await api<{ medicine: Medicine }>(medicine ? `/api/medicines/${medicine._id}` : '/api/medicines', { method: medicine ? 'PATCH' : 'POST', body });
      onSaved(r.medicine);
    } catch (err) {
      const fe = fieldErrors(err);
      setErrors(Object.keys(fe).length ? fe : { _: errorMessage(err) }); // 'form' is the medicine's form field
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal title={medicine ? 'Edit medicine' : 'Add medicine'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <FormError message={errors._} />
        <Field label="Name" hint="Generic name" maxLength={LIMITS.name} value={f.name} onChange={set('name')} error={errors.name} autoComplete="off" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Strength" maxLength={LIMITS.strength} value={f.strength} onChange={set('strength')} error={errors.strength} autoComplete="off" />
          <div className="mb-4">
            <label htmlFor="med-form" className="mb-1.5 block text-sm font-semibold">
              Form
            </label>
            <select id="med-form" className={inputClass} value={f.form} onChange={set('form')} aria-invalid={errors.form ? true : undefined} aria-describedby={errors.form ? 'med-form-err' : undefined}>
              <option value="">Choose…</option>
              {MEDICINE_FORMS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            {errors.form && (
              <p id="med-form-err" role="alert" className="mt-1 text-xs text-alert">
                {errors.form}
              </p>
            )}
          </div>
          <Field label="Unit" hint="What you count: tablet, sachet, mL" maxLength={LIMITS.unit} value={f.unit} onChange={set('unit')} error={errors.unit} autoComplete="off" />
          <Field label="Low-stock alert at" type="number" inputMode="numeric" min={0} value={f.lowStockThreshold} onChange={set('lowStockThreshold')} error={errors.lowStockThreshold} />
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {medicine ? 'Save changes' : 'Add medicine'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
