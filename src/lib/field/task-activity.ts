import type { FieldSession } from "@/lib/require-field-session";
import { createServiceSupabase } from "@/lib/supabase/server";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { assertCanExecuteTask, type ExecuteCheck } from "@/lib/field/execution";

export function readOverride(body: { override?: unknown; override_reason?: unknown } | null) {
  return {
    override: body?.override === true,
    overrideReason: typeof body?.override_reason === "string" ? body.override_reason : "",
  };
}

export async function guardTaskExecution(options: {
  session: FieldSession;
  task: { id: string; status: string; assignee_id: string | null; title?: string };
  override?: boolean;
  overrideReason?: string | null;
  action: string;
  allowClosed?: boolean;
}): Promise<ExecuteCheck> {
  const check = assertCanExecuteTask({
    session: { userId: options.session.user.id, isOps: options.session.isOps },
    task: options.task,
    override: options.override,
    overrideReason: options.overrideReason,
    allowClosed: options.allowClosed,
  });
  if (!check.ok) return check;

  if (check.override) {
    const admin = createServiceSupabase() ?? options.session.supabase;
    const reason = (options.overrideReason ?? "").trim();
    await admin
      .from("tasks")
      .update({
        last_override_by: options.session.user.id,
        last_override_at: new Date().toISOString(),
        last_override_reason: reason,
      })
      .eq("id", options.task.id);

    const { data: assignee } = options.task.assignee_id
      ? await options.session.supabase
          .from("org_members")
          .select("display_name")
          .eq("user_id", options.task.assignee_id)
          .maybeSingle()
      : { data: null };

    await recordAdminActivity(admin, {
      actor_user_id: options.session.user.id,
      actor_email: options.session.email,
      action: "task_override",
      resource_type: "task",
      resource_id: options.task.id,
      summary: `${options.session.displayName} overrode task assigned to ${assignee?.display_name ?? "assignee"} for ${options.action} (${reason})`,
    });
  }

  return check;
}

export async function logTaskActivity(
  session: FieldSession,
  taskId: string,
  action: string,
  summary: string,
) {
  const admin = createServiceSupabase() ?? session.supabase;
  await recordAdminActivity(admin, {
    actor_user_id: session.user.id,
    actor_email: session.email,
    action,
    resource_type: "task",
    resource_id: taskId,
    summary,
  });
}
