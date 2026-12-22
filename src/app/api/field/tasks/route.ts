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
import { splitMyDayTasks } from "@/lib/field/dates";
import { loadKeyMap, loadPropertyMap, withTaskFlags } from "@/lib/field/enrich";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { loadOwnerMap } from "@/lib/field/owners";
import { loadActiveTenantMap } from "@/lib/field/tenants";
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
    const review = url.searchParams.get("review") === "1";

    if (review) {
      query = query.eq("status", "completed");
    } else if (status && (TASK_STATUSES as readonly string[]).includes(status)) {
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
      const split = splitMyDayTasks(tasks);
      tasks = [...split.today, ...split.overdue];
    }

    const propertyIds = tasks
      .map((task) => task.customer_property_id)
      .filter((id): id is string => !!id);
    const properties = await loadPropertyMap(session.supabase, propertyIds);
    const keys = await loadKeyMap(session.supabase, propertyIds);
    const owners = await loadOwnerMap(
      session.supabase,
      Array.from(properties.values())
        .map((property) => property.customer_id)
        .filter((id): id is string => !!id),
    );
    let tenants = new Map<string, { full_name: string }>();
    try {
      tenants = await loadActiveTenantMap(session.supabase, propertyIds);
    } catch {
      tenants = new Map();
    }

    const { data: staff } = await session.supabase
      .from("org_members")
      .select("user_id, display_name")
      .eq("organization_id", session.orgId);
    const staffNames = new Map((staff ?? []).map((row) => [row.user_id, row.display_name]));

    const photoCounts = new Map<string, number>();
    if (review && tasks.length > 0) {
      const { data: attachments } = await session.supabase
        .from("task_attachments")
        .select("task_id, kind")
        .in(
          "task_id",
          tasks.map((task) => task.id),
        );
      for (const attachment of attachments ?? []) {
        if (attachment.kind !== "photo") continue;
        photoCounts.set(attachment.task_id, (photoCounts.get(attachment.task_id) ?? 0) + 1);
      }
    }

    const visible = tasks
      .map((task) => {
        const property = task.customer_property_id ? properties.get(task.customer_property_id) ?? null : null;
        const owner = property?.customer_id ? owners.get(property.customer_id) ?? null : null;
        return {
          ...task,
          property,
          owner,
          owner_name: owner?.name ?? null,
          tenant_name: task.customer_property_id ? tenants.get(task.customer_property_id)?.full_name ?? null : null,
          keys: task.customer_property_id ? keys.get(task.customer_property_id) ?? null : null,
          assignee_name: task.assignee_id ? staffNames.get(task.assignee_id) ?? "Staff" : "Unassigned",
          photo_count: photoCounts.get(task.id) ?? 0,
        };
      })
      .filter((task) => !task.owner?.archived_at);

    return NextResponse.json({ tasks: visible });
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
