import { NextResponse } from "next/server";
import { requireFieldSession, requireOpsSession } from "@/lib/require-field-session";
import {
  TASK_PRIORITIES,
  TASK_TYPES,
  TASK_TYPE_TO_STAGE,
  type TaskPriority,
  type TaskType,
} from "@/lib/field/constants";
import { instantiateChecklistForTask } from "@/lib/field/checklist";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { loadOwnerMap } from "@/lib/field/owners";
import { visitKindForTaskType } from "@/lib/field/visits";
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
    return NextResponse.json({ tasks });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load tasks.", 500);
  }
}

type CreateTaskBody = {
  customer_property_id?: string;
  task_type?: string;
  stage_key?: string | null;
  title?: string;
  assignee_id?: string | null;
  due_at?: string | null;
  scheduled_at?: string | null;
  priority?: string;
  internal_notes?: string | null;
};

export async function POST(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;

  const body = await readJson<CreateTaskBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);

  const taskType = body.task_type as TaskType;
  if (!(TASK_TYPES as readonly string[]).includes(taskType)) {
    return jsonError("Invalid task type.", 400);
  }
  const title = (body.title ?? "").trim();
  if (!title) return jsonError("Title is required.", 400);

  const propertyId = body.customer_property_id?.trim() || null;
  if (propertyId && !isUuid(propertyId)) return jsonError("Invalid property id.", 400);
  if (!propertyId && taskType !== "follow_up") {
    return jsonError("Choose a property for this task.", 400);
  }

  const priority = (body.priority ?? "normal") as TaskPriority;
  if (!(TASK_PRIORITIES as readonly string[]).includes(priority)) {
    return jsonError("Invalid priority.", 400);
  }

  const stageKey =
    taskType === "inspection_adhoc" ? null : body.stage_key || TASK_TYPE_TO_STAGE[taskType] || null;

  try {
    let assigneeId = body.assignee_id || null;
    if (!assigneeId && propertyId) {
      const { data: property } = await session.supabase
        .from("customer_properties")
        .select("primary_pm_id, customer_id")
        .eq("id", propertyId)
        .maybeSingle();
      assigneeId = property?.primary_pm_id ?? null;
      if (property?.customer_id) {
        const owners = await loadOwnerMap(session.supabase, [property.customer_id]);
        if (owners.get(property.customer_id)?.archived_at) {
          return jsonError("Archived owners are hidden from field operations.", 400);
        }
      }
    }

    const { data: task, error } = await session.supabase
      .from("tasks")
      .insert({
        organization_id: session.orgId,
        customer_property_id: propertyId,
        stage_key: stageKey,
        task_type: taskType,
        title,
        assignee_id: assigneeId,
        status: "open",
        priority,
        due_at: body.due_at || null,
        scheduled_at: body.scheduled_at || null,
        internal_notes: body.internal_notes || null,
        source: "manual",
      })
      .select("*")
      .single();
    if (error) return jsonError(migrationHint(error.message), 500);

    const checklist = await instantiateChecklistForTask({
      supabase: session.supabase,
      orgId: session.orgId,
      taskId: task.id,
      propertyId,
      taskType,
      stageKey,
    });

    const visitKind = visitKindForTaskType(taskType);
    if (visitKind && propertyId) {
      await session.supabase.from("visits").insert({
        organization_id: session.orgId,
        task_id: task.id,
        customer_property_id: propertyId,
        visit_kind: visitKind,
        scheduled_for: body.scheduled_at || body.due_at || null,
        counts_as_quarterly: visitKind === "quarterly",
      });
    }

    return NextResponse.json({ task, checklist }, { status: 201 });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not create task.", 500);
  }
}
