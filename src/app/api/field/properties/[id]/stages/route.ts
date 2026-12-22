import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { STAGE_KEYS, type StageKey } from "@/lib/field/constants";
import { isUuid, jsonError, readJson } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type StageBody = {
  stage_key?: string;
  action?: "start" | "complete" | "skip";
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);

  const body = await readJson<StageBody>(request);
  const stageKey = body?.stage_key as StageKey;
  const action = body?.action;
  if (!(STAGE_KEYS as readonly string[]).includes(stageKey)) {
    return jsonError("Invalid stage.", 400);
  }
  if (action !== "start" && action !== "complete" && action !== "skip") {
    return jsonError("Action must be start, complete, or skip.", 400);
  }

  const now = new Date().toISOString();
  const { data: existing } = await auth.session.supabase
    .from("property_stages")
    .select("id, status, started_at")
    .eq("customer_property_id", params.id)
    .eq("stage_key", stageKey)
    .maybeSingle();

  const patch =
    action === "start"
      ? { status: "in_progress", started_at: existing?.started_at ?? now, completed_at: null }
      : action === "complete"
        ? { status: "completed", started_at: existing?.started_at ?? now, completed_at: now }
        : { status: "skipped", completed_at: now };

  if (!existing) {
    const { data, error } = await auth.session.supabase
      .from("property_stages")
      .insert({
        organization_id: auth.session.orgId,
        customer_property_id: params.id,
        stage_key: stageKey,
        ...patch,
      })
      .select("*")
      .single();
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ stage: data });
  }

  const { data, error } = await auth.session.supabase
    .from("property_stages")
    .update(patch)
    .eq("id", existing.id)
    .select("*")
    .single();
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ stage: data });
}
