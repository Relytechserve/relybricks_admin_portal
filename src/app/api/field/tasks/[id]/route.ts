import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { loadKeyMap, loadPropertyMap, withTaskFlags } from "@/lib/field/enrich";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { TASK_MEDIA_BUCKET, SIGNED_URL_SECONDS } from "@/lib/field/constants";
import { loadOwnerMap } from "@/lib/field/owners";
import { displayReuseValue } from "@/lib/field/reuse";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";
import { createServiceSupabase } from "@/lib/supabase/server";
import { skippedBlockerCount } from "@/lib/field/execution";
import { loadActiveTenant, propertyNeedsTenantHint } from "@/lib/field/tenants";
import { isInspectionTaskType, normalizeInspectionData } from "@/lib/field/inspection-schema";
import { loadPublishedClientReport } from "@/lib/field/client-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);

    const [{ data: checklist, error: checklistError }, { data: attachments, error: attachmentError }] =
      await Promise.all([
        auth.session.supabase
          .from("task_checklist_items")
          .select("*")
          .eq("task_id", task.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
        auth.session.supabase
          .from("task_attachments")
          .select("*")
          .eq("task_id", task.id)
          .order("created_at", { ascending: true }),
      ]);
    if (checklistError) return jsonError(checklistError.message, 500);
    if (attachmentError) return jsonError(attachmentError.message, 500);

    const { data: visit } = await auth.session.supabase
      .from("visits")
      .select("*")
      .eq("task_id", task.id)
      .maybeSingle();

    const { data: staff } = await auth.session.supabase
      .from("org_members")
      .select("user_id, display_name")
      .eq("organization_id", auth.session.orgId);
    const staffNames = new Map((staff ?? []).map((row) => [row.user_id, row.display_name]));

    const admin = createServiceSupabase() ?? auth.session.supabase;
    const { data: activity } = await admin
      .from("admin_activity_log")
      .select("id, created_at, actor_email, action, summary")
      .eq("resource_type", "task")
      .eq("resource_id", task.id)
      .order("created_at", { ascending: false })
      .limit(40);

    const propertyId = task.customer_property_id as string | null;
    const properties = propertyId
      ? await loadPropertyMap(auth.session.supabase, [propertyId])
      : new Map();
    const keys = propertyId ? await loadKeyMap(auth.session.supabase, [propertyId]) : new Map();
    const property = propertyId ? properties.get(propertyId) ?? null : null;
    const owners = property?.customer_id
      ? await loadOwnerMap(auth.session.supabase, [property.customer_id])
      : new Map();
    const owner = property?.customer_id ? owners.get(property.customer_id) ?? null : null;
    if (owner?.archived_at) return jsonError("Task not found.", 404);

    const { data: previousVisits } = propertyId
      ? await auth.session.supabase
          .from("visits")
          .select("id, visit_kind, completed_at, owner_summary, internal_notes, task_id, inspection_data, overall_condition, property_action_status, follow_up_required, immediate_escalation")
          .eq("customer_property_id", propertyId)
          .not("completed_at", "is", null)
          .neq("task_id", task.id)
          .order("completed_at", { ascending: false })
          .limit(3)
      : { data: [] };

    const previous = [];
    for (const visitRow of previousVisits ?? []) {
      const { data: priorAttachments } = visitRow.task_id
        ? await auth.session.supabase
            .from("task_attachments")
            .select("id, storage_path, kind")
            .eq("task_id", visitRow.task_id)
            .eq("kind", "photo")
            .limit(6)
        : { data: [] };
      const photos = [];
      for (const attachment of priorAttachments ?? []) {
        const { data: signed } = await auth.session.supabase.storage
          .from(TASK_MEDIA_BUCKET)
          .createSignedUrl(attachment.storage_path, SIGNED_URL_SECONDS);
        photos.push({ ...attachment, signedUrl: signed?.signedUrl ?? null });
      }
      previous.push({ ...visitRow, photos });
    }

    const media = [];
    for (const attachment of attachments ?? []) {
      const { data: signed } = await auth.session.supabase.storage
        .from(TASK_MEDIA_BUCKET)
        .createSignedUrl(attachment.storage_path, SIGNED_URL_SECONDS);
      media.push({
        ...attachment,
        signedUrl: signed?.signedUrl ?? null,
      });
    }

    let tenant = null;
    if (propertyId) {
      try {
        tenant = await loadActiveTenant(auth.session.supabase, propertyId);
      } catch {
        tenant = null;
      }
    }

    const { data: propertyMaster } = propertyId
      ? await auth.session.supabase
          .from("customer_properties")
          .select("appliances")
          .eq("id", propertyId)
          .maybeSingle()
      : { data: null };
    const inspectionData = isInspectionTaskType(task.task_type)
      ? normalizeInspectionData(visit?.inspection_data, propertyMaster?.appliances)
      : null;
    const clientReport = task.status === "completed"
      ? await loadPublishedClientReport(auth.session, propertyId, task.id)
      : null;

    return NextResponse.json({
      task: {
        ...withTaskFlags(task),
        assignee_name: task.assignee_id ? staffNames.get(task.assignee_id) ?? "Staff" : null,
      },
      checklist: (checklist ?? []).map((item) => ({
        ...item,
        value: displayReuseValue(item.value),
      })),
      skippedBlockers: skippedBlockerCount(checklist ?? []),
      activity: activity ?? [],
      staff: staff ?? [],
      attachments: media,
      visit: visit ?? null,
      property,
      owner,
      tenant,
      needsTenant: propertyNeedsTenantHint(property) && !tenant,
      inspection: inspectionData,
      previousVisits: previous,
      keys: propertyId ? keys.get(propertyId) ?? null : null,
      clientReport,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load task.", 500);
  }
}

type PatchBody = {
  internal_notes?: string | null;
  owner_visible_summary?: string | null;
  counts_as_quarterly?: boolean;
  title?: string;
  priority?: string;
  assignee_id?: string | null;
  due_at?: string | null;
  scheduled_at?: string | null;
  status?: string;
  override?: boolean;
  override_reason?: string;
};

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = await readJson<PatchBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: "save",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);

    const updates: Record<string, unknown> = {};
    if (body.internal_notes !== undefined) updates.internal_notes = body.internal_notes;
    if (body.owner_visible_summary !== undefined) {
      updates.owner_visible_summary = body.owner_visible_summary;
    }
    if (auth.session.isOps) {
      if (body.title !== undefined) updates.title = body.title;
      if (body.priority !== undefined) updates.priority = body.priority;
      if (body.assignee_id !== undefined) updates.assignee_id = body.assignee_id;
      if (body.due_at !== undefined) updates.due_at = body.due_at;
      if (body.scheduled_at !== undefined) updates.scheduled_at = body.scheduled_at;
      if (body.status !== undefined) updates.status = body.status;
    }

    if (Object.keys(updates).length > 0) {
      const { error } = await auth.session.supabase.from("tasks").update(updates).eq("id", task.id);
      if (error) return jsonError(error.message, 500);
    }

    if (typeof body.counts_as_quarterly === "boolean") {
      if (!auth.session.isOps && task.task_type !== "inspection_adhoc") {
        return jsonError("Only ops can change the quarterly flag on this visit.", 403);
      }
      const { error } = await auth.session.supabase
        .from("visits")
        .update({ counts_as_quarterly: body.counts_as_quarterly })
        .eq("task_id", task.id);
      if (error) return jsonError(migrationHint(error.message), 500);
    }

    const { data: updated } = await auth.session.supabase
      .from("tasks")
      .select("*")
      .eq("id", task.id)
      .single();
    return NextResponse.json({ task: updated });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not update task.", 500);
  }
}
