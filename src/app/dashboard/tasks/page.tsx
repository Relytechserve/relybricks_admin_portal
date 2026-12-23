"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DeleteTaskDialog from "@/components/tasks/DeleteTaskDialog";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { TASK_STATUSES, TASK_TYPE_LABELS, TASK_TYPES, type TaskType } from "@/lib/field/constants";
import { createClient } from "@/lib/supabase";
import { propertyPrimaryLabel } from "@/lib/field/property-label";

type TaskRow = {
  id: string;
  title: string;
  task_type: TaskType;
  status: string;
  due_at: string | null;
  scheduled_at: string | null;
  overdue: boolean;
  assignee_name: string;
  owner_name: string | null;
  property: {
    full_address: string | null;
    area?: string | null;
    city?: string | null;
  } | null;
};

type TaskDetail = {
  task: {
    id: string;
    title: string;
    task_type: TaskType;
    status: string;
    assignee_name: string | null;
    customer_property_id: string | null;
  };
  property: {
    full_address: string | null;
    area?: string | null;
    city?: string | null;
  } | null;
  canDelete?: boolean;
};

export default function DashboardTasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [canDelete, setCanDelete] = useState(false);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (type) params.set("type", type);
      const query = params.toString();
      const data = await fieldFetch<{ tasks: TaskRow[]; canDelete: boolean }>(
        `/api/tasks${query ? `?${query}` : ""}`,
      );
      setTasks(data.tasks ?? []);
      setCanDelete(data.canDelete === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks.");
    } finally {
      setLoading(false);
    }
  }, [status, type]);

  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) {
        router.push("/login");
        return;
      }
      void load();
    });
  }, [load, router]);

  const openTask = useCallback(async (taskId: string) => {
    setSelectedId(taskId);
    setDetail(null);
    setDetailError(null);
    try {
      const data = await fieldFetch<TaskDetail>(`/api/tasks/${taskId}`);
      setDetail(data);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Could not load task.");
    }
  }, []);

  const selectedTitle = useMemo(
    () => detail?.task.title ?? tasks.find((task) => task.id === selectedId)?.title ?? "Task",
    [detail, selectedId, tasks],
  );

  async function deleteSelectedTask() {
    if (!selectedId || !canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await fieldFetch(`/api/tasks/${selectedId}`, { method: "DELETE" });
      setConfirmDelete(false);
      setSelectedId(null);
      setDetail(null);
      setNotice("Task deleted.");
      await load();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete task.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0f172a]">Tasks</h1>
          <p className="mt-1 text-sm text-slate-600">
            Review field tasks for the organisation. Org admins can permanently delete a task created by mistake.
          </p>
        </div>
        <Link
          href="/field/tasks"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
        >
          Open Field tasks
        </Link>
      </div>

      {error ? <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {notice ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p> : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="">All statuses</option>
          {TASK_STATUSES.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>
        <select value={type} onChange={(event) => setType(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="">All types</option>
          {TASK_TYPES.map((value) => (
            <option key={value} value={value}>{TASK_TYPE_LABELS[value]}</option>
          ))}
        </select>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? <p className="p-4 text-sm text-slate-500">Loading tasks…</p> : null}
        {!loading && tasks.length === 0 ? <p className="p-4 text-sm text-slate-600">No tasks match these filters.</p> : null}
        <ul className="divide-y divide-slate-100">
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => void openTask(task.id)}
                className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-slate-50"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-[#e18f0a]">
                  {TASK_TYPE_LABELS[task.task_type]} · {task.status}
                  {task.overdue ? " · overdue" : ""}
                </span>
                <span className="font-semibold text-[#0f172a]">{task.title}</span>
                <span className="text-sm text-slate-600">
                  {task.property ? propertyPrimaryLabel(task.property) : "No property"} · {task.assignee_name} · {formatWhen(task.scheduled_at ?? task.due_at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {selectedId ? (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" role="presentation">
          <button type="button" aria-label="Close task details" className="flex-1" onClick={() => setSelectedId(null)} />
          <aside className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#e18f0a]">Task detail</p>
                <h2 className="mt-1 text-lg font-semibold text-[#0f172a]">{selectedTitle}</h2>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="text-sm text-slate-500">
                Close
              </button>
            </div>
            {detailError ? <p className="mt-3 text-sm text-red-700">{detailError}</p> : null}
            {!detail && !detailError ? <p className="mt-3 text-sm text-slate-500">Loading task…</p> : null}
            {detail ? (
              <div className="mt-4 space-y-3 text-sm text-slate-700">
                <p>Type: {TASK_TYPE_LABELS[detail.task.task_type]}</p>
                <p>Status: {detail.task.status}</p>
                <p>Assignee: {detail.task.assignee_name ?? "Unassigned"}</p>
                <p>Property: {detail.property ? propertyPrimaryLabel(detail.property) : "No property"}</p>
                <Link href={`/field/tasks/${detail.task.id}`} className="inline-flex text-sm font-medium text-violet-700">
                  Open in Field App
                </Link>
                {canDelete || detail.canDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmDelete(true);
                    }}
                    className="mt-4 w-full rounded-lg border border-red-600 bg-white px-4 py-2 text-sm font-semibold text-red-700"
                  >
                    Delete task
                  </button>
                ) : null}
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}

      {confirmDelete ? (
        <DeleteTaskDialog
          title={selectedTitle}
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) setConfirmDelete(false);
          }}
          onConfirm={() => void deleteSelectedTask()}
        />
      ) : null}
    </div>
  );
}
