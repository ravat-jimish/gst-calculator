import { palette } from "@/lib/palette";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { calculateInvoice, formatInvoiceAmount, invoiceAccent, invoiceDecimal, invoiceDisplayDate, invoiceParties, invoiceTotalRows, type InvoiceDraft, type InvoiceParty, type InvoiceTemplate } from "@/features/invoices/domain/invoice";
const ink = palette.carbon;
const muted = palette.secondaryInk;
const rule = palette.border;

export function buildInvoicePdf(draft: InvoiceDraft, template: InvoiceTemplate) {
  const pdf = new jsPDF({ format: draft.format?.paper ?? "a4", compress: true });
  const currency = draft.format?.currency ?? "INR";
  const amount = (value: bigint) => formatInvoiceAmount(value, draft.format, false);
  const pageHeight = pdf.internal.pageSize.getHeight();
  const totals = calculateInvoice(draft);
  const { supplier, recipient } = invoiceParties(draft);
  const accent = invoiceAccent(template, draft.format);
  const margin = 18;
  const right = pdf.internal.pageSize.getWidth() - margin;
  const columnScale = (right - margin) / 174;
  const title = draft.type === "SALE" ? "Tax invoice" : "Purchase invoice";
  const date = invoiceDisplayDate(draft.date);
  pdf.setProperties({ title: title + " " + draft.number });

  const font = (size: number, color: string = ink, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(color);
  };
  const write = (value: string, x: number, y: number, width: number, spacing: number) => {
    if (!value) return y;
    const lines: string[] = pdf.splitTextToSize(value, width);
    lines.forEach((line, i) => pdf.text(line, x, y + i * spacing));
    return y + lines.length * spacing;
  };
  const drawParty = (party: InvoiceParty, label: string, y: number) => {
    font(9, muted);
    pdf.text(label, margin, y);
    font(13, ink, true);
    let next = write(party.name, margin, y + 6, 90, 5.5);
    font(10, muted);
    next = write(party.address, margin, next, 90, 4.5);
    return write(party.gstin ? "GSTIN " + party.gstin : "", margin, next, 90, 4.5);
  };

  if (template === "modern") pdf.setFillColor(accent).rect(margin, 16, right - margin, 1, "F");
  const supplierEnd = drawParty(supplier, "Supplier", 26);
  font(25, accent, true);
  pdf.text(title, right, 32, { align: "right" });
  font(10, ink);
  pdf.text("Invoice no. " + draft.number, right, 40, { align: "right" });
  pdf.text("Issued " + date, right, 45, { align: "right" });
  const divider = Math.max(51, supplierEnd + 3);
  pdf.setDrawColor(rule).setLineWidth(.25).line(margin, divider, right, divider);

  const recipientEnd = drawParty(recipient, "Bill to", divider + 8);
  const metaX = 122;
  let metaY = divider + 8;
  for (const [label, value] of [
    ["Place of supply", draft.placeOfSupply],
    ["Supply type", draft.interstate ? "Interstate" : "Within state or UT"],
    ["Reverse charge", draft.reverseCharge ? "Yes" : "No"],
  ]) {
    font(9, muted);
    pdf.text(label, metaX, metaY);
    font(10);
    metaY = write(value, metaX, metaY + 4.5, right - metaX, 4.5) + 2;
  }

  autoTable(pdf, {
    startY: Math.max(recipientEnd, metaY) + 4,
    margin: { top: 23, bottom: 20, left: margin, right: margin },
    tableWidth: right - margin,
    theme: "plain",
    head: [["Description", "HSN/SAC", "Qty / unit", "Unit price", "GST", "Taxable", "Total"]],
    body: totals.lines.map((line) => [
      line.description, line.hsn || "-", line.quantity + " " + line.unit, amount(invoiceDecimal(line.price) ?? 0n),
      line.rate + "%", amount(line.taxablePaise), amount(line.totalPaise),
    ]),
    headStyles: { fillColor: template === "minimal" ? palette.white : template === "modern" ? palette.sage : palette.background, textColor: ink, lineColor: rule, lineWidth: { bottom: .3 } },
    bodyStyles: { lineColor: rule, lineWidth: { bottom: .2 } },
    styles: { textColor: ink, fontSize: 9, cellPadding: { top: 3, bottom: 3, left: 2, right: 2 }, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 48 * columnScale }, 1: { cellWidth: 19 * columnScale }, 2: { cellWidth: 23 * columnScale }, 3: { cellWidth: 22 * columnScale }, 4: { cellWidth: 13 * columnScale }, 5: { cellWidth: 24 * columnScale }, 6: { cellWidth: 25 * columnScale } },
    didParseCell({ cell, column }) {
      if (column.index >= 2) cell.styles.halign = "right";
    },
    rowPageBreak: "avoid",
    showHead: "everyPage",
  });

  // AutoTable assigns finalY after its page hooks finish.
  const table = (pdf as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable;
  let y = table.finalY + 10;
  const totalRows = invoiceTotalRows(totals, draft.reverseCharge);
  const totalHeight = (totalRows.length - 1) * 6 + 14;
  if (y + totalHeight > pageHeight - 23) { pdf.addPage(); y = 27; }

  const summaryX = 108;
  for (const [label, value] of totalRows.slice(0, -1)) {
    font(10, muted);
    pdf.text(label, summaryX, y);
    font(10);
    pdf.text(amount(value), right, y, { align: "right" });
    y += 6;
  }
  pdf.setFillColor(palette.ivory).roundedRect(summaryX - 3, y + 1, right - summaryX + 3, 11, 1.5, 1.5, "F");
  pdf.setDrawColor(accent).setLineWidth(.4).line(summaryX, y, right, y);
  font(12, ink, true);
  pdf.text("Invoice total", summaryX, y + 8);
  pdf.text(currency + " " + amount(totals.total), right - 3, y + 8, { align: "right" });

  const note = draft.notes?.trim();
  if (note) {
    let noteY = y + 20;
    font(9, muted);
    const lines: string[] = pdf.splitTextToSize(note, right - margin);
    if (noteY + lines.length * 4.5 > pageHeight - 20) { pdf.addPage(); noteY = 27; }
    font(9, ink, true);
    pdf.text("Notes", margin, noteY);
    font(9, muted);
    noteY += 5;
    for (const line of lines) {
      if (noteY > pageHeight - 23) { pdf.addPage(); noteY = 27; }
      pdf.text(line, margin, noteY);
      noteY += 4.5;
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    font(8, muted);
    if (page > 1) pdf.text(title + "  " + draft.number, margin, 15);
    pdf.setDrawColor(rule).setLineWidth(.2).line(margin, pageHeight - 17, right, pageHeight - 17);
    pdf.text("All amounts in " + currency, margin, pageHeight - 11);
    pdf.text(page + " / " + pages, right, pageHeight - 11, { align: "right" });
  }
  return pdf;
}
