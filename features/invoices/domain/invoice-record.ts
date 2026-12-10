import type { InvoiceDraft, InvoiceTemplate } from "./invoice";

export type InvoiceRecord = {
  id: string;
  businessId: string;
  draft: InvoiceDraft;
  template: InvoiceTemplate;
  status: "draft" | "saved";
  ledgerSource?: { entryId: string; hasPdf: boolean; total: bigint };
};
