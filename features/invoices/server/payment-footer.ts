import type { Prisma } from "@/generated/prisma/client";
import {
  permits,
  type BusinessAccess,
} from "@/features/business-team/permissions";
import {
  detailFields,
  missingDetails,
  parseDetails,
} from "@/features/payments/accounts/details";
import type { InvoiceDraft } from "../domain/invoice";
import type { InvoiceBank, PaymentFooter } from "../domain/invoice-footer";

export type FooterOption = {
  id: string;
  name: string;
  kind: string;
  currency: string;
  error?: string;
  footer?: PaymentFooter;
};

export async function paymentOptions(
  tx: Prisma.TransactionClient,
  businessId: string,
  access: BusinessAccess,
  id?: string,
): Promise<FooterOption[]> {
  if (!permits(access, "payments.accounts.view")) return [];
  const accounts = await tx.paymentAccount.findMany({
    where: { businessId, archived: false, id },
    select: { id: true, name: true, currency: true, kind: true, details: true },
    orderBy: { name: "asc" },
  });
  return accounts.flatMap(({ details, ...account }) => {
    const { kind, name, currency } = account;
    if (kind === "CASH") return [account];
    if (
      !Object.hasOwn(detailFields, kind) ||
      (kind === "UPI" &&
        (currency !== "INR" || !permits(access, "payments.accounts.qr.print")))
    )
      return [];
    const form = new FormData();
    for (const { key } of detailFields[kind]) {
      const value = (details as Record<string, unknown> | null)?.[key];
      if (typeof value === "string") form.set(key, value);
    }
    const values = parseDetails(kind, form);
    if (typeof values === "string") return [{ ...account, error: values }];
    const missing = missingDetails(kind, values);
    if (missing.length)
      return [{ ...account, error: "Missing " + missing.join(", ") }];
    const footer: PaymentFooter = {
      name,
      rows: detailFields[kind].map(({ key, label }) => [label, values[key]]),
    };
    if (kind === "UPI") footer.upiId = values.upiId;
    return [{ ...account, footer }];
  });
}

export async function invoicePaymentAccount(
  tx: Prisma.TransactionClient,
  businessId: string,
  access: BusinessAccess,
  id: string,
  currency: string,
) {
  const [account] = await paymentOptions(tx, businessId, access, id);
  if (!account || account.currency !== currency)
    return "Choose an active payment account for this business and currency.";
  if (account.error) return account.name + " · " + account.error;
  return account;
}

export async function resolvePaymentFooter(
  tx: Prisma.TransactionClient,
  businessId: string,
  access: BusinessAccess,
  draft: InvoiceDraft,
  configuredBank?: InvoiceBank,
  saved?: InvoiceDraft,
) {
  delete draft.paymentFooter;
  delete draft.bankDetails;
  if (draft.type !== "SALE") {
    delete draft.footerAccountId;
    return;
  }
  const id = draft.footerAccountId ?? "";
  const currency = draft.format?.currency ?? "INR";
  if (typeof id !== "string" || id.length > 128)
    return "Choose a valid invoice payment account.";
  if (
    saved &&
    (saved.footerAccountId ?? "") === id &&
    (saved.format?.currency ?? "INR") === currency
  ) {
    draft.paymentFooter = saved.paymentFooter;
    draft.bankDetails = saved.bankDetails;
    return;
  }
  if (!id) {
    draft.bankDetails = configuredBank;
    return;
  }
  const account = await invoicePaymentAccount(
    tx,
    businessId,
    access,
    id,
    currency,
  );
  if (typeof account === "string") return account;
  if (account.kind === "CASH") draft.bankDetails = configuredBank;
  else draft.paymentFooter = account.footer;
}
