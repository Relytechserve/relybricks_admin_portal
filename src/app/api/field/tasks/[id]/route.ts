import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { loadKeyMap, loadPropertyMap, withTaskFlags } from "@/lib/field/enrich";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { TASK_MEDIA_BUCKET, SIGNED_URL_SECONDS } from "@/lib/field/constants";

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
          .order("created_at", { ascending: true })
          .order("label", { ascending: true }),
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

    const propertyId = task.customer_property_id as string | null;
    const properties = propertyId
      ? await loadPropertyMap(auth.session.supabase, [propertyId])
      : new Map();
    const keys = propertyId ? await loadKeyMap(auth.session.supabase, [propertyId]) : new Map();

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

    return NextResponse.json({
      task: withTaskFlags(task),
      checklist: checklist ?? [],
      attachments: media,
      visit: visit ?? null,
      property: propertyId ? properties.get(propertyId) ?? null : null,
      keys: propertyId ? keys.get(propertyId) ?? null : null,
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
