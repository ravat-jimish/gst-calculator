import type { PeriodKind } from "./period";

export const viewLabels = {
  dashboard: "Dashboard",
  sales: "Sales",
  purchases: "Purchases",
  gst: "GST Summary",
  reports: "Reports",
  invoice: "Invoice Builder",
  payments: "Payments",
  items: "Items",
  "payment-history": "Payment history",
  settings: "Settings",
};

export type View = keyof typeof viewLabels;

export const invoiceSectionLabels = {
  create: "Invoices",
  configure: "Configure Invoice",
  customers: "Customers",
  suppliers: "Suppliers",
};
export type InvoiceSection = keyof typeof invoiceSectionLabels;

export function invoiceSectionUrl(section: InvoiceSection, business?: string, month?: string, period?: PeriodKind) {
  return viewUrl("invoice", business, month, undefined, period) + "&invoiceSection=" + section;
}

export const settingsLabels = { profile: "Profile", business: "Business", security: "Security" };
export type SettingsSection = keyof typeof settingsLabels;

export function viewUrl(view: View, business = "", month = "", section?: SettingsSection, period: PeriodKind = "monthly") {
  const params = new URLSearchParams({ view });
  if (business) params.set("business", business);
  if (month) params.set("month", month);
  if (period !== "monthly") params.set("period", period);
  if (view === "settings" && section) params.set("section", section);
  return `/?${params}`;
}

export function gstInvoiceEditUrl(type: "SALE" | "PURCHASE", business: string, month: string, entryId: string, period?: PeriodKind) {
  return viewUrl(type === "SALE" ? "sales" : "purchases", business, month, undefined, period) + `&editEntry=${encodeURIComponent(entryId)}#record-entry`;
}


export const securityLabels = { email: "Email sign-in", phone: "Phone sign-in", password: "Password" };

export function workspaceTitle(query: { view?: string; section?: string; security?: string; details?: string; edit?: string; invoiceSection?: string }) {
  const view = Object.hasOwn(viewLabels, query.view ?? "") ? query.view as View : "dashboard";
  if (view === "invoice" && Object.hasOwn(invoiceSectionLabels, query.invoiceSection ?? "")) {
    return `${invoiceSectionLabels[query.invoiceSection as InvoiceSection]} | GST Ledger`;
  }
  if (view !== "settings") return `${viewLabels[view]} | GST Ledger`;
  const section = Object.hasOwn(settingsLabels, query.section ?? "") ? query.section as SettingsSection : "profile";
  if (section === "business" && query.details) return `${query.edit === "1" ? "Edit business" : "Business details"} | GST Ledger`;
  if (section === "security" && Object.hasOwn(securityLabels, query.security ?? "")) {
    return `${securityLabels[query.security as keyof typeof securityLabels]} | GST Ledger`;
  }
  return `${settingsLabels[section]} settings | GST Ledger`;
}
