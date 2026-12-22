"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, { Banner } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { KEY_HOLDER_TYPES, OPS_MODES, type KeyHolderType, type OpsMode } from "@/lib/field/constants";

type Detail = {
  property: {
    id: string;
    full_address: string | null;
    city: string | null;
    area: string | null;
    property_bhk: string | null;
    property_sqft: number | null;
    property_furnishing: string | null;
    ops_mode: OpsMode | null;
    vacant_since: string | null;
    days_vacant: number | null;
    target_rent: number | null;
    visit_cadence_months: number | null;
    next_visit_due: string | null;
    amenities: unknown;
    appliances: unknown;
    owner_preferences: string | null;
    zone_id: string | null;
    primary_pm_id: string | null;
  };
  keys: { holder_type: string; holder_name: string | null; copies_count: number } | null;
  keyEvents: { id: string; from_holder: string | null; to_holder: string | null; moved_at: string; note: string | null }[];
  stages: { id: string; stage_key: string; status: string; done: number; total: number }[];
  assignments: { id: string; pm_user_id: string; is_primary: boolean; starts_at: string; ends_at: string | null; reason: string | null }[];
  zone: { id: string; name: string } | null;
};

export default function FieldPropertyDetailPage() {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [zones, setZones] = useState<{ id: string; name: string }[]>([]);
  const [staff, setStaff] = useState<{ user_id: string; display_name: string | null; role: string }[]>([]);
  const [isOps, setIsOps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load property.");
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveMaster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      let amenities: unknown = {};
      let appliances: unknown = [];
      try {
        amenities = JSON.parse(String(form.get("amenities") || "{}"));
      } catch {
        throw new Error("Amenities must be valid JSON.");
      }
      try {
        appliances = JSON.parse(String(form.get("appliances") || "[]"));
      } catch {
        throw new Error("Appliances must be valid JSON.");
      }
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

  const property = detail?.property;

  return (
    <FieldShell title="Property master" subtitle={property?.full_address ?? "Capture once, reuse everywhere"}>
      <Link href="/field/properties" className="text-sm text-slate-600">← Properties</Link>
      {error ? <div className="mt-3"><Banner>{error}</Banner></div> : null}
      {property ? (
        <div className="mt-3 space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold">{property.full_address}</h2>
            <p className="text-sm text-slate-600 mt-1">
              {[property.area, property.city, property.property_bhk ? `${property.property_bhk} BHK` : null, property.property_sqft ? `${property.property_sqft} sqft` : null, property.property_furnishing]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {property.days_vacant != null ? (
              <p className="text-sm text-amber-700 mt-2">{property.days_vacant} days vacant</p>
            ) : null}
            <p className="text-xs text-slate-500 mt-1">Zone: {detail.zone?.name ?? "Unassigned"}</p>
          </section>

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
              <input name="target_rent" type="number" defaultValue={property.target_rent ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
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
            {isOps ? (
              <label className="block text-sm">Zone
                <select name="zone_id" defaultValue={property.zone_id ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  <option value="">No zone</option>
                  {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
                </select>
              </label>
            ) : (
              <input type="hidden" name="zone_id" value={property.zone_id ?? ""} />
            )}
            <label className="block text-sm">Amenities JSON
              <textarea name="amenities" defaultValue={JSON.stringify(property.amenities ?? {}, null, 2)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs" rows={4} />
            </label>
            <label className="block text-sm">Appliances JSON
              <textarea name="appliances" defaultValue={JSON.stringify(property.appliances ?? [], null, 2)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs" rows={4} />
            </label>
            <label className="block text-sm">Owner preferences
              <textarea name="owner_preferences" defaultValue={property.owner_preferences ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" rows={3} />
            </label>
            <button type="submit" disabled={saving} className="w-full rounded-xl bg-[#0f172a] text-white py-3 font-semibold">
              {saving ? "Saving…" : "Save property master"}
            </button>
          </form>

          {isOps ? (
            <form onSubmit={(event) => void assignPm(event)} className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
              <h2 className="font-semibold">Primary PM</h2>
              <select name="pm_user_id" defaultValue={property.primary_pm_id ?? ""} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                <option value="">Choose PM</option>
                {staff.map((member) => (
                  <option key={member.user_id} value={member.user_id}>{member.display_name ?? member.user_id} · {member.role}</option>
                ))}
              </select>
              <button type="submit" className="w-full rounded-xl bg-[#e18f0a] text-[#0f172a] py-2 font-semibold">Assign primary PM</button>
              <ul className="text-xs text-slate-600 space-y-1">
                {detail.assignments.map((assignment) => (
                  <li key={assignment.id}>
                    {assignment.pm_user_id} · {assignment.is_primary ? "primary" : "cover"} · {formatWhen(assignment.starts_at)}
                    {assignment.ends_at ? ` → ${formatWhen(assignment.ends_at)}` : " · active"}
                  </li>
                ))}
              </ul>
            </form>
          ) : null}

          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold mb-2">Lifecycle stages</h2>
            {detail.stages.length === 0 ? (
              <p className="text-sm text-slate-600">No stage checklist has been started yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {detail.stages.map((stage) => (
                  <li key={stage.id} className="flex justify-between">
                    <span>{stage.stage_key} · {stage.status}</span>
                    <span>{stage.done}/{stage.total}</span>
                  </li>
                ))}
              </ul>
            )}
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
