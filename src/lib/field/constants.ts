export const ORG_ROLES = ["org_admin", "ops_manager", "field_pm"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const TASK_TYPES = [
  "onboarding",
  "listing",
  "viewing",
  "bgv",
  "agreement",
  "handover",
  "inspection_quarterly",
  "inspection_adhoc",
  "inspection_vacant",
  "maintenance",
  "follow_up",
  "move_out",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ["open", "in_progress", "blocked", "completed", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const OPS_MODES = ["rented", "active_letting", "care_only_vacant"] as const;
export type OpsMode = (typeof OPS_MODES)[number];

export const KEY_HOLDER_TYPES = ["office", "pm", "owner", "tenant", "builder"] as const;
export type KeyHolderType = (typeof KEY_HOLDER_TYPES)[number];

export const STAGE_KEYS = [
  "onboarding",
  "assessment",
  "marketing",
  "viewing",
  "background_checks",
  "agreement",
  "key_handover",
  "inspection_quarterly",
  "inspection_vacant",
  "move_out",
] as const;
export type StageKey = (typeof STAGE_KEYS)[number];

export const TASK_TYPE_TO_STAGE: Partial<Record<TaskType, StageKey>> = {
  onboarding: "onboarding",
  listing: "marketing",
  viewing: "viewing",
  bgv: "background_checks",
  agreement: "agreement",
  handover: "key_handover",
  inspection_quarterly: "inspection_quarterly",
  inspection_vacant: "inspection_vacant",
  move_out: "move_out",
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  onboarding: "Onboarding",
  listing: "Listing",
  viewing: "Viewing",
  bgv: "Background checks",
  agreement: "Agreement",
  handover: "Key handover",
  inspection_quarterly: "Quarterly visit",
  inspection_adhoc: "Ad-hoc visit",
  inspection_vacant: "Vacant care visit",
  maintenance: "Maintenance",
  follow_up: "Follow-up",
  move_out: "Move-out",
};

export const STAGE_LABELS: Record<StageKey, string> = {
  onboarding: "Onboarding",
  assessment: "Assessment",
  marketing: "Marketing",
  viewing: "Viewings",
  background_checks: "Vetting",
  agreement: "Agreement",
  key_handover: "Handover",
  inspection_quarterly: "Quarterly inspection",
  inspection_vacant: "Vacant care",
  move_out: "Move-out",
};

export const PROPERTY_TASK_TYPES: TaskType[] = [
  "onboarding",
  "listing",
  "viewing",
  "bgv",
  "agreement",
  "handover",
  "inspection_quarterly",
  "inspection_adhoc",
  "inspection_vacant",
  "maintenance",
  "follow_up",
  "move_out",
];

export const AMENITY_OPTIONS = [
  "Lift",
  "Covered Parking",
  "Power Backup",
  "Security",
  "Gym",
  "Pool",
  "Modular Kitchen",
  "Piped Gas",
  "Balcony",
  "CCTV",
] as const;

export const STAFF_SORT_ORDER: Record<OrgRole, number> = {
  field_pm: 0,
  ops_manager: 1,
  org_admin: 2,
};

export const OPEN_TASK_STATUSES: TaskStatus[] = ["open", "in_progress", "blocked"];

export const TASK_MEDIA_BUCKET = "task-media";
export const SIGNED_URL_SECONDS = 3600;
export const VISIT_GENERATION_HORIZON_DAYS = 14;

export const ROLE_LABELS: Record<OrgRole, string> = {
  org_admin: "Org admin",
  ops_manager: "Ops manager",
  field_pm: "Field PM",
};
