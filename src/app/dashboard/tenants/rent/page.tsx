import { redirect } from "next/navigation";
import TenantsClient from "@/components/dashboard/TenantsClient";
import { requireFieldPageSession } from "@/lib/field/page-session";
import { loadTenantsDashboard } from "@/lib/tenants/queries";

export const dynamic = "force-dynamic";

export default async function TenantsRentPage() {
  const session = await requireFieldPageSession("/dashboard/tenants/rent");
  if (!session.isOps) redirect("/dashboard");

  try {
    const initial = await loadTenantsDashboard(session.supabase, session.orgId);
    return (
      <TenantsClient
        initialTab="rent"
        initialTenancies={initial.tenancies}
        initialProperties={initial.properties}
        initialRentQueue={initial.rentQueue}
      />
    );
  } catch (err) {
    return (
      <TenantsClient
        initialTab="rent"
        initialTenancies={[]}
        initialProperties={[]}
        initialRentQueue={[]}
        initialError={err instanceof Error ? err.message : "Could not load rent queue."}
      />
    );
  }
}
