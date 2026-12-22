import PropertiesClient from "@/components/field/PropertiesClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadFieldProperties, loadFieldZones } from "@/lib/field/queries";

export const dynamic = "force-dynamic";

export default async function FieldPropertiesPage() {
  const session = await requireFieldPageSession("/field/properties");
  const [propertyPayload, zones] = await Promise.all([
    loadFieldProperties(session),
    loadFieldZones(session),
  ]);

  return (
    <PropertiesClient
      initial={{
        isOps: session.isOps,
        properties: propertyPayload.properties,
        needsModeCount: propertyPayload.needsModeCount,
        zones,
      }}
    />
  );
}
