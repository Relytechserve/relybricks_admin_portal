import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { emptyInspectionData, markRoomAllOk } from "./inspection-schema";
import { buildClientReportPdf, clientReportPlainText, type ClientReportPayload } from "./client-report-pdf";
import { isJpeg, prepareReportPhoto } from "./report-photo";

const INTERNAL_NOTE = "STAFF_ONLY_INTERNAL_NOTE_DO_NOT_LEAK";
const OVERRIDE_REASON = "STAFF_ONLY_OVERRIDE_REASON_DO_NOT_LEAK";

function sampleImage(format: "image/jpeg" | "image/png" | "image/webp", color: string): Buffer {
  const canvas = createCanvas(320, 220);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 320, 220);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(24, 24, 120, 80);
  if (format === "image/png") return canvas.toBuffer("image/png");
  if (format === "image/webp") return canvas.toBuffer("image/webp", 0.8);
  return canvas.toBuffer("image/jpeg", 0.8);
}

function inspectionPayload(photos: ClientReportPayload["photos"] = []): ClientReportPayload {
  const inspection = emptyInspectionData();
  inspection.pre_visit.access_confirmed = true;
  inspection.pre_visit.camera_ready = true;
  inspection.pre_visit.previous_issues_reviewed = true;
  inspection.pre_visit.note = "Keys collected from office.";
  inspection.rooms.kitchen = markRoomAllOk(inspection.rooms.kitchen);
  inspection.rooms.kitchen.items[0] = {
    ...inspection.rooms.kitchen.items[0],
    outcome: "issue",
    note: "Tap is dripping",
  };
  inspection.rooms.living_room = markRoomAllOk(inspection.rooms.living_room);
  inspection.bedrooms[0] = markRoomAllOk(inspection.bedrooms[0]);
  inspection.bathrooms[0] = markRoomAllOk(inspection.bathrooms[0]);
  inspection.mould = {
    present: true,
    location: "Bathroom 1 ceiling",
    severity: "minor",
    likely_source: "Exhaust not used",
    note: "Small damp patch",
  };
  inspection.meters[0] = { kind: "electricity", meter_no: "E-19", reading: "4521" };
  inspection.cleanliness[0] = { area: "Living room", rating: "good", remarks: "Swept" };
  inspection.appliances = [
    { item: "Fridge", location: "Kitchen", brand_model: "LG 260L", condition: "Good", working: true, remarks: "Cooling well" },
  ];
  inspection.furniture = [{ item: "Sofa", location: "Living room", condition: "Good", remarks: "No tears" }];
  inspection.tenant_discussion = { issues: ["Plumbing"], comments: "Kitchen tap drips overnight." };
  inspection.issue_register = [
    { issue: "Leaking tap", location: "Kitchen", priority: "p2", action: "Call plumber", vendor: "AquaFix", status: "open" },
  ];
  inspection.final.overall_condition = "good";
  inspection.final.property_action_status = "routine_maintenance";
  inspection.final.follow_up_required = true;
  inspection.final.follow_up_date = "2026-12-30";
  inspection.final.estimated_urgency = "within_7d";
  inspection.final.issues_identified = "Kitchen tap leak";
  inspection.final.recommended_actions = "Replace kitchen tap washer";
  return {
    title: "Property Inspection Report",
    propertyAddress: "12 MG Road, Bengaluru",
    propertyMeta: "Indiranagar · Bengaluru",
    propertyBhk: "2 BHK",
    propertySqft: "1100 sqft",
    propertyFurnishing: "Semi-furnished",
    ownerName: "Asha Rao",
    tenantName: "Kiran Shah",
    inspectionType: "Quarterly visit",
    completedAtIst: "22 Dec 2026, 18:30",
    timeInIst: "22 Dec 2026, 17:10",
    timeOutIst: "22 Dec 2026, 18:30",
    inspectedBy: "Priya PM",
    overallCondition: "good",
    propertyStatus: "routine_maintenance",
    ownerSummary: "Kitchen tap needs a washer. Rest of the flat is in good condition.",
    recommendedActions: inspection.final.recommended_actions,
    followUpDate: inspection.final.follow_up_date,
    signOffDateIst: "22 Dec 2026, 18:30",
    inspection,
    checklist: [],
    photos,
    generatedAtIst: "22 Dec 2026, 21:00",
  };
}

function checklistPayload(): ClientReportPayload {
  return {
    title: "Maintenance Report",
    propertyAddress: "12 MG Road, Bengaluru",
    propertyMeta: "Indiranagar · Bengaluru",
    ownerName: "Asha Rao",
    tenantName: null,
    completedAtIst: "22 Dec 2026, 18:30",
    inspectedBy: "Priya PM",
    overallCondition: null,
    propertyStatus: null,
    ownerSummary: "Replaced the balcony light.",
    recommendedActions: null,
    followUpDate: null,
    inspection: null,
    checklist: [
      { item: "Confirm access", status: "pass", notes: "Keys collected" },
      { item: "Repair notes", status: "pass", notes: "Balcony light replaced" },
    ],
    photos: [],
    generatedAtIst: "22 Dec 2026, 21:00",
  };
}

function pdfText(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const hexText = Array.from(raw.matchAll(/<([0-9A-Fa-f]+)>/g))
    .map((match) => Buffer.from(match[1], "hex").toString("latin1"))
    .join("");
  const literalChunks = Array.from(raw.matchAll(/\((?:\\.|[^\\)])*\)/g)).map((match) =>
    match[0].slice(1, -1).replace(/\\([nrt\\()])/g, "$1"),
  );
  return [raw, hexText, ...literalChunks].join("\n");
}

function imageCount(buffer: Buffer): number {
  return (buffer.toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;
}

test("inspection client report mirrors form details and omits internal staff fields", async () => {
  const payload = {
    ...inspectionPayload(),
    internal_notes: INTERNAL_NOTE,
    last_override_reason: OVERRIDE_REASON,
  } as ClientReportPayload;
  const pdf = await buildClientReportPdf(payload);
  assert.equal(pdf.subarray(0, 5).toString("utf8"), "%PDF-");
  assert.ok(pdf.length > 500);
  const text = `${pdfText(pdf)}\n${clientReportPlainText(payload)}`;
  assert.equal(text.includes(INTERNAL_NOTE), false);
  assert.equal(text.includes(OVERRIDE_REASON), false);
  assert.equal(text.includes("internal_notes"), false);
  assert.equal(text.includes("last_override_reason"), false);
  const visible = pdfText(pdf);
  assert.match(visible, /Property Inspection Report/);
  assert.match(visible, /Kitchen tap needs a washer/);
  assert.match(visible, /Pre-visit review/);
  assert.match(visible, /Tap is dripping/);
  assert.match(visible, /Meter readings/);
  assert.match(visible, /Cleanliness ratings/);
  assert.match(visible, /Leaking tap/);
  assert.match(visible, /P2/);
  assert.match(visible, /Bathroom 1 ceiling/);
});

test("standard checklist client report is a non-empty PDF with no photos", async () => {
  const payload = {
    ...checklistPayload(),
    internal_notes: INTERNAL_NOTE,
    last_override_reason: OVERRIDE_REASON,
  } as ClientReportPayload;
  const pdf = await buildClientReportPdf(payload);
  assert.equal(pdf.subarray(0, 5).toString("utf8"), "%PDF-");
  assert.ok(pdf.length > 400);
  const text = pdfText(pdf);
  assert.match(text, /Maintenance Report/);
  assert.match(text, /Confirm access/);
  assert.match(text, /No visit photographs were attached/);
  assert.equal(text.includes(INTERNAL_NOTE), false);
  assert.equal(text.includes("last_override_reason"), false);
});

test("JPEG PNG and WebP visit photos embed in the client report", async () => {
  const jpeg = sampleImage("image/jpeg", "#0f766e");
  const png = sampleImage("image/png", "#1d4ed8");
  const webp = sampleImage("image/webp", "#b45309");
  const converted = await prepareReportPhoto(webp);
  assert.ok(converted);
  assert.equal(isJpeg(converted), true);

  const pdf = await buildClientReportPdf(
    inspectionPayload([
      { buffer: jpeg, sectionTag: "Kitchen", caption: "Sink and tap" },
      { buffer: png, sectionTag: "Meter", caption: "Electricity meter" },
      { buffer: webp, sectionTag: "Bathroom 1", caption: "Ceiling patch" },
    ]),
  );
  assert.equal(pdf.subarray(0, 5).toString("utf8"), "%PDF-");
  assert.ok(imageCount(pdf) >= 3);
  const text = pdfText(pdf);
  assert.match(text, /Visit photographs/);
  assert.match(text, /Kitchen/);
  assert.match(text, /Meter/);
  assert.match(text, /Bathroom 1/);
  assert.equal(text.includes("No visit photographs were attached"), false);
});
