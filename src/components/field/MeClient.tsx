"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLogo from "@/components/brand/BrandLogo";
import FieldShell, { ErrorBanner } from "@/components/field/FieldShell";
import { fieldButton } from "@/components/field/field-classes";
import { fieldFetch } from "@/lib/field/client";
import { ROLE_LABELS, type OrgRole } from "@/lib/field/constants";
import { createClient } from "@/lib/supabase";

type Me = {
  user: { displayName: string; email: string | null };
  orgRole: OrgRole;
  isOps: boolean;
  zones: { id: string; name: string }[];
};

export default function MeClient({ initial }: { initial?: Me }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial) return;
    fieldFetch<Me>("/api/field/me")
      .then(setMe)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load profile."));
  }, [initial]);

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <FieldShell title="Me" subtitle="Account, zones, and install">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <section className="mb-4 flex min-w-0 items-center gap-3 rounded-2xl bg-[#0f172a] p-4 text-white">
        <BrandLogo size={52} />
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#e18f0a]">Relybricks Field</p>
          <p className="mt-1 break-words text-base font-semibold leading-tight">Relybricks Property Management</p>
          <p className="mt-1 break-words text-sm text-slate-300">Staff app for visits, tasks, and properties</p>
        </div>
      </section>
      <section className="mb-4 min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="break-words text-lg font-semibold">{me?.user.displayName ?? "Staff"}</p>
        <p className="mt-1 break-words text-sm text-slate-600">{me?.user.email ?? "—"}</p>
        <span className="inline-flex mt-3 rounded-full bg-[#0f172a] text-white text-xs font-semibold px-3 py-1">
          {me ? ROLE_LABELS[me.orgRole] : "Staff"}
        </span>
      </section>

      <section className="rounded-2xl bg-white border border-slate-200 p-4 mb-4">
        <h2 className="font-semibold">Assigned zones</h2>
        {me?.zones?.length ? (
          <ul className="mt-2 text-sm text-slate-700 space-y-1">
            {me.zones.map((zone) => (
              <li key={zone.id}>{zone.name}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600 mt-2">No zones assigned yet.</p>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-slate-200 p-4 mb-4">
        <h2 className="font-semibold">Install to home screen</h2>
        <p className="text-sm text-slate-600 mt-2">
          On iPhone, open Share and choose Add to Home Screen. On Android Chrome, open the menu and
          choose Install app or Add to Home screen. The field app opens at /field.
        </p>
      </section>

      {me?.isOps ? (
        <Link
          href="/dashboard"
          className={`${fieldButton} mb-3 w-full bg-[#0f172a] text-white`}
        >
          Back to Admin Portal
        </Link>
      ) : null}

      <button
        type="button"
        onClick={() => void signOut()}
        className={`${fieldButton} w-full border border-slate-300`}
      >
        Sign out
      </button>
    </FieldShell>
  );
}
