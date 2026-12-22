import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadFieldMe } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;

  try {
    return NextResponse.json(await loadFieldMe(auth.session));
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load profile.", 500);
  }
}
