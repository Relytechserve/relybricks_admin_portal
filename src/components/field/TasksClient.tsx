"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FieldShell, { Banner, EmptyState, ErrorBanner, Spinner } from "@/components/field/FieldShell";
import { FieldListSkeleton } from "@/components/field/FieldSkeletons";
import PropertyPicker, { type PropertyPickerOption } from "@/components/field/PropertyPicker";
import { fieldButton, fieldCheck, fieldControl, fieldPill } from "@/components/field/field-classes";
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
import PropertyIdentity from "@/components/field/PropertyIdentity";
import { propertyPrimaryLabel } from "@/lib/field/property-label";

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
  tenant_name?: string | null;
  assignee_name: string;
  photo_count: number;
  property: {
    id?: string;
    full_address: string | null;
    area?: string | null;
    city?: string | null;
    property_status: string | null;
    ops_mode?: string | null;
  } | null;
};
type PropertyOption = PropertyPickerOption & {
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
  const place = property ? propertyPrimaryLabel(property) : "property";
  return `${TASK_TYPE_LABELS[taskType]} — ${place}`;
}

export default function TasksClient({
  initial,
}: {
  initial?: {
    session: Session;
    tasks: TaskRow[];
    properties: PropertyOption[];
    staff: StaffOption[];
    templates: TemplateOption[];
  };
}) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(initial?.session ?? null);
  const [tasks, setTasks] = useState<TaskRow[]>(initial?.tasks ?? []);
  const [properties, setProperties] = useState<PropertyOption[]>(initial?.properties ?? []);
  const [staff, setStaff] = useState<StaffOption[]>(
    [...(initial?.staff ?? [])].sort((a, b) => (STAFF_SORT_ORDER[a.role] ?? 9) - (STAFF_SORT_ORDER[b.role] ?? 9)),
  );
  const [templates, setTemplates] = useState<TemplateOption[]>(initial?.templates ?? []);
  const [loading, setLoading] = useState(!initial);
  const [hydrated, setHydrated] = useState(!!initial);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [filterPropertyId, setFilterPropertyId] = useState("");
  const [overdue, setOverdue] = useState(false);
  const [mine, setMine] = useState(false);
  const [review, setReview] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
      const [me, taskData, propertyData, staffData, templateData] = await Promise.all([
        fieldFetch<Session>("/api/field/session"),
        fieldFetch<{ tasks: TaskRow[] }>(`/api/field/tasks?${params.toString()}`),
        fieldFetch<{ properties: PropertyOption[] }>("/api/field/properties"),
        fieldFetch<{ staff: StaffOption[] }>("/api/field/staff"),
        fieldFetch<{ templates: TemplateOption[] }>("/api/field/templates"),
      ]);
      setSession(me);
      setTasks(taskData.tasks ?? []);
      setProperties(propertyData.properties ?? []);
      if (me.isOps) {
        setStaff(
          [...(staffData.staff ?? [])].sort(
            (a, b) => (STAFF_SORT_ORDER[a.role] ?? 9) - (STAFF_SORT_ORDER[b.role] ?? 9),
          ),
        );
        setTemplates(templateData.templates ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tasks.");
    } finally {
      setLoading(false);
    }
  }, [mine, overdue, review, status, type]);

  useEffect(() => {
    if (initial && hydrated) {
      setHydrated(false);
      return;
    }
    void load();
  }, [hydrated, initial, load]);

  const selectedProperty = properties.find((property) => property.id === propertyId);
  const visibleTasks = useMemo(
    () => (filterPropertyId ? tasks.filter((task) => task.property?.id === filterPropertyId) : tasks),
    [filterPropertyId, tasks],
  );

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
      router.push(`/field/tasks/${created.task.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create task.");
    } finally {
      setSaving(false);
    }
  }

  if (loading && tasks.length === 0 && !session) {
    return <FieldListSkeleton title="Tasks" subtitle="Queue, filters, and new work" />;
  }

  return (
    <FieldShell title="Tasks" subtitle="Queue, filters, and new work">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setReview(false)}
          className={`${fieldPill} ${!review ? "bg-[#0f172a] text-white" : "border border-slate-300 bg-white"}`}
        >
          Open queue
        </button>
        <button
          type="button"
          onClick={() => setReview(true)}
          className={`${fieldPill} ${review ? "bg-[#e18f0a] text-[#0f172a]" : "border border-slate-300 bg-white"}`}
        >
          Completed — review
        </button>
      </div>

      {!review ? (
        <>
          <div className="mb-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={fieldControl}>
              <option value="">All statuses</option>
              {TASK_STATUSES.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} className={fieldControl}>
              <option value="">All types</option>
              {TASK_TYPES.map((value) => (
                <option key={value} value={value}>{TASK_TYPE_LABELS[value]}</option>
              ))}
            </select>
          </div>
          {properties.length > 0 ? (
            <div className="mb-3">
              <PropertyPicker
                properties={properties}
                value={filterPropertyId}
                onChange={setFilterPropertyId}
                label="Filter by property"
                placeholder="All properties"
              />
            </div>
          ) : null}
          <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-x-4">
            <label className={fieldCheck}>
              <input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} className="h-5 w-5 shrink-0" />
              Overdue
            </label>
            {session?.isOps ? (
              <label className={fieldCheck}>
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="h-5 w-5 shrink-0" />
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
          className={`${fieldButton} mb-4 w-full bg-[#e18f0a] text-[#0f172a]`}
        >
          {showForm ? "Close new task" : "+ New Task"}
        </button>
      ) : null}

      {showForm ? (
        <form onSubmit={(event) => void createTask(event)} className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <PropertyPicker
            properties={properties}
            value={propertyId}
            onChange={setPropertyId}
            placeholder="Search and select a property"
          />
          {selectedProperty ? (
            <p className="break-words text-xs text-slate-500">
              PM {selectedProperty.primary_pm_name ?? "unassigned"} · Keys {selectedProperty.keys?.holder_type ?? "—"} ·{" "}
              {selectedProperty.open_task_count} open
            </p>
          ) : null}
          <select value={taskType} onChange={(e) => setTaskType(e.target.value as TaskType)} className={fieldControl}>
            {TASK_TYPES.map((value) => (
              <option key={value} value={value}>{TASK_TYPE_LABELS[value]}</option>
            ))}
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Title" className={fieldControl} />
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={fieldControl}>
            <option value="">Unassigned</option>
            {staff.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.display_name ?? "Staff"} · {member.role}
              </option>
            ))}
          </select>
          <label className={fieldCheck}>
            <input type="checkbox" checked={overrideTemplate} onChange={(e) => setOverrideTemplate(e.target.checked)} className="h-5 w-5 shrink-0" />
            Override template
          </label>
          {overrideTemplate ? (
            <select name="stage_key" className={fieldControl}>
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
            <Banner>
              An open {TASK_TYPE_LABELS[taskType]} task already exists on this property.
            </Banner>
          ) : null}
          <select name="priority" defaultValue="normal" className={fieldControl}>
            {TASK_PRIORITIES.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
          <label className="block text-xs text-slate-500">Due
            <input name="due_at" type="datetime-local" className={`mt-1 ${fieldControl}`} />
          </label>
          <label className={fieldCheck}>
            <input type="checkbox" checked={showScheduled} onChange={(e) => setShowScheduled(e.target.checked)} className="h-5 w-5 shrink-0" />
            Set scheduled time
          </label>
          {showScheduled ? (
            <input name="scheduled_at" type="datetime-local" className={fieldControl} />
          ) : null}
          <textarea name="internal_notes" placeholder="Internal notes" className={fieldControl} />
          <button type="submit" disabled={saving || (!propertyId && taskType !== "follow_up")} className={`${fieldButton} w-full bg-[#0f172a] text-white`}>
            {saving ? <Spinner label="Creating…" /> : "Create task"}
          </button>
        </form>
      ) : null}

      {visibleTasks.length === 0 ? (
        <EmptyState title="No tasks match" body="Create a task or run the visit generator from My Day." />
      ) : (
        <div className="space-y-3">
          {visibleTasks.map((task) => {
            const property = task.property
              ? { ...task.property, owner_name: task.owner_name, tenant_name: task.tenant_name }
              : null;
            return (
              <Link key={task.id} href={`/field/tasks/${task.id}`} className="block min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#e18f0a]">
                  {TASK_TYPE_LABELS[task.task_type]} · {task.status}
                  {task.overdue ? " · overdue" : ""}
                </p>
                <h2 className="mt-1 break-words font-semibold">{task.title}</h2>
                {property ? <div className="mt-2"><PropertyIdentity property={property} /></div> : <p className="mt-1 text-sm text-slate-600">No property</p>}
                <p className="mt-1 break-words text-xs text-slate-500">
                  {task.assignee_name} · {formatWhen(task.scheduled_at ?? task.due_at)}
                </p>
                {review ? (
                  <div className="mt-2 space-y-1 break-words text-xs text-slate-600">
                    <p>Completed {formatIst(task.completed_at)} IST</p>
                    <p>Internal: {task.internal_notes || "—"}</p>
                    <p>Owner summary: {task.owner_visible_summary || "—"}</p>
                    <p>{task.photo_count} photo(s)</p>
                  </div>
                ) : null}
              </Link>
            );
          })}
        </div>
      )}
    </FieldShell>
  );
}
