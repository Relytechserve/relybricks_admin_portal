import assert from "node:assert/strict";
import test from "node:test";
import {
  computeReadOnlyUntil,
  dueDateForPeriod,
  portalStatus,
  reminderKindForDates,
  reminderMatchesForToday,
} from "./lifecycle";
import { tenantPortalCallbackUrl, tenantRentUrl } from "@/lib/resend";

test("computes D10 read-only window from the later of 90 days or deposit settlement", () => {
  assert.equal(computeReadOnlyUntil("2026-12-01", null), "2027-03-01");
  assert.equal(computeReadOnlyUntil("2026-12-01", "2026-12-20T10:00:00+05:30"), "2027-03-01");
  assert.equal(computeReadOnlyUntil("2026-12-01", "2027-04-15"), "2027-04-15");
});

test("matches rent reminders 3 days before, on the due date, and 3 days overdue", () => {
  assert.equal(reminderKindForDates("2026-12-02", "2026-12-05"), "due_soon");
  assert.equal(reminderKindForDates("2026-12-05", "2026-12-05"), "due");
  assert.equal(reminderKindForDates("2026-12-08", "2026-12-05"), "overdue");
  assert.equal(reminderKindForDates("2026-12-06", "2026-12-05"), null);
});

test("handles month-boundary reminder dates", () => {
  assert.deepEqual(reminderMatchesForToday("2026-12-29", 1), [
    { periodMonth: "2027-01-01", dueDate: "2027-01-01", kind: "due_soon" },
  ]);
  assert.deepEqual(reminderMatchesForToday("2026-12-31", 28), [
    { periodMonth: "2026-12-01", dueDate: "2026-12-28", kind: "overdue" },
  ]);
  assert.equal(dueDateForPeriod("2026-02-01", 28), "2026-02-28");
});

test("derives portal status from invite and activation timestamps", () => {
  assert.equal(portalStatus({}), "not_invited");
  assert.equal(portalStatus({ invited_at: "2026-12-22T00:00:00Z" }), "invited");
  assert.equal(portalStatus({ activated_at: "2026-12-23T00:00:00Z" }), "active");
});

test("keeps tenant invite and rent links on the customer site", () => {
  assert.equal(
    tenantPortalCallbackUrl(),
    "https://relybricks.com/tenant/auth/callback?next=/tenant",
  );
  assert.equal(tenantRentUrl(), "https://relybricks.com/tenant/rent");
});
