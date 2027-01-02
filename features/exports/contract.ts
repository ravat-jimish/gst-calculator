import type {
  InvoiceDraft,
  InvoiceTemplate,
} from "@/features/invoices/domain/invoice";
import type { BarcodeFormat } from "@/features/inventory/barcodes/barcode-encoding";
import type { LabelObject } from "@/features/inventory/barcodes/barcode-canvas";

export type Filters = Record<string, string>;
export type FileAction = "print" | "download" | "export_csv";
export type ReportRequest = {
  kind: "report";
  feature: string;
  action: FileAction;
  generator: boolean;
  filters: Filters;
};
export type InvoiceRequest = {
  kind: "invoice";
  type: "SALE" | "PURCHASE";
  action: "share" | "download";
  invoiceId?: string;
  preview?: {
    draft: InvoiceDraft;
    template: InvoiceTemplate;
    editingId?: string;
  };
};
export type LabelRequest = {
  kind: "barcode";
  itemId: string;
  code: string;
  format: BarcodeFormat;
  objects: LabelObject[];
  showCode: boolean;
  print: {
    width: number;
    height: number;
    paperWidth: number;
    paperHeight: number;
    margin: number;
    gap: number;
    copies: number;
  };
};
export type FileRequest = ReportRequest | InvoiceRequest | LabelRequest;
export type ExportFile = { name: string; bytes: Uint8Array };
