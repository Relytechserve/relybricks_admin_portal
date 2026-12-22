import assert from "node:assert/strict";
import test from "node:test";
import { addDaysUtc, addMonthsUtc, daysVacant, isOverdue } from "./dates";
import { cadenceForOpsMode } from "./schedules";
import { reuseValueForSource } from "./reuse";

test("adds days and months in UTC", () => {
  assert.equal(addDaysUtc("2026-12-22", 14), "2027-01-05");
  assert.equal(addMonthsUtc("2026-12-22", 3), "2027-03-22");
});

test("computes days vacant", () => {
  assert.equal(daysVacant("2026-12-01", "2026-12-22"), 21);
  assert.equal(daysVacant(null, "2026-12-22"), null);
});

test("marks overdue open tasks", () => {
  assert.equal(isOverdue("2026-12-21T09:00:00.000Z", "open", new Date("2026-12-22T00:00:00.000Z")), true);
  assert.equal(isOverdue("2026-12-21T09:00:00.000Z", "completed", new Date("2026-12-22T00:00:00.000Z")), false);
});

test("cadence follows locked D6 visit rules", () => {
  assert.equal(cadenceForOpsMode("rented", 1), 3);
  assert.equal(cadenceForOpsMode("care_only_vacant", 2), 2);
  assert.equal(cadenceForOpsMode("care_only_vacant", null), 1);
  assert.equal(cadenceForOpsMode("active_letting", 3), null);
});

test("prefills checklist values from property master reuse tags", () => {
  const property = {
    full_address: "12 ECR",
    property_bhk: "3",
    property_sqft: 1800,
    amenities: { gym: true },
    target_rent: 45000,
    owner_preferences: "No pets",
  };
  assert.match(reuseValueForSource("property.identity", property, null) ?? "", /12 ECR/);
  assert.equal(reuseValueForSource("property.target_rent", property, null), "45000");
  assert.equal(reuseValueForSource("property.owner_preferences", property, null), "No pets");
  assert.equal(
    reuseValueForSource("property.keys", property, { holder_type: "pm", holder_name: "Abdul", copies_count: 2 }),
    "pm · Abdul · 2 copies",
  );
});
