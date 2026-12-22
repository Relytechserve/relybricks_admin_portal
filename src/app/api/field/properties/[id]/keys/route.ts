import { NextResponse } from "next/server";
import { requireFieldSession } from "@/lib/require-field-session";
import { canAccessProperty } from "@/lib/field/access";
import { KEY_HOLDER_TYPES, type KeyHolderType } from "@/lib/field/constants";
import { isUuid, jsonError, readJson } from "@/lib/field/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type KeyBody = {
  holder_type?: string;
  holder_user_id?: string | null;
  holder_name?: string | null;
  copies_count?: number;
  note?: string | null;
  stage_key?: string | null;
};

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid property id.", 400);

  const body = await readJson<KeyBody>(request);
  if (!body) return jsonError("Invalid request body.", 400);
  const holderType = body.holder_type as KeyHolderType;
  if (!(KEY_HOLDER_TYPES as readonly string[]).includes(holderType)) {
    return jsonError("Invalid key holder.", 400);
  }

  try {
    const allowed = await canAccessProperty(auth.session, params.id);
    if (!allowed) return jsonError("Property not found.", 404);

    const { data: existing } = await auth.session.supabase
      .from("key_custody")
      .select("*")
      .eq("customer_property_id", params.id)
      .maybeSingle();

    const copies = body.copies_count && body.copies_count > 0 ? body.copies_count : existing?.copies_count ?? 1;
    const payload = {
      organization_id: auth.session.orgId,
      customer_property_id: params.id,
      holder_type: holderType,
      holder_user_id: body.holder_user_id || null,
      holder_name: body.holder_name || null,
      copies_count: copies,
      since: new Date().toISOString(),
    };

    const { data: custody, error } = existing
      ? await auth.session.supabase
          .from("key_custody")
          .update(payload)
          .eq("id", existing.id)
          .select("*")
          .single()
      : await auth.session.supabase.from("key_custody").insert(payload).select("*").single();
    if (error) return jsonError(error.message, 500);

    const { error: eventError } = await auth.session.supabase.from("key_custody_events").insert({
      organization_id: auth.session.orgId,
      customer_property_id: params.id,
      from_holder: existing?.holder_type ?? null,
      to_holder: holderType,
      stage_key: body.stage_key || null,
      moved_by: auth.session.user.id,
      note: body.note || null,
    });
    if (eventError) return jsonError(eventError.message, 500);

    return NextResponse.json({ keys: custody });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not update key custody.", 500);
  }
}
