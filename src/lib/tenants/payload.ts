import {
  computeReadOnlyUntil,
  emptyToNull,
  isTenancyStatus,
  parseOptionalInt,
  parseOptionalNumber,
  parseRentDueDay,
  type TenancyStatus,
} from "@/lib/tenants/lifecycle";

export type TenancyWriteBody = {
  customer_property_id?: string;
  tenant_id?: string;
  full_name?: string;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  move_in_date?: string | null;
  key_handover_date?: string | null;
  rent_amount?: number | string | null;
  rent_due_day?: number | string | null;
  deposit_amount?: number | string | null;
  lock_in_months?: number | string | null;
  notice_months?: number | string | null;
  status?: string;
  ended_at?: string | null;
  deposit_settled_at?: string | null;
};

export function parseTenancyWrite(body: TenancyWriteBody | null, options?: { requireName?: boolean; requireProperty?: boolean }) {
  if (!body) return { error: "Invalid JSON body." };

  const fullName = (body.full_name ?? "").trim();
  if (options?.requireName && !fullName) return { error: "Tenant name is required." };

  const propertyId = (body.customer_property_id ?? "").trim();
  if (options?.requireProperty && !propertyId) return { error: "Select a property." };

  const rentAmount = parseOptionalNumber(body.rent_amount);
  if (rentAmount === "invalid") return { error: "Rent amount must be a valid number." };
  const depositAmount = parseOptionalNumber(body.deposit_amount);
  if (depositAmount === "invalid") return { error: "Deposit amount must be a valid number." };
  const dueDay = parseRentDueDay(body.rent_due_day);
  if (dueDay === "invalid") return { error: "Rent due day must be between 1 and 28." };
  const lockIn = parseOptionalInt(body.lock_in_months);
  if (lockIn === "invalid") return { error: "Lock-in months must be a whole number." };
  const notice = parseOptionalInt(body.notice_months);
  if (notice === "invalid") return { error: "Notice months must be a whole number." };

  const status = (body.status ?? "upcoming").trim();
  if (!isTenancyStatus(status)) return { error: "Invalid tenancy status." };

  return {
    fullName,
    propertyId,
    tenant: {
      full_name: fullName || undefined,
      email: emptyToNull(body.email ?? null),
      phone: emptyToNull(body.phone ?? null),
      whatsapp: emptyToNull(body.whatsapp ?? null),
    },
    tenancy: {
      start_date: emptyToNull(body.start_date ?? null),
      end_date: emptyToNull(body.end_date ?? null),
      move_in_date: emptyToNull(body.move_in_date ?? null),
      key_handover_date: emptyToNull(body.key_handover_date ?? null),
      rent_amount: rentAmount,
      rent_due_day: dueDay,
      deposit_amount: depositAmount,
      lock_in_months: lockIn,
      notice_months: notice,
      status: status as TenancyStatus,
      deposit_settled_at: emptyToNull(body.deposit_settled_at ?? null),
    },
  };
}

export function tenancyLifecyclePatch(input: {
  nextStatus: TenancyStatus;
  previousStatus?: string | null;
  previousEndedAt?: string | null;
  depositSettledAt: string | null;
  now?: string;
}) {
  const now = input.now ?? new Date().toISOString();
  if (input.nextStatus !== "ended") {
    return {
      status: input.nextStatus,
      ended_at: null,
      read_only_until: null,
      deposit_settled_at: input.depositSettledAt,
    };
  }

  const endedAt = input.previousStatus === "ended" && input.previousEndedAt ? input.previousEndedAt : now;
  return {
    status: "ended" as const,
    ended_at: endedAt,
    deposit_settled_at: input.depositSettledAt,
    read_only_until: computeReadOnlyUntil(endedAt, input.depositSettledAt),
  };
}
