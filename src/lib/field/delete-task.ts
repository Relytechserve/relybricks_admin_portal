import type { SupabaseClient } from "@supabase/supabase-js";
import { TASK_MEDIA_BUCKET } from "./constants";

export const TASK_DELETE_FORBIDDEN = "Only org admins can delete tasks.";
export const TASK_DELETE_WARNING =
  "This permanently deletes the task and its checklist/activity history. Published owner reports are kept.";

export type DeletableTask = {
  id: string;
  organization_id: string;
  title: string;
  task_type: string;
  status: string;
  customer_property_id: string | null;
  assignee_id: string | null;
};

export type DeleteTaskResult =
  | { ok: true; task: DeletableTask }
  | { ok: false; status: 403 | 404 | 500; error: string };

type QueryError = { message: string } | null;

export type TaskDeleteStore = {
  loadTask: (taskId: string, orgId: string) => Promise<{ task: DeletableTask | null; error: QueryError }>;
  listAttachmentPaths: (taskId: string) => Promise<{ paths: string[]; error: QueryError }>;
  listSharedAttachmentPaths: (paths: string[], taskId: string) => Promise<{ paths: string[]; error: QueryError }>;
  nullPropertyDocumentTaskIds: (taskId: string) => Promise<{ error: QueryError }>;
  deleteChecklistItems: (taskId: string) => Promise<{ error: QueryError }>;
  deleteAttachments: (taskId: string) => Promise<{ error: QueryError }>;
  clearVisitTaskIds: (taskId: string) => Promise<{ error: QueryError }>;
  clearMaintenanceTaskIds: (taskId: string) => Promise<{ error: QueryError }>;
  clearChildParentTaskIds: (taskId: string) => Promise<{ error: QueryError }>;
  deleteTaskRow: (taskId: string, orgId: string) => Promise<{ deleted: boolean; error: QueryError }>;
  removeStoragePaths: (paths: string[]) => Promise<void>;
};

export function canDeleteTasks(orgRole: string | null | undefined): boolean {
  return orgRole === "org_admin";
}

export function isMissingColumnError(message: string, column: string): boolean {
  const haystack = message.toLowerCase();
  return haystack.includes(column.toLowerCase()) && (haystack.includes("does not exist") || haystack.includes("schema cache"));
}

export function exclusiveStoragePaths(taskPaths: string[], sharedPaths: string[]): string[] {
  const shared = new Set(sharedPaths.filter(Boolean));
  return Array.from(new Set(taskPaths.filter((path) => path && !shared.has(path))));
}

export function taskDeleteAuditSummary(task: DeletableTask): string {
  return [
    `Deleted task ${task.id}`,
    `title="${task.title}"`,
    `task_type=${task.task_type}`,
    `status=${task.status}`,
    `customer_property_id=${task.customer_property_id ?? "none"}`,
    `assigned_to_member_id=${task.assignee_id ?? "none"}`,
  ].join(" · ");
}

export function createSupabaseTaskDeleteStore(client: SupabaseClient): TaskDeleteStore {
  return {
    async loadTask(taskId, orgId) {
      const { data, error } = await client
        .from("tasks")
        .select("id, organization_id, title, task_type, status, customer_property_id, assignee_id")
        .eq("id", taskId)
        .eq("organization_id", orgId)
        .maybeSingle();
      return { task: (data as DeletableTask | null) ?? null, error };
    },
    async listAttachmentPaths(taskId) {
      const { data, error } = await client.from("task_attachments").select("storage_path").eq("task_id", taskId);
      return {
        paths: (data ?? []).map((row) => String(row.storage_path ?? "")).filter(Boolean),
        error,
      };
    },
    async listSharedAttachmentPaths(paths, taskId) {
      if (paths.length === 0) return { paths: [], error: null };
      const { data, error } = await client
        .from("task_attachments")
        .select("storage_path")
        .in("storage_path", paths)
        .neq("task_id", taskId);
      return {
        paths: (data ?? []).map((row) => String(row.storage_path ?? "")).filter(Boolean),
        error,
      };
    },
    async nullPropertyDocumentTaskIds(taskId) {
      const { error } = await client.from("property_documents").update({ task_id: null }).eq("task_id", taskId);
      if (error && isMissingColumnError(error.message, "task_id")) return { error: null };
      return { error };
    },
    async deleteChecklistItems(taskId) {
      const { error } = await client.from("task_checklist_items").delete().eq("task_id", taskId);
      return { error };
    },
    async deleteAttachments(taskId) {
      const { error } = await client.from("task_attachments").delete().eq("task_id", taskId);
      return { error };
    },
    async clearVisitTaskIds(taskId) {
      const { error } = await client.from("visits").update({ task_id: null }).eq("task_id", taskId);
      return { error };
    },
    async clearMaintenanceTaskIds(taskId) {
      const { error } = await client.from("maintenance_requests").update({ task_id: null }).eq("task_id", taskId);
      return { error };
    },
    async clearChildParentTaskIds(taskId) {
      const { error } = await client.from("tasks").update({ parent_task_id: null }).eq("parent_task_id", taskId);
      return { error };
    },
    async deleteTaskRow(taskId, orgId) {
      const { data, error } = await client
        .from("tasks")
        .delete()
        .eq("id", taskId)
        .eq("organization_id", orgId)
        .select("id")
        .maybeSingle();
      return { deleted: !!data?.id, error };
    },
    async removeStoragePaths(paths) {
      if (paths.length === 0) return;
      try {
        await client.storage.from(TASK_MEDIA_BUCKET).remove(paths);
      } catch {
        // Best-effort: a missing object must never fail the task delete.
      }
    },
  };
}

export async function deleteTaskWithStore(options: {
  orgRole: string;
  orgId: string;
  taskId: string;
  store: TaskDeleteStore;
}): Promise<DeleteTaskResult> {
  if (!canDeleteTasks(options.orgRole)) {
    return { ok: false, status: 403, error: TASK_DELETE_FORBIDDEN };
  }

  const loaded = await options.store.loadTask(options.taskId, options.orgId);
  if (loaded.error) return { ok: false, status: 500, error: loaded.error.message };
  if (!loaded.task) return { ok: false, status: 404, error: "Task not found." };

  const attachments = await options.store.listAttachmentPaths(options.taskId);
  if (attachments.error) return { ok: false, status: 500, error: attachments.error.message };

  const shared = await options.store.listSharedAttachmentPaths(attachments.paths, options.taskId);
  if (shared.error) return { ok: false, status: 500, error: shared.error.message };
  const storagePaths = exclusiveStoragePaths(attachments.paths, shared.paths);

  const cleanupSteps = [
    () => options.store.nullPropertyDocumentTaskIds(options.taskId),
    () => options.store.deleteChecklistItems(options.taskId),
    () => options.store.deleteAttachments(options.taskId),
    () => options.store.clearVisitTaskIds(options.taskId),
    () => options.store.clearMaintenanceTaskIds(options.taskId),
    () => options.store.clearChildParentTaskIds(options.taskId),
  ];
  for (const step of cleanupSteps) {
    const result = await step();
    if (result.error) return { ok: false, status: 500, error: result.error.message };
  }

  const deleted = await options.store.deleteTaskRow(options.taskId, options.orgId);
  if (deleted.error) return { ok: false, status: 500, error: deleted.error.message };
  if (!deleted.deleted) return { ok: false, status: 404, error: "Task not found." };

  try {
    await options.store.removeStoragePaths(storagePaths);
  } catch {
    // Best-effort: a missing storage object must never fail the task delete.
  }
  return { ok: true, task: loaded.task };
}
