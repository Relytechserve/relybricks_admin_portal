"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FieldShell, { EmptyState, ErrorBanner, SavedHint, Spinner } from "@/components/field/FieldShell";
import { FieldListSkeleton } from "@/components/field/FieldSkeletons";
import { fieldButton, fieldControl, fieldPill } from "@/components/field/field-classes";
import { fieldFetch } from "@/lib/field/client";
import PropertyIdentity from "@/components/field/PropertyIdentity";
import RecommendedZoningPanel from "@/components/zones/RecommendedZoningPanel";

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
  tenant_name: string | null;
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

export default function PropertiesClient({
  initial,
}: {
  initial?: {
    isOps: boolean;
    properties: PropertyRow[];
    needsModeCount: number;
    zones: Zone[];
  };
}) {
  const [properties, setProperties] = useState<PropertyRow[]>(initial?.properties ?? []);
  const [zones, setZones] = useState<Zone[]>(initial?.zones ?? []);
  const [isOps, setIsOps] = useState(initial?.isOps ?? false);
  const [query, setQuery] = useState("");
  const [needsMode, setNeedsMode] = useState(false);
  const [needsModeCount, setNeedsModeCount] = useState(initial?.needsModeCount ?? 0);
  const [showZones, setShowZones] = useState(false);
  const [bulkDate, setBulkDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initial);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [session, propertyData, zoneData] = await Promise.all([
        fieldFetch<{ isOps: boolean }>("/api/field/session"),
        fieldFetch<{ properties: PropertyRow[]; needsModeCount: number }>("/api/field/properties"),
        fieldFetch<{ zones: Zone[] }>("/api/field/zones"),
      ]);
      setIsOps(session.isOps);
      setProperties(propertyData.properties ?? []);
      setNeedsModeCount(propertyData.needsModeCount ?? 0);
      setZones(zoneData.zones ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load properties.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initial) return;
    void load();
  }, [initial, load]);

  const visibleProperties = properties.filter((property) => {
    if (needsMode && !property.needs_mode) return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return [property.full_address, property.city, property.area, property.property_bhk, property.owner_name, property.tenant_name]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle));
  });

  function flash(id: string) {
    setSavedId(id);
    window.setTimeout(() => setSavedId((current) => (current === id ? null : current)), 1600);
  }

  async function saveZone(event: FormEvent<HTMLFormElement>, zoneId?: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || ""),
      description: String(form.get("description") || ""),
      localities: String(form.get("localities") || ""),
    };
    setSavingId(zoneId ?? "new-zone");
    try {
      if (zoneId) {
        await fieldFetch(`/api/field/zones/${zoneId}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await fieldFetch("/api/field/zones", { method: "POST", body: JSON.stringify(payload) });
        event.currentTarget.reset();
      }
      flash(zoneId ?? "new-zone");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save zone.");
    } finally {
      setSavingId(null);
    }
  }

  async function pickMode(propertyId: string, ops_mode: "active_letting" | "care_only_vacant") {
    const previous = properties;
    const previousCount = needsModeCount;
    setSavingId(propertyId);
    setProperties((current) =>
      current.map((property) =>
        property.id === propertyId ? { ...property, ops_mode, needs_mode: false } : property,
      ),
    );
    setNeedsModeCount((count) => Math.max(0, count - 1));
    try {
      await fieldFetch(`/api/field/properties/${propertyId}`, {
        method: "PATCH",
        body: JSON.stringify({ ops_mode }),
      });
      flash(propertyId);
    } catch (err) {
      setProperties(previous);
      setNeedsModeCount(previousCount);
      setError(err instanceof Error ? err.message : "Could not set ops mode.");
    } finally {
      setSavingId(null);
    }
  }

  async function setDue(propertyId: string, next_visit_due: string) {
    setSavingId(propertyId);
    try {
      setProperties((current) =>
        current.map((property) => (property.id === propertyId ? { ...property, next_visit_due } : property)),
      );
      await fieldFetch(`/api/field/properties/${propertyId}`, {
        method: "PATCH",
        body: JSON.stringify({ next_visit_due }),
      });
      flash(propertyId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set next visit due.");
    } finally {
      setSavingId(null);
    }
  }

  async function bulkDue() {
    if (!bulkDate) return;
    setSavingId("bulk");
    try {
      await fieldFetch("/api/field/properties/bulk-next-visit", {
        method: "POST",
        body: JSON.stringify({ next_visit_due: bulkDate }),
      });
      flash("bulk");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not bulk-set visit dates.");
    } finally {
      setSavingId(null);
    }
  }

  if (loading && properties.length === 0) {
    return <FieldListSkeleton title="Properties" subtitle="Property master and zones" />;
  }

  return (
    <FieldShell title="Properties" subtitle="Property master and zones">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search owner, tenant, address, area, city"
        className={`${fieldControl} mb-3`}
      />
      <button
        type="button"
        onClick={() => setNeedsMode((value) => !value)}
        className={`${fieldPill} mb-3 ${needsMode ? "bg-amber-500 text-[#0f172a]" : "border border-slate-300 bg-white"}`}
      >
        Needs mode ({needsModeCount})
      </button>

      {isOps ? (
        <div className="mb-4 flex min-w-0 flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3">
          <label className="min-w-0 flex-1 text-xs text-slate-500">
            Bulk set next visit due for rented properties with no date
            <input type="date" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} className={`mt-1 ${fieldControl}`} />
          </label>
          <button type="button" disabled={savingId === "bulk"} onClick={() => void bulkDue()} className={`${fieldButton} bg-[#0f172a] text-sm text-white`}>
            {savingId === "bulk" ? <Spinner label="Saving…" /> : "Apply"}
          </button>
          <SavedHint show={savedId === "bulk"} />
        </div>
      ) : null}

      {isOps ? (
        <button
          type="button"
          onClick={() => setShowZones((value) => !value)}
          className={`${fieldButton} mb-4 w-full border border-slate-300`}
        >
          {showZones ? "Hide zones" : "Manage zones"}
        </button>
      ) : null}

      {isOps && showZones ? <RecommendedZoningPanel onApplied={load} /> : null}

      {showZones ? (
        <section className="mb-4 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Zones</h2>
          {zones.length === 0 ? <p className="text-sm text-slate-600">No zones yet. Add the first one below.</p> : null}
          {zones.map((zone) => (
            <form key={zone.id} onSubmit={(event) => void saveZone(event, zone.id)} className="space-y-2 border-b border-slate-100 pb-3">
              <input name="name" defaultValue={zone.name} className={fieldControl} />
              <input name="description" defaultValue={zone.description ?? ""} placeholder="Description" className={fieldControl} />
              <input name="localities" defaultValue={(zone.localities ?? []).join(", ")} placeholder="Localities, comma separated" className={fieldControl} />
              <p className="text-xs text-slate-500">{zone.matching_property_count ?? 0} active properties match these localities</p>
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={savingId === zone.id} className={`${fieldButton} bg-[#0f172a] text-sm text-white`}>
                  {savingId === zone.id ? <Spinner label="Saving…" /> : "Save zone"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void fieldFetch(`/api/field/zones/${zone.id}/assign-matching`, { method: "POST" }).then(() => load())
                  }
                  className={`${fieldButton} border border-slate-300 text-sm`}
                >
                  Assign matching properties
                </button>
                <SavedHint show={savedId === zone.id} />
              </div>
            </form>
          ))}
          <form onSubmit={(event) => void saveZone(event)} className="space-y-2">
            <input name="name" required placeholder="New zone name" className={fieldControl} />
            <input name="description" placeholder="Description" className={fieldControl} />
            <input name="localities" placeholder="Localities, comma separated" className={fieldControl} />
            <button type="submit" disabled={savingId === "new-zone"} className={`${fieldButton} w-full bg-[#e18f0a] text-[#0f172a]`}>
              {savingId === "new-zone" ? <Spinner label="Saving…" /> : "Add zone"}
            </button>
          </form>
        </section>
      ) : null}

      {visibleProperties.length === 0 ? (
        <EmptyState title="No properties visible" body="Assigned properties appear here. Archived owners are hidden." />
      ) : (
        <div className="space-y-3">
          {visibleProperties.map((property) => (
            <article key={property.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
              <Link href={`/field/properties/${property.id}`} className="block min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <PropertyIdentity property={property} />
                  <SavedHint show={savedId === property.id} />
                </div>
                <p className="mt-1 break-words text-xs text-slate-500">
                  {property.ops_mode ?? "mode not set"}
                  {property.next_visit_due ? ` · next visit ${property.next_visit_due}` : ""}
                  {property.days_vacant != null ? ` · ${property.days_vacant} days vacant` : ""}
                  {property.display_rent != null ? ` · ₹${property.display_rent}` : ""}
                  {property.property_bhk ? ` · ${property.property_bhk} BHK` : ""}
                </p>
              </Link>
              {property.needs_mode && isOps ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-sm font-semibold text-amber-950">Vacant — pick mode</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" disabled={savingId === property.id} onClick={() => void pickMode(property.id, "active_letting")} className={`${fieldButton} flex-1 bg-[#0f172a] text-xs text-white`}>
                      Active Letting
                    </button>
                    <button type="button" disabled={savingId === property.id} onClick={() => void pickMode(property.id, "care_only_vacant")} className={`${fieldButton} flex-1 bg-[#e18f0a] text-xs text-[#0f172a]`}>
                      Care-Only Vacant
                    </button>
                  </div>
                </div>
              ) : null}
              {isOps && property.ops_mode === "rented" && !property.next_visit_due ? (
                <label className="mt-3 block text-xs text-slate-500">
                  Set next visit due
                  <input
                    type="date"
                    disabled={savingId === property.id}
                    className={`mt-1 ${fieldControl}`}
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
