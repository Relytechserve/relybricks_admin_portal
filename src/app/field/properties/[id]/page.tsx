"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, { Banner } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import {
  AMENITY_OPTIONS,
  KEY_HOLDER_TYPES,
  OPS_MODES,
  STAGE_KEYS,
  STAGE_LABELS,
  type KeyHolderType,
  type OpsMode,
} from "@/lib/field/constants";

type ApplianceRow = { name: string; qty: number; notes: string };

type Detail = {
  property: {
    id: string;
    customer_id: string | null;
    full_address: string | null;
    city: string | null;
    area: string | null;
    property_bhk: string | null;
    property_sqft: number | null;
    property_furnishing: string | null;
    property_status: string | null;
    ops_mode: OpsMode | null;
    vacant_since: string | null;
    days_vacant: number | null;
    target_rent: number | null;
    rental_value: number | null;
    display_rent: number | null;
    visit_cadence_months: number | null;
    next_visit_due: string | null;
    amenities: unknown;
    appliances: unknown;
    owner_preferences: string | null;
    zone_id: string | null;
    primary_pm_id: string | null;
    primary_pm_name: string | null;
    needs_mode: boolean;
  };
  owner: { id: string; name: string | null; phone: string | null; whatsapp: string | null } | null;
  keys: { holder_type: string; holder_name: string | null; copies_count: number } | null;
  keyEvents: { id: string; from_holder: string | null; to_holder: string | null; moved_at: string; note: string | null }[];
  stages: { id: string; stage_key: string; status: string; done: number; total: number }[];
  assignments: { id: string; pm_user_id: string; pm_name: string; is_primary: boolean; starts_at: string; ends_at: string | null }[];
  zone: { id: string; name: string } | null;
};

function amenitiesState(value: unknown): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const option of AMENITY_OPTIONS) next[option] = false;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, enabled] of Object.entries(value as Record<string, unknown>)) {
      next[key] = enabled === true || enabled === "true";
    }
  }
  return next;
}

function appliancesState(value: unknown): ApplianceRow[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (item && typeof item === "object") {
      const row = item as { name?: string; qty?: number; notes?: string };
      return { name: row.name ?? "", qty: Number(row.qty ?? 1), notes: row.notes ?? "" };
    }
    return { name: String(item), qty: 1, notes: "" };
  });
}

export default function FieldPropertyDetailPage() {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [zones, setZones] = useState<{ id: string; name: string }[]>([]);
  const [staff, setStaff] = useState<{ user_id: string; display_name: string | null; role: string }[]>([]);
  const [isOps, setIsOps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [amenities, setAmenities] = useState<Record<string, boolean>>({});
  const [appliances, setAppliances] = useState<ApplianceRow[]>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [data, session, zoneData, staffData] = await Promise.all([
        fieldFetch<Detail>(`/api/field/properties/${params.id}`),
        fieldFetch<{ isOps: boolean }>("/api/field/session"),
        fieldFetch<{ zones: { id: string; name: string }[] }>("/api/field/zones"),
        fieldFetch<{ staff: { user_id: string; display_name: string | null; role: string }[] }>("/api/field/staff"),
      ]);
      setDetail(data);
      setIsOps(session.isOps);
      setZones(zoneData.zones ?? []);
      setStaff(staffData.staff ?? []);
      setAmenities(amenitiesState(data.property.amenities));
      setAppliances(appliancesState(data.property.appliances));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load property.");
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const extraAmenityKeys = useMemo(
    () => Object.keys(amenities).filter((key) => !(AMENITY_OPTIONS as readonly string[]).includes(key)),
    [amenities],
  );

  async function saveMaster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || !isOps) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await fieldFetch(`/api/field/properties/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ops_mode: String(form.get("ops_mode") || "") || null,
          vacant_since: String(form.get("vacant_since") || "") || null,
          target_rent: String(form.get("target_rent") || "") || null,
          visit_cadence_months: form.get("visit_cadence_months")
            ? Number(form.get("visit_cadence_months"))
            : null,
          next_visit_due: String(form.get("next_visit_due") || "") || null,
          amenities,
          appliances,
          owner_preferences: String(form.get("owner_preferences") || "") || null,
          zone_id: String(form.get("zone_id") || "") || null,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save property.");
    } finally {
      setSaving(false);
    }
  }

  async function assignPm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await fieldFetch(`/api/field/properties/${params.id}/assign`, {
        method: "POST",
        body: JSON.stringify({ pm_user_id: String(form.get("pm_user_id") || "") }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign PM.");
    }
  }

  async function updateKeys(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await fieldFetch(`/api/field/properties/${params.id}/keys`, {
        method: "POST",
        body: JSON.stringify({
          holder_type: String(form.get("holder_type") || "office") as KeyHolderType,
          holder_name: String(form.get("holder_name") || "") || null,
          copies_count: Number(form.get("copies_count") || 1),
          note: String(form.get("note") || "") || null,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update keys.");
    }
  }

  async function stageAction(stage_key: string, action: "start" | "complete" | "skip") {
    try {
      await fieldFetch(`/api/field/properties/${params.id}/stages`, {
        method: "POST",
        body: JSON.stringify({ stage_key, action }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update stage.");
    }
  }

  const property = detail?.property;
  const stageMap = new Map((detail?.stages ?? []).map((stage) => [stage.stage_key, stage]));

  return (
    <FieldShell title="Property master" subtitle={property?.full_address ?? "Capture once, reuse everywhere"}>
      <Link href="/field/properties" className="text-sm text-slate-600">← Properties</Link>
      {error ? <div className="mt-3"><Banner>{error}</Banner></div> : null}
      {property && detail ? (
        <div className="mt-3 space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold">{detail.owner?.name ?? "Owner"} · {property.full_address}</h2>
            <p className="text-sm text-slate-600 mt-1">
              {[property.area, property.city, property.property_bhk ? `${property.property_bhk} BHK` : null, property.property_sqft ? `${property.property_sqft} sqft` : null, property.property_furnishing]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="mt-2">
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${property.property_status === "Vacant" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
                {property.property_status ?? "Occupancy unset"}
              </span>
              <span className="ml-2 text-xs text-slate-500">{property.ops_mode ?? "mode not set"}</span>
            </p>
            {property.days_vacant != null ? (
              <p className="text-sm text-amber-700 mt-2">{property.days_vacant} days vacant</p>
            ) : null}
            <p className="text-xs text-slate-500 mt-1">
              Zone: {detail.zone?.name ?? "Unassigned"} · PM: {property.primary_pm_name ?? "Unassigned"} · Rent ₹
              {property.display_rent ?? "—"}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Occupancy (`property_status`) stays as recorded. Changing ops mode does not rewrite Occupied/Vacant.
            </p>
            {isOps && property.customer_id ? (
              <Link href={`/dashboard/customers/${property.customer_id}`} className="inline-block mt-2 text-sm font-semibold text-[#0f172a]">
                Open owner in Admin Portal
              </Link>
            ) : null}
          </section>

          {property.needs_mode && isOps ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
              <p className="font-semibold text-amber-950">Vacant — pick mode</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void fieldFetch(`/api/field/properties/${params.id}`, { method: "PATCH", body: JSON.stringify({ ops_mode: "active_letting" }) }).then(load)} className="flex-1 rounded-lg bg-[#0f172a] text-white py-2 text-sm font-semibold">
                  Active Letting
                </button>
                <button type="button" onClick={() => void fieldFetch(`/api/field/properties/${params.id}`, { method: "PATCH", body: JSON.stringify({ ops_mode: "care_only_vacant" }) }).then(load)} className="flex-1 rounded-lg bg-[#e18f0a] text-[#0f172a] py-2 text-sm font-semibold">
                  Care-Only Vacant
                </button>
              </div>
            </div>
          ) : null}

          {isOps ? (
            <form onSubmit={(event) => void saveMaster(event)} className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
              <label className="block text-sm">Ops mode
                <select name="ops_mode" defaultValue={property.ops_mode ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  <option value="">Not set</option>
                  {OPS_MODES.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
                </select>
              </label>
              <label className="block text-sm">Vacant since
                <input name="vacant_since" type="date" defaultValue={property.vacant_since ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="block text-sm">Target rent
                <input name="target_rent" type="number" defaultValue={property.target_rent ?? property.rental_value ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="block text-sm">Visit cadence (months)
                <select name="visit_cadence_months" defaultValue={property.visit_cadence_months ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  <option value="">Auto from ops mode</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </select>
              </label>
              <label className="block text-sm">Next visit due
                <input name="next_visit_due" type="date" defaultValue={property.next_visit_due ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
              </label>
              <label className="block text-sm">Zone
                <select name="zone_id" defaultValue={property.zone_id ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  <option value="">No zone</option>
                  {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
                </select>
              </label>
              <div>
                <p className="text-sm font-medium mb-2">Amenities</p>
                <div className="flex flex-wrap gap-2">
                  {[...AMENITY_OPTIONS, ...extraAmenityKeys].map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setAmenities((prev) => ({ ...prev, [option]: !prev[option] }))}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${amenities[option] ? "bg-[#0f172a] text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Appliances</p>
                {appliances.map((row, index) => (
                  <div key={index} className="grid grid-cols-3 gap-2">
                    <input value={row.name} onChange={(e) => setAppliances((prev) => prev.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} placeholder="Name" className="rounded-xl border border-slate-300 px-2 py-2 text-sm" />
                    <input type="number" value={row.qty} onChange={(e) => setAppliances((prev) => prev.map((item, i) => i === index ? { ...item, qty: Number(e.target.value) } : item))} className="rounded-xl border border-slate-300 px-2 py-2 text-sm" />
                    <input value={row.notes} onChange={(e) => setAppliances((prev) => prev.map((item, i) => i === index ? { ...item, notes: e.target.value } : item))} placeholder="Notes" className="rounded-xl border border-slate-300 px-2 py-2 text-sm" />
                  </div>
                ))}
                <button type="button" onClick={() => setAppliances((prev) => [...prev, { name: "", qty: 1, notes: "" }])} className="text-sm font-semibold">
                  Add appliance
                </button>
              </div>
              <label className="block text-sm">Owner preferences
                <textarea name="owner_preferences" defaultValue={property.owner_preferences ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" rows={3} />
              </label>
              <button type="submit" disabled={saving} className="w-full rounded-xl bg-[#0f172a] text-white py-3 font-semibold">
                {saving ? "Saving…" : "Save property master"}
              </button>
            </form>
          ) : (
            <section className="rounded-2xl bg-white border border-slate-200 p-4 text-sm text-slate-600">
              Ops mode, rent, amenities, and visit dates are edited by ops. You can still update keys below.
            </section>
          )}

          {isOps ? (
            <form onSubmit={(event) => void assignPm(event)} className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
              <h2 className="font-semibold">Primary PM</h2>
              <select name="pm_user_id" defaultValue={property.primary_pm_id ?? ""} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                <option value="">Choose PM</option>
                {staff.map((member) => (
                  <option key={member.user_id} value={member.user_id}>{member.display_name ?? "Staff"} · {member.role}</option>
                ))}
              </select>
              <button type="submit" className="w-full rounded-xl bg-[#e18f0a] text-[#0f172a] py-2 font-semibold">Assign primary PM</button>
              <ul className="text-xs text-slate-600 space-y-1">
                {detail.assignments.map((assignment) => (
                  <li key={assignment.id}>
                    {assignment.pm_name} · {assignment.is_primary ? "primary" : "cover"} · {formatWhen(assignment.starts_at)}
                    {assignment.ends_at ? ` → ${formatWhen(assignment.ends_at)}` : " · active"}
                  </li>
                ))}
              </ul>
            </form>
          ) : null}

          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold mb-2">Lifecycle stages</h2>
            <ul className="space-y-2 text-sm">
              {STAGE_KEYS.map((stageKey) => {
                const stage = stageMap.get(stageKey);
                return (
                  <li key={stageKey} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2">
                    <span>{STAGE_LABELS[stageKey]} · {stage?.status ?? "pending"} · {stage ? `${stage.done}/${stage.total}` : "0/0"}</span>
                    {isOps ? (
                      <span className="flex gap-1">
                        <button type="button" onClick={() => void stageAction(stageKey, "start")} className="rounded border px-2 py-0.5 text-xs">Start</button>
                        <button type="button" onClick={() => void stageAction(stageKey, "complete")} className="rounded border px-2 py-0.5 text-xs">Complete</button>
                        <button type="button" onClick={() => void stageAction(stageKey, "skip")} className="rounded border px-2 py-0.5 text-xs">Skip</button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <form onSubmit={(event) => void updateKeys(event)} className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
            <h2 className="font-semibold">Key custody</h2>
            <p className="text-sm text-slate-600">
              Current: {detail.keys ? `${detail.keys.holder_type}${detail.keys.holder_name ? ` (${detail.keys.holder_name})` : ""} · ${detail.keys.copies_count} copies` : "Not recorded"}
            </p>
            <select name="holder_type" defaultValue={detail.keys?.holder_type ?? "office"} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
              {KEY_HOLDER_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <input name="holder_name" defaultValue={detail.keys?.holder_name ?? ""} placeholder="Holder name" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <input name="copies_count" type="number" min={1} defaultValue={detail.keys?.copies_count ?? 1} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <input name="note" placeholder="Handover note" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <button type="submit" className="w-full rounded-xl border border-slate-300 py-2 font-semibold">Update keys</button>
            <ul className="text-xs text-slate-600 space-y-1">
              {detail.keyEvents.map((event) => (
                <li key={event.id}>
                  {formatWhen(event.moved_at)} · {event.from_holder ?? "—"} → {event.to_holder ?? "—"}
                  {event.note ? ` · ${event.note}` : ""}
                </li>
              ))}
            </ul>
          </form>
        </div>
      ) : null}
    </FieldShell>
  );
}
