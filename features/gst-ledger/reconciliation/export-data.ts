import { documentName, lastDayOfPeriod } from "@/lib/document-name";
import { rupees } from "@/lib/gst";
import { reportingPeriod } from "@/lib/period";
import {
  amountLabels,
  reconciliationLabels,
  type ReconciliationRow,
  type ReconciliationStatus,
} from "./reconcile";
import {
  gstr2bAmounts,
  type Gstr2bInvoice,
  type Gstr2bStatement,
} from "./statement";
export const portalItcLabels = {
  available: "Available",
  unavailable: "Unavailable",
  unknown: "Unspecified",
};
const amountHeads = gstr2bAmounts.slice(1);

export function totalTax(invoice?: Pick<Gstr2bInvoice, "amounts">) {
  return invoice
    ? rupees(
        amountHeads.reduce(
          (sum, head) => sum + BigInt(invoice.amounts[head]),
          0n,
        ),
      )
    : "–";
}

export function filterResults(
  rows: ReconciliationRow[],
  status: ReconciliationStatus | "all",
  search: string,
) {
  const totals = {
    matched: 0,
    difference: 0,
    portalOnly: 0,
    booksOnly: 0,
    review: 0,
  };
  const query = search.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    totals[row.status]++;
    return (
      (status === "all" || row.status === status) &&
      (!query ||
        [row.book, row.portal].some(
          (invoice) =>
            invoice &&
            [invoice.number, invoice.supplier, invoice.gstin].some((value) =>
              value.toLowerCase().includes(query),
            ),
        ))
    );
  });
  return { totals, filtered };
}

export function reconciliationExport(
  business: { name: string; gstin: string },
  statement: Gstr2bStatement,
  filtered: ReconciliationRow[],
  status: ReconciliationStatus | "all",
) {
  const month = reportingPeriod(statement.period, "monthly");
  const start = month.start.toISOString().slice(0, 10);
  const dateEnd = lastDayOfPeriod(month.end.toISOString().slice(0, 10));
  const filename = documentName(
    business.name,
    "GSTR-2B-RECONCILIATION",
    start,
    dateEnd,
  );
  const otherTables = statement.otherTables.length
    ? "Review these statement tables separately: " +
      statement.otherTables.join(", ") +
      "."
    : "";
  const note = [
    "Regular B2B invoices. Books-only counts cover the selected month.",
    otherTables,
  ]
    .filter(Boolean)
    .join(" ");
  const columns = [
    "Supplier",
    "GSTIN",
    "Invoice",
    "Books date",
    "Portal date",
    "Books GST",
    "Portal GST",
    "Portal ITC",
    "Result",
  ];
  const resultContext =
    status === "all" ? "All results" : reconciliationLabels[status];

  function flatRow(row: ReconciliationRow) {
    const invoice = row.book ?? row.portal!;
    return [
      invoice.supplier || row.portal?.supplier || "",
      invoice.gstin,
      invoice.number,
      row.book?.date ?? "",
      row.portal?.date ?? "",
      totalTax(row.book).replace(/^₹/, ""),
      totalTax(row.portal).replace(/^₹/, ""),
      row.portal
        ? [portalItcLabels[row.portal.itc], row.portal.reason]
            .filter(Boolean)
            .join(" / ")
        : "",
      [reconciliationLabels[row.status], ...row.notes].join(" / "),
    ];
  }

  const csv = [
    ["Business", "GSTIN", "Statement month", "Results", "Notes"],
    [business.name, business.gstin, month.label, resultContext, note],
    [],
    [
      ...columns,
      ...gstr2bAmounts.flatMap((head) => [
        "Books " + amountLabels[head],
        "Portal " + amountLabels[head],
      ]),
      "Books ITC flag",
    ],
    ...filtered.map((row) => [
      ...flatRow(row),
      ...gstr2bAmounts.flatMap((head) =>
        [row.book, row.portal].map((invoice) =>
          invoice
            ? rupees(BigInt(invoice.amounts[head])).replace(/^₹/, "")
            : "",
        ),
      ),
      row.book
        ? row.book.claimCredit
          ? "Marked for claim"
          : "Not marked for claim"
        : "",
    ]),
  ];

  return {
    filename,
    csv,
    report: {
      title: "GSTR-2B reconciliation",
      note,
      columns,
      rows: filtered.map(flatRow),
      amountColumns: [5, 6],
    },
    context: [business.name, business.gstin, month.label, resultContext].join(
      " | ",
    ),
  };
}
