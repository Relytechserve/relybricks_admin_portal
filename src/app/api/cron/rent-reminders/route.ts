import { NextResponse } from "next/server";
import { requireCronSecret } from "@/lib/field/cron-auth";
import { jsonError, migrationHint } from "@/lib/field/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { runRentReminders } from "@/lib/tenants/reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request) {
  const denied = requireCronSecret(request);
  if (denied) return denied;

  const supabase = createServiceSupabase();
  if (!supabase) {
    return jsonError("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.", 500);
  }

  try {
    const result = await runRentReminders(supabase);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return jsonError(
      err instanceof Error ? migrationHint(err.message) : "Rent reminder run failed.",
      500,
    );
  }
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
