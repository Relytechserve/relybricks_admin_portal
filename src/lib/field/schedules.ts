import type { SupabaseClient } from "@supabase/supabase-js";
import type { OpsMode } from "@/lib/field/constants";
import { addMonthsUtc, todayIstDate } from "@/lib/field/dates";

export function cadenceForOpsMode(
  opsMode: OpsMode | null | undefined,
  visitCadenceMonths: number | null | undefined,
): number | null {
  if (opsMode === "rented") return 3;
  if (opsMode === "care_only_vacant") {
    if (visitCadenceMonths === 1 || visitCadenceMonths === 2) return visitCadenceMonths;
    return 1;
  }
  return null;
}

export async function syncVisitSchedule(options: {
  supabase: SupabaseClient;
  orgId: string;
  propertyId: string;
  opsMode: OpsMode | null;
  visitCadenceMonths: number | null;
  nextVisitDue: string | null;
}): Promise<void> {
  const cadence = cadenceForOpsMode(options.opsMode, options.visitCadenceMonths);
  const { data: existing } = await options.supabase
    .from("visit_schedules")
    .select("id, next_due_date, cadence_months")
    .eq("customer_property_id", options.propertyId)
    .eq("is_active", true)
    .maybeSingle();

  if (!cadence) {
    if (existing?.id) {
      const { error } = await options.supabase
        .from("visit_schedules")
        .update({ is_active: false })
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
    }
    return;
  }

  const nextDue =
    options.nextVisitDue ||
    existing?.next_due_date ||
    addMonthsUtc(todayIstDate(), cadence);

  if (existing?.id) {
    const { error } = await options.supabase
      .from("visit_schedules")
      .update({
        cadence_months: cadence,
        next_due_date: nextDue,
        is_active: true,
      })
      .eq("id", existing.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await options.supabase.from("visit_schedules").insert({
      organization_id: options.orgId,
      customer_property_id: options.propertyId,
      cadence_months: cadence,
      anchor_date: todayIstDate(),
      next_due_date: nextDue,
      is_active: true,
    });
    if (error) throw new Error(error.message);
  }

  const { error: propertyError } = await options.supabase
    .from("customer_properties")
    .update({
      visit_cadence_months: cadence,
      next_visit_due: nextDue,
    })
    .eq("id", options.propertyId);
  if (propertyError) throw new Error(propertyError.message);
}

export async function advanceVisitScheduleAfterCompletion(options: {
  supabase: SupabaseClient;
  propertyId: string;
  completedOn: string;
}): Promise<string | null> {
  const { data: schedule } = await options.supabase
    .from("visit_schedules")
    .select("id, cadence_months")
    .eq("customer_property_id", options.propertyId)
    .eq("is_active", true)
    .maybeSingle();

  if (!schedule?.id) return null;
  const nextDue = addMonthsUtc(options.completedOn, schedule.cadence_months);
  const { error } = await options.supabase
    .from("visit_schedules")
    .update({ next_due_date: nextDue, anchor_date: options.completedOn })
    .eq("id", schedule.id);
  if (error) throw new Error(error.message);

  const { error: propertyError } = await options.supabase
    .from("customer_properties")
    .update({ next_visit_due: nextDue })
    .eq("id", options.propertyId);
  if (propertyError) throw new Error(propertyError.message);
  return nextDue;
}
