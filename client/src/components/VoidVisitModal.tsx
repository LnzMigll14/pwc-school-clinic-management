import { useState, type FormEvent } from 'react';
import { useToast } from './Toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, fieldErrors } from '../lib/api';
import { Button } from './Button';
import { FormError, inputClass } from './Field';
import { Modal } from './Modal';
import { LIMITS } from '../lib/limits';
import { PillGroup } from './PillGroup';

/** Voiding keeps the visit on record, struck through, with the reason. */
export function VoidVisitModal({ visitId, hasMedicines = false, onClose }: { visitId: string; hasMedicines?: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [given, setGiven] = useState<'yes' | 'no'>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const voidVisit = useMutation({
    mutationFn: () => api(`/api/visits/${visitId}/void`, { body: { reason: reason.trim(), ...(hasMedicines && { medicineGiven: given === 'yes' }) } }),
    onSuccess: () => {
      for (const key of ['dashboard', 'visits', 'student', 'visit', 'audit']) qc.invalidateQueries({ queryKey: [key] });
      toast('Visit voided');
      onClose();
    },
    onError: (err) => setErrors({ ...fieldErrors(err), form: errorMessage(err) }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (voidVisit.isPending) return;
    const local: Record<string, string> = {};
    if (reason.trim().length < 3) local.reason = 'Give a reason (at least 3 characters)';
    if (hasMedicines && !given) local.medicineGiven = 'Say whether the medicine was given';
    setErrors(local);
    if (Object.keys(local).length) return;
    voidVisit.mutate();
  }

  return (
    <Modal title="Void this visit?" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p className="mb-4 text-sm text-muted">Use this for a visit entered by mistake. It stays in the record, struck through, with your reason.</p>
        <FormError message={errors.form} />
        <label htmlFor="void-reason" className="mb-1.5 block text-sm font-semibold">
          Reason
        </label>
        <textarea
          id="void-reason"
          rows={3}
          maxLength={LIMITS.voidReason}
          className={inputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? 'void-reason-err' : undefined}
        />
        {errors.reason && <p id="void-reason-err" role="alert" className="mt-1 text-xs text-alert">{errors.reason}</p>}
        {hasMedicines && (
          <div className="mt-4">
            <p id="void-given" className="mb-2 text-sm font-semibold">
              Was the medicine on this visit actually given?
            </p>
            <PillGroup
              variant="pills"
              labelledBy="void-given"
              options={[
                { value: 'yes', label: 'Yes, it was given' },
                { value: 'no', label: 'No, return it to stock' },
              ]}
              value={given}
              onChange={setGiven}
            />
            {errors.medicineGiven && <p role="alert" className="mt-1 text-xs text-alert">{errors.medicineGiven}</p>}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={voidVisit.isPending}>
            Void visit
          </Button>
        </div>
      </form>
    </Modal>
  );
}
