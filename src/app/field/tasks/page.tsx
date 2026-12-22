import TasksClient from "@/components/field/TasksClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadFieldProperties, loadFieldStaff, loadFieldTasks, loadFieldTemplates } from "@/lib/field/queries";

export const dynamic = "force-dynamic";

export default async function FieldTasksPage() {
  const session = await requireFieldPageSession("/field/tasks");
  const [tasks, propertyPayload, staff, templates] = await Promise.all([
    loadFieldTasks(session),
    loadFieldProperties(session),
    session.isOps ? loadFieldStaff(session) : Promise.resolve([]),
    session.isOps ? loadFieldTemplates(session) : Promise.resolve([]),
  ]);

  return (
    <TasksClient
      initial={{
        session: { isOps: session.isOps },
        tasks,
        properties: propertyPayload.properties,
        staff,
        templates,
      }}
    />
  );
}
