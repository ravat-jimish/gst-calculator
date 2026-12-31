import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { palette } from "@/lib/palette";

export type FinancialReport = {
  title: string;
  filename: string;
  summary: string[];
  tables: string[][][];
  csv?: string[][];
  signature?: {
    image?: string;
    business: string;
    party: string;
    notice: string;
  };
};

export function financialPdf({
  title,
  filename,
  summary,
  tables,
  signature,
}: FinancialReport) {
  const wide = tables.some((table) => table[0]?.length >= 8);
  const pdf = new jsPDF({
    format: "a4",
    orientation: wide ? "landscape" : "portrait",
    compress: true,
  });
  const margin = 12;
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  pdf.setProperties({ title: filename, creator: "LekhaVahi" });
  let y = 18;
  const write = (text: string, size: number, bold = false) => {
    pdf
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(palette.carbon);
    const lines: string[] = pdf.splitTextToSize(
      text.replaceAll("₹", "INR "),
      width - 2 * margin,
    );
    for (const line of lines) {
      if (y > height - 20) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(line, margin, y);
      y += size * 0.46;
    }
  };
  write(title, 18, true);
  for (const detail of summary) write(detail, 10);
  y += 4;
  for (const table of tables) {
    const [columns, ...body] = table.map((row) =>
      row.map((cell) => cell.replaceAll("₹", "INR ")),
    );
    const head = columns ? [columns] : [];
    if (!head.length && !body.length) continue;
    if (y > height - 25) {
      pdf.addPage();
      y = 18;
    }
    autoTable(pdf, {
      head,
      body,
      startY: y,
      margin: { top: 15, bottom: 15, left: margin, right: margin },
      styles: {
        fontSize: 8,
        cellPadding: 2,
        overflow: "linebreak",
        textColor: palette.carbon,
      },
      headStyles: { fillColor: palette.forest, textColor: palette.white },
      showHead: "everyPage",
      rowPageBreak: "avoid",
    });
    y =
      (pdf as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 6;
  }
  if (signature) {
    if (y > height - 65) {
      pdf.addPage();
      y = 18;
    }
    const right = width / 2 + 8;
    if (signature.image) {
      const image = pdf.getImageProperties(signature.image);
      const scale = Math.min(45 / image.width, 20 / image.height);
      pdf.addImage(
        signature.image,
        margin,
        y + 22 - image.height * scale,
        image.width * scale,
        image.height * scale,
      );
    }
    y += 25;
    pdf
      .setDrawColor(palette.border)
      .line(margin, y, right - 16, y)
      .line(right, y, width - margin, y);
    pdf.setFont("helvetica", "bold").setFontSize(10);
    pdf.text("For " + signature.business, margin, y + 6, {
      maxWidth: right - margin - 16,
    });
    pdf.text("For " + signature.party, right, y + 6, {
      maxWidth: width - margin - right,
    });
    pdf.setFont("helvetica", "normal").setFontSize(9);
    pdf.text("Authorised signature", margin, y + 17);
    pdf.text("Confirmation signature and date", right, y + 17);
    if (signature.image)
      pdf.setFontSize(7).text(signature.notice, margin, y + 23, {
        maxWidth: right - margin - 16,
      });
  }
  for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
    pdf
      .setPage(page)
      .setFont("helvetica", "normal")
      .setFontSize(8)
      .setTextColor(palette.secondaryInk);
    pdf.text("LekhaVahi", margin, height - 7);
    pdf.text(String(page), width - margin, height - 7, { align: "right" });
  }
  return pdf;
}
