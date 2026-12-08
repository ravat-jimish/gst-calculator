import type { BusinessDetails } from "./business";
import type { InvoiceRecord } from "../app/invoice-builder";
import type { CatalogItem } from "../app/item-actions";
import type { DirectoryParty, TradingPartyKind } from "../app/trading-party-actions";
import type { Receipt } from "./receivables";

export const cachedItemSelect = { id: true, name: true, description: true, hsnSac: true, unit: true, basePricePaise: true, gstRateBps: true } as const;
export const cachedPartySelect = { id: true, name: true, gstin: true, address: true } as const;

export type LedgerProfile = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  contactPhone: string | null;
  jobTitle: string | null;
  phoneNumber: string | null;
  phoneNumberVerified: boolean | null;
  hasPassword: boolean;
};

const entryFields = {
  id: true, businessId: true, type: true, invoice: true, referenceName: true,
  date: true, createdAt: true, taxablePaise: true, inclusivePaise: true, rateBps: true,
  interstate: true, claimCredit: true,
} as const;

export type CachedEntry = {
  id: string; businessId: string; type: "SALE" | "PURCHASE"; invoice: string; referenceName: string | null;
  date: Date; createdAt: Date; taxablePaise: bigint; inclusivePaise: bigint | null;
  rateBps: number; interstate: boolean; claimCredit: boolean; hasInvoicePdf: boolean;
};

export const cachedEntrySelect = { ...entryFields, invoiceDocument: true } as const;
export const cachedBusinessSelect = {
  id: true, name: true, gstin: true, ownerName: true, address: true, constitution: true,
} as const;
export const cachedOpeningSelect = { businessId: true, month: true, igst: true, cgst: true, state: true } as const;

export function toCachedEntry({ invoiceDocument, ...entry }: Omit<CachedEntry, "hasInvoicePdf"> & { invoiceDocument: unknown }): CachedEntry {
  return { ...entry, hasInvoicePdf: invoiceDocument != null };
}

export type CachedOpening = { businessId: string; month: string; igst: bigint; cgst: bigint; state: bigint };
export type LedgerSnapshot = {
  owner: LedgerProfile;
  expiresAt: number;
  businesses: BusinessDetails[];
  entries: CachedEntry[];
  openings: CachedOpening[];
  invoices: InvoiceRecord[];
  items: CatalogItem[];
  contacts: (DirectoryParty & { kind: TradingPartyKind })[];
  receipts: Receipt[];
};

export type LedgerChange =
  | { kind: "business"; value: BusinessDetails }
  | { kind: "entry"; value: CachedEntry; invoice?: InvoiceRecord; receipt?: Receipt }
  | { kind: "invoice"; value: InvoiceRecord; receipt?: Receipt }
  | { kind: "receipt"; value: Receipt }
  | { kind: "item"; value: CatalogItem }
  | { kind: "delete-item"; id: string }
  | { kind: "contact"; directory: TradingPartyKind; value: DirectoryParty }
  | { kind: "delete-contact"; directory: TradingPartyKind; id: string }
  | { kind: "opening"; value: CachedOpening }
  | { kind: "profile"; value: Partial<Omit<LedgerProfile, "id">> };

export type LedgerWrite = string | { change: LedgerChange; destination?: string };
