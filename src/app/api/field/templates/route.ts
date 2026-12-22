import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { jsonError } from "@/lib/field/http";
import { loadFieldTemplates } from "@/lib/field/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;

  try {
    return NextResponse.json({ templates: await loadFieldTemplates(auth.session) });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not load templates.", 500);
  }
}
