import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { blockersRemaining, shouldAdvanceStageOnTaskComplete, skippedBlockers } from "@/lib/field/checklist";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";
import { todayIstDate } from "@/lib/field/dates";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { advanceVisitScheduleAfterCompletion } from "@/lib/field/schedules";
import { createServiceSupabase } from "@/lib/supabase/server";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { isInspectionTaskType } from "@/lib/field/inspection-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CompleteBody = {
  counts_as_quarterly?: boolean;
  internal_notes?: string | null;
  owner_visible_summary?: string | null;
  override?: boolean;
  override_reason?: string;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = (await readJson<CompleteBody>(request)) ?? {};

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: "complete",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);
    if (task.status === "completed") {
      return NextResponse.json({ task, alreadyCompleted: true });
    }
    if (task.status === "cancelled") return jsonError("Cancelled tasks cannot be completed.", 400);

    const [remaining, skipped] = await Promise.all([
      isInspectionTaskType(task.task_type) ? Promise.resolve(0) : blockersRemaining(auth.session.supabase, task.id),
      skippedBlockers(auth.session.supabase, task.id),
    ]);
    if (remaining > 0) {
      return jsonError(`Complete the ${remaining} blocker checklist item(s) first.`, 400);
    }

    const completedAt = new Date().toISOString();
    const updates: Record<string, unknown> = {
      status: "completed",
      completed_at: completedAt,
      started_at: task.started_at ?? completedAt,
    };
    if (body.internal_notes !== undefined) updates.internal_notes = body.internal_notes;
    if (body.owner_visible_summary !== undefined) {
      updates.owner_visible_summary = body.owner_visible_summary;
    }

    const { data: updated, error } = await auth.session.supabase
      .from("tasks")
      .update(updates)
      .eq("id", task.id)
      .select("*")
      .single();
    if (error) return jsonError(error.message, 500);

    const admin = createServiceSupabase() ?? auth.session.supabase;

    const { data: visit } = await admin.from("visits").select("*").eq("task_id", task.id).maybeSingle();

    let countsAsQuarterly = visit?.counts_as_quarterly === true;
    if (task.task_type === "inspection_adhoc") {
      countsAsQuarterly = body.counts_as_quarterly === true;
    } else if (task.task_type === "inspection_quarterly" || task.task_type === "inspection_vacant") {
      countsAsQuarterly = true;
    }

    let nextDue: string | null = null;
    if (visit) {
      const { error: visitError } = await admin
        .from("visits")
        .update({
          completed_at: completedAt,
          started_at: visit.started_at ?? task.started_at ?? completedAt,
          internal_notes: body.internal_notes ?? visit.internal_notes,
          owner_summary: body.owner_visible_summary ?? visit.owner_summary,
          counts_as_quarterly: countsAsQuarterly,
        })
        .eq("id", visit.id);
      if (visitError) return jsonError(migrationHint(visitError.message), 500);
    } else if (task.customer_property_id && task.task_type === "inspection_adhoc") {
      await admin.from("visits").insert({
        organization_id: task.organization_id,
        task_id: task.id,
        customer_property_id: task.customer_property_id,
        visit_kind: "adhoc",
        started_at: task.started_at ?? completedAt,
        completed_at: completedAt,
        counts_as_quarterly: countsAsQuarterly,
        internal_notes: body.internal_notes ?? task.internal_notes,
        owner_summary: body.owner_visible_summary ?? task.owner_visible_summary,
      });
    }

    if (countsAsQuarterly && task.customer_property_id) {
      nextDue = await advanceVisitScheduleAfterCompletion({
        supabase: admin,
        propertyId: task.customer_property_id,
        completedOn: todayIstDate(),
      });
      if (visit) {
        await admin.from("visits").update({ next_due_after: nextDue }).eq("id", visit.id);
      }
    }

    if (
      task.customer_property_id &&
      task.stage_key &&
      shouldAdvanceStageOnTaskComplete(task.task_type, task.stage_key)
    ) {
      await admin
        .from("property_stages")
        .update({ status: "completed", completed_at: completedAt })
        .eq("customer_property_id", task.customer_property_id)
        .eq("stage_key", task.stage_key);
    }

    await recordAdminActivity(admin, {
      actor_user_id: auth.session.user.id,
      actor_email: auth.session.email,
      action: "task_completed",
      resource_type: "task",
      resource_id: task.id,
      summary: `Completed ${task.task_type}: ${task.title}${skipped ? ` (${skipped} blocker skipped with exception)` : ""}`,
    });
    return NextResponse.json({ task: updated, next_visit_due: nextDue, skipped_blockers: skipped });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not complete task.", 500);
  }
}
