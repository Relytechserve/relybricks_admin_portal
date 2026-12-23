import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { canDeleteTasks } from "@/lib/field/delete-task";
import { deleteTaskRouteResponse } from "@/lib/field/delete-task-route";
import { isUuid, jsonError, migrationHint } from "@/lib/field/http";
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

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  return deleteTaskRouteResponse(params.id);
}
