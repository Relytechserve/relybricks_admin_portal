import type { SupabaseClient } from "@supabase/supabase-js";
import { daysVacant, isOverdue } from "@/lib/field/dates";

export type PropertySummary = {
  id: string;
  full_address: string | null;
  city: string | null;
  area: string | null;
  property_bhk: string | null;
  property_sqft: number | null;
  property_furnishing: string | null;
  property_status: string | null;
  ops_mode: string | null;
  vacant_since: string | null;
  zone_id: string | null;
  primary_pm_id: string | null;
  next_visit_due: string | null;
  visit_cadence_months: number | null;
  days_vacant: number | null;
  customer_id?: string | null;
  target_rent?: number | null;
  rental_value?: number | null;
};

const PROPERTY_SUMMARY_SELECT =
  "id, customer_id, full_address, city, area, property_bhk, property_sqft, property_furnishing, property_status, ops_mode, vacant_since, zone_id, primary_pm_id, next_visit_due, visit_cadence_months, target_rent, rental_value";

export async function loadPropertyMap(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, PropertySummary>> {
  const map = new Map<string, PropertySummary>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return map;

  const { data, error } = await supabase
    .from("customer_properties")
    .select(PROPERTY_SUMMARY_SELECT)
    .in("id", unique);
  if (error) throw new Error(error.message);

  for (const row of data ?? []) {
    map.set(row.id, {
      ...row,
      days_vacant: daysVacant(row.vacant_since),
    });
  }
  return map;
}

export async function loadKeyMap(supabase: SupabaseClient, propertyIds: string[]) {
  const map = new Map<string, { holder_type: string; holder_name: string | null; copies_count: number }>();
  const unique = Array.from(new Set(propertyIds.filter(Boolean)));
  if (unique.length === 0) return map;
  const { data, error } = await supabase
    .from("key_custody")
    .select("customer_property_id, holder_type, holder_name, copies_count")
    .in("customer_property_id", unique);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    map.set(row.customer_property_id, row);
  }
  return map;
}

export function withTaskFlags<T extends { due_at: string | null; status: string }>(task: T) {
  return {
    ...task,
    overdue: isOverdue(task.due_at, task.status),
  };
}

export { PROPERTY_SUMMARY_SELECT };
