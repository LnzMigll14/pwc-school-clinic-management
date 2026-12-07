import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fieldErrors } from "../lib/api";
import { Button } from "./Button";
import { FormError, inputClass } from "./Field";
import { Modal } from "./Modal";

/** Voiding keeps the visit on record, struck through, with the reason. */
export function VoidVisitModal({
  visitId,
  onClose,
}: {
  visitId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const voidVisit = useMutation({
    mutationFn: () =>
      api(`/api/visits/${visitId}/void`, { body: { reason: reason.trim() } }),
    onSuccess: () => {
      for (const key of ["dashboard", "visits", "student", "visit", "audit"])
        qc.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (err) =>
      setErrors({ ...fieldErrors(err), form: errorMessage(err) }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (voidVisit.isPending) return;
    if (reason.trim().length < 3)
      return setErrors({ reason: "Give a reason (at least 3 characters)" });
    setErrors({});
    voidVisit.mutate();
  }

  return (
    <Modal title="Void this visit?" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p className="mb-4 text-sm text-muted">
          Use this for a visit entered by mistake. It stays in the record,
          struck through, with your reason.
        </p>
        <FormError message={errors.form} />
        <label
          htmlFor="void-reason"
          className="mb-1.5 block text-sm font-semibold"
        >
          Reason
        </label>
        <textarea
          id="void-reason"
          rows={3}
          className={inputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? "void-reason-err" : undefined}
        />
        {errors.reason && (
          <p
            id="void-reason-err"
            role="alert"
            className="mt-1 text-xs text-alert"
          >
            {errors.reason}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant="primary"
            disabled={voidVisit.isPending}
          >
            Void visit
          </Button>
        </div>
      </form>
    </Modal>
  );
}
