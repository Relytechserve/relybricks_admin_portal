import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { propertyAddressLine, propertyPrimaryLabel } from "@/lib/field/property-label";
import {
  brandedEmailHtml,
  brandedEmailText,
  sendResendEmail,
  tenantPortalCallbackUrl,
  type EmailDetail,
} from "@/lib/resend";
import { formatInr } from "@/lib/tenants/lifecycle";

export type TenantInviteContext = {
  propertyName: string | null;
  propertyAddress: string | null;
  rentAmount: number | null;
  rentDueDay: number | null;
};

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

export async function loadTenantInviteContext(
  admin: SupabaseClient,
  tenantId: string,
  organizationId: string,
): Promise<TenantInviteContext> {
  const empty: TenantInviteContext = {
    propertyName: null,
    propertyAddress: null,
    rentAmount: null,
    rentDueDay: null,
  };

  const { data: tenancies, error } = await admin
    .from("tenancies")
    .select("id, customer_property_id, rent_amount, rent_due_day, status, updated_at")
    .eq("tenant_id", tenantId)
    .eq("organization_id", organizationId)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);
  if (!tenancies?.length) return empty;

  const tenancy =
    tenancies.find((row) => row.status === "active") ??
    tenancies.find((row) => row.status === "upcoming" || row.status === "notice_given") ??
    tenancies[0];

  const { data: property, error: propertyError } = await admin
    .from("customer_properties")
    .select("full_address, city, area")
    .eq("id", tenancy.customer_property_id)
    .maybeSingle();
  if (propertyError) throw new Error(propertyError.message);

  const propertyName = property
    ? propertyPrimaryLabel({
        full_address: property.full_address,
        city: property.city,
        area: property.area,
      })
    : null;
  const propertyAddress = property
    ? propertyAddressLine({
        full_address: property.full_address,
        city: property.city,
        area: property.area,
      })
    : null;

  return {
    propertyName: propertyName && propertyName !== "Untitled property" ? propertyName : null,
    propertyAddress:
      propertyAddress && propertyAddress !== "Address not recorded" ? propertyAddress : null,
    rentAmount: tenancy.rent_amount == null ? null : Number(tenancy.rent_amount),
    rentDueDay: tenancy.rent_due_day == null ? null : Number(tenancy.rent_due_day),
  };
}

export function tenantInviteDetails(context: TenantInviteContext): EmailDetail[] {
  const details: EmailDetail[] = [];
  if (context.propertyName) details.push({ label: "Property", value: context.propertyName });
  if (context.propertyAddress && context.propertyAddress !== context.propertyName) {
    details.push({ label: "Address", value: context.propertyAddress });
  }
  if (context.rentAmount != null && Number.isFinite(context.rentAmount)) {
    details.push({ label: "Monthly rent", value: formatInr(context.rentAmount) });
  }
  if (context.rentDueDay != null && Number.isInteger(context.rentDueDay)) {
    details.push({ label: "Rent due day", value: `${ordinalDay(context.rentDueDay)} of each month` });
  }
  return details;
}

export async function sendTenantInviteEmail(input: {
  to: string;
  tenantName: string;
  actionLink: string;
  propertyName?: string | null;
  propertyAddress?: string | null;
  rentAmount?: number | null;
  rentDueDay?: number | null;
}): Promise<{ sent: boolean; error?: string }> {
  const details = tenantInviteDetails({
    propertyName: input.propertyName ?? null,
    propertyAddress: input.propertyAddress ?? null,
    rentAmount: input.rentAmount ?? null,
    rentDueDay: input.rentDueDay ?? null,
  });
  const propertyHint = input.propertyName || input.propertyAddress;
  const email = {
    title: "Tenant portal invite",
    greeting: `Hi ${firstName(input.tenantName)},`,
    body: propertyHint
      ? `Relybricks Property Management has invited you to the tenant portal for ${propertyHint}. Use the button below to sign in, view your lease, and confirm monthly rent.`
      : "Relybricks Property Management has invited you to the tenant portal. Use the button below to sign in, view your lease, and confirm monthly rent.",
    ctaLabel: "Open tenant portal",
    ctaUrl: input.actionLink,
    details,
    preheader: propertyHint
      ? `Your Relybricks tenant portal invite for ${propertyHint}`
      : "Your Relybricks tenant portal invite",
  };
  const result = await sendResendEmail({
    to: input.to,
    subject: propertyHint
      ? `Your Relybricks tenant portal invite for ${propertyHint}`
      : "Your Relybricks tenant portal invite",
    html: brandedEmailHtml(email),
    text: brandedEmailText(email),
  });
  if (!result.ok) return { sent: false, error: result.error };
  return { sent: true };
}

function firstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

function ordinalDay(day: number): string {
  const remainder = day % 100;
  if (remainder >= 11 && remainder <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}
