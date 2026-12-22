import { NextResponse } from "next/server";
import { requireOpsSession } from "@/lib/require-field-session";
import { isUuid, jsonError, migrationHint } from "@/lib/field/http";
import { recordAdminActivity } from "@/lib/record-admin-activity";
import { createServiceSupabase } from "@/lib/supabase/server";
import { tenantPortalCallbackUrl } from "@/lib/resend";
import {
  findAuthUserByEmail,
  generateTenantActionLink,
  loadTenantInviteContext,
  sendTenantInviteEmail,
} from "@/lib/tenants/invite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: { id: string } }) {
  const auth = await requireOpsSession();
  if (!auth.ok) return auth.response;
  if (!isUuid(params.id)) return jsonError("Invalid tenant id.", 400);

  const admin = createServiceSupabase();
  if (!admin) {
    return jsonError("SUPABASE_SERVICE_ROLE_KEY is required to invite tenants.", 500);
  }

  const { data: tenant, error } = await admin
    .from("tenants")
    .select("id, organization_id, full_name, email, auth_user_id, invited_at")
    .eq("id", params.id)
    .eq("organization_id", auth.session.orgId)
    .maybeSingle();
  if (error) return jsonError(migrationHint(error.message), 500);
  if (!tenant) return jsonError("Tenant not found.", 404);

  const email = (tenant.email ?? "").trim().toLowerCase();
  if (!email) return jsonError("Add an email address before inviting this tenant.", 400);

  const { data: ownerMatch } = await admin
    .from("customers")
    .select("id, name, email")
    .ilike("email", email)
    .limit(1)
    .maybeSingle();
  if (ownerMatch) {
    return jsonError(
      "This email belongs to an owner account. Use a different tenant email so owner access is not overwritten.",
      409,
    );
  }

  try {
    let authUser = tenant.auth_user_id
      ? (await admin.auth.admin.getUserById(tenant.auth_user_id)).data.user
      : await findAuthUserByEmail(admin, email);

    if (authUser) {
      const { data: profile } = await admin
        .from("profiles")
        .select("role")
        .eq("user_id", authUser.id)
        .maybeSingle();
      if (profile?.role === "admin" || profile?.role === "customer") {
        return jsonError(
          `This email already belongs to a ${profile.role} account. Tenant invites cannot change that role.`,
          409,
        );
      }
    }

    const actionLink = await generateTenantActionLink(admin, email, Boolean(authUser));
    if (!authUser) {
      authUser = await findAuthUserByEmail(admin, email);
    }
    if (!authUser) {
      return jsonError("Invite link was created, but the tenant login could not be found.", 500);
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("role")
      .eq("user_id", authUser.id)
      .maybeSingle();
    if (profile?.role === "admin" || profile?.role === "customer") {
      return jsonError(
        `This email already belongs to a ${profile.role} account. Tenant invites cannot change that role.`,
        409,
      );
    }

    const { error: profileError } = await admin.from("profiles").upsert(
      { user_id: authUser.id, role: "tenant" },
      { onConflict: "user_id" },
    );
    if (profileError) return jsonError(profileError.message, 500);

    const invitedAt = new Date().toISOString();
    const { error: tenantError } = await admin
      .from("tenants")
      .update({ auth_user_id: authUser.id, invited_at: invitedAt, email })
      .eq("id", tenant.id);
    if (tenantError) return jsonError(tenantError.message, 500);

    const inviteContext = await loadTenantInviteContext(admin, tenant.id, auth.session.orgId);
    const emailResult = await sendTenantInviteEmail({
      to: email,
      tenantName: tenant.full_name,
      actionLink,
      propertyName: inviteContext.propertyName,
      propertyAddress: inviteContext.propertyAddress,
      rentAmount: inviteContext.rentAmount,
      rentDueDay: inviteContext.rentDueDay,
    });

    await recordAdminActivity(admin, {
      actor_user_id: auth.session.user.id,
      actor_email: auth.session.email,
      action: "tenant.invited",
      resource_type: "tenant",
      resource_id: tenant.id,
      summary: `${auth.session.displayName} invited ${tenant.full_name} to the tenant portal`,
    });

    return NextResponse.json({
      success: true,
      invited_at: invitedAt,
      email_sent: emailResult.sent,
      email_error: emailResult.sent ? null : emailResult.error ?? null,
      action_link: actionLink,
      redirect_to: tenantPortalCallbackUrl(),
      message: emailResult.sent
        ? `Invite sent to ${email}. You can also copy the link if needed.`
        : `Invite link ready for ${email}. Copy it if email is not configured.`,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Could not invite tenant.", 500);
  }
}
