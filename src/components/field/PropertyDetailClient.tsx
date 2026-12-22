"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, { ErrorBanner, SavedHint, Spinner } from "@/components/field/FieldShell";
import { fieldButton, fieldControl, fieldPill } from "@/components/field/field-classes";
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
import PropertyIdentity from "@/components/field/PropertyIdentity";
import ZoneSuggestionChip from "@/components/zones/ZoneSuggestionChip";
import { occupancyBadge, propertyHeadline } from "@/lib/field/property-label";
import { whatsappHref } from "@/lib/field/owners";
import type { TenantContact } from "@/lib/field/tenants";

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
  tenant?: TenantContact | null;
  needsTenant?: boolean;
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

export default function PropertyDetailClient({
  initial,
}: {
  initial?: {
    detail: Detail;
    isOps: boolean;
    zones: { id: string; name: string; localities?: string[] }[];
    staff: { user_id: string; display_name: string | null; role: string }[];
  };
}) {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(initial?.detail ?? null);
  const [zones, setZones] = useState<{ id: string; name: string; localities?: string[] }[]>(initial?.zones ?? []);
  const [zoneId, setZoneId] = useState(initial?.detail.property.zone_id ?? "");
  const [staff, setStaff] = useState<{ user_id: string; display_name: string | null; role: string }[]>(initial?.staff ?? []);
  const [isOps, setIsOps] = useState(initial?.isOps ?? false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [amenities, setAmenities] = useState<Record<string, boolean>>(
    initial ? amenitiesState(initial.detail.property.amenities) : {},
  );
  const [appliances, setAppliances] = useState<ApplianceRow[]>(
    initial ? appliancesState(initial.detail.property.appliances) : [],
  );
  const [tenantForm, setTenantForm] = useState({
    full_name: initial?.detail.tenant?.full_name ?? "",
    phone: initial?.detail.tenant?.phone ?? "",
    whatsapp: initial?.detail.tenant?.whatsapp ?? "",
    email: initial?.detail.tenant?.email ?? "",
    start_date: initial?.detail.tenant?.start_date ?? "",
    end_date: initial?.detail.tenant?.end_date ?? "",
    rent_amount: initial?.detail.tenant?.rent_amount != null ? String(initial.detail.tenant.rent_amount) : "",
  });

  const flash = useCallback((key: string) => {
    setSavedFlash(key);
    window.setTimeout(() => setSavedFlash((current) => (current === key ? null : current)), 1600);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [data, session, zoneData, staffData] = await Promise.all([
        fieldFetch<Detail>(`/api/field/properties/${params.id}`),
        fieldFetch<{ isOps: boolean }>("/api/field/session"),
        fieldFetch<{ zones: { id: string; name: string; localities?: string[] }[] }>("/api/field/zones"),
        fieldFetch<{ staff: { user_id: string; display_name: string | null; role: string }[] }>("/api/field/staff"),
      ]);
      setDetail(data);
      setZoneId(data.property.zone_id ?? "");
      setIsOps(session.isOps);
      setZones(zoneData.zones ?? []);
      setStaff(staffData.staff ?? []);
      setAmenities(amenitiesState(data.property.amenities));
      setAppliances(appliancesState(data.property.appliances));
      setTenantForm({
        full_name: data.tenant?.full_name ?? "",
        phone: data.tenant?.phone ?? "",
        whatsapp: data.tenant?.whatsapp ?? "",
        email: data.tenant?.email ?? "",
        start_date: data.tenant?.start_date ?? "",
        end_date: data.tenant?.end_date ?? "",
        rent_amount: data.tenant?.rent_amount != null ? String(data.tenant.rent_amount) : "",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load property.");
    }
  }, [params.id]);

  useEffect(() => {
    if (initial) return;
    void load();
  }, [initial, load]);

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
          zone_id: zoneId || null,
        }),
      });
      flash("master");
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
    setSaving(true);
    try {
      await fieldFetch(`/api/field/properties/${params.id}/assign`, {
        method: "POST",
        body: JSON.stringify({ pm_user_id: String(form.get("pm_user_id") || "") }),
      });
      flash("pm");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign PM.");
    } finally {
      setSaving(false);
    }
  }

  async function updateKeys(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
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
      flash("keys");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update keys.");
    } finally {
      setSaving(false);
    }
  }

  async function stageAction(stage_key: string, action: "start" | "complete" | "skip") {
    try {
      await fieldFetch(`/api/field/properties/${params.id}/stages`, {
        method: "POST",
        body: JSON.stringify({ stage_key, action }),
      });
      flash(stage_key);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update stage.");
    }
  }

  async function pickMode(ops_mode: "active_letting" | "care_only_vacant") {
    try {
      await fieldFetch(`/api/field/properties/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ops_mode }),
      });
      flash("mode");
      setDetail((current) =>
        current
          ? { ...current, property: { ...current.property, ops_mode, needs_mode: false } }
          : current,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set ops mode.");
    }
  }

  const property = detail?.property;
  const stageMap = new Map((detail?.stages ?? []).map((stage) => [stage.stage_key, stage]));
  const headerProperty = property
    ? { ...property, owner_name: detail?.owner?.name, tenant_name: detail?.tenant?.full_name ?? null }
    : null;

  return (
    <FieldShell
      title="Property master"
      subtitle={headerProperty ? propertyHeadline(headerProperty) : "Capture once, reuse everywhere"}
    >
      <Link href="/field/properties" className="inline-flex min-h-[44px] items-center justify-center text-center text-sm leading-tight text-slate-600">← Properties</Link>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      {!detail ? <p className="mt-3 text-sm text-slate-600">Loading property…</p> : null}
      {property && detail && headerProperty ? (
        <div className="mt-3 space-y-4">
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
            <PropertyIdentity property={headerProperty} showOccupancy={false} />
            <p className="mt-1 break-words text-sm text-slate-600">
              {[property.property_bhk ? `${property.property_bhk} BHK` : null, property.property_sqft ? `${property.property_sqft} sqft` : null, property.property_furnishing]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="mt-2">
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${occupancyBadge(property).startsWith("Vacant") ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
                {occupancyBadge(property)}
              </span>
              <span className="ml-2 text-xs text-slate-500">{property.ops_mode ?? "mode not set"}</span>
            </p>
            {property.days_vacant != null ? (
              <p className="mt-2 text-sm text-amber-700">{property.days_vacant} days vacant</p>
            ) : null}
            <p className="mt-1 break-words text-xs text-slate-500">
              Zone: {detail.zone?.name ?? "Unassigned"} · PM: {property.primary_pm_name ?? "Unassigned"} · Rent ₹
              {property.display_rent ?? "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Occupancy stays as recorded. Changing ops mode does not rewrite Occupied/Vacant.
            </p>
            {isOps && property.customer_id ? (
              <Link href={`/dashboard/customers/${property.customer_id}`} className="mt-2 inline-flex min-h-[44px] items-center justify-center text-center text-sm font-semibold leading-tight text-[#0f172a]">
                Open owner in Admin Portal
              </Link>
            ) : null}
          </section>

          <section id="tenant" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Current Tenant / Occupant</h2>
              <SavedHint show={savedFlash === "tenant"} />
            </div>
            {detail.tenant ? (
              <div className="text-sm">
                <p className="break-words font-semibold">{detail.tenant.full_name}</p>
                {detail.tenant.end_date ? <p className="text-xs text-slate-500">Lease ends {detail.tenant.end_date}</p> : null}
                <div className="mt-1 flex flex-wrap gap-3">
                  {detail.tenant.phone ? <a className="inline-flex min-h-[44px] items-center justify-center text-center font-semibold leading-tight text-[#e18f0a]" href={`tel:${detail.tenant.phone}`}>Call</a> : null}
                  {whatsappHref(detail.tenant.whatsapp || detail.tenant.phone) ? (
                    <a className="inline-flex min-h-[44px] items-center justify-center text-center font-semibold leading-tight text-[#e18f0a]" href={whatsappHref(detail.tenant.whatsapp || detail.tenant.phone) ?? "#"} target="_blank" rel="noreferrer">WhatsApp</a>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600">No tenant contact recorded yet.</p>
            )}
            {isOps ? (
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  setSaving(true);
                  void fieldFetch(`/api/field/properties/${params.id}/tenant`, {
                    method: "POST",
                    body: JSON.stringify({
                      ...tenantForm,
                      rent_amount: tenantForm.rent_amount || null,
                    }),
                  })
                    .then(() => {
                      flash("tenant");
                      return load();
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save tenant."))
                    .finally(() => setSaving(false));
                }}
              >
                <input value={tenantForm.full_name} onChange={(e) => setTenantForm((prev) => ({ ...prev, full_name: e.target.value }))} required placeholder="Tenant name" className={fieldControl} />
                <input value={tenantForm.phone} onChange={(e) => setTenantForm((prev) => ({ ...prev, phone: e.target.value }))} placeholder="Phone" className={fieldControl} />
                <input value={tenantForm.whatsapp} onChange={(e) => setTenantForm((prev) => ({ ...prev, whatsapp: e.target.value }))} placeholder="WhatsApp" className={fieldControl} />
                <input value={tenantForm.email} onChange={(e) => setTenantForm((prev) => ({ ...prev, email: e.target.value }))} placeholder="Email" className={fieldControl} />
                <input type="date" value={tenantForm.start_date} onChange={(e) => setTenantForm((prev) => ({ ...prev, start_date: e.target.value }))} className={fieldControl} />
                <input type="date" value={tenantForm.end_date} onChange={(e) => setTenantForm((prev) => ({ ...prev, end_date: e.target.value }))} className={fieldControl} />
                <input type="number" value={tenantForm.rent_amount} onChange={(e) => setTenantForm((prev) => ({ ...prev, rent_amount: e.target.value }))} placeholder="Rent amount" className={fieldControl} />
                <button type="submit" disabled={saving} className={`${fieldButton} w-full bg-[#0f172a] text-white`}>
                  {saving ? <Spinner label="Saving…" /> : detail.tenant ? "Update tenant" : "Add tenant"}
                </button>
              </form>
            ) : null}
          </section>

          {property.needs_mode && isOps ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-amber-950">Vacant — pick mode</p>
                <SavedHint show={savedFlash === "mode"} />
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void pickMode("active_letting")} className={`${fieldButton} flex-1 bg-[#0f172a] text-sm text-white`}>
                  Active Letting
                </button>
                <button type="button" onClick={() => void pickMode("care_only_vacant")} className={`${fieldButton} flex-1 bg-[#e18f0a] text-sm text-[#0f172a]`}>
                  Care-Only Vacant
                </button>
              </div>
            </div>
          ) : null}

          {isOps ? (
            <form onSubmit={(event) => void saveMaster(event)} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Property master</h2>
                <SavedHint show={savedFlash === "master"} />
              </div>
              <label className="block text-sm">Ops mode
                <select name="ops_mode" defaultValue={property.ops_mode ?? ""} className={`mt-1 ${fieldControl}`}>
                  <option value="">Not set</option>
                  {OPS_MODES.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
                </select>
              </label>
              <label className="block text-sm">Vacant since
                <input name="vacant_since" type="date" defaultValue={property.vacant_since ?? ""} className={`mt-1 ${fieldControl}`} />
              </label>
              <label className="block text-sm">Target rent
                <input name="target_rent" type="number" defaultValue={property.target_rent ?? property.rental_value ?? ""} className={`mt-1 ${fieldControl}`} />
              </label>
              <label className="block text-sm">Visit cadence (months)
                <select name="visit_cadence_months" defaultValue={property.visit_cadence_months ?? ""} className={`mt-1 ${fieldControl}`}>
                  <option value="">Auto from ops mode</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                </select>
              </label>
              <label className="block text-sm">Next visit due
                <input name="next_visit_due" type="date" defaultValue={property.next_visit_due ?? ""} className={`mt-1 ${fieldControl}`} />
              </label>
              <label className="block text-sm">Zone
                <select
                  name="zone_id"
                  value={zoneId}
                  onChange={(event) => setZoneId(event.target.value)}
                  className={`mt-1 ${fieldControl}`}
                >
                  <option value="">No zone</option>
                  {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
                </select>
              </label>
              <ZoneSuggestionChip
                area={property.area}
                city={property.city}
                fullAddress={property.full_address}
                zones={zones}
                currentZoneId={zoneId || null}
                onApply={(suggestion) => {
                  if (suggestion.zoneId) {
                    setZoneId(suggestion.zoneId);
                    return;
                  }
                  if (suggestion.isNewStarterZone) {
                    void fieldFetch<{ createdZones: Array<{ id: string; name: string }> }>(
                      "/api/zones/recommendations/apply",
                      {
                        method: "POST",
                        body: JSON.stringify({
                          seedStarterZones: true,
                          assignments: [{ propertyId: property.id, starterZoneName: suggestion.zoneName }],
                        }),
                      },
                    )
                      .then(async () => {
                        const zoneData = await fieldFetch<{ zones: { id: string; name: string; localities?: string[] }[] }>(
                          "/api/field/zones",
                        );
                        setZones(zoneData.zones ?? []);
                        const created = (zoneData.zones ?? []).find((zone) => zone.name === suggestion.zoneName);
                        if (created) setZoneId(created.id);
                        await load();
                      })
                      .catch((err: unknown) => {
                        setError(err instanceof Error ? err.message : "Could not apply suggested zone.");
                      });
                  }
                }}
              />
              <div>
                <p className="mb-2 text-sm font-medium">Amenities</p>
                <div className="flex flex-wrap gap-2">
                  {[...AMENITY_OPTIONS, ...extraAmenityKeys].map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setAmenities((prev) => ({ ...prev, [option]: !prev[option] }))}
                      className={`${fieldPill} ${amenities[option] ? "bg-[#0f172a] text-white" : "bg-slate-100 text-slate-700"}`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Appliances</p>
                {appliances.map((row, index) => (
                  <div key={index} className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
                    <input value={row.name} onChange={(e) => setAppliances((prev) => prev.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} placeholder="Name" className={fieldControl} />
                    <input type="number" value={row.qty} onChange={(e) => setAppliances((prev) => prev.map((item, i) => i === index ? { ...item, qty: Number(e.target.value) } : item))} className={fieldControl} />
                    <input value={row.notes} onChange={(e) => setAppliances((prev) => prev.map((item, i) => i === index ? { ...item, notes: e.target.value } : item))} placeholder="Notes" className={fieldControl} />
                  </div>
                ))}
                <button type="button" onClick={() => setAppliances((prev) => [...prev, { name: "", qty: 1, notes: "" }])} className={`${fieldButton} text-sm`}>
                  Add appliance
                </button>
              </div>
              <label className="block text-sm">Owner preferences
                <textarea name="owner_preferences" defaultValue={property.owner_preferences ?? ""} className={`mt-1 ${fieldControl}`} rows={3} />
              </label>
              <button type="submit" disabled={saving} className={`${fieldButton} w-full bg-[#0f172a] text-white`}>
                {saving ? <Spinner label="Saving…" /> : "Save property master"}
              </button>
            </form>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              Ops mode, rent, amenities, and visit dates are edited by ops. You can still update keys below.
            </section>
          )}

          {isOps ? (
            <form onSubmit={(event) => void assignPm(event)} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Primary PM</h2>
                <SavedHint show={savedFlash === "pm"} />
              </div>
              <select name="pm_user_id" defaultValue={property.primary_pm_id ?? ""} className={fieldControl}>
                <option value="">Choose PM</option>
                {staff.map((member) => (
                  <option key={member.user_id} value={member.user_id}>{member.display_name ?? "Staff"} · {member.role}</option>
                ))}
              </select>
              <button type="submit" disabled={saving} className={`${fieldButton} w-full bg-[#e18f0a] text-[#0f172a]`}>Assign primary PM</button>
              <ul className="space-y-1 break-words text-xs text-slate-600">
                {detail.assignments.map((assignment) => (
                  <li key={assignment.id}>
                    {assignment.pm_name} · {assignment.is_primary ? "primary" : "cover"} · {formatWhen(assignment.starts_at)}
                    {assignment.ends_at ? ` → ${formatWhen(assignment.ends_at)}` : " · active"}
                  </li>
                ))}
              </ul>
            </form>
          ) : null}

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Lifecycle stages</h2>
            <ul className="space-y-2 text-sm">
              {STAGE_KEYS.map((stageKey) => {
                const stage = stageMap.get(stageKey);
                return (
                  <li key={stageKey} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2">
                    <span className="min-w-0 break-words">{STAGE_LABELS[stageKey]} · {stage?.status ?? "pending"} · {stage ? `${stage.done}/${stage.total}` : "0/0"}</span>
                    {isOps ? (
                      <span className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => void stageAction(stageKey, "start")} className={`${fieldPill} border`}>Start</button>
                        <button type="button" onClick={() => void stageAction(stageKey, "complete")} className={`${fieldPill} border`}>Complete</button>
                        <button type="button" onClick={() => void stageAction(stageKey, "skip")} className={`${fieldPill} border`}>Skip</button>
                        <SavedHint show={savedFlash === stageKey} />
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <form onSubmit={(event) => void updateKeys(event)} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Key custody</h2>
              <SavedHint show={savedFlash === "keys"} />
            </div>
            <p className="break-words text-sm text-slate-600">
              Current: {detail.keys ? `${detail.keys.holder_type}${detail.keys.holder_name ? ` (${detail.keys.holder_name})` : ""} · ${detail.keys.copies_count} copies` : "Not recorded"}
            </p>
            <select name="holder_type" defaultValue={detail.keys?.holder_type ?? "office"} className={fieldControl}>
              {KEY_HOLDER_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <input name="holder_name" defaultValue={detail.keys?.holder_name ?? ""} placeholder="Holder name" className={fieldControl} />
            <input name="copies_count" type="number" min={1} defaultValue={detail.keys?.copies_count ?? 1} className={fieldControl} />
            <input name="note" placeholder="Handover note" className={fieldControl} />
            <button type="submit" disabled={saving} className={`${fieldButton} w-full border border-slate-300`}>Update keys</button>
            <ul className="space-y-1 break-words text-xs text-slate-600">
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
