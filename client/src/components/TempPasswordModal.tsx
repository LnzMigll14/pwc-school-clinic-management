import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

/** Shows a new temporary password once. Only Done closes it, so a stray Escape or click can't lose it. */
export function TempPasswordModal({ title, who, password, onDone }: { title: string; who: string; password: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const code = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  // If the clipboard is blocked, select the text so Ctrl+C still works.
  const selectText = () => code.current && getSelection()?.selectAllChildren(code.current);
  const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(password).then(() => setCopied(true), selectText) : selectText());

  return (
    <Modal title={title} onClose={onDone} dismissible={false}>
      <p className="mb-3 text-sm text-muted">Give this temporary password to {who}. It is shown only once; they will be asked to change it when they log in.</p>
      <div className="mb-5 flex items-center gap-2 rounded-[14px] border border-line bg-cream px-4 py-3">
        <code ref={code} className="flex-1 font-mono text-lg font-bold tracking-wide break-all select-all">
          {password}
        </code>
        <Button size="sm" onClick={copy} aria-live="polite">
          {copied ? <Check aria-hidden="true" size={15} strokeWidth={2.5} /> : <Copy aria-hidden="true" size={15} strokeWidth={2.25} />}
          {copied ? 'Copied' : 'Copy'}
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
