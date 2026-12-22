"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FieldShell, { Banner, EmptyState } from "@/components/field/FieldShell";
import { fieldFetch } from "@/lib/field/client";

type PropertyRow = {
  id: string;
  full_address: string | null;
  city: string | null;
  area: string | null;
  property_bhk: string | null;
  ops_mode: string | null;
  days_vacant: number | null;
  property_status: string | null;
};

type Zone = { id: string; name: string; description: string | null; localities: string[] };

export default function FieldPropertiesPage() {
  const [properties, setProperties] = useState<PropertyRow[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [isOps, setIsOps] = useState(false);
  const [query, setQuery] = useState("");
  const [showZones, setShowZones] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [session, propertyData, zoneData] = await Promise.all([
        fieldFetch<{ isOps: boolean }>("/api/field/session"),
        fieldFetch<{ properties: PropertyRow[] }>(`/api/field/properties?q=${encodeURIComponent(query)}`),
        fieldFetch<{ zones: Zone[] }>("/api/field/zones"),
      ]);
      setIsOps(session.isOps);
      setProperties(propertyData.properties ?? []);
      setZones(zoneData.zones ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load properties.");
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveZone(event: FormEvent<HTMLFormElement>, zoneId?: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || ""),
      description: String(form.get("description") || ""),
      localities: String(form.get("localities") || ""),
    };
    try {
      if (zoneId) {
        await fieldFetch(`/api/field/zones/${zoneId}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await fieldFetch("/api/field/zones", { method: "POST", body: JSON.stringify(payload) });
        event.currentTarget.reset();
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save zone.");
    }
  }

  return (
    <FieldShell title="Properties" subtitle="Property master and zones">
      {error ? <Banner>{error}</Banner> : null}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search address, area, city"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 mb-3"
      />

      {isOps ? (
        <button
          type="button"
          onClick={() => setShowZones((value) => !value)}
          className="w-full mb-4 rounded-xl border border-slate-300 py-2 font-semibold"
        >
          {showZones ? "Hide zones" : "Manage zones"}
        </button>
      ) : null}

      {showZones ? (
        <section className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 space-y-4">
          <h2 className="font-semibold">Zones</h2>
          {zones.length === 0 ? <p className="text-sm text-slate-600">No zones yet. Add the first one below.</p> : null}
          {zones.map((zone) => (
            <form key={zone.id} onSubmit={(event) => void saveZone(event, zone.id)} className="space-y-2 border-b border-slate-100 pb-3">
              <input name="name" defaultValue={zone.name} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              <input name="description" defaultValue={zone.description ?? ""} placeholder="Description" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              <input name="localities" defaultValue={(zone.localities ?? []).join(", ")} placeholder="Localities, comma separated" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              <button type="submit" className="rounded-lg bg-[#0f172a] text-white px-3 py-1.5 text-sm">Save zone</button>
            </form>
          ))}
          <form onSubmit={(event) => void saveZone(event)} className="space-y-2">
            <input name="name" required placeholder="New zone name" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <input name="description" placeholder="Description" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <input name="localities" placeholder="Localities, comma separated" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <button type="submit" className="w-full rounded-xl bg-[#e18f0a] text-[#0f172a] py-2 font-semibold">Add zone</button>
          </form>
        </section>
      ) : null}

      {properties.length === 0 ? (
        <EmptyState title="No properties visible" body="Assigned properties appear here. Ops can see every property in the organisation." />
      ) : (
        <div className="space-y-3">
          {properties.map((property) => (
            <Link key={property.id} href={`/field/properties/${property.id}`} className="block rounded-2xl bg-white border border-slate-200 p-4">
              <h2 className="font-semibold">{property.full_address ?? "Untitled property"}</h2>
              <p className="text-sm text-slate-600 mt-1">
                {[property.area, property.city, property.property_bhk ? `${property.property_bhk} BHK` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {property.ops_mode ?? property.property_status ?? "Mode not set"}
                {property.days_vacant != null ? ` · ${property.days_vacant} days vacant` : ""}
              </p>
            </Link>
          ))}
        </div>
      )}
    </FieldShell>
  );
}
