"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import RecommendedZoningPanel from "@/components/zones/RecommendedZoningPanel";
import { fieldFetch } from "@/lib/field/client";
import { createClient } from "@/lib/supabase";

type Zone = {
  id: string;
  name: string;
  description: string | null;
  localities: string[];
  matching_property_count?: number;
};

export default function DashboardZonesPage() {
  const router = useRouter();
  const [zones, setZones] = useState<Zone[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await fieldFetch<{ zones: Zone[] }>("/api/field/zones");
      setZones(data.zones ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load zones.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) {
        router.push("/login");
        return;
      }
      void load();
    });
  }, [load, router]);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0f172a]">Zones</h1>
          <p className="mt-1 text-sm text-slate-600">
            Field-ops corridors for the Relybricks portfolio. Suggest zones from property addresses, then bulk-apply.
          </p>
        </div>
        <Link
          href="/field/properties"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
        >
          Open Field properties
        </Link>
      </div>

      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

      <RecommendedZoningPanel onApplied={load} />

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-[#0f172a]">Existing zones</h2>
        {loading ? <p className="mt-2 text-sm text-slate-500">Loading zones…</p> : null}
        {!loading && zones.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No zones yet. Use Suggest Zones to preview the starter corridors, or add zones in Field properties.</p>
        ) : null}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {zones.map((zone) => (
            <article key={zone.id} className="rounded-xl border border-slate-200 bg-[#f8fafc] p-3">
              <p className="font-semibold text-[#0f172a]">{zone.name}</p>
              {zone.description ? <p className="mt-1 text-sm text-slate-600">{zone.description}</p> : null}
              <p className="mt-2 text-xs text-slate-500">
                {(zone.localities ?? []).join(", ") || "No localities recorded"}
              </p>
              <p className="mt-1 text-xs text-slate-500">{zone.matching_property_count ?? 0} active properties match these localities</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
