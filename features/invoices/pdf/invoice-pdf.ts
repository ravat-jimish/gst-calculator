import {
  businessSignatureNotice,
  invoiceAmountInWords,
  paymentRows,
  upiInstructions,
} from "../domain/invoice-footer";
import { upiPaymentUri } from "@/features/payments/accounts/details";
import qrcode from "qrcode-generator";
import { totalTax } from "@/lib/gst";
import { palette } from "@/lib/palette";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import {
  calculateInvoice,
  formatInvoiceAmount,
  invoiceAccent,
  invoiceDecimal,
  invoiceDisplayDate,
  invoiceParties,
  invoiceSupplyLabel,
  invoiceTotalRows,
  type InvoiceDraft,
  type InvoiceParty,
  type InvoiceTemplate,
} from "@/features/invoices/domain/invoice";
const ink = palette.carbon;
const muted = palette.secondaryInk;
const rule = palette.border;

export function buildInvoicePdf(
  draft: InvoiceDraft,
  template: InvoiceTemplate,
) {
  const pdf = new jsPDF({
    format: draft.format?.paper ?? "a4",
    compress: true,
  });
  const currency = draft.format?.currency ?? "INR";
  const amount = (value: bigint) =>
    formatInvoiceAmount(value, draft.format, false);
  const pageHeight = pdf.internal.pageSize.getHeight();
  const totals = calculateInvoice(draft);
  const { supplier, recipient } = invoiceParties(draft);
  const accent = invoiceAccent(template, draft.format);
  const margin = 11;
  const right = pdf.internal.pageSize.getWidth() - margin;
  const columnScale = (right - margin) / 174;
  const title = draft.type === "SALE" ? "Tax invoice" : "Purchase invoice";
  const date = invoiceDisplayDate(draft.date);
  pdf.setProperties({ title: title + " " + draft.number });

  const font = (size: number, color: string = ink, bold = false) => {
    pdf
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(color);
  };
  const write = (
    value: string,
    x: number,
    y: number,
    width: number,
    spacing: number,
  ) => {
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
    return write(
      party.gstin ? "GSTIN " + party.gstin : "",
      margin,
      next,
      90,
      4.5,
    );
  };

  const box = (top: number, bottom: number) => {
    pdf
      .setDrawColor(rule)
      .setLineWidth(0.25)
      .rect(margin - 3, top, right - margin + 6, bottom - top);
  };

  function drawHeader() {
    if (template === "modern")
      pdf
        .setFillColor(accent)
        .rect(margin - 3, 9, right - margin + 6, 0.8, "F");
    const supplierEnd = drawParty(supplier, "Supplier", 17);
    font(25, accent, true);
    pdf.text(title, right, 23, { align: "right" });
    font(10, ink);
    pdf.text("Invoice no. " + draft.number, right, 31, { align: "right" });
    pdf.text("Issued " + date, right, 36, { align: "right" });
    if (draft.dueDate)
      pdf.text("Due " + invoiceDisplayDate(draft.dueDate), right, 41, {
        align: "right",
      });
    const divider = Math.max(draft.dueDate ? 46 : 41, supplierEnd + 3);
    box(9, divider);

    const recipientEnd = drawParty(recipient, "Bill to", divider + 8);
    const metaX = margin + (right - margin) * 0.58;
    let metaY = divider + 8;
    for (const [label, value] of [
      ["Place of supply", invoiceSupplyLabel(draft.placeOfSupply)],
      ...(draft.deliveryAddress?.trim()
        ? [["Delivery address", draft.deliveryAddress.trim()]]
        : []),
    ]) {
      font(9, muted);
      pdf.text(label, metaX, metaY);
      font(10);
      metaY = write(value, metaX, metaY + 4.5, right - metaX, 4.5) + 2;
    }

    const reverseChargeX = metaX + (right - metaX) * 0.58;
    font(9, muted);
    pdf.text("Supply type", metaX, metaY);
    pdf.text("Reverse charge", reverseChargeX, metaY);
    font(10);
    const supplyEnd = write(
      draft.interstate ? "Interstate" : "Within state or UT",
      metaX,
      metaY + 4.5,
      reverseChargeX - metaX - 3,
      4.5,
    );
    const chargeEnd = write(
      draft.reverseCharge ? "Yes" : "No",
      reverseChargeX,
      metaY + 4.5,
      right - reverseChargeX,
      4.5,
    );
    metaY = Math.max(supplyEnd, chargeEnd) + 2;

    const partiesBottom = Math.max(recipientEnd, metaY) + 1;
    box(divider, partiesBottom);
    return partiesBottom + 4;
  }

  const totalRows = invoiceTotalRows(totals, draft.reverseCharge);
  const summaryHeight = (totalRows.length - 1) * 6 + 20;
  function drawSummary(y: number) {
    const summaryX = margin + (right - margin) * 0.52;
    const summaryTop = y - 5;
    font(10, ink, true);
    pdf.text("Amount in words", margin, y);
    font(10);
    write(
      invoiceAmountInWords(totals.total, draft.format),
      margin,
      y + 6,
      summaryX - margin - 10,
      4.5,
    );
    for (const [label, value] of totalRows.slice(0, -1)) {
      font(10, muted);
      pdf.text(label, summaryX, y);
      font(10);
      pdf.text(amount(value), right, y, { align: "right" });
      y += 6;
    }
    pdf
      .setFillColor(palette.ivory)
      .roundedRect(
        summaryX - 3,
        y + 1,
        right - summaryX + 3,
        11,
        1.5,
        1.5,
        "F",
      );
    pdf.setDrawColor(accent).setLineWidth(0.4).line(summaryX, y, right, y);
    font(12, ink, true);
    pdf.text("Invoice total", summaryX, y + 8);
    pdf.text(currency + " " + amount(totals.total), right - 3, y + 8, {
      align: "right",
    });

    box(summaryTop, y + 15);
  }

  const upiId = draft.type === "SALE" ? draft.paymentFooter?.upiId : undefined;
  const bankRows = draft.type === "SALE" && !upiId ? paymentRows(draft) : [];
  font(9, muted);
  const bankValueX =
    margin +
    Math.max(0, ...bankRows.map(([label]) => pdf.getTextWidth(label))) +
    5;
  const signatureX = margin + (right - margin) * 0.64;
  const qrSize = 40;
  const qrTextX = margin + qrSize + 3;
  const qrTextWidth = signatureX - qrTextX - 6;
  let qrImage: string | undefined;
  let qrLines: string[] = [];
  if (upiId) {
    const qr = qrcode(0, "M");
    qr.addData(upiPaymentUri(upiId, supplier.name));
    qr.make();
    qrImage = qr.createDataURL(6, 24);
    font(9);
    qrLines = [
      ...pdf.splitTextToSize(upiInstructions(supplier.name), qrTextWidth),
      ...pdf.splitTextToSize(upiId, qrTextWidth),
    ];
  }
  const bankValueWidth = signatureX - bankValueX - 6;
  font(9);
  const values = bankRows.map(([label, value]) => ({
    label,
    lines: pdf.splitTextToSize(value, bankValueWidth) as string[],
  }));
  const noteLines: string[] = draft.notes?.trim()
    ? pdf.splitTextToSize(draft.notes.trim(), right - margin)
    : [];
  font(9, ink, true);
  const signerLines: string[] = pdf.splitTextToSize(
    "For " + supplier.name,
    right - signatureX,
  );
  font(8, muted);
  const signatureNoticeLines: string[] = draft.signatureImage
    ? pdf.splitTextToSize(businessSignatureNotice, right - signatureX)
    : [];
  const signatureNoticeLineHeight = 4;
  font(10, ink, true);
  const bankTitle: string[] = pdf.splitTextToSize(
    draft.paymentFooter?.name ?? "Bank and payment details",
    signatureX - margin - 6,
  );
  const bankHeight = values.reduce(
    (height, { lines }) => height + lines.length * 4.5 + 1,
    7 + (bankTitle.length - 1) * 4.5,
  );
  const sectionHeight = Math.max(
    qrImage ? Math.max(qrSize, 7 + qrLines.length * 4.5) : 0,
    bankHeight,
    signerLines.length * 4.5 +
      31 +
      signatureNoticeLines.length * signatureNoticeLineHeight,
  );
  const paymentHeight = draft.type === "SALE" ? sectionHeight : 0;
  const paymentReserve = draft.type === "SALE" ? paymentHeight + 6 : 0;
  const firstPageBottom =
    20 +
    7 +
    summaryHeight +
    2 +
    paymentReserve +
    (noteLines.length ? 5 + noteLines.length * 4.5 : 0);
  const continuationBottom = 20 + 7 + 12 + paymentReserve;

  function drawPayment(footerY: number) {
    box(footerY - 5, footerY + sectionHeight);
    if (values.length || qrImage)
      pdf.line(
        signatureX - 2,
        footerY - 5,
        signatureX - 2,
        footerY + sectionHeight,
      );
    if (qrImage) {
      pdf.addImage(qrImage, "GIF", margin, footerY - 3, qrSize, qrSize);
      font(10, ink, true);
      pdf.text("UPI payment", qrTextX, footerY);
      font(9);
      qrLines.forEach((line, index) =>
        pdf.text(line, qrTextX, footerY + 6 + index * 4.5),
      );
    } else if (values.length) {
      font(10, ink, true);
      bankTitle.forEach((line, index) =>
        pdf.text(line, margin, footerY + index * 4.5),
      );
      let bankY = footerY + 7 + (bankTitle.length - 1) * 4.5;
      for (const { label, lines } of values) {
        font(9, muted);
        pdf.text(label, margin, bankY);
        font(9);
        lines.forEach((line, index) =>
          pdf.text(line, bankValueX, bankY + index * 4.5),
        );
        bankY += lines.length * 4.5 + 1;
      }
    }
    font(9, ink, true);
    signerLines.forEach((line, index) =>
      pdf.text(line, right, footerY + index * 4.5, { align: "right" }),
    );
    const signatureY = footerY + signerLines.length * 4.5 + 1;
    if (draft.signatureImage) {
      const image = pdf.getImageProperties(draft.signatureImage);
      const scale = Math.min(44 / image.width, 18 / image.height);
      const width = image.width * scale;
      pdf.addImage(
        draft.signatureImage,
        "PNG",
        right - width,
        signatureY,
        width,
        image.height * scale,
      );
    }
    pdf
      .setDrawColor(rule)
      .line(right - 44, signatureY + 20, right, signatureY + 20);
    font(9, ink, true);
    pdf.text("Authorised signatory", right, signatureY + 26, {
      align: "right",
    });
    font(8, muted);
    signatureNoticeLines.forEach((line, index) => {
      pdf.text(
        line,
        right,
        signatureY + 30 + index * signatureNoticeLineHeight,
        { align: "right" },
      );
    });
  }

  const tableTop = drawHeader();
  autoTable(pdf, {
    startY: tableTop,
    margin: {
      top: tableTop,
      bottom: firstPageBottom,
      left: margin,
      right: margin,
    },
    tableWidth: right - margin,
    theme: "grid",
    tableLineColor: rule,
    tableLineWidth: 0.25,
    head: [
      ["Description", "HSN/SAC", "Qty / unit", "Unit price", "GST", "Total"],
    ],
    body: totals.lines.map((line) => [
      line.description,
      line.hsn || "-",
      line.quantity + " " + line.unit,
      amount(invoiceDecimal(line.price) ?? 0n),
      line.rate + "%\n" + amount(totalTax(line.tax)),
      amount(line.totalPaise),
    ]),
    headStyles: {
      fillColor:
        template === "minimal"
          ? palette.white
          : template === "modern"
            ? palette.sage
            : palette.background,
      textColor: ink,
      lineColor: rule,
      lineWidth: 0.25,
    },
    bodyStyles: { lineColor: rule, lineWidth: 0.2 },
    styles: {
      textColor: ink,
      fontSize: 9,
      cellPadding: { top: 1.75, bottom: 1.75, left: 2, right: 2 },
      overflow: "linebreak",
    },
    columnStyles: {
      0: { cellWidth: 61 * columnScale },
      1: { cellWidth: 19 * columnScale },
      2: { cellWidth: 23 * columnScale },
      3: { cellWidth: 22 * columnScale },
      4: { cellWidth: 22 * columnScale },
      5: { cellWidth: 27 * columnScale },
    },
    didParseCell({ cell, column }) {
      if (column.index >= 2) cell.styles.halign = "right";
    },
    willDrawPage({ pageNumber, table }) {
      if (pageNumber > 1) {
        drawHeader();
        table.settings.margin.bottom = continuationBottom;
      }
    },
    didDrawPage({ pageNumber, cursor }) {
      if (!cursor) return;
      const footerStart = cursor.y + 7;
      const first = pageNumber === 1;
      if (first) drawSummary(footerStart);
      else {
        box(footerStart - 5, footerStart + 5);
        font(9, ink, true);
        pdf.text(
          "Invoice " + draft.number + " continued. Full totals on page 1.",
          margin,
          footerStart,
        );
      }
      let next = footerStart + (first ? summaryHeight + 2 : 12);
      if (draft.type === "SALE") {
        drawPayment(next);
        next += paymentHeight + 6;
      }
      if (first && noteLines.length) {
        font(9, ink, true);
        pdf.text("Notes", margin, next);
        font(9, muted);
        noteLines.forEach((line, index) =>
          pdf.text(line, margin, next + 5 + index * 4.5),
        );
      }
    },
    rowPageBreak: "avoid",
    showHead: "everyPage",
  });

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    font(8, muted);
    pdf
      .setDrawColor(rule)
      .setLineWidth(0.2)
      .line(margin, pageHeight - 17, right, pageHeight - 17);
    pdf.text("All amounts in " + currency, margin, pageHeight - 11);
    pdf.text(page + " / " + pages, right, pageHeight - 11, { align: "right" });
  }
  return pdf;
}
