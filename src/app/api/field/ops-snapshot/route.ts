import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isOverdue } from "@/lib/field/dates";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadOwnerMap } from "@/lib/field/owners";
import { OPEN_TASK_STATUSES } from "@/lib/field/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;

  try {
    const [{ data: tasks, error: taskError }, { data: properties, error: propertyError }] =
      await Promise.all([
        auth.session.supabase
          .from("tasks")
          .select("id, status, due_at, customer_property_id")
          .eq("organization_id", auth.session.orgId),
        auth.session.supabase
          .from("customer_properties")
          .select("id, customer_id, property_status, ops_mode"),
      ]);
    if (taskError) return jsonError(migrationHint(taskError.message), 500);
    if (propertyError) return jsonError(migrationHint(propertyError.message), 500);

    const owners = await loadOwnerMap(
      auth.session.supabase,
      (properties ?? []).map((row) => row.customer_id).filter(Boolean),
      { slim: true },
    );
    const activeProperties = (properties ?? []).filter((row) => {
      const owner = row.customer_id ? owners.get(row.customer_id) : null;
      return !owner?.archived_at;
    });
    const activeIds = new Set(activeProperties.map((row) => row.id));
    const visibleTasks = (tasks ?? []).filter(
      (task) => !task.customer_property_id || activeIds.has(task.customer_property_id),
    );

    return NextResponse.json({
      openTasks: visibleTasks.filter((task) => (OPEN_TASK_STATUSES as string[]).includes(task.status)).length,
      overdueTasks: visibleTasks.filter((task) => isOverdue(task.due_at, task.status)).length,
      vacantNeedsMode: activeProperties.filter(
        (row) => row.property_status === "Vacant" && !row.ops_mode,
      ).length,
      completedNeedsReview: visibleTasks.filter((task) => task.status === "completed").length,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load snapshot.", 500);
  }
}
