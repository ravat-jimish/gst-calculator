export type BusinessAccess = {
  owner: boolean;
  permissions: string[] | null;
  limits: Record<string, number | null>;
  plan: string | null;
  agreementPending: boolean;
  billingPastDue?: boolean;
};
export function isAllowedDuringPendingAgreement(key: string) {
  return (
    key.endsWith(".view") ||
    /\.(export|export_csv|download|share|print)$/.test(key) ||
    (key.startsWith("reports.") && key.endsWith(".email"))
  );
}
export function permits(access: BusinessAccess | undefined, key: string) {
  const restricted = !!access?.agreementPending || !!access?.billingPastDue;
  return (
    !!access &&
    (!restricted || isAllowedDuringPendingAgreement(key)) &&
    (access.permissions === null ||
      access.permissions.includes(key) ||
      (access.owner &&
        [
          "business.users.view",
          "business.roles.view",
          "business.audit.view",
        ].includes(key)))
  );
}

export function invoicePermission(type: string, action: string) {
  return (type === "PURCHASE" ? "purchase" : "sales") + ".invoice." + action;
}

export const reportPermissions: Record<string, string> = {
  customerLedger: "reports.customer_ledger",
  supplierLedger: "reports.supplier_ledger",
  balances: "reports.balances",
  statement: "reports.statement",
  confirmation: "reports.balance_confirmation",
  receivables: "reports.receivables",
  payables: "reports.payables",
  sales: "reports.sales_purchases",
  cash: "reports.cash_flow",
  accountLedger: "reports.account_ledger",
  period: "reports.gst_period",
  inventory: "reports.inventory",
  gstOverview: "gst.overview",
  gstOutput: "gst.output",
  gstInput: "gst.input",
  gstParties: "gst.parties",
  gstSettlement: "gst.settlement",
  gstReview: "gst.review",
  gstPreparation: "gst.filing.gstr1",
};
