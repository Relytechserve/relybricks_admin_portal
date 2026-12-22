const DEFAULT_FROM = "Relybricks Team <info@relybricks.com>";

export function resendConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY ?? "").trim());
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
}): Promise<{ ok: true; id: string | null } | { ok: false; error: string; skipped?: boolean }> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) {
    return { ok: false, skipped: true, error: "RESEND_API_KEY is not configured." };
  }

  const from = (process.env.RESEND_FROM ?? DEFAULT_FROM).trim() || DEFAULT_FROM;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!response.ok) {
    return { ok: false, error: payload.message ?? `Resend returned ${response.status}` };
  }
  return { ok: true, id: payload.id ?? null };
}

export function brandedEmailHtml(input: {
  title: string;
  greeting: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  footer?: string;
}): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background:#0f172a;padding:20px 24px;">
                <div style="color:#ffffff;font-size:18px;font-weight:700;">Relybricks</div>
                <div style="color:#e18f0a;font-size:13px;margin-top:4px;">${escapeHtml(input.title)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px;font-size:16px;">${escapeHtml(input.greeting)}</p>
                <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">${input.body}</p>
                <a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;background:#e18f0a;color:#0f172a;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px;">${escapeHtml(input.ctaLabel)}</a>
                <p style="margin:20px 0 0;font-size:12px;color:#64748b;">${escapeHtml(input.footer ?? "If the button does not work, copy this link into your browser:")}<br /><a href="${escapeHtml(input.ctaUrl)}" style="color:#0f172a;">${escapeHtml(input.ctaUrl)}</a></p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
