import {
  formatInvoiceAmount,
  invoiceDefaults,
  type InvoiceCurrency,
} from "@/features/invoices/domain/invoice";
import {
  permits,
  type BusinessAccess,
} from "@/features/business-team/permissions";

export function canTransfer(access: BusinessAccess | undefined) {
  return (
    permits(access, "payments.accounts.view") &&
    permits(access, "payments.accounts.transfer") &&
    permits(access, "payments.receive.create") &&
    permits(access, "payments.pay.create")
  );
}

export const accountKinds = {
  CASH: "Cash",
  UPI: "UPI",
  BANK: "Bank account",
  WALLET: "Digital wallet",
  OTHER: "Other",
};
export const defaultAccounts = [
  { name: "Cash", kind: "CASH" },
  { name: "UPI", kind: "UPI" },
  { name: "Bank Account", kind: "BANK" },
];
export function accountLabel(account: { name: string; kind: string }) {
  const kind = accountKinds[account.kind as keyof typeof accountKinds];
  return !kind || account.name.toLowerCase() === kind.toLowerCase()
    ? account.name
    : account.name + " · " + kind;
}
export const accountSelect = {
  id: true,
  name: true,
  currency: true,
  kind: true,
  archived: true,
  updatedAt: true,
} as const;
export type Account = {
  id: string;
  name: string;
  currency: string;
  kind: string;
  archived: boolean;
  updatedAt: Date;
};
export type Movement = {
  id: string;
  date: string;
  createdAt: Date;
  amount: bigint;
  description: string;
  reference: string;
  manual: boolean;
  updatedAt?: Date;
};
export type AccountBook = Account & {
  movements: Movement[];
  missing: string[];
  details?: Record<string, string>;
  upiId?: string;
};
export type StandaloneEntry = Pick<
  Movement,
  "id" | "amount" | "date" | "description" | "reference"
> & {
  accountId: string;
};

export function money(amount: bigint, currency: string) {
  const text = formatInvoiceAmount(amount < 0n ? -amount : amount, {
    ...invoiceDefaults,
    currency: currency as InvoiceCurrency,
    grouping: currency === "INR" ? "indian" : "international",
  });
  return amount < 0n ? "-" + text : text;
}

export function accountLedger(movements: Movement[], from: string, to: string) {
  let opening = 0n,
    credit = 0n,
    debit = 0n;
  const rows = [];
  for (const row of movements) {
    if (row.date > to) continue;
    if (row.date < from) {
      opening += row.amount;
      continue;
    }
    if (row.amount > 0n) credit += row.amount;
    else debit -= row.amount;
    rows.push({ ...row, balance: opening + credit - debit });
  }
  return { opening, credit, debit, closing: opening + credit - debit, rows };
}

export function ledgerSummary(
  business: string,
  account: AccountBook,
  from: string,
  to: string,
  ledger: ReturnType<typeof accountLedger>,
) {
  const format = (value: bigint) => money(value, account.currency);
  return [
    business,
    account.name + " · " + account.currency,
    from + " to " + to,
    "Opening balance: " + format(ledger.opening),
    "Credits: " + format(ledger.credit),
    "Debits: " + format(ledger.debit),
    "Closing balance: " + format(ledger.closing),
  ];
}
