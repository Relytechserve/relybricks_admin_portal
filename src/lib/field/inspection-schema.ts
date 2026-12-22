export const INSPECTION_TASK_TYPES = [
  "inspection_quarterly",
  "inspection_adhoc",
  "inspection_vacant",
  "handover",
  "move_out",
] as const;

export type CheckOutcome = "pending" | "ok" | "issue" | "na";
export type SectionStatus = "not_checked" | "all_ok" | "issues" | "na";

export type CheckItem = {
  key: string;
  label: string;
  outcome: CheckOutcome;
  note: string;
};

export type RoomSection = {
  key: string;
  label: string;
  status: SectionStatus;
  items: CheckItem[];
  keys_available?: boolean | null;
  keys_count?: number | null;
};

export type ApplianceRow = {
  item: string;
  location: string;
  brand_model: string;
  condition: string;
  working: boolean | null;
  remarks: string;
};

export type FurnitureRow = {
  item: string;
  location: string;
  condition: string;
  remarks: string;
};

export type MeterRow = {
  kind: "electricity" | "water" | "gas" | "other";
  meter_no: string;
  reading: string;
};

export type CleanlinessRow = {
  area: string;
  rating: "" | "good" | "average" | "poor";
  remarks: string;
};

export type IssueRow = {
  issue: string;
  location: string;
  priority: "p1" | "p2" | "p3" | "p4";
  action: string;
  vendor: string;
  status: "open" | "pending" | "closed";
};

export type InspectionData = {
  version: 1;
  pre_visit: {
    access_confirmed: boolean;
    camera_ready: boolean;
    previous_issues_reviewed: boolean;
    note: string;
  };
  rooms: Record<string, RoomSection>;
  bedrooms: RoomSection[];
  bathrooms: RoomSection[];
  mould: {
    present: boolean | null;
    location: string;
    severity: "" | "minor" | "moderate" | "severe";
    likely_source: string;
    note: string;
  };
  electrical_note: string;
  structural_note: string;
  immediate_escalation: boolean;
  escalation_flags: string[];
  appliances: ApplianceRow[];
  furniture: FurnitureRow[];
  meters: MeterRow[];
  cleanliness: CleanlinessRow[];
  tenant_discussion: {
    issues: string[];
    comments: string;
  };
  issue_register: IssueRow[];
  final: {
    overall_condition: "" | "excellent" | "good" | "fair" | "poor" | "critical";
    property_action_status:
      | ""
      | "no_action"
      | "routine_maintenance"
      | "vendor_required"
      | "owner_approval"
      | "tenant_action"
      | "emergency";
    follow_up_required: boolean;
    follow_up_date: string;
    estimated_urgency: "" | "immediate" | "within_48h" | "within_7d" | "within_30d" | "preventive";
    issues_identified: string;
    recommended_actions: string;
  };
};

export const ESCALATION_FLAGS = [
  "Major water leak",
  "Gas smell / leak",
  "Electrical burning / sparking",
  "Structural crack",
  "Active flooding",
  "Fire / smoke",
  "No water",
  "Major sewage blockage",
] as const;

export const TENANT_ISSUE_TOGGLES = [
  "Plumbing",
  "Electrical",
  "AC",
  "Appliance",
  "Pest",
  "Water",
  "Internet",
  "Common area",
  "Security",
  "Unresolved prior complaint",
] as const;

const ROOM_ITEMS: Record<string, string[]> = {
  exterior: ["Building facade", "Common areas", "Parking / compound", "Drainage", "External lighting", "Waste / housekeeping"],
  entrance: ["Main door", "Lock / latch", "Doorbell / intercom", "Nameplate", "Keys available"],
  living_room: ["Walls / ceiling", "Flooring", "Windows / grills", "Lights / fans", "Switches / sockets", "Doors"],
  bedroom: ["Walls / ceiling", "Flooring", "Windows", "Lights / fans", "Wardrobe", "Attached fittings"],
  kitchen: ["Sink / tap", "Cabinets", "Tiles / counter", "Exhaust / chimney", "Gas point", "Drainage"],
  bathroom: ["WC / flush", "Taps / shower", "Geyser", "Tiles / waterproofing", "Exhaust", "Leakage / smell"],
  balcony: ["Flooring", "Railing", "Drainage", "Waterproofing", "Access door"],
  utility: ["Wash area", "Store", "Service ducts", "Housekeeping"],
  electrical: ["Switches / sockets", "Lights working", "MCB / DB visible condition", "Exposed wiring", "Earthing signs"],
  plumbing: ["Water pressure", "Taps / valves", "Leakage", "Drainage", "Overhead / sump signs"],
  air_conditioning: ["Units present", "Cooling", "Drainage / leakage", "Remote / controls", "Service due"],
  pest: ["Cockroaches", "Rodents", "Termites", "Mosquito breeding", "Treatment evidence"],
  structural: ["Cracks", "Seepage stains", "Ceiling sag", "Floor settlement", "Balcony slab"],
  security: ["Locks", "Window grills", "CCTV / watchman", "Emergency exits", "Fire extinguisher"],
};

export const INSPECTION_SECTIONS = [
  { key: "pre_visit", label: "Pre-Visit Review", group: "pre_visit" },
  { key: "exterior", label: "Exterior / Building", group: "rooms" },
  { key: "common_areas", label: "Common Areas", group: "rooms" },
  { key: "entrance", label: "Main Entrance / Door", group: "rooms" },
  { key: "living_room", label: "Living Room", group: "rooms" },
  { key: "bedrooms", label: "Bedrooms", group: "rooms" },
  { key: "kitchen", label: "Kitchen", group: "rooms" },
  { key: "bathrooms", label: "Bathrooms", group: "rooms" },
  { key: "balcony", label: "Balcony / Terrace", group: "rooms" },
  { key: "utility", label: "Utility / Service Areas", group: "rooms" },
  { key: "electrical", label: "Electrical System", group: "systems" },
  { key: "plumbing", label: "Plumbing & Water", group: "systems" },
  { key: "air_conditioning", label: "Air Conditioning", group: "systems" },
  { key: "pest", label: "Pest Control Check", group: "systems" },
  { key: "mould", label: "Mould / Damp / Water Damage", group: "systems" },
  { key: "structural", label: "Structural Condition", group: "systems" },
  { key: "security", label: "Security & Safety", group: "systems" },
  { key: "appliances", label: "Appliance Inventory", group: "inventories" },
  { key: "furniture", label: "Furniture Inventory", group: "inventories" },
  { key: "meters", label: "Meter Readings", group: "inventories" },
  { key: "cleanliness", label: "Cleanliness", group: "inventories" },
  { key: "tenant_discussion", label: "Tenant / Occupant Discussion", group: "discussion" },
  { key: "issue_register", label: "Maintenance / Issue Register", group: "issues" },
  { key: "overall_condition", label: "Overall Condition", group: "final" },
  { key: "property_status", label: "Property Status & Follow-up", group: "final" },
  { key: "final_report", label: "Agent's Final Report", group: "final" },
] as const;

function itemsFor(key: string, labels: string[]): CheckItem[] {
  return labels.map((label, index) => ({
    key: `${key}_${index + 1}`,
    label,
    outcome: "pending",
    note: "",
  }));
}

function room(key: string, label: string, itemKey = key): RoomSection {
  return {
    key,
    label,
    status: "not_checked",
    items: itemsFor(itemKey, ROOM_ITEMS[itemKey] ?? ["General condition"]),
  };
}

export function isInspectionTaskType(taskType: string): boolean {
  return (INSPECTION_TASK_TYPES as readonly string[]).includes(taskType);
}

export function emptyInspectionData(appliances?: unknown): InspectionData {
  const seeded = seedAppliances(appliances);
  return {
    version: 1,
    pre_visit: {
      access_confirmed: false,
      camera_ready: false,
      previous_issues_reviewed: false,
      note: "",
    },
    rooms: {
      exterior: room("exterior", "Exterior / Building"),
      common_areas: room("common_areas", "Common Areas", "exterior"),
      entrance: { ...room("entrance", "Main Entrance / Door"), keys_available: null, keys_count: null },
      living_room: room("living_room", "Living Room"),
      kitchen: room("kitchen", "Kitchen"),
      balcony: room("balcony", "Balcony / Terrace"),
      utility: room("utility", "Utility / Service Areas"),
      electrical: room("electrical", "Electrical System"),
      plumbing: room("plumbing", "Plumbing & Water"),
      air_conditioning: room("air_conditioning", "Air Conditioning"),
      pest: room("pest", "Pest Control Check"),
      structural: room("structural", "Structural Condition"),
      security: room("security", "Security & Safety"),
    },
    bedrooms: [room("bedroom_1", "Bedroom 1", "bedroom")],
    bathrooms: [room("bathroom_1", "Bathroom 1", "bathroom")],
    mould: { present: null, location: "", severity: "", likely_source: "", note: "" },
    electrical_note: "Observe and report only; do not open electrical panels.",
    structural_note: "Observe and report only.",
    immediate_escalation: false,
    escalation_flags: [],
    appliances: seeded,
    furniture: [],
    meters: [
      { kind: "electricity", meter_no: "", reading: "" },
      { kind: "water", meter_no: "", reading: "" },
      { kind: "gas", meter_no: "", reading: "" },
      { kind: "other", meter_no: "", reading: "" },
    ],
    cleanliness: ["Living room", "Bedrooms", "Kitchen", "Bathrooms", "Balcony", "Utility", "Exterior"].map((area) => ({
      area,
      rating: "",
      remarks: "",
    })),
    tenant_discussion: { issues: [], comments: "" },
    issue_register: [],
    final: {
      overall_condition: "",
      property_action_status: "",
      follow_up_required: false,
      follow_up_date: "",
      estimated_urgency: "",
      issues_identified: "",
      recommended_actions: "",
    },
  };
}

export function seedAppliances(value: unknown): ApplianceRow[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (item && typeof item === "object") {
      const row = item as { name?: string; qty?: number; notes?: string };
      return {
        item: row.name ?? "",
        location: "",
        brand_model: "",
        condition: "",
        working: null,
        remarks: row.notes ?? (row.qty ? `Qty ${row.qty}` : ""),
      };
    }
    return { item: String(item), location: "", brand_model: "", condition: "", working: null, remarks: "" };
  });
}

export function appliancesToPropertyMaster(rows: ApplianceRow[]): { name: string; qty: number; notes: string }[] {
  return rows
    .filter((row) => row.item.trim())
    .map((row) => ({
      name: row.item.trim(),
      qty: 1,
      notes: [row.location, row.brand_model, row.condition, row.working == null ? "" : row.working ? "Working" : "Not working", row.remarks]
        .filter(Boolean)
        .join(" · "),
    }));
}

function mergeRoom(base: RoomSection, incoming?: Partial<RoomSection> | null): RoomSection {
  if (!incoming) return base;
  const items = base.items.map((item) => {
    const found = incoming.items?.find((row) => row.key === item.key || row.label === item.label);
    return found ? { ...item, ...found, key: item.key, label: item.label } : item;
  });
  return {
    ...base,
    ...incoming,
    key: base.key,
    label: incoming.label || base.label,
    items,
    status: incoming.status ?? deriveRoomStatus({ ...base, items }),
  };
}

export function normalizeInspectionData(raw: unknown, appliances?: unknown): InspectionData {
  const base = emptyInspectionData(appliances);
  if (!raw || typeof raw !== "object") return base;
  const data = raw as Partial<InspectionData>;
  const rooms = { ...base.rooms };
  for (const key of Object.keys(rooms)) {
    rooms[key] = mergeRoom(rooms[key], data.rooms?.[key]);
  }
  return {
    ...base,
    ...data,
    version: 1,
    pre_visit: { ...base.pre_visit, ...(data.pre_visit ?? {}) },
    rooms,
    bedrooms: (data.bedrooms?.length ? data.bedrooms : base.bedrooms).map((row, index) =>
      mergeRoom(room(`bedroom_${index + 1}`, `Bedroom ${index + 1}`, "bedroom"), row),
    ),
    bathrooms: (data.bathrooms?.length ? data.bathrooms : base.bathrooms).map((row, index) =>
      mergeRoom(room(`bathroom_${index + 1}`, `Bathroom ${index + 1}`, "bathroom"), row),
    ),
    mould: { ...base.mould, ...(data.mould ?? {}) },
    appliances: data.appliances?.length ? data.appliances : base.appliances,
    furniture: data.furniture ?? [],
    meters: data.meters?.length ? data.meters : base.meters,
    cleanliness: data.cleanliness?.length ? data.cleanliness : base.cleanliness,
    tenant_discussion: { ...base.tenant_discussion, ...(data.tenant_discussion ?? {}) },
    issue_register: data.issue_register ?? [],
    final: { ...base.final, ...(data.final ?? {}) },
    escalation_flags: data.escalation_flags ?? [],
  };
}

export function deriveRoomStatus(section: RoomSection): SectionStatus {
  if (section.status === "na" || section.status === "all_ok") return section.status;
  const outcomes = section.items.map((item) => item.outcome);
  if (outcomes.every((outcome) => outcome === "pending")) return "not_checked";
  if (outcomes.some((outcome) => outcome === "issue")) return "issues";
  if (outcomes.every((outcome) => outcome === "ok" || outcome === "na")) {
    return outcomes.every((outcome) => outcome === "na") ? "na" : "all_ok";
  }
  return "not_checked";
}

export function markRoomAllOk(section: RoomSection): RoomSection {
  return {
    ...section,
    status: "all_ok",
    items: section.items.map((item) => ({ ...item, outcome: item.outcome === "na" ? "na" : "ok" })),
  };
}

export function sectionIssueCount(section: RoomSection): number {
  return section.items.filter((item) => item.outcome === "issue").length;
}

export function sectionStatusLabel(section: RoomSection): string {
  const status = deriveRoomStatus(section);
  if (status === "all_ok") return "All OK";
  if (status === "na") return "N/A";
  if (status === "issues") {
    const count = sectionIssueCount(section);
    return `${count} issue${count === 1 ? "" : "s"}`;
  }
  return "Not checked";
}

function sectionChecked(status: SectionStatus): boolean {
  return status !== "not_checked";
}

export function inspectionProgress(data: InspectionData): { done: number; total: number; percent: number } {
  const flags: boolean[] = [];
  flags.push(data.pre_visit.access_confirmed || data.pre_visit.camera_ready || !!data.pre_visit.note);
  for (const roomSection of Object.values(data.rooms)) flags.push(sectionChecked(deriveRoomStatus(roomSection)));
  for (const bedroom of data.bedrooms) flags.push(sectionChecked(deriveRoomStatus(bedroom)));
  for (const bathroom of data.bathrooms) flags.push(sectionChecked(deriveRoomStatus(bathroom)));
  flags.push(data.mould.present !== null || !!data.mould.location || !!data.mould.severity);
  flags.push(data.appliances.some((row) => row.item || row.condition || row.working != null));
  flags.push(data.furniture.some((row) => row.item || row.condition));
  flags.push(data.meters.some((row) => row.meter_no || row.reading));
  flags.push(data.cleanliness.some((row) => row.rating));
  flags.push(data.tenant_discussion.issues.length > 0 || !!data.tenant_discussion.comments);
  flags.push(data.issue_register.length > 0);
  flags.push(!!data.final.overall_condition);
  flags.push(!!data.final.property_action_status || data.final.follow_up_required);
  flags.push(!!data.final.issues_identified || !!data.final.recommended_actions);
  const total = INSPECTION_SECTIONS.length;
  const done = Math.min(total, flags.filter(Boolean).length);
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

export function inspectionSummaryColumns(data: InspectionData) {
  return {
    inspection_data: data,
    overall_condition: data.final.overall_condition || null,
    property_action_status: data.final.property_action_status || null,
    follow_up_required: data.final.follow_up_required,
    follow_up_date: data.final.follow_up_date || null,
    estimated_urgency: data.final.estimated_urgency || null,
    immediate_escalation: data.immediate_escalation || data.escalation_flags.length > 0,
  };
}

export function visitKindForInspection(taskType: string): "quarterly" | "adhoc" | "vacant_care" | "onboarding" {
  if (taskType === "inspection_quarterly") return "quarterly";
  if (taskType === "inspection_vacant") return "vacant_care";
  if (taskType === "onboarding") return "onboarding";
  return "adhoc";
}
