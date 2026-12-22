import { NextResponse } from "next/server";
import { publicSessionPayload, requireFieldSession } from "@/lib/require-field-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  return NextResponse.json(publicSessionPayload(auth.session));
}
