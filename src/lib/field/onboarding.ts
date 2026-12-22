import type { SupabaseClient } from "@supabase/supabase-js";
import { OPEN_TASK_STATUSES } from "@/lib/field/constants";
import { instantiateChecklistForTask, activateStageIfNeeded } from "@/lib/field/checklist";

export async function startOnboardingForProperty(options: {
  supabase: SupabaseClient;
  orgId: string;
  propertyId: string;
}): Promise<{ taskId: string; created: boolean }> {
  const { supabase, orgId, propertyId } = options;

  await activateStageIfNeeded(supabase, orgId, propertyId, "onboarding");

  const { data: existing } = await supabase
    .from("tasks")
    .select("id")
    .eq("organization_id", orgId)
    .eq("customer_property_id", propertyId)
    .eq("task_type", "onboarding")
    .in("status", OPEN_TASK_STATUSES)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return { taskId: existing.id, created: false };
  }

  const { data: property } = await supabase
    .from("customer_properties")
    .select("full_address, area, primary_pm_id")
    .eq("id", propertyId)
    .maybeSingle();

  const place = property?.area || property?.full_address || "property";
  const { data: task, error } = await supabase
    .from("tasks")
    .insert({
      organization_id: orgId,
      customer_property_id: propertyId,
      stage_key: "onboarding",
      task_type: "onboarding",
      title: `Onboarding — ${place}`,
      assignee_id: property?.primary_pm_id ?? null,
      status: "open",
      priority: "normal",
      source: "manual",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await instantiateChecklistForTask({
    supabase,
    orgId,
    taskId: task.id,
    propertyId,
    taskType: "onboarding",
    stageKey: "onboarding",
  });

  return { taskId: task.id, created: true };
}
