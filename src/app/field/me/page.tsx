import MeClient from "@/components/field/MeClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadFieldMe } from "@/lib/field/queries";

export const dynamic = "force-dynamic";

export default async function FieldMePage() {
  const session = await requireFieldPageSession("/field/me");
  const me = await loadFieldMe(session);
  return <MeClient initial={me} />;
}
