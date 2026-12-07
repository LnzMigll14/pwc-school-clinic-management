import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fieldErrors } from "../lib/api";
import { OUTCOMES, OUTCOME_LABEL, type Outcome } from "../lib/labels";
import { Button } from "./Button";
import { FormError, inputClass } from "./Field";
import { Modal } from "./Modal";
import { PillGroup } from "./PillGroup";

const OPTIONS = OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABEL[o] }));

/** Asks for the outcome (and a referral note for Referred), then closes the visit. */
export function CloseVisitModal({
  visitId,
  studentName,
  onClose,
}: {
  visitId: string;
  studentName: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [outcome, setOutcome] = useState<Outcome>();
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const close = useMutation({
    mutationFn: () =>
      api(`/api/visits/${visitId}/close`, {
        body: { outcome, ...(note.trim() && { referralNote: note.trim() }) },
      }),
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
    if (close.isPending) return;
    const local: Record<string, string> = {};
    if (!outcome) local.outcome = "Choose an outcome";
    if (outcome === "referred" && !note.trim())
      local.referralNote = "Add a referral note";
    setErrors(local);
    if (!Object.keys(local).length) close.mutate();
  }

  return (
    <Modal title={`Close ${studentName}'s visit`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <FormError message={errors.form} />
        <p className="mb-2 text-sm font-semibold">Outcome</p>
        <PillGroup
          label="Outcome"
          variant="pills"
          options={OPTIONS}
          value={outcome}
          onChange={setOutcome}
          className="mb-1"
        />
        {errors.outcome && (
          <p role="alert" className="mb-2 text-xs text-alert">
            {errors.outcome}
          </p>
        )}
        {outcome === "referred" && (
          <div className="mt-4">
            <label
              htmlFor="referral-note"
              className="mb-1.5 block text-sm font-semibold"
            >
              Referral note
            </label>
            <textarea
              id="referral-note"
              rows={3}
              className={inputClass}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={errors.referralNote ? true : undefined}
              aria-describedby={
                errors.referralNote ? "referral-note-err" : undefined
              }
            />
            {errors.referralNote && (
              <p
                id="referral-note-err"
                role="alert"
                className="mt-1 text-xs text-alert"
              >
                {errors.referralNote}
              </p>
            )}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={close.isPending}>
            Close visit
          </Button>
        </div>
      </form>
    </Modal>
  );
}
