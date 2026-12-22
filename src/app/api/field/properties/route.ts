import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { jsonError, migrationHint } from "@/lib/field/http";
import { loadFieldProperties } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);

  try {
    const payload = await loadFieldProperties(auth.session, {
      q: url.searchParams.get("q"),
      needsMode: url.searchParams.get("needs_mode") === "1",
    });
    return NextResponse.json(payload);
  } catch (err) {
    return jsonError(err instanceof Error ? migrationHint(err.message) : "Could not load properties.", 500);
  }
}
