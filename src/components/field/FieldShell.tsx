"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandLogo from "@/components/brand/BrandLogo";
import FieldNavProgress from "@/components/field/FieldNavProgress";

const TABS = [
  { href: "/field", label: "My Day", icon: "myday" },
  { href: "/field/tasks", label: "Tasks", icon: "tasks" },
  { href: "/field/properties", label: "Props", icon: "props" },
  { href: "/field/me", label: "Me", icon: "me" },
] as const;

function TabIcon({ name, active }: { name: (typeof TABS)[number]["icon"]; active: boolean }) {
  const className = `h-[22px] w-[22px] shrink-0 ${active ? "stroke-[2.15]" : "stroke-[1.8]"}`;
  switch (name) {
    case "myday":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.4" />
          <path strokeLinecap="round" d="M8 3.5v3.2M16 3.5v3.2M3.5 10h17" />
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.2 14.6 2.1 2.1 5.4-5.3" />
        </svg>
      );
    case "tasks":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
          <rect x="8.5" y="3.2" width="7" height="3.4" rx="1.1" />
          <rect x="5.2" y="5.4" width="13.6" height="15.2" rx="2.2" />
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.6 13.3 2.2 2.2 4.8-4.8" />
        </svg>
      );
    case "props":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
          <path strokeLinejoin="round" d="M4 20.5V9.4L12 4.2l8 5.2v11.1" />
          <path strokeLinecap="round" d="M3 20.5h18" />
          <path strokeLinejoin="round" d="M9.4 20.5v-5.4h5.2v5.4" />
          <path strokeLinecap="round" d="M8.2 11.2h1.6M14.2 11.2h1.6M8.2 14.2h1.6M14.2 14.2h1.6" />
        </svg>
      );
    case "me":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
          <circle cx="12" cy="8.2" r="3.3" />
          <path strokeLinecap="round" d="M5.4 19.4c.8-3.3 3.3-5 6.6-5s5.8 1.7 6.6 5" />
        </svg>
      );
  }
}

export default function FieldShell({
  title,
  subtitle,
  children,
  actionBar,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  actionBar?: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="field-app min-h-screen min-w-0 overflow-x-hidden bg-[#f8fafc] text-slate-900">
      <FieldNavProgress />
      <header className="sticky top-0 z-20 border-b border-[#e18f0a]/35 bg-[#0f172a] px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+0.875rem)] text-white shadow-[0_10px_28px_rgba(15,23,42,0.22)]">
        <div className="mx-auto flex min-w-0 max-w-lg items-center gap-3 md:max-w-5xl">
          <BrandLogo size={40} priority />
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#e18f0a]">Relybricks Field</p>
            <h1 className="mt-0.5 break-words text-xl font-semibold leading-tight">{title}</h1>
            {subtitle ? <p className="mt-0.5 break-words text-sm leading-snug text-slate-300">{subtitle}</p> : null}
          </div>
        </div>
      </header>
      <main
        className={`mx-auto min-w-0 max-w-lg px-4 py-4 md:max-w-5xl ${
          actionBar
            ? "pb-[calc(13rem+env(safe-area-inset-bottom,0px))]"
            : "pb-[calc(8rem+env(safe-area-inset-bottom,0px))]"
        }`}
      >
        {children}
      </main>
      {actionBar ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.35rem+env(safe-area-inset-bottom,0px))] z-30 px-3">
          <div className="pointer-events-auto mx-auto min-w-0 max-w-lg rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-[0_10px_28px_rgba(15,23,42,0.12)] backdrop-blur-xl md:max-w-5xl">
            {actionBar}
          </div>
        </div>
      ) : null}
      <nav
        aria-label="Field"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] pt-2"
      >
        <div className="pointer-events-auto mx-auto max-w-lg md:max-w-xl">
          <div className="grid grid-cols-4 rounded-full border border-white/10 bg-[#0f172a]/95 p-1.5 shadow-[0_16px_40px_rgba(15,23,42,0.38)] backdrop-blur-xl">
            {TABS.map((tab) => {
              const active =
                tab.href === "/field"
                  ? pathname === "/field"
                  : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[48px] min-w-0 select-none flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-center transition-all duration-150 active:scale-95 ${
                    active
                      ? "bg-[#e18f0a] text-[#0f172a] shadow-[0_0_18px_rgba(225,143,10,0.45)]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  <TabIcon name={tab.icon} active={active} />
                  <span className="max-w-full truncate text-[10px] font-semibold leading-none tracking-wide">
                    {tab.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <p className="mt-2 break-words text-sm text-slate-600">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Banner({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 break-words rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      {children}
    </div>
  );
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 break-words rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      {children}
    </div>
  );
}

export function SavedHint({ show }: { show: boolean }) {
  return (
    <span
      className={`text-xs font-semibold text-emerald-700 transition-opacity duration-300 ${
        show ? "opacity-100" : "opacity-0"
      }`}
      aria-live="polite"
    >
      {show ? "Saved" : ""}
    </span>
  );
}

export function Spinner({ label = "Working" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      {label}
    </span>
  );
}

export function CollapsiblePanel({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex min-h-[44px] w-full items-center justify-between text-left font-semibold leading-tight"
        aria-expanded={open}
      >
        <span>{title}</span>
        <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open ? <div className="mt-3 space-y-3">{children}</div> : null}
    </section>
  );
}
