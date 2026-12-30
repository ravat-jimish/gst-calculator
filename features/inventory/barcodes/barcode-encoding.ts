import JsBarcode from "jsbarcode";

export const barcodeFormats = ["CODE128", "EAN13", "UPC"] as const;
export type BarcodeFormat = (typeof barcodeFormats)[number];

export function barcodeEncoding(code: string, format: BarcodeFormat) {
  if (!code || code.length > 48 || !/^[\x21-\x7e]+$/.test(code)) return null;
  if (
    (format === "EAN13" && !/^\d{13}$/.test(code)) ||
    (format === "UPC" && !/^\d{12}$/.test(code))
  )
    return null;
  const target: { encodings?: { data: string }[] } = {};
  try {
    JsBarcode(target as unknown as SVGElement, code, {
      format,
      displayValue: false,
    });
    const bits = target.encodings?.map(({ data }) => data).join("");
    if (!bits) return null;
    const bars: { x: number; width: number }[] = [];
    for (const match of bits.matchAll(/1+/g))
      bars.push({ x: match.index + 11, width: match[0].length });
    return { bars, modules: bits.length + 22 };
  } catch {
    return null;
  }
}
