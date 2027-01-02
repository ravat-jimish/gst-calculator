import type { Prisma } from "@/generated/prisma/client";
import type { BusinessAccess } from "@/features/business-team/permissions";
import type { ReportRequest } from "@/features/exports/contract";
import { documentName } from "@/lib/document-name";
import { validDate, todayInIndia } from "@/lib/period";
import { financialPdf } from "@/features/reports/download-financial-report";
import { reportCsv } from "@/features/reports/csv-export";
import { accountLedger, money, ledgerSummary } from "./model";
import { readAccountBooks } from "./store";

export async function accountFile(
  tx: Prisma.TransactionClient,
  business: { id: string; name: string },
  access: BusinessAccess,
  request: ReportRequest,
) {
  const { accountId, from, to } = request.filters;
  if (
    !accountId ||
    !validDate(from) ||
    !validDate(to) ||
    from > to ||
    to > todayInIndia()
  )
    throw new Error("Invalid account or dates");
  const [account] = await readAccountBooks(tx, business.id, access, accountId);
  if (!account) throw new Error("Account unavailable");
  const filename = documentName(
    business.name,
    "ACCOUNT-LEDGER",
    from,
    to,
    account.name,
  );
  const title = "Account ledger";
  const ledger = accountLedger(account.movements, from, to);
  const summary = ledgerSummary(business.name, account, from, to, ledger);
  const format = (value: bigint) => money(value, account.currency);
  const table = [
    ["Date", "Description", "Reference", "Credit", "Debit", "Balance"],
    ...ledger.rows.map((row) => [
      row.date,
      row.description,
      row.reference,
      row.amount > 0n ? format(row.amount) : "",
      row.amount < 0n ? format(-row.amount) : "",
      format(row.balance),
    ]),
  ];
  if (request.action === "export_csv")
    return {
      name: filename + ".csv",
      bytes: reportCsv([[title], ...summary.map((s) => [s]), [], ...table]),
    };
  return {
    name: filename + ".pdf",
    bytes: new Uint8Array(
      financialPdf({ title, filename, summary, tables: [table] }).output(
        "arraybuffer",
      ),
    ),
  };
}
