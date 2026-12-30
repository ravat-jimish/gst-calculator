"use client";

import { useLedger } from "@/app/ledger-context";
import { permits } from "@/features/business-team/permissions";
import { useEffect, useState, type ReactNode } from "react";
import { ClipboardCheck, ReceiptText, Wallet } from "lucide-react";
import { ReportActions } from "@/features/reports/report-actions";
import { heads, rupees, totalTax, type emptyTax } from "@/lib/gst";
import { documentName, lastDayOfPeriod } from "@/lib/document-name";
import { activityPeriod } from "@/features/reports/activity/activity-data";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import { validMonth, type PeriodKind } from "@/lib/period";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { GstRegister, type GstBookEntry } from "./gst-register";
import { GstReview, GstReportingSettings } from "./gst-review";
import { GstSummary } from "./gst-summary";
import { filingFeatures } from "./filing/filing-documents";
import { GstFilingWorkspace } from "./filing/filing-workspace";

import { Gstr2bWorkspace } from "./reconciliation/workspace";

const sections = {
  overview: "Overview",
  transactions: "Transactions",
  parties: "Party-wise GST",
  settlement: "Settlement",
  reconcile: "Review invoices",
  returns: "Return preparation",
  gstr2b: "GSTR-2B",
} as const;
export type GstSection = keyof typeof sections;
type TaxAmounts = ReturnType<typeof emptyTax>;

export function GstWorkspace({
  business,
  period,
  periodLabel,
  start,
  end,
  entries,
  records,
  opening,
  output,
  input,
  available,
  payable,
  remaining,
  applyPeriod,
  openingControl,
  initialSection,
  initialRegister,
}: {
  business: { id: string; name: string; gstin: string };
  period: PeriodKind;
  periodLabel: string;
  start: string;
  end: string;
  entries: GstBookEntry[];
  records: InvoiceRecord[];
  opening: TaxAmounts;
  output: TaxAmounts;
  input: TaxAmounts;
  available: TaxAmounts;
  payable: TaxAmounts;
  remaining: TaxAmounts;
  applyPeriod: (period: "monthly" | "quarterly") => void;
  openingControl: ReactNode;
  initialSection?: GstSection;
  initialRegister?: "SALE" | "PURCHASE" | "itc";
}) {
  const access = useLedger().access[business.id];
  const sectionAllowed = (key: GstSection) =>
    !access ||
    (key === "returns"
      ? Object.values(filingFeatures).some((feature) =>
          permits(access, feature + ".view"),
        )
      : key === "transactions"
        ? permits(access, "gst.output.view") ||
          permits(access, "gst.input.view")
        : permits(
            access,
            "gst." +
              (
                {
                  overview: "overview",
                  parties: "parties",
                  settlement: "settlement",
                  reconcile: "review",
                  returns: "filing.gstr1",
                  gstr2b: "reconciliation",
                } as const
              )[key] +
              ".view",
          ));
  const [section, setSection] = useState<GstSection>(
    initialSection ??
      (Object.keys(sections) as GstSection[]).find(sectionAllowed) ??
      "overview",
  );
  const [register, setRegister] = useState<"SALE" | "PURCHASE" | "itc">(
    initialRegister ?? "SALE",
  );
  const [returnPrep, setReturnPrep] = useState(false);
  useEffect(() => {
    if (initialSection) return;
    const readSection = () => {
      const key = window.location.hash.slice(5);
      if (
        window.location.hash.startsWith("#gst-") &&
        Object.hasOwn(sections, key)
      )
        setSection(key as GstSection);
    };
    readSection();
    window.addEventListener("hashchange", readSection);
    return () => window.removeEventListener("hashchange", readSection);
  }, [initialSection]);
  const { id, name, gstin } = business;
  const lastDay = lastDayOfPeriod(end);
  const taxHeads = { igst: "IGST", cgst: "CGST", state: "SGST / UTGST" };
  const outward = entries.filter((row) => row.type === "SALE");
  const inward = entries.filter((row) => row.type === "PURCHASE");
  const taxable = (rows: GstBookEntry[]) =>
    rows.reduce((sum, row) => sum + row.taxablePaise, 0n);
  const chartGrouping = period === "monthly" ? "week" : "month";
  const trend = new Map<string, { SALE: bigint; PURCHASE: bigint }>();
  for (const row of entries) {
    const key = activityPeriod(
      row.date.toISOString().slice(0, 10),
      chartGrouping,
    );
    const bucket = trend.get(key) ?? { SALE: 0n, PURCHASE: 0n };
    bucket[row.type] += row.gstPaise;
    trend.set(key, bucket);
  }
  const trendRows = [...trend].sort(([a], [b]) => a.localeCompare(b)).slice(-6);
  const trendMax = trendRows.reduce(
    (max, [, values]) =>
      [values.SALE, values.PURCHASE].reduce(
        (largest, value) => (value > largest ? value : largest),
        max,
      ),
    0n,
  );
  const openRegister = (value: "SALE" | "PURCHASE" | "itc") => {
    setRegister(value);
    setSection("transactions");
  };
  const review = (
    <GstReview
      records={records}
      entries={entries}
      businessId={id}
      businessName={name}
      gstin={gstin}
      start={start}
      end={end}
      periodLabel={periodLabel}
      drill={null}
      clearDrill={() => {}}
    />
  );
  return (
    <>
      <nav
        className="gst-workspace-tabs financial-controls"
        aria-label="GST Ledger sections"
      >
        {(Object.keys(sections) as GstSection[])
          .filter(sectionAllowed)
          .map((key) => (
            <button
              key={key}
              type="button"
              className="secondary"
              aria-current={section === key ? "page" : undefined}
              onClick={() => setSection(key)}
            >
              {sections[key]}
            </button>
          ))}
      </nav>
      {!sectionAllowed(section) && (
        <p className="panel">
          Your role or plan does not include this GST section.
        </p>
      )}
      {sectionAllowed(section) && section === "overview" && (
        <section
          className="financial-report gst-overview-report stack"
          id="gst-overview-report"
        >
          <div className="section-heading">
            <h2>GST overview</h2>
            <ReportActions
              id="gst-overview-report"
              title="GST overview"
              filename={documentName(name, "GST-OVERVIEW", start, lastDay)}
              summary={[
                name,
                gstin,
                periodLabel,
                "Estimated payable " + rupees(totalTax(payable)),
                "Sales GST " + rupees(totalTax(output)),
                "Purchase ITC " + rupees(totalTax(input)),
              ]}
            />
          </div>
          <p className="report-context">
            <span className="gst-print-context">
              {name} · {gstin} · {periodLabel} ·{" "}
            </span>
            Books estimate
          </p>
          <GstSummary
            payable={payable}
            remaining={remaining}
            output={output}
            input={input}
            available={available}
            period={period}
            onInvoices={(scope) =>
              openRegister(scope === "output" ? "SALE" : "itc")
            }
            afterMetrics={
              <div className="gst-overview-actions financial-controls">
                <button
                  type="button"
                  className="secondary button-with-icon"
                  onClick={() => openRegister("SALE")}
                >
                  <ReceiptText aria-hidden /> Sales register
                </button>
                <button
                  type="button"
                  className="secondary button-with-icon"
                  onClick={() => setSection("reconcile")}
                >
                  <ClipboardCheck aria-hidden /> Review invoices
                </button>
                <button
                  type="button"
                  className="secondary button-with-icon"
                  onClick={() => setSection("settlement")}
                >
                  <Wallet aria-hidden /> Review ITC and settlement
                </button>
              </div>
            }
          />
          <section className="panel stack">
            <h3>GST by {chartGrouping}</h3>
            {trendMax > 0n ? (
              <div className="activity-chart" aria-label="Recent GST trend">
                {trendRows.map(([key, amounts]) => (
                  <div key={key} className="activity-period">
                    <strong>
                      {chartGrouping === "week"
                        ? "Week of " + invoiceDisplayDate(key)
                        : new Intl.DateTimeFormat("en-IN", {
                            month: "short",
                            year: "numeric",
                            timeZone: "UTC",
                          }).format(new Date(key + "T00:00:00Z"))}
                    </strong>
                    <div className="report-comparison">
                      {(["SALE", "PURCHASE"] as const).map((type) => (
                        <div key={type}>
                          <span>{type === "SALE" ? "Output" : "Purchase"}</span>
                          <span className="ageing-track" aria-hidden="true">
                            <span
                              className={
                                type === "PURCHASE" ? "activity-out" : undefined
                              }
                              style={{
                                width:
                                  Number((amounts[type] * 1000n) / trendMax) /
                                    10 +
                                  "%",
                              }}
                            />
                          </span>
                          <strong>{rupees(amounts[type])}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p>No GST amounts recorded for this period.</p>
            )}
            <div className="financial-filters financial-controls">
              <button
                type="button"
                className="secondary"
                onClick={() => openRegister("SALE")}
              >
                Taxable sales {rupees(taxable(outward))}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => openRegister("PURCHASE")}
              >
                Taxable purchases {rupees(taxable(inward))}
              </button>
            </div>
          </section>
          <div className="financial-controls">
            <GstReportingSettings
              key={id}
              businessId={id}
              gstin={gstin}
              onApply={applyPeriod}
            />
          </div>
        </section>
      )}
      {sectionAllowed(section) && section === "transactions" && (
        <GstRegister
          key={register}
          initial={register}
          entries={entries}
          records={records}
          businessName={name}
          gstin={gstin}
          period={periodLabel}
          start={start}
          lastDay={lastDay}
        />
      )}
      {sectionAllowed(section) && section === "parties" && (
        <GstRegister
          byParty
          entries={entries}
          records={records}
          businessName={name}
          gstin={gstin}
          period={periodLabel}
          start={start}
          lastDay={lastDay}
        />
      )}
      {sectionAllowed(section) && section === "settlement" && (
        <section className="panel stack financial-report" id="gst-settlement">
          <div className="section-heading">
            <h2>Tax settlement estimate</h2>
            <ReportActions
              id="gst-settlement"
              title="GST settlement estimate"
              filename={documentName(name, "GST-SETTLEMENT", start, lastDay)}
              summary={[
                name,
                gstin,
                periodLabel,
                "Opening credit: " + rupees(totalTax(opening)),
                "Estimated payable: " + rupees(totalTax(payable)),
              ]}
            />
          </div>
          <p>
            {name} · {gstin} · {periodLabel}
          </p>
          <p className="muted">
            Includes recorded invoices and opening credit. Check the portal
            before making a payment.
          </p>
          <div className="financial-controls">{openingControl}</div>
          <div className="invoice-table-scroll">
            <table className="builder-table financial-table">
              <thead>
                <tr>
                  {[
                    "Tax head",
                    "Output GST",
                    "Opening ITC",
                    "Purchase ITC",
                    "ITC used",
                    "Estimated payable",
                    "Remaining ITC",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heads.map((head) => (
                  <tr key={head}>
                    <td>{taxHeads[head]}</td>
                    <td>{rupees(output[head])}</td>
                    <td>{rupees(opening[head])}</td>
                    <td>{rupees(input[head])}</td>
                    <td>{rupees(available[head] - remaining[head])}</td>
                    <td>{rupees(payable[head])}</td>
                    <td>{rupees(remaining[head])}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total</th>
                  <td>{rupees(totalTax(output))}</td>
                  <td>{rupees(totalTax(opening))}</td>
                  <td>{rupees(totalTax(input))}</td>
                  <td>{rupees(totalTax(available) - totalTax(remaining))}</td>
                  <td>{rupees(totalTax(payable))}</td>
                  <td>{rupees(totalTax(remaining))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
      {sectionAllowed(section) && section === "reconcile" && review}
      {sectionAllowed(section) && section === "gstr2b" && (
        <Gstr2bWorkspace
          business={business}
          defaultPeriod={validMonth(
            period === "monthly" ? start.slice(0, 7) : undefined,
          )}
        />
      )}
      {sectionAllowed(section) && section === "returns" && (
        <>
          <GstFilingWorkspace
            businessName={name}
            gstin={gstin}
            start={start}
            end={end}
            period={period}
            periodLabel={periodLabel}
            entries={entries}
            records={records}
            opening={opening}
            payable={payable}
            reviewOpen={returnPrep}
            onReview={() => setReturnPrep((current) => !current)}
          />
          {returnPrep && sectionAllowed("reconcile") && review}
        </>
      )}
    </>
  );
}
