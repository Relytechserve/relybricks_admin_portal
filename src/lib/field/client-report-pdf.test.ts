import assert from "node:assert/strict";
import test from "node:test";
import { emptyInspectionData, markRoomAllOk } from "./inspection-schema";
import { buildClientReportPdf, clientReportPlainText, type ClientReportPayload } from "./client-report-pdf";

const INTERNAL_NOTE = "STAFF_ONLY_INTERNAL_NOTE_DO_NOT_LEAK";
const OVERRIDE_REASON = "STAFF_ONLY_OVERRIDE_REASON_DO_NOT_LEAK";

function inspectionPayload(): ClientReportPayload {
  const inspection = emptyInspectionData();
  inspection.rooms.kitchen = markRoomAllOk(inspection.rooms.kitchen);
  inspection.rooms.kitchen.items[0] = {
    ...inspection.rooms.kitchen.items[0],
    outcome: "issue",
    note: "Tap is dripping",
  };
  inspection.meters[0] = { kind: "electricity", meter_no: "E-19", reading: "4521" };
  inspection.cleanliness[0] = { area: "Living room", rating: "good", remarks: "Swept" };
  inspection.issue_register = [
    { issue: "Leaking tap", location: "Kitchen", priority: "p2", action: "Call plumber", vendor: "", status: "open" },
  ];
  inspection.final.recommended_actions = "Replace kitchen tap washer";
  inspection.final.follow_up_required = true;
  inspection.final.follow_up_date = "2026-12-30";
  return {
    title: "Property Inspection Report",
    propertyAddress: "12 MG Road, Bengaluru",
    propertyMeta: "2 BHK · Indiranagar · Bengaluru",
    ownerName: "Asha Rao",
    tenantName: "Kiran Shah",
    completedAtIst: "22 Dec 2026, 18:30",
    inspectedBy: "Priya PM",
    overallCondition: "good",
    propertyStatus: "routine_maintenance",
    ownerSummary: "Kitchen tap needs a washer. Rest of the flat is in good condition.",
    recommendedActions: inspection.final.recommended_actions,
    followUpDate: inspection.final.follow_up_date,
    inspection,
    checklist: [],
    photos: [],
    generatedAtIst: "22 Dec 2026, 21:00",
  };
}

function checklistPayload(): ClientReportPayload {
  return {
    title: "Maintenance Report",
    propertyAddress: "12 MG Road, Bengaluru",
    propertyMeta: "2 BHK · Indiranagar · Bengaluru",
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

test("inspection client report is a non-empty PDF and omits internal staff fields", async () => {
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
  assert.match(pdfText(pdf), /Property Inspection Report/);
  assert.match(pdfText(pdf), /Kitchen tap needs a washer/);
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

