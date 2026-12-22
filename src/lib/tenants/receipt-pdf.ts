import { readFileSync } from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { formatDisplayDate, formatInr, monthLabel } from "@/lib/tenants/lifecycle";

export type RentReceiptPayload = {
  tenantName: string;
  ownerName: string;
  propertyAddress: string;
  periodMonth: string;
  amount: number | null;
  utrReference: string | null;
  verifiedAt: string;
  rentDueDay: number | null;
};

const NAVY = "#0f172a";
const AMBER = "#e18f0a";
const SLATE = "#64748b";

function logoPath(): string | null {
  try {
    const file = path.join(process.cwd(), "public", "logo.png");
    readFileSync(file);
    return file;
  } catch {
    return null;
  }
}

export async function buildRentReceiptPdf(payload: RentReceiptPayload): Promise<Buffer> {
  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.rect(0, 0, 595, 86).fill(NAVY);
    const logo = logoPath();
    if (logo) {
      try {
        doc.roundedRect(36, 18, 54, 48, 4).fill("#ffffff");
        doc.image(logo, 41, 22, { height: 40 });
      } catch {
        // Keep the receipt usable if the logo cannot be decoded.
      }
    }
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(16).text("Relybricks", 104, 26);
    doc.fillColor(AMBER).font("Helvetica").fontSize(11).text("Rent Confirmation Receipt", 104, 48);

    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(18).text("Payment verified", 40, 116);
    doc.font("Helvetica").fontSize(11).fillColor(SLATE).text(
      "This receipt confirms that Relybricks has verified the tenant rent payment for the period below.",
      40,
      142,
      { width: 515 },
    );

    const rows: Array<[string, string]> = [
      ["Tenant", payload.tenantName],
      ["Owner", payload.ownerName],
      ["Property", payload.propertyAddress],
      ["Period", monthLabel(payload.periodMonth)],
      ["Amount", formatInr(payload.amount)],
      ["UTR / reference", payload.utrReference || "—"],
      ["Rent due day", payload.rentDueDay ? String(payload.rentDueDay) : "—"],
      ["Verified on", formatDisplayDate(payload.verifiedAt)],
    ];

    let y = 190;
    for (const [label, value] of rows) {
      doc.rect(40, y, 515, 36).fill(y % 72 === 190 ? "#f8fafc" : "#ffffff");
      doc.fillColor(SLATE).font("Helvetica").fontSize(10).text(label, 52, y + 12, { width: 140 });
      doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(11).text(value, 200, y + 11, { width: 340 });
      y += 36;
    }

    doc.moveTo(40, y + 24).lineTo(555, y + 24).strokeColor(AMBER).lineWidth(1.5).stroke();
    doc.fillColor(SLATE).font("Helvetica").fontSize(9).text(
      "Relybricks Property Management · relybricks.com · This receipt is generated after staff verification.",
      40,
      y + 36,
      { width: 515, align: "center" },
    );

    doc.end();
  });
}
