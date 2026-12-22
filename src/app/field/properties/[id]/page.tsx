import { notFound } from "next/navigation";
import PropertyDetailClient from "@/components/field/PropertyDetailClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadFieldPropertyDetail, loadFieldStaff, loadFieldZones } from "@/lib/field/queries";
import { isUuid } from "@/lib/field/http";

export const dynamic = "force-dynamic";

export default async function FieldPropertyDetailPage({ params }: { params: { id: string } }) {
  if (!isUuid(params.id)) notFound();
  const session = await requireFieldPageSession(`/field/properties/${params.id}`);
  const [detail, zones, staff] = await Promise.all([
    loadFieldPropertyDetail(session, params.id),
    loadFieldZones(session),
    session.isOps ? loadFieldStaff(session) : Promise.resolve([]),
  ]);
  if (!detail) notFound();

  return (
    <PropertyDetailClient
      initial={{
        detail,
        isOps: session.isOps,
        zones: zones.map((zone) => ({ id: zone.id, name: zone.name, localities: zone.localities })),
        staff,
      }}
    />
  );
}
