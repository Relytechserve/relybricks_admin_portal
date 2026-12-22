import assert from "node:assert/strict";
import test from "node:test";
import {
  BRAND_LOGO_URL,
  DEFAULT_FROM,
  DEFAULT_REPLY_TO,
  DEFAULT_SECURITY_NOTE,
  brandedEmailHtml,
  brandedEmailText,
  htmlToPlainText,
  resendFromAddress,
} from "./resend";
import { tenantInviteDetails } from "./tenants/invite";

test("defaults tenant emails to the Relybricks Property Management sender", () => {
  const previous = process.env.RESEND_FROM;
  delete process.env.RESEND_FROM;
  assert.equal(DEFAULT_FROM, "Relybricks Property Management <info@relybricks.com>");
  assert.equal(DEFAULT_REPLY_TO, "info@relybricks.com");
  assert.equal(resendFromAddress(), DEFAULT_FROM);
  process.env.RESEND_FROM = "Custom Desk <hello@relybricks.com>";
  assert.equal(resendFromAddress(), "Custom Desk <hello@relybricks.com>");
  if (previous === undefined) delete process.env.RESEND_FROM;
  else process.env.RESEND_FROM = previous;
});

test("renders a branded invite email with logo, details, and support footer", () => {
  const html = brandedEmailHtml({
    title: "Tenant portal invite",
    greeting: "Hi Priya,",
    body: "Relybricks Property Management has invited you to the tenant portal.",
    ctaLabel: "Open tenant portal",
    ctaUrl: "https://relybricks.com/tenant/auth/callback?next=/tenant",
    details: [
      { label: "Property", value: "Flat 12B · Adyar" },
      { label: "Monthly rent", value: "₹25,000" },
      { label: "Rent due day", value: "5th of each month" },
    ],
  });

  assert.match(html, new RegExp(BRAND_LOGO_URL.replaceAll(".", "\\.")));
  assert.match(html, /background:#0f172a/);
  assert.match(html, /background:#ffffff;border-radius:12px/);
  assert.match(html, /background:#e18f0a/);
  assert.match(html, /Hi Priya,/);
  assert.match(html, /Flat 12B · Adyar/);
  assert.match(html, /₹25,000/);
  assert.match(html, /5th of each month/);
  assert.match(html, /Relybricks Property Management/);
  assert.match(html, /info@relybricks.com/);
  assert.match(html, /\+91 99520 04948/);
  assert.match(html, new RegExp(DEFAULT_SECURITY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(html, /<script/i);
});

test("escapes untrusted invite content in HTML", () => {
  const html = brandedEmailHtml({
    title: "Tenant portal invite",
    greeting: `Hi <img src=x onerror=alert(1)>,`,
    body: `Lease for "A&B"`,
    ctaLabel: "Open tenant portal",
    ctaUrl: `https://relybricks.com/?q="><script>`,
    details: [{ label: "Property", value: "<b>Home</b>" }],
  });
  assert.match(html, /Hi &lt;img src=x onerror=alert\(1\)&gt;,/);
  assert.match(html, /Lease for &quot;A&amp;B&quot;/);
  assert.match(html, /&lt;b&gt;Home&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test("builds a plain-text invite with the same property context", () => {
  const text = brandedEmailText({
    title: "Tenant portal invite",
    greeting: "Hi Priya,",
    body: "Relybricks Property Management has invited you to the tenant portal.",
    ctaLabel: "Open tenant portal",
    ctaUrl: "https://relybricks.com/tenant",
    details: [{ label: "Property", value: "Flat 12B · Adyar" }],
  });
  assert.match(text, /Relybricks Property Management/);
  assert.match(text, /Hi Priya,/);
  assert.match(text, /Property: Flat 12B · Adyar/);
  assert.match(text, /Open tenant portal: https:\/\/relybricks.com\/tenant/);
  assert.match(text, /info@relybricks.com/);
  assert.equal(htmlToPlainText("<p>Hello<br />world</p>").includes("Hello"), true);
});

test("includes rent and due day on invite details when available", () => {
  assert.deepEqual(
    tenantInviteDetails({
      propertyName: "Flat 12B · Adyar",
      propertyAddress: "Flat 12B, Gandhi Nagar, Adyar, Chennai",
      rentAmount: 25000,
      rentDueDay: 5,
    }),
    [
      { label: "Property", value: "Flat 12B · Adyar" },
      { label: "Address", value: "Flat 12B, Gandhi Nagar, Adyar, Chennai" },
      { label: "Monthly rent", value: "₹25,000" },
      { label: "Rent due day", value: "5th of each month" },
    ],
  );
});
