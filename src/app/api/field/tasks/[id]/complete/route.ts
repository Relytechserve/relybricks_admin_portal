import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { blockersRemaining } from "@/lib/field/checklist";
import { todayUtcDate } from "@/lib/field/dates";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { advanceVisitScheduleAfterCompletion } from "@/lib/field/schedules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CompleteBody = {
  counts_as_quarterly?: boolean;
  internal_notes?: string | null;
  owner_visible_summary?: string | null;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = (await readJson<CompleteBody>(request)) ?? {};

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    if (task.status === "completed") {
      return NextResponse.json({ task, alreadyCompleted: true });
    }
    if (task.status === "cancelled") return jsonError("Cancelled tasks cannot be completed.", 400);

    const remaining = await blockersRemaining(auth.session.supabase, task.id);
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

    const { data: visit } = await auth.session.supabase
      .from("visits")
      .select("*")
      .eq("task_id", task.id)
      .maybeSingle();

    let countsAsQuarterly = visit?.counts_as_quarterly === true;
    if (task.task_type === "inspection_adhoc") {
      countsAsQuarterly = body.counts_as_quarterly === true;
    } else if (task.task_type === "inspection_quarterly" || task.task_type === "inspection_vacant") {
      countsAsQuarterly = true;
    }

    let nextDue: string | null = null;
    if (visit) {
      const { error: visitError } = await auth.session.supabase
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
    }

    if (countsAsQuarterly && task.customer_property_id) {
      nextDue = await advanceVisitScheduleAfterCompletion({
        supabase: auth.session.supabase,
        propertyId: task.customer_property_id,
        completedOn: todayUtcDate(),
      });
      if (visit) {
        await auth.session.supabase
          .from("visits")
          .update({ next_due_after: nextDue })
          .eq("id", visit.id);
      }
    }

    if (task.customer_property_id && task.stage_key) {
      const { data: items } = await auth.session.supabase
        .from("task_checklist_items")
        .select("is_blocker, is_done")
        .eq("task_id", task.id);
      const blockersDone = (items ?? []).every((item) => !item.is_blocker || item.is_done);
      if (blockersDone) {
        await auth.session.supabase
          .from("property_stages")
          .update({ status: "completed", completed_at: completedAt })
          .eq("customer_property_id", task.customer_property_id)
          .eq("stage_key", task.stage_key);
      }
    }

    return NextResponse.json({ task: updated, next_visit_due: nextDue });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not complete task.", 500);
  }
}
