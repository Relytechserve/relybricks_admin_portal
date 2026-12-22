import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError, readJson } from "@/lib/field/http";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = (await readJson<{ override?: boolean; override_reason?: string }>(request)) ?? {};

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: "start",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);

    const startedAt = task.started_at ?? new Date().toISOString();
    const [{ data, error }] = await Promise.all([
      auth.session.supabase
        .from("tasks")
        .update({ status: "in_progress", started_at: startedAt })
        .eq("id", task.id)
        .select("*")
        .single(),
      auth.session.supabase
        .from("visits")
        .update({ started_at: startedAt })
        .eq("task_id", task.id)
        .is("started_at", null),
    ]);
    if (error) return jsonError(error.message, 500);

    return NextResponse.json({ task: data });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not start task.", 500);
  }
}
