import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError, readJson } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PatchBody = {
  is_done?: boolean;
  value?: string | null;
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

    const updates: Record<string, unknown> = {};
    if (body.value !== undefined) updates.value = body.value;
    if (typeof body.is_done === "boolean") {
      updates.is_done = body.is_done;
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
    return NextResponse.json({ item: data });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not update checklist item.", 500);
  }
}
