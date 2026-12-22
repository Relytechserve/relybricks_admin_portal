import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";
import {
  appliancesToPropertyMaster,
  inspectionSummaryColumns,
  isInspectionTaskType,
  normalizeInspectionData,
  visitKindForInspection,
} from "@/lib/field/inspection-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type InspectionBody = {
  inspection_data?: unknown;
  sync_appliances?: boolean;
  override?: boolean;
  override_reason?: string;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = (await readJson<InspectionBody>(request)) ?? {};

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    if (!isInspectionTaskType(task.task_type)) {
      return jsonError("Inspection form is only used on visit, handover, and move-out tasks.", 400);
    }
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: "save inspection",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);
    if (!task.customer_property_id) return jsonError("Attach a property before saving the inspection.", 400);

    const { data: property } = await auth.session.supabase
      .from("customer_properties")
      .select("appliances")
      .eq("id", task.customer_property_id)
      .maybeSingle();

    const inspection = normalizeInspectionData(body.inspection_data, property?.appliances);
    const summary = inspectionSummaryColumns(inspection);

    const { data: existing } = await auth.session.supabase
      .from("visits")
      .select("id")
      .eq("task_id", task.id)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await auth.session.supabase.from("visits").update(summary).eq("id", existing.id);
      if (error) return jsonError(migrationHint(error.message), 500);
    } else {
      const { error } = await auth.session.supabase.from("visits").insert({
        organization_id: auth.session.orgId,
        task_id: task.id,
        customer_property_id: task.customer_property_id,
        visit_kind: visitKindForInspection(task.task_type),
        ...summary,
      });
      if (error) return jsonError(migrationHint(error.message), 500);
    }

    if (body.sync_appliances) {
      const { error } = await auth.session.supabase
        .from("customer_properties")
        .update({ appliances: appliancesToPropertyMaster(inspection.appliances) })
        .eq("id", task.customer_property_id);
      if (error) return jsonError(migrationHint(error.message), 500);
    }

    const { data: visit } = await auth.session.supabase
      .from("visits")
      .select("*")
      .eq("task_id", task.id)
      .maybeSingle();

    return NextResponse.json({ visit, inspection_data: inspection });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not save inspection.", 500);
  }
}
