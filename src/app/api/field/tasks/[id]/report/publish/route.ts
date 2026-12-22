import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError, migrationHint, readJson } from "@/lib/field/http";
import { buildClientReportPdf } from "@/lib/field/client-report-pdf";
import {
  CLIENT_REPORT_CATEGORY,
  buildClientReportPayload,
  canPublishClientReport,
  clientReportDocumentName,
  clientReportFileName,
  clientReportStoragePath,
  loadPublishedClientReport,
} from "@/lib/field/client-report";
import { createServiceSupabase } from "@/lib/supabase/server";
import { recordAdminActivity } from "@/lib/record-admin-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PROPERTY_DOCUMENTS_BUCKET = "property-documents";
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

async function signedDownloadUrl(storagePath: string): Promise<string | null> {
  const admin = createServiceSupabase();
  if (!admin) return null;
  const { data } = await admin.storage.from(PROPERTY_DOCUMENTS_BUCKET).createSignedUrl(storagePath, 60);
  return data?.signedUrl ?? null;
}

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    if (
      !canPublishClientReport({
        session: { userId: auth.session.user.id, isOps: auth.session.isOps },
        task: { assignee_id: task.assignee_id },
      })
    ) {
      return jsonError("Only ops or the assigned PM can publish this client report.", 403);
    }
    if (task.status !== "completed") {
      return jsonError("Complete the task before exporting a client report", 409);
    }
    if (!task.customer_property_id) {
      return jsonError("This task is not linked to a property.", 400);
    }

    const admin = createServiceSupabase();
    if (!admin) {
      return jsonError("Set SUPABASE_SERVICE_ROLE_KEY to publish client reports to the owner portal.", 500);
    }

    const payload = await buildClientReportPayload(auth.session, task);
    const pdf = await buildClientReportPdf(payload);
    if (pdf.length > MAX_DOCUMENT_BYTES) {
      return jsonError("The client report is larger than the 10 MB property document limit.", 413);
    }

    const propertyId = task.customer_property_id as string;
    const storagePath = clientReportStoragePath(propertyId, task.id);
    const fileName = clientReportDocumentName(task.task_type, task.completed_at);
    const downloadName = clientReportFileName(task.completed_at);

    const { error: uploadError } = await admin.storage.from(PROPERTY_DOCUMENTS_BUCKET).upload(storagePath, pdf, {
      contentType: "application/pdf",
      upsert: true,
    });
    if (uploadError) return jsonError(uploadError.message, 500);

    const existing = await loadPublishedClientReport(auth.session, propertyId, task.id);
    const publishedAt = new Date().toISOString();
    const row = {
      customer_property_id: propertyId,
      file_name: `${fileName}.pdf`,
      storage_path: storagePath,
      file_size: pdf.length,
      content_type: "application/pdf",
      visible_to_owner: true,
      visible_to_tenant: false,
      category: CLIENT_REPORT_CATEGORY,
      created_at: publishedAt,
    };

    let documentId = existing?.documentId ?? null;
    if (existing) {
      const { error } = await admin.from("property_documents").update(row).eq("id", existing.documentId);
      if (error) return jsonError(error.message, 500);
    } else {
      const { data, error } = await admin.from("property_documents").insert(row).select("id").single();
      if (error) return jsonError(error.message, 500);
      documentId = data.id as string;
    }

    await recordAdminActivity(admin, {
      actor_user_id: auth.session.user.id,
      actor_email: auth.session.email,
      action: "client_report_published",
      resource_type: "task",
      resource_id: task.id,
      summary: `Published ${fileName} to the owner portal`,
    });

    return NextResponse.json({
      documentId,
      fileName: `${fileName}.pdf`,
      publishedAt,
      downloadUrl: (await signedDownloadUrl(storagePath)) ?? `/api/field/tasks/${task.id}/report/pdf`,
      downloadName,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not publish the client report.", 500);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!auth.session.isOps) return jsonError("Only ops can unpublish a client report.", 403);
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  const body = (await readJson<{ visible_to_owner?: boolean }>(request)) ?? {};
  if (typeof body.visible_to_owner !== "boolean") {
    return jsonError("visible_to_owner is required.", 400);
  }

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);
    if (!task.customer_property_id) return jsonError("This task is not linked to a property.", 400);

    const admin = createServiceSupabase();
    if (!admin) {
      return jsonError("Set SUPABASE_SERVICE_ROLE_KEY to update client report visibility.", 500);
    }

    const existing = await loadPublishedClientReport(auth.session, task.customer_property_id, task.id);
    if (!existing) return jsonError("No published client report was found for this task.", 404);

    const { error } = await admin
      .from("property_documents")
      .update({ visible_to_owner: body.visible_to_owner, visible_to_tenant: false })
      .eq("id", existing.documentId);
    if (error) return jsonError(error.message, 500);

    await recordAdminActivity(admin, {
      actor_user_id: auth.session.user.id,
      actor_email: auth.session.email,
      action: body.visible_to_owner ? "client_report_published" : "client_report_unpublished",
      resource_type: "task",
      resource_id: task.id,
      summary: body.visible_to_owner
        ? "Made the client report visible on the owner portal"
        : "Unpublished the client report from the owner portal",
    });

    return NextResponse.json({
      documentId: existing.documentId,
      fileName: existing.fileName,
      publishedAt: existing.publishedAt,
      visibleToOwner: body.visible_to_owner,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not update the client report.", 500);
  }
}
