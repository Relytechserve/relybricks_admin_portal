import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { TASK_MEDIA_BUCKET } from "@/lib/field/constants";
import { isUuid, jsonError, readJson, sanitizeFilename } from "@/lib/field/http";
import { guardTaskExecution, readOverride } from "@/lib/field/task-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "video/mp4",
  "application/pdf",
]);

type SignBody = {
  filename?: string;
  contentType?: string;
  kind?: string;
  override?: boolean;
  override_reason?: string;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = await readJson<SignBody>(request);
  const contentType = (body?.contentType ?? "").trim();
  if (!ALLOWED_TYPES.has(contentType)) {
    return jsonError("Upload a JPEG, PNG, WebP, MP4, or PDF file.", 400);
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
    if (!task.customer_property_id) {
      return jsonError("Attach a property to this task before uploading media.", 400);
    }

    const kind =
      body?.kind === "document" || contentType === "application/pdf"
        ? "document"
        : contentType === "video/mp4"
          ? "video"
          : "photo";
    const category = kind === "document" ? "documents" : kind === "video" ? "videos" : "photos";
    const storagePath = `${auth.session.orgId}/${task.customer_property_id}/${category}/${randomUUID()}-${sanitizeFilename(body?.filename ?? "file")}`;

    const { data, error } = await auth.session.supabase.storage
      .from(TASK_MEDIA_BUCKET)
      .createSignedUploadUrl(storagePath);
    if (error || !data) return jsonError(error?.message ?? "Could not create upload URL.", 500);

    return NextResponse.json({
      path: data.path ?? storagePath,
      token: data.token,
      signedUrl: data.signedUrl,
      kind,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not sign upload.", 500);
  }
}
