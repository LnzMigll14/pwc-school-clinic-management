import { useState } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

/** Shows a new temporary password once, with a copy button. */
export function TempPasswordModal({
  title,
  who,
  password,
  onDone,
}: {
  title: string;
  who: string;
  password: string;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title={title} onClose={onDone}>
      <p className="mb-3 text-sm text-muted">
        Give this temporary password to {who}. It is shown only once; they will
        be asked to change it when they log in.
      </p>
      <div className="mb-5 flex items-center gap-2 rounded-[14px] bg-cream px-4 py-3">
        <code className="flex-1 font-mono text-lg font-bold tracking-wide break-all">
          {password}
        </code>
        <Button
          size="sm"
          onClick={() =>
            navigator.clipboard?.writeText(password).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div className="flex justify-end">
        <Button variant="primary" onClick={onDone}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
