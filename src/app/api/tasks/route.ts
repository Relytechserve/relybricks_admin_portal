import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { canDeleteTasks } from "@/lib/field/delete-task";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadFieldTasks } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);

  try {
    const tasks = await loadFieldTasks(auth.session, {
      status: url.searchParams.get("status"),
      type: url.searchParams.get("type"),
      overdue: url.searchParams.get("overdue") === "1",
      mine: url.searchParams.get("mine") === "1",
      view: url.searchParams.get("view"),
      review: url.searchParams.get("review") === "1",
    });
    return NextResponse.json({
      tasks,
      canDelete: canDeleteTasks(auth.session.orgRole),
      orgRole: auth.session.orgRole,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load tasks.", 500);
  }
}
