import type { PeriodKind } from "./period";

export const viewLabels = {
  dashboard: "Dashboard",
  sales: "Sales",
  purchases: "Purchases",
  gst: "GST Summary",
  reports: "Reports",
  invoice: "Invoices",
  payments: "Payments",
  items: "Inventory",
  "payment-history": "Payment history",
  "payment-accounts": "Accounts",
  settings: "Settings",
};

export const inventoryPath = "/inventory";
export const invoiceSettingsPath = "/settings/invoices";

export type View = keyof typeof viewLabels;

export const invoiceSectionLabels = {
  create: "Invoices",
  customers: "Customers",
  suppliers: "Suppliers",
};
export type InvoiceSection = keyof typeof invoiceSectionLabels;

export function invoiceSectionUrl(
  section: InvoiceSection,
  business?: string,
  month?: string,
  period?: PeriodKind,
) {
  return workspacePath("invoice", undefined, section) ?? "/invoices";
}

export const settingsLabels = {
  profile: "Profile",
  business: "Business",
  security: "Security",
  invoices: "Configure Invoice",
  team: "Business team",
  subscription: "Subscription",
};
export type SettingsSection = keyof typeof settingsLabels;

type WorkspaceRoute = {
  view: View;
  section?: SettingsSection;
  invoiceSection?: InvoiceSection;
  startInvoice?: string;
  invoiceType?: string;
  edit?: string;
  drafts?: string;
  recordPayment?: string;
  openOnly?: string;
  details?: string;
  security?: string;
};
const workspaceRoutes: Readonly<Record<string, WorkspaceRoute>> = {
  "/gst-ledger/sales": { view: "sales" },
  "/gst-ledger/purchases": { view: "purchases" },
  "/invoices/drafts": {
    view: "invoice",
    invoiceSection: "create",
    drafts: "1",
  },
  "/invoices/new/sale": {
    view: "invoice",
    invoiceSection: "create",
    startInvoice: "new",
    invoiceType: "SALE",
  },
  "/invoices/new/purchase": {
    view: "invoice",
    invoiceSection: "create",
    startInvoice: "new",
    invoiceType: "PURCHASE",
  },
  "/payments/record": { view: "payments", recordPayment: "1" },
  "/payments/outstanding": { view: "payments", openOnly: "1" },
  "/payments/sale": { view: "payments", invoiceType: "SALE" },
  "/payments/purchase": { view: "payments", invoiceType: "PURCHASE" },
  "/payments/outstanding/sales": {
    view: "payments",
    invoiceType: "SALE",
    openOnly: "1",
  },
  "/payments/outstanding/purchases": {
    view: "payments",
    invoiceType: "PURCHASE",
    openOnly: "1",
  },
  "/settings/security/email": {
    view: "settings",
    section: "security",
    security: "email",
  },
  "/settings/security/phone": {
    view: "settings",
    section: "security",
    security: "phone",
  },
  "/settings/security/password": {
    view: "settings",
    section: "security",
    security: "password",
  },
  [inventoryPath]: { view: "items" },
  "/invoices": { view: "invoice", invoiceSection: "create" },
  "/invoices/new": {
    view: "invoice",
    invoiceSection: "create",
    startInvoice: "new",
  },
  "/payments": { view: "payments" },
  "/payments/history": { view: "payment-history" },
  "/payments/accounts": { view: "payment-accounts" },
  "/reports": { view: "reports" },
  "/gst-ledger": { view: "gst" },
  "/customers": { view: "invoice", invoiceSection: "customers" },
  "/suppliers": { view: "invoice", invoiceSection: "suppliers" },
  "/settings": { view: "settings", section: "profile" },
  "/settings/subscription": { view: "settings", section: "subscription" },
  "/settings/team": { view: "settings", section: "team" },
  "/settings/business": { view: "settings", section: "business" },
  "/settings/security": { view: "settings", section: "security" },
  [invoiceSettingsPath]: { view: "settings", section: "invoices" },
};

export function matchWorkspacePath(path: string) {
  if (path === "/invoices/configure")
    return workspaceRoutes[invoiceSettingsPath];
  if (Object.hasOwn(workspaceRoutes, path)) return workspaceRoutes[path];
  const invoice = /^\/invoices\/([^/]+)(\/edit)?$/.exec(path);
  const payment = /^\/payments\/record\/([^/]+)$/.exec(path);
  const business = /^\/settings\/business\/([^/]+)(\/edit)?$/.exec(path);
  try {
    if (invoice)
      return {
        view: "invoice",
        invoiceSection: "create",
        startInvoice: decodeURIComponent(invoice[1]),
        ...(invoice[2] ? { edit: "1" } : {}),
      } satisfies WorkspaceRoute;
    if (payment)
      return {
        view: "payments",
        recordPayment: decodeURIComponent(payment[1]),
      } satisfies WorkspaceRoute;
    if (business)
      return {
        view: "settings",
        section: "business",
        details: decodeURIComponent(business[1]),
        ...(business[2] ? { edit: "1" } : {}),
      } satisfies WorkspaceRoute;
  } catch {
    return undefined;
  }
}

export function newInvoiceUrl(type?: string) {
  return type === "SALE"
    ? "/invoices/new/sale"
    : type === "PURCHASE"
      ? "/invoices/new/purchase"
      : "/invoices/new";
}

export function invoiceDetailUrl(id: string, edit = false) {
  return "/invoices/" + encodeURIComponent(id) + (edit ? "/edit" : "");
}

export function paymentRecordUrl(id = "1") {
  return id === "1"
    ? "/payments/record"
    : "/payments/record/" + encodeURIComponent(id);
}

export function outstandingPaymentsUrl(type: string) {
  return type === "SALE"
    ? "/payments/outstanding/sales"
    : type === "PURCHASE"
      ? "/payments/outstanding/purchases"
      : "/payments/outstanding";
}

export function workspaceDestination(
  view: View,
  query: Record<string, string | undefined>,
  route?: WorkspaceRoute,
) {
  if (view === "invoice" && query.invoiceSection === "configure")
    return invoiceSettingsPath;
  const section = Object.hasOwn(settingsLabels, query.section ?? "")
    ? (query.section as SettingsSection)
    : undefined;
  const invoiceSection = Object.hasOwn(
    invoiceSectionLabels,
    query.invoiceSection ?? "",
  )
    ? (query.invoiceSection as InvoiceSection)
    : "create";
  if (view === "invoice" && invoiceSection === "create") {
    if (query.startInvoice === "new") return newInvoiceUrl(query.invoiceType);
    if (query.startInvoice)
      return invoiceDetailUrl(
        query.startInvoice,
        query.edit === "1" || !route?.startInvoice,
      );
    if (query.drafts === "1") return "/invoices/drafts";
  }
  if (view === "payments") {
    if (query.recordPayment) return paymentRecordUrl(query.recordPayment);
    if (query.openOnly === "1")
      return outstandingPaymentsUrl(query.invoiceType ?? "");
    if (query.invoiceType === "SALE" || query.invoiceType === "PURCHASE")
      return "/payments/" + query.invoiceType.toLowerCase();
  }
  if (view === "settings" && section === "business" && query.details) {
    return (
      "/settings/business/" +
      encodeURIComponent(query.details) +
      (query.edit === "1" ? "/edit" : "")
    );
  }
  if (
    view === "settings" &&
    section === "security" &&
    Object.hasOwn(securityLabels, query.security ?? "")
  ) {
    return "/settings/security/" + query.security;
  }
  return workspacePath(view, section, invoiceSection);
}

export function workspacePath(
  view: View,
  section?: SettingsSection,
  invoiceSection?: InvoiceSection,
) {
  if (view === "dashboard") return "/";
  return Object.entries(workspaceRoutes).find(
    ([, route]) =>
      route.view === view &&
      !route.startInvoice &&
      !route.invoiceType &&
      !route.recordPayment &&
      !route.openOnly &&
      !route.drafts &&
      !route.security &&
      route.section ===
        (view === "settings" ? (section ?? "profile") : undefined) &&
      route.invoiceSection ===
        (view === "invoice" ? (invoiceSection ?? "create") : undefined),
  )?.[0];
}

export function viewUrl(
  view: View,
  _business = "",
  _month = "",
  section?: SettingsSection,
  _period: PeriodKind = "monthly",
) {
  return workspacePath(view, section) ?? "/";
}

export const securityLabels = {
  email: "Email sign-in",
  phone: "Phone sign-in",
  password: "Password",
};

export function workspaceTitle(query: {
  view?: string;
  section?: string;
  security?: string;
  details?: string;
  edit?: string;
  invoiceSection?: string;
}) {
  const view = Object.hasOwn(viewLabels, query.view ?? "")
    ? (query.view as View)
    : "dashboard";
  if (
    view === "invoice" &&
    "startInvoice" in query &&
    query.startInvoice === "new"
  )
    return "New invoice | LekhaVahi";
  if (
    view === "invoice" &&
    Object.hasOwn(invoiceSectionLabels, query.invoiceSection ?? "")
  ) {
    return `${invoiceSectionLabels[query.invoiceSection as InvoiceSection]} | LekhaVahi`;
  }
  if (view !== "settings") return `${viewLabels[view]} | LekhaVahi`;
  const section = Object.hasOwn(settingsLabels, query.section ?? "")
    ? (query.section as SettingsSection)
    : "profile";
  if (section === "invoices" || section === "subscription")
    return `${settingsLabels[section]} | LekhaVahi`;
  if (section === "business" && query.details)
    return `${query.edit === "1" ? "Edit business" : "Business details"} | LekhaVahi`;
  if (
    section === "security" &&
    Object.hasOwn(securityLabels, query.security ?? "")
  ) {
    return `${securityLabels[query.security as keyof typeof securityLabels]} | LekhaVahi`;
  }
  return `${settingsLabels[section]} settings | LekhaVahi`;
}
