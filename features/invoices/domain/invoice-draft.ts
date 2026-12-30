export const maxInvoiceBytes = 10 * 1024 * 1024;
export const invoiceRateOptions = ["0", "5", "18", "0.25", "1.5", "3", "40"];

export type InvoiceFields = {
  suggestedItems?: {
    description: string;
    hsn: string;
    quantity: string;
    price: string;
    rate: string;
  }[];
  invoice?: string;
  date?: string;
  referenceName?: string;
  amount?: string;
  includesGst?: boolean;
  rate?: string;
  supply?: "intra" | "inter";
};
