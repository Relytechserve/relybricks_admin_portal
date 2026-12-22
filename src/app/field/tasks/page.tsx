"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import FieldShell, { Banner, EmptyState } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import {
  STAFF_SORT_ORDER,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  TASK_TYPE_LABELS,
  TASK_TYPE_TO_STAGE,
  type OrgRole,
  type TaskType,
} from "@/lib/field/constants";
import { formatIst } from "@/lib/field/dates";

type Session = { isOps: boolean };
type TaskRow = {
  id: string;
  title: string;
  task_type: TaskType;
  status: string;
  due_at: string | null;
  scheduled_at: string | null;
  overdue: boolean;
  completed_at: string | null;
  internal_notes: string | null;
  owner_visible_summary: string | null;
  owner_name: string | null;
  assignee_name: string;
  photo_count: number;
  property: { id?: string; full_address: string | null; property_status: string | null } | null;
};
type PropertyOption = {
  id: string;
  full_address: string | null;
  area: string | null;
  owner_name: string | null;
  property_status: string | null;
  primary_pm_id: string | null;
  primary_pm_name: string | null;
  open_task_count: number;
  keys: { holder_type: string; holder_name: string | null } | null;
};
type StaffOption = { user_id: string; display_name: string | null; role: OrgRole };
type TemplateOption = { stage_key: string; name: string };

function toIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function defaultTitle(taskType: TaskType, property: PropertyOption | undefined): string {
  const place = property?.area || property?.full_address || "property";
  return `${TASK_TYPE_LABELS[taskType]} — ${place}`;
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
  const [review, setReview] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [propertyQuery, setPropertyQuery] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [taskType, setTaskType] = useState<TaskType>("inspection_quarterly");
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [overrideTemplate, setOverrideTemplate] = useState(false);
  const [showScheduled, setShowScheduled] = useState(false);
  const [openSameType, setOpenSameType] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    if (overdue) params.set("overdue", "1");
    if (mine) params.set("mine", "1");
    if (review) params.set("review", "1");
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
        setStaff(
          [...(staffData.staff ?? [])].sort(
            (a, b) => (STAFF_SORT_ORDER[a.role] ?? 9) - (STAFF_SORT_ORDER[b.role] ?? 9),
          ),
        );
        setTemplates(templateData.templates ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks.");
    }
  }, [mine, overdue, review, status, type]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedProperty = properties.find((property) => property.id === propertyId);
  const filteredProperties = useMemo(() => {
    const q = propertyQuery.trim().toLowerCase();
    if (!q) return properties;
    return properties.filter((property) =>
      [property.owner_name, property.full_address, property.area]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }, [properties, propertyQuery]);

  useEffect(() => {
    if (!selectedProperty) return;
    setTitle(defaultTitle(taskType, selectedProperty));
    if (selectedProperty.primary_pm_id) setAssigneeId(selectedProperty.primary_pm_id);
  }, [selectedProperty, taskType]);

  useEffect(() => {
    if (!propertyId || !taskType) {
      setOpenSameType(false);
      return;
    }
    fieldFetch<{ tasks: TaskRow[] }>(`/api/field/tasks?type=${taskType}`)
      .then((data) => {
        setOpenSameType(
          (data.tasks ?? []).some(
            (task) =>
              task.property?.id === propertyId &&
              task.status !== "completed" &&
              task.status !== "cancelled",
          ),
        );
      })
      .catch(() => setOpenSameType(false));
  }, [properties, propertyId, taskType]);

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const created = await fieldFetch<{ task: { id: string } }>("/api/field/tasks", {
        method: "POST",
        body: JSON.stringify({
          customer_property_id: propertyId || null,
          task_type: taskType,
          stage_key: overrideTemplate ? String(form.get("stage_key") || "") || null : TASK_TYPE_TO_STAGE[taskType] ?? null,
          title: title.trim(),
          assignee_id: assigneeId || null,
          due_at: toIso(String(form.get("due_at") || "")),
          scheduled_at: showScheduled ? toIso(String(form.get("scheduled_at") || "")) : null,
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

      <div className="flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          onClick={() => setReview(false)}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${!review ? "bg-[#0f172a] text-white" : "bg-white border border-slate-300"}`}
        >
          Open queue
        </button>
        <button
          type="button"
          onClick={() => setReview(true)}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${review ? "bg-[#e18f0a] text-[#0f172a]" : "bg-white border border-slate-300"}`}
        >
          Completed — review
        </button>
      </div>

      {!review ? (
        <>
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
        </>
      ) : null}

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
          <input
            value={propertyQuery}
            onChange={(e) => setPropertyQuery(e.target.value)}
            placeholder="Search owner or address"
            className="w-full rounded-xl border border-slate-300 px-3 py-2"
          />
          <div className="max-h-48 overflow-auto space-y-2">
            {filteredProperties.map((property) => (
              <button
                key={property.id}
                type="button"
                onClick={() => setPropertyId(property.id)}
                className={`w-full text-left rounded-xl border px-3 py-2 text-sm ${
                  propertyId === property.id ? "border-[#e18f0a] bg-amber-50" : "border-slate-200"
                }`}
              >
                <span className="font-semibold">{property.owner_name ?? "Owner"} · {property.full_address ?? property.area}</span>
                <span className="block text-xs text-slate-500 mt-1">
                  {property.property_status ?? "Occupancy unset"} · PM {property.primary_pm_name ?? "unassigned"} · Keys{" "}
                  {property.keys?.holder_type ?? "—"} · {property.open_task_count} open
                </span>
              </button>
            ))}
          </div>
          <select value={taskType} onChange={(e) => setTaskType(e.target.value as TaskType)} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            {TASK_TYPES.map((value) => (
              <option key={value} value={value}>{TASK_TYPE_LABELS[value]}</option>
            ))}
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Title" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            <option value="">Unassigned</option>
            {staff.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.display_name ?? "Staff"} · {member.role}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={overrideTemplate} onChange={(e) => setOverrideTemplate(e.target.checked)} />
            Override template
          </label>
          {overrideTemplate ? (
            <select name="stage_key" className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
              <option value="">Stage / template</option>
              {templates.map((template) => (
                <option key={template.stage_key} value={template.stage_key}>{template.name}</option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-slate-500">
              Checklist comes from {TASK_TYPE_LABELS[taskType]}
              {taskType === "inspection_adhoc" ? " (quarterly items, no stage completion)" : ""}.
            </p>
          )}
          {openSameType ? (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              An open {TASK_TYPE_LABELS[taskType]} task already exists on this property.
            </p>
          ) : null}
          <select name="priority" defaultValue="normal" className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
            {TASK_PRIORITIES.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
          <label className="block text-xs text-slate-500">Due
            <input name="due_at" type="datetime-local" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showScheduled} onChange={(e) => setShowScheduled(e.target.checked)} />
            Set scheduled time
          </label>
          {showScheduled ? (
            <input name="scheduled_at" type="datetime-local" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
          ) : null}
          <textarea name="internal_notes" placeholder="Internal notes" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
          <button type="submit" disabled={saving || (!propertyId && taskType !== "follow_up")} className="w-full rounded-xl bg-[#0f172a] text-white py-3 font-semibold disabled:opacity-60">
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
              <p className="text-sm text-slate-600 mt-1">
                {task.owner_name ? `${task.owner_name} · ` : ""}
                {task.property?.full_address ?? "No property"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {task.assignee_name} · {formatWhen(task.scheduled_at ?? task.due_at)}
              </p>
              {review ? (
                <div className="mt-2 text-xs text-slate-600 space-y-1">
                  <p>Completed {formatIst(task.completed_at)} IST</p>
                  <p>Internal: {task.internal_notes || "—"}</p>
                  <p>Owner summary: {task.owner_visible_summary || "—"}</p>
                  <p>{task.photo_count} photo(s)</p>
                </div>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </FieldShell>
  );
}
