"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FieldShell, {
  CollapsiblePanel,
  ErrorBanner,
  SavedHint,
  Spinner,
} from "@/components/field/FieldShell";
import { fieldButton, fieldControl, fieldPill } from "@/components/field/field-classes";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { compressImageFile } from "@/lib/field/compress-image";
import { BLOCK_REASONS, OVERRIDE_REASONS } from "@/lib/field/execution";
import { KEY_HOLDER_TYPES, TASK_TYPE_LABELS, type KeyHolderType, type TaskType } from "@/lib/field/constants";
import { keysAreDirty, type KeyDraft } from "@/lib/field/keys";
import { whatsappHref } from "@/lib/field/owners";
import { occupancyBadge, propertyPrimaryLabel } from "@/lib/field/property-label";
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
  const [acting, setActing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [overrideOn, setOverrideOn] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideNote, setOverrideNote] = useState("");
  const [assignTo, setAssignTo] = useState("");
  const [lifeReason, setLifeReason] = useState("");
  const [blockReason, setBlockReason] = useState("locked_access");
  const [rescheduleAt, setRescheduleAt] = useState("");
  const [showKeys, setShowKeys] = useState(false);
  const [showExceptions, setShowExceptions] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [skipReason, setSkipReason] = useState<Record<string, string>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});

  const flashSaved = useCallback((key: string) => {
    setSavedFlash(key);
    window.setTimeout(() => {
      setSavedFlash((current) => (current === key ? null : current));
    }, 1600);
  }, []);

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
    if (!canEdit || !detail) return;
    const previous = detail;
    setDetail({
      ...detail,
      checklist: detail.checklist.map((row) =>
        row.id === item.id
          ? {
              ...row,
              ...patch,
              is_done: patch.outcome === "pass" || patch.outcome === "na" || patch.outcome === "skipped_exception" || row.is_done,
            }
          : row,
      ),
    });
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/checklist/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...patch, ...overridePayload() }),
      });
      flashSaved(item.id);
    } catch (err) {
      setDetail(previous);
      setError(err instanceof Error ? err.message : "Could not save checklist item.");
    }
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
    setInitialKeys(keyDraft);
    setKeysTouched(false);
    flashSaved("keys");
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
      flashSaved("notes");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      throw err;
    } finally {
      setSaving(false);
    }
  }

  async function lifecycle(action: string, extra: Record<string, unknown> = {}) {
    setActing(true);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({ action, reason: lifeReason, ...overridePayload(), ...extra }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update task.");
    } finally {
      setActing(false);
    }
  }

  async function start() {
    setActing(true);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/start`, {
        method: "POST",
        body: JSON.stringify(overridePayload()),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start task.");
    } finally {
      setActing(false);
    }
  }

  async function complete() {
    if (!canEdit) return;
    setActing(true);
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
      setActing(false);
    }
  }

  async function uploadFiles(fileList: FileList | null) {
    if (!fileList?.length || !canEdit) return;
    setError(null);
    setUploading(true);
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
      flashSaved("photos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  const task = detail?.task;
  const wa = whatsappHref(detail?.owner?.whatsapp || detail?.owner?.phone);
  const progress = required.length ? Math.round((requiredDone / required.length) * 100) : 0;
  const propertyLabel = detail?.property
    ? propertyPrimaryLabel({ ...detail.property, owner_name: detail.owner?.name })
    : task?.title;
  const showActionBar = !!task && !closed && (canEdit || task.status === "blocked");
  const primaryCta =
    task?.status === "open" && canEdit
      ? { label: "Start task", onClick: () => void start() }
      : task?.status === "blocked" && canEdit
        ? { label: "Resume", onClick: () => void lifecycle("resume") }
        : canEdit
          ? { label: "Complete task", onClick: () => void complete() }
          : null;

  return (
    <FieldShell
      title={task ? TASK_TYPE_LABELS[task.task_type] : "Task"}
      subtitle={propertyLabel}
      actionBar={
        showActionBar && primaryCta ? (
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-600">
                {requiredDone}/{required.length} required · {progress}%
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-[#e18f0a]" style={{ width: `${progress}%` }} />
              </div>
            </div>
            <button
              type="button"
              disabled={acting || saving}
              onClick={primaryCta.onClick}
              className={`${fieldButton} shrink-0 bg-[#0f172a] px-4 text-white`}
            >
              {acting ? <Spinner label="Working…" /> : primaryCta.label}
            </button>
          </div>
        ) : undefined
      }
    >
      <Link href="/field/tasks" className="inline-flex min-h-[44px] items-center text-sm text-slate-600">← Tasks</Link>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}

      {unassigned && session?.isOps ? (
        <div className="mt-3 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-semibold">Assign this task before starting</p>
          <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className={fieldControl}>
            <option value="">Choose staff</option>
            {(detail?.staff ?? []).map((member) => (
              <option key={member.user_id} value={member.user_id}>{member.display_name ?? "Staff"}</option>
            ))}
          </select>
          <input value={lifeReason} onChange={(e) => setLifeReason(e.target.value)} placeholder="Assignment reason" className={fieldControl} />
          <div className="flex gap-2">
            <button type="button" disabled={acting} onClick={() => void lifecycle("assign", { assignee_id: session.user.id, reason: lifeReason || "Assign to me" })} className={`${fieldButton} flex-1 bg-[#0f172a] text-sm text-white`}>Assign to me</button>
            <button type="button" disabled={acting || !assignTo} onClick={() => void lifecycle("assign", { assignee_id: assignTo })} className={`${fieldButton} flex-1 border text-sm`}>Assign</button>
          </div>
        </div>
      ) : null}

      {needsOverride ? (
        <div className="mt-3 space-y-2 rounded-2xl bg-[#0f172a] p-4 text-white">
          <p className="font-semibold">Assigned to {task?.assignee_name ?? "another PM"} — read-only view</p>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input type="checkbox" checked={overrideOn} onChange={(e) => setOverrideOn(e.target.checked)} className="h-5 w-5" />
            Override & amend on behalf of {task?.assignee_name ?? "assignee"}
          </label>
          {overrideOn ? (
            <>
              <select value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} className={`${fieldControl} text-slate-900`}>
                <option value="">Select override reason</option>
                {OVERRIDE_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
              </select>
              <input value={overrideNote} onChange={(e) => setOverrideNote(e.target.value)} placeholder="Optional note" className={`${fieldControl} text-slate-900`} />
            </>
          ) : null}
        </div>
      ) : null}

      {needsOverride && overrideReady ? (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-100 px-3 py-2 text-sm text-amber-950">
          Override active — edits will be logged under your name (reason: {overrideReason})
        </div>
      ) : null}

      {closed ? (
        <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-100 p-4 text-sm">
          This task is {task?.status} and read-only.
          {skipCount > 0 ? <p className="mt-1 text-amber-800">{skipCount} blocker skipped with exception</p> : null}
        </div>
      ) : null}

      {task && detail ? (
        <div className="mt-3 space-y-4">
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="break-words font-semibold">{task.title}</h2>
            <p className="text-sm text-slate-600">Status: {task.status} · Assignee: {task.assignee_name ?? "Unassigned"}</p>
            {detail.property ? (
              <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <span className="break-words">{propertyPrimaryLabel(detail.property)}</span>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${occupancyBadge(detail.property).startsWith("Vacant") ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
                  {occupancyBadge(detail.property)}
                </span>
              </p>
            ) : null}
            {detail.property?.full_address ? (
              <p className="break-words text-xs text-slate-500">{detail.property.full_address}</p>
            ) : null}
            {detail.owner ? (
              <div className="text-sm">
                <p className="break-words font-medium">{detail.owner.name}</p>
                <div className="mt-1 flex flex-wrap gap-3">
                  {detail.owner.phone ? <a className="inline-flex min-h-[44px] items-center font-semibold text-[#e18f0a]" href={`tel:${detail.owner.phone}`}>Call</a> : null}
                  {wa ? <a className="inline-flex min-h-[44px] items-center font-semibold text-[#e18f0a]" href={wa} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                </div>
              </div>
            ) : null}
            {detail.property ? (
              <Link href={`/field/properties/${detail.property.id}`} className="inline-flex min-h-[44px] items-center text-sm font-semibold">Open property master</Link>
            ) : null}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-2 flex flex-wrap justify-between gap-2 text-sm">
              <span>{requiredDone} of {required.length} required done</span>
              <span>{progress}% · {issueCount} issues · {skipCount} exceptions</span>
            </div>
            <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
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
                  <li key={item.id} className="min-w-0 rounded-xl border border-slate-200 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="break-words font-medium">{item.label}{item.is_blocker ? <span className="ml-2 text-[11px] uppercase text-amber-700">Blocker</span> : null}</p>
                      <SavedHint show={savedFlash === item.id} />
                    </div>
                    {emptyReuse ? (
                      <p className="mt-1 text-sm text-amber-800">
                        Not recorded yet on this property.{" "}
                        {detail.property ? <Link href={`/field/properties/${detail.property.id}`} className="font-semibold underline">Add on Property Master →</Link> : null}
                      </p>
                    ) : value ? <p className="mt-1 break-words text-xs text-slate-500">{value}</p> : null}

                    {item.item_type === "photo" || item.item_type === "document" ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label className={`inline-flex min-h-[44px] items-center rounded-lg bg-[#0f172a] px-3 py-2 text-xs font-semibold text-white ${canEdit && !uploading ? "cursor-pointer" : "opacity-50"}`}>
                          {uploading ? "Uploading…" : item.item_type === "photo" ? "Take / upload photo" : "Upload document"}
                          <input type="file" accept={item.item_type === "photo" ? "image/jpeg,image/png,image/webp,image/heic" : "application/pdf,image/jpeg,image/png"} capture={item.item_type === "photo" ? "environment" : undefined} className="hidden" disabled={!canEdit || uploading} onChange={(e) => void uploadFiles(e.target.files)} />
                        </label>
                        <span className="text-xs text-slate-500">{item.item_type === "photo" ? `${photoCount} photos attached` : "Attach the file, then mark Pass"}</span>
                        <SavedHint show={savedFlash === "photos"} />
                      </div>
                    ) : item.item_type === "check" ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(["pass", "issue", "na"] as const).map((outcome) => (
                          <button key={outcome} type="button" disabled={!canEdit} onClick={() => void patchItem(item, { outcome, exception_reason: outcome === "na" ? skipReason[item.id] || "Not applicable" : item.exception_reason })} className={`${fieldPill} ${item.outcome === outcome ? "bg-[#0f172a] text-white" : "bg-slate-100"}`}>
                            {outcome === "pass" ? "Pass" : outcome === "issue" ? "Issue" : "N/A"}
                          </button>
                        ))}
                        {item.is_blocker ? (
                          <button type="button" disabled={!canEdit || !(skipReason[item.id] ?? "").trim()} onClick={() => void patchItem(item, { outcome: "skipped_exception", exception_reason: skipReason[item.id] })} className={`${fieldPill} bg-amber-100`}>
                            Skip
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <input defaultValue={value ?? ""} disabled={!canEdit} onBlur={(e) => void patchItem(item, { value: e.target.value, outcome: e.target.value ? "pass" : "pending" })} className={`mt-2 ${fieldControl}`} />
                    )}

                    {(item.outcome === "issue" || item.outcome === "skipped_exception" || item.is_blocker) ? (
                      <input value={skipReason[item.id] ?? item.exception_reason ?? ""} onChange={(e) => setSkipReason((prev) => ({ ...prev, [item.id]: e.target.value }))} placeholder="Reason if Issue / Skip / N/A" className={`mt-2 ${fieldControl}`} disabled={!canEdit} />
                    ) : null}
                    <input value={itemNotes[item.id] ?? item.note ?? ""} onChange={(e) => setItemNotes((prev) => ({ ...prev, [item.id]: e.target.value }))} onBlur={() => void patchItem(item, { note: itemNotes[item.id] ?? item.note })} placeholder="+ Add note" className={`mt-2 ${fieldControl}`} disabled={!canEdit} />
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Notes</h2>
              <SavedHint show={savedFlash === "notes"} />
            </div>
            <label className="block text-sm font-medium">Internal notes (staff only)
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canEdit} className={`mt-1 ${fieldControl}`} rows={3} />
            </label>
            <label className="block text-sm font-medium">Owner-visible summary
              <textarea value={summary} onChange={(e) => setSummary(e.target.value)} disabled={!canEdit} className={`mt-1 ${fieldControl}`} rows={3} />
            </label>
            {task.task_type === "inspection_adhoc" && session?.isOps ? (
              <label className="flex min-h-[44px] items-center gap-2 text-sm">
                <input type="checkbox" checked={countsAsQuarterly} disabled={!canEdit} onChange={(e) => setCountsAsQuarterly(e.target.checked)} className="h-5 w-5" />
                Counts as quarterly visit
              </label>
            ) : null}
            {canEdit ? (
                <button type="button" onClick={() => void saveNotes().catch(() => undefined)} disabled={saving} className={`${fieldButton} w-full border`}>
                  {saving ? <Spinner label="Saving…" /> : "Save notes"}
                </button>
            ) : null}
          </section>

          {detail.property ? (
            <CollapsiblePanel title="Key custody" open={showKeys} onToggle={() => setShowKeys((value) => !value)}>
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600">
                  Current: {detail.keys ? `${detail.keys.holder_type}${detail.keys.holder_name ? ` (${detail.keys.holder_name})` : ""}` : "Not recorded"}
                </p>
                <SavedHint show={savedFlash === "keys"} />
              </div>
              <select value={keyDraft.holder_type} disabled={!canEdit} onChange={(e) => { setKeysTouched(true); setKeyDraft((prev) => ({ ...prev, holder_type: e.target.value as KeyHolderType })); }} className={fieldControl}>
                {KEY_HOLDER_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
              <input value={keyDraft.holder_name} disabled={!canEdit} onChange={(e) => { setKeysTouched(true); setKeyDraft((prev) => ({ ...prev, holder_name: e.target.value })); }} placeholder="Holder name" className={fieldControl} />
              <input type="number" min={1} value={keyDraft.copies_count} disabled={!canEdit} onChange={(e) => { setKeysTouched(true); setKeyDraft((prev) => ({ ...prev, copies_count: Number(e.target.value) || 1 })); }} className={fieldControl} />
              {canEdit ? (
                <button type="button" onClick={() => void maybeSaveKeys()} className={`${fieldButton} w-full border`}>
                  Save keys
                </button>
              ) : null}
            </CollapsiblePanel>
          ) : null}

          <CollapsiblePanel title="Exceptions" open={showExceptions} onToggle={() => setShowExceptions((value) => !value)}>
            <input value={lifeReason} onChange={(e) => setLifeReason(e.target.value)} placeholder="Reason" className={fieldControl} />
            {canEdit ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select value={blockReason} onChange={(e) => setBlockReason(e.target.value)} className={fieldControl}>
                  {BLOCK_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
                </select>
                <button type="button" disabled={acting} onClick={() => void lifecycle("block", { exception_type: blockReason, note: lifeReason })} className={`${fieldButton} border text-sm`}>Mark blocked</button>
                <button type="button" disabled={acting} onClick={() => void lifecycle("noshow", { exception_type: "tenant_no_show", note: lifeReason })} className={`${fieldButton} border text-sm`}>No-show</button>
                {task.status === "blocked" ? <button type="button" disabled={acting} onClick={() => void lifecycle("resume")} className={`${fieldButton} border text-sm`}>Resume</button> : null}
              </div>
            ) : null}
            {session?.isOps ? (
              <div className="space-y-2">
                <input type="datetime-local" value={rescheduleAt} onChange={(e) => setRescheduleAt(e.target.value)} className={fieldControl} />
                <button type="button" disabled={acting} onClick={() => void lifecycle("reschedule", { due_at: rescheduleAt ? new Date(rescheduleAt).toISOString() : null })} className={`${fieldButton} w-full border text-sm`}>Reschedule</button>
                <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className={fieldControl}>
                  <option value="">Reassign to</option>
                  {(detail.staff ?? []).map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name ?? "Staff"}</option>)}
                </select>
                <button type="button" disabled={acting || !assignTo} onClick={() => void lifecycle("reassign", { assignee_id: assignTo })} className={`${fieldButton} w-full border text-sm`}>Reassign</button>
                {!closed ? <button type="button" disabled={acting} onClick={() => void lifecycle("cancel")} className={`${fieldButton} w-full border text-sm text-red-700`}>Cancel task</button> : null}
                {closed ? (
                  <>
                    <button type="button" disabled={acting} onClick={() => void lifecycle("reopen")} className={`${fieldButton} w-full bg-[#0f172a] text-sm text-white`}>Reopen task</button>
                    <button type="button" disabled={acting} onClick={() => void lifecycle("amend", { internal_notes: notes, owner_visible_summary: summary })} className={`${fieldButton} w-full border text-sm`}>Amend note/summary</button>
                  </>
                ) : null}
              </div>
            ) : null}
          </CollapsiblePanel>

          <CollapsiblePanel title="Activity & Override History" open={showActivity} onToggle={() => setShowActivity((value) => !value)}>
            <ul className="space-y-2 text-xs text-slate-600">
              {(detail.activity ?? []).length === 0 ? <li>No activity logged yet.</li> : null}
              {(detail.activity ?? []).map((row) => (
                <li key={row.id} className="break-words">{formatWhen(row.created_at)} · {row.action} · {row.summary}</li>
              ))}
            </ul>
          </CollapsiblePanel>
        </div>
      ) : null}
    </FieldShell>
  );
}
