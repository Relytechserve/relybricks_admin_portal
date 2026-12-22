import { NextResponse } from "next/server";
import { requireFieldSession, requireOpsSession } from "@/lib/require-field-session";
import { assignedPropertyIds } from "@/lib/field/access";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  TASK_TYPE_TO_STAGE,
  type TaskPriority,
  type TaskType,
} from "@/lib/field/constants";
import { instantiateChecklistForTask } from "@/lib/field/checklist";
import { isOverdue, isTodayStamp, todayUtcDate } from "@/lib/field/dates";
import { loadKeyMap, loadPropertyMap, withTaskFlags } from "@/lib/field/enrich";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { visitKindForTaskType } from "@/lib/field/visits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  const { session } = auth;
  const url = new URL(request.url);

  try {
    let query = session.supabase
      .from("tasks")
      .select("*")
      .eq("organization_id", session.orgId)
      .order("due_at", { ascending: true, nullsFirst: false });

    const status = url.searchParams.get("status");
    const type = url.searchParams.get("type");
    const overdue = url.searchParams.get("overdue") === "1";
    const mine = url.searchParams.get("mine") === "1";
    const view = url.searchParams.get("view");

    if (status && (TASK_STATUSES as readonly string[]).includes(status)) {
      query = query.eq("status", status);
    }
    if (type && (TASK_TYPES as readonly string[]).includes(type)) {
      query = query.eq("task_type", type);
    }
    if (mine) {
      query = query.eq("assignee_id", session.user.id);
    } else if (session.isFieldPm) {
      const propertyIds = await assignedPropertyIds(session);
      if (propertyIds.length === 0) {
        query = query.eq("assignee_id", session.user.id);
      } else {
        query = query.or(
          `assignee_id.eq.${session.user.id},customer_property_id.in.(${propertyIds.join(",")})`,
        );
      }
    }

    const { data, error } = await query;
    if (error) return jsonError(migrationHint(error.message), 500);

    let tasks = (data ?? []).map(withTaskFlags);
    if (overdue) tasks = tasks.filter((task) => task.overdue);

    if (view === "myday") {
      const today = todayUtcDate();
      const todayTasks = tasks.filter((task) => {
        if (task.status === "completed" || task.status === "cancelled") return false;
        return (
          task.status === "in_progress" ||
          isTodayStamp(task.scheduled_at, today) ||
          isTodayStamp(task.due_at, today)
        );
      });
      const overdueTasks = tasks.filter(
        (task) =>
          task.status !== "completed" &&
          task.status !== "cancelled" &&
          isOverdue(task.due_at, task.status) &&
          !todayTasks.some((todayTask) => todayTask.id === task.id),
      );
      tasks = [...todayTasks, ...overdueTasks];
    }

    const propertyIds = tasks
      .map((task) => task.customer_property_id)
      .filter((id): id is string => !!id);
    const properties = await loadPropertyMap(session.supabase, propertyIds);
    const keys = await loadKeyMap(session.supabase, propertyIds);

    return NextResponse.json({
      tasks: tasks.map((task) => ({
        ...task,
        property: task.customer_property_id ? properties.get(task.customer_property_id) ?? null : null,
        keys: task.customer_property_id ? keys.get(task.customer_property_id) ?? null : null,
      })),
    });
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

  const priority = (body.priority ?? "normal") as TaskPriority;
  if (!(TASK_PRIORITIES as readonly string[]).includes(priority)) {
    return jsonError("Invalid priority.", 400);
  }

  const stageKey = body.stage_key || TASK_TYPE_TO_STAGE[taskType] || null;

  try {
    const { data: task, error } = await session.supabase
      .from("tasks")
      .insert({
        organization_id: session.orgId,
        customer_property_id: propertyId,
        stage_key: stageKey,
        task_type: taskType,
        title,
        assignee_id: body.assignee_id || null,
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
