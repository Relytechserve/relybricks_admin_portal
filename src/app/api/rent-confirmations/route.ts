import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadRentQueue } from "@/lib/tenants/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "submitted";
  const month = url.searchParams.get("month");
  try {
    const rentQueue = await loadRentQueue(auth.session.supabase, auth.session.orgId, {
      status,
      month,
    });
    return NextResponse.json({ rentQueue });
  } catch (err) {
    return jsonError(
      err instanceof Error ? migrationHint(err.message) : "Could not load rent confirmations.",
      500,
    );
  }
}
