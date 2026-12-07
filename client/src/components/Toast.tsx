import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck } from 'lucide-react';

type Action = { label: string; onClick: () => void };
type Toast = { id: number; message: string; action?: Action; leaving?: boolean };
type Show = (message: string, action?: Action) => void;

const ToastContext = createContext<Show>(() => {});
export const useToast = () => useContext(ToastContext);

const LIFE = 4000; // ms; toasts with an action stay longer so there's time to use it
const EXIT = 160; // matches .animate-toast-out

/** Short confirmations after an action, bottom centre. Hovering pauses the countdown. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((ts) => ts.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), EXIT);
  }, []);

  const show = useCallback<Show>((message, action) => {
    const id = nextId.current++;
    setToasts((ts) => [...ts.slice(-2), { id, message, action }]);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <ol aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </ol>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false);
  const left = useRef(toast.action ? LIFE * 1.5 : LIFE);
  useEffect(() => {
    if (paused || toast.leaving) return;
    const start = Date.now();
    const timer = setTimeout(onDismiss, left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - start;
    };
  }, [paused, toast.leaving, onDismiss]);

  return (
    <li
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto flex max-w-[440px] items-center gap-3 rounded-full bg-maroon-deep py-2.5 pr-2.5 pl-4 text-[15px] font-semibold text-maroon-ink shadow-[var(--shadow-pop)] ${toast.leaving ? 'animate-toast-out' : 'animate-toast-in'} ${toast.action ? '' : 'pr-5'}`}
    >
      <CircleCheck aria-hidden="true" size={18} strokeWidth={2.25} className="shrink-0 text-[#E9C9A8]" />
      <span className="min-w-0 break-words">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="press ml-1 shrink-0 rounded-full bg-white/12 px-3.5 py-1.5 text-sm hover:bg-white/20"
          onClick={() => {
            toast.action!.onClick();
            onDismiss();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </li>
  );
}
