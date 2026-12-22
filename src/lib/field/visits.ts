import type { SupabaseClient } from "@supabase/supabase-js";
import { OPEN_TASK_STATUSES, VISIT_GENERATION_HORIZON_DAYS } from "@/lib/field/constants";
import { addDaysUtc, todayUtcDate } from "@/lib/field/dates";
import { instantiateChecklistForTask } from "@/lib/field/checklist";

export type VisitGenerationResult = {
  created: number;
  skipped: number;
  examined: number;
  taskIds: string[];
};

type ScheduleRow = {
  id: string;
  organization_id: string;
  customer_property_id: string;
  cadence_months: number;
  next_due_date: string | null;
};

export async function generateDueVisitTasks(options: {
  supabase: SupabaseClient;
  orgId?: string;
  today?: string;
}): Promise<VisitGenerationResult> {
  const today = options.today ?? todayUtcDate();
  const horizon = addDaysUtc(today, VISIT_GENERATION_HORIZON_DAYS);

  let query = options.supabase
    .from("visit_schedules")
    .select("id, organization_id, customer_property_id, cadence_months, next_due_date")
    .eq("is_active", true)
    .not("next_due_date", "is", null)
    .lte("next_due_date", horizon);

  if (options.orgId) {
    query = query.eq("organization_id", options.orgId);
  }

  const { data: schedules, error } = await query;
  if (error) throw new Error(error.message);

  const result: VisitGenerationResult = {
    created: 0,
    skipped: 0,
    examined: schedules?.length ?? 0,
    taskIds: [],
  };

  for (const schedule of (schedules ?? []) as ScheduleRow[]) {
    const created = await createVisitTaskIfNeeded(options.supabase, schedule);
    if (created) {
      result.created += 1;
      result.taskIds.push(created);
    } else {
      result.skipped += 1;
    }
  }

  return result;
}

async function createVisitTaskIfNeeded(
  supabase: SupabaseClient,
  schedule: ScheduleRow,
): Promise<string | null> {
  const { data: property, error: propertyError } = await supabase
    .from("customer_properties")
    .select("id, full_address, ops_mode, primary_pm_id")
    .eq("id", schedule.customer_property_id)
    .maybeSingle();
  if (propertyError) throw new Error(propertyError.message);
  if (!property) return null;

  const opsMode = property.ops_mode as string | null;
  if (opsMode === "active_letting") return null;

  const taskType = opsMode === "care_only_vacant" ? "inspection_vacant" : "inspection_quarterly";
  const visitKind = opsMode === "care_only_vacant" ? "vacant_care" : "quarterly";

  const { data: openTasks, error: openError } = await supabase
    .from("tasks")
    .select("id")
    .eq("customer_property_id", schedule.customer_property_id)
    .eq("task_type", taskType)
    .in("status", OPEN_TASK_STATUSES)
    .limit(1);
  if (openError) throw new Error(openError.message);
  if ((openTasks ?? []).length > 0) return null;

  let assigneeId = (property.primary_pm_id as string | null) ?? null;
  if (!assigneeId) {
    const { data: assignment } = await supabase
      .from("property_assignments")
      .select("pm_user_id")
      .eq("customer_property_id", schedule.customer_property_id)
      .eq("is_primary", true)
      .is("ends_at", null)
      .maybeSingle();
    assigneeId = assignment?.pm_user_id ?? null;
  }

  const dueDate = schedule.next_due_date ?? todayUtcDate();
  const titlePrefix = taskType === "inspection_vacant" ? "Vacant care visit" : "Quarterly visit";
  const address = property.full_address ? ` · ${property.full_address}` : "";

  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .insert({
      organization_id: schedule.organization_id,
      customer_property_id: schedule.customer_property_id,
      stage_key: taskType,
      task_type: taskType,
      title: `${titlePrefix}${address}`,
      assignee_id: assigneeId,
      status: "open",
      priority: dueDate < todayUtcDate() ? "high" : "normal",
      due_at: `${dueDate}T09:00:00.000Z`,
      scheduled_at: `${dueDate}T09:00:00.000Z`,
      source: "schedule",
    })
    .select("id")
    .single();
  if (taskError) throw new Error(taskError.message);

  await instantiateChecklistForTask({
    supabase,
    orgId: schedule.organization_id,
    taskId: task.id,
    propertyId: schedule.customer_property_id,
    taskType,
    stageKey: taskType,
  });

  const { error: visitError } = await supabase.from("visits").insert({
    organization_id: schedule.organization_id,
    task_id: task.id,
    customer_property_id: schedule.customer_property_id,
    visit_kind: visitKind,
    scheduled_for: `${dueDate}T09:00:00.000Z`,
    counts_as_quarterly: taskType === "inspection_quarterly",
  });
  if (visitError) throw new Error(visitError.message);

  return task.id as string;
}

export function visitKindForTaskType(taskType: string): "quarterly" | "adhoc" | "vacant_care" | "onboarding" | null {
  if (taskType === "inspection_quarterly") return "quarterly";
  if (taskType === "inspection_adhoc") return "adhoc";
  if (taskType === "inspection_vacant") return "vacant_care";
  if (taskType === "onboarding") return "onboarding";
  return null;
}
