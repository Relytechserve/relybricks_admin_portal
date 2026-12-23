import type { FieldSession } from "@/lib/require-field-session";
import { createServiceSupabase } from "@/lib/supabase/server";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import {
  createSupabaseTaskDeleteStore,
  deleteTaskWithStore,
  taskDeleteAuditSummary,
  type DeleteTaskResult,
} from "@/lib/field/delete-task";

export async function deleteTaskForSession(session: FieldSession, taskId: string): Promise<DeleteTaskResult> {
  const client = createServiceSupabase() ?? session.supabase;
  const result = await deleteTaskWithStore({
    orgRole: session.orgRole,
    orgId: session.orgId,
    taskId,
    store: createSupabaseTaskDeleteStore(client),
  });
  if (!result.ok) return result;

  await recordAdminActivity(client, {
    actor_user_id: session.user.id,
    actor_email: session.email,
    action: "task_deleted",
    resource_type: "task",
    resource_id: result.task.id,
    summary: `${session.displayName} ${taskDeleteAuditSummary(result.task)}`,
  });

  return result;
}
