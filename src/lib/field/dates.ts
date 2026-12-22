export const IST_TIME_ZONE = "Asia/Kolkata";

export function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function todayIstDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function istDateOf(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === "string" ? value.slice(0, 10) : "";
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function startOfIstDay(isoDate = todayIstDate()): Date {
  return new Date(`${isoDate}T00:00:00+05:30`);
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

export function daysVacant(vacantSince: string | null | undefined, today = todayIstDate()): number | null {
  if (!vacantSince) return null;
  const start = new Date(`${vacantSince}T00:00:00+05:30`).getTime();
  const end = new Date(`${today}T00:00:00+05:30`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.round((end - start) / 86400000));
}

export function isOverdue(
  dueAt: string | null | undefined,
  status: string,
  now = new Date(),
): boolean {
  if (!dueAt) return false;
  if (status === "completed" || status === "cancelled") return false;
  return new Date(dueAt).getTime() < startOfIstDay(todayIstDate(now)).getTime();
}

export function isTodayStamp(value: string | null | undefined, today = todayIstDate()): boolean {
  if (!value) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value === today;
  return istDateOf(value) === today;
}

export function formatIst(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    timeZone: IST_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type MyDayTask = {
  id: string;
  status: string;
  due_at: string | null;
  scheduled_at: string | null;
};

export function splitMyDayTasks<T extends MyDayTask>(
  tasks: T[],
  now = new Date(),
): { today: T[]; overdue: T[] } {
  const today = todayIstDate(now);
  const overdue = tasks.filter(
    (task) =>
      task.status !== "completed" &&
      task.status !== "cancelled" &&
      isOverdue(task.due_at, task.status, now),
  );
  const overdueIds = new Set(overdue.map((task) => task.id));
  const todayTasks = tasks.filter((task) => {
    if (task.status === "completed" || task.status === "cancelled") return false;
    if (overdueIds.has(task.id)) return false;
    return (
      task.status === "in_progress" ||
      isTodayStamp(task.scheduled_at, today) ||
      isTodayStamp(task.due_at, today)
    );
  });
  return { today: todayTasks, overdue };
}
