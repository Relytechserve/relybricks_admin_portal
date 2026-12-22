import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError, readJson } from "@/lib/field/http";
import { displayReuseValue } from "@/lib/field/reuse";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OUTCOMES = ["pending", "pass", "issue", "na", "skipped_exception"] as const;

type PatchBody = {
  is_done?: boolean;
  value?: string | null;
  outcome?: string;
  note?: string | null;
  exception_reason?: string | null;
  override?: boolean;
  override_reason?: string;
};

export async function PATCH(
  request: Request,
  { params }: { params: { id: string; itemId: string } },
) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id) || !isUuid(params.itemId)) return jsonError("Invalid id.", 400);

  const body = await readJson<PatchBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: "checklist",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);

    const updates: Record<string, unknown> = {};
    if (body.value !== undefined) updates.value = displayReuseValue(body.value);
    if (body.note !== undefined) updates.note = body.note;
    if (body.exception_reason !== undefined) updates.exception_reason = body.exception_reason;
    if (body.outcome !== undefined) {
      if (!(OUTCOMES as readonly string[]).includes(body.outcome)) {
        return jsonError("Invalid checklist outcome.", 400);
      }
      if (
        (body.outcome === "skipped_exception" || body.outcome === "na") &&
        !(body.exception_reason ?? "").trim()
      ) {
        return jsonError("Give a short reason for skip or N/A.", 400);
      }
      updates.outcome = body.outcome;
      const done = body.outcome === "pass" || body.outcome === "na" || body.outcome === "skipped_exception";
      updates.is_done = done;
      updates.done_by = done ? auth.session.user.id : null;
      updates.done_at = done ? new Date().toISOString() : null;
    } else if (typeof body.is_done === "boolean") {
      updates.is_done = body.is_done;
      updates.outcome = body.is_done ? "pass" : "pending";
      updates.done_by = body.is_done ? auth.session.user.id : null;
      updates.done_at = body.is_done ? new Date().toISOString() : null;
    }

    const { data, error } = await auth.session.supabase
      .from("task_checklist_items")
      .update(updates)
      .eq("id", params.itemId)
      .eq("task_id", task.id)
      .select("*")
      .single();
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ item: { ...data, value: displayReuseValue(data.value) } });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not update checklist item.", 500);
  }
}
