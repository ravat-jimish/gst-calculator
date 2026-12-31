import type { Prisma } from "@/generated/prisma/client";
import type { BusinessLedgerData } from "@/lib/ledger-data";
import { documentName, lastDayOfPeriod } from "@/lib/document-name";
import { heads, rupees, totalTax } from "@/lib/gst";
import { reportingPeriod, periodKinds } from "@/lib/period";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import {
  financialPdf,
  type FinancialReport,
} from "@/features/reports/download-financial-report";
import { reportCsv } from "@/features/reports/csv-export";
import { gstBook } from "@/features/gst-ledger/gst-book";
import { registerData } from "@/features/gst-ledger/register-data";
import { reviewData, issues } from "@/features/gst-ledger/review-data";
import {
  buildFilingDocument,
  filingFeatures,
  type FilingKey,
} from "@/features/gst-ledger/filing/filing-documents";
import { buildFilingPdf } from "@/features/gst-ledger/filing/filing-pdf";
import {
  bookPurchases,
  reconcileGstr2b,
  reconciliationLabels,
  type ReconciliationStatus,
} from "@/features/gst-ledger/reconciliation/reconcile";
import {
  normalizeGstin,
  validGstr2bPeriod,
  type Gstr2bStatement,
} from "@/features/gst-ledger/reconciliation/statement";
import {
  reconciliationExport,
  filterResults,
} from "@/features/gst-ledger/reconciliation/export-data";
import { financialData } from "./financial-data";
import type { ReportRequest } from "./contract";

type Business = {
  name: string;
  gstin: string;
  id: string;
  invoicePreferences: unknown;
};
function output(
  filename: string,
  csv: boolean,
  rows: string[][],
  render: () => { output: (format: "arraybuffer") => ArrayBuffer },
) {
  return csv
    ? { name: filename + ".csv", bytes: reportCsv(rows) }
    : {
        name: filename + ".pdf",
        bytes: new Uint8Array(render().output("arraybuffer")),
      };
}

export async function reportFile(
  tx: Prisma.TransactionClient,
  business: Business,
  ledger: BusinessLedgerData,
  request: ReportRequest,
) {
  const { feature, filters, action } = request;
  const csv = action === "export_csv";
  const { id, name, gstin } = business;
  if (feature === "gst.reconciliation") {
    const { period, status, search } = filters;
    if (
      !validGstr2bPeriod(period) ||
      (status !== "all" && !Object.hasOwn(reconciliationLabels, status))
    )
      throw new Error("Invalid reconciliation");
    const saved = await tx.gstr2bImport.findUniqueOrThrow({
      where: {
        businessId_gstin_period: {
          businessId: id,
          gstin: normalizeGstin(gstin),
          period,
        },
      },
      select: { statement: true },
    });
    const statement = saved.statement as Gstr2bStatement;
    const rows = reconcileGstr2b(
      statement,
      bookPurchases(id, ledger.invoices, ledger.entries),
    );
    const selected = status as ReconciliationStatus | "all";
    const { filtered } = filterResults(rows, selected, search);
    const result = reconciliationExport(
      business,
      statement,
      filtered,
      selected,
    );
    return output(result.filename, csv, result.csv, () =>
      buildFilingPdf(result.report, result.context, "Reconciliation report"),
    );
  }
  if (feature.startsWith("reports.") && feature !== "reports.gst_period")
    return exportFinancial(
      financialData(business, ledger, feature, filters),
      csv,
    );

  const period = reportingPeriod(filters.month, filters.period);
  if (
    !Object.hasOwn(periodKinds, filters.period) ||
    period.startMonth !== filters.month
  )
    throw new Error("Invalid reporting period");
  const start = period.start.toISOString().slice(0, 10);
  const end = period.end.toISOString().slice(0, 10);
  const last = lastDayOfPeriod(end);
  const book = gstBook(
    id,
    period.start,
    period.end,
    new Map(ledger.entries.map((row) => [row.id, row])),
    ledger.invoices,
    ledger.openings.find((row) => row.month === period.startMonth),
  );
  const {
    registered,
    output: salesTax,
    opening,
    input,
    available,
    remaining,
    payable,
  } = book;
  const filing = (Object.keys(filingFeatures) as FilingKey[]).find(
    (key) => filingFeatures[key] === feature,
  );
  if (filing) {
    if (filing === "annual" && period.kind !== "yearly")
      throw new Error("Select a financial year");
    const report = buildFilingDocument(filing, registered, ledger.invoices, {
      opening,
      payable,
    });
    const range = invoiceDisplayDate(start) + " to " + invoiceDisplayDate(last);
    return output(
      documentName(name, report.title, start, last),
      csv,
      [
        [
          "Document",
          "Business",
          "GSTIN",
          "Period start",
          "Period end",
          "Currency",
          "Preparation notes",
        ],
        [report.title, name, gstin, start, last, "INR", report.note],
        [],
        report.columns,
        ...report.rows,
      ],
      () => buildFilingPdf(report, [name, gstin, range].join(" | ")),
    );
  }
  const summary = [name, gstin, period.label];
  const report = (
    title: string,
    purpose: string,
    table: string[][],
    detail?: string,
    csvRows?: string[][],
  ) =>
    exportFinancial(
      {
        title,
        filename: documentName(name, purpose, start, last, detail),
        summary,
        tables: [table],
        csv: csvRows,
      },
      csv,
    );
  if (feature === "reports.gst_period") {
    const table = [
      ["Type", "Entries", "Taxable", "GST", "Total"],
      ...[book.sales, book.purchases].map((rows, index) => [
        index ? "Purchases" : "Sales",
        String(rows.length),
        ...(["taxablePaise", "gstPaise", "totalPaise"] as const).map((key) =>
          rupees(rows.reduce((sum, row) => sum + row[key], 0n)),
        ),
      ]),
    ];
    return report("GST period report", "GST-PERIOD-REPORT", table);
  }
  if (feature === "gst.review") {
    const { visible, flagged } = reviewData(
      ledger.invoices,
      registered,
      id,
      start,
      end,
      filters.type,
      filters.query,
      filters.issue,
      filters.drill,
    );
    summary.push(
      visible.length + " invoices in the selected view",
      flagged.length + " flagged invoices",
    );
    return report("GST review queue", "GST-INVOICE-REVIEW", [
      ["Date", "Type", "Invoice", "Party", "GSTIN", "GST", "Review"],
      ...visible.map(({ record: { draft }, flags, gst }) => [
        draft.date,
        draft.type,
        draft.number,
        draft.client.name,
        draft.client.gstin,
        rupees(gst ?? 0n),
        flags.map((flag) => issues[flag]).join(" / ") || "Checked",
      ]),
    ]);
  }
  if (feature === "gst.overview" || feature === "gst.settlement") {
    const overview = feature === "gst.overview";
    const labels = { igst: "IGST", cgst: "CGST", state: "SGST / UTGST" };
    summary.push(
      "Estimated payable " + rupees(totalTax(payable)),
      "Unused ITC " + rupees(totalTax(remaining)),
    );
    const table = [
      [
        "Tax head",
        "Output GST",
        "Opening ITC",
        "Purchase ITC",
        "ITC used",
        "Payable",
        "Remaining",
      ],
      ...heads.map((head) => [
        labels[head],
        ...[
          salesTax[head],
          opening[head],
          input[head],
          available[head] - remaining[head],
          payable[head],
          remaining[head],
        ].map(rupees),
      ]),
      [
        "Total",
        ...[
          totalTax(salesTax),
          totalTax(opening),
          totalTax(input),
          totalTax(available) - totalTax(remaining),
          totalTax(payable),
          totalTax(remaining),
        ].map(rupees),
      ],
    ];
    return report(
      overview ? "GST overview" : "GST settlement estimate",
      overview ? "GST-OVERVIEW" : "GST-SETTLEMENT",
      table,
    );
  }
  if (!["gst.input", "gst.output", "gst.parties"].includes(feature))
    throw new Error("Unknown report");
  const byParty = feature === "gst.parties";
  const direction =
    feature === "gst.input" || (byParty && filters.direction === "PURCHASE")
      ? "PURCHASE"
      : "SALE";
  const { visible, groups, total } = registerData(
    registered,
    ledger.invoices,
    direction,
    filters.search,
    filters.source,
    filters.rate,
    filters.claim,
    filters.party,
  );
  summary.push(
    "Taxable: " + rupees(total.taxable),
    "GST: " + rupees(total.gst),
  );
  const title = byParty
    ? "Party-wise GST"
    : direction === "SALE"
      ? "Output GST register"
      : "Input GST register";
  const purpose = byParty
    ? direction === "SALE"
      ? "GST-CUSTOMERS"
      : "GST-SUPPLIERS"
    : direction === "SALE"
      ? "GST-OUTPUT-REGISTER"
      : "GST-INPUT-REGISTER";
  const headers = [
    "Date",
    "Invoice",
    "Party",
    "GSTIN",
    "Taxable",
    "CGST",
    "SGST / UTGST",
    "IGST",
    "GST",
    "Total",
  ];
  function registerTable(raw: boolean) {
    return [
      [
        ...headers.map((label, index) =>
          raw && index >= 4 ? label + " (paise)" : label,
        ),
        "Books status",
        ...(raw ? ["Place of supply", "GST rates"] : []),
      ],
      ...visible.map((row) => [
        row.date.toISOString().slice(0, 10),
        row.invoice,
        row.party,
        row.gstin,
        ...[
          row.taxablePaise,
          row.tax.cgst,
          row.tax.state,
          row.tax.igst,
          row.gstPaise,
          row.totalPaise,
        ].map((amount) => (raw ? String(amount) : rupees(amount))),
        direction === "SALE"
          ? row.reverseCharge
            ? "Reverse charge"
            : "Recorded"
          : row.claimCredit
            ? "ITC recorded"
            : "ITC not recorded",
        ...(raw ? [row.place, row.rates.join(", ")] : []),
      ]),
    ];
  }
  return report(
    title,
    purpose,
    registerTable(false),
    groups.get(filters.party)?.name,
    registerTable(true),
  );
}

function exportFinancial(report: FinancialReport, csv: boolean) {
  return output(
    report.filename,
    csv,
    report.csv ?? [
      [report.title],
      ...report.summary.map((line) => [line]),
      ...report.tables.flatMap((table) => [[], ...table]),
    ],
    () => financialPdf(report),
  );
}
