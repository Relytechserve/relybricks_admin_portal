import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { SIGNED_URL_SECONDS, TASK_MEDIA_BUCKET } from "@/lib/field/constants";
import { isUuid, jsonError, readJson } from "@/lib/field/http";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";
import { normalizeSectionKey } from "@/lib/field/photo-batch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RegisterBody = {
  storage_path?: string;
  kind?: string;
  section_key?: string | null;
  caption?: string | null;
  override?: boolean;
  override_reason?: string;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = await readJson<RegisterBody>(request);
  const storagePath = (body?.storage_path ?? "").trim();
  if (!storagePath.startsWith(`${auth.session.orgId}/`)) {
    return jsonError("Invalid storage path.", 400);
  }

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      ...readOverride(body),
      action: "upload",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);

    const kind = body?.kind === "document" || body?.kind === "video" ? body.kind : "photo";
    if (kind === "photo") {
      await auth.session.supabase
        .from("task_checklist_items")
        .update({ outcome: "pass", is_done: true, done_by: auth.session.user.id, done_at: new Date().toISOString() })
        .eq("task_id", task.id)
        .eq("item_type", "photo")
        .eq("is_blocker", true);
    }
    const { data: attachment, error } = await auth.session.supabase
      .from("task_attachments")
      .insert({
        organization_id: auth.session.orgId,
        task_id: task.id,
        storage_path: storagePath,
        kind,
        section_key: normalizeSectionKey(body?.section_key),
        caption: body?.caption?.trim() || null,
        visibility: "internal",
        share_with_owner: false,
        share_with_tenant: false,
      })
      .select("*")
      .single();
    if (error) return jsonError(error.message, 500);

    const { data: signed } = await auth.session.supabase.storage
      .from(TASK_MEDIA_BUCKET)
      .createSignedUrl(storagePath, SIGNED_URL_SECONDS);

    return NextResponse.json(
      { attachment: { ...attachment, signedUrl: signed?.signedUrl ?? null } },
      { status: 201 },
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not register media.", 500);
  }
}
