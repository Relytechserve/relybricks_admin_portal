import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    if (task.status === "completed" || task.status === "cancelled") {
      return jsonError("This task is already closed.", 400);
    }

    const startedAt = task.started_at ?? new Date().toISOString();
    const { data, error } = await auth.session.supabase
      .from("tasks")
      .update({ status: "in_progress", started_at: startedAt })
      .eq("id", task.id)
      .select("*")
      .single();
    if (error) return jsonError(error.message, 500);

    await auth.session.supabase
      .from("visits")
      .update({ started_at: startedAt })
      .eq("task_id", task.id)
      .is("started_at", null);

    return NextResponse.json({ task: data });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not start task.", 500);
  }
}
