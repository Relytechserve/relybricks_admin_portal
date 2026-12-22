"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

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
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 pb-24">
      <header className="sticky top-0 z-20 bg-[#0f172a] text-white px-4 py-4 shadow">
        <div className="max-w-lg md:max-w-5xl mx-auto">
          <p className="text-[11px] uppercase tracking-[0.18em] text-amber-400">Relybricks Field</p>
          <h1 className="text-xl font-semibold mt-1">{title}</h1>
          {subtitle ? <p className="text-sm text-slate-300 mt-1">{subtitle}</p> : null}
        </div>
      </header>
      <main className="px-4 py-4 max-w-lg md:max-w-5xl mx-auto">{children}</main>
      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200">
        <div className="max-w-lg md:max-w-5xl mx-auto grid grid-cols-4">
          {TABS.map((tab) => {
            const active =
              tab.href === "/field"
                ? pathname === "/field"
                : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`py-3 text-center text-xs font-semibold ${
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
      <p className="text-sm text-slate-600 mt-2">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Banner({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 p-4 text-sm mb-4">
      {children}
    </div>
  );
}
