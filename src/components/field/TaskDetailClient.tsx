"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import FieldShell, {
  CollapsiblePanel,
  ErrorBanner,
  SavedHint,
  Spinner,
} from "@/components/field/FieldShell";
import { fieldButton, fieldCheck, fieldControl, fieldPill } from "@/components/field/field-classes";
import { fieldFetch, formatWhen } from "@/lib/field/client";
import { compressImageFile } from "@/lib/field/compress-image";
import { BLOCK_REASONS, OVERRIDE_REASONS } from "@/lib/field/execution";
import { KEY_HOLDER_TYPES, TASK_TYPE_LABELS, type KeyHolderType, type OrgRole, type TaskType } from "@/lib/field/constants";
import { keysAreDirty, type KeyDraft } from "@/lib/field/keys";
import { whatsappHref } from "@/lib/field/owners";
import PropertyIdentity from "@/components/field/PropertyIdentity";
import { propertyPrimaryLabel } from "@/lib/field/property-label";
import { displayReuseValue } from "@/lib/field/reuse";
import { createClient } from "@/lib/supabase";
import InspectionForm from "@/components/field/InspectionForm";
import { isInspectionTaskType, normalizeInspectionData, type InspectionData } from "@/lib/field/inspection-schema";
import { PHOTO_SECTION_KEYS, validatePhotoBatch } from "@/lib/field/photo-batch";
import type { TenantContact } from "@/lib/field/tenants";
import DeleteTaskDialog from "@/components/tasks/DeleteTaskDialog";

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

type Attachment = {
  id: string;
  kind: string;
  storage_path: string;
  signedUrl: string | null;
  section_key?: string | null;
  caption?: string | null;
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
  tenant?: TenantContact | null;
  needsTenant?: boolean;
  inspection?: InspectionData | null;
  previousVisits: {
    id: string;
    visit_kind: string;
    completed_at: string | null;
    owner_summary: string | null;
    internal_notes: string | null;
    overall_condition?: string | null;
    inspection_data?: InspectionData | null;
  }[];
  keys: { holder_type: string; holder_name: string | null; copies_count?: number } | null;
  skippedBlockers?: number;
  activity?: { id: string; created_at: string; actor_email: string | null; action: string; summary: string }[];
  staff?: { user_id: string; display_name: string | null }[];
  clientReport?: {
    documentId: string;
    fileName: string;
    publishedAt: string | null;
    visibleToOwner: boolean;
  } | null;
  canDelete?: boolean;
};

type TaskSession = {
  isOps: boolean;
  isFieldPm?: boolean;
  orgRole?: OrgRole;
  canDelete?: boolean;
  user: { id: string };
};

function isOwnerSummaryLabel(label: string) {
  return /owner[- ]visible summary/i.test(label);
}

export default function TaskDetailClient({
  initialDetail,
  initialSession,
}: {
  initialDetail?: Detail;
  initialSession?: TaskSession;
}) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(initialDetail ?? null);
  const [session, setSession] = useState<TaskSession | null>(initialSession ?? null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState(initialDetail?.task.internal_notes ?? "");
  const [summary, setSummary] = useState(initialDetail?.task.owner_visible_summary ?? "");
  const [countsAsQuarterly, setCountsAsQuarterly] = useState(initialDetail?.visit?.counts_as_quarterly === true);
  const [keyDraft, setKeyDraft] = useState<KeyDraft>(
    initialDetail?.keys
      ? {
          holder_type: initialDetail.keys.holder_type,
          holder_name: initialDetail.keys.holder_name ?? "",
          copies_count: initialDetail.keys.copies_count ?? 1,
        }
      : { holder_type: "office", holder_name: "", copies_count: 1 },
  );
  const [initialKeys, setInitialKeys] = useState<KeyDraft | null>(
    initialDetail?.keys
      ? {
          holder_type: initialDetail.keys.holder_type,
          holder_name: initialDetail.keys.holder_name ?? "",
          copies_count: initialDetail.keys.copies_count ?? 1,
        }
      : null,
  );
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
  const [inspection, setInspection] = useState<InspectionData | null>(
    initialDetail?.inspection ? normalizeInspectionData(initialDetail.inspection) : null,
  );
  const [inspectionSaving, setInspectionSaving] = useState(false);
  const [photoSection, setPhotoSection] = useState("general");
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState<"download" | "publish" | "unpublish" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletedFlash, setDeletedFlash] = useState<string | null>(null);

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
        fieldFetch<TaskSession>("/api/field/session"),
      ]);
      setDetail(data);
      setSession(me);
      setInspection(data.inspection ? normalizeInspectionData(data.inspection) : null);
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
    if (initialDetail) return;
    void load();
  }, [initialDetail, load]);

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
  const canDelete = detail?.canDelete === true || session?.canDelete === true || session?.orgRole === "org_admin";

  async function deleteTask() {
    if (!detail?.task.id || !canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await fieldFetch(`/api/field/tasks/${detail.task.id}`, { method: "DELETE" });
      setConfirmDelete(false);
      setDeletedFlash("Task deleted.");
      router.push("/field/tasks");
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete task.");
    } finally {
      setDeleting(false);
    }
  }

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
    const previous = detail;
    setActing(true);
    if (detail) {
      const nextStatus =
        action === "block" || action === "noshow"
          ? "blocked"
          : action === "resume" || action === "reopen"
            ? "in_progress"
            : action === "cancel"
              ? "cancelled"
              : action === "reschedule"
                ? "open"
                : detail.task.status;
      setDetail({
        ...detail,
        task: {
          ...detail.task,
          status: nextStatus,
          assignee_id: typeof extra.assignee_id === "string" ? extra.assignee_id : detail.task.assignee_id,
        },
      });
    }
    try {
      const result = await fieldFetch<{ task: Detail["task"] }>(`/api/field/tasks/${params.id}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({ action, reason: lifeReason, ...overridePayload(), ...extra }),
      });
      setDetail((current) => (current ? { ...current, task: { ...current.task, ...result.task } } : current));
    } catch (err) {
      setDetail(previous);
      setError(err instanceof Error ? err.message : "Could not update task.");
    } finally {
      setActing(false);
    }
  }

  async function start() {
    const previous = detail;
    setActing(true);
    if (detail) setDetail({ ...detail, task: { ...detail.task, status: "in_progress" } });
    try {
      const result = await fieldFetch<{ task: Detail["task"] }>(`/api/field/tasks/${params.id}/start`, {
        method: "POST",
        body: JSON.stringify(overridePayload()),
      });
      setDetail((current) => (current ? { ...current, task: { ...current.task, ...result.task } } : current));
    } catch (err) {
      setDetail(previous);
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
      const result = await fieldFetch<{ task: Detail["task"] }>(`/api/field/tasks/${params.id}/complete`, {
        method: "POST",
        body: JSON.stringify({
          counts_as_quarterly: countsAsQuarterly,
          internal_notes: notes,
          owner_visible_summary: summary,
          ...overridePayload(),
        }),
      });
      setDetail((current) =>
        current
          ? {
              ...current,
              task: { ...current.task, ...result.task, status: "completed" },
            }
          : current,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete task.");
    } finally {
      setActing(false);
    }
  }

  async function uploadFiles(fileList: FileList | null, sectionKey = photoSection) {
    if (!fileList?.length || !canEdit) return;
    const files = Array.from(fileList);
    const photosOnly = files.every((file) => file.type.startsWith("image/") || /\.hei[cf]$/i.test(file.name));
    if (photosOnly) {
      const batch = validatePhotoBatch(files.length);
      if (!batch.ok) {
        setError(batch.error);
        return;
      }
    }
    setError(null);
    setUploading(true);
    try {
      const supabase = createClient();
      for (let index = 0; index < files.length; index += 1) {
        const raw = files[index];
        setUploadProgress(`Uploading ${index + 1} of ${files.length}…`);
        const file = raw.type === "application/pdf" ? raw : await compressImageFile(raw);
        const signed = await fieldFetch<{ path: string; token: string; kind: string }>(
          `/api/field/tasks/${params.id}/media/sign`,
          {
            method: "POST",
            body: JSON.stringify({
              filename: file.name,
              contentType: file.type || "image/jpeg",
              kind: file.type === "application/pdf" ? "document" : "photo",
              ...overridePayload(),
            }),
          },
        );
        const { error: uploadError } = await supabase.storage
          .from("task-media")
          .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type || "image/jpeg" });
        if (uploadError) throw new Error(uploadError.message);
        await fieldFetch(`/api/field/tasks/${params.id}/media/register`, {
          method: "POST",
          body: JSON.stringify({
            storage_path: signed.path,
            kind: signed.kind,
            section_key: sectionKey,
            ...overridePayload(),
          }),
        });
      }
      await load();
      flashSaved("photos");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  async function deletePhoto(attachmentId: string) {
    if (!canEdit) return;
    try {
      const previous = detail;
      setDetail((current) =>
        current
          ? { ...current, attachments: current.attachments.filter((attachment) => attachment.id !== attachmentId) }
          : current,
      );
      try {
        await fieldFetch(`/api/field/tasks/${params.id}/media/${attachmentId}`, {
          method: "DELETE",
          body: JSON.stringify(overridePayload()),
        });
      } catch (err) {
        setDetail(previous);
        throw err;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete photo.");
    }
  }

  async function saveInspection() {
    if (!canEdit || !inspection) return;
    setInspectionSaving(true);
    try {
      await fieldFetch(`/api/field/tasks/${params.id}/inspection`, {
        method: "POST",
        body: JSON.stringify({ inspection_data: inspection, sync_appliances: true, ...overridePayload() }),
      });
      flashSaved("inspection");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save inspection.");
    } finally {
      setInspectionSaving(false);
    }
  }

  const task = detail?.task;
  const wa = whatsappHref(detail?.owner?.whatsapp || detail?.owner?.phone);
  const tenantWa = whatsappHref(detail?.tenant?.whatsapp || detail?.tenant?.phone);
  const photos = (detail?.attachments ?? []).filter((attachment) => attachment.kind === "photo");
  const inspectionTask = !!task && isInspectionTaskType(task.task_type);
  const progress = required.length ? Math.round((requiredDone / required.length) * 100) : 0;
  const propertyLabel = detail?.property
    ? propertyPrimaryLabel({ ...detail.property, owner_name: detail.owner?.name })
    : task?.title;
  const canDownloadClientReport = !!task && task.status === "completed" && (!!session?.isOps || isAssignee || !!session?.isFieldPm);
  const canPublishClientReport = !!task && task.status === "completed" && (!!session?.isOps || isAssignee);
  const publishedReport = detail?.clientReport?.visibleToOwner ? detail.clientReport : null;

  async function downloadClientPdf() {
    if (!task) return;
    setReportBusy("download");
    setError(null);
    try {
      const response = await fetch(`/api/field/tasks/${task.id}/report/pdf`);
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Could not download the client PDF.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "");
      link.href = url;
      link.download = match?.[1] ?? "relybricks-report.pdf";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download the client PDF.");
    } finally {
      setReportBusy(null);
    }
  }

  async function publishClientPdf() {
    if (!task) return;
    setReportBusy("publish");
    setError(null);
    try {
      await fieldFetch(`/api/field/tasks/${task.id}/report/publish`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish the client report.");
    } finally {
      setReportBusy(null);
    }
  }

  async function unpublishClientPdf() {
    if (!task) return;
    setReportBusy("unpublish");
    setError(null);
    try {
      await fieldFetch(`/api/field/tasks/${task.id}/report/publish`, {
        method: "PATCH",
        body: JSON.stringify({ visible_to_owner: false }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unpublish the client report.");
    } finally {
      setReportBusy(null);
    }
  }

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
      <Link href="/field/tasks" className="inline-flex min-h-[44px] items-center justify-center text-center text-sm leading-tight text-slate-600">← Tasks</Link>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      {!detail ? <p className="mt-3 text-sm text-slate-600">Loading task…</p> : null}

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
          <label className={`${fieldCheck} text-white`}>
            <input type="checkbox" checked={overrideOn} onChange={(e) => setOverrideOn(e.target.checked)} className="h-5 w-5 shrink-0" />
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
              <PropertyIdentity
                property={{
                  ...detail.property,
                  owner_name: detail.owner?.name,
                  tenant_name: detail.tenant?.full_name ?? null,
                }}
              />
            ) : null}
            {detail.tenant ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Tenant / Occupant</p>
                <p className="mt-1 break-words font-semibold">{detail.tenant.full_name}</p>
                {detail.tenant.end_date ? <p className="text-xs text-slate-600">Lease ends {detail.tenant.end_date}</p> : null}
                <div className="mt-1 flex flex-wrap gap-3">
                  {detail.tenant.phone ? <a className="inline-flex min-h-[44px] items-center justify-center text-center font-semibold leading-tight text-[#e18f0a]" href={`tel:${detail.tenant.phone}`}>Call</a> : null}
                  {tenantWa ? <a className="inline-flex min-h-[44px] items-center justify-center text-center font-semibold leading-tight text-[#e18f0a]" href={tenantWa} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                </div>
              </div>
            ) : detail.needsTenant && detail.property ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                No tenant contact recorded yet.{" "}
                <Link href={`/field/properties/${detail.property.id}#tenant`} className="font-semibold underline">+ Add tenant on Property Master →</Link>
              </p>
            ) : null}
            {detail.owner ? (
              <div className="text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Owner</p>
                <p className="break-words font-medium">{detail.owner.name}</p>
                <div className="mt-1 flex flex-wrap gap-3">
                  {detail.owner.phone ? <a className="inline-flex min-h-[44px] items-center justify-center text-center font-semibold leading-tight text-[#e18f0a]" href={`tel:${detail.owner.phone}`}>Call</a> : null}
                  {wa ? <a className="inline-flex min-h-[44px] items-center justify-center text-center font-semibold leading-tight text-[#e18f0a]" href={wa} target="_blank" rel="noreferrer">WhatsApp</a> : null}
                </div>
              </div>
            ) : null}
            {detail.property ? (
              <Link href={`/field/properties/${detail.property.id}`} className="inline-flex min-h-[44px] items-center justify-center text-center text-sm font-semibold leading-tight">Open property master</Link>
            ) : null}
          </section>

          {canDownloadClientReport ? (
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Client Report</h2>
                {publishedReport ? (
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                    Published to Owner Portal
                    {publishedReport.publishedAt ? ` · ${formatWhen(publishedReport.publishedAt)}` : ""}
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-slate-600">
                Internal staff notes and override history are automatically excluded from client reports.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void downloadClientPdf()}
                  disabled={!!reportBusy}
                  className={`${fieldButton} bg-[#0f172a] text-white`}
                >
                  {reportBusy === "download" ? <Spinner label="Preparing PDF…" /> : "Download Client PDF"}
                </button>
                {canPublishClientReport ? (
                  <button
                    type="button"
                    onClick={() => void publishClientPdf()}
                    disabled={!!reportBusy || !task.customer_property_id}
                    className={`${fieldButton} bg-[#e18f0a] text-white`}
                  >
                    {reportBusy === "publish" ? (
                      <Spinner label="Publishing…" />
                    ) : publishedReport ? (
                      "Re-publish updated PDF"
                    ) : (
                      "Publish to Owner Portal"
                    )}
                  </button>
                ) : null}
              </div>
              {publishedReport && session?.isOps ? (
                <button
                  type="button"
                  onClick={() => void unpublishClientPdf()}
                  disabled={!!reportBusy}
                  className="inline-flex min-h-[44px] items-center justify-center text-center text-sm font-semibold leading-tight text-slate-700 underline"
                >
                  {reportBusy === "unpublish" ? "Unpublishing…" : "Unpublish"}
                </button>
              ) : null}
            </section>
          ) : null}

          {inspectionTask && inspection ? (
            <div className="space-y-2">
              <div className="flex items-center justify-end">
                <SavedHint show={savedFlash === "inspection"} />
              </div>
              <InspectionForm
                value={inspection}
                disabled={!canEdit}
                previousVisits={detail.previousVisits}
                saving={inspectionSaving}
                onChange={setInspection}
                onSave={() => void saveInspection()}
              />
            </div>
          ) : null}

          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Photos</h2>
              <SavedHint show={savedFlash === "photos"} />
            </div>
            <select value={photoSection} onChange={(e) => setPhotoSection(e.target.value)} className={fieldControl}>
              {PHOTO_SECTION_KEYS.map((key) => (
                <option key={key} value={key}>{key.replaceAll("_", " ")}</option>
              ))}
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0f172a] px-3 py-2 text-center text-sm font-semibold leading-tight text-white ${canEdit && !uploading ? "cursor-pointer" : "opacity-50"}`}>
                Take photo
                <input type="file" accept="image/*" capture="environment" className="hidden" disabled={!canEdit || uploading} onChange={(e) => void uploadFiles(e.target.files)} />
              </label>
              <label className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 px-3 py-2 text-center text-sm font-semibold leading-tight ${canEdit && !uploading ? "cursor-pointer" : "opacity-50"}`}>
                Add photos (up to 20)
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple className="hidden" disabled={!canEdit || uploading} onChange={(e) => void uploadFiles(e.target.files)} />
              </label>
            </div>
            {uploadProgress ? <p className="text-sm font-semibold text-slate-700">{uploadProgress}</p> : null}
            {photos.length === 0 ? (
              <p className="text-sm text-slate-500">No photos yet.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {photos.map((photo) => (
                  <figure key={photo.id} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    {photo.signedUrl ? (
                      <button type="button" onClick={() => setLightbox(photo.signedUrl)} className="block w-full">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo.signedUrl} alt={photo.caption || photo.section_key || "Task photo"} className="h-28 w-full object-cover" />
                      </button>
                    ) : (
                      <div className="flex h-28 items-center justify-center text-xs text-slate-500">No preview</div>
                    )}
                    <figcaption className="flex items-center justify-between gap-1 px-2 py-1 text-[11px]">
                      <span className="truncate font-semibold">{photo.section_key || "general"}</span>
                      {canEdit ? (
                        <button type="button" onClick={() => void deletePhoto(photo.id)} className="inline-flex min-h-[44px] items-center justify-center px-2 text-center font-semibold leading-tight text-red-700">Delete</button>
                      ) : null}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </section>

          {lightbox ? (
            <button type="button" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setLightbox(null)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={lightbox} alt="Full size task photo" className="max-h-full max-w-full object-contain" />
            </button>
          ) : null}

          {!inspectionTask ? (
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
                        <label className={`inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#0f172a] px-3 py-2 text-center text-xs font-semibold leading-tight text-white ${canEdit && !uploading ? "cursor-pointer" : "opacity-50"}`}>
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
          ) : null}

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
              <label className={fieldCheck}>
                <input type="checkbox" checked={countsAsQuarterly} disabled={!canEdit} onChange={(e) => setCountsAsQuarterly(e.target.checked)} className="h-5 w-5 shrink-0" />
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

          {canDelete ? (
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold">Admin Actions</h2>
              <p className="text-sm text-slate-600">
                Permanently remove a task that was created by mistake. Published owner reports stay in the Owner Portal.
              </p>
              {deletedFlash ? <p className="text-sm text-emerald-700">{deletedFlash}</p> : null}
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDelete(true);
                }}
                className={`${fieldButton} w-full border border-red-600 bg-white text-red-700`}
              >
                Delete task
              </button>
            </section>
          ) : null}
        </div>
      ) : null}
      {confirmDelete && detail ? (
        <DeleteTaskDialog
          title={detail.task.title}
          busy={deleting}
          error={deleteError}
          onCancel={() => {
            if (!deleting) setConfirmDelete(false);
          }}
          onConfirm={() => void deleteTask()}
        />
      ) : null}
    </FieldShell>
  );
}
