"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, { Banner } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { KEY_HOLDER_TYPES, TASK_TYPE_LABELS, type KeyHolderType, type TaskType } from "@/lib/field/constants";

type ChecklistItem = {
  id: string;
  label: string;
  item_type: string;
  is_blocker: boolean;
  value: string | null;
  is_done: boolean;
  reuse_source: string | null;
};

type Attachment = {
  id: string;
  kind: string;
  storage_path: string;
  signedUrl: string | null;
};

type Detail = {
  task: {
    id: string;
    title: string;
    task_type: TaskType;
    status: string;
    started_at: string | null;
    completed_at: string | null;
    internal_notes: string | null;
    owner_visible_summary: string | null;
    customer_property_id: string | null;
  };
  checklist: ChecklistItem[];
  attachments: Attachment[];
  visit: { counts_as_quarterly: boolean } | null;
  property: { id: string; full_address: string | null } | null;
  keys: { holder_type: string; holder_name: string | null } | null;
};

export default function FieldTaskDetailPage() {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [sessionOps, setSessionOps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [summary, setSummary] = useState("");
  const [countsAsQuarterly, setCountsAsQuarterly] = useState(false);
  const [holder, setHolder] = useState<KeyHolderType>("office");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [data, session] = await Promise.all([
        fieldFetch<Detail>(`/api/field/tasks/${params.id}`),
        fieldFetch<{ isOps: boolean }>("/api/field/session"),
      ]);
      setDetail(data);
      setSessionOps(session.isOps);
      setNotes(data.task.internal_notes ?? "");
      setSummary(data.task.owner_visible_summary ?? "");
      setCountsAsQuarterly(data.visit?.counts_as_quarterly === true);
      if (data.keys?.holder_type && (KEY_HOLDER_TYPES as readonly string[]).includes(data.keys.holder_type)) {
        setHolder(data.keys.holder_type as KeyHolderType);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load task.");
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function patchItem(item: ChecklistItem, patch: { is_done?: boolean; value?: string | null }) {
    await fieldFetch(`/api/field/tasks/${params.id}/checklist/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await load();
  }

  async function saveNotes() {
    setSaving(true);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          internal_notes: notes,
          owner_visible_summary: summary,
          counts_as_quarterly: detail?.task.task_type === "inspection_adhoc" ? countsAsQuarterly : undefined,
        }),
      });
      if (detail?.task.customer_property_id) {
        await fieldFetch(`/api/field/properties/${detail.task.customer_property_id}/keys`, {
          method: "POST",
          body: JSON.stringify({ holder_type: holder, holder_name: detail.keys?.holder_name ?? null }),
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function start() {
    await fieldFetch(`/api/field/tasks/${params.id}/start`, { method: "POST" });
    await load();
  }

  async function complete() {
    setSaving(true);
    try {
      await saveNotes();
      await fieldFetch(`/api/field/tasks/${params.id}/complete`, {
        method: "POST",
        body: JSON.stringify({
          counts_as_quarterly: countsAsQuarterly,
          internal_notes: notes,
          owner_visible_summary: summary,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete task.");
    } finally {
      setSaving(false);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/media`, { method: "POST", body: data });
      form.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  const task = detail?.task;

  return (
    <FieldShell
      title={task ? `${TASK_TYPE_LABELS[task.task_type]}` : "Task"}
      subtitle={detail?.property?.full_address ?? task?.title}
    >
      <Link href="/field/tasks" className="text-sm text-slate-600">← Tasks</Link>
      {error ? <div className="mt-3"><Banner>{error}</Banner></div> : null}
      {task ? (
        <div className="mt-3 space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold">{task.title}</h2>
            <p className="text-sm text-slate-600 mt-1">Status: {task.status}</p>
            {task.started_at ? <p className="text-sm text-slate-600">Started {formatWhen(task.started_at)} (server time)</p> : null}
            {task.completed_at ? <p className="text-sm text-slate-600">Completed {formatWhen(task.completed_at)} (server time)</p> : null}
            {task.status === "open" ? (
              <button type="button" onClick={() => void start()} className="mt-3 w-full rounded-xl bg-[#e18f0a] text-[#0f172a] py-2 font-semibold">
                Start
              </button>
            ) : null}
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold mb-3">Checklist</h2>
            {detail.checklist.length === 0 ? (
              <p className="text-sm text-slate-600">No checklist items on this task.</p>
            ) : (
              <ul className="space-y-3">
                {detail.checklist.map((item) => (
                  <li key={item.id} className="border-b border-slate-100 pb-3 last:border-0">
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={item.is_done}
                        onChange={(e) => void patchItem(item, { is_done: e.target.checked })}
                        className="mt-1"
                      />
                      <span>
                        <span className="font-medium">{item.label}</span>
                        {item.is_blocker ? <span className="ml-2 text-[11px] uppercase text-amber-700">Blocker</span> : null}
                        {item.reuse_source ? <span className="block text-xs text-slate-500">Reused from {item.reuse_source}</span> : null}
                      </span>
                    </label>
                    {item.item_type !== "check" ? (
                      <input
                        defaultValue={item.value ?? ""}
                        onBlur={(e) => void patchItem(item, { value: e.target.value, is_done: item.is_done || !!e.target.value })}
                        placeholder={item.item_type}
                        className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    ) : item.value ? (
                      <p className="text-xs text-slate-500 mt-1">{item.value}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <h2 className="font-semibold mb-3">Photos & files</h2>
            <form onSubmit={(event) => void upload(event)} className="flex gap-2 mb-3">
              <input name="file" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf" required className="text-sm" />
              <button type="submit" className="rounded-xl bg-[#0f172a] text-white px-3 py-2 text-sm font-semibold">Upload</button>
            </form>
            <div className="grid grid-cols-3 gap-2">
              {detail.attachments.map((attachment) => (
                <a key={attachment.id} href={attachment.signedUrl ?? "#"} target="_blank" rel="noreferrer" className="block rounded-xl overflow-hidden border border-slate-200 bg-slate-50 min-h-20">
                  {attachment.kind === "photo" && attachment.signedUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={attachment.signedUrl} alt="" className="w-full h-20 object-cover" />
                  ) : (
                    <span className="block p-2 text-xs">{attachment.kind}</span>
                  )}
                </a>
              ))}
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
            <label className="block text-sm font-medium">Internal notes (staff only)
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" rows={3} />
            </label>
            <label className="block text-sm font-medium">Owner-visible summary
              <textarea value={summary} onChange={(e) => setSummary(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" rows={3} />
            </label>
            {detail.property ? (
              <label className="block text-sm font-medium">Key holder
                <select value={holder} onChange={(e) => setHolder(e.target.value as KeyHolderType)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 bg-white">
                  {KEY_HOLDER_TYPES.map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {task.task_type === "inspection_adhoc" && sessionOps ? (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={countsAsQuarterly}
                  onChange={(e) => setCountsAsQuarterly(e.target.checked)}
                  disabled={task.status === "completed"}
                />
                Counts as quarterly visit
              </label>
            ) : null}
            <button type="button" onClick={() => void saveNotes()} disabled={saving} className="w-full rounded-xl border border-slate-300 py-2 font-semibold">
              Save
            </button>
            {task.status !== "completed" ? (
              <button type="button" onClick={() => void complete()} disabled={saving} className="w-full rounded-xl bg-[#0f172a] text-white py-3 font-semibold">
                Complete
              </button>
            ) : null}
          </section>
        </div>
      ) : null}
    </FieldShell>
  );
}
