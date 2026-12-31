import {
  decimalToHundredths,
  invoiceAmounts,
  rupees,
  totalTax,
} from "@/lib/gst";
import type { InvoiceFields } from "@/features/invoices/domain/invoice-draft";
import { validDate } from "@/lib/period";

const knownRates = [
  0, 10, 25, 50, 75, 100, 150, 300, 500, 600, 1200, 1800, 2800, 4000,
];
const months = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const monthPattern =
  "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const datePattern = [
  "\\d{1,4}[-/.]\\d{1,2}[-/.]\\d{2,4}",
  `\\d{1,2}(?:st|nd|rd|th)?[ ./-]+${monthPattern}[ ,./-]+\\d{2,4}`,
  `${monthPattern}[ ./-]+\\d{1,2}(?:st|nd|rd|th)?[ ,./-]+\\d{2,4}`,
].join("|");

function invoiceDate(value?: string) {
  if (!value) return;
  const parts =
    value
      .toLowerCase()
      .replace(/(\d)(?:st|nd|rd|th)\b/g, "$1")
      .match(/[a-z]+|\d+/g) ?? [];
  if (parts.length !== 3) return;
  const [a, b, c] = parts;
  let year: string, month: string, day: string;
  if (/^[a-z]/.test(a)) [year, month, day] = [c, a, b];
  else if (a.length === 4) [year, month, day] = [a, b, c];
  else [year, month, day] = [c, b, a];
  if (/^[a-z]/.test(month))
    month = String(months.indexOf(month.slice(0, 3)) + 1);
  const iso = [
    year.length === 2 ? "20" + year : year,
    month.padStart(2, "0"),
    day.padStart(2, "0"),
  ].join("-");
  if (validDate(iso)) return iso;
}

function suggestedItems(
  columns: string[][],
): NonNullable<InvoiceFields["suggestedItems"]> {
  const start = columns.findIndex(
    (row) =>
      row.length >= 5 &&
      /^(description|item description)$/i.test(row[0]) &&
      /^hsn/i.test(row[1]) &&
      /^qty|^quantity/i.test(row[2]) &&
      /unit price|rate/i.test(row[3]) &&
      /^gst/i.test(row[4]),
  );
  if (start < 0) return [];
  const suggestions: NonNullable<InvoiceFields["suggestedItems"]> = [];
  for (const row of columns.slice(start + 1, start + 13)) {
    if (row.length < 5) break;
    const [description, hsn, quantityCell, priceCell, rateCell] = row;
    const quantity = quantityCell.match(
      /^(\d{1,9}(?:\.\d{1,3})?)(?:\s+[A-Za-z]+)?$/,
    )?.[1];
    const price = priceCell.replace(/^(?:INR|₹)\s*/i, "").replaceAll(",", "");
    const rate = rateCell.match(/^(\d{1,3}(?:\.\d{1,2})?)\s*%$/)?.[1];
    if (
      !description ||
      description.length > 180 ||
      /^total|^subtotal/i.test(description) ||
      !/^\d{4,8}$/.test(hsn) ||
      !quantity ||
      Number(quantity) <= 0 ||
      decimalToHundredths(price) === null ||
      !rate ||
      Number(rate) > 100
    )
      break;
    suggestions.push({ description, hsn, quantity, price, rate });
  }
  return suggestions;
}

export function parseInvoice(text: string, type: "SALE" | "PURCHASE") {
  text = text.normalize("NFKC").replace(/[‐‑‒–−]/g, "-");
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const columns = lines.map((line) =>
    line.split(/\t+| {2,}/).map((cell) => cell.trim()),
  );
  const find = (expression: RegExp) =>
    lines.map((line) => line.match(expression)?.[1]?.trim()).find(Boolean);

  function labeledValue(label: string, value: string, standaloneValue = value) {
    const inline = new RegExp(
      `(?:^|\\s)(?:${label})(?=$|[\\s:=-]|(?<=#))\\s*[:=-]?\\s*(${value})`,
      "iu",
    );
    const sameRow = find(inline);
    if (sameRow) return sameRow;
    const labelOnly = new RegExp(`^(?:${label})\\s*[:=-]?$`, "i");
    const valueOnly = new RegExp(`^(${standaloneValue})$`, "iu");
    for (let index = 0; index + 1 < columns.length; index++) {
      const column = columns[index].findIndex((cell) => labelOnly.test(cell));
      if (column < 0) continue;
      const next = columns[index + 1];
      // A multi-column heading must align with the row beneath it.
      if (columns[index].length > 1 && next.length !== columns[index].length)
        continue;
      const match = next[column]?.match(valueOnly);
      if (match) return match[1];
    }
  }

  function labeledAmount(label: string) {
    const number = "(?:₹\\s*|INR\\s*|Rs\\.?\\s*)?\\d[\\d,]*(?:\\.\\d{1,2})?";
    const amount = labeledValue(
      label,
      number + "(?![\\d.,%/])(?=$|\\s)",
      number,
    );
    const normalized = amount
      ?.replace(/^(?:₹|INR|Rs\.?)[\s]*/i, "")
      .replaceAll(",", "");
    return normalized && decimalToHundredths(normalized) !== null
      ? normalized
      : undefined;
  }

  const invoiceLabel =
    "(?:(?:tax\\s+)?invoice|bill|document)\\s*(?:no\\.?|number|#|id|ref(?:erence)?\\.?)";
  const identifier = "[\\p{L}\\d][\\p{L}\\d_/.:#-]{0,99}";
  // Invoice references contain at least one digit on unlabelled continuation rows.
  const invoice = labeledValue(
    invoiceLabel,
    "(?!(?:invoice|bill|document|date|number|gstin)\\b)" +
      identifier +
      "(?=$|\\s)",
    "(?=.*\\d)" + identifier,
  );
  const date = invoiceDate(
    labeledValue(
      "(?:tax\\s+)?invoice\\s*date|bill\\s*date|date\\s+of\\s+(?:invoice|issue)|issued\\s+on|issue\\s+date",
      `(?:${datePattern})(?![\\w/.-])`,
      datePattern,
    ) ?? labeledValue("date", `(?:${datePattern})(?![\\w/.-])`, datePattern),
  );

  const taxable = labeledAmount(
    "total taxable (?:amount|value)|taxable (?:amount|value)|sub[ -]?total before tax|amount before (?:tax|gst)|total before (?:tax|gst)",
  );
  const gross = labeledAmount(
    "grand total|invoice total|total invoice (?:value|amount)|total amount payable|amount payable|total payable",
  );
  const component = (head: string) =>
    `(?:total )?(?:${head})(?: amount)?(?:\\s*\\(?\\s*[@:]?\\s*\\d+(?:\\.\\d+)?\\s*%\\s*\\)?)?`;
  const igst = labeledAmount(component("igst"));
  const cgst = labeledAmount(component("cgst"));
  const stateTax = labeledAmount(component("sgst|utgst"));
  const tax = labeledAmount("total (?:gst|tax)(?: amount)?|gst amount");
  const gstins = [
    ...new Set(
      text
        .toUpperCase()
        .match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g) ?? [],
    ),
  ];
  const placeOfSupply = find(/^place of supply\s*[:=-]?\s*(.+)$/i)?.slice(
    0,
    120,
  );
  const buyer = find(
    /^(?:buyer(?: name)?|customer(?: name)?|bill(?:ed)? to|recipient(?: name)?)\s*:\s*([^\t]+)/i,
  )?.slice(0, 100);
  const supplier = find(
    /^(?:supplier(?: name)?|seller(?: name)?|vendor(?: name)?|issued by)\s*:\s*([^\t]+)/i,
  )?.slice(0, 100);
  const paise = (value?: string) => decimalToHundredths(value ?? "");
  const integrated = (paise(igst) ?? 0n) > 0n;
  const local = (paise(cgst) ?? 0n) > 0n || (paise(stateTax) ?? 0n) > 0n;

  function ratesFor(label: string) {
    return [
      ...new Set(
        [
          ...text.matchAll(
            new RegExp(
              `\\b(?:${label})\\s*(?:rate\\s*)?[:=@(-]?\\s*(\\d{1,3}(?:\\.\\d{1,3})?)\\s*%`,
              "gi",
            ),
          ),
        ]
          .map((match) => Number(match[1]) * 100)
          .filter((rate) => rate <= 10000),
      ),
    ];
  }
  const fullRates = ratesFor("gst|total gst|igst");
  const centralRates = ratesFor("cgst");
  const localRates = ratesFor("sgst|utgst");
  const supply =
    integrated !== local
      ? integrated
        ? "inter"
        : "intra"
      : integrated
        ? undefined
        : ratesFor("igst").some(Boolean)
          ? "inter"
          : centralRates.some(Boolean) && localRates.some(Boolean)
            ? "intra"
            : undefined;
  const base = paise(taxable);
  const total = paise(gross);
  const componentTax =
    (paise(igst) ?? 0n) + (paise(cgst) ?? 0n) + (paise(stateTax) ?? 0n);
  const taxPaise =
    paise(tax) ??
    (componentTax > 0n
      ? componentTax
      : total !== null && base !== null
        ? total - base
        : null);
  const statedRates = new Set(fullRates.map(Math.round));
  const tableRate = labeledValue(
    "gst(?: tax)? rate",
    "\\d{1,3}(?:\\.\\d{1,2})?\\s*%",
  );
  if (tableRate && Number.parseFloat(tableRate) <= 100)
    statedRates.add(Math.round(Number.parseFloat(tableRate) * 100));
  if (centralRates.length === 1 && localRates.length === 1)
    statedRates.add(Math.round(centralRates[0] + localRates[0]));
  const unlabelledRates = new Set(
    lines
      .filter(
        (line) => !/\b(?:discount|retention|advance|interest)\b/i.test(line),
      )
      .flatMap((line) =>
        [...line.matchAll(/\b(\d{1,3}(?:\.\d{1,3})?)\s*%/g)].map((match) =>
          Number(match[1]),
        ),
      ),
  );
  const warnings: string[] = [];
  let rate: number | undefined;
  const mixedRates =
    statedRates.size > 1 ||
    centralRates.length > 1 ||
    localRates.length > 1 ||
    (!statedRates.size && unlabelledRates.size > 1);
  if (mixedRates) {
    warnings.push(
      "Multiple percentages were found. Confirm the GST rate and record separate entries for different GST rates.",
    );
  } else if (statedRates.size === 1) {
    rate = [...statedRates][0];
  } else if (
    base !== null &&
    base > 0n &&
    taxPaise !== null &&
    taxPaise >= 0n
  ) {
    const matches = knownRates.filter((candidate) => {
      const expected = totalTax(
        invoiceAmounts(base, candidate, supply !== "intra", false).tax,
      );
      return expected >= taxPaise - 2n && expected <= taxPaise + 2n;
    });
    if (matches.length === 1) rate = matches[0];
  }
  if (rate !== undefined && taxPaise !== null && base !== null) {
    const expected = totalTax(
      invoiceAmounts(base, rate, supply !== "intra", false).tax,
    );
    if (expected < taxPaise - 2n || expected > taxPaise + 2n) {
      rate = undefined;
      warnings.push(
        "The extracted GST rate and totals do not reconcile. Check the invoice before saving.",
      );
    }
  }
  // A gross amount must travel with its inclusive flag as a single prefill.
  const hasBase = base !== null && base > 0n;
  const hasGst = (taxPaise ?? 0n) > 0n || (rate ?? 0) > 0;
  const inclusiveAmount =
    total !== null && total > 0n && (hasGst || !hasBase)
      ? gross
      : total === null && hasBase && taxPaise !== null && taxPaise > 0n
        ? rupees(base + taxPaise).replace(/[₹,]/g, "")
        : undefined;
  const fields: InvoiceFields = {
    invoice,
    date,
    referenceName: type === "SALE" ? buyer : supplier,
    amount: inclusiveAmount ?? (hasBase ? taxable : undefined),
    includesGst: inclusiveAmount ? true : hasBase ? false : undefined,
    rate: rate === undefined ? undefined : String(rate / 100),
    supply,
    suggestedItems: suggestedItems(columns),
  };
  return {
    fields,
    warnings,
    details: {
      invoice,
      invoiceDate: date,
      buyer,
      supplier,
      gstins,
      placeOfSupply,
      taxable,
      gross,
      igst,
      cgst,
      stateTax,
      tax,
    },
  };
}
