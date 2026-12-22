import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { jsonError } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.session.supabase
    .from("org_members")
    .select("user_id, role, display_name, is_active")
    .eq("organization_id", auth.session.orgId)
    .eq("is_active", true)
    .order("display_name");

  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ staff: data ?? [] });
}
