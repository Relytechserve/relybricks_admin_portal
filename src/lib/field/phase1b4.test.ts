import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyInspectionData,
  inspectionProgress,
  isInspectionTaskType,
  markRoomAllOk,
  normalizeInspectionData,
  sectionStatusLabel,
} from "./inspection-schema";
import { PHOTO_BATCH_CAP, validatePhotoBatch } from "./photo-batch";
import { canReadTenantContact, canWriteTenantContact, propertyNeedsTenantHint } from "./tenants";

test("inspection schema starts with 26 sections and empty progress", () => {
  const data = emptyInspectionData();
  const progress = inspectionProgress(data);
  assert.equal(progress.total, 26);
  assert.equal(progress.done, 0);
  assert.equal(isInspectionTaskType("inspection_quarterly"), true);
  assert.equal(isInspectionTaskType("maintenance"), false);
});

test("1-tap All OK marks a room complete and progress advances", () => {
  const data = emptyInspectionData();
  data.rooms.kitchen = markRoomAllOk(data.rooms.kitchen);
  assert.equal(sectionStatusLabel(data.rooms.kitchen), "All OK");
  const progress = inspectionProgress(data);
  assert.equal(progress.done, 1);
});

test("normalizeInspectionData keeps saved bedroom rows and seeds appliances", () => {
  const normalized = normalizeInspectionData(
    { bedrooms: [{ key: "bedroom_1", label: "Bedroom 1", status: "all_ok", items: [] }] },
    [{ name: "Fridge", qty: 1, notes: "LG" }],
  );
  assert.equal(normalized.bedrooms.length, 1);
  assert.equal(normalized.appliances[0]?.item, "Fridge");
});

test("photo batch cap rejects more than 20 files", () => {
  assert.equal(validatePhotoBatch(0).ok, false);
  assert.equal(validatePhotoBatch(PHOTO_BATCH_CAP).ok, true);
  const over = validatePhotoBatch(PHOTO_BATCH_CAP + 1);
  assert.equal(over.ok, false);
  if (!over.ok) assert.match(over.error, /20/);
});

test("tenant contact writes are ops-only and PMs can read assigned properties", () => {
  assert.equal(canWriteTenantContact({ isOps: true }), true);
  assert.equal(canWriteTenantContact({ isOps: false }), false);
  assert.equal(canReadTenantContact({ isOps: false, isFieldPm: true, assignedOrTaskProperty: true }), true);
  assert.equal(canReadTenantContact({ isOps: false, isFieldPm: true, assignedOrTaskProperty: false }), false);
  assert.equal(propertyNeedsTenantHint({ property_status: "Occupied", ops_mode: "rented" }), true);
  assert.equal(propertyNeedsTenantHint({ property_status: "Vacant", ops_mode: "care_only_vacant" }), false);
});
