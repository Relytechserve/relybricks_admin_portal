import type { SupabaseClient } from "@supabase/supabase-js";

export type OwnerSummary = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  preferred_contact: string | null;
  manager_name: string | null;
  manager_email: string | null;
  manager_phone: string | null;
  customer_location: string | null;
  notes: string | null;
  archived_at: string | null;
};

const OWNER_SELECT =
  "id, name, email, phone, whatsapp, preferred_contact, manager_name, manager_email, manager_phone, customer_location, notes, archived_at";
const OWNER_LIST_SELECT = "id, name, archived_at";

export async function loadOwnerMap(
  supabase: SupabaseClient,
  customerIds: string[],
  options?: { slim?: boolean },
): Promise<Map<string, OwnerSummary>> {
  const map = new Map<string, OwnerSummary>();
  const unique = Array.from(new Set(customerIds.filter(Boolean)));
  if (unique.length === 0) return map;
  if (options?.slim) {
    const { data, error } = await supabase.from("customers").select(OWNER_LIST_SELECT).in("id", unique);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      map.set(row.id, {
        id: row.id,
        name: row.name ?? null,
        email: null,
        phone: null,
        whatsapp: null,
        preferred_contact: null,
        manager_name: null,
        manager_email: null,
        manager_phone: null,
        customer_location: null,
        notes: null,
        archived_at: row.archived_at ?? null,
      });
    }
    return map;
  }

  const { data, error } = await supabase.from("customers").select(OWNER_SELECT).in("id", unique);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    map.set(row.id, row as OwnerSummary);
  }
  return map;
}

export async function archivedCustomerIds(supabase: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await supabase.from("customers").select("id").not("archived_at", "is", null);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((row) => row.id as string));
}

export function isArchivedOwner(owner: { archived_at?: string | null } | null | undefined): boolean {
  return !!owner?.archived_at;
}

export function digitsOnly(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export function whatsappHref(value: string | null | undefined): string | null {
  const digits = digitsOnly(value);
  if (!digits) return null;
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${withCountry}`;
}
