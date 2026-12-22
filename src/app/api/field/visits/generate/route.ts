import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { jsonError, migrationHint } from "@/lib/field/http";
import { generateDueVisitTasks } from "@/lib/field/visits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;

  try {
    const result = await generateDueVisitTasks({
      supabase: auth.session.supabase,
      orgId: auth.session.orgId,
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(
      err instanceof Error ? migrationHint(err.message) : "Could not generate visit tasks.",
      500,
    );
  }
}
