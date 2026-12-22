import { addDaysUtc, istDateOf, todayIstDate } from "@/lib/field/dates";

export const TENANCY_STATUSES = ["upcoming", "active", "notice_given", "ended"] as const;
export type TenancyStatus = (typeof TENANCY_STATUSES)[number];

export const RENT_STATUSES = ["submitted", "verified", "rejected"] as const;
export type RentStatus = (typeof RENT_STATUSES)[number];

export const REMINDER_KINDS = ["due_soon", "due", "overdue"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export type PortalStatus = "not_invited" | "invited" | "active";

export function isTenancyStatus(value: string | null | undefined): value is TenancyStatus {
  return !!value && (TENANCY_STATUSES as readonly string[]).includes(value);
}

export function isRentStatus(value: string | null | undefined): value is RentStatus {
  return !!value && (RENT_STATUSES as readonly string[]).includes(value);
}

export function portalStatus(tenant: {
  invited_at?: string | null;
  activated_at?: string | null;
  auth_user_id?: string | null;
}): PortalStatus {
  if (tenant.activated_at) return "active";
  if (tenant.invited_at || tenant.auth_user_id) return "invited";
  return "not_invited";
}

export function portalStatusLabel(status: PortalStatus): string {
  if (status === "active") return "Active";
  if (status === "invited") return "Invited";
  return "Not invited";
}

export function tenancyStatusLabel(status: string): string {
  if (status === "notice_given") return "Notice given";
  if (status === "upcoming") return "Upcoming";
  if (status === "active") return "Active";
  if (status === "ended") return "Ended";
  return status;
}

export function periodMonthFromDate(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

export function dueDateForPeriod(periodMonth: string, dueDay: number): string {
  return `${periodMonth.slice(0, 7)}-${String(dueDay).padStart(2, "0")}`;
}

export function addCalendarMonths(periodMonth: string, months: number): string {
  const year = Number(periodMonth.slice(0, 4));
  const month = Number(periodMonth.slice(5, 7));
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return date.toISOString().slice(0, 10);
}

export function reminderKindForDates(today: string, dueDate: string): ReminderKind | null {
  if (today === addDaysUtc(dueDate, -3)) return "due_soon";
  if (today === dueDate) return "due";
  if (today === addDaysUtc(dueDate, 3)) return "overdue";
  return null;
}

export function reminderMatchesForToday(
  today: string,
  dueDay: number,
): Array<{ periodMonth: string; dueDate: string; kind: ReminderKind }> {
  const currentPeriod = periodMonthFromDate(today);
  const matches: Array<{ periodMonth: string; dueDate: string; kind: ReminderKind }> = [];
  for (const offset of [-1, 0, 1]) {
    const periodMonth = addCalendarMonths(currentPeriod, offset);
    const dueDate = dueDateForPeriod(periodMonth, dueDay);
    const kind = reminderKindForDates(today, dueDate);
    if (kind) matches.push({ periodMonth, dueDate, kind });
  }
  return matches;
}

/** D10: 90 days after move-out, or the deposit settlement date, whichever is later. */
export function computeReadOnlyUntil(
  endedAt: string,
  depositSettledAt: string | null | undefined,
): string {
  const endedDate = /^\d{4}-\d{2}-\d{2}$/.test(endedAt) ? endedAt : istDateOf(endedAt) || todayIstDate();
  const ninetyDays = addDaysUtc(endedDate, 90);
  if (!depositSettledAt) return ninetyDays;
  const settledDate = /^\d{4}-\d{2}-\d{2}$/.test(depositSettledAt)
    ? depositSettledAt
    : istDateOf(depositSettledAt);
  if (!settledDate) return ninetyDays;
  return settledDate > ninetyDays ? settledDate : ninetyDays;
}

export function parseRentDueDay(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined || value === "") return null;
  const day = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(day) || day < 1 || day > 28) return "invalid";
  return day;
}

export function parseOptionalNumber(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined || value === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount) || amount < 0) return "invalid";
  return amount;
}

export function parseOptionalInt(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined || value === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(amount) || amount < 0) return "invalid";
  return amount;
}

export function emptyToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function formatInr(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(Number(amount))) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function formatDisplayDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function monthLabel(periodMonth: string): string {
  const date = new Date(`${periodMonth.slice(0, 10)}T00:00:00+05:30`);
  if (Number.isNaN(date.getTime())) return periodMonth;
  return date.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}
