import type { SupabaseClient } from "@supabase/supabase-js";
import { TASK_TYPE_TO_STAGE, type StageKey, type TaskType } from "@/lib/field/constants";
import { reuseValueForSource } from "@/lib/field/reuse";

type TemplateItem = {
  label: string;
  item_type: string;
  is_blocker: boolean;
  reuse_source: string | null;
  position: number;
};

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
    (options.stageKey as StageKey | null) || TASK_TYPE_TO_STAGE[taskType] || null;

  if (!stageKey) return { stageKey: null, itemCount: 0 };

  const { data: template } = await supabase
    .from("workflow_templates")
    .select("id")
    .eq("organization_id", orgId)
    .eq("stage_key", stageKey)
    .eq("is_active", true)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!template?.id) return { stageKey, itemCount: 0 };

  const { data: items, error } = await supabase
    .from("workflow_template_items")
    .select("label, item_type, is_blocker, reuse_source, position")
    .eq("template_id", template.id)
    .order("position", { ascending: true });

  if (error) throw new Error(error.message);
  const templateItems = (items ?? []) as TemplateItem[];
  if (templateItems.length === 0) return { stageKey, itemCount: 0 };

  let property: Record<string, unknown> | null = null;
  let keys: Record<string, unknown> | null = null;
  if (propertyId) {
    const { data: propertyRow } = await supabase
      .from("customer_properties")
      .select(
        "full_address, city, area, property_bhk, property_sqft, property_furnishing, amenities, appliances, owner_preferences, target_rent",
      )
      .eq("id", propertyId)
      .maybeSingle();
    property = propertyRow;
    const { data: keyRow } = await supabase
      .from("key_custody")
      .select("holder_type, holder_name, copies_count")
      .eq("customer_property_id", propertyId)
      .maybeSingle();
    keys = keyRow;
  }

  const rows = templateItems.map((item) => ({
    organization_id: orgId,
    task_id: taskId,
    label: item.label,
    item_type: item.item_type,
    is_blocker: item.is_blocker,
    reuse_source: item.reuse_source,
    value: reuseValueForSource(item.reuse_source, property, keys),
    is_done: false,
  }));

  const { error: insertError } = await supabase.from("task_checklist_items").insert(rows);
  if (insertError) throw new Error(insertError.message);

  if (propertyId) {
    await supabase.from("property_stages").upsert(
      {
        organization_id: orgId,
        customer_property_id: propertyId,
        stage_key: stageKey,
        status: "in_progress",
        started_at: new Date().toISOString(),
      },
      { onConflict: "customer_property_id,stage_key" },
    );
  }

  return { stageKey, itemCount: rows.length };
}

export async function blockersRemaining(
  supabase: SupabaseClient,
  taskId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("task_checklist_items")
    .select("id, is_blocker, is_done")
    .eq("task_id", taskId);
  if (error) throw new Error(error.message);
  return (data ?? []).filter((item) => item.is_blocker && !item.is_done).length;
}
