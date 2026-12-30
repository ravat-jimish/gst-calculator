import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { palette } from "@/lib/palette";

export function downloadFinancialReport(
  id: string,
  filename: string,
  title: string,
  summary: string[],
) {
  const report = document.getElementById(id);
  if (!report) throw new Error("Report unavailable");
  const tables = [...report.querySelectorAll("table")].filter(
    (table) => !table.closest(".financial-controls"),
  );
  const wide = tables.some((table) => table.rows[0]?.cells.length >= 8);
  const pdf = new jsPDF({
    format: "a4",
    orientation: wide ? "landscape" : "portrait",
    compress: true,
  });
  const margin = 12;
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  pdf.setProperties({ title, creator: "LekhaVahi" });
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
    const cells = (rows: HTMLTableRowElement[]) =>
      rows.map((row) =>
        [...row.cells].map((cell) =>
          cell.innerText.trim().replaceAll("₹", "INR "),
        ),
      );
    const head = cells([
      ...table.querySelectorAll("thead tr"),
    ] as HTMLTableRowElement[]);
    const body = cells([
      ...table.querySelectorAll("tbody tr, tfoot tr"),
    ] as HTMLTableRowElement[]);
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
  if (!tables.length) {
    const content = report.cloneNode(true) as HTMLElement;
    content
      .querySelectorAll(".financial-controls, button, dialog")
      .forEach((element) => element.remove());
    for (const line of (content.textContent ?? "")
      .trim()
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean))
      write(line, 10);
    const signature = report.querySelector<HTMLImageElement>(
      ".balance-confirmation-document img",
    );
    if (signature?.complete && signature.naturalWidth) {
      if (y > height - 40) {
        pdf.addPage();
        y = 18;
      }
      const imageHeight = Math.min(
        20,
        (45 * signature.naturalHeight) / signature.naturalWidth,
      );
      pdf.addImage(
        signature,
        margin,
        y,
        (imageHeight * signature.naturalWidth) / signature.naturalHeight,
        imageHeight,
      );
    }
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
  pdf.save(filename + ".pdf");
}
