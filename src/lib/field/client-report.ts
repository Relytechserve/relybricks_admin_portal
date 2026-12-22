import type { FieldSession } from "@/lib/require-field-session";
import { assignedPropertyIds } from "@/lib/field/access";
import { TASK_TYPE_LABELS, type TaskType } from "@/lib/field/constants";
import { isInspectionTaskType, normalizeInspectionData, type InspectionData } from "@/lib/field/inspection-schema";
import { displayReuseValue } from "@/lib/field/reuse";
import { loadActiveTenant } from "@/lib/field/tenants";
import { loadOwnerMap } from "@/lib/field/owners";
import type { ClientReportPayload, ClientReportPhoto } from "@/lib/field/client-report-pdf";
import { prepareReportPhoto } from "@/lib/field/report-photo";
import { createServiceSupabase } from "@/lib/supabase/server";

export const CLIENT_REPORT_CATEGORY = "client_report";

export function clientReportStoragePath(propertyId: string, taskId: string): string {
  return `${propertyId}/client-report-${taskId}.pdf`;
}

export function canDownloadClientReport(options: {
  session: { userId: string; isOps: boolean };
  task: { assignee_id: string | null };
  assignedPm: boolean;
}): boolean {
  if (options.session.isOps) return true;
  if (options.task.assignee_id === options.session.userId) return true;
  return options.assignedPm;
}

export function canPublishClientReport(options: {
  session: { userId: string; isOps: boolean };
  task: { assignee_id: string | null };
}): boolean {
  return options.session.isOps || options.task.assignee_id === options.session.userId;
}

export async function isAssignedPmForProperty(session: FieldSession, propertyId: string | null): Promise<boolean> {
  if (!propertyId) return false;
  const ids = await assignedPropertyIds(session);
  if (ids.includes(propertyId)) return true;
  const { data } = await session.supabase
    .from("customer_properties")
    .select("id")
    .eq("id", propertyId)
    .eq("primary_pm_id", session.user.id)
    .maybeSingle();
  return !!data;
}

function istDateLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function photoSectionTag(sectionKey: string | null | undefined): string {
  const key = (sectionKey ?? "general").replaceAll("_", " ").trim();
  return key ? key.replace(/\b\w/g, (char) => char.toUpperCase()) : "Photo";
}

function photoCaption(sectionKey: string | null | undefined, caption: string | null | undefined): string {
  if (caption?.trim()) return caption.trim();
  return photoSectionTag(sectionKey);
}

export async function loadPublishedClientReport(
  session: FieldSession,
  propertyId: string | null,
  taskId: string,
) {
  if (!propertyId) return null;
  const client = createServiceSupabase() ?? session.supabase;
  const { data } = await client
    .from("property_documents")
    .select("id, file_name, storage_path, visible_to_owner, created_at")
    .eq("customer_property_id", propertyId)
    .eq("storage_path", clientReportStoragePath(propertyId, taskId))
    .maybeSingle();
  if (!data) return null;
  return {
    documentId: data.id as string,
    fileName: data.file_name as string,
    publishedAt: data.created_at as string | null,
    visibleToOwner: data.visible_to_owner === true,
  };
}

export async function buildClientReportPayload(
  session: FieldSession,
  task: {
    id: string;
    title: string;
    task_type: string;
    status: string;
    started_at?: string | null;
    completed_at: string | null;
    owner_visible_summary: string | null;
    customer_property_id: string | null;
    assignee_id: string | null;
    internal_notes?: string | null;
    last_override_reason?: string | null;
  },
): Promise<ClientReportPayload> {
  const propertyId = task.customer_property_id;
  const { data: property } = propertyId
    ? await session.supabase
        .from("customer_properties")
        .select("id, customer_id, full_address, city, area, property_bhk, property_sqft, property_furnishing, property_status")
        .eq("id", propertyId)
        .maybeSingle()
    : { data: null };

  const owners = property?.customer_id ? await loadOwnerMap(session.supabase, [property.customer_id]) : new Map();
  const owner = property?.customer_id ? owners.get(property.customer_id) ?? null : null;
  const tenant = propertyId ? await loadActiveTenant(session.supabase, propertyId).catch(() => null) : null;

  const { data: assignee } = task.assignee_id
    ? await session.supabase.from("org_members").select("display_name").eq("user_id", task.assignee_id).maybeSingle()
    : { data: null };

  const { data: visit } = await session.supabase.from("visits").select("*").eq("task_id", task.id).maybeSingle();
  const inspection = isInspectionTaskType(task.task_type)
    ? normalizeInspectionData(visit?.inspection_data, null)
    : null;

  const { data: checklist } = await session.supabase
    .from("task_checklist_items")
    .select("label, item_type, outcome, note, value, exception_reason, is_done")
    .eq("task_id", task.id)
    .order("sort_order", { ascending: true });

  const { data: attachments } = await session.supabase
    .from("task_attachments")
    .select("id, storage_path, kind, section_key, caption")
    .eq("task_id", task.id)
    .eq("kind", "photo")
    .order("created_at", { ascending: true })
    .limit(40);

  const photos: ClientReportPhoto[] = [];
  const mediaClient = createServiceSupabase() ?? session.supabase;
  for (const attachment of attachments ?? []) {
    try {
      const { data: file, error } = await mediaClient.storage.from("task-media").download(attachment.storage_path);
      if (error || !file) continue;
      const raw = Buffer.from(await file.arrayBuffer());
      const buffer = await prepareReportPhoto(raw);
      if (!buffer) continue;
      photos.push({
        buffer,
        sectionTag: photoSectionTag(attachment.section_key),
        caption: photoCaption(attachment.section_key, attachment.caption),
      });
    } catch {
      // Skip corrupt or unsupported photos without failing the report.
    }
  }

  const taskType = task.task_type as TaskType;
  // Privacy boundary: never copy internal_notes, last_override_*, or visit internal notes.
  return {
    title: isInspectionTaskType(task.task_type)
      ? "Property Inspection Report"
      : `${TASK_TYPE_LABELS[taskType] ?? "Task"} Report`,
    propertyAddress: property?.full_address ?? "Address not recorded",
    propertyMeta: [property?.area, property?.city].filter(Boolean).join(" · "),
    propertyBhk: property?.property_bhk ? `${property.property_bhk} BHK` : null,
    propertySqft: property?.property_sqft ? `${property.property_sqft} sqft` : null,
    propertyFurnishing: property?.property_furnishing ?? null,
    ownerName: owner?.name ?? "Owner",
    tenantName: tenant?.full_name ?? null,
    inspectionType: TASK_TYPE_LABELS[taskType] ?? task.task_type,
    completedAtIst: istDateLabel(task.completed_at),
    timeInIst: istDateLabel(task.started_at ?? null),
    timeOutIst: istDateLabel(task.completed_at),
    inspectedBy: assignee?.display_name ?? session.displayName,
    signOffDateIst: istDateLabel(task.completed_at),
    overallCondition: visit?.overall_condition ?? inspection?.final.overall_condition ?? null,
    propertyStatus: visit?.property_action_status ?? inspection?.final.property_action_status ?? null,
    ownerSummary: task.owner_visible_summary,
    recommendedActions: inspection?.final.recommended_actions || null,
    followUpDate: inspection?.final.follow_up_required ? inspection.final.follow_up_date || visit?.follow_up_date || null : null,
    inspection,
    checklist: isInspectionTaskType(task.task_type)
      ? []
      : (checklist ?? [])
          .filter((item) => !/owner[- ]visible summary/i.test(item.label ?? ""))
          .map((item) => ({
            item: item.label,
            status: item.outcome ?? (item.is_done ? "pass" : "pending"),
            notes: [displayReuseValue(item.value), item.note, item.exception_reason].filter(Boolean).join(" · "),
          })),
    photos,
    generatedAtIst: istDateLabel(new Date().toISOString()),
  };
}

export function clientReportFileName(completedAt: string | null): string {
  const date = completedAt ? new Date(completedAt) : new Date();
  const stamp = Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10)
    : date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return `relybricks-report-${stamp}.pdf`;
}

export function clientReportDocumentName(taskType: string, completedAt: string | null): string {
  const date = completedAt ? new Date(completedAt) : new Date();
  const stamp = Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
  const title = isInspectionTaskType(taskType) ? "Property Inspection Report" : `${TASK_TYPE_LABELS[taskType as TaskType] ?? "Task"} Report`;
  return stamp ? `${title} - ${stamp}` : title;
}

export type { InspectionData };
