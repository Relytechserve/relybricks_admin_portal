import { cache } from "react";
import type { FieldSession } from "@/lib/require-field-session";

export const assignedPropertyIds = cache(async (session: FieldSession): Promise<string[]> => {
  const { data, error } = await session.supabase
    .from("property_assignments")
    .select("customer_property_id")
    .eq("organization_id", session.orgId)
    .eq("pm_user_id", session.user.id)
    .is("ends_at", null);

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.customer_property_id as string);
});

export async function canAccessProperty(session: FieldSession, propertyId: string): Promise<boolean> {
  if (session.isOps) return true;
  const ids = await assignedPropertyIds(session);
  if (ids.includes(propertyId)) return true;

  const [{ data }, { data: assignedTask }] = await Promise.all([
    session.supabase
      .from("customer_properties")
      .select("id")
      .eq("id", propertyId)
      .eq("primary_pm_id", session.user.id)
      .maybeSingle(),
    session.supabase
      .from("tasks")
      .select("id")
      .eq("customer_property_id", propertyId)
      .eq("assignee_id", session.user.id)
      .limit(1)
      .maybeSingle(),
  ]);
  return !!data || !!assignedTask;
}

export async function canAccessTask(
  session: FieldSession,
  task: { assignee_id: string | null; customer_property_id: string | null; organization_id: string },
): Promise<boolean> {
  if (task.organization_id !== session.orgId) return false;
  if (session.isOps) return true;
  if (task.assignee_id === session.user.id) return true;
  if (task.customer_property_id) {
    return canAccessProperty(session, task.customer_property_id);
  }
  return false;
}

export async function loadTaskForSession(session: FieldSession, taskId: string) {
  const { data, error } = await session.supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .eq("organization_id", session.orgId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const allowed = await canAccessTask(session, data);
  if (!allowed) return null;
  return data;
}
