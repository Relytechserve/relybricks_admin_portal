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
  owner_name: string | null;
  needs_mode: boolean;
  display_rent: number | null;
  next_visit_due: string | null;
};

type Zone = {
  id: string;
  name: string;
  description: string | null;
  localities: string[];
  matching_property_count?: number;
};

export default function FieldPropertiesPage() {
  const [properties, setProperties] = useState<PropertyRow[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [isOps, setIsOps] = useState(false);
  const [query, setQuery] = useState("");
  const [needsMode, setNeedsMode] = useState(false);
  const [needsModeCount, setNeedsModeCount] = useState(0);
  const [showZones, setShowZones] = useState(false);
  const [bulkDate, setBulkDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (needsMode) params.set("needs_mode", "1");
      const [session, propertyData, zoneData] = await Promise.all([
        fieldFetch<{ isOps: boolean }>("/api/field/session"),
        fieldFetch<{ properties: PropertyRow[]; needsModeCount: number }>(`/api/field/properties?${params.toString()}`),
        fieldFetch<{ zones: Zone[] }>("/api/field/zones"),
      ]);
      setIsOps(session.isOps);
      setProperties(propertyData.properties ?? []);
      setNeedsModeCount(propertyData.needsModeCount ?? 0);
      setZones(zoneData.zones ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load properties.");
    }
  }, [needsMode, query]);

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

  async function pickMode(propertyId: string, ops_mode: "active_letting" | "care_only_vacant") {
    try {
      await fieldFetch(`/api/field/properties/${propertyId}`, {
        method: "PATCH",
        body: JSON.stringify({ ops_mode }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set ops mode.");
    }
  }

  async function setDue(propertyId: string, next_visit_due: string) {
    try {
      await fieldFetch(`/api/field/properties/${propertyId}`, {
        method: "PATCH",
        body: JSON.stringify({ next_visit_due }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set next visit due.");
    }
  }

  async function bulkDue() {
    if (!bulkDate) return;
    try {
      await fieldFetch("/api/field/properties/bulk-next-visit", {
        method: "POST",
        body: JSON.stringify({ next_visit_due: bulkDate }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not bulk-set visit dates.");
    }
  }

  return (
    <FieldShell title="Properties" subtitle="Property master and zones">
      {error ? <Banner>{error}</Banner> : null}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search owner, address, area, city"
        className="w-full rounded-xl border border-slate-300 px-3 py-2 mb-3"
      />
      <button
        type="button"
        onClick={() => setNeedsMode((value) => !value)}
        className={`mb-3 rounded-full px-3 py-1 text-xs font-semibold ${needsMode ? "bg-amber-500 text-[#0f172a]" : "bg-white border border-slate-300"}`}
      >
        Needs mode ({needsModeCount})
      </button>

      {isOps ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-3 mb-4 flex flex-wrap gap-2 items-end">
          <label className="text-xs text-slate-500 flex-1">
            Bulk set next visit due for rented properties with no date
            <input type="date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          </label>
          <button type="button" onClick={() => void bulkDue()} className="rounded-xl bg-[#0f172a] text-white px-3 py-2 text-sm font-semibold">
            Apply
          </button>
        </div>
      ) : null}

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
              <p className="text-xs text-slate-500">{zone.matching_property_count ?? 0} active properties match these localities</p>
              <div className="flex gap-2">
                <button type="submit" className="rounded-lg bg-[#0f172a] text-white px-3 py-1.5 text-sm">Save zone</button>
                <button
                  type="button"
                  onClick={() =>
                    void fieldFetch(`/api/field/zones/${zone.id}/assign-matching`, { method: "POST" }).then(() => load())
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  Assign matching properties
                </button>
              </div>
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
        <EmptyState title="No properties visible" body="Assigned properties appear here. Archived owners are hidden." />
      ) : (
        <div className="space-y-3">
          {properties.map((property) => (
            <article key={property.id} className="rounded-2xl bg-white border border-slate-200 p-4">
              <Link href={`/field/properties/${property.id}`}>
                <h2 className="font-semibold">{property.owner_name ?? "Owner"} · {property.full_address ?? "Untitled property"}</h2>
                <p className="text-sm text-slate-600 mt-1">
                  {[property.area, property.city, property.property_bhk ? `${property.property_bhk} BHK` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-xs mt-1">
                  <span className={`inline-flex rounded-full px-2 py-0.5 font-semibold ${property.property_status === "Vacant" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
                    {property.property_status ?? "Occupancy unset"}
                  </span>
                  <span className="ml-2 text-slate-500">
                    {property.ops_mode ?? "mode not set"}
                    {property.days_vacant != null ? ` · ${property.days_vacant} days vacant` : ""}
                    {property.display_rent != null ? ` · ₹${property.display_rent}` : ""}
                  </span>
                </p>
              </Link>
              {property.needs_mode && isOps ? (
                <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-3">
                  <p className="text-sm font-semibold text-amber-950">Vacant — pick mode</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => void pickMode(property.id, "active_letting")} className="flex-1 rounded-lg bg-[#0f172a] text-white py-1.5 text-xs font-semibold">
                      Active Letting
                    </button>
                    <button type="button" onClick={() => void pickMode(property.id, "care_only_vacant")} className="flex-1 rounded-lg bg-[#e18f0a] text-[#0f172a] py-1.5 text-xs font-semibold">
                      Care-Only Vacant
                    </button>
                  </div>
                </div>
              ) : null}
              {isOps && property.ops_mode === "rented" && !property.next_visit_due ? (
                <label className="block text-xs text-slate-500 mt-3">
                  Set next visit due
                  <input
                    type="date"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                    onBlur={(e) => {
                      if (e.target.value) void setDue(property.id, e.target.value);
                    }}
                  />
                </label>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </FieldShell>
  );
}
