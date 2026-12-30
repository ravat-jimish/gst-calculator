import { brandName } from "./brand";

const dayMs = 86_400_000;

function normalized(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "");
}

function segment(value: string) {
  return normalized(value)
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

export function businessAbbreviation(name: string) {
  const words = normalized(name).match(/[\p{L}\p{N}]+/gu) ?? [];
  const abbreviation =
    words.length === 1
      ? words[0]
      : words
          .map((word) =>
            /^[A-Z0-9]{1,4}$/.test(word) ? word : Array.from(word)[0],
          )
          .join("");
  return (
    Array.from(segment(abbreviation)).slice(0, 16).join("") ||
    brandName.toUpperCase()
  );
}

export function lastDayOfPeriod(endExclusive: string) {
  return new Date(Date.parse(endExclusive) - dayMs).toISOString().slice(0, 10);
}

export function documentName(
  business: string,
  purpose: string,
  from: string,
  to = from,
  detail?: string,
) {
  const label = [
    segment(purpose) || "DOCUMENT",
    detail
      ? Array.from(segment(detail)).slice(0, 48).join("").replace(/-$/, "")
      : "",
  ]
    .filter(Boolean)
    .join("-");
  return `${businessAbbreviation(business)}-${label}-${from}${to !== from ? "_TO_" + to : ""}`;
}

export function invoiceDocumentName(
  business: string,
  type: "SALE" | "PURCHASE",
  number: string,
  date: string,
) {
  return documentName(
    business,
    type === "SALE" ? "SALES-INVOICE" : "PURCHASE-INVOICE",
    date,
    date,
    number,
  );
}
