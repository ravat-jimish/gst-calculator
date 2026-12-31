import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { palette } from "@/lib/palette";
import type { FilingDocument } from "./filing-documents";

export function buildFilingPdf(
  report: FilingDocument,
  context: string,
  documentLabel = "Filing worksheet",
) {
  const pdf = new jsPDF({
    format: "a4",
    orientation: report.columns.length >= 9 ? "landscape" : "portrait",
    compress: true,
  });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 12;
  pdf.setProperties({ title: report.title, creator: "LekhaVahi" });
  pdf.setFont("helvetica", "normal").setFontSize(9);
  const wrap = (value: string): string[] =>
    pdf.splitTextToSize(value, width - 2 * margin);
  const details = wrap(context + " | Amounts in INR");
  const notice = wrap(
    (documentLabel === "Filing worksheet"
      ? "Filing worksheet from LekhaVahi books. "
      : documentLabel + ". ") + report.note,
  );
  const tableTop = 32 + (details.length + notice.length) * 4;
  autoTable(pdf, {
    margin: { left: margin, right: margin, top: tableTop, bottom: 15 },
    head: [report.columns],
    body: report.rows.length
      ? report.rows
      : [
          [
            {
              content: "No entries for this period.",
              colSpan: report.columns.length,
            },
          ],
        ],
    styles: {
      fontSize: 8,
      cellPadding: 1.6,
      minCellWidth: 10,
      textColor: palette.carbon,
      overflow: "linebreak",
    },
    headStyles: { fillColor: palette.forest, textColor: palette.white },
    alternateRowStyles: { fillColor: palette.background },
    rowPageBreak: "avoid",
    showHead: "everyPage",
    didParseCell({ cell, column }) {
      if (report.amountColumns.includes(column.index))
        cell.styles.halign = "right";
    },
    willDrawPage() {
      pdf
        .setFillColor(palette.jade)
        .rect(margin, 9, width - margin * 2, 0.7, "F");
      pdf
        .setFont("helvetica", "bold")
        .setFontSize(16)
        .setTextColor(palette.forest);
      pdf.text(report.title, margin, 18);
      pdf
        .setFont("helvetica", "normal")
        .setFontSize(9)
        .setTextColor(palette.secondaryInk);
      pdf.text(details, margin, 24, { lineHeightFactor: 1.25 });
      pdf.text(notice, margin, 27 + details.length * 4, {
        lineHeightFactor: 1.25,
      });
    },
  });
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf
      .setPage(page)
      .setFont("helvetica", "normal")
      .setFontSize(8)
      .setTextColor(palette.secondaryInk);
    pdf.text("LekhaVahi | " + documentLabel, margin, height - 8);
    pdf.text(page + " / " + pages, width - margin, height - 8, {
      align: "right",
    });
  }
  return pdf;
}
