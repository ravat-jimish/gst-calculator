import type { InvoiceCurrency, InvoiceDraft, InvoiceFormat } from "./invoice";

export type PaymentFooter = {
  name: string;
  rows: [string, string][];
  upiId?: string;
};

export function paymentRows(draft: InvoiceDraft) {
  return draft.paymentFooter?.rows ?? invoiceBankRows(draft.bankDetails);
}

export function upiInstructions(name: string) {
  return (
    "Scan this UPI QR to pay " +
    name +
    ". Verify the recipient before confirming."
  );
}

export const businessSignatureNotice =
  "Computer-generated document. Authorised signature reproduced electronically.";

export const invoiceBankFields = {
  bank: "Bank name",
  account: "Account number",
  routing: "IFSC / routing code",
  branch: "Branch",
} as const;

export type InvoiceBank = Partial<
  Record<keyof typeof invoiceBankFields, string>
>;

export function invoiceBankRows(bank?: InvoiceBank) {
  return (Object.keys(invoiceBankFields) as (keyof InvoiceBank)[]).flatMap(
    (key) => (bank?.[key] ? [[invoiceBankFields[key], bank[key]]] : []),
  );
}

const small = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];
const international = [
  "",
  "thousand",
  "million",
  "billion",
  "trillion",
  "quadrillion",
  "quintillion",
];
const indian = [
  [10_000_000n, "crore"],
  [100_000n, "lakh"],
  [1000n, "thousand"],
] as const;
const currencyNames: Record<
  InvoiceCurrency,
  readonly [string, string, string, string]
> = {
  INR: ["rupee", "rupees", "paisa", "paise"],
  USD: ["dollar", "dollars", "cent", "cents"],
  EUR: ["euro", "euros", "cent", "cents"],
  GBP: ["pound", "pounds", "penny", "pence"],
};

function chunk(value: number): string {
  if (value < 20) return small[value];
  if (value < 100)
    return (
      tens[Math.floor(value / 10)] + (value % 10 ? "-" + small[value % 10] : "")
    );
  return (
    small[Math.floor(value / 100)] +
    " hundred" +
    (value % 100 ? " " + chunk(value % 100) : "")
  );
}

function words(value: bigint, useIndian: boolean): string {
  if (value < 1000n) return chunk(Number(value));
  if (useIndian) {
    const [size, label] = indian.find(([size]) => value >= size)!;
    return (
      words(value / size, true) +
      " " +
      label +
      (value % size ? " " + words(value % size, true) : "")
    );
  }
  const groups: string[] = [];
  for (let index = 0; value; index++, value /= 1000n) {
    const group = Number(value % 1000n);
    if (group)
      groups.unshift(
        [chunk(group), international[index]].filter(Boolean).join(" "),
      );
  }
  return groups.join(" ");
}

export function invoiceAmountInWords(amount: bigint, format?: InvoiceFormat) {
  const currency = format?.currency ?? "INR";
  const [one, many, minorOne, minorMany] = currencyNames[currency];
  const major = amount / 100n;
  const minor = amount % 100n;
  const phrase =
    words(major, (format?.grouping ?? "indian") === "indian") +
    " " +
    (major === 1n ? one : many) +
    (minor
      ? " and " +
        words(minor, false) +
        " " +
        (minor === 1n ? minorOne : minorMany)
      : "") +
    " only";
  return phrase[0].toUpperCase() + phrase.slice(1);
}
