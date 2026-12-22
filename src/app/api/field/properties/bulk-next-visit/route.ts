import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { jsonError, readJson } from "@/lib/field/http";
import { syncVisitSchedule } from "@/lib/field/schedules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  next_visit_due?: string;
  property_ids?: string[];
};

export async function POST(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  const body = await readJson<Body>(request);
  const nextDue = (body?.next_visit_due ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDue)) {
    return jsonError("Choose a next visit due date.", 400);
  }

  let query = auth.session.supabase
    .from("customer_properties")
    .select("id, ops_mode, visit_cadence_months, next_visit_due")
    .eq("ops_mode", "rented")
    .is("next_visit_due", null);

  if (body?.property_ids?.length) {
    query = query.in("id", body.property_ids);
  }

  const { data, error } = await query;
  if (error) return jsonError(error.message, 500);

  let updated = 0;
  for (const property of data ?? []) {
    const { error: updateError } = await auth.session.supabase
      .from("customer_properties")
      .update({ next_visit_due: nextDue })
      .eq("id", property.id);
    if (updateError) return jsonError(updateError.message, 500);
    await syncVisitSchedule({
      supabase: auth.session.supabase,
      orgId: auth.session.orgId,
      propertyId: property.id,
      opsMode: "rented",
      visitCadenceMonths: 3,
      nextVisitDue: nextDue,
    });
    updated += 1;
  }

  return NextResponse.json({ updated });
}
