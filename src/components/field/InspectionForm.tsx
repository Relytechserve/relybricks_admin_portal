"use client";

import { useMemo, useState } from "react";
import { fieldButton, fieldControl, fieldPill } from "@/components/field/field-classes";
import {
  ESCALATION_FLAGS,
  INSPECTION_SECTIONS,
  TENANT_ISSUE_TOGGLES,
  deriveRoomStatus,
  inspectionProgress,
  markRoomAllOk,
  sectionStatusLabel,
  type CheckOutcome,
  type InspectionData,
  type RoomSection,
} from "@/lib/field/inspection-schema";

type PreviousVisit = {
  completed_at: string | null;
  owner_summary: string | null;
  overall_condition?: string | null;
  inspection_data?: { issue_register?: { issue: string; status: string }[] } | null;
};

function StatusPill({ label }: { label: string }) {
  const tone =
    label === "All OK"
      ? "bg-emerald-100 text-emerald-900"
      : label === "N/A"
        ? "bg-slate-100 text-slate-700"
        : label === "Not checked"
          ? "bg-slate-100 text-slate-600"
          : "bg-amber-100 text-amber-900";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>;
}

function OutcomePills({
  value,
  disabled,
  onChange,
}: {
  value: CheckOutcome;
  disabled: boolean;
  onChange: (outcome: CheckOutcome) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {(["ok", "issue", "na"] as const).map((outcome) => (
        <button
          key={outcome}
          type="button"
          disabled={disabled}
          onClick={() => onChange(outcome)}
          className={`${fieldPill} ${value === outcome ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}
        >
          {outcome === "ok" ? "OK" : outcome === "issue" ? "Issue" : "N/A"}
        </button>
      ))}
    </div>
  );
}

function RoomCard({
  section,
  disabled,
  note,
  onChange,
}: {
  section: RoomSection;
  disabled: boolean;
  note?: string;
  onChange: (next: RoomSection) => void;
}) {
  const [open, setOpen] = useState(false);
  const status = sectionStatusLabel(section);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex min-w-0 items-start gap-2">
        <button type="button" onClick={() => setOpen((value) => !value)} className="inline-flex min-h-[44px] min-w-0 flex-1 flex-col items-start justify-center text-left leading-tight">
          <span className="block break-words font-semibold">{section.label}</span>
          <span className="mt-1 inline-flex">
            <StatusPill label={status} />
          </span>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(markRoomAllOk(section))}
          className={`${fieldButton} shrink-0 bg-emerald-600 px-3 text-xs text-white`}
        >
          All OK
        </button>
      </div>
      {note ? <p className="mt-2 text-xs text-amber-800">{note}</p> : null}
      {open ? (
        <div className="mt-3 space-y-3">
          {section.key === "entrance" ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="inline-flex min-h-[44px] items-center gap-2 text-sm leading-tight">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  disabled={disabled}
                  checked={section.keys_available === true}
                  onChange={(event) => onChange({ ...section, keys_available: event.target.checked })}
                />
                Keys available
              </label>
              <input
                type="number"
                min={0}
                disabled={disabled}
                value={section.keys_count ?? ""}
                onChange={(event) =>
                  onChange({ ...section, keys_count: event.target.value === "" ? null : Number(event.target.value) })
                }
                placeholder="Keys count"
                className={fieldControl}
              />
            </div>
          ) : null}
          {section.items.map((item, index) => (
            <div key={item.key} className="rounded-xl border border-slate-100 p-3">
              <p className="text-sm font-medium">{item.label}</p>
              <OutcomePills
                value={item.outcome}
                disabled={disabled}
                onChange={(outcome) => {
                  const items = section.items.map((row, i) => (i === index ? { ...row, outcome } : row));
                  onChange({ ...section, items, status: deriveRoomStatus({ ...section, items, status: "not_checked" }) });
                }}
              />
              <input
                value={item.note}
                disabled={disabled}
                onChange={(event) => {
                  const items = section.items.map((row, i) => (i === index ? { ...row, note: event.target.value } : row));
                  onChange({ ...section, items });
                }}
                placeholder="Note"
                className={`mt-2 ${fieldControl}`}
              />
            </div>
          ))}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...section, status: "na", items: section.items.map((item) => ({ ...item, outcome: "na" })) })}
            className={`${fieldPill} bg-slate-100`}
          >
            Mark N/A
          </button>
        </div>
      ) : null}
    </section>
  );
}

export default function InspectionForm({
  value,
  disabled,
  previousVisits,
  saving,
  onChange,
  onSave,
}: {
  value: InspectionData;
  disabled: boolean;
  previousVisits: PreviousVisit[];
  saving: boolean;
  onChange: (next: InspectionData) => void;
  onSave: () => void;
}) {
  const progress = useMemo(() => inspectionProgress(value), [value]);
  const previous = previousVisits[0];
  const openIssues =
    previous?.inspection_data?.issue_register?.filter((row) => row.status !== "closed").map((row) => row.issue) ?? [];

  function setRoom(key: string, next: RoomSection) {
    onChange({ ...value, rooms: { ...value.rooms, [key]: next } });
  }

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Property inspection</h2>
          <span className="text-xs font-semibold text-slate-600">
            {progress.done}/{progress.total} · {progress.percent}%
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-[#e18f0a]" style={{ width: `${progress.percent}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-500">{INSPECTION_SECTIONS.length} checklist sections from the property inspection form.</p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Pre-Visit Review</h3>
        {previous ? (
          <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
            <p className="font-medium">Previous visit {previous.completed_at ? new Date(previous.completed_at).toLocaleDateString("en-GB") : ""}</p>
            <p className="mt-1 break-words">{previous.owner_summary || "No owner summary recorded."}</p>
            {previous.overall_condition ? <p className="mt-1">Condition: {previous.overall_condition}</p> : null}
            {openIssues.length > 0 ? <p className="mt-1 text-amber-800">Open issues: {openIssues.join(", ")}</p> : null}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No previous visit on this property yet.</p>
        )}
        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm leading-tight">
          <input type="checkbox" className="h-5 w-5" disabled={disabled} checked={value.pre_visit.access_confirmed} onChange={(e) => onChange({ ...value, pre_visit: { ...value.pre_visit, access_confirmed: e.target.checked } })} />
          Access confirmed
        </label>
        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm leading-tight">
          <input type="checkbox" className="h-5 w-5" disabled={disabled} checked={value.pre_visit.camera_ready} onChange={(e) => onChange({ ...value, pre_visit: { ...value.pre_visit, camera_ready: e.target.checked } })} />
          Camera ready
        </label>
        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm leading-tight">
          <input type="checkbox" className="h-5 w-5" disabled={disabled} checked={value.pre_visit.previous_issues_reviewed} onChange={(e) => onChange({ ...value, pre_visit: { ...value.pre_visit, previous_issues_reviewed: e.target.checked } })} />
          Previous issues reviewed
        </label>
        <textarea value={value.pre_visit.note} disabled={disabled} onChange={(e) => onChange({ ...value, pre_visit: { ...value.pre_visit, note: e.target.value } })} placeholder="Pre-visit notes" className={fieldControl} rows={2} />
      </section>

      <div className="space-y-2">
        <h3 className="px-1 text-sm font-semibold text-slate-700">Room-by-room checks</h3>
        {(["exterior", "common_areas", "entrance", "living_room"] as const).map((key) => (
          <RoomCard key={key} section={value.rooms[key]} disabled={disabled} onChange={(next) => setRoom(key, next)} />
        ))}
        {value.bedrooms.map((bedroom, index) => (
          <RoomCard
            key={bedroom.key}
            section={bedroom}
            disabled={disabled}
            onChange={(next) => onChange({ ...value, bedrooms: value.bedrooms.map((row, i) => (i === index ? next : row)) })}
          />
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onChange({
              ...value,
              bedrooms: [
                ...value.bedrooms,
                {
                  key: `bedroom_${value.bedrooms.length + 1}`,
                  label: `Bedroom ${value.bedrooms.length + 1}`,
                  status: "not_checked",
                  items: value.bedrooms[0]?.items.map((item) => ({ ...item, outcome: "pending", note: "" })) ?? [],
                },
              ],
            })
          }
          className={`${fieldButton} w-full border`}
        >
          + Add bedroom
        </button>
        <RoomCard section={value.rooms.kitchen} disabled={disabled} onChange={(next) => setRoom("kitchen", next)} />
        {value.bathrooms.map((bathroom, index) => (
          <RoomCard
            key={bathroom.key}
            section={bathroom}
            disabled={disabled}
            onChange={(next) => onChange({ ...value, bathrooms: value.bathrooms.map((row, i) => (i === index ? next : row)) })}
          />
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() =>
            onChange({
              ...value,
              bathrooms: [
                ...value.bathrooms,
                {
                  key: `bathroom_${value.bathrooms.length + 1}`,
                  label: `Bathroom ${value.bathrooms.length + 1}`,
                  status: "not_checked",
                  items: value.bathrooms[0]?.items.map((item) => ({ ...item, outcome: "pending", note: "" })) ?? [],
                },
              ],
            })
          }
          className={`${fieldButton} w-full border`}
        >
          + Add bathroom
        </button>
        <RoomCard section={value.rooms.balcony} disabled={disabled} onChange={(next) => setRoom("balcony", next)} />
        <RoomCard section={value.rooms.utility} disabled={disabled} onChange={(next) => setRoom("utility", next)} />
      </div>

      <div className="space-y-2">
        <h3 className="px-1 text-sm font-semibold text-slate-700">Systems & safety</h3>
        <RoomCard section={value.rooms.electrical} disabled={disabled} note={value.electrical_note} onChange={(next) => setRoom("electrical", next)} />
        <RoomCard section={value.rooms.plumbing} disabled={disabled} onChange={(next) => setRoom("plumbing", next)} />
        <RoomCard section={value.rooms.air_conditioning} disabled={disabled} onChange={(next) => setRoom("air_conditioning", next)} />
        <RoomCard section={value.rooms.pest} disabled={disabled} onChange={(next) => setRoom("pest", next)} />
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <h4 className="font-semibold">Mould / Damp / Water Damage</h4>
          <div className="flex flex-wrap gap-2">
            {[true, false].map((present) => (
              <button key={String(present)} type="button" disabled={disabled} onClick={() => onChange({ ...value, mould: { ...value.mould, present } })} className={`${fieldPill} ${value.mould.present === present ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>
                {present ? "Present" : "None"}
              </button>
            ))}
          </div>
          <input value={value.mould.location} disabled={disabled} onChange={(e) => onChange({ ...value, mould: { ...value.mould, location: e.target.value } })} placeholder="Location" className={fieldControl} />
          <div className="flex flex-wrap gap-2">
            {(["minor", "moderate", "severe"] as const).map((severity) => (
              <button key={severity} type="button" disabled={disabled} onClick={() => onChange({ ...value, mould: { ...value.mould, severity } })} className={`${fieldPill} ${value.mould.severity === severity ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>
                {severity}
              </button>
            ))}
          </div>
          <input value={value.mould.likely_source} disabled={disabled} onChange={(e) => onChange({ ...value, mould: { ...value.mould, likely_source: e.target.value } })} placeholder="Likely source" className={fieldControl} />
        </section>
        <RoomCard section={value.rooms.structural} disabled={disabled} note={value.structural_note} onChange={(next) => setRoom("structural", next)} />
        <RoomCard section={value.rooms.security} disabled={disabled} onChange={(next) => setRoom("security", next)} />
        <section className={`rounded-2xl border p-4 ${value.immediate_escalation ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}>
          <label className="inline-flex min-h-[44px] items-center gap-2 font-semibold leading-tight">
            <input type="checkbox" className="h-5 w-5" disabled={disabled} checked={value.immediate_escalation} onChange={(e) => onChange({ ...value, immediate_escalation: e.target.checked })} />
            Immediate escalation
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {ESCALATION_FLAGS.map((flag) => {
              const on = value.escalation_flags.includes(flag);
              return (
                <button
                  key={flag}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onChange({
                      ...value,
                      immediate_escalation: true,
                      escalation_flags: on ? value.escalation_flags.filter((item) => item !== flag) : [...value.escalation_flags, flag],
                    })
                  }
                  className={`${fieldPill} ${on ? "bg-red-700 text-white" : "bg-white border"}`}
                >
                  {flag}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Appliance Inventory</h3>
        {value.appliances.map((row, index) => (
          <div key={index} className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <input value={row.item} disabled={disabled} onChange={(e) => onChange({ ...value, appliances: value.appliances.map((item, i) => (i === index ? { ...item, item: e.target.value } : item)) })} placeholder="Item" className={fieldControl} />
            <input value={row.location} disabled={disabled} onChange={(e) => onChange({ ...value, appliances: value.appliances.map((item, i) => (i === index ? { ...item, location: e.target.value } : item)) })} placeholder="Location" className={fieldControl} />
            <input value={row.brand_model} disabled={disabled} onChange={(e) => onChange({ ...value, appliances: value.appliances.map((item, i) => (i === index ? { ...item, brand_model: e.target.value } : item)) })} placeholder="Brand / model" className={fieldControl} />
            <input value={row.condition} disabled={disabled} onChange={(e) => onChange({ ...value, appliances: value.appliances.map((item, i) => (i === index ? { ...item, condition: e.target.value } : item)) })} placeholder="Condition" className={fieldControl} />
            <select value={row.working == null ? "" : row.working ? "yes" : "no"} disabled={disabled} onChange={(e) => onChange({ ...value, appliances: value.appliances.map((item, i) => (i === index ? { ...item, working: e.target.value === "" ? null : e.target.value === "yes" } : item)) })} className={fieldControl}>
              <option value="">Working?</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
            <input value={row.remarks} disabled={disabled} onChange={(e) => onChange({ ...value, appliances: value.appliances.map((item, i) => (i === index ? { ...item, remarks: e.target.value } : item)) })} placeholder="Remarks" className={fieldControl} />
          </div>
        ))}
        <button type="button" disabled={disabled} onClick={() => onChange({ ...value, appliances: [...value.appliances, { item: "", location: "", brand_model: "", condition: "", working: null, remarks: "" }] })} className={`${fieldButton} border`}>
          Add appliance
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Furniture Inventory</h3>
        {value.furniture.map((row, index) => (
          <div key={index} className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <input value={row.item} disabled={disabled} onChange={(e) => onChange({ ...value, furniture: value.furniture.map((item, i) => (i === index ? { ...item, item: e.target.value } : item)) })} placeholder="Item" className={fieldControl} />
            <input value={row.location} disabled={disabled} onChange={(e) => onChange({ ...value, furniture: value.furniture.map((item, i) => (i === index ? { ...item, location: e.target.value } : item)) })} placeholder="Location" className={fieldControl} />
            <input value={row.condition} disabled={disabled} onChange={(e) => onChange({ ...value, furniture: value.furniture.map((item, i) => (i === index ? { ...item, condition: e.target.value } : item)) })} placeholder="Condition" className={fieldControl} />
            <input value={row.remarks} disabled={disabled} onChange={(e) => onChange({ ...value, furniture: value.furniture.map((item, i) => (i === index ? { ...item, remarks: e.target.value } : item)) })} placeholder="Remarks" className={fieldControl} />
          </div>
        ))}
        <button type="button" disabled={disabled} onClick={() => onChange({ ...value, furniture: [...value.furniture, { item: "", location: "", condition: "", remarks: "" }] })} className={`${fieldButton} border`}>
          Add furniture
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Meter Readings</h3>
        {value.meters.map((row, index) => (
          <div key={row.kind} className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
            <p className="flex min-h-[44px] items-center text-sm font-medium capitalize">{row.kind}</p>
            <input value={row.meter_no} disabled={disabled} onChange={(e) => onChange({ ...value, meters: value.meters.map((item, i) => (i === index ? { ...item, meter_no: e.target.value } : item)) })} placeholder="Meter no." className={fieldControl} />
            <input value={row.reading} disabled={disabled} onChange={(e) => onChange({ ...value, meters: value.meters.map((item, i) => (i === index ? { ...item, reading: e.target.value } : item)) })} placeholder="Reading" className={fieldControl} />
          </div>
        ))}
        <p className="text-xs text-slate-500">Attach meter photos from the photo gallery and tag them as meter.</p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Cleanliness</h3>
        {value.cleanliness.map((row, index) => (
          <div key={row.area} className="space-y-2">
            <p className="text-sm font-medium">{row.area}</p>
            <div className="flex flex-wrap gap-2">
              {(["good", "average", "poor"] as const).map((rating) => (
                <button key={rating} type="button" disabled={disabled} onClick={() => onChange({ ...value, cleanliness: value.cleanliness.map((item, i) => (i === index ? { ...item, rating } : item)) })} className={`${fieldPill} ${row.rating === rating ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>
                  {rating}
                </button>
              ))}
            </div>
            <input value={row.remarks} disabled={disabled} onChange={(e) => onChange({ ...value, cleanliness: value.cleanliness.map((item, i) => (i === index ? { ...item, remarks: e.target.value } : item)) })} placeholder="Remarks" className={fieldControl} />
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Tenant / Occupant Discussion</h3>
        <p className="text-xs text-slate-500">Ask about plumbing, electrical, AC, appliances, pests, water, internet, common areas, security, and any unresolved complaint.</p>
        <div className="flex flex-wrap gap-2">
          {TENANT_ISSUE_TOGGLES.map((issue) => {
            const on = value.tenant_discussion.issues.includes(issue);
            return (
              <button
                key={issue}
                type="button"
                disabled={disabled}
                onClick={() =>
                  onChange({
                    ...value,
                    tenant_discussion: {
                      ...value.tenant_discussion,
                      issues: on
                        ? value.tenant_discussion.issues.filter((item) => item !== issue)
                        : [...value.tenant_discussion.issues, issue],
                    },
                  })
                }
                className={`${fieldPill} ${on ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}
              >
                {issue}
              </button>
            );
          })}
        </div>
        <textarea value={value.tenant_discussion.comments} disabled={disabled} onChange={(e) => onChange({ ...value, tenant_discussion: { ...value.tenant_discussion, comments: e.target.value } })} placeholder="Tenant comments" className={fieldControl} rows={3} />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Maintenance / Issue Register</h3>
        {value.issue_register.map((row, index) => (
          <div key={index} className="space-y-2 rounded-xl border border-slate-100 p-3">
            <input value={row.issue} disabled={disabled} onChange={(e) => onChange({ ...value, issue_register: value.issue_register.map((item, i) => (i === index ? { ...item, issue: e.target.value } : item)) })} placeholder="Issue" className={fieldControl} />
            <input value={row.location} disabled={disabled} onChange={(e) => onChange({ ...value, issue_register: value.issue_register.map((item, i) => (i === index ? { ...item, location: e.target.value } : item)) })} placeholder="Location" className={fieldControl} />
            <select value={row.priority} disabled={disabled} onChange={(e) => onChange({ ...value, issue_register: value.issue_register.map((item, i) => (i === index ? { ...item, priority: e.target.value as typeof row.priority } : item)) })} className={fieldControl}>
              <option value="p1">P1 Emergency</option>
              <option value="p2">P2 Urgent 24–48h</option>
              <option value="p3">P3 Routine 7d</option>
              <option value="p4">P4 Preventive</option>
            </select>
            <input value={row.action} disabled={disabled} onChange={(e) => onChange({ ...value, issue_register: value.issue_register.map((item, i) => (i === index ? { ...item, action: e.target.value } : item)) })} placeholder="Action" className={fieldControl} />
            <input value={row.vendor} disabled={disabled} onChange={(e) => onChange({ ...value, issue_register: value.issue_register.map((item, i) => (i === index ? { ...item, vendor: e.target.value } : item)) })} placeholder="Vendor" className={fieldControl} />
            <select value={row.status} disabled={disabled} onChange={(e) => onChange({ ...value, issue_register: value.issue_register.map((item, i) => (i === index ? { ...item, status: e.target.value as typeof row.status } : item)) })} className={fieldControl}>
              <option value="open">Open</option>
              <option value="pending">Pending</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        ))}
        <button type="button" disabled={disabled} onClick={() => onChange({ ...value, issue_register: [...value.issue_register, { issue: "", location: "", priority: "p3", action: "", vendor: "", status: "open" }] })} className={`${fieldButton} border`}>
          Add issue
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-semibold">Final Rating & Sign-off</h3>
        <div className="flex flex-wrap gap-2">
          {(["excellent", "good", "fair", "poor", "critical"] as const).map((rating) => (
            <button key={rating} type="button" disabled={disabled} onClick={() => onChange({ ...value, final: { ...value.final, overall_condition: rating } })} className={`${fieldPill} ${value.final.overall_condition === rating ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>
              {rating}
            </button>
          ))}
        </div>
        <select value={value.final.property_action_status} disabled={disabled} onChange={(e) => onChange({ ...value, final: { ...value.final, property_action_status: e.target.value as typeof value.final.property_action_status } })} className={fieldControl}>
          <option value="">Property status</option>
          <option value="no_action">No action</option>
          <option value="routine_maintenance">Routine maintenance</option>
          <option value="vendor_required">Vendor required</option>
          <option value="owner_approval">Owner approval</option>
          <option value="tenant_action">Tenant action</option>
          <option value="emergency">Emergency</option>
        </select>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled} onClick={() => onChange({ ...value, final: { ...value.final, follow_up_required: true } })} className={`${fieldPill} ${value.final.follow_up_required ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>Follow-up yes</button>
          <button type="button" disabled={disabled} onClick={() => onChange({ ...value, final: { ...value.final, follow_up_required: false, follow_up_date: "" } })} className={`${fieldPill} ${!value.final.follow_up_required ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>Follow-up no</button>
        </div>
        {value.final.follow_up_required ? (
          <input type="date" value={value.final.follow_up_date} disabled={disabled} onChange={(e) => onChange({ ...value, final: { ...value.final, follow_up_date: e.target.value } })} className={fieldControl} />
        ) : null}
        <select value={value.final.estimated_urgency} disabled={disabled} onChange={(e) => onChange({ ...value, final: { ...value.final, estimated_urgency: e.target.value as typeof value.final.estimated_urgency } })} className={fieldControl}>
          <option value="">Estimated urgency</option>
          <option value="immediate">Immediate</option>
          <option value="within_48h">Within 48 hours</option>
          <option value="within_7d">Within 7 days</option>
          <option value="within_30d">Within 30 days</option>
          <option value="preventive">Preventive</option>
        </select>
        <textarea value={value.final.issues_identified} disabled={disabled} onChange={(e) => onChange({ ...value, final: { ...value.final, issues_identified: e.target.value } })} placeholder="Issues identified" className={fieldControl} rows={3} />
        <textarea value={value.final.recommended_actions} disabled={disabled} onChange={(e) => onChange({ ...value, final: { ...value.final, recommended_actions: e.target.value } })} placeholder="Recommended actions" className={fieldControl} rows={3} />
        <button type="button" disabled={disabled || saving} onClick={onSave} className={`${fieldButton} w-full bg-[#0f172a] text-white`}>
          {saving ? "Saving inspection…" : "Save inspection"}
        </button>
      </section>
    </div>
  );
}