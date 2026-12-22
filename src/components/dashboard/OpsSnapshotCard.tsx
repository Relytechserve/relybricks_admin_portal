"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fieldFetch } from "@/lib/field/client";

type Snapshot = {
  openTasks: number;
  overdueTasks: number;
  vacantNeedsMode: number;
  completedNeedsReview: number;
};

export default function OpsSnapshotCard() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    fieldFetch<Snapshot>("/api/field/ops-snapshot")
      .then(setSnapshot)
      .catch(() => setSnapshot(null));
  }, []);

  if (!snapshot) return null;

  return (
    <Link href="/field" className="block mt-6 bg-white rounded-xl border border-stone-200 p-4 hover:border-violet-300">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-stone-900">Operations snapshot</h2>
          <p className="text-sm text-stone-500 mt-0.5">Open the Field App for tasks, visits, and property master.</p>
        </div>
        <span className="text-sm font-semibold text-violet-700">Open Field App</span>
      </div>
      <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
        <div>
          <p className="text-stone-500">Open tasks</p>
          <p className="text-xl font-semibold">{snapshot.openTasks}</p>
        </div>
        <div>
          <p className="text-stone-500">Overdue</p>
          <p className="text-xl font-semibold text-amber-700">{snapshot.overdueTasks}</p>
        </div>
        <div>
          <p className="text-stone-500">Vacant — pick mode</p>
          <p className="text-xl font-semibold">{snapshot.vacantNeedsMode}</p>
        </div>
        <div>
          <p className="text-stone-500">Completed — review</p>
          <p className="text-xl font-semibold">{snapshot.completedNeedsReview}</p>
        </div>
      </div>
    </Link>
  );
}
