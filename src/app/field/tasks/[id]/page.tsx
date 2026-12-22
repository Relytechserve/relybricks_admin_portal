"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, { Banner } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { compressImageFile } from "@/lib/field/compress-image";
import { KEY_HOLDER_TYPES, TASK_TYPE_LABELS, type KeyHolderType, type TaskType } from "@/lib/field/constants";
import { keysAreDirty, type KeyDraft } from "@/lib/field/keys";
import { whatsappHref } from "@/lib/field/owners";
import { createClient } from "@/lib/supabase";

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

type Owner = {
  name: string | null;
  phone: string | null;
  whatsapp: string | null;
  preferred_contact: string | null;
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
  property: {
    id: string;
    full_address: string | null;
    area: string | null;
    city: string | null;
    property_bhk: string | null;
    property_sqft: number | null;
    property_furnishing: string | null;
    property_status: string | null;
    ops_mode: string | null;
  } | null;
  owner: Owner | null;
  previousVisits: {
    id: string;
    visit_kind: string;
    completed_at: string | null;
    owner_summary: string | null;
    internal_notes: string | null;
    photos: Attachment[];
  }[];
  keys: { holder_type: string; holder_name: string | null; copies_count?: number } | null;
};

export default function FieldTaskDetailPage() {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [sessionOps, setSessionOps] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [summary, setSummary] = useState("");
  const [countsAsQuarterly, setCountsAsQuarterly] = useState(false);
  const [keyDraft, setKeyDraft] = useState<KeyDraft>({ holder_type: "pm", holder_name: "", copies_count: 1 });
  const [initialKeys, setInitialKeys] = useState<KeyDraft | null>(null);
  const [keysTouched, setKeysTouched] = useState(false);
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
      if (data.keys) {
        const draft = {
          holder_type: data.keys.holder_type,
          holder_name: data.keys.holder_name ?? "",
          copies_count: data.keys.copies_count ?? 1,
        };
        setKeyDraft(draft);
        setInitialKeys(draft);
      } else {
        setKeyDraft({ holder_type: "office", holder_name: "", copies_count: 1 });
        setInitialKeys(null);
      }
      setKeysTouched(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load task.");
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const photoCount = useMemo(
    () => (detail?.attachments ?? []).filter((attachment) => attachment.kind === "photo").length,
    [detail],
  );

  async function patchItem(item: ChecklistItem, patch: { is_done?: boolean; value?: string | null }) {
    if (item.item_type === "photo" && patch.is_done && photoCount === 0) {
      setError("Add a photo before marking this photo item done.");
      return;
    }
    await fieldFetch(`/api/field/tasks/${params.id}/checklist/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await load();
  }

  async function maybeSaveKeys() {
    if (!detail?.task.customer_property_id) return;
    if (!keysTouched || !keysAreDirty(initialKeys, keyDraft)) return;
    await fieldFetch(`/api/field/properties/${detail.task.customer_property_id}/keys`, {
      method: "POST",
      body: JSON.stringify({
        holder_type: keyDraft.holder_type,
        holder_name: keyDraft.holder_name || null,
        copies_count: keyDraft.copies_count,
      }),
    });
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
      await maybeSaveKeys();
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
      await fieldFetch(`/api/field/tasks/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          internal_notes: notes,
          owner_visible_summary: summary,
          counts_as_quarterly: detail?.task.task_type === "inspection_adhoc" ? countsAsQuarterly : undefined,
        }),
      });
      await maybeSaveKeys();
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

  async function uploadFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    setError(null);
    try {
      const supabase = createClient();
      for (const raw of Array.from(fileList)) {
        const file = await compressImageFile(raw);
        const signed = await fieldFetch<{ path: string; token: string; kind: string }>(
          `/api/field/tasks/${params.id}/media/sign`,
          {
            method: "POST",
            body: JSON.stringify({ filename: file.name, contentType: file.type, kind: "photo" }),
          },
        );
        const { error: uploadError } = await supabase.storage
          .from("task-media")
          .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type });
        if (uploadError) throw new Error(uploadError.message);
        await fieldFetch(`/api/field/tasks/${params.id}/media/register`, {
          method: "POST",
          body: JSON.stringify({ storage_path: signed.path, kind: signed.kind }),
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  async function removeAttachment(id: string) {
    await fieldFetch(`/api/field/tasks/${params.id}/media/${id}`, { method: "DELETE" });
    await load();
  }

  const task = detail?.task;
  const wa = whatsappHref(detail?.owner?.whatsapp || detail?.owner?.phone);

  return (
    <FieldShell
      title={task ? `${TASK_TYPE_LABELS[task.task_type]}` : "Task"}
      subtitle={detail?.property?.full_address ?? task?.title}
    >
      <Link href="/field/tasks" className="text-sm text-slate-600">← Tasks</Link>
      {error ? <div className="mt-3"><Banner>{error}</Banner></div> : null}
      {task && detail ? (
        <div className="mt-3 space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
            <h2 className="font-semibold">{task.title}</h2>
            <p className="text-sm text-slate-600">Status: {task.status}</p>
            {detail.owner ? (
              <div className="text-sm">
                <p className="font-medium">{detail.owner.name}</p>
                <p className="text-slate-600">Preferred: {detail.owner.preferred_contact ?? "—"}</p>
                <div className="flex gap-3 mt-1">
                  {detail.owner.phone ? <a className="text-[#e18f0a] font-semibold" href={`tel:${detail.owner.phone}`}>Call</a> : null}
                  {wa ? <a className="text-[#e18f0a] font-semibold" href={wa} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                </div>
              </div>
            ) : null}
            {detail.property ? (
              <p className="text-sm text-slate-600">
                {[detail.property.area, detail.property.city, detail.property.property_bhk ? `${detail.property.property_bhk} BHK` : null, detail.property.property_sqft ? `${detail.property.property_sqft} sqft` : null, detail.property.property_furnishing]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            <p className="text-sm">
              Occupancy: {detail.property?.property_status ?? "—"}
              {detail.property?.ops_mode ? ` · ${detail.property.ops_mode}` : ""}
            </p>
            <p className="text-sm">
              Keys: {detail.keys ? `${detail.keys.holder_type}${detail.keys.holder_name ? ` (${detail.keys.holder_name})` : ""} · ${detail.keys.copies_count ?? 1} copies` : "Not recorded"}
            </p>
            {detail.property ? (
              <Link href={`/field/properties/${detail.property.id}`} className="text-sm font-semibold text-[#0f172a]">
                Open property master
              </Link>
            ) : null}
            {task.started_at ? <p className="text-sm text-slate-600">Started {formatWhen(task.started_at)} IST</p> : null}
            {task.completed_at ? <p className="text-sm text-slate-600">Completed {formatWhen(task.completed_at)} IST</p> : null}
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
                    {item.item_type === "photo" ? (
                      <label className="mt-2 inline-flex rounded-lg bg-[#0f172a] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer">
                        Add photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/heic"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => void uploadFiles(e.target.files)}
                        />
                      </label>
                    ) : item.item_type !== "check" ? (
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
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
              capture="environment"
              multiple
              onChange={(e) => void uploadFiles(e.target.files)}
              className="text-sm mb-3"
            />
            <div className="grid grid-cols-3 gap-2">
              {detail.attachments.map((attachment) => (
                <div key={attachment.id} className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                  <a href={attachment.signedUrl ?? "#"} target="_blank" rel="noreferrer">
                    {attachment.kind === "photo" && attachment.signedUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={attachment.signedUrl} alt="" className="w-full h-20 object-cover" />
                    ) : (
                      <span className="block p-2 text-xs">{attachment.kind}</span>
                    )}
                  </a>
                  <button type="button" onClick={() => void removeAttachment(attachment.id)} className="w-full text-xs py-1 text-red-700">
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </section>

          {detail.previousVisits.length > 0 ? (
            <section className="rounded-2xl bg-white border border-slate-200 p-4">
              <h2 className="font-semibold mb-2">Previous visits</h2>
              {detail.previousVisits.map((visit) => (
                <div key={visit.id} className="text-sm border-b border-slate-100 py-2 last:border-0">
                  <p>{visit.visit_kind} · {formatWhen(visit.completed_at)}</p>
                  <p className="text-slate-600">{visit.owner_summary || visit.internal_notes || "No notes"}</p>
                </div>
              ))}
            </section>
          ) : null}

          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
            <label className="block text-sm font-medium">Internal notes (staff only)
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" rows={3} />
            </label>
            <label className="block text-sm font-medium">Owner-visible summary
              <textarea value={summary} onChange={(e) => setSummary(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" rows={3} />
            </label>
            {detail.property ? (
              <>
                <label className="block text-sm font-medium">Key holder
                  <select
                    value={keyDraft.holder_type}
                    onChange={(e) => {
                      setKeysTouched(true);
                      setKeyDraft((prev) => ({ ...prev, holder_type: e.target.value as KeyHolderType }));
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    {KEY_HOLDER_TYPES.map((value) => (
                      <option key={value} value={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <input
                  value={keyDraft.holder_name}
                  onChange={(e) => {
                    setKeysTouched(true);
                    setKeyDraft((prev) => ({ ...prev, holder_name: e.target.value }));
                  }}
                  placeholder="Holder name"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </>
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
