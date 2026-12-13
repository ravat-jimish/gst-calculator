"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ClipboardCheck, ReceiptText, Wallet } from "lucide-react";
import { ReportActions } from "@/features/reports/report-actions";
import { heads, rupees, totalTax, type emptyTax } from "@/lib/gst";
import { activityPeriod } from "@/features/reports/activity/activity-data";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import type { PeriodKind } from "@/lib/period";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { GstRegister, type GstBookEntry } from "./gst-register";
import { GstReview, GstReportingSettings } from "./gst-review";
import { GstSummary } from "./gst-summary";

const sections = {
  overview: "Overview",
  transactions: "Transactions",
  parties: "Party-wise GST",
  settlement: "Settlement",
  reconcile: "Review invoices",
  returns: "Return preparation",
} as const;
export type GstSection = keyof typeof sections;
type TaxAmounts = ReturnType<typeof emptyTax>;

export function GstWorkspace({ business, period, periodLabel, start, end, entries, records,
  opening, output, input, available, payable, remaining, applyPeriod, openingControl, initialSection, initialRegister }: {
  business: { id: string; name: string; gstin: string }; period: PeriodKind; periodLabel: string; start: string; end: string;
  entries: GstBookEntry[]; records: InvoiceRecord[]; opening: TaxAmounts; output: TaxAmounts; input: TaxAmounts;
  available: TaxAmounts; payable: TaxAmounts; remaining: TaxAmounts;
  applyPeriod: (period: "monthly" | "quarterly") => void;
  openingControl: ReactNode;
  initialSection?: GstSection;
  initialRegister?: "SALE" | "PURCHASE" | "itc";
}) {
  const [section, setSection] = useState<GstSection>(initialSection ?? "overview");
  const [register, setRegister] = useState<"SALE" | "PURCHASE" | "itc">(initialRegister ?? "SALE");
  const [returnPrep, setReturnPrep] = useState(false);
  useEffect(() => {
    if (initialSection) return;
    const key = window.location.hash.slice(5);
    if (window.location.hash.startsWith("#gst-") && Object.hasOwn(sections, key)) setSection(key as GstSection);
  }, [initialSection]);
  const { id, name, gstin } = business;
  const taxHeads = { igst: "IGST", cgst: "CGST", state: "SGST / UTGST" };
  const outward = entries.filter((row) => row.type === "SALE");
  const inward = entries.filter((row) => row.type === "PURCHASE");
  const taxable = (rows: GstBookEntry[]) => rows.reduce((sum, row) => sum + row.taxablePaise, 0n);
  const chartGrouping = period === "monthly" ? "week" : "month";
  const trend = new Map<string, { SALE: bigint; PURCHASE: bigint }>();
  for (const row of entries) {
    const key = activityPeriod(row.date.toISOString().slice(0, 10), chartGrouping);
    const bucket = trend.get(key) ?? { SALE: 0n, PURCHASE: 0n };
    bucket[row.type] += row.gstPaise;
    trend.set(key, bucket);
  }
  const trendRows = [...trend].sort(([a], [b]) => a.localeCompare(b)).slice(-6);
  const trendMax = trendRows.reduce((max, [, values]) => [values.SALE, values.PURCHASE].reduce((largest, value) => value > largest ? value : largest, max), 0n);
  const openRegister = (value: "SALE" | "PURCHASE" | "itc") => { setRegister(value); setSection("transactions"); };
  const review = <GstReview records={records} entries={entries} businessId={id} businessName={name}
    gstin={gstin} start={start} end={end} periodLabel={periodLabel} drill={null} clearDrill={() => {}} />;
  return <>
    <nav className="gst-workspace-tabs financial-controls" aria-label="GST Ledger sections">
      {(Object.keys(sections) as GstSection[]).map((key) => <button key={key} type="button" className="secondary"
        aria-current={section === key ? "page" : undefined} onClick={() => setSection(key)}>{sections[key]}</button>)}
    </nav>
    {section === "overview" && <section className="financial-report gst-overview-report stack" id="gst-overview-report">
      <div className="section-heading"><h2>GST overview</h2><ReportActions id="gst-overview-report" title="GST overview"
        summary={[name, gstin, periodLabel, "Estimated payable " + rupees(totalTax(payable)),
          "Sales GST " + rupees(totalTax(output)), "Purchase ITC " + rupees(totalTax(input))]} /></div>
      <p className="report-context"><span className="gst-print-context">{name} · {gstin} · {periodLabel} · </span>Books estimate</p>
      <GstSummary payable={payable} remaining={remaining} output={output} input={input} available={available} period={period}
        onInvoices={(scope) => openRegister(scope === "output" ? "SALE" : "itc")}
        afterMetrics={<div className="gst-overview-actions financial-controls">
        <button type="button" className="secondary button-with-icon" onClick={() => openRegister("SALE")}><ReceiptText aria-hidden /> Sales register</button>
        <button type="button" className="secondary button-with-icon" onClick={() => setSection("reconcile")}><ClipboardCheck aria-hidden /> Review invoices</button>
        <button type="button" className="secondary button-with-icon" onClick={() => setSection("settlement")}><Wallet aria-hidden /> Review ITC and settlement</button>
      </div>} />
      <section className="panel stack">
        <h3>GST by {chartGrouping}</h3>
        {trendMax > 0n ? <div className="activity-chart" aria-label="Recent GST trend">
          {trendRows.map(([key, amounts]) => <div key={key} className="activity-period">
            <strong>{chartGrouping === "week" ? "Week of " + invoiceDisplayDate(key) : new Intl.DateTimeFormat("en-IN", {
              month: "short", year: "numeric", timeZone: "UTC",
            }).format(new Date(key + "T00:00:00Z"))}</strong>
            <div className="report-comparison">
              {(["SALE", "PURCHASE"] as const).map((type) => <div key={type}>
                <span>{type === "SALE" ? "Output" : "Purchase"}</span>
                <span className="ageing-track" aria-hidden="true"><span className={type === "PURCHASE" ? "activity-out" : undefined}
                  style={{ width: Number(amounts[type] * 1000n / trendMax) / 10 + "%" }} /></span>
                <strong>{rupees(amounts[type])}</strong>
              </div>)}
            </div>
          </div>)}
        </div> : <p>No GST amounts recorded for this period.</p>}
        <div className="financial-filters financial-controls">
          <button type="button" className="secondary" onClick={() => openRegister("SALE")}>Taxable sales {rupees(taxable(outward))}</button>
          <button type="button" className="secondary" onClick={() => openRegister("PURCHASE")}>Taxable purchases {rupees(taxable(inward))}</button>
        </div>
      </section>
      <div className="financial-controls"><GstReportingSettings key={id} businessId={id} gstin={gstin} onApply={applyPeriod} /></div>
    </section>}
    {section === "transactions" && <GstRegister key={register} initial={register} entries={entries} records={records}
      businessName={name} gstin={gstin} period={periodLabel} />}
    {section === "parties" && <GstRegister byParty entries={entries} records={records}
      businessName={name} gstin={gstin} period={periodLabel} />}
    {section === "settlement" && <section className="panel stack financial-report" id="gst-settlement">
      <div className="section-heading"><h2>Tax settlement estimate</h2>
        <ReportActions id="gst-settlement" title="GST settlement estimate" summary={[name, gstin, periodLabel,
          "Opening credit: " + rupees(totalTax(opening)), "Estimated payable: " + rupees(totalTax(payable))]} />
      </div>
      <p>{name} · {gstin} · {periodLabel}</p>
      <p className="muted">Includes recorded invoices and opening credit. Check the portal before making a payment.</p>
      <div className="financial-controls">{openingControl}</div>
      <div className="invoice-table-scroll"><table className="builder-table financial-table">
        <thead><tr>{["Tax head", "Output GST", "Opening ITC", "Purchase ITC", "ITC used", "Estimated payable", "Remaining ITC"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{heads.map((head) => <tr key={head}><td>{taxHeads[head]}</td><td>{rupees(output[head])}</td>
          <td>{rupees(opening[head])}</td><td>{rupees(input[head])}</td><td>{rupees(available[head] - remaining[head])}</td>
          <td>{rupees(payable[head])}</td><td>{rupees(remaining[head])}</td></tr>)}</tbody>
        <tfoot><tr><th>Total</th><td>{rupees(totalTax(output))}</td><td>{rupees(totalTax(opening))}</td>
          <td>{rupees(totalTax(input))}</td><td>{rupees(totalTax(available) - totalTax(remaining))}</td>
          <td>{rupees(totalTax(payable))}</td><td>{rupees(totalTax(remaining))}</td></tr></tfoot>
      </table></div>
    </section>}
    {section === "reconcile" && review}
    {section === "returns" && <>
      <section className="panel stack financial-report" id="gst-preparation">
        <div className="section-heading"><h2>Return preparation</h2>
          <ReportActions id="gst-preparation" title="GST books preparation summary"
            summary={[name, gstin, periodLabel, "Output GST: " + rupees(totalTax(output)), "Purchase ITC in books: " + rupees(totalTax(input))]} /></div>
        <p>{name} · {gstin} · {periodLabel}</p>
        <p className="muted">Books summary for review before filing.</p>
        <div className="tax-grid">
          <section className="tax-card"><h3>GSTR-1 preparation</h3><p>{outward.length} outward invoices · {rupees(totalTax(output))} output GST</p>
            <button type="button" className="secondary financial-controls" onClick={() => openRegister("SALE")}>Review outward invoices</button></section>
          <section className="tax-card"><h3>GSTR-2B review</h3><p>{inward.length} inward invoices in books</p>
            <button type="button" className="secondary financial-controls" onClick={() => openRegister("PURCHASE")}>Review inward invoices</button></section>
          <section className="tax-card"><h3>GSTR-3B preparation</h3><p>{rupees(totalTax(payable))} estimated payable</p>
            <button type="button" className="secondary financial-controls" onClick={() => setSection("settlement")}>Review settlement estimate</button></section>
        </div>
        <button type="button" className="secondary financial-controls" aria-expanded={returnPrep} onClick={() => setReturnPrep((current) => !current)}>
          {returnPrep ? "Hide invoice checks" : "Review invoice checks"}</button>
      </section>
      {returnPrep && review}
    </>}
  </>;
}
