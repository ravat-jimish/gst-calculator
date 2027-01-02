import { documentName } from "@/lib/document-name";
import { validDate } from "@/lib/period";
import { rupees } from "@/lib/gst";
import type { BusinessLedgerData } from "@/lib/ledger-data";
import {
  formatInvoiceAmount,
  invoiceDefaults,
  invoiceDisplayDate,
  type InvoiceCurrency,
} from "@/features/invoices/domain/invoice";
import {
  businessSignatureNotice,
  invoiceAmountInWords,
} from "@/features/invoices/domain/invoice-footer";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import { buildReceivables } from "@/features/payments/receivables";
import {
  activityPeriod,
  activityTimeline,
  cashActivity,
  standaloneActivity,
  invoiceActivity,
} from "@/features/reports/activity/activity-data";
import { ageBalances } from "@/features/reports/ageing/ageing";
import { partyLedger } from "@/features/reports/party/party-ledger-data";
import { partyBalances } from "@/features/reports/party/party-balances";
import { inventoryData } from "@/features/reports/inventory/inventory-data";
import { quantityText } from "@/features/inventory/stock/stock-calculations";
import type { FinancialReport } from "@/features/reports/download-financial-report";
import type { Filters } from "./contract";

export function financialData(
  business: { id: string; name: string; invoicePreferences: unknown },
  ledger: BusinessLedgerData,
  feature: string,
  filters: Filters,
): FinancialReport {
  const { name, id } = business;
  const {
    from,
    to,
    party = "",
    search = "",
    currency,
    direction,
    status,
    bucket,
  } = filters;
  const term = search.trim().toLowerCase();
  const type = direction === "PURCHASE" ? "PURCHASE" : "SALE";
  const data = buildReceivables(ledger.invoices, ledger.receipts, id);
  const invoices = invoiceActivity(
    data,
    ledger.invoices,
    new Map(ledger.entries.map((entry) => [entry.id, entry])),
  );
  const payments = cashActivity(data);
  const money = (value: bigint) =>
    formatInvoiceAmount(value, {
      ...invoiceDefaults,
      currency: currency as InvoiceCurrency,
    });
  const balance = (value: bigint) =>
    money(value < 0n ? -value : value) +
    (value < 0n ? " Cr." : value > 0n ? " Dr." : "");
  if (!validDate(from) || !validDate(to) || from > to)
    throw new Error("Invalid dates");
  const period = invoiceDisplayDate(from) + " to " + invoiceDisplayDate(to);
  if (feature === "reports.receivables" || feature === "reports.payables") {
    const sale = feature === "reports.receivables";
    const rows = ageBalances(data, to, sale ? "SALE" : "PURCHASE").filter(
      (row) =>
        (row.format?.currency ?? "INR") === currency &&
        (!party || row.customerKey === party) &&
        (!status || (status === "unpaid" ? row.paid === 0n : row.paid > 0n)) &&
        (!bucket || row.bucket === bucket),
    );
    const label = party ? rows[0]?.customer : undefined;
    const title = sale ? "Receivables ageing" : "Payables ageing";
    const summary = [
      name,
      "As of " + invoiceDisplayDate(to),
      currency,
      label ?? "",
      status ?? "",
      bucket ?? "",
      rows.length +
        " invoices · Outstanding " +
        money(rows.reduce((sum, row) => sum + row.balance, 0n)),
    ].filter(Boolean);
    const table = [
      [
        "Party",
        "Invoice",
        "Date",
        "Due date",
        "Ageing",
        "Total",
        "Paid",
        "Balance",
      ],
      ...rows.map((row) => [
        row.customer,
        row.number,
        row.date,
        row.dueDate ?? "",
        row.bucket,
        money(row.total),
        money(row.paid),
        money(row.balance),
      ]),
    ];
    return {
      title,
      filename: documentName(name, title, to, to, label),
      summary,
      tables: [table],
    };
  }
  if (feature === "reports.balances") {
    const { rows, totals, format } = partyBalances(
      invoices,
      payments,
      type,
      from,
      to,
      search,
      filters.includeZero === "true",
    );
    const table = [
      [
        "Party",
        "Currency",
        "Opening balance",
        "Period movement",
        "Closing balance",
      ],
      ...rows.map(([, row]) => [
        row.party,
        row.currency,
        format(row.opening, row.currency),
        format(row.movement, row.currency),
        format(row.opening + row.movement, row.currency),
      ]),
    ];
    return {
      title: "Opening & closing balances",
      filename: documentName(
        name,
        type === "SALE" ? "CUSTOMER-BALANCES" : "SUPPLIER-BALANCES",
        from,
        to,
      ),
      summary: [
        name,
        period,
        ...[...totals].map(
          ([code, value]) =>
            code + " closing balance: " + format(value.closing, code),
        ),
      ],
      tables: [table],
      csv: table,
    };
  }
  if (feature === "reports.inventory") {
    const end = new Date(+validDate(to)! + 86400000).toISOString().slice(0, 10);
    const { itemId = "", view } = filters;
    const item = ledger.memberItems.find((item) => item.id === itemId);
    const stock = inventoryData(
      id,
      from,
      end,
      data,
      ledger.invoices,
      ledger.memberItems,
      ledger.stockMovements,
      itemId,
      view,
      party,
    );
    const summary = [
      name,
      period,
      item?.name ?? "",
      party,
      "Item sales: " + rupees(stock.revenue),
      "Purchases: " + rupees(stock.purchasesTotal),
      "Cost: " +
        (stock.knownCost ? rupees(stock.cost) : "Incomplete cost data"),
      "Gross margin: " +
        (stock.margin === null ? "—" : (stock.margin / 100).toFixed(2) + "%"),
      "Current stock value: " +
        (stock.knownValuation
          ? rupees(stock.stockValue)
          : "Incomplete cost data"),
      "Payments: " + rupees(stock.paid),
      "Outstanding: " + rupees(stock.outstanding),
    ].filter(Boolean);
    const table = [
      [
        "Date",
        "Invoice",
        "Party",
        "Item",
        "Quantity",
        "Price",
        "Value",
        "Cost",
      ],
      ...stock.rows.map(({ record, line, quantity, price, amount, cost }) => [
        record.draft.date,
        record.draft.number,
        record.draft.client.name,
        line.description,
        quantityText(quantity) + " " + line.unit,
        rupees(price),
        rupees(amount),
        cost === null ? "—" : rupees(cost),
      ]),
    ];
    return {
      title: "Inventory and margins",
      filename: documentName(
        name,
        "INVENTORY-MARGINS",
        from,
        to,
        [item?.sku || item?.name, party].filter(Boolean).join("-"),
      ),
      summary,
      tables: [table],
    };
  }
  if (
    feature === "reports.sales_purchases" ||
    feature === "reports.cash_flow"
  ) {
    const cash = feature === "reports.cash_flow";
    const labels = cash
      ? { SALE: "Cash in", PURCHASE: "Cash out" }
      : { SALE: "Sales", PURCHASE: "Purchases" };
    const rows = (
      cash
        ? [
            ...payments,
            ...standaloneActivity(
              ledger.standaloneEntries,
              ledger.paymentAccounts,
            ),
          ]
        : invoices
    ).filter(
      (row) =>
        row.date >= from &&
        row.date <= to &&
        row.currency === currency &&
        (!party || row.partyKey === party) &&
        (!term ||
          [
            row.party,
            row.reference,
            row.standalone ?? "",
            ...row.invoices.map((invoice) => invoice.number),
          ].some((value) => value.toLowerCase().includes(term))),
    );
    const grouping = filters.grouping === "week" ? "week" : "month";
    const visible = rows
      .filter(
        (row) =>
          (!direction || row.type === direction) &&
          (!filters.selectedPeriod ||
            activityPeriod(row.date, grouping) === filters.selectedPeriod),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    const label = party ? rows[0]?.party : undefined;
    const summary = [
      name,
      period,
      currency,
      label ?? "",
      search,
      ...(["SALE", "PURCHASE"] as const).map(
        (key) =>
          labels[key] +
          ": " +
          money(
            rows
              .filter((row) => row.type === key)
              .reduce((sum, row) => sum + row.amount, 0n),
          ),
      ),
    ].filter(Boolean);
    const trend = [
      [grouping === "week" ? "Week of" : "Month", labels.SALE, labels.PURCHASE],
      ...activityTimeline(rows, from, to, grouping)
        .filter(([, v]) => v.SALE || v.PURCHASE)
        .map(([date, value]) => [
          date,
          money(value.SALE),
          money(value.PURCHASE),
        ]),
    ];
    const table = [
      [
        "Date",
        "Type",
        "Party",
        ...(cash ? ["Reference"] : []),
        cash ? "Invoices or entry" : "Invoice",
        ...(cash ? [] : ["Taxable", "GST"]),
        "Total",
      ],
      ...visible.map((row) => [
        row.date,
        labels[row.type],
        row.party,
        ...(cash ? [row.reference] : []),
        row.standalone ??
          row.invoices
            .map(
              (i) =>
                i.number +
                (i.allocated === undefined
                  ? ""
                  : " (" + money(i.allocated) + ")"),
            )
            .join(", "),
        ...(cash ? [] : [money(row.taxable ?? 0n), money(row.gst ?? 0n)]),
        money(row.amount),
      ]),
    ];
    return {
      title: cash ? "Cash in vs cash out" : "Sales vs purchases",
      filename: documentName(
        name,
        cash ? "CASH-IN-VS-OUT" : "SALES-VS-PURCHASES",
        from,
        to,
        label,
      ),
      summary,
      tables: [trend, table],
    };
  }
  const confirmation = feature === "reports.balance_confirmation";
  const side =
    feature === "reports.customer_ledger"
      ? "SALE"
      : feature === "reports.supplier_ledger"
        ? "PURCHASE"
        : type;
  const scope = (row: (typeof invoices)[number]) =>
    row.type === side && row.partyKey === party && row.currency === currency;
  const selected = invoices.find((row) => scope(row) && row.date <= to);
  if (!selected || !party) throw new Error("Select a party");
  const result = partyLedger(
    invoices.filter(scope),
    payments.filter(scope),
    confirmation ? to : from,
    to,
  );
  const title = confirmation
    ? "Balance confirmation"
    : side === "SALE"
      ? "Customer general ledger"
      : "Supplier general ledger";
  const filename = documentName(
    name,
    confirmation
      ? "BALANCE-CONFIRMATION"
      : feature === "reports.statement"
        ? "STATEMENT"
        : "LEDGER",
    confirmation ? to : from,
    to,
    selected.party,
  );
  if (confirmation) {
    const amount = result.balance < 0n ? -result.balance : result.balance;
    const label =
      result.balance > 0n
        ? "Amount owed to " + name
        : result.balance < 0n
          ? "Amount owed to " + selected.party
          : "No outstanding balance";
    return {
      title,
      filename,
      tables: [],
      summary: [
        "Issued by " + name,
        "To " + selected.party,
        "Balance as of " + invoiceDisplayDate(to),
        label + ": " + money(amount),
        invoiceAmountInWords(amount, {
          ...invoiceDefaults,
          currency: currency as InvoiceCurrency,
        }),
        "Please sign below to confirm this balance. If your records differ, please share the details with " +
          name +
          ".",
      ],
      signature: {
        image: readInvoicePreferences(business.invoicePreferences)
          .signatureImage,
        business: name,
        party: selected.party,
        notice: businessSignatureNotice,
      },
    };
  }
  const table = [
    ["Date", "Narration", "Document", "Book", "Debit", "Credit", "Balance"],
    [
      from,
      "Opening from recorded transactions",
      "",
      "",
      "",
      "",
      balance(result.opening),
    ],
    ...result.rows.map((row) => [
      row.date,
      row.payment
        ? side === "SALE"
          ? "Payment received"
          : "Payment made"
        : side === "SALE"
          ? "Sales invoice"
          : "Purchase invoice",
      row.reference || row.invoices.map((invoice) => invoice.number).join(", "),
      row.payment
        ? side === "SALE"
          ? "Receipt"
          : "Payment"
        : side === "SALE"
          ? "Sale"
          : "Purchase",
      money(row.debit),
      money(row.credit),
      balance(row.balance),
    ]),
    [
      to,
      "Closing balance",
      "",
      "",
      money(result.debitTotal),
      money(result.creditTotal),
      balance(result.balance),
    ],
  ];
  return {
    title,
    filename,
    tables: [table],
    summary: [name, selected.party, period, currency],
    csv: [[title, name, selected.party, currency, period], ...table],
  };
}
