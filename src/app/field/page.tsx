"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FieldShell, { Banner, EmptyState } from "@/components/field/FieldShell";
import { fieldFetch, formatDate, formatWhen } from "@/lib/field/client";
import { ROLE_LABELS, TASK_TYPE_LABELS, type OrgRole, type TaskType } from "@/lib/field/constants";
import { splitMyDayTasks } from "@/lib/field/dates";

type Session = {
  user: { displayName: string };
  orgRole: OrgRole;
  isOps: boolean;
};

type TaskCard = {
  id: string;
  title: string;
  task_type: TaskType;
  status: string;
  due_at: string | null;
  scheduled_at: string | null;
  overdue: boolean;
  owner_name: string | null;
  assignee_name?: string;
  property: {
    full_address: string | null;
    area: string | null;
    property_bhk: string | null;
    property_status: string | null;
  } | null;
  keys: { holder_type: string; holder_name: string | null } | null;
};

export default function FieldMyDayPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [zones, setZones] = useState<{ name: string }[]>([]);
  const [tasks, setTasks] = useState<TaskCard[]>([]);
  const [zoneCount, setZoneCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [me, taskData, zoneData] = await Promise.all([
        fieldFetch<Session & { zones: { name: string }[] }>("/api/field/me"),
        fieldFetch<{ tasks: TaskCard[] }>("/api/field/tasks?view=myday"),
        fieldFetch<{ zones: { id: string }[] }>("/api/field/zones"),
      ]);
      setSession(me);
      setZones(me.zones ?? []);
      setTasks(taskData.tasks ?? []);
      setZoneCount(zoneData.zones?.length ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load My Day.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const split = splitMyDayTasks(tasks);
  const overdue = split.overdue;
  const todayOnly = split.today;

  async function startTask(id: string) {
    try {
      await fieldFetch(`/api/field/tasks/${id}/start`, { method: "POST" });
      window.location.href = `/field/tasks/${id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start task.");
    }
  }

  async function generateVisits() {
    setGenerating(true);
    try {
      await fieldFetch("/api/field/visits/generate", { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate visits.");
    } finally {
      setGenerating(false);
    }
  }

  const zoneLabel = zones[0]?.name ?? (session?.isOps ? "All zones" : "No zone yet");
  const dateLabel = new Date().toLocaleDateString("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  function renderCard(task: TaskCard) {
    return (
      <article key={task.id} className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#e18f0a]">
          {TASK_TYPE_LABELS[task.task_type] ?? task.task_type}
        </p>
        <h2 className="font-semibold mt-1">{task.title}</h2>
        <p className="text-sm text-slate-600 mt-1">
          {task.owner_name ? `${task.owner_name} · ` : ""}
          {task.property?.full_address ?? "No property"}
          {task.property?.property_status ? ` · ${task.property.property_status}` : ""}
        </p>
        <p className="text-xs text-slate-500 mt-1">
          {formatWhen(task.scheduled_at ?? task.due_at)}
          {task.due_at ? ` · due ${formatDate(task.due_at)}` : ""}
          {task.overdue ? " · overdue" : ""}
          {task.assignee_name ? ` · ${task.assignee_name}` : ""}
        </p>
        {task.keys ? (
          <p className="text-xs text-slate-500 mt-1">
            Keys: {task.keys.holder_type}
            {task.keys.holder_name ? ` (${task.keys.holder_name})` : ""}
          </p>
        ) : null}
        <div className="mt-3 flex gap-2">
          {task.status === "in_progress" ? (
            <Link
              href={`/field/tasks/${task.id}`}
              className="flex-1 text-center rounded-xl bg-[#0f172a] text-white py-2 text-sm font-semibold"
            >
              Continue
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void startTask(task.id)}
              className="flex-1 rounded-xl bg-[#e18f0a] text-[#0f172a] py-2 text-sm font-semibold"
            >
              Start
            </button>
          )}
          <Link
            href={`/field/tasks/${task.id}`}
            className="flex-1 text-center rounded-xl border border-slate-300 py-2 text-sm font-semibold"
          >
            Open to complete
          </Link>
        </div>
      </article>
    );
  }

  return (
    <FieldShell
      title={session?.user.displayName ?? "My Day"}
      subtitle={`${dateLabel} IST · ${ROLE_LABELS[session?.orgRole ?? "field_pm"]} · Zone: ${zoneLabel}`}
    >
      {error ? <Banner>{error}</Banner> : null}

      {session?.isOps && (zoneCount === 0 || tasks.length === 0) ? (
        <Banner>
          <p className="font-semibold">Quick start</p>
          <p className="mt-1">
            Create a zone, assign a property, add a task, or run the visit generator. Vacant properties
            still need an ops mode before care visits can be scheduled.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/field/properties" className="rounded-lg bg-[#0f172a] text-white px-3 py-1.5 text-xs font-semibold">
              Zones & properties
            </Link>
            <Link href="/field/tasks" className="rounded-lg bg-[#0f172a] text-white px-3 py-1.5 text-xs font-semibold">
              Add a task
            </Link>
            <button
              type="button"
              onClick={() => void generateVisits()}
              disabled={generating}
              className="rounded-lg bg-[#e18f0a] text-[#0f172a] px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              {generating ? "Running…" : "Run visit generator now"}
            </button>
          </div>
        </Banner>
      ) : null}

      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Today</p>
          <p className="text-2xl font-semibold mt-1">{todayOnly.length}</p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Overdue</p>
          <p className="text-2xl font-semibold mt-1 text-amber-700">{overdue.length}</p>
        </div>
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          title="Nothing scheduled"
          body="When visits and tasks are assigned, they will show up here for the day."
        />
      ) : (
        <div className="space-y-6">
          {todayOnly.length > 0 ? (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-700">Today</h2>
              {todayOnly.map(renderCard)}
            </section>
          ) : null}
          {overdue.length > 0 ? (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-amber-800">Overdue</h2>
              {overdue.map(renderCard)}
            </section>
          ) : null}
        </div>
      )}
    </FieldShell>
  );
}
