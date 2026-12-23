import { cache } from "react";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { ORG_ROLES, type OrgRole } from "@/lib/field/constants";

export type FieldSession = {
  user: User;
  orgId: string;
  orgRole: OrgRole;
  isOps: boolean;
  isFieldPm: boolean;
  displayName: string;
  email: string | null;
  supabase: SupabaseClient;
};

function isOrgRole(value: string | null | undefined): value is OrgRole {
  return !!value && (ORG_ROLES as readonly string[]).includes(value);
}

export const getFieldSession = cache(async (): Promise<
  | { ok: true; session: FieldSession }
  | { ok: false; status: 401 | 403 | 500; error: string }
> => {
  const supabase = await createServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      status: 500,
      error:
        "Server configuration is incomplete. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, status: 401, error: "You must be signed in as staff." };
  }

  const [{ data: memberships }, { data: relybricks }] = await Promise.all([
    supabase
      .from("org_members")
      .select("organization_id, role, display_name, is_active, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(10),
    supabase.from("organizations").select("id").eq("slug", "relybricks").maybeSingle(),
  ]);

  const membership =
    (memberships ?? []).find(
      (row) => row.is_active && row.organization_id === relybricks?.id,
    ) ??
    (memberships ?? []).find((row) => row.is_active) ??
    (memberships ?? [])[0] ??
    null;

  if (membership) {
    if (!membership.is_active || !isOrgRole(membership.role)) {
      return { ok: false, status: 403, error: "Your staff membership is inactive." };
    }
    const orgRole = membership.role;
    return {
      ok: true,
      session: {
        user,
        orgId: membership.organization_id,
        orgRole,
        isOps: orgRole === "org_admin" || orgRole === "ops_manager",
        isFieldPm: orgRole === "field_pm",
        displayName:
          membership.display_name ||
          (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null) ||
          user.email ||
          "Staff",
        email: user.email ?? null,
        supabase,
      },
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return { ok: false, status: 403, error: "Only staff can use the field app." };
  }

  if (!relybricks?.id) {
    return { ok: false, status: 403, error: "Relybricks organisation is not available." };
  }

  return {
    ok: true,
    session: {
      user,
      orgId: relybricks.id,
      orgRole: "org_admin",
      isOps: true,
      isFieldPm: false,
      displayName:
        (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null) ||
        user.email ||
        "Admin",
      email: user.email ?? null,
      supabase,
    },
  };
});

export async function requireFieldSession(): Promise<
  { ok: true; session: FieldSession } | { ok: false; response: NextResponse }
> {
  const result = await getFieldSession();
  if (!result.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: result.error }, { status: result.status }),
    };
  }
  return result;
}

export async function requireOpsSession(): Promise<
  { ok: true; session: FieldSession } | { ok: false; response: NextResponse }
> {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth;
  if (!auth.session.isOps) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Only org admins and ops managers can do this." },
        { status: 403 },
      ),
    };
  }
  return auth;
}

export async function requireOrgAdminSession(): Promise<
  { ok: true; session: FieldSession } | { ok: false; response: NextResponse }
> {
  const auth = await requireFieldSession();
  if (!auth.ok) return auth;
  if (auth.session.orgRole !== "org_admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Only org admins can delete tasks." },
        { status: 403 },
      ),
    };
  }
  return auth;
}

export function publicSessionPayload(session: FieldSession) {
  return {
    user: {
      id: session.user.id,
      email: session.email,
      displayName: session.displayName,
    },
    orgId: session.orgId,
    orgRole: session.orgRole,
    isOps: session.isOps,
    isFieldPm: session.isFieldPm,
    canDelete: session.orgRole === "org_admin",
  };
}
