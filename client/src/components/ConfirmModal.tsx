import type { ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

/** "Are you sure?" for actions that lock someone out or can't be taken back. Cancel comes first, so it gets focus. */
export function ConfirmModal({ title, children, confirmLabel, onConfirm, onClose }: { title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-muted">{children}</p>
      <div className="mt-6 flex justify-end gap-2.5">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
