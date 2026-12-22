"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FieldShell, { Banner, EmptyState, ErrorBanner, Spinner } from "@/components/field/FieldShell";
import { FieldListSkeleton } from "@/components/field/FieldSkeletons";
import { fieldButton, fieldPill } from "@/components/field/field-classes";
import { fieldFetch, formatDate, formatWhen } from "@/lib/field/client";
import { ROLE_LABELS, TASK_TYPE_LABELS, type OrgRole, type TaskType } from "@/lib/field/constants";
import { splitMyDayTasks } from "@/lib/field/dates";
import PropertyIdentity from "@/components/field/PropertyIdentity";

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
  tenant_name?: string | null;
  assignee_name?: string;
  property: {
    full_address: string | null;
    area: string | null;
    city?: string | null;
    property_bhk: string | null;
    property_status: string | null;
    ops_mode?: string | null;
  } | null;
  keys: { holder_type: string; holder_name: string | null } | null;
};

export default function MyDayClient({
  initial,
}: {
  initial?: {
    session: Session & { zones: { name: string }[] };
    tasks: TaskCard[];
  };
}) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(initial?.session ?? null);
  const [zones, setZones] = useState<{ name: string }[]>(initial?.session.zones ?? []);
  const [tasks, setTasks] = useState<TaskCard[]>(initial?.tasks ?? []);
  const [zoneCount, setZoneCount] = useState(initial?.session.zones?.length ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initial);
  const [generating, setGenerating] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [me, taskData] = await Promise.all([
        fieldFetch<Session & { zones: { name: string }[] }>("/api/field/me"),
        fieldFetch<{ tasks: TaskCard[] }>("/api/field/tasks?view=myday"),
      ]);
      setSession(me);
      setZones(me.zones ?? []);
      setTasks(taskData.tasks ?? []);
      setZoneCount(me.zones?.length ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load My Day.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initial) return;
    void load();
  }, [initial, load]);

  const split = splitMyDayTasks(tasks);
  const overdue = split.overdue;
  const todayOnly = split.today;

  async function startTask(id: string) {
    setStartingId(id);
    setTasks((current) => current.map((task) => (task.id === id ? { ...task, status: "in_progress" } : task)));
    try {
      await fieldFetch(`/api/field/tasks/${id}/start`, { method: "POST" });
      router.push(`/field/tasks/${id}`);
    } catch (err) {
      setTasks((current) => current.map((task) => (task.id === id ? { ...task, status: "open" } : task)));
      setError(err instanceof Error ? err.message : "Could not start task.");
      setStartingId(null);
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
    const property = task.property
      ? { ...task.property, owner_name: task.owner_name, tenant_name: task.tenant_name }
      : null;
    return (
      <article key={task.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#e18f0a]">
          {TASK_TYPE_LABELS[task.task_type] ?? task.task_type}
        </p>
        <h2 className="mt-1 break-words font-semibold">{task.title}</h2>
        {property ? <div className="mt-2"><PropertyIdentity property={property} /></div> : <p className="mt-1 text-sm text-slate-600">No property</p>}
        <p className="mt-1 break-words text-xs text-slate-500">
          {formatWhen(task.scheduled_at ?? task.due_at)}
          {task.due_at ? ` · due ${formatDate(task.due_at)}` : ""}
          {task.overdue ? " · overdue" : ""}
          {task.assignee_name ? ` · ${task.assignee_name}` : ""}
        </p>
        {task.keys ? (
          <p className="mt-1 break-words text-xs text-slate-500">
            Keys: {task.keys.holder_type}
            {task.keys.holder_name ? ` (${task.keys.holder_name})` : ""}
          </p>
        ) : null}
        <div className="mt-3 flex gap-2">
          {task.status === "in_progress" ? (
            <Link
              href={`/field/tasks/${task.id}`}
              className={`${fieldButton} flex-1 bg-[#0f172a] text-sm text-white`}
            >
              Continue
            </Link>
          ) : (
            <button
              type="button"
              disabled={startingId === task.id}
              onClick={() => void startTask(task.id)}
              className={`${fieldButton} flex-1 bg-[#e18f0a] text-sm text-[#0f172a]`}
            >
              {startingId === task.id ? <Spinner label="Starting…" /> : "Start"}
            </button>
          )}
          <Link
            href={`/field/tasks/${task.id}`}
            className={`${fieldButton} flex-1 border border-slate-300 text-sm`}
          >
            Open
          </Link>
        </div>
      </article>
    );
  }

  if (loading && !session) {
    return <FieldListSkeleton title="My Day" subtitle="Loading today's work" />;
  }

  return (
    <FieldShell
      title={session?.user.displayName ?? "My Day"}
      subtitle={`${dateLabel} IST · ${ROLE_LABELS[session?.orgRole ?? "field_pm"]} · Zone: ${zoneLabel}`}
    >
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}

      {session?.isOps && (zoneCount === 0 || tasks.length === 0) ? (
        <Banner>
          <p className="font-semibold">Quick start</p>
          <p className="mt-1">
            Create a zone, assign a property, add a task, or run the visit generator. Vacant properties
            still need an ops mode before care visits can be scheduled.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/field/properties" className={`${fieldPill} bg-[#0f172a] text-white`}>
              Zones & properties
            </Link>
            <Link href="/field/tasks" className={`${fieldPill} bg-[#0f172a] text-white`}>
              Add a task
            </Link>
            <button
              type="button"
              onClick={() => void generateVisits()}
              disabled={generating}
              className={`${fieldPill} bg-[#e18f0a] text-[#0f172a]`}
            >
              {generating ? "Running…" : "Run visit generator now"}
            </button>
          </div>
        </Banner>
      ) : null}

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Today</p>
          <p className="mt-1 text-2xl font-semibold">{todayOnly.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Overdue</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700">{overdue.length}</p>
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
