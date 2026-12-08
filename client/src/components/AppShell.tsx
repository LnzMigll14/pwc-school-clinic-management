import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { ChevronDown } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import { api } from '../lib/api';
import { titledName } from '../lib/labels';
import { initials } from '../lib/format';
import { useIndicator } from '../lib/useIndicator';
import { Seal } from './Seal';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `press relative z-10 flex items-center justify-center gap-2 rounded-full px-2 py-2.5 text-[15px] font-semibold max-md:flex-1 max-[360px]:text-sm md:px-5 md:text-base ${isActive ? 'text-maroon-ink' : 'text-ink hover:bg-cream'}`;

/** Button + popup list; closes on outside click, Escape, or choosing an item. */
function Menu({ button, label, children, className = '', wrapClass = '', current = false }: { button: ReactNode; label: string; children: ReactNode; className?: string; wrapClass?: string; current?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} className={`relative ${wrapClass}`} aria-current={current ? 'page' : undefined}>
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={className}>
        {button}
      </button>
      {open && (
        <div className="animate-menu absolute right-0 z-40 mt-2 min-w-[220px] rounded-[18px] border border-line bg-card p-2 shadow-[var(--shadow-pop)]" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

const itemClass = 'block w-full rounded-xl px-3 py-2 text-left font-semibold hover:bg-cream';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const open = useQuery({
    queryKey: ['visits', 'openCount'],
    queryFn: () => api<{ total: number }>('/api/visits?status=open'),
    refetchInterval: 60_000,
  });
  const openCount = open.data?.total ?? 0;
  const { pathname } = useLocation();
  const nav = useIndicator<HTMLElement>('[aria-current="page"]', `${pathname}|${openCount}`);
  const onStaff = pathname.startsWith('/staff');
  // Phones have no room for a fifth pill: Inventory moves into More there.
  const onInventory = pathname.startsWith('/inventory');

  return (
    <div className="mx-auto max-w-[1320px] px-4 pt-5 pb-12 sm:px-8 sm:pt-7">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <Link to="/" className="flex shrink-0 items-center gap-3 min-[1100px]:min-w-[260px]">
          <Seal />
          <div>
            <b className="block text-lg">PWC Clinic</b>
            <small className="text-[13px] text-muted max-[1100px]:hidden">Philippine Women's College of Davao</small>
          </div>
        </Link>
        <nav ref={nav.ref} aria-label="Main" className="relative order-last flex w-full gap-0.5 md:gap-1 rounded-full bg-card p-1.5 shadow-[0_1px_0_var(--line)] md:order-none md:mx-auto md:w-auto">
          <span aria-hidden="true" className="indicator pointer-events-none absolute top-0 left-0 rounded-full bg-maroon" style={nav.style} />
          <NavLink to="/" end className={navClass}>
            Dashboard
          </NavLink>
          <NavLink to="/visits" className={navClass}>
            Visits
            {openCount > 0 && (
              <span className="rounded-full bg-card-soft px-2 text-xs text-ink" aria-label={`${openCount} open`}>
                {openCount}
              </span>
            )}
          </NavLink>
          <NavLink to="/students" className={navClass}>
            Students
          </NavLink>
          <NavLink to="/inventory" className={(s) => `${navClass(s)} max-md:hidden`}>
            Inventory
          </NavLink>
          <Menu
            wrapClass="z-10 max-md:flex-1"
            label="More"
            current={onStaff || onInventory}
            button={
              <>
                More <ChevronDown aria-hidden="true" size={16} strokeWidth={2.25} />
              </>
            }
            className={`press flex items-center justify-center gap-1 rounded-full px-2 py-2.5 text-[15px] font-semibold max-md:w-full max-[360px]:text-sm md:px-5 md:text-base ${onStaff ? 'text-maroon-ink' : onInventory ? 'max-md:text-maroon-ink md:hover:bg-cream' : 'hover:bg-cream'}`}
          >
            <Link to="/inventory" className={`${itemClass} md:hidden`}>
              Inventory
            </Link>
            <Link to="/staff" className={itemClass}>
              Staff accounts
            </Link>
          </Menu>
        </nav>
        {user && (
          <Menu
            wrapClass="ml-auto md:ml-0"
            label="Account"
            button={initials(user.name)}
            className="press grid h-12 w-12 place-items-center rounded-full bg-card text-xs font-bold shadow-[0_0_0_1px_var(--line)] hover:shadow-[0_0_0_1px_var(--line-strong)]"
          >
            <div className="border-b border-line px-3 pt-1 pb-2">
              <b className="block break-words">{titledName(user)}</b>
              <small className="text-muted">{user.email}</small>
            </div>
            <Link to="/change-password" className={`${itemClass} mt-1`}>
              Change password
            </Link>
            <button type="button" className={itemClass} onClick={() => logout()}>
              Log out
            </button>
          </Menu>
        )}
      </header>
      <main>
        <div key={pathname} className="animate-page">
          {children}
        </div>
      </main>
    </div>
  );
}
