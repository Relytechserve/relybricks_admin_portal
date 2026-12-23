import { notFound } from "next/navigation";
import TaskDetailClient from "@/components/field/TaskDetailClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadFieldTaskDetail } from "@/lib/field/queries";
import { isUuid } from "@/lib/field/http";

export const dynamic = "force-dynamic";

export default async function FieldTaskDetailPage({ params }: { params: { id: string } }) {
  if (!isUuid(params.id)) notFound();
  const session = await requireFieldPageSession(`/field/tasks/${params.id}`);
  const detail = await loadFieldTaskDetail(session, params.id);
  if (!detail) notFound();

  return (
    <TaskDetailClient
      initialDetail={detail}
      initialSession={{
        isOps: session.isOps,
        isFieldPm: session.isFieldPm,
        orgRole: session.orgRole,
        canDelete: session.orgRole === "org_admin",
        user: { id: session.user.id },
      }}
    />
  );
}
