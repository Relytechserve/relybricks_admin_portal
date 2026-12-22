import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIstDate } from "@/lib/field/dates";
import {
  brandedEmailHtml,
  brandedEmailText,
  resendConfigured,
  sendResendEmail,
  tenantRentUrl,
} from "@/lib/resend";
import {
  formatDisplayDate,
  formatInr,
  monthLabel,
  reminderMatchesForToday,
  type ReminderKind,
} from "@/lib/tenants/lifecycle";

export type ReminderCandidate = {
  tenancy_id: string;
  organization_id: string;
  tenant_name: string;
  tenant_email: string;
  property_address: string;
  rent_amount: number | null;
  rent_due_day: number;
  period_month: string;
  due_date: string;
  kind: ReminderKind;
};

function reminderCopy(kind: ReminderKind, periodMonth: string, dueDate: string, amount: number | null) {
  const month = monthLabel(periodMonth);
  const rent = formatInr(amount);
  if (kind === "due_soon") {
    return {
      subject: `Rent reminder: ${month} is due on ${dueDate}`,
      title: "Rent due soon",
      body: `This is a friendly reminder that rent of ${rent} for ${month} is due on ${dueDate}. Please upload your payment proof in the tenant portal once paid.`,
    };
  }
  if (kind === "due") {
    return {
      subject: `Rent due today for ${month}`,
      title: "Rent due today",
      body: `Rent of ${rent} for ${month} is due today. After you pay, please upload the UTR and screenshot in the tenant portal so we can confirm it.`,
    };
  }
  return {
    subject: `Rent overdue for ${month}`,
    title: "Rent overdue",
    body: `Rent of ${rent} for ${month} was due on ${dueDate} and is now 3 days overdue. Please upload your payment proof in the tenant portal, or contact Relybricks if you have already paid.`,
  };
}

export async function collectRentReminderCandidates(
  supabase: SupabaseClient,
  today = todayIstDate(),
): Promise<ReminderCandidate[]> {
  const { data: tenancies, error } = await supabase
    .from("tenancies")
    .select("id, organization_id, tenant_id, customer_property_id, rent_amount, rent_due_day, status")
    .eq("status", "active")
    .not("rent_due_day", "is", null);
  if (error) throw new Error(error.message);
  if (!tenancies?.length) return [];

  const tenantIds = Array.from(new Set(tenancies.map((row) => row.tenant_id)));
  const propertyIds = Array.from(new Set(tenancies.map((row) => row.customer_property_id)));
  const [{ data: tenants, error: tenantError }, { data: properties, error: propertyError }] =
    await Promise.all([
      supabase.from("tenants").select("id, full_name, email").in("id", tenantIds),
      supabase.from("customer_properties").select("id, full_address, city, area").in("id", propertyIds),
    ]);
  if (tenantError) throw new Error(tenantError.message);
  if (propertyError) throw new Error(propertyError.message);

  const tenantMap = new Map((tenants ?? []).map((row) => [row.id, row]));
  const propertyMap = new Map((properties ?? []).map((row) => [row.id, row]));
  const pending: ReminderCandidate[] = [];

  for (const tenancy of tenancies) {
    const dueDay = tenancy.rent_due_day;
    if (!dueDay) continue;
    const tenant = tenantMap.get(tenancy.tenant_id);
    const email = tenant?.email?.trim();
    if (!tenant || !email) continue;
    const property = propertyMap.get(tenancy.customer_property_id);
    const address = [property?.full_address, property?.area, property?.city].filter(Boolean).join(", ");
    for (const match of reminderMatchesForToday(today, dueDay)) {
      pending.push({
        tenancy_id: tenancy.id,
        organization_id: tenancy.organization_id,
        tenant_name: tenant.full_name,
        tenant_email: email,
        property_address: address || "your property",
        rent_amount: tenancy.rent_amount == null ? null : Number(tenancy.rent_amount),
        rent_due_day: dueDay,
        period_month: match.periodMonth,
        due_date: match.dueDate,
        kind: match.kind,
      });
    }
  }

  if (pending.length === 0) return [];

  const tenancyIds = Array.from(new Set(pending.map((row) => row.tenancy_id)));
  const periodMonths = Array.from(new Set(pending.map((row) => row.period_month)));
  const [{ data: confirmations, error: confirmationError }, { data: logs, error: logError }] =
    await Promise.all([
      supabase
        .from("rent_confirmations")
        .select("tenancy_id, period_month, status")
        .in("tenancy_id", tenancyIds)
        .in("period_month", periodMonths)
        .in("status", ["submitted", "verified"]),
      supabase
        .from("rent_reminders_log")
        .select("tenancy_id, period_month, kind")
        .in("tenancy_id", tenancyIds)
        .in("period_month", periodMonths),
    ]);
  if (confirmationError) throw new Error(confirmationError.message);
  if (logError) throw new Error(logError.message);

  const paid = new Set(
    (confirmations ?? []).map((row) => `${row.tenancy_id}:${row.period_month}`),
  );
  const alreadySent = new Set(
    (logs ?? []).map((row) => `${row.tenancy_id}:${row.period_month}:${row.kind}`),
  );

  return pending.filter(
    (row) =>
      !paid.has(`${row.tenancy_id}:${row.period_month}`) &&
      !alreadySent.has(`${row.tenancy_id}:${row.period_month}:${row.kind}`),
  );
}

export async function runRentReminders(supabase: SupabaseClient, today = todayIstDate()) {
  const candidates = await collectRentReminderCandidates(supabase, today);
  const dryRun = !resendConfigured();
  const rentUrl = tenantRentUrl();
  const results: Array<Record<string, unknown>> = [];

  for (const candidate of candidates) {
    const copy = reminderCopy(
      candidate.kind,
      candidate.period_month,
      candidate.due_date,
      candidate.rent_amount,
    );
    if (dryRun) {
      results.push({
        tenancy_id: candidate.tenancy_id,
        email: candidate.tenant_email,
        kind: candidate.kind,
        period_month: candidate.period_month,
        status: "dry_run",
      });
      continue;
    }

    const email = {
      title: copy.title,
      greeting: `Hi ${firstName(candidate.tenant_name)},`,
      body: copy.body,
      ctaLabel: "Confirm rent payment",
      ctaUrl: rentUrl,
      details: [
        { label: "Property", value: candidate.property_address },
        { label: "Month", value: monthLabel(candidate.period_month) },
        { label: "Due date", value: formatDisplayDate(candidate.due_date) },
        { label: "Amount", value: formatInr(candidate.rent_amount) },
      ],
      securityNote:
        "This reminder is from Relybricks Property Management. If you have already paid, please upload your payment proof in the tenant portal or contact us.",
      preheader: copy.subject,
    };
    const sent = await sendResendEmail({
      to: candidate.tenant_email,
      subject: copy.subject,
      html: brandedEmailHtml(email),
      text: brandedEmailText(email),
    });
    if (!sent.ok) {
      results.push({
        tenancy_id: candidate.tenancy_id,
        email: candidate.tenant_email,
        kind: candidate.kind,
        period_month: candidate.period_month,
        status: "failed",
        error: sent.error,
      });
      continue;
    }

    const { error } = await supabase.from("rent_reminders_log").insert({
      organization_id: candidate.organization_id,
      tenancy_id: candidate.tenancy_id,
      period_month: candidate.period_month,
      kind: candidate.kind,
      channel: "email",
    });
    results.push({
      tenancy_id: candidate.tenancy_id,
      email: candidate.tenant_email,
      kind: candidate.kind,
      period_month: candidate.period_month,
      status: error ? "sent_unlogged" : "sent",
      error: error?.message,
    });
  }

  return {
    today,
    timezone: "Asia/Kolkata",
    dry_run: dryRun,
    considered: candidates.length,
    results,
  };
}

function firstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] ?? trimmed;
}
