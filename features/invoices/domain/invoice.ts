import type { InvoiceBank, PaymentFooter } from "./invoice-footer";
import { palette } from "@/lib/palette";
import {
  decimalToHundredths,
  emptyTax,
  heads,
  invoiceAmounts,
  totalTax,
} from "@/lib/gst";

export const invoiceSupplyRegions = {
  States: [
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhattisgarh",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
  ],
  "Union territories": [
    "Andaman and Nicobar Islands",
    "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi",
    "Jammu and Kashmir",
    "Ladakh",
    "Lakshadweep",
    "Puducherry",
  ],
} as const;

const supplyStateCodes: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  Punjab: "03",
  Chandigarh: "04",
  Uttarakhand: "05",
  Haryana: "06",
  Delhi: "07",
  Rajasthan: "08",
  "Uttar Pradesh": "09",
  Bihar: "10",
  Sikkim: "11",
  "Arunachal Pradesh": "12",
  Nagaland: "13",
  Manipur: "14",
  Mizoram: "15",
  Tripura: "16",
  Meghalaya: "17",
  Assam: "18",
  "West Bengal": "19",
  Jharkhand: "20",
  Odisha: "21",
  Chhattisgarh: "22",
  "Madhya Pradesh": "23",
  Gujarat: "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  Maharashtra: "27",
  Karnataka: "29",
  Goa: "30",
  Lakshadweep: "31",
  Kerala: "32",
  "Tamil Nadu": "33",
  Puducherry: "34",
  "Andaman and Nicobar Islands": "35",
  Telangana: "36",
  "Andhra Pradesh": "37",
  Ladakh: "38",
};

export function invoiceSupplyLabel(region: string) {
  const code = Object.hasOwn(supplyStateCodes, region)
    ? supplyStateCodes[region]
    : undefined;
  return code ? region + " (" + code + ")" : region;
}

export const invoiceUnits = [
  ["NOS", "Numbers"],
  ["PCS", "Pieces"],
  ["PAC", "Packets"],
  ["BOX", "Boxes"],
  ["KGS", "Kilograms"],
  ["GMS", "Grams"],
  ["LTR", "Litres"],
  ["MTR", "Metres"],
  ["SET", "Sets"],
  ["PRS", "Pairs"],
  ["OTH", "Other / service"],
] as const;

export const invoiceTemplates = {
  custom: {
    label: "Custom",
    accent: palette.forest,
    description: "Your business accent colour and a clean layout.",
  },
  classic: {
    label: "Classic",
    accent: palette.carbon,
    description: "Carbon headings and a neutral table header.",
  },
  modern: {
    label: "Modern",
    accent: palette.jade,
    description: "Jade accent line and a lightly tinted table header.",
  },
  minimal: {
    label: "Minimal",
    accent: palette.forest,
    description: "Green headings and an unfilled table header.",
  },
} as const;
export type InvoiceTemplate = keyof typeof invoiceTemplates;

export type InvoiceParty = {
  name: string;
  gstin: string;
  address: string;
  customerId?: string;
  supplierId?: string;
};
export type InvoiceLine = {
  id: number;
  description: string;
  hsn: string;
  quantity: string;
  unit: string;
  price: string;
  rate: string;
  catalogItemId?: string;
  stockQuantity?: string;
};
export type InvoiceDraft = {
  type: "SALE" | "PURCHASE";
  number: string;
  date: string;
  dueDate?: string;
  business: InvoiceParty;
  client: InvoiceParty;
  interstate: boolean;
  placeOfSupply: string;
  reverseCharge: boolean;
  deliveryAddress?: string;
  signatureImage?: string;
  bankDetails?: InvoiceBank;
  footerAccountId?: string;
  paymentFooter?: PaymentFooter;
  postedToGst?: boolean;
  claimCredit?: boolean;
  trackStock?: boolean;
  stockDate?: string;
  allowNegativeStock?: boolean;
  notes?: string;
  format?: InvoiceFormat;
  lines: InvoiceLine[];
};

export function invoiceDecimal(value: string) {
  return decimalToHundredths(value.replace(/^\./, "0."));
}

export function invoiceQuantity(value: string) {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(value.replace(/^\./, "0."));
  return match
    ? BigInt(match[1]) * 1000n + BigInt((match[2] ?? "").padEnd(3, "0"))
    : 0n;
}

export function calculateInvoice(draft: InvoiceDraft) {
  const tax = emptyTax();
  let taxable = 0n;
  const lines = draft.lines.map((line) => {
    const quantity = invoiceQuantity(line.quantity);
    const price = invoiceDecimal(line.price) ?? 0n;
    const rate = invoiceDecimal(line.rate) ?? 0n;
    const base = (quantity * price + 500n) / 1000n;
    const calculated = invoiceAmounts(
      base,
      rate <= 10000n ? Number(rate) : 0,
      draft.interstate,
      false,
    );
    for (const head of heads) tax[head] += calculated.tax[head];
    taxable += calculated.taxablePaise;
    return {
      ...line,
      ...calculated,
      totalPaise: draft.reverseCharge
        ? calculated.taxablePaise
        : calculated.totalPaise,
    };
  });
  return {
    lines,
    tax,
    taxable,
    total: taxable + (draft.reverseCharge ? 0n : totalTax(tax)),
  };
}

export function invoiceParties(draft: InvoiceDraft) {
  return draft.type === "SALE"
    ? { supplier: draft.business, recipient: draft.client }
    : { supplier: draft.client, recipient: draft.business };
}

export function invoiceDisplayDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value + "T00:00:00Z"));
}

export function invoiceTotalRows(
  totals: ReturnType<typeof calculateInvoice>,
  reverseCharge: boolean,
) {
  return [
    ["Taxable value", totals.taxable],
    ["CGST", totals.tax.cgst],
    ["SGST / UTGST", totals.tax.state],
    ["IGST", totals.tax.igst],
    [
      reverseCharge ? "GST under reverse charge" : "Total GST",
      totalTax(totals.tax),
    ],
    ["Invoice total", totals.total],
  ] as const;
}

export const invoiceCurrencies = {
  INR: "Indian rupee",
  USD: "US dollar",
  EUR: "Euro",
  GBP: "British pound",
} as const;
export type InvoiceCurrency = keyof typeof invoiceCurrencies;
export type InvoiceFormat = {
  currency: InvoiceCurrency;
  grouping: "indian" | "international";
  paper: "a4" | "letter";
  delivery: "download" | "share";
  customAccent?: string;
};
export type InvoiceNumbering = {
  prefix: string;
  suffix: string;
  startsAt: number;
  nextNumber: number;
  autoIncrement: boolean;
};
export type InvoicePreferences = InvoiceFormat & {
  template: InvoiceTemplate;
  salesNumbering: InvoiceNumbering;
  purchaseNumbering: InvoiceNumbering;
  notes: string;
  gstReportingPeriod?: "monthly" | "quarterly";
  signatureImage?: string;
  bankDetails?: InvoiceBank;
  defaultPaymentAccountId?: string;
};
const defaultNumbering: InvoiceNumbering = {
  prefix: "",
  suffix: "",
  startsAt: 1,
  nextNumber: 1,
  autoIncrement: false,
};
export const invoiceDefaults: InvoicePreferences = {
  currency: "INR",
  grouping: "indian",
  paper: "a4",
  delivery: "download",
  template: "modern",
  salesNumbering: { ...defaultNumbering },
  purchaseNumbering: { ...defaultNumbering },
  notes: "",
};

export function formatInvoiceAmount(
  paise: bigint,
  format: InvoiceFormat = invoiceDefaults,
  withCurrency = true,
) {
  const locale = format.grouping === "indian" ? "en-IN" : "en-US";
  const amount =
    new Intl.NumberFormat(locale).format(paise / 100n) +
    "." +
    String(paise % 100n).padStart(2, "0");
  if (withCurrency) {
    const sign =
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: format.currency,
      })
        .formatToParts(0)
        .find(({ type }) => type === "currency")?.value ?? format.currency;
    return sign + amount;
  }
  return amount;
}

export function invoiceNumberingKey(type: InvoiceDraft["type"]) {
  return type === "SALE" ? "salesNumbering" : "purchaseNumbering";
}

export function configuredInvoiceNumber(
  preferences: InvoiceNumbering,
  type: InvoiceDraft["type"],
  index = preferences.nextNumber,
) {
  return (
    (preferences.prefix || (type === "SALE" ? "S-" : "P-")) +
    index +
    preferences.suffix
  );
}

export function invoiceAccent(
  template: InvoiceTemplate,
  format?: InvoiceFormat,
) {
  return template === "custom"
    ? (format?.customAccent ?? invoiceTemplates.custom.accent)
    : invoiceTemplates[template].accent;
}
