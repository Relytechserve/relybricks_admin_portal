"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, { Banner } from "@/components/field/FieldShell";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { compressImageFile } from "@/lib/field/compress-image";
import {
  BLOCK_REASONS,
  OVERRIDE_REASONS,
} from "@/lib/field/execution";
import { KEY_HOLDER_TYPES, TASK_TYPE_LABELS, type KeyHolderType, type TaskType } from "@/lib/field/constants";
import { keysAreDirty, type KeyDraft } from "@/lib/field/keys";
import { whatsappHref } from "@/lib/field/owners";
import { displayReuseValue } from "@/lib/field/reuse";
import { createClient } from "@/lib/supabase";

type ChecklistItem = {
  id: string;
  label: string;
  item_type: string;
  is_blocker: boolean;
  value: string | null;
  is_done: boolean;
  reuse_source: string | null;
  outcome?: string | null;
  note?: string | null;
  exception_reason?: string | null;
};

type Attachment = { id: string; kind: string; storage_path: string; signedUrl: string | null };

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
    assignee_id: string | null;
    assignee_name: string | null;
    exception_type?: string | null;
    exception_note?: string | null;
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
  owner: { name: string | null; phone: string | null; whatsapp: string | null; preferred_contact: string | null } | null;
  previousVisits: { id: string; visit_kind: string; completed_at: string | null; owner_summary: string | null; internal_notes: string | null }[];
  keys: { holder_type: string; holder_name: string | null; copies_count?: number } | null;
  skippedBlockers?: number;
  activity?: { id: string; created_at: string; actor_email: string | null; action: string; summary: string }[];
  staff?: { user_id: string; display_name: string | null }[];
};

function isOwnerSummaryLabel(label: string) {
  return /owner[- ]visible summary/i.test(label);
}

export default function FieldTaskDetailPage() {
  const params = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [session, setSession] = useState<{ isOps: boolean; user: { id: string } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [summary, setSummary] = useState("");
  const [countsAsQuarterly, setCountsAsQuarterly] = useState(false);
  const [keyDraft, setKeyDraft] = useState<KeyDraft>({ holder_type: "office", holder_name: "", copies_count: 1 });
  const [initialKeys, setInitialKeys] = useState<KeyDraft | null>(null);
  const [keysTouched, setKeysTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [overrideOn, setOverrideOn] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideNote, setOverrideNote] = useState("");
  const [assignTo, setAssignTo] = useState("");
  const [lifeReason, setLifeReason] = useState("");
  const [blockReason, setBlockReason] = useState("locked_access");
  const [rescheduleAt, setRescheduleAt] = useState("");
  const [showActivity, setShowActivity] = useState(false);
  const [skipReason, setSkipReason] = useState<Record<string, string>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      const [data, me] = await Promise.all([
        fieldFetch<Detail>(`/api/field/tasks/${params.id}`),
        fieldFetch<{ isOps: boolean; user: { id: string } }>("/api/field/session"),
      ]);
      setDetail(data);
      setSession(me);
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
  const required = (detail?.checklist ?? []).filter((item) => item.is_blocker);
  const requiredDone = required.filter((item) => {
    const outcome = item.outcome ?? (item.is_done ? "pass" : "pending");
    if (item.item_type === "photo") return photoCount > 0 || outcome === "skipped_exception";
    return outcome === "pass" || outcome === "skipped_exception" || outcome === "na";
  }).length;
  const issueCount = (detail?.checklist ?? []).filter((item) => item.outcome === "issue").length;
  const skipCount = detail?.skippedBlockers ?? 0;

  const closed = detail?.task.status === "completed" || detail?.task.status === "cancelled";
  const unassigned = !detail?.task.assignee_id;
  const isAssignee = !!session && detail?.task.assignee_id === session.user.id;
  const needsOverride = !!session?.isOps && !!detail?.task.assignee_id && !isAssignee;
  const overrideReady = overrideOn && !!overrideReason;
  const canEdit = !closed && !unassigned && (isAssignee || (needsOverride && overrideReady));

  function overridePayload() {
    if (!needsOverride) return {};
    return {
      override: true,
      override_reason: overrideNote.trim() ? `${overrideReason}: ${overrideNote.trim()}` : overrideReason,
    };
  }

  async function patchItem(item: ChecklistItem, patch: Record<string, unknown>) {
    if (!canEdit) return;
    await fieldFetch(`/api/field/tasks/${params.id}/checklist/${item.id}`, {
      method: "PATCH",
      body: JSON.stringify({ ...patch, ...overridePayload() }),
    });
    await load();
  }

  async function maybeSaveKeys() {
    if (!canEdit || !detail?.task.customer_property_id) return;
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
    if (!canEdit) return;
    setSaving(true);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          internal_notes: notes,
          owner_visible_summary: summary,
          counts_as_quarterly: detail?.task.task_type === "inspection_adhoc" ? countsAsQuarterly : undefined,
          ...overridePayload(),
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

  async function lifecycle(action: string, extra: Record<string, unknown> = {}) {
    setSaving(true);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({ action, reason: lifeReason, ...overridePayload(), ...extra }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update task.");
    } finally {
      setSaving(false);
    }
  }

  async function start() {
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/start`, {
        method: "POST",
        body: JSON.stringify(overridePayload()),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start task.");
    }
  }

  async function complete() {
    if (!canEdit) return;
    setSaving(true);
    try {
      await saveNotes();
      await fieldFetch(`/api/field/tasks/${params.id}/complete`, {
        method: "POST",
        body: JSON.stringify({
          counts_as_quarterly: countsAsQuarterly,
          internal_notes: notes,
          owner_visible_summary: summary,
          ...overridePayload(),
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
    if (!fileList?.length || !canEdit) return;
    setError(null);
    try {
      const supabase = createClient();
      for (const raw of Array.from(fileList)) {
        const file = await compressImageFile(raw);
        const signed = await fieldFetch<{ path: string; token: string; kind: string }>(
          `/api/field/tasks/${params.id}/media/sign`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              contentType: file.type,
              kind: file.type === "application/pdf" ? "document" : "photo",
              ...overridePayload(),
            }),
          },
        );
        const { error: uploadError } = await supabase.storage
          .from("task-media")
          .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type });
        if (uploadError) throw new Error(uploadError.message);
        await fieldFetch(`/api/field/tasks/${params.id}/media/register`, {
          method: "POST",
          body: JSON.stringify({ storage_path: signed.path, kind: signed.kind, ...overridePayload() }),
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  const task = detail?.task;
  const wa = whatsappHref(detail?.owner?.whatsapp || detail?.owner?.phone);
  const progress = required.length ? Math.round((requiredDone / required.length) * 100) : 0;

  return (
    <FieldShell title={task ? TASK_TYPE_LABELS[task.task_type] : "Task"} subtitle={detail?.property?.full_address ?? task?.title}>
      <Link href="/field/tasks" className="text-sm text-slate-600">← Tasks</Link>
      {error ? <div className="mt-3"><Banner>{error}</Banner></div> : null}

      {unassigned && session?.isOps ? (
        <div className="mt-3 rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
          <p className="font-semibold">Assign this task before starting</p>
          <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="w-full rounded-xl border px-3 py-2 bg-white">
            <option value="">Choose staff</option>
            {(detail?.staff ?? []).map((member) => (
              <option key={member.user_id} value={member.user_id}>{member.display_name ?? "Staff"}</option>
            ))}
          </select>
          <input value={lifeReason} onChange={(e) => setLifeReason(e.target.value)} placeholder="Assignment reason" className="w-full rounded-xl border px-3 py-2" />
          <div className="flex gap-2">
            <button type="button" onClick={() => void lifecycle("assign", { assignee_id: session.user.id, reason: lifeReason || "Assign to me" })} className="flex-1 rounded-xl bg-[#0f172a] text-white py-2 text-sm font-semibold">Assign to me</button>
            <button type="button" onClick={() => void lifecycle("assign", { assignee_id: assignTo })} className="flex-1 rounded-xl border py-2 text-sm font-semibold">Assign</button>
          </div>
        </div>
      ) : null}

      {needsOverride ? (
        <div className="mt-3 rounded-2xl bg-[#0f172a] text-white p-4 space-y-2">
          <p className="font-semibold">Assigned to {task?.assignee_name ?? "another PM"} — read-only view</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={overrideOn} onChange={(e) => setOverrideOn(e.target.checked)} />
            Override & amend on behalf of {task?.assignee_name ?? "assignee"}
          </label>
          {overrideOn ? (
            <>
              <select value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} className="w-full rounded-xl px-3 py-2 text-slate-900">
                <option value="">Select override reason</option>
                {OVERRIDE_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
              </select>
              <input value={overrideNote} onChange={(e) => setOverrideNote(e.target.value)} placeholder="Optional note" className="w-full rounded-xl px-3 py-2 text-slate-900" />
            </>
          ) : null}
        </div>
      ) : null}

      {needsOverride && overrideReady ? (
        <div className="mt-3 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-sm text-amber-950">
          Override active — edits will be logged under your name (reason: {overrideReason})
        </div>
      ) : null}

      {closed ? (
        <div className="mt-3 rounded-2xl bg-slate-100 border border-slate-200 p-4 text-sm">
          This task is {task?.status} and read-only.
          {skipCount > 0 ? <p className="mt-1 text-amber-800">{skipCount} blocker skipped with exception</p> : null}
        </div>
      ) : null}

      {task && detail ? (
        <div className="mt-3 space-y-4">
          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
            <h2 className="font-semibold">{task.title}</h2>
            <p className="text-sm text-slate-600">Status: {task.status} · Assignee: {task.assignee_name ?? "Unassigned"}</p>
            {detail.owner ? (
              <div className="text-sm">
                <p className="font-medium">{detail.owner.name}</p>
                <div className="flex gap-3 mt-1">
                  {detail.owner.phone ? <a className="text-[#e18f0a] font-semibold" href={`tel:${detail.owner.phone}`}>Call</a> : null}
                  {wa ? <a className="text-[#e18f0a] font-semibold" href={wa} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                </div>
              </div>
            ) : null}
            {detail.property ? (
              <Link href={`/field/properties/${detail.property.id}`} className="text-sm font-semibold">Open property master</Link>
            ) : null}
            {task.status === "open" && canEdit ? (
              <button type="button" onClick={() => void start()} className="mt-2 w-full rounded-xl bg-[#e18f0a] text-[#0f172a] py-2 font-semibold min-h-[44px]">Start</button>
            ) : null}
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <div className="flex justify-between text-sm mb-2">
              <span>{requiredDone} of {required.length} required done</span>
              <span>{progress}% · {issueCount} issues · {skipCount} exceptions</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden mb-4">
              <div className="h-full bg-[#e18f0a]" style={{ width: `${progress}%` }} />
            </div>
            <ul className="space-y-3">
              {detail.checklist.map((item) => {
                const value = displayReuseValue(item.value);
                const emptyReuse = !!item.reuse_source && !value;
                if (isOwnerSummaryLabel(item.label)) {
                  return (
                    <li key={item.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                      Owner-visible summary is captured once in the section below.
                    </li>
                  );
                }
                return (
                  <li key={item.id} className="rounded-xl border border-slate-200 p-3">
                    <p className="font-medium">{item.label}{item.is_blocker ? <span className="ml-2 text-[11px] uppercase text-amber-700">Blocker</span> : null}</p>
                    {emptyReuse ? (
                      <p className="text-sm text-amber-800 mt-1">
                        Not recorded yet on this property.{" "}
                        {detail.property ? <Link href={`/field/properties/${detail.property.id}`} className="font-semibold underline">Add on Property Master →</Link> : null}
                      </p>
                    ) : value ? <p className="text-xs text-slate-500 mt-1">{value}</p> : null}

                    {item.item_type === "photo" || item.item_type === "document" ? (
                      <div className="mt-2 flex flex-wrap gap-2 items-center">
                        <label className={`inline-flex items-center rounded-lg bg-[#0f172a] text-white px-3 py-2 text-xs font-semibold min-h-[44px] ${canEdit ? "cursor-pointer" : "opacity-50"}`}>
                          {item.item_type === "photo" ? "Take / upload photo" : "Upload document"}
                          <input type="file" accept={item.item_type === "photo" ? "image/jpeg,image/png,image/webp,image/heic" : "application/pdf,image/jpeg,image/png"} capture={item.item_type === "photo" ? "environment" : undefined} className="hidden" disabled={!canEdit} onChange={(e) => void uploadFiles(e.target.files)} />
                        </label>
                        <span className="text-xs text-slate-500">{item.item_type === "photo" ? `${photoCount} photos attached` : "Attach the file, then mark Pass"}</span>
                      </div>
                    ) : item.item_type === "check" ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(["pass", "issue", "na"] as const).map((outcome) => (
                          <button key={outcome} type="button" disabled={!canEdit} onClick={() => void patchItem(item, { outcome, exception_reason: outcome === "na" ? skipReason[item.id] || "Not applicable" : item.exception_reason })} className={`min-h-[44px] rounded-full px-3 text-xs font-semibold ${item.outcome === outcome ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>
                            {outcome === "pass" ? "Pass" : outcome === "issue" ? "Issue" : "N/A"}
                          </button>
                        ))}
                        {item.is_blocker ? (
                          <button type="button" disabled={!canEdit || !(skipReason[item.id] ?? "").trim()} onClick={() => void patchItem(item, { outcome: "skipped_exception", exception_reason: skipReason[item.id] })} className="min-h-[44px] rounded-full px-3 text-xs font-semibold bg-amber-100">
                            Skip
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <input defaultValue={value ?? ""} disabled={!canEdit} onBlur={(e) => void patchItem(item, { value: e.target.value, outcome: e.target.value ? "pass" : "pending" })} className="mt-2 w-full rounded-xl border px-3 py-2 text-sm min-h-[44px]" />
                    )}

                    {(item.outcome === "issue" || item.outcome === "skipped_exception" || item.is_blocker) ? (
                      <input value={skipReason[item.id] ?? item.exception_reason ?? ""} onChange={(e) => setSkipReason((prev) => ({ ...prev, [item.id]: e.target.value }))} placeholder="Reason if Issue / Skip / N/A" className="mt-2 w-full rounded-xl border px-3 py-2 text-sm" disabled={!canEdit} />
                    ) : null}
                    <input value={itemNotes[item.id] ?? item.note ?? ""} onChange={(e) => setItemNotes((prev) => ({ ...prev, [item.id]: e.target.value }))} onBlur={() => void patchItem(item, { note: itemNotes[item.id] ?? item.note })} placeholder="+ Add note" className="mt-2 w-full rounded-xl border px-3 py-2 text-sm" disabled={!canEdit} />
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
            <label className="block text-sm font-medium">Internal notes (staff only)
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canEdit} className="mt-1 w-full rounded-xl border px-3 py-2" rows={3} />
            </label>
            <label className="block text-sm font-medium">Owner-visible summary
              <textarea value={summary} onChange={(e) => setSummary(e.target.value)} disabled={!canEdit} className="mt-1 w-full rounded-xl border px-3 py-2" rows={3} />
            </label>
            {detail.property ? (
              <select value={keyDraft.holder_type} disabled={!canEdit} onChange={(e) => { setKeysTouched(true); setKeyDraft((prev) => ({ ...prev, holder_type: e.target.value as KeyHolderType })); }} className="w-full rounded-xl border px-3 py-2 bg-white">
                {KEY_HOLDER_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            ) : null}
            {task.task_type === "inspection_adhoc" && session?.isOps ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={countsAsQuarterly} disabled={!canEdit} onChange={(e) => setCountsAsQuarterly(e.target.checked)} />
                Counts as quarterly visit
              </label>
            ) : null}
            {canEdit ? (
              <>
                <button type="button" onClick={() => void saveNotes()} disabled={saving} className="w-full rounded-xl border py-2 font-semibold min-h-[44px]">Save</button>
                {task.status !== "completed" ? (
                  <button type="button" onClick={() => void complete()} disabled={saving} className="w-full rounded-xl bg-[#0f172a] text-white py-3 font-semibold">Complete</button>
                ) : null}
              </>
            ) : null}
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
            <h2 className="font-semibold">Exceptions</h2>
            <input value={lifeReason} onChange={(e) => setLifeReason(e.target.value)} placeholder="Reason" className="w-full rounded-xl border px-3 py-2" />
            {canEdit ? (
              <div className="grid grid-cols-2 gap-2">
                <select value={blockReason} onChange={(e) => setBlockReason(e.target.value)} className="rounded-xl border px-3 py-2 bg-white">
                  {BLOCK_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
                </select>
                <button type="button" onClick={() => void lifecycle("block", { exception_type: blockReason, note: lifeReason })} className="rounded-xl border py-2 text-sm font-semibold">Mark blocked</button>
                <button type="button" onClick={() => void lifecycle("noshow", { exception_type: "tenant_no_show", note: lifeReason })} className="rounded-xl border py-2 text-sm font-semibold">No-show</button>
                {task.status === "blocked" ? <button type="button" onClick={() => void lifecycle("resume")} className="rounded-xl border py-2 text-sm font-semibold">Resume</button> : null}
              </div>
            ) : null}
            {session?.isOps ? (
              <div className="space-y-2">
                <input type="datetime-local" value={rescheduleAt} onChange={(e) => setRescheduleAt(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
                <button type="button" onClick={() => void lifecycle("reschedule", { due_at: rescheduleAt ? new Date(rescheduleAt).toISOString() : null })} className="w-full rounded-xl border py-2 text-sm font-semibold">Reschedule</button>
                <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="w-full rounded-xl border px-3 py-2 bg-white">
                  <option value="">Reassign to</option>
                  {(detail.staff ?? []).map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name ?? "Staff"}</option>)}
                </select>
                <button type="button" onClick={() => void lifecycle("reassign", { assignee_id: assignTo })} className="w-full rounded-xl border py-2 text-sm font-semibold">Reassign</button>
                {!closed ? <button type="button" onClick={() => void lifecycle("cancel")} className="w-full rounded-xl border py-2 text-sm font-semibold text-red-700">Cancel task</button> : null}
                {closed ? (
                  <>
                    <button type="button" onClick={() => void lifecycle("reopen")} className="w-full rounded-xl bg-[#0f172a] text-white py-2 text-sm font-semibold">Reopen task</button>
                    <button type="button" onClick={() => void lifecycle("amend", { internal_notes: notes, owner_visible_summary: summary })} className="w-full rounded-xl border py-2 text-sm font-semibold">Amend note/summary</button>
                  </>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-4">
            <button type="button" onClick={() => setShowActivity((value) => !value)} className="font-semibold">
              Activity & Override History {showActivity ? "▾" : "▸"}
            </button>
            {showActivity ? (
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                {(detail.activity ?? []).length === 0 ? <li>No activity logged yet.</li> : null}
                {(detail.activity ?? []).map((row) => (
                  <li key={row.id}>{formatWhen(row.created_at)} · {row.action} · {row.summary}</li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      ) : null}
    </FieldShell>
  );
}
