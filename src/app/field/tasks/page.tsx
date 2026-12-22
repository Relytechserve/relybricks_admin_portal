"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FieldShell, { Banner, EmptyState } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  type TaskType,
} from "@/lib/field/constants";

type Session = { isOps: boolean };
type TaskRow = {
  id: string;
  title: string;
  task_type: TaskType;
  status: string;
  due_at: string | null;
  scheduled_at: string | null;
  overdue: boolean;
  property: { full_address: string | null } | null;
};
type PropertyOption = { id: string; full_address: string | null };
type StaffOption = { user_id: string; display_name: string | null; role: string };
type TemplateOption = { stage_key: string; name: string };

function toIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export default function FieldTasksPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [overdue, setOverdue] = useState(false);
  const [mine, setMine] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    if (overdue) params.set("overdue", "1");
    if (mine) params.set("mine", "1");
    try {
      const [me, taskData] = await Promise.all([
        fieldFetch<Session>("/api/field/session"),
        fieldFetch<{ tasks: TaskRow[] }>(`/api/field/tasks?${params.toString()}`),
      ]);
      setSession(me);
      setTasks(taskData.tasks ?? []);
      if (me.isOps) {
        const [propertyData, staffData, templateData] = await Promise.all([
          fieldFetch<{ properties: PropertyOption[] }>("/api/field/properties"),
          fieldFetch<{ staff: StaffOption[] }>("/api/field/staff"),
          fieldFetch<{ templates: TemplateOption[] }>("/api/field/templates"),
        ]);
        setProperties(propertyData.properties ?? []);
        setStaff(staffData.staff ?? []);
        setTemplates(templateData.templates ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks.");
    }
  }, [mine, overdue, status, type]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const created = await fieldFetch<{ task: { id: string } }>("/api/field/tasks", {
        method: "POST",
        body: JSON.stringify({
          customer_property_id: String(form.get("customer_property_id") || "") || null,
          task_type: String(form.get("task_type") || ""),
          stage_key: String(form.get("stage_key") || "") || null,
          title: String(form.get("title") || ""),
          assignee_id: String(form.get("assignee_id") || "") || null,
          due_at: toIso(String(form.get("due_at") || "")),
          scheduled_at: toIso(String(form.get("scheduled_at") || "")),
          priority: String(form.get("priority") || "normal"),
          internal_notes: String(form.get("internal_notes") || "") || null,
        }),
      });
      setShowForm(false);
      window.location.href = `/field/tasks/${created.task.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create task.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <FieldShell title="Tasks" subtitle="Queue, filters, and new work">
      {error ? <Banner>{error}</Banner> : null}

      <div className="grid grid-cols-2 gap-2 mb-3">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All statuses</option>
          {TASK_STATUSES.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All types</option>
          {TASK_TYPES.map((value) => (
            <option key={value} value={value}>{TASK_TYPE_LABELS[value]}</option>
          ))}
        </select>
      </div>
      <div className="flex gap-3 mb-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} />
          Overdue
        </label>
        {session?.isOps ? (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
            Mine only
          </label>
        ) : null}
      </div>

      {session?.isOps ? (
        <button
          type="button"
          onClick={() => setShowForm((value) => !value)}
          className="w-full mb-4 rounded-xl bg-[#e18f0a] text-[#0f172a] py-3 font-semibold"
        >
          {showForm ? "Close new task" : "+ New Task"}
        </button>
      ) : null}

      {showForm ? (
        <form onSubmit={(event) => void createTask(event)} className="rounded-2xl bg-white border border-slate-200 p-4 mb-4 space-y-3">
          <input name="title" required placeholder="Title" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
          <select name="customer_property_id" className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            <option value="">No property</option>
            {properties.map((property) => (
              <option key={property.id} value={property.id}>{property.full_address ?? property.id}</option>
            ))}
          </select>
          <select name="task_type" required className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            {TASK_TYPES.map((value) => (
              <option key={value} value={value}>{TASK_TYPE_LABELS[value]}</option>
            ))}
          </select>
          <select name="stage_key" className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            <option value="">Stage / template (auto from type)</option>
            {templates.map((template) => (
              <option key={template.stage_key} value={template.stage_key}>{template.name}</option>
            ))}
          </select>
          <select name="assignee_id" className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            <option value="">Unassigned</option>
            {staff.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.display_name ?? member.user_id} · {member.role}
              </option>
            ))}
          </select>
          <select name="priority" defaultValue="normal" className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            {TASK_PRIORITIES.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
          <label className="block text-xs text-slate-500">Due
            <input name="due_at" type="datetime-local" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-xs text-slate-500">Scheduled
            <input name="scheduled_at" type="datetime-local" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          </label>
          <textarea name="internal_notes" placeholder="Internal notes" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-[#0f172a] text-white py-3 font-semibold disabled:opacity-60">
            {saving ? "Creating…" : "Create task"}
          </button>
        </form>
      ) : null}

      {tasks.length === 0 ? (
        <EmptyState title="No tasks match" body="Create a task or run the visit generator from My Day." />
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <Link key={task.id} href={`/field/tasks/${task.id}`} className="block rounded-2xl bg-white border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#e18f0a]">
                {TASK_TYPE_LABELS[task.task_type]} · {task.status}
                {task.overdue ? " · overdue" : ""}
              </p>
              <h2 className="font-semibold mt-1">{task.title}</h2>
              <p className="text-sm text-slate-600 mt-1">{task.property?.full_address ?? "No property"}</p>
              <p className="text-xs text-slate-500 mt-1">{formatWhen(task.scheduled_at ?? task.due_at)}</p>
            </Link>
          ))}
        </div>
      )}
    </FieldShell>
  );
}
