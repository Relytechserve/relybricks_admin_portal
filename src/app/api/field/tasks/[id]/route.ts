import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { canDeleteTasks } from "@/lib/field/delete-task";
import { deleteTaskRouteResponse } from "@/lib/field/delete-task-route";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";
import { loadFieldTaskDetail } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  try {
    const detail = await loadFieldTaskDetail(auth.session, params.id);
    if (!detail) return jsonError("Task not found.", 404);
    return NextResponse.json({
      ...detail,
      canDelete: canDeleteTasks(auth.session.orgRole),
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

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  return deleteTaskRouteResponse(params.id);
}
