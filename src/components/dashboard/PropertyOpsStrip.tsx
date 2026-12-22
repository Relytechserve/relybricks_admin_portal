"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fieldFetch } from "@/lib/field/client";

type OpsDetail = {
  property: {
    property_status: string | null;
    ops_mode: string | null;
    needs_mode: boolean;
    primary_pm_name: string | null;
    next_visit_due: string | null;
  };
  keys: { holder_type: string; holder_name: string | null } | null;
  stages: { stage_key: string; status: string }[];
  recentTasks: { status: string }[];
};

export default function PropertyOpsStrip({ propertyId }: { propertyId: string }) {
  const [detail, setDetail] = useState<OpsDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fieldFetch<OpsDetail>(`/api/field/properties/${propertyId}`)
      .then(setDetail)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Ops details unavailable"));
  }, [propertyId]);

  async function startOnboarding() {
    setBusy(true);
    try {
      const result = await fieldFetch<{ taskId: string }>(`/api/field/properties/${propertyId}/start-onboarding`, {
        method: "POST",
      });
      window.location.href = `/field/tasks/${result.taskId}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start onboarding.");
    } finally {
      setBusy(false);
    }
  }

  async function pickMode(ops_mode: "active_letting" | "care_only_vacant") {
    try {
      await fieldFetch(`/api/field/properties/${propertyId}`, {
        method: "PATCH",
        body: JSON.stringify({ ops_mode }),
      });
      const refreshed = await fieldFetch<OpsDetail>(`/api/field/properties/${propertyId}`);
      setDetail(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set mode.");
    }
  }

  if (error) {
    return <p className="mt-2 text-xs text-amber-700">{error}</p>;
  }
  if (!detail) {
    return <p className="mt-2 text-xs text-stone-500">Loading operations…</p>;
  }

  const currentStage =
    detail.stages.find((stage) => stage.status === "in_progress") ??
    detail.stages.find((stage) => stage.status === "pending") ??
    detail.stages[detail.stages.length - 1];
  const openTasks = detail.recentTasks.filter(
    (task) => task.status !== "completed" && task.status !== "cancelled",
  ).length;

  return (
    <div className="mt-3 rounded-lg border border-stone-200 bg-white p-3 text-xs text-stone-700 space-y-2">
      <div className="flex flex-wrap gap-2">
        <span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold">
          {detail.property.property_status ?? "Occupancy unset"}
        </span>
        <span className="rounded-full bg-stone-100 px-2 py-0.5">
          {detail.property.ops_mode ?? "mode not set"}
        </span>
        {currentStage ? (
          <span className="rounded-full bg-violet-50 text-violet-800 px-2 py-0.5">
            {currentStage.stage_key} · {currentStage.status}
          </span>
        ) : null}
      </div>
      {detail.property.needs_mode ? (
        <div className="rounded-md bg-amber-50 border border-amber-200 p-2">
          <p className="font-semibold text-amber-950">Vacant — pick mode</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void pickMode("active_letting")} className="rounded bg-stone-900 text-white px-2 py-1">
              Active Letting
            </button>
            <button type="button" onClick={() => void pickMode("care_only_vacant")} className="rounded bg-amber-500 text-stone-900 px-2 py-1">
              Care-Only Vacant
            </button>
          </div>
        </div>
      ) : null}
      <p>PM: {detail.property.primary_pm_name ?? "Unassigned"}</p>
      <p>Next visit: {detail.property.next_visit_due ?? "Not set"}</p>
      <p>
        Keys: {detail.keys ? `${detail.keys.holder_type}${detail.keys.holder_name ? ` (${detail.keys.holder_name})` : ""}` : "Not recorded"}
      </p>
      <p>Open tasks: {openTasks}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <Link href={`/field/properties/${propertyId}`} className="rounded border border-stone-300 px-2 py-1 font-semibold">
          Open in Field App
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => void startOnboarding()}
          className="rounded bg-violet-600 text-white px-2 py-1 font-semibold disabled:opacity-60"
        >
          {busy ? "Starting…" : "Start Onboarding"}
        </button>
      </div>
    </div>
  );
}
