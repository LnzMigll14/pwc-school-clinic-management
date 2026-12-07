import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { ChevronDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../lib/api";
import { titledName } from "../lib/labels";
import { initials } from "../lib/format";
import { useIndicator } from "../lib/useIndicator";
import { Seal } from "./Seal";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `press relative z-10 flex items-center gap-2 rounded-full px-5 py-2.5 font-semibold ${isActive ? "text-maroon-ink" : "text-ink hover:bg-cream"}`;

/** Button + popup list; closes on outside click, Escape, or choosing an item. */
function Menu({
  button,
  label,
  children,
  className = "",
}: {
  button: ReactNode;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) =>
      !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={className}
      >
        {button}
      </button>
      {open && (
        <div
          className="animate-menu absolute right-0 z-40 mt-2 min-w-[220px] rounded-[18px] border border-line bg-card p-2 shadow-[var(--shadow-pop)]"
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const itemClass =
  "block w-full rounded-xl px-3 py-2 text-left font-semibold hover:bg-cream";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const open = useQuery({
    queryKey: ["visits", "openCount"],
    queryFn: () => api<{ total: number }>("/api/visits?status=open"),
    refetchInterval: 60_000,
  });
  const openCount = open.data?.total ?? 0;
  const { pathname } = useLocation();
  const nav = useIndicator<HTMLElement>(
    '[aria-current="page"]',
    `${pathname}|${openCount}`,
  );

  return (
    <div className="mx-auto max-w-[1320px] px-8 pt-7 pb-12">
      <header className="flex items-center gap-6">
        <Link to="/" className="flex min-w-[260px] items-center gap-3">
          <Seal />
          <div>
            <b className="block text-lg">PWC Clinic</b>
            <small className="text-[13px] text-muted">
              Philippine Women's College of Davao
            </small>
          </div>
        </Link>
        <nav
          ref={nav.ref}
          aria-label="Main"
          className="relative mx-auto flex gap-1 rounded-full bg-card p-1.5 shadow-[0_1px_0_var(--line)]"
        >
          <span
            aria-hidden="true"
            className="indicator pointer-events-none absolute top-0 left-0 rounded-full bg-maroon"
            style={nav.style}
          />
          <NavLink to="/" end className={navClass}>
            Dashboard
          </NavLink>
          <NavLink to="/visits" className={navClass}>
            Visits
            {openCount > 0 && (
              <span
                className="rounded-full bg-card-soft px-2 text-xs text-ink"
                aria-label={`${openCount} open`}
              >
                {openCount}
              </span>
            )}
          </NavLink>
          <NavLink to="/students" className={navClass}>
            Students
          </NavLink>
          <Menu
            label="More"
            button={
              <>
                More{" "}
                <ChevronDown aria-hidden="true" size={16} strokeWidth={2.25} />
              </>
            }
            className="press flex items-center gap-1 rounded-full px-5 py-2.5 font-semibold hover:bg-cream"
          >
            <Link to="/staff" className={itemClass}>
              Staff accounts
            </Link>
          </Menu>
        </nav>
        {user && (
          <Menu
            label="Account"
            button={initials(user.name)}
            className="press grid h-12 w-12 place-items-center rounded-full bg-card text-xs font-bold shadow-[0_0_0_1px_var(--line)] hover:shadow-[0_0_0_1px_#C9BFB6]"
          >
            <div className="border-b border-line px-3 pt-1 pb-2">
              <b className="block break-words">{titledName(user)}</b>
              <small className="text-muted">{user.email}</small>
            </div>
            <Link to="/change-password" className={`${itemClass} mt-1`}>
              Change password
            </Link>
            <button
              type="button"
              className={itemClass}
              onClick={() => logout()}
            >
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
