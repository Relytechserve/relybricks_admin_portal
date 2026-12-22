import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { SIGNED_URL_SECONDS, TASK_MEDIA_BUCKET } from "@/lib/field/constants";
import { isUuid, jsonError, sanitizeFilename } from "@/lib/field/http";
import { guardTaskExecution } from "@/lib/field/task-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "application/pdf",
]);

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    const form = await request.formData();
    const gate = await guardTaskExecution({
      session: auth.session,
      task,
      override: String(form.get("override") ?? "") === "true",
      overrideReason: String(form.get("override_reason") ?? ""),
      action: "upload",
    });
    if (!gate.ok) return jsonError(gate.error, gate.status);
    if (!task.customer_property_id) {
      return jsonError("Attach a property to this task before uploading media.", 400);
    }

    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Choose a file to upload.", 400);
    if (!ALLOWED_TYPES.has(file.type)) {
      return jsonError("Upload a JPEG, PNG, WebP, MP4, or PDF file.", 400);
    }

    const kindRaw = String(form.get("kind") ?? "");
    const kind =
      kindRaw === "document" || file.type === "application/pdf"
        ? "document"
        : file.type === "video/mp4"
          ? "video"
          : "photo";
    const category = kind === "document" ? "documents" : kind === "video" ? "videos" : "photos";
    const storagePath = `${auth.session.orgId}/${task.customer_property_id}/${category}/${randomUUID()}-${sanitizeFilename(file.name)}`;

    const buffer = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await auth.session.supabase.storage
      .from(TASK_MEDIA_BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });
    if (uploadError) return jsonError(uploadError.message, 500);

    const { data: attachment, error } = await auth.session.supabase
      .from("task_attachments")
      .insert({
        organization_id: auth.session.orgId,
        task_id: task.id,
        storage_path: storagePath,
        kind,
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
    return jsonError(err instanceof Error ? err.message : "Could not upload media.", 500);
  }
}
