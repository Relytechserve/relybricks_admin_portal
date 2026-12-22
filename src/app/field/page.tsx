import MyDayClient from "@/components/field/MyDayClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadFieldMe, loadFieldTasks } from "@/lib/field/queries";

export const dynamic = "force-dynamic";

export default async function FieldMyDayPage() {
  const session = await requireFieldPageSession("/field");
  const [me, tasks] = await Promise.all([
    loadFieldMe(session),
    loadFieldTasks(session, { view: "myday" }),
  ]);
  return <MyDayClient initial={{ session: me, tasks }} />;
}
