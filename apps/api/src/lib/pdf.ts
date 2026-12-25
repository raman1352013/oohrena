import PDFDocument from "pdfkit";
import { timeIST } from "@oohrena/shared";

export type PdfBlock =
  | { kind: "heading"; text: string }
  | { kind: "kv"; rows: [string, string | number][] }
  | { kind: "table"; head: string[]; rows: (string | number)[][]; widths?: number[] }
  | { kind: "text"; text: string };

const inr = (n: number) => `Rs. ${Math.round(n).toLocaleString("en-IN")}`;
export const pdfMoney = inr;
/** Unit rates keep paise (Rs. 13.5); totals use pdfMoney. */
export const pdfRate = (n: number) => `Rs. ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const MARGIN = 48;

/** Plain, printable A4 document: OOHRENA header, title, blocks, and a generated-at footer on every page. */
export function renderPdf(title: string, subtitle: string, blocks: PdfBlock[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: MARGIN, bufferPages: true, info: { Title: title, Author: "OOHRENA" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const width = doc.page.width - 2 * MARGIN;
    /** The cells of one row side by side. The row is measured first: one that doesn't fit starts a new page, or its cells would land on different pages. */
    const row = (cells: { text: string; x: number; width: number; align?: "right"; style: () => unknown }[], gap: number) => {
      const height = Math.max(...cells.map((c) => (c.style(), doc.heightOfString(c.text, { width: c.width }))));
      if (doc.y + height > doc.page.height - MARGIN) doc.addPage();
      const y = doc.y;
      for (const c of cells) {
        c.style();
        doc.text(c.text, c.x, y, { width: c.width, align: c.align });
      }
      doc.y = y + height + gap;
    };

    doc.fillColor("#0B192C").fontSize(18).font("Helvetica-Bold").text("OOHRENA", { continued: true }).fillColor("#EA580C").fontSize(10).font("Helvetica").text("   Outdoor x Digital x Trackable");
    doc.moveDown(0.6).fillColor("#0B192C").fontSize(14).font("Helvetica-Bold").text(title);
    doc.fillColor("#64748B").fontSize(9).font("Helvetica").text(subtitle).moveDown(0.8);

    for (const b of blocks) {
      if (doc.y > doc.page.height - 120) doc.addPage();
      doc.x = MARGIN; // rows leave it in their last column
      if (b.kind === "heading") doc.moveDown(0.4).fillColor("#0B192C").fontSize(11).font("Helvetica-Bold").text(b.text).moveDown(0.3);
      if (b.kind === "text") doc.fillColor("#334155").fontSize(9).font("Helvetica").text(b.text, { width }).moveDown(0.3);
      if (b.kind === "kv") {
        for (const [k, v] of b.rows) {
          row([
            { text: k, x: MARGIN, width: width * 0.6, style: () => doc.fillColor("#64748B").fontSize(9).font("Helvetica") },
            { text: String(v), x: MARGIN + width * 0.6, width: width * 0.4, align: "right", style: () => doc.fillColor("#0B192C").fontSize(9).font("Helvetica-Bold") },
          ], 2);
        }
      }
      if (b.kind === "table") {
        const widths = b.widths ?? b.head.map(() => width / b.head.length);
        const line = (cells: (string | number)[], bold: boolean) => {
          const style = () => doc.fillColor(bold ? "#0B192C" : "#334155").fontSize(8).font(bold ? "Helvetica-Bold" : "Helvetica");
          const left = (i: number) => MARGIN + widths.slice(0, i).reduce((s, w) => s + w, 0);
          row(cells.map((c, i) => ({ text: String(c), x: left(i) + 2, width: widths[i]! - 4, style })), 4);
          doc.moveTo(MARGIN, doc.y - 2).lineTo(MARGIN + width, doc.y - 2).strokeColor("#E2E8F0").lineWidth(0.5).stroke();
        };
        line(b.head, true);
        for (const r of b.rows) line(r, false);
        doc.moveDown(0.3);
      }
    }

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // the footer stands in the margin, where a text would otherwise start a new page
      doc.fillColor("#94A3B8").fontSize(7).font("Helvetica").text(`Generated ${timeIST(Date.now())} · page ${i + 1} of ${range.count} · system-generated from OOHRENA records`, MARGIN, doc.page.height - 36, { width, align: "center" });
    }
    doc.end();
  });
}
