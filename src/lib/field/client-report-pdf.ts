import { readFileSync } from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import {
  deriveRoomStatus,
  type InspectionData,
  type RoomSection,
} from "@/lib/field/inspection-schema";
import { prepareReportPhoto } from "@/lib/field/report-photo";

export type ClientReportPhoto = {
  buffer: Buffer;
  caption: string;
  sectionTag?: string;
};

export type ClientReportChecklistRow = {
  item: string;
  status: string;
  notes: string;
};

export type ClientReportPayload = {
  title: string;
  propertyAddress: string;
  propertyMeta: string;
  propertyBhk?: string | null;
  propertySqft?: string | null;
  propertyFurnishing?: string | null;
  ownerName: string;
  tenantName: string | null;
  inspectionType?: string | null;
  completedAtIst: string;
  timeInIst?: string | null;
  timeOutIst?: string | null;
  inspectedBy: string;
  overallCondition: string | null;
  propertyStatus: string | null;
  ownerSummary: string | null;
  recommendedActions: string | null;
  followUpDate: string | null;
  signOffDateIst?: string | null;
  inspection: InspectionData | null;
  checklist: ClientReportChecklistRow[];
  photos: ClientReportPhoto[];
  generatedAtIst: string;
};

const NAVY = "#0f172a";
const AMBER = "#e18f0a";
const SLATE = "#64748b";
const HEADER_BG = "#f8fafc";
const BORDER = "#cbd5e1";
const PAGE_LEFT = 36;
const PAGE_WIDTH = 523;
const PAGE_BOTTOM = 742;
const PHOTO_CAP = 40;
const PHOTO_W = 240;
const PHOTO_H = 165;

type TableColumn = { header: string; width: number };

function logoPath(): string | null {
  try {
    const file = path.join(process.cwd(), "public", "logo.png");
    readFileSync(file);
    return file;
  } catch {
    return null;
  }
}

function labelize(value: string | null | undefined): string {
  if (!value) return "—";
  return value.replaceAll("_", " ");
}

function roomStatusLabel(section: RoomSection): string {
  if (section.items.some((item) => item.outcome === "issue")) return "Issues Found";
  const status = deriveRoomStatus(section);
  if (status === "all_ok") return "All OK";
  if (status === "na") return "N/A";
  if (status === "issues") return "Issues Found";
  return "Not checked";
}

function outcomeLabel(outcome: string): string {
  if (outcome === "ok") return "OK";
  if (outcome === "issue") return "Issue";
  if (outcome === "na") return "N/A";
  return "Pending";
}

function ensureSpace(doc: PDFKit.PDFDocument, height: number) {
  if (doc.y + height > PAGE_BOTTOM) doc.addPage();
}

function sectionTitle(doc: PDFKit.PDFDocument, title: string) {
  ensureSpace(doc, 30);
  doc.moveDown(0.45);
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(11).text(title, PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
  doc.moveTo(PAGE_LEFT, doc.y + 2).lineTo(PAGE_LEFT + PAGE_WIDTH, doc.y + 2).strokeColor(AMBER).lineWidth(1.4).stroke();
  doc.moveDown(0.4);
  doc.font("Helvetica").fillColor("#111");
}

function drawPageChrome(doc: PDFKit.PDFDocument, firstPage: boolean) {
  if (firstPage) {
    doc.rect(0, 0, 595, 74).fill(NAVY);
    const logo = logoPath();
    if (logo) {
      try {
        doc.roundedRect(28, 13, 54, 48, 4).fill("#ffffff");
        doc.image(logo, 33, 17, { height: 40 });
      } catch {
        // Keep the report usable if the logo cannot be decoded.
      }
    }
    doc.fillColor("#fff").font("Helvetica-Bold").fontSize(11).text("Relybricks Property Management", 100, 24, {
      width: 455,
      align: "right",
    });
    doc.font("Helvetica").fontSize(9).fillColor(AMBER).text("Client report", 100, 42, { width: 455, align: "right" });
    doc.fillColor("#111").font("Helvetica");
    doc.y = 90;
    return;
  }
  doc.rect(0, 0, 595, 28).fill(NAVY);
  doc.fillColor("#fff").font("Helvetica").fontSize(9).text("Relybricks Property Management", PAGE_LEFT, 9, { width: PAGE_WIDTH });
  doc.fillColor("#111");
  doc.y = 42;
}

function drawFooter(doc: PDFKit.PDFDocument, generatedAtIst: string) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    const previousBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor(SLATE).text(
      `Relybricks Property Management · relybricks.com · Generated ${generatedAtIst}`,
      PAGE_LEFT,
      812,
      { width: PAGE_WIDTH, align: "center", lineBreak: false },
    );
    doc.page.margins.bottom = previousBottom;
  }
}

function cellHeight(doc: PDFKit.PDFDocument, text: string, width: number, fontSize: number, bold = false): number {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(fontSize);
  return Math.max(16, doc.heightOfString(text || "—", { width: width - 8 }) + 8);
}

function drawTable(doc: PDFKit.PDFDocument, columns: TableColumn[], rows: string[][]) {
  const drawHeader = () => {
    const height = 18;
    ensureSpace(doc, height + 8);
    let x = PAGE_LEFT;
    const y = doc.y;
    doc.rect(PAGE_LEFT, y, PAGE_WIDTH, height).fill(HEADER_BG);
    doc.strokeColor(BORDER).lineWidth(0.6).rect(PAGE_LEFT, y, PAGE_WIDTH, height).stroke();
    for (const column of columns) {
      doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(8).text(column.header, x + 4, y + 5, {
        width: column.width - 8,
        lineBreak: false,
      });
      x += column.width;
    }
    doc.y = y + height;
  };

  drawHeader();
  for (const row of rows) {
    const heights = row.map((value, index) => cellHeight(doc, value || "—", columns[index].width, 8));
    const rowHeight = Math.max(...heights, 18);
    if (doc.y + rowHeight > PAGE_BOTTOM) {
      doc.addPage();
      drawHeader();
    }
    const rowTop = doc.y;
    const y = rowTop;
    let x = PAGE_LEFT;
    doc.strokeColor(BORDER).lineWidth(0.5).rect(PAGE_LEFT, y, PAGE_WIDTH, rowHeight).stroke();
    row.forEach((value, index) => {
      doc.fillColor("#111").font("Helvetica").fontSize(8).text(value || "—", x + 4, y + 4, {
        width: columns[index].width - 8,
        height: rowHeight - 6,
      });
      x += columns[index].width;
    });
    doc.y = y + rowHeight;
  }
  doc.moveDown(0.25);
  doc.font("Helvetica").fillColor("#111");
}

function drawMetaGrid(doc: PDFKit.PDFDocument, pairs: Array<[string, string]>) {
  const colW = PAGE_WIDTH / 2;
  for (let i = 0; i < pairs.length; i += 2) {
    const left = pairs[i];
    const right = pairs[i + 1];
    const leftH = cellHeight(doc, left[1], colW, 9, true) + 12;
    const rightH = right ? cellHeight(doc, right[1], colW, 9, true) + 12 : 0;
    const rowH = Math.max(leftH, rightH, 32);
    ensureSpace(doc, rowH);
    const y = doc.y;
    doc.rect(PAGE_LEFT, y, PAGE_WIDTH, rowH).strokeColor(BORDER).lineWidth(0.6).stroke();
    doc.moveTo(PAGE_LEFT + colW, y).lineTo(PAGE_LEFT + colW, y + rowH).stroke();
    const drawCell = (pair: [string, string], x: number) => {
      doc.font("Helvetica").fontSize(7).fillColor(SLATE).text(pair[0], x + 6, y + 4, { width: colW - 12 });
      doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY).text(pair[1] || "—", x + 6, y + 14, { width: colW - 12 });
    };
    drawCell(left, PAGE_LEFT);
    if (right) drawCell(right, PAGE_LEFT + colW);
    doc.y = y + rowH;
  }
  doc.moveDown(0.3);
  doc.font("Helvetica").fillColor("#111");
}

function drawBadge(doc: PDFKit.PDFDocument, label: string, value: string, x: number, y: number) {
  doc.roundedRect(x, y, 160, 28, 4).fill("#fff7ed");
  doc.font("Helvetica").fontSize(7).fillColor(SLATE).text(label, x + 8, y + 4, { width: 144 });
  doc.font("Helvetica-Bold").fontSize(9).fillColor(NAVY).text(value, x + 8, y + 14, { width: 144 });
}

function writeRoomSection(doc: PDFKit.PDFDocument, section: RoomSection, extraNote?: string) {
  sectionTitle(doc, `${section.label} · ${roomStatusLabel(section)}`);
  const rows = section.items.map((item) => [item.label, outcomeLabel(item.outcome), item.note || "—"]);
  if (section.keys_available != null || section.keys_count != null) {
    rows.push([
      "Keys available",
      section.keys_available == null ? "—" : section.keys_available ? "Yes" : "No",
      section.keys_count != null ? `Count: ${section.keys_count}` : "—",
    ]);
  }
  if (extraNote) rows.push(["Section note", "—", extraNote]);
  drawTable(doc, [
    { header: "Item", width: 210 },
    { header: "Outcome", width: 80 },
    { header: "Notes", width: 233 },
  ], rows);
}

function drawCallout(doc: PDFKit.PDFDocument, title: string, body: string) {
  const height = Math.max(46, cellHeight(doc, body, PAGE_WIDTH - 16, 9) + 24);
  ensureSpace(doc, height + 6);
  const y = doc.y;
  doc.roundedRect(PAGE_LEFT, y, PAGE_WIDTH, height, 4).fill("#fef2f2");
  doc.roundedRect(PAGE_LEFT, y, PAGE_WIDTH, height, 4).strokeColor("#dc2626").lineWidth(1.2).stroke();
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#991b1b").text(title, PAGE_LEFT + 10, y + 8, { width: PAGE_WIDTH - 20 });
  doc.font("Helvetica").fontSize(9).fillColor("#7f1d1d").text(body, PAGE_LEFT + 10, y + 22, { width: PAGE_WIDTH - 20 });
  doc.y = y + height + 8;
  doc.fillColor("#111");
}

async function preparePhotos(photos: ClientReportPhoto[]): Promise<ClientReportPhoto[]> {
  const prepared: ClientReportPhoto[] = [];
  for (const photo of photos.slice(0, PHOTO_CAP)) {
    const buffer = await prepareReportPhoto(photo.buffer);
    if (!buffer) continue;
    prepared.push({ ...photo, buffer });
  }
  return prepared;
}

function drawPhotos(doc: PDFKit.PDFDocument, photos: ClientReportPhoto[]) {
  ensureSpace(doc, 30 + PHOTO_H + 36);
  sectionTitle(doc, "Visit photographs");
  if (photos.length === 0) {
    doc.font("Helvetica").fontSize(10).fillColor(SLATE).text("No visit photographs were attached.");
    doc.fillColor("#111");
    return;
  }

  const gap = 15;
  const captionH = 28;
  const cellH = PHOTO_H + captionH;
  let col = 0;
  let rowTop = doc.y;

  for (const photo of photos) {
    if (col === 0) {
      ensureSpace(doc, cellH + 8);
      rowTop = doc.y;
    }
    const x = PAGE_LEFT + col * (PHOTO_W + gap);
    doc.rect(x, rowTop, PHOTO_W, PHOTO_H).strokeColor(BORDER).lineWidth(0.8).stroke();
    try {
      doc.image(photo.buffer, x + 4, rowTop + 4, {
        fit: [PHOTO_W - 8, PHOTO_H - 8],
        align: "center",
        valign: "center",
      });
    } catch {
      doc.font("Helvetica").fontSize(9).fillColor(SLATE).text("Photo unavailable", x, rowTop + 74, {
        width: PHOTO_W,
        align: "center",
      });
    }
    const tag = photo.sectionTag || photo.caption || "Photo";
    doc.font("Helvetica-Bold").fontSize(8).fillColor(NAVY).text(tag, x, rowTop + PHOTO_H + 4, {
      width: PHOTO_W,
      align: "center",
    });
    if (photo.caption && photo.caption !== tag) {
      doc.font("Helvetica").fontSize(7).fillColor(SLATE).text(photo.caption, x, rowTop + PHOTO_H + 15, {
        width: PHOTO_W,
        align: "center",
      });
    }
    col += 1;
    if (col === 2) {
      col = 0;
      doc.y = rowTop + cellH + 8;
    }
  }
  if (col === 1) doc.y = rowTop + cellH + 8;
  doc.fillColor("#111").font("Helvetica");
}

export function clientReportPlainText(payload: ClientReportPayload): string {
  const lines = [
    payload.title,
    payload.propertyAddress,
    payload.propertyMeta,
    payload.ownerName,
    payload.tenantName ?? "",
    payload.completedAtIst,
    payload.inspectedBy,
    payload.overallCondition ?? "",
    payload.propertyStatus ?? "",
    payload.ownerSummary ?? "",
    payload.recommendedActions ?? "",
    payload.followUpDate ?? "",
    ...payload.checklist.flatMap((row) => [row.item, row.status, row.notes]),
    ...payload.photos.flatMap((photo) => [photo.sectionTag ?? "", photo.caption]),
  ];
  if (payload.inspection) {
    const inspection = payload.inspection;
    lines.push(
      inspection.pre_visit.note,
      inspection.mould.location,
      inspection.mould.note,
      inspection.tenant_discussion.comments,
      inspection.final.issues_identified,
      inspection.final.recommended_actions,
    );
    for (const room of [...Object.values(inspection.rooms), ...inspection.bedrooms, ...inspection.bathrooms]) {
      lines.push(room.label, roomStatusLabel(room));
      for (const item of room.items) lines.push(item.label, item.note, outcomeLabel(item.outcome));
    }
    for (const row of inspection.issue_register) {
      lines.push(row.issue, row.location, row.priority, row.action, row.vendor, row.status);
    }
  }
  return lines.filter(Boolean).join("\n");
}

export async function buildClientReportPdf(payload: ClientReportPayload): Promise<Buffer> {
  const photos = await preparePhotos(payload.photos);
  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36, bufferPages: true, compress: false });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    let pageCount = 0;
    doc.on("pageAdded", () => {
      pageCount += 1;
      if (pageCount > 1) drawPageChrome(doc, false);
    });

    drawPageChrome(doc, true);
    doc.font("Helvetica-Bold").fontSize(16).fillColor(NAVY).text(payload.title, PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
    doc.moveTo(PAGE_LEFT, doc.y + 4).lineTo(PAGE_LEFT + PAGE_WIDTH, doc.y + 4).strokeColor(AMBER).lineWidth(2).stroke();
    doc.moveDown(0.7);

    sectionTitle(doc, "Property details");
    drawMetaGrid(doc, [
      ["Property address", payload.propertyAddress],
      ["BHK / Sqft / Furnishing", [payload.propertyBhk, payload.propertySqft, payload.propertyFurnishing].filter(Boolean).join(" · ") || payload.propertyMeta || "—"],
      ["Owner", payload.ownerName],
      ["Tenant / Occupant", payload.tenantName || "—"],
      ["Inspection type", payload.inspectionType || payload.title],
      ["Date", payload.completedAtIst],
      ["Time in", payload.timeInIst || "—"],
      ["Time out", payload.timeOutIst || payload.completedAtIst],
      ["Inspected by", payload.inspectedBy],
      ["Area / city", payload.propertyMeta || "—"],
    ]);

    ensureSpace(doc, 36);
    const badgeY = doc.y;
    drawBadge(doc, "Overall condition", labelize(payload.overallCondition), PAGE_LEFT, badgeY);
    drawBadge(doc, "Property status", labelize(payload.propertyStatus), PAGE_LEFT + 176, badgeY);
    doc.y = badgeY + 36;

    if (payload.inspection) {
      const inspection = payload.inspection;
      sectionTitle(doc, "Pre-visit review");
      drawTable(doc, [
        { header: "Item", width: 260 },
        { header: "Status", width: 263 },
      ], [
        ["Access confirmed", inspection.pre_visit.access_confirmed ? "Yes" : "No"],
        ["Camera ready", inspection.pre_visit.camera_ready ? "Yes" : "No"],
        ["Previous issues reviewed", inspection.pre_visit.previous_issues_reviewed ? "Yes" : "No"],
        ["Notes", inspection.pre_visit.note || "—"],
      ]);

      const roomOrder = [
        "exterior",
        "common_areas",
        "entrance",
        "living_room",
        "kitchen",
        "balcony",
        "utility",
        "electrical",
        "plumbing",
        "air_conditioning",
        "pest",
        "structural",
        "security",
      ];
      for (const key of roomOrder) {
        const room = inspection.rooms[key];
        if (!room) continue;
        const extra =
          key === "electrical" ? inspection.electrical_note : key === "structural" ? inspection.structural_note : undefined;
        writeRoomSection(doc, room, extra);
      }
      for (const bedroom of inspection.bedrooms) writeRoomSection(doc, bedroom);
      for (const bathroom of inspection.bathrooms) writeRoomSection(doc, bathroom);

      sectionTitle(doc, "Mould / damp / water damage");
      drawTable(doc, [
        { header: "Present", width: 80 },
        { header: "Location", width: 120 },
        { header: "Severity", width: 90 },
        { header: "Likely source", width: 110 },
        { header: "Details", width: 123 },
      ], [[
        inspection.mould.present == null ? "—" : inspection.mould.present ? "Yes" : "No",
        inspection.mould.location || "—",
        inspection.mould.severity ? labelize(inspection.mould.severity) : "—",
        inspection.mould.likely_source || "—",
        inspection.mould.note || "—",
      ]]);

      if (inspection.immediate_escalation || inspection.escalation_flags.length > 0) {
        drawCallout(
          doc,
          "Immediate escalation",
          inspection.escalation_flags.join(", ") || "Immediate escalation was flagged on this visit.",
        );
      }

      sectionTitle(doc, "Appliance inventory");
      const appliances = inspection.appliances.filter((row) => row.item.trim() || row.location || row.remarks);
      drawTable(doc, [
        { header: "Item", width: 95 },
        { header: "Location", width: 80 },
        { header: "Brand/Model", width: 90 },
        { header: "Condition", width: 75 },
        { header: "Working", width: 70 },
        { header: "Remarks", width: 113 },
      ], appliances.length > 0
        ? appliances.map((row) => [
            row.item || "—",
            row.location || "—",
            row.brand_model || "—",
            row.condition || "—",
            row.working == null ? "—" : row.working ? "Yes" : "No",
            row.remarks || "—",
          ])
        : [["—", "—", "—", "—", "—", "No appliances recorded"]]);

      sectionTitle(doc, "Furniture inventory");
      const furniture = inspection.furniture.filter((row) => row.item.trim() || row.remarks);
      drawTable(doc, [
        { header: "Item", width: 140 },
        { header: "Location", width: 120 },
        { header: "Condition", width: 110 },
        { header: "Remarks", width: 153 },
      ], furniture.length > 0
        ? furniture.map((row) => [row.item || "—", row.location || "—", row.condition || "—", row.remarks || "—"])
        : [["—", "—", "—", "No furniture recorded"]]);

      sectionTitle(doc, "Meter readings");
      drawTable(doc, [
        { header: "Meter", width: 160 },
        { header: "Meter No.", width: 180 },
        { header: "Reading", width: 183 },
      ], inspection.meters.map((row) => [
        row.kind.charAt(0).toUpperCase() + row.kind.slice(1),
        row.meter_no || "—",
        row.reading || "—",
      ]));

      sectionTitle(doc, "Cleanliness ratings");
      drawTable(doc, [
        { header: "Area", width: 180 },
        { header: "Rating", width: 120 },
        { header: "Remarks", width: 223 },
      ], inspection.cleanliness.map((row) => [
        row.area,
        row.rating ? row.rating.charAt(0).toUpperCase() + row.rating.slice(1) : "—",
        row.remarks || "—",
      ]));

      sectionTitle(doc, "Tenant / occupant discussion");
      drawTable(doc, [
        { header: "Reported issues", width: 250 },
        { header: "Tenant comments", width: 273 },
      ], [[
        inspection.tenant_discussion.issues.join(", ") || "None recorded",
        inspection.tenant_discussion.comments || "—",
      ]]);

      sectionTitle(doc, "Maintenance / issue register");
      const issues = inspection.issue_register.filter((row) => row.issue.trim());
      drawTable(doc, [
        { header: "Issue", width: 110 },
        { header: "Location", width: 80 },
        { header: "Priority", width: 60 },
        { header: "Action", width: 110 },
        { header: "Vendor", width: 80 },
        { header: "Status", width: 83 },
      ], issues.length > 0
        ? issues.map((row) => [
            row.issue,
            row.location || "—",
            row.priority.toUpperCase(),
            row.action || "—",
            row.vendor || "—",
            row.status,
          ])
        : [["—", "—", "—", "—", "—", "No issues recorded"]]);

      sectionTitle(doc, "Final property rating and agent report");
      drawMetaGrid(doc, [
        ["Overall condition", labelize(inspection.final.overall_condition || payload.overallCondition)],
        ["Property status", labelize(inspection.final.property_action_status || payload.propertyStatus)],
        ["Follow-up required", inspection.final.follow_up_required ? "Yes" : "No"],
        ["Follow-up date", inspection.final.follow_up_date || payload.followUpDate || "—"],
        ["Estimated urgency", labelize(inspection.final.estimated_urgency)],
        ["Agent sign-off date", payload.signOffDateIst || payload.completedAtIst],
      ]);
      sectionTitle(doc, "Issues identified");
      doc.font("Helvetica").fontSize(9).text(inspection.final.issues_identified || "None recorded.", PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
      sectionTitle(doc, "Recommended actions");
      doc.font("Helvetica").fontSize(9).text(inspection.final.recommended_actions || payload.recommendedActions || "None recorded.", PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
      sectionTitle(doc, "Owner-visible summary");
      doc.font("Helvetica").fontSize(9).text(payload.ownerSummary?.trim() || "No owner summary was recorded.", PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
    } else {
      sectionTitle(doc, "Checklist");
      drawTable(doc, [
        { header: "Item", width: 210 },
        { header: "Status", width: 90 },
        { header: "Value / Notes", width: 223 },
      ], payload.checklist.length > 0
        ? payload.checklist.map((row) => [row.item, row.status, row.notes || "—"])
        : [["—", "—", "No checklist items recorded"]]);
      sectionTitle(doc, "Owner-visible summary");
      doc.font("Helvetica").fontSize(9).text(payload.ownerSummary?.trim() || "No owner summary was recorded.", PAGE_LEFT, doc.y, { width: PAGE_WIDTH });
    }

    drawPhotos(doc, photos);
    drawFooter(doc, payload.generatedAtIst);
    doc.end();
  });
}
