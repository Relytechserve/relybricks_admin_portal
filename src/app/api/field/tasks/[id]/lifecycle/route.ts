import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { BLOCK_REASONS, EXCEPTION_TYPES } from "@/lib/field/execution";
import { isUuid, jsonError, readJson } from "@/lib/field/http";
import { guardTaskExecution, logTaskActivity, readOverride } from "@/lib/field/task-activity";
import { createServiceSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  action?: string;
  assignee_id?: string | null;
  reason?: string;
  note?: string | null;
  due_at?: string | null;
  exception_type?: string;
  internal_notes?: string | null;
  owner_visible_summary?: string | null;
  override?: boolean;
  override_reason?: string;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = await readJson<Body>(request);
  if (!body?.action) return jsonError("Action is required.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const admin = createServiceSupabase() ?? auth.session.supabase;
    const reason = (body.reason ?? "").trim();

    if (body.action === "assign" || body.action === "reassign") {
      if (!auth.session.isOps) {
        return jsonError("Only org admins and ops managers can do this.", 403);
      }
      if (!reason) return jsonError("Give a reason for the assignment.", 400);
      const assigneeId = body.assignee_id || (body.action === "assign" ? auth.session.user.id : null);
      if (!assigneeId || !isUuid(assigneeId)) return jsonError("Choose a staff member.", 400);
      const { data, error } = await admin
        .from("tasks")
        .update({ assignee_id: assigneeId })
        .eq("id", task.id)
        .select("*")
        .single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(
        auth.session,
        task.id,
        body.action === "reassign" ? "task_reassigned" : "task_assigned",
        `${auth.session.displayName} ${body.action}ed ${task.title} (${reason})`,
      );
      return NextResponse.json({ task: data });
    }

    if (body.action === "reopen") {
      if (!auth.session.isOps) return jsonError("Only ops can reopen a task.", 403);
      if (!reason) return jsonError("Give a reason to reopen.", 400);
      const { data, error } = await admin
        .from("tasks")
        .update({
          status: "in_progress",
          completed_at: null,
          reopened_at: new Date().toISOString(),
          reopened_by: auth.session.user.id,
          reopened_reason: reason,
        })
        .eq("id", task.id)
        .select("*")
        .single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(auth.session, task.id, "task_reopened", `${auth.session.displayName} reopened ${task.title} (${reason})`);
      return NextResponse.json({ task: data });
    }

    if (body.action === "amend") {
      if (!auth.session.isOps) return jsonError("Only ops can amend a closed task.", 403);
      if (!reason) return jsonError("Give a reason to amend.", 400);
      const updates: Record<string, unknown> = {};
      if (body.internal_notes !== undefined) updates.internal_notes = body.internal_notes;
      if (body.owner_visible_summary !== undefined) updates.owner_visible_summary = body.owner_visible_summary;
      const { data, error } = await admin.from("tasks").update(updates).eq("id", task.id).select("*").single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(auth.session, task.id, "task_amended", `${auth.session.displayName} amended ${task.title} (${reason})`);
      return NextResponse.json({ task: data });
    }

    if (body.action === "cancel") {
      if (!auth.session.isOps) return jsonError("Only ops can cancel a task.", 403);
      if (!reason) return jsonError("Give a reason to cancel.", 400);
      const { data, error } = await admin
        .from("tasks")
        .update({
          status: "cancelled",
          exception_type: body.exception_type && (EXCEPTION_TYPES as readonly string[]).includes(body.exception_type)
            ? body.exception_type
            : "other",
          exception_note: body.note || reason,
        })
        .eq("id", task.id)
        .select("*")
        .single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(auth.session, task.id, "task_cancelled", `${auth.session.displayName} cancelled ${task.title} (${reason})`);
      return NextResponse.json({ task: data });
    }

    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: body.action,
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);

    if (body.action === "block" || body.action === "noshow") {
      const exceptionType =
        body.action === "noshow"
          ? body.exception_type === "prospect_no_show"
            ? "prospect_no_show"
            : "tenant_no_show"
          : body.exception_type;
      if (!exceptionType || !(BLOCK_REASONS as readonly string[]).includes(exceptionType)) {
        return jsonError("Choose a block or no-show reason.", 400);
      }
      const { data, error } = await admin
        .from("tasks")
        .update({
          status: "blocked",
          exception_type: exceptionType,
          exception_note: body.note || reason || null,
        })
        .eq("id", task.id)
        .select("*")
        .single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(
        auth.session,
        task.id,
        body.action === "noshow" ? "task_no_show" : "task_blocked",
        `${auth.session.displayName} marked ${task.title} ${body.action} (${exceptionType})`,
      );
      return NextResponse.json({ task: data });
    }

    if (body.action === "resume") {
      const { data, error } = await admin
        .from("tasks")
        .update({ status: "in_progress" })
        .eq("id", task.id)
        .select("*")
        .single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(auth.session, task.id, "task_resumed", `${auth.session.displayName} resumed ${task.title}`);
      return NextResponse.json({ task: data });
    }

    if (body.action === "reschedule") {
      if (!reason) return jsonError("Give a reason to reschedule.", 400);
      if (!body.due_at) return jsonError("Choose a new due date.", 400);
      const { data, error } = await admin
        .from("tasks")
        .update({
          status: "open",
          due_at: body.due_at,
          exception_type: "rescheduled",
          exception_note: reason,
        })
        .eq("id", task.id)
        .select("*")
        .single();
      if (error) return jsonError(error.message, 500);
      await logTaskActivity(auth.session, task.id, "task_rescheduled", `${auth.session.displayName} rescheduled ${task.title} (${reason})`);
      return NextResponse.json({ task: data });
    }

    return jsonError("Unknown action.", 400);
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not update task.", 500);
  }
}
