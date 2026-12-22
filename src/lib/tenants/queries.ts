import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOwnerMap } from "@/lib/field/owners";
import { propertyAddressLine } from "@/lib/field/property-label";
import {
  portalStatus,
  type PortalStatus,
  type RentStatus,
  type TenancyStatus,
} from "@/lib/tenants/lifecycle";

export const RENT_PROOFS_BUCKET = "rent-proofs";
export const SIGNED_URL_SECONDS = 60 * 60;

export type PropertyOption = {
  id: string;
  customer_id: string | null;
  full_address: string | null;
  city: string | null;
  area: string | null;
  property_bhk: string | null;
  property_status: string | null;
  ops_mode: string | null;
  owner_name: string | null;
};

export type TenancyListRow = {
  tenancy_id: string;
  tenant_id: string;
  customer_property_id: string;
  tenant_name: string;
  tenant_email: string | null;
  tenant_phone: string | null;
  tenant_whatsapp: string | null;
  invited_at: string | null;
  activated_at: string | null;
  auth_user_id: string | null;
  portal_status: PortalStatus;
  owner_name: string;
  property_address: string;
  rent_amount: number | null;
  rent_due_day: number | null;
  start_date: string | null;
  end_date: string | null;
  move_in_date: string | null;
  key_handover_date: string | null;
  deposit_amount: number | null;
  lock_in_months: number | null;
  notice_months: number | null;
  status: TenancyStatus;
  ended_at: string | null;
  deposit_settled_at: string | null;
  read_only_until: string | null;
};

export type RentQueueRow = {
  id: string;
  tenancy_id: string;
  period_month: string;
  amount: number | null;
  utr_reference: string | null;
  screenshot_path: string | null;
  screenshot_url: string | null;
  receipt_path: string | null;
  receipt_url: string | null;
  status: RentStatus;
  submitted_at: string;
  verified_at: string | null;
  owner_visible: boolean;
  tenant_name: string;
  owner_name: string;
  property_address: string;
  rent_amount: number | null;
};

export type PropertyDocumentRow = {
  id: string;
  customer_property_id: string;
  file_name: string;
  storage_path: string;
  file_size: number | null;
  content_type: string | null;
  created_at: string | null;
  visible_to_owner: boolean;
  visible_to_tenant: boolean;
  tenancy_id: string | null;
  category: string | null;
};

const TENANCY_SELECT =
  "id, organization_id, customer_property_id, tenant_id, start_date, end_date, move_in_date, key_handover_date, rent_amount, rent_due_day, deposit_amount, lock_in_months, notice_months, status, ended_at, deposit_settled_at, read_only_until, updated_at";

const TENANT_SELECT =
  "id, full_name, email, phone, whatsapp, invited_at, activated_at, auth_user_id";

export async function loadPropertyOptions(
  supabase: SupabaseClient,
): Promise<PropertyOption[]> {
  const { data: properties, error } = await supabase
    .from("customer_properties")
    .select("id, customer_id, full_address, city, area, property_bhk, property_status, ops_mode")
    .order("full_address", { ascending: true });
  if (error) throw new Error(error.message);

  const ownerMap = await loadOwnerMap(
    supabase,
    (properties ?? []).map((row) => row.customer_id).filter(Boolean),
    { slim: true },
  );

  return (properties ?? []).map((row) => ({
    id: row.id,
    customer_id: row.customer_id ?? null,
    full_address: row.full_address ?? null,
    city: row.city ?? null,
    area: row.area ?? null,
    property_bhk: row.property_bhk ?? null,
    property_status: row.property_status ?? null,
    ops_mode: row.ops_mode ?? null,
    owner_name: row.customer_id ? ownerMap.get(row.customer_id)?.name ?? null : null,
  }));
}

export async function loadTenancyList(
  supabase: SupabaseClient,
  orgId: string,
): Promise<TenancyListRow[]> {
  const { data: tenancies, error } = await supabase
    .from("tenancies")
    .select(TENANCY_SELECT)
    .eq("organization_id", orgId)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  if (!tenancies?.length) return [];

  const tenantIds = Array.from(new Set(tenancies.map((row) => row.tenant_id)));
  const propertyIds = Array.from(new Set(tenancies.map((row) => row.customer_property_id)));

  const [{ data: tenants, error: tenantError }, { data: properties, error: propertyError }] =
    await Promise.all([
      supabase.from("tenants").select(TENANT_SELECT).in("id", tenantIds),
      supabase
        .from("customer_properties")
        .select("id, customer_id, full_address, city, area")
        .in("id", propertyIds),
    ]);
  if (tenantError) throw new Error(tenantError.message);
  if (propertyError) throw new Error(propertyError.message);

  const ownerMap = await loadOwnerMap(
    supabase,
    (properties ?? []).map((row) => row.customer_id).filter(Boolean),
    { slim: true },
  );
  const tenantMap = new Map((tenants ?? []).map((row) => [row.id, row]));
  const propertyMap = new Map((properties ?? []).map((row) => [row.id, row]));

  return tenancies.flatMap((tenancy) => {
    const tenant = tenantMap.get(tenancy.tenant_id);
    const property = propertyMap.get(tenancy.customer_property_id);
    if (!tenant) return [];
    const ownerName = property?.customer_id
      ? ownerMap.get(property.customer_id)?.name ?? "Owner"
      : "Owner";
    return [
      {
        tenancy_id: tenancy.id,
        tenant_id: tenant.id,
        customer_property_id: tenancy.customer_property_id,
        tenant_name: tenant.full_name,
        tenant_email: tenant.email,
        tenant_phone: tenant.phone,
        tenant_whatsapp: tenant.whatsapp,
        invited_at: tenant.invited_at,
        activated_at: tenant.activated_at,
        auth_user_id: tenant.auth_user_id,
        portal_status: portalStatus(tenant),
        owner_name: ownerName || "Owner",
        property_address: propertyAddressLine({
          full_address: property?.full_address,
          city: property?.city,
          area: property?.area,
        }),
        rent_amount: tenancy.rent_amount == null ? null : Number(tenancy.rent_amount),
        rent_due_day: tenancy.rent_due_day,
        start_date: tenancy.start_date,
        end_date: tenancy.end_date,
        move_in_date: tenancy.move_in_date,
        key_handover_date: tenancy.key_handover_date,
        deposit_amount: tenancy.deposit_amount == null ? null : Number(tenancy.deposit_amount),
        lock_in_months: tenancy.lock_in_months,
        notice_months: tenancy.notice_months,
        status: tenancy.status as TenancyStatus,
        ended_at: tenancy.ended_at,
        deposit_settled_at: tenancy.deposit_settled_at,
        read_only_until: tenancy.read_only_until,
      },
    ];
  });
}

async function signPaths(
  supabase: SupabaseClient,
  paths: string[],
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  const unique = Array.from(new Set(paths.filter(Boolean)));
  if (unique.length === 0) return map;
  const { data } = await supabase.storage
    .from(RENT_PROOFS_BUCKET)
    .createSignedUrls(unique, SIGNED_URL_SECONDS);
  for (const row of data ?? []) {
    if (row.path) map.set(row.path, row.signedUrl ?? null);
  }
  return map;
}

export async function loadRentQueue(
  supabase: SupabaseClient,
  orgId: string,
  filters?: { status?: string | null; month?: string | null },
): Promise<RentQueueRow[]> {
  let query = supabase
    .from("rent_confirmations")
    .select(
      "id, tenancy_id, period_month, amount, utr_reference, screenshot_path, receipt_path, status, submitted_at, verified_at, owner_visible",
    )
    .eq("organization_id", orgId)
    .order("submitted_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }
  if (filters?.month) {
    query = query.eq("period_month", filters.month);
  }

  const { data: rows, error } = await query;
  if (error) throw new Error(error.message);
  if (!rows?.length) return [];

  const tenancyIds = Array.from(new Set(rows.map((row) => row.tenancy_id)));
  const { data: tenancies, error: tenancyError } = await supabase
    .from("tenancies")
    .select("id, tenant_id, customer_property_id, rent_amount")
    .in("id", tenancyIds);
  if (tenancyError) throw new Error(tenancyError.message);

  const tenantIds = Array.from(new Set((tenancies ?? []).map((row) => row.tenant_id)));
  const propertyIds = Array.from(new Set((tenancies ?? []).map((row) => row.customer_property_id)));
  const [{ data: tenants }, { data: properties }] = await Promise.all([
    supabase.from("tenants").select("id, full_name").in("id", tenantIds),
    supabase
      .from("customer_properties")
      .select("id, customer_id, full_address, city, area")
      .in("id", propertyIds),
  ]);
  const ownerMap = await loadOwnerMap(
    supabase,
    (properties ?? []).map((row) => row.customer_id).filter(Boolean),
    { slim: true },
  );

  const signed = await signPaths(
    supabase,
    rows.flatMap((row) => [row.screenshot_path, row.receipt_path].filter(Boolean) as string[]),
  );

  const tenancyMap = new Map((tenancies ?? []).map((row) => [row.id, row]));
  const tenantMap = new Map((tenants ?? []).map((row) => [row.id, row]));
  const propertyMap = new Map((properties ?? []).map((row) => [row.id, row]));

  return rows.map((row) => {
    const tenancy = tenancyMap.get(row.tenancy_id);
    const tenant = tenancy ? tenantMap.get(tenancy.tenant_id) : null;
    const property = tenancy ? propertyMap.get(tenancy.customer_property_id) : null;
    const ownerName = property?.customer_id
      ? ownerMap.get(property.customer_id)?.name ?? "Owner"
      : "Owner";
    return {
      id: row.id,
      tenancy_id: row.tenancy_id,
      period_month: row.period_month,
      amount: row.amount == null ? null : Number(row.amount),
      utr_reference: row.utr_reference,
      screenshot_path: row.screenshot_path,
      screenshot_url: row.screenshot_path ? signed.get(row.screenshot_path) ?? null : null,
      receipt_path: row.receipt_path,
      receipt_url: row.receipt_path ? signed.get(row.receipt_path) ?? null : null,
      status: row.status as RentStatus,
      submitted_at: row.submitted_at,
      verified_at: row.verified_at,
      owner_visible: row.owner_visible,
      tenant_name: tenant?.full_name ?? "Tenant",
      owner_name: ownerName || "Owner",
      property_address: propertyAddressLine({
        full_address: property?.full_address,
        city: property?.city,
        area: property?.area,
      }),
      rent_amount: tenancy?.rent_amount == null ? null : Number(tenancy.rent_amount),
    };
  });
}

export async function loadPropertyDocuments(
  supabase: SupabaseClient,
  propertyId: string,
): Promise<PropertyDocumentRow[]> {
  const { data, error } = await supabase
    .from("property_documents")
    .select(
      "id, customer_property_id, file_name, storage_path, file_size, content_type, created_at, visible_to_owner, visible_to_tenant, tenancy_id, category",
    )
    .eq("customer_property_id", propertyId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as PropertyDocumentRow[];
}

export async function loadTenantsDashboard(supabase: SupabaseClient, orgId: string) {
  const [tenancies, properties, rentQueue] = await Promise.all([
    loadTenancyList(supabase, orgId),
    loadPropertyOptions(supabase),
    loadRentQueue(supabase, orgId, { status: "submitted" }),
  ]);
  return { tenancies, properties, rentQueue };
}
