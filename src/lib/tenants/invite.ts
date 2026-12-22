import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { brandedEmailHtml, sendResendEmail, tenantPortalCallbackUrl } from "@/lib/resend";

export async function findAuthUserByEmail(
  admin: SupabaseClient,
  email: string,
): Promise<User | null> {
  const needle = email.trim().toLowerCase();
  let page = 1;
  const perPage = 200;
  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);
    const match = data.users.find((user) => (user.email ?? "").toLowerCase() === needle);
    if (match) return match;
    if (data.users.length < perPage) return null;
    page += 1;
  }
  return null;
}

export async function generateTenantActionLink(
  admin: SupabaseClient,
  email: string,
  userExists: boolean,
): Promise<string> {
  const redirectTo = tenantPortalCallbackUrl();
  const firstType = userExists ? "magiclink" : "invite";
  const first = await admin.auth.admin.generateLink({
    type: firstType,
    email,
    options: { redirectTo },
  });
  if (!first.error && first.data.properties?.action_link) {
    return first.data.properties.action_link;
  }

  const fallbackType = userExists ? "invite" : "magiclink";
  const fallback = await admin.auth.admin.generateLink({
    type: fallbackType,
    email,
    options: { redirectTo },
  });
  if (fallback.error || !fallback.data.properties?.action_link) {
    throw new Error(
      fallback.error?.message ?? first.error?.message ?? "Could not generate a tenant invite link.",
    );
  }
  return fallback.data.properties.action_link;
}

export async function sendTenantInviteEmail(input: {
  to: string;
  tenantName: string;
  actionLink: string;
}): Promise<{ sent: boolean; error?: string }> {
  const html = brandedEmailHtml({
    title: "Tenant portal invite",
    greeting: `Hi ${input.tenantName},`,
    body: "Relybricks has invited you to the tenant portal. Use the button below to sign in, view your lease, and confirm monthly rent. This link opens on relybricks.com.",
    ctaLabel: "Open tenant portal",
    ctaUrl: input.actionLink,
  });
  const result = await sendResendEmail({
    to: input.to,
    subject: "Your Relybricks tenant portal invite",
    html,
  });
  if (!result.ok) return { sent: false, error: result.error };
  return { sent: true };
}
