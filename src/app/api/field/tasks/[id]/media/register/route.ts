import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { SIGNED_URL_SECONDS, TASK_MEDIA_BUCKET } from "@/lib/field/constants";
import { isUuid, jsonError, readJson } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RegisterBody = {
  storage_path?: string;
  kind?: string;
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

    const kind = body?.kind === "document" || body?.kind === "video" ? body.kind : "photo";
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
    return jsonError(err instanceof Error ? err.message : "Could not register media.", 500);
  }
}
