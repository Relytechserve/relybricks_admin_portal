export const OVERRIDE_REASONS = [
  "assignee_on_leave",
  "phone_or_network_issue",
  "emergency_cover",
  "verbal_update",
  "data_correction",
  "other",
] as const;
export type OverrideReason = (typeof OVERRIDE_REASONS)[number];

export const BLOCK_REASONS = [
  "tenant_no_show",
  "prospect_no_show",
  "locked_access",
  "owner_hold",
  "other",
] as const;

export const EXCEPTION_TYPES = [
  "tenant_no_show",
  "prospect_no_show",
  "locked_access",
  "rescheduled",
  "owner_hold",
  "cancelled_by_owner",
  "other",
] as const;

export type ExecutionSession = {
  userId: string;
  isOps: boolean;
};

export type ExecutionTask = {
  status: string;
  assignee_id: string | null;
};

export type ExecuteCheck =
  | { ok: true; override: boolean }
  | { ok: false; status: 403 | 409; error: string };

export function isClosedStatus(status: string): boolean {
  return status === "completed" || status === "cancelled";
}

export function assertCanExecuteTask(options: {
  session: ExecutionSession;
  task: ExecutionTask;
  override?: boolean;
  overrideReason?: string | null;
  allowClosed?: boolean;
}): ExecuteCheck {
  const { session, task } = options;
  if (isClosedStatus(task.status) && !options.allowClosed) {
    return {
      ok: false,
      status: 409,
      error: "This task is closed. Ops must Reopen or Amend with a reason.",
    };
  }
  if (!task.assignee_id) {
    return { ok: false, status: 409, error: "Assign this task before starting." };
  }
  if (task.assignee_id === session.userId) {
    return { ok: true, override: false };
  }
  if (!session.isOps) {
    return { ok: false, status: 403, error: "Only the assignee can execute this task." };
  }
  const reason = (options.overrideReason ?? "").trim();
  if (options.override === true && reason) {
    return { ok: true, override: true };
  }
  return {
    ok: false,
    status: 403,
    error: "This task is assigned to someone else. Enable override and give a reason.",
  };
}

export function blockerSatisfied(item: {
  is_blocker: boolean;
  item_type: string;
  outcome?: string | null;
  is_done?: boolean;
  exception_reason?: string | null;
}, photoCount: number): boolean {
  if (!item.is_blocker) return true;
  const outcome = item.outcome ?? (item.is_done ? "pass" : "pending");
  if (outcome === "skipped_exception") return !!(item.exception_reason ?? "").trim();
  if (item.item_type === "photo") {
    return photoCount > 0 || outcome === "pass";
  }
  if (outcome === "na") return !!(item.exception_reason ?? "").trim();
  return outcome === "pass";
}

export function remainingBlockers(
  items: Array<{
    is_blocker: boolean;
    item_type: string;
    outcome?: string | null;
    is_done?: boolean;
    exception_reason?: string | null;
  }>,
  photoCount: number,
): number {
  return items.filter((item) => item.is_blocker && !blockerSatisfied(item, photoCount)).length;
}

export function skippedBlockerCount(
  items: Array<{ is_blocker: boolean; outcome?: string | null }>,
): number {
  return items.filter((item) => item.is_blocker && item.outcome === "skipped_exception").length;
}
