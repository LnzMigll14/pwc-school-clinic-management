import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
let openCount = 0; // dialogs can hand over to each other (confirm → temp password); the page stays inert until the last closes

/** Centered dialog, portalled to <body> so no animated ancestor can trap its full-screen backdrop. Escape or the backdrop closes it; focus moves inside on open and back on close. */
/** `dismissible={false}`: Escape and backdrop clicks do nothing; only the dialog's own buttons close it. */
export function Modal({ title, onClose, children, dismissible = true }: { title: ReactNode; onClose: () => void; children: ReactNode; dismissible?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = dismissible ? onClose : () => {};
  // Runs once: re-running on each render would pull focus back to the first control while typing.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('button, input, textarea, select')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current();
      if (e.key !== 'Tab' || !box.current) return;
      // Keep Tab inside the dialog: wrap from the last control to the first and back.
      const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first) return e.preventDefault();
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !box.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !box.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    // The page behind can't be clicked, focused or read out while a dialog is open.
    const root = document.getElementById('root');
    openCount++;
    if (root) root.inert = true;
    return () => {
      document.removeEventListener('keydown', onKey);
      if (--openCount === 0 && root) root.inert = false;
      prev?.focus();
    };
  }, []);
  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid overflow-y-auto overscroll-contain bg-ink/40 p-4 backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && close.current()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} className="animate-pop m-auto w-full max-w-[460px] rounded-[28px] bg-card p-6 text-ink shadow-[var(--shadow-pop)]">
        <h2 id={id} className="mb-4 text-lg font-bold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
