import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { SIGNED_URL_SECONDS, TASK_MEDIA_BUCKET } from "@/lib/field/constants";
import { isUuid, jsonError } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { id: string; attachmentId: string } },
) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id) || !isUuid(params.attachmentId)) return jsonError("Invalid id.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);

    const { data: attachment, error } = await auth.session.supabase
      .from("task_attachments")
      .select("*")
      .eq("id", params.attachmentId)
      .eq("task_id", task.id)
      .maybeSingle();
    if (error) return jsonError(error.message, 500);
    if (!attachment) return jsonError("Attachment not found.", 404);

    const { data: signed, error: signedError } = await auth.session.supabase.storage
      .from(TASK_MEDIA_BUCKET)
      .createSignedUrl(attachment.storage_path, SIGNED_URL_SECONDS);
    if (signedError) return jsonError(signedError.message, 500);

    return NextResponse.json({
      attachment,
      signedUrl: signed?.signedUrl ?? null,
      expiresIn: SIGNED_URL_SECONDS,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not sign media URL.", 500);
  }
}
