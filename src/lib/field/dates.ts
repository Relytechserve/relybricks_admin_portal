export function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysUtc(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addMonthsUtc(isoDate: string, months: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

export function startOfUtcDay(isoDate = todayUtcDate()): string {
  return `${isoDate}T00:00:00.000Z`;
}

export function endOfUtcDay(isoDate = todayUtcDate()): string {
  return `${isoDate}T23:59:59.999Z`;
}

export function daysVacant(vacantSince: string | null | undefined, today = todayUtcDate()): number | null {
  if (!vacantSince) return null;
  const start = new Date(`${vacantSince}T00:00:00.000Z`).getTime();
  const end = new Date(`${today}T00:00:00.000Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.round((end - start) / 86400000));
}

export function isOverdue(dueAt: string | null | undefined, status: string, now = new Date()): boolean {
  if (!dueAt) return false;
  if (status === "completed" || status === "cancelled") return false;
  return new Date(dueAt).getTime() < now.getTime();
}

export function isTodayStamp(value: string | null | undefined, today = todayUtcDate()): boolean {
  if (!value) return false;
  return value.slice(0, 10) === today;
}
