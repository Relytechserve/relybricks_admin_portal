"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandLogo from "@/components/brand/BrandLogo";
import FieldNavProgress from "@/components/field/FieldNavProgress";

const TABS = [
  { href: "/field", label: "My Day" },
  { href: "/field/tasks", label: "Tasks" },
  { href: "/field/properties", label: "Props" },
  { href: "/field/me", label: "Me" },
] as const;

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
      <header className="sticky top-0 z-20 bg-[#0f172a] px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+0.875rem)] text-white shadow">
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
            ? "pb-[calc(11rem+env(safe-area-inset-bottom,0px))]"
            : "pb-[calc(7rem+env(safe-area-inset-bottom,0px))]"
        }`}
      >
        {children}
      </main>
      {actionBar ? (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur">
          <div className="mx-auto min-w-0 max-w-lg md:max-w-5xl">{actionBar}</div>
        </div>
      ) : null}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)]">
        <div className="mx-auto grid max-w-lg grid-cols-4 md:max-w-5xl">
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
                className={`inline-flex min-h-[44px] items-center justify-center text-center text-xs font-semibold leading-tight transition-transform active:scale-95 ${
                  active ? "text-[#e18f0a]" : "text-slate-500"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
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
