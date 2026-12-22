import type { SupabaseClient } from "@supabase/supabase-js";
import { TASK_TYPE_TO_STAGE, type StageKey, type TaskType } from "@/lib/field/constants";
import { displayReuseValue, reuseValueForSource } from "@/lib/field/reuse";
import { remainingBlockers, skippedBlockerCount } from "@/lib/field/execution";

type TemplateItem = {
  label: string;
  item_type: string;
  is_blocker: boolean;
  reuse_source: string | null;
  position: number;
};

export function shouldAdvanceStageOnTaskComplete(taskType: string, stageKey: string | null): boolean {
  if (!stageKey) return false;
  if (taskType === "inspection_adhoc") return false;
  return true;
}

export async function instantiateChecklistForTask(options: {
  supabase: SupabaseClient;
  orgId: string;
  taskId: string;
  propertyId: string | null;
  taskType: TaskType;
  stageKey: string | null;
}): Promise<{ stageKey: string | null; itemCount: number }> {
  const { supabase, orgId, taskId, propertyId, taskType } = options;
  const stageKey =
    taskType === "inspection_adhoc"
      ? null
      : ((options.stageKey as StageKey | null) || TASK_TYPE_TO_STAGE[taskType] || null);

  if (!stageKey && taskType !== "inspection_adhoc") return { stageKey: null, itemCount: 0 };

  const templateStage = stageKey ?? (taskType === "inspection_adhoc" ? "inspection_quarterly" : null);
  if (!templateStage) return { stageKey, itemCount: 0 };

  const { data: template } = await supabase
    .from("workflow_templates")
    .select("id")
    .eq("organization_id", orgId)
    .eq("stage_key", templateStage)
    .eq("is_active", true)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!template?.id) {
    if (propertyId && stageKey) await activateStageIfNeeded(supabase, orgId, propertyId, stageKey);
    return { stageKey, itemCount: 0 };
  }

  const { data: items, error } = await supabase
    .from("workflow_template_items")
    .select("label, item_type, is_blocker, reuse_source, position")
    .eq("template_id", template.id)
    .order("position", { ascending: true });

  if (error) throw new Error(error.message);
  const templateItems = (items ?? []) as TemplateItem[];

  let property: Record<string, unknown> | null = null;
  let keys: Record<string, unknown> | null = null;
  if (propertyId) {
    const [{ data: propertyRow }, { data: keyRow }] = await Promise.all([
      supabase
        .from("customer_properties")
        .select(
          "full_address, city, area, property_bhk, property_sqft, property_furnishing, amenities, appliances, owner_preferences, target_rent, rental_value",
        )
        .eq("id", propertyId)
        .maybeSingle(),
      supabase
        .from("key_custody")
        .select("holder_type, holder_name, copies_count")
        .eq("customer_property_id", propertyId)
        .maybeSingle(),
    ]);
    property = propertyRow;
    keys = keyRow;
  }

  if (templateItems.length > 0) {
    const rows = templateItems.map((item) => ({
      organization_id: orgId,
      task_id: taskId,
      label: item.label,
      item_type: item.item_type,
      is_blocker: item.is_blocker,
      reuse_source: item.reuse_source,
      value: displayReuseValue(reuseValueForSource(item.reuse_source, property, keys)),
      is_done: false,
      sort_order: item.position,
      outcome: "pending",
    }));

    const { error: insertError } = await supabase.from("task_checklist_items").insert(rows);
    if (insertError) throw new Error(insertError.message);
  }

  if (propertyId && stageKey) {
    await activateStageIfNeeded(supabase, orgId, propertyId, stageKey);
  }

  return { stageKey, itemCount: templateItems.length };
}

export async function activateStageIfNeeded(
  supabase: SupabaseClient,
  orgId: string,
  propertyId: string,
  stageKey: string,
): Promise<void> {
  const { data: existing } = await supabase
    .from("property_stages")
    .select("id, status, started_at")
    .eq("customer_property_id", propertyId)
    .eq("stage_key", stageKey)
    .maybeSingle();

  if (!existing) {
    await supabase.from("property_stages").insert({
      organization_id: orgId,
      customer_property_id: propertyId,
      stage_key: stageKey,
      status: "in_progress",
      started_at: new Date().toISOString(),
    });
    return;
  }

  if (existing.status === "completed" || existing.status === "skipped") return;
  if (existing.status === "in_progress") return;

  await supabase
    .from("property_stages")
    .update({
      status: "in_progress",
      started_at: existing.started_at ?? new Date().toISOString(),
    })
    .eq("id", existing.id);
}

export async function blockersRemaining(
  supabase: SupabaseClient,
  taskId: string,
): Promise<number> {
  const [{ data, error }, { count }] = await Promise.all([
    supabase.from("task_checklist_items").select("id, is_blocker, is_done, item_type, outcome, exception_reason").eq("task_id", taskId),
    supabase
      .from("task_attachments")
      .select("id", { count: "exact", head: true })
      .eq("task_id", taskId)
      .eq("kind", "photo"),
  ]);
  if (error) throw new Error(error.message);
  const photoCount = count ?? 0;
  return remainingBlockers(data ?? [], photoCount);
}

export async function skippedBlockers(
  supabase: SupabaseClient,
  taskId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("task_checklist_items")
    .select("is_blocker, outcome")
    .eq("task_id", taskId);
  if (error) throw new Error(error.message);
  return skippedBlockerCount(data ?? []);
}
