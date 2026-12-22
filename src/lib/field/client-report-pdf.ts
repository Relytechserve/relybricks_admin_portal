import { readFileSync } from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import {
  deriveRoomStatus,
  sectionStatusLabel,
  type InspectionData,
  type RoomSection,
} from "@/lib/field/inspection-schema";

export type ClientReportPhoto = {
  buffer: Buffer;
  caption: string;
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
  ownerName: string;
  tenantName: string | null;
  completedAtIst: string;
  inspectedBy: string;
  overallCondition: string | null;
  propertyStatus: string | null;
  ownerSummary: string | null;
  recommendedActions: string | null;
  followUpDate: string | null;
  inspection: InspectionData | null;
  checklist: ClientReportChecklistRow[];
  photos: ClientReportPhoto[];
  generatedAtIst: string;
};

const NAVY = "#0f172a";
const AMBER = "#e18f0a";
const PAGE_BOTTOM = 760;
const PHOTO_CAP = 20;

function logoPath(): string | null {
  try {
    const file = path.join(process.cwd(), "public", "logo.png");
    readFileSync(file);
    return file;
  } catch {
    return null;
  }
}

function ensureSpace(doc: PDFKit.PDFDocument, height: number) {
  if (doc.y + height > PAGE_BOTTOM) doc.addPage();
}

function sectionTitle(doc: PDFKit.PDFDocument, title: string) {
  ensureSpace(doc, 28);
  doc.moveDown(0.55);
  doc.fillColor(NAVY).fontSize(12).text(title);
  doc.moveTo(40, doc.y + 2).lineTo(555, doc.y + 2).strokeColor(AMBER).lineWidth(1.5).stroke();
  doc.moveDown(0.45);
  doc.fillColor("#111");
}

function roomStatus(section: RoomSection): string {
  const status = deriveRoomStatus(section);
  if (status === "issues") return "Issues found";
  return sectionStatusLabel({ ...section, status });
}

function writeRoom(doc: PDFKit.PDFDocument, section: RoomSection) {
  ensureSpace(doc, 32);
  doc.fontSize(10).fillColor(NAVY).text(`${section.label}: ${roomStatus(section)}`);
  const flagged = section.items.filter((item) => item.outcome === "issue" || (item.note && item.outcome !== "pending"));
  for (const item of flagged) {
    doc.fontSize(9).fillColor("#333").text(
      `  • ${item.label}${item.outcome === "issue" ? " — Issue" : ""}${item.note ? `: ${item.note}` : ""}`,
      { width: 500 },
    );
  }
  doc.fillColor("#111");
}

function drawPageChrome(doc: PDFKit.PDFDocument, firstPage: boolean) {
  if (firstPage) {
    doc.rect(0, 0, 595, 72).fill(NAVY);
    const logo = logoPath();
    if (logo) {
      try {
        doc.roundedRect(36, 12, 52, 48, 4).fill("#ffffff");
        doc.image(logo, 40, 16, { height: 40 });
      } catch {
        // Keep the report usable if the logo cannot be decoded.
      }
    }
    doc.fillColor("#fff").fontSize(11).text("Relybricks Property Management", 110, 22, { width: 430, align: "right" });
    doc.fontSize(9).fillColor(AMBER).text("Client report", 110, 40, { width: 430, align: "right" });
    doc.fillColor("#111");
    doc.y = 88;
    return;
  }
  doc.rect(0, 0, 595, 28).fill(NAVY);
  doc.fillColor("#fff").fontSize(9).text("Relybricks Property Management", 40, 9, { width: 515 });
  doc.fillColor("#111");
  doc.y = 42;
}

function drawFooter(doc: PDFKit.PDFDocument, generatedAtIst: string) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    const previousBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.fontSize(8).fillColor("#64748b").text(
      `Relybricks Property Management · relybricks.com · Generated ${generatedAtIst}`,
      40,
      812,
      { width: 515, align: "center", lineBreak: false },
    );
    doc.page.margins.bottom = previousBottom;
  }
}

function isSupportedPhoto(buffer: Buffer): boolean {
  if (buffer.length < 8) return false;
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const png = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  return jpeg || png;
}

function drawPhotos(doc: PDFKit.PDFDocument, photos: ClientReportPhoto[]) {
  const usable = photos.filter((photo) => isSupportedPhoto(photo.buffer)).slice(0, PHOTO_CAP);
  sectionTitle(doc, "Visit photographs");
  if (usable.length === 0) {
    doc.fontSize(10).fillColor("#475569").text("No visit photographs were attached.");
    doc.fillColor("#111");
    return;
  }

  const colWidth = 250;
  const gap = 15;
  const imageHeight = 150;
  let col = 0;
  let rowTop = doc.y;

  for (const photo of usable) {
    if (col === 0) {
      ensureSpace(doc, imageHeight + 28);
      rowTop = doc.y;
    }
    const x = 40 + col * (colWidth + gap);
    try {
      doc.image(photo.buffer, x, rowTop, { fit: [colWidth, imageHeight], align: "center", valign: "center" });
    } catch {
      doc.rect(x, rowTop, colWidth, imageHeight).strokeColor("#cbd5e1").stroke();
      doc.fontSize(9).fillColor("#64748b").text("Photo unavailable", x, rowTop + 68, { width: colWidth, align: "center" });
    }
    doc.fontSize(8).fillColor("#334155").text(photo.caption || "Photo", x, rowTop + imageHeight + 4, {
      width: colWidth,
      align: "center",
    });
    col += 1;
    if (col === 2) {
      col = 0;
      doc.y = rowTop + imageHeight + 22;
    }
  }
  if (col === 1) doc.y = rowTop + imageHeight + 22;
  doc.fillColor("#111");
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
    ...payload.photos.map((photo) => photo.caption),
  ];
  if (payload.inspection) {
    const inspection = payload.inspection;
    for (const room of [...Object.values(inspection.rooms), ...inspection.bedrooms, ...inspection.bathrooms]) {
      lines.push(room.label, roomStatus(room));
      for (const item of room.items) lines.push(item.label, item.note);
    }
    lines.push(
      inspection.mould.location,
      inspection.mould.note,
      inspection.tenant_discussion.comments,
      inspection.final.issues_identified,
      inspection.final.recommended_actions,
    );
    for (const row of inspection.issue_register) {
      lines.push(row.issue, row.location, row.priority, row.action, row.status);
    }
  }
  return lines.filter(Boolean).join("\n");
}

export async function buildClientReportPdf(payload: ClientReportPayload): Promise<Buffer> {
  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, bufferPages: true, compress: false });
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
    doc.fontSize(16).fillColor(NAVY).text(payload.title);
    doc.moveTo(40, doc.y + 4).lineTo(555, doc.y + 4).strokeColor(AMBER).lineWidth(2).stroke();
    doc.moveDown(0.8);

    doc.fontSize(10).fillColor("#111");
    doc.text(`Property: ${payload.propertyAddress}`);
    if (payload.propertyMeta) doc.text(payload.propertyMeta);
    doc.text(`Owner: ${payload.ownerName}`);
    if (payload.tenantName) doc.text(`Tenant / Occupant: ${payload.tenantName}`);
    doc.text(`Completed: ${payload.completedAtIst} IST`);
    doc.text(`Inspected by: ${payload.inspectedBy}`);
    if (payload.overallCondition) doc.text(`Overall condition: ${payload.overallCondition}`);
    if (payload.propertyStatus) doc.text(`Property status: ${payload.propertyStatus.replaceAll("_", " ")}`);

    sectionTitle(doc, "Owner summary");
    doc.fontSize(10).text(payload.ownerSummary?.trim() || "No owner summary was recorded.");
    if (payload.recommendedActions) {
      doc.moveDown(0.3);
      doc.text(`Recommended actions: ${payload.recommendedActions}`);
    }
    if (payload.followUpDate) doc.text(`Follow-up date: ${payload.followUpDate}`);

    if (payload.inspection) {
      const inspection = payload.inspection;
      const checkedRooms = Object.values(inspection.rooms).filter((room) => deriveRoomStatus(room) !== "not_checked");
      if (checkedRooms.length > 0) {
        sectionTitle(doc, "Inspection summary");
        for (const room of checkedRooms) writeRoom(doc, room);
      }

      const checkedBedrooms = inspection.bedrooms.filter((room) => deriveRoomStatus(room) !== "not_checked");
      if (checkedBedrooms.length > 0) {
        sectionTitle(doc, "Bedrooms");
        for (const bedroom of checkedBedrooms) writeRoom(doc, bedroom);
      }
      const checkedBathrooms = inspection.bathrooms.filter((room) => deriveRoomStatus(room) !== "not_checked");
      if (checkedBathrooms.length > 0) {
        sectionTitle(doc, "Bathrooms");
        for (const bathroom of checkedBathrooms) writeRoom(doc, bathroom);
      }

      if (inspection.mould.present) {
        sectionTitle(doc, "Mould / damp");
        doc.fontSize(10).text(
          [inspection.mould.location, inspection.mould.severity, inspection.mould.likely_source, inspection.mould.note]
            .filter(Boolean)
            .join(" · ") || "Mould or damp was flagged.",
        );
      }
      if (inspection.immediate_escalation || inspection.escalation_flags.length > 0) {
        sectionTitle(doc, "Immediate escalation");
        doc.fontSize(10).fillColor("#991b1b").text(inspection.escalation_flags.join(", ") || "Immediate escalation flagged.");
        doc.fillColor("#111");
      }

      const meters = inspection.meters.filter((row) => row.meter_no || row.reading);
      if (meters.length > 0) {
        sectionTitle(doc, "Meter readings");
        for (const row of meters) {
          doc.fontSize(10).text(`${row.kind.charAt(0).toUpperCase()}${row.kind.slice(1)}: ${row.meter_no || "—"} · ${row.reading || "—"}`);
        }
      }

      const cleanliness = inspection.cleanliness.filter((row) => row.rating || row.remarks);
      if (cleanliness.length > 0) {
        sectionTitle(doc, "Cleanliness");
        for (const row of cleanliness) {
          doc.fontSize(10).text(`${row.area}: ${row.rating || "—"} ${row.remarks ? `· ${row.remarks}` : ""}`);
        }
      }

      const appliances = inspection.appliances.filter((row) => row.item.trim());
      if (appliances.length > 0) {
        sectionTitle(doc, "Appliance inventory");
        for (const row of appliances) {
          const working = row.working == null ? "" : row.working ? "Working" : "Not working";
          doc.fontSize(10).text(
            [row.item, row.location, row.brand_model, row.condition, working, row.remarks].filter(Boolean).join(" · "),
          );
        }
      }

      const issues = inspection.issue_register.filter((row) => row.issue.trim());
      if (issues.length > 0) {
        sectionTitle(doc, "Maintenance / issue register");
        for (const row of issues) {
          ensureSpace(doc, 28);
          doc.fontSize(10).text(`${row.issue} · ${row.location || "—"} · ${row.priority.toUpperCase()} · ${row.action || "—"} · ${row.status}`);
        }
      }

      if (inspection.tenant_discussion.comments || inspection.tenant_discussion.issues.length > 0) {
        sectionTitle(doc, "Tenant / occupant discussion");
        if (inspection.tenant_discussion.issues.length > 0) {
          doc.fontSize(10).text(inspection.tenant_discussion.issues.join(", "));
        }
        if (inspection.tenant_discussion.comments) doc.fontSize(10).text(inspection.tenant_discussion.comments);
      }
    } else if (payload.checklist.length > 0) {
      sectionTitle(doc, "Checklist");
      for (const row of payload.checklist) {
        ensureSpace(doc, 24);
        doc.fontSize(10).text(`${row.item}: ${row.status}${row.notes ? ` · ${row.notes}` : ""}`);
      }
    }

    drawPhotos(doc, payload.photos);
    drawFooter(doc, payload.generatedAtIst);
    doc.end();
  });
}
