"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FieldShell, { Banner } from "@/components/field/FieldShell";
import { fieldFetch } from "@/lib/field/client";
import { ROLE_LABELS, type OrgRole } from "@/lib/field/constants";
import { createClient } from "@/lib/supabase";

type Me = {
  user: { displayName: string; email: string | null };
  orgRole: OrgRole;
  isOps: boolean;
  zones: { id: string; name: string }[];
};

export default function FieldMePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fieldFetch<Me>("/api/field/me")
      .then(setMe)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load profile."));
  }, []);

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <FieldShell title="Me" subtitle="Account, zones, and install">
      {error ? <Banner>{error}</Banner> : null}
      <section className="rounded-2xl bg-white border border-slate-200 p-4 mb-4">
        <p className="text-lg font-semibold">{me?.user.displayName ?? "Staff"}</p>
        <p className="text-sm text-slate-600 mt-1">{me?.user.email ?? "—"}</p>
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
          className="block text-center rounded-xl bg-[#0f172a] text-white py-3 font-semibold mb-3"
        >
          Back to Admin Portal
        </Link>
      ) : null}

      <button
        type="button"
        onClick={() => void signOut()}
        className="w-full rounded-xl border border-slate-300 py-3 font-semibold"
      >
        Sign out
      </button>
    </FieldShell>
  );
}
