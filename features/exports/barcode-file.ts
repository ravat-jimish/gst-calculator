import { jsPDF } from "jspdf";
import {
  barcodeEncoding,
  barcodeFormats,
} from "@/features/inventory/barcodes/barcode-encoding";
import {
  permits,
  type BusinessAccess,
} from "@/features/business-team/permissions";
import { documentName } from "@/lib/document-name";
import { todayInIndia } from "@/lib/period";
import type { LabelRequest } from "./contract";

export function barcodeFile(
  request: LabelRequest,
  businessName: string,
  item: { sku: string | null; name: string } | null,
  access: BusinessAccess,
) {
  const { code, format, objects, showCode, print } = request;
  const { width, height, paperWidth, paperHeight, margin, gap, copies } = print;
  const encoding =
    typeof code === "string" &&
    barcodeFormats.includes(format) &&
    barcodeEncoding(code, format);
  if (
    !encoding ||
    typeof showCode !== "boolean" ||
    !Array.isArray(objects) ||
    objects.length > 20 ||
    ![width, height, paperWidth, paperHeight].every(
      (n) => Number.isFinite(n) && n >= 5 && n <= 500,
    ) ||
    ![margin, gap].every((n) => Number.isFinite(n) && n >= 0 && n <= 250) ||
    (!permits(access, "barcode.print_settings.edit") &&
      (width !== 50 ||
        height !== 30 ||
        paperWidth !== 210 ||
        paperHeight !== 297 ||
        margin !== 5 ||
        gap !== 2 ||
        copies !== 1))
  )
    throw new Error("Invalid label");
  const columns = Math.floor(
    (paperWidth - 2 * margin + gap + 1e-8) / (width + gap),
  );
  const rows = Math.floor(
    (paperHeight - 2 * margin + gap + 1e-8) / (height + gap),
  );
  const capacity = rows * columns;
  const bars = objects.filter((o) => o.kind === "barcode");
  if (!permits(access, "barcode.design")) {
    const title = objects.find((o) => o.kind === "text");
    const bar = bars[0];
    if (
      !showCode ||
      objects.length !== 2 ||
      !title ||
      !bar ||
      title.text !== (item?.name ?? "Item name") ||
      title.x !== 2 ||
      title.y !== 2 ||
      title.width !== 46 ||
      title.height !== 5 ||
      title.size !== 3 ||
      bar.x !== 2 ||
      bar.y !== 8 ||
      bar.width !== 46 ||
      bar.height !== 16 ||
      bar.size !== 2.8 ||
      title.color.toLowerCase() !== "#000000"
    )
      throw new Error("Custom designs require permission");
  }
  if (
    columns < 1 ||
    rows < 1 ||
    bars.length !== 1 ||
    bars[0].width / encoding.modules < 0.25 ||
    bars[0].height - (showCode ? bars[0].size + 1 : 0) < 5 ||
    objects.some(
      (o) =>
        !["text", "border", "barcode"].includes(o.kind) ||
        typeof o.text !== "string" ||
        o.text.length > 500 ||
        !/^#[a-f0-9]{6}$/i.test(o.color) ||
        ![o.x, o.y, o.width, o.height, o.size].every(Number.isFinite) ||
        o.x < 0 ||
        o.y < 0 ||
        o.width <= 0 ||
        o.height <= 0 ||
        o.size <= 0 ||
        o.size > 500 ||
        o.x + o.width > width + 1e-8 ||
        o.y + o.height > height + 1e-8,
    )
  )
    throw new Error("Invalid artwork");
  const orientation = paperWidth > paperHeight ? "landscape" : "portrait";
  const pdf = new jsPDF({
    unit: "mm",
    format: [paperWidth, paperHeight],
    orientation,
    compress: true,
  });
  const artwork = [...objects].sort(
    (a, b) => Number(b.kind === "border") - Number(a.kind === "border"),
  );
  for (let index = 0; index < copies; index++) {
    const position = index % capacity;
    if (index && !position) pdf.addPage([paperWidth, paperHeight], orientation);
    const left = margin + (position % columns) * (width + gap);
    const top = margin + Math.floor(position / columns) * (height + gap);
    for (const object of artwork) {
      const x = left + object.x,
        y = top + object.y;
      const { width: w, height: h, size } = object;
      pdf.saveGraphicsState();
      pdf.rect(x, y, w, h).clip().discardPath();
      if (object.kind === "border") {
        pdf
          .setDrawColor(object.color)
          .setLineWidth(0.4)
          .rect(x + 0.2, y + 0.2, w - 0.4, h - 0.4);
      } else if (object.kind === "barcode") {
        pdf.setFillColor("#ffffff").rect(x, y, w, h, "F");
        pdf.setFillColor("#000000");
        for (const bar of encoding.bars)
          pdf.rect(
            x + (bar.x * w) / encoding.modules,
            y,
            (bar.width * w) / encoding.modules,
            h - (showCode ? size + 1 : 0),
            "F",
          );
        if (showCode)
          pdf
            .setTextColor("#000000")
            .setFontSize((size * 72) / 25.4)
            .text(code, x + w / 2, y + h - 0.4, { align: "center" });
      } else {
        pdf
          .setTextColor(object.color)
          .setFontSize((size * 72) / 25.4)
          .text(object.text, x, y + size);
      }
      pdf.restoreGraphicsState();
    }
  }
  const date = todayInIndia();
  return {
    name:
      documentName(
        businessName,
        "BARCODE-LABELS",
        date,
        date,
        item?.sku || item?.name || code,
      ) + ".pdf",
    bytes: new Uint8Array(pdf.output("arraybuffer")),
  };
}
