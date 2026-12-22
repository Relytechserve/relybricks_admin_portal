import assert from "node:assert/strict";
import test from "node:test";
import {
  addDaysUtc,
  addMonthsUtc,
  daysVacant,
  isOverdue,
  splitMyDayTasks,
  todayIstDate,
} from "./dates";
import { cadenceForOpsMode } from "./schedules";
import { reuseValueForSource } from "./reuse";
import { shouldAdvanceStageOnTaskComplete } from "./checklist";
import { keysAreDirty } from "./keys";

test("adds days and months in UTC", () => {
  assert.equal(addDaysUtc("2026-12-22", 14), "2027-01-05");
  assert.equal(addMonthsUtc("2026-12-22", 3), "2027-03-22");
});

test("computes days vacant", () => {
  assert.equal(daysVacant("2026-12-01", "2026-12-22"), 21);
  assert.equal(daysVacant(null, "2026-12-22"), null);
});

test("marks overdue open tasks using IST day boundary", () => {
  const now = new Date("2026-12-22T10:00:00+05:30");
  assert.equal(todayIstDate(now), "2026-12-22");
  assert.equal(isOverdue("2026-12-21T20:00:00+05:30", "open", now), true);
  assert.equal(isOverdue("2026-12-22T09:00:00+05:30", "open", now), false);
  assert.equal(isOverdue("2026-12-21T20:00:00+05:30", "completed", now), false);
});

test("My Day counts overdue in-progress tasks only as overdue", () => {
  const now = new Date("2026-12-22T10:00:00+05:30");
  const split = splitMyDayTasks(
    [
      {
        id: "overdue-progress",
        status: "in_progress",
        due_at: "2026-12-21T09:00:00+05:30",
        scheduled_at: "2026-12-21T09:00:00+05:30",
      },
      {
        id: "today-open",
        status: "open",
        due_at: "2026-12-22T18:00:00+05:30",
        scheduled_at: "2026-12-22T11:00:00+05:30",
      },
    ],
    now,
  );
  assert.deepEqual(split.overdue.map((task) => task.id), ["overdue-progress"]);
  assert.deepEqual(split.today.map((task) => task.id), ["today-open"]);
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

test("treats empty amenities and appliances as blank reuse values", () => {
  assert.equal(reuseValueForSource("property.amenities", { amenities: {} }, null), null);
  assert.equal(reuseValueForSource("property.appliances", { appliances: [] }, null), null);
  assert.equal(reuseValueForSource("property.target_rent", { rental_value: 28000 }, null), "28000");
});

test("ad-hoc visits do not complete the quarterly stage", () => {
  assert.equal(shouldAdvanceStageOnTaskComplete("inspection_adhoc", "inspection_quarterly"), false);
  assert.equal(shouldAdvanceStageOnTaskComplete("inspection_quarterly", "inspection_quarterly"), true);
});

test("key custody save is gated on dirty fields", () => {
  assert.equal(
    keysAreDirty(
      { holder_type: "pm", holder_name: "Abdul", copies_count: 2 },
      { holder_type: "pm", holder_name: "Abdul", copies_count: 2 },
    ),
    false,
  );
  assert.equal(
    keysAreDirty(
      { holder_type: "pm", holder_name: "Abdul", copies_count: 2 },
      { holder_type: "office", holder_name: "Abdul", copies_count: 2 },
    ),
    true,
  );
  assert.equal(
    keysAreDirty(null, { holder_type: "office", holder_name: "", copies_count: 1 }),
    false,
  );
});
