import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { loadTaskForSession } from "@/lib/field/access";
import { isUuid, jsonError, migrationHint } from "@/lib/field/http";
import { buildClientReportPdf } from "@/lib/field/client-report-pdf";
import {
  buildClientReportPayload,
  canDownloadClientReport,
  clientReportFileName,
  isAssignedPmForProperty,
} from "@/lib/field/client-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid task id.", 400);

  try {
    const task = await loadTaskForSession(auth.session, params.id);
    if (!task) return jsonError("Task not found.", 404);

    const assignedPm = await isAssignedPmForProperty(auth.session, task.customer_property_id);
    if (
      !canDownloadClientReport({
        session: { userId: auth.session.user.id, isOps: auth.session.isOps },
        task: { assignee_id: task.assignee_id },
        assignedPm,
      })
    ) {
      return jsonError("Only ops or the assigned PM can export this client report.", 403);
    }

    if (task.status !== "completed") {
      return jsonError("Complete the task before exporting a client report", 409);
    }

    const payload = await buildClientReportPayload(auth.session, task);
    const pdf = await buildClientReportPdf(payload);
    const fileName = clientReportFileName(task.completed_at);

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not export the client report.", 500);
  }
}
