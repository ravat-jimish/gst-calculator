import type { InvoicePreferences } from "@/features/invoices/domain/invoice";
import type { BusinessDetails } from "./business";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import type { CatalogItem } from "@/features/inventory/items/item-data";
import type {
  DirectoryParty,
  TradingPartyKind,
} from "@/features/contacts/trading-party-actions";
import type { Receipt } from "@/features/payments/receivables";
import type {
  Account,
  StandaloneEntry,
} from "@/features/payments/accounts/model";
import type { Movement } from "@/features/inventory/stock/stock-calculations";

export const cachedPartySelect = {
  id: true,
  name: true,
  gstin: true,
  address: true,
} as const;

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
  id: true,
  businessId: true,
  type: true,
  invoice: true,
  referenceName: true,
  date: true,
  createdAt: true,
  taxablePaise: true,
  inclusivePaise: true,
  rateBps: true,
  interstate: true,
  claimCredit: true,
} as const;

export type CachedEntry = {
  id: string;
  businessId: string;
  type: "SALE" | "PURCHASE";
  invoice: string;
  referenceName: string | null;
  date: Date;
  createdAt: Date;
  taxablePaise: bigint;
  inclusivePaise: bigint | null;
  rateBps: number;
  interstate: boolean;
  claimCredit: boolean;
  hasInvoicePdf: boolean;
};

export const cachedEntrySelect = {
  ...entryFields,
  invoiceDocument: true,
} as const;
export const cachedBusinessSelect = {
  id: true,
  name: true,
  gstin: true,
  ownerName: true,
  address: true,
  constitution: true,
} as const;
export const cachedOpeningSelect = {
  businessId: true,
  month: true,
  igst: true,
  cgst: true,
  state: true,
} as const;

export function toCachedEntry({
  invoiceDocument,
  ...entry
}: Omit<CachedEntry, "hasInvoicePdf"> & {
  invoiceDocument: unknown;
}): CachedEntry {
  return { ...entry, hasInvoicePdf: invoiceDocument != null };
}

export type CachedOpening = {
  businessId: string;
  month: string;
  igst: bigint;
  cgst: bigint;
  state: bigint;
};
export type BusinessLedgerData = {
  entries: CachedEntry[];
  memberItems: CatalogItem[];
  memberContacts: (DirectoryParty & { kind: TradingPartyKind })[];
  openings: CachedOpening[];
  invoices: InvoiceRecord[];
  receipts: Receipt[];
  paymentAccounts: Account[];
  standaloneEntries: StandaloneEntry[];
  stockMovements: Movement[];
  stockLevels: { businessId: string; itemId: string; reorderAtMilli: bigint }[];
};

export type LedgerSnapshot = {
  owner: LedgerProfile;
  access: Record<
    string,
    import("@/features/business-team/permissions").BusinessAccess
  >;
  expiresAt: number;
  businesses: BusinessDetails[];
  suspendedBusinessCount?: number;
  invoicePreferences: Record<string, InvoicePreferences>;
};

export type LedgerChange =
  | {
      kind: "invoice-preferences";
      businessId: string;
      value: InvoicePreferences;
    }
  | { kind: "business"; value: BusinessDetails }
  | {
      kind: "entry";
      value: CachedEntry;
      invoice?: InvoiceRecord;
      receipt?: Receipt;
      movements?: Movement[];
    }
  | {
      kind: "invoice";
      value: InvoiceRecord;
      receipt?: Receipt;
      movements?: Movement[];
    }
  | {
      kind: "stock";
      movements: Movement[];
      level?: { businessId: string; itemId: string; reorderAtMilli: bigint };
    }
  | { kind: "discard-draft"; id: string }
  | { kind: "receipt"; value: Receipt }
  | { kind: "payment-accounts"; businessId: string; value: Account[] }
  | { kind: "standalone-entry"; businessId: string; value: StandaloneEntry }
  | { kind: "item"; value: CatalogItem }
  | { kind: "delete-item"; id: string }
  | { kind: "contact"; directory: TradingPartyKind; value: DirectoryParty }
  | { kind: "delete-contact"; directory: TradingPartyKind; id: string }
  | { kind: "opening"; value: CachedOpening }
  | { kind: "profile"; value: Partial<Omit<LedgerProfile, "id">> };

export type LedgerWrite =
  | string
  | {
      change: LedgerChange;
      destination?: string;
      selection?: {
        businessId: string;
        month: string;
        period: import("./period").PeriodKind;
      };
    };
