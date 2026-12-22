export const DEFAULT_FROM = "Relybricks Property Management <info@relybricks.com>";
export const DEFAULT_REPLY_TO = "info@relybricks.com";
export const BRAND_LOGO_URL = "https://relybricks.com/images/logo.png";
export const BRAND_SITE_URL = "https://relybricks.com";
export const BRAND_SUPPORT_EMAIL = "info@relybricks.com";
export const BRAND_SUPPORT_PHONE = "+91 99520 04948";
export const BRAND_SUPPORT_PHONE_TEL = "+919952004948";

export const DEFAULT_SECURITY_NOTE =
  "This one-time sign-in link opens directly on relybricks.com. If you weren't expecting this email, please ignore it or contact us.";

export type EmailDetail = {
  label: string;
  value: string;
};

export type BrandedEmailInput = {
  title: string;
  greeting: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  details?: EmailDetail[];
  footer?: string;
  securityNote?: string;
  preheader?: string;
};

export function resendConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY ?? "").trim());
}

export function resendFromAddress(): string {
  return (process.env.RESEND_FROM ?? DEFAULT_FROM).trim() || DEFAULT_FROM;
}

export function customerSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_CUSTOMER_SITE_URL ?? "https://relybricks.com").replace(/\/$/, "");
}

export function tenantPortalCallbackUrl(): string {
  return `${customerSiteUrl()}/tenant/auth/callback?next=/tenant`;
}

export function tenantRentUrl(): string {
  return `${customerSiteUrl()}/tenant/rent`;
}

export async function sendResendEmail(input: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<{ ok: true; id: string | null } | { ok: false; error: string; skipped?: boolean }> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) {
    return { ok: false, skipped: true, error: "RESEND_API_KEY is not configured." };
  }

  const from = resendFromAddress();
  const text = (input.text ?? htmlToPlainText(input.html)).trim();
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      reply_to: DEFAULT_REPLY_TO,
      subject: input.subject,
      html: input.html,
      text,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!response.ok) {
    return { ok: false, error: payload.message ?? `Resend returned ${response.status}` };
  }
  return { ok: true, id: payload.id ?? null };
}

export function brandedEmailHtml(input: BrandedEmailInput): string {
  const details = (input.details ?? []).filter((row) => row.label.trim() && row.value.trim());
  const securityNote = input.securityNote ?? DEFAULT_SECURITY_NOTE;
  const fallbackLabel = input.footer ?? "If the button does not work, copy this link into your browser:";
  const preheader = input.preheader ?? `${input.title} from Relybricks Property Management`;
  const detailsHtml = details.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                  ${details
                    .map(
                      (row, index) => `<tr>
                    <td style="padding:${index === 0 ? "14px" : "10px"} 16px ${index === details.length - 1 ? "14px" : "10px"};border-top:${index === 0 ? "0" : "1px solid #e2e8f0"};">
                      <div style="font-size:11px;letter-spacing:0.04em;text-transform:uppercase;color:#64748b;font-weight:700;">${escapeHtml(row.label)}</div>
                      <div style="margin-top:4px;font-size:15px;line-height:1.45;color:#0f172a;font-weight:600;">${escapeHtml(row.value)}</div>
                    </td>
                  </tr>`,
                    )
                    .join("")}
                </table>`
    : "";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(input.title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background:#0f172a;padding:22px 24px;">
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="background:#ffffff;border-radius:12px;padding:8px 10px;vertical-align:middle;">
                      <img src="${BRAND_LOGO_URL}" width="52" height="52" alt="Relybricks Property Management" style="display:block;border:0;outline:none;text-decoration:none;width:52px;height:52px;" />
                    </td>
                    <td style="padding-left:14px;vertical-align:middle;">
                      <div style="color:#ffffff;font-size:18px;font-weight:700;line-height:1.2;">Relybricks</div>
                      <div style="color:#cbd5e1;font-size:12px;margin-top:3px;">Property Management</div>
                      <div style="color:#e18f0a;font-size:13px;margin-top:6px;font-weight:700;">${escapeHtml(input.title)}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px 8px;">
                <p style="margin:0 0 12px;font-size:18px;line-height:1.4;font-weight:700;color:#0f172a;">${escapeHtml(input.greeting)}</p>
                <p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:#334155;">${escapeHtml(input.body)}</p>
                ${detailsHtml}
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 8px;">
                  <tr>
                    <td style="background:#e18f0a;border-radius:10px;">
                      <a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;background:#e18f0a;color:#0f172a;text-decoration:none;font-weight:700;font-size:15px;padding:13px 20px;border-radius:10px;">${escapeHtml(input.ctaLabel)}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:18px 0 0;font-size:12px;line-height:1.6;color:#64748b;">${escapeHtml(fallbackLabel)}<br /><a href="${escapeHtml(input.ctaUrl)}" style="color:#0f172a;word-break:break-all;">${escapeHtml(input.ctaUrl)}</a></p>
                <p style="margin:18px 0 0;padding:14px 16px;background:#f8fafc;border-radius:10px;font-size:12px;line-height:1.6;color:#475569;">${escapeHtml(securityNote)}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 24px 24px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #e2e8f0;">
                  <tr>
                    <td style="padding-top:18px;font-size:12px;line-height:1.7;color:#64748b;text-align:center;">
                      <strong style="color:#0f172a;">Relybricks Property Management</strong><br />
                      <a href="${BRAND_SITE_URL}" style="color:#0f172a;text-decoration:none;">${BRAND_SITE_URL}</a>
                      · <a href="mailto:${BRAND_SUPPORT_EMAIL}" style="color:#0f172a;text-decoration:none;">${BRAND_SUPPORT_EMAIL}</a>
                      · <a href="tel:${BRAND_SUPPORT_PHONE_TEL}" style="color:#0f172a;text-decoration:none;">${BRAND_SUPPORT_PHONE}</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function brandedEmailText(input: BrandedEmailInput): string {
  const details = (input.details ?? []).filter((row) => row.label.trim() && row.value.trim());
  const securityNote = input.securityNote ?? DEFAULT_SECURITY_NOTE;
  const fallbackLabel = input.footer ?? "If the button does not work, copy this link into your browser:";
  const lines = [
    "Relybricks Property Management",
    input.title,
    "",
    input.greeting,
    "",
    input.body,
  ];
  if (details.length) {
    lines.push("");
    for (const row of details) {
      lines.push(`${row.label}: ${row.value}`);
    }
  }
  lines.push(
    "",
    `${input.ctaLabel}: ${input.ctaUrl}`,
    "",
    fallbackLabel,
    input.ctaUrl,
    "",
    securityNote,
    "",
    "Relybricks Property Management",
    BRAND_SITE_URL,
    BRAND_SUPPORT_EMAIL,
    BRAND_SUPPORT_PHONE,
  );
  return lines.join("\n");
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|table)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
