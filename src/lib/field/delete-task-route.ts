import { NextResponse } from "next/server";
import { requireOrgAdminSession } from "@/lib/require-field-session";
import { deleteTaskForSession } from "@/lib/field/delete-task-session";
import { isUuid, jsonError, migrationHint } from "@/lib/field/http";

export async function deleteTaskRouteResponse(taskId: string) {
  const auth = await requireOrgAdminSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(taskId)) return jsonError("Invalid task id.", 400);

  try {
    const result = await deleteTaskForSession(auth.session, taskId);
    if (!result.ok) return jsonError(result.error, result.status);
    return NextResponse.json({ ok: true, id: result.task.id });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not delete task.", 500);
  }
}
