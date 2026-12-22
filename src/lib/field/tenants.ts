import type { SupabaseClient } from "@supabase/supabase-js";

export type TenantContact = {
  tenancy_id: string;
  tenant_id: string;
  full_name: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  start_date: string | null;
  end_date: string | null;
  rent_amount: number | null;
  status: string;
};

export function canWriteTenantContact(session: { isOps: boolean }): boolean {
  return session.isOps === true;
}

export function canReadTenantContact(session: {
  isOps: boolean;
  isFieldPm: boolean;
  assignedOrTaskProperty: boolean;
}): boolean {
  if (session.isOps) return true;
  return session.isFieldPm && session.assignedOrTaskProperty;
}

export function propertyNeedsTenantHint(property: {
  property_status?: string | null;
  ops_mode?: string | null;
} | null): boolean {
  if (!property) return false;
  const status = (property.property_status ?? "").toLowerCase();
  return status === "occupied" || property.ops_mode === "rented";
}

export async function loadActiveTenantMap(
  supabase: SupabaseClient,
  propertyIds: string[],
): Promise<Map<string, TenantContact>> {
  const map = new Map<string, TenantContact>();
  const unique = Array.from(new Set(propertyIds.filter(Boolean)));
  if (unique.length === 0) return map;

  const { data: tenancies, error } = await supabase
    .from("tenancies")
    .select("id, tenant_id, customer_property_id, start_date, end_date, rent_amount, status, updated_at")
    .in("customer_property_id", unique)
    .neq("status", "ended")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);

  const chosen = new Map<string, (typeof tenancies)[number]>();
  for (const row of tenancies ?? []) {
    const current = chosen.get(row.customer_property_id);
    if (!current || (row.status === "active" && current.status !== "active")) {
      chosen.set(row.customer_property_id, row);
    }
  }

  const tenantIds = Array.from(new Set(Array.from(chosen.values()).map((row) => row.tenant_id)));
  if (tenantIds.length === 0) return map;
  const { data: tenants, error: tenantError } = await supabase
    .from("tenants")
    .select("id, full_name, phone, whatsapp, email")
    .in("id", tenantIds);
  if (tenantError) throw new Error(tenantError.message);
  const tenantMap = new Map((tenants ?? []).map((row) => [row.id, row]));

  chosen.forEach((tenancy, propertyId) => {
    const tenant = tenantMap.get(tenancy.tenant_id);
    if (!tenant) return;
    map.set(propertyId, {
      tenancy_id: tenancy.id,
      tenant_id: tenant.id,
      full_name: tenant.full_name,
      phone: tenant.phone,
      whatsapp: tenant.whatsapp,
      email: tenant.email,
      start_date: tenancy.start_date,
      end_date: tenancy.end_date,
      rent_amount: tenancy.rent_amount == null ? null : Number(tenancy.rent_amount),
      status: tenancy.status,
    });
  });
  return map;
}

export async function loadActiveTenant(
  supabase: SupabaseClient,
  propertyId: string,
): Promise<TenantContact | null> {
  const map = await loadActiveTenantMap(supabase, [propertyId]);
  return map.get(propertyId) ?? null;
}
