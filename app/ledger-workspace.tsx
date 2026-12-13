"use client";

import { readWorkspacePath, workspaceActionQuery } from "@/features/workspace/workspace-selection";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LedgerLink as Link, useBusinessLedger, useLedger } from "./ledger-context";
import { Building2, IndianRupee, Plus } from "lucide-react";
import { emptyTax, heads, invoiceAmounts, rupees, settle, totalTax } from "../lib/gst";
import { reportingPeriod, todayInIndia } from "../lib/period";
import { invoiceDetailUrl, newInvoiceUrl, invoiceSectionLabels, settingsLabels, viewLabels, viewUrl, workspaceDestination, workspaceTitle, type InvoiceSection, type SettingsSection, type View } from "../lib/views";
import { GstSummary } from "@/features/gst-ledger/gst-summary";
import { EntryList } from "@/features/gst-ledger/entry-list";
import { OpeningCreditDialog } from "@/features/gst-ledger/opening-credit";
import { BusinessForm } from "@/features/settings/business-form";
import { calculateInvoice } from "@/features/invoices/domain/invoice";
import { PrintReport, Shell } from "./shell";
import { SettingsWorkspace } from "@/features/settings/settings-workspace";
import { ScreenTitle } from "./screen-title";
import { useEffect, useMemo, useState } from "react";
import { InvoiceBuilder } from "@/features/invoices/components/invoice-builder";
import { buildReceivables } from "@/features/payments/receivables";
import { TradingDirectory } from "@/features/contacts/trading-directory";
import { Payments } from "@/features/payments/payments";
import { BusinessDashboard } from "./business-dashboard";
import { InventoryWorkspace } from "@/features/inventory/inventory-workspace";
import { InventoryReports } from "@/features/reports/inventory/inventory-reports";
import { WorkspaceLoader } from "./workspace-loader";
import { PeriodFilter } from "./period-filter";


export function LedgerWorkspace({ userName, phoneSandbox, invoiceBusinessId }: { userName: string; phoneSandbox: boolean; invoiceBusinessId?: string }) {
  const [invoiceListRevision, setInvoiceListRevision] = useState(0);
  const params = useSearchParams();
  const { path: currentPath, route } = readWorkspacePath(usePathname());
  const query = { ...Object.fromEntries(params.entries()), ...route } as Record<string, string>;
  const router = useRouter();
  const ledger = useLedger();
  const { workspaceSelection, rememberWorkspace } = ledger;
  const invoiceRecords = useMemo(() => [...ledger.invoices.values()], [ledger.invoices]);
  const ledgerInvoiceIds = useMemo(() => new Map(invoiceRecords.flatMap((record) =>
    record.ledgerSource ? [[record.ledgerSource.entryId, record.id] as const] : [])), [invoiceRecords]);
  const view = Object.hasOwn(viewLabels, query.view ?? "") ? query.view as View : "dashboard";
  const paymentsView = view === "payments" || view === "payment-history";
  const invoiceSection = Object.hasOwn(invoiceSectionLabels, query.invoiceSection ?? "") ? query.invoiceSection as InvoiceSection : undefined;
  const settingsSection = Object.hasOwn(settingsLabels, query.section ?? "") ? query.section as SettingsSection : "profile";
  const businesses = [...ledger.businesses.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const business = ledger.businesses.get(invoiceBusinessId || query.business || workspaceSelection?.businessId || "") ?? businesses[0];
  const businessId = business?.id;
  const needsLedger = view !== "settings" && !(view === "invoice" && invoiceSection && invoiceSection !== "create");
  const businessLedger = useBusinessLedger(needsLedger && workspaceSelection ? businessId : undefined);
  const businessReceipts = businessId ? ledger.receipts.get(businessId) : undefined;
  const needsReceivables = paymentsView || view === "dashboard" || view === "reports";
  const receivables = useMemo(() => buildReceivables(needsReceivables ? invoiceRecords : [],
    needsReceivables ? businessReceipts?.values() ?? [] : [], businessId),
    [needsReceivables, invoiceRecords, businessReceipts, businessId]);
  const today = todayInIndia();
  const { kind: period, startMonth: month, start, end, label: periodLabel } = reportingPeriod(
    query.month ?? workspaceSelection?.month, query.month || query.period ? query.period : workspaceSelection?.period,
  );
  const invoiceDestination = view === "invoice" && (!invoiceSection || invoiceSection === "create") ? query.startInvoice : undefined;
  const canonicalPath = workspaceDestination(view, query, route);
  const actionParams = workspaceActionQuery(params);
  const actionQuery = canonicalPath && view !== "dashboard" ? actionParams.toString() : "";
  const normalizeHref = canonicalPath && (currentPath !== canonicalPath || actionQuery !== params.toString())
    ? canonicalPath + (actionQuery ? "?" + actionQuery : "") : null;
  useEffect(() => {
    if (!workspaceSelection) return;
    const selectedBusiness = invoiceBusinessId ? workspaceSelection.businessId : businessId;
    if (workspaceSelection.businessId !== selectedBusiness || workspaceSelection.month !== month || workspaceSelection.period !== period) {
      rememberWorkspace({ businessId: selectedBusiness, month, period });
    }
    if (normalizeHref) router.replace(normalizeHref);
  }, [businessId, invoiceBusinessId, month, period, workspaceSelection, rememberWorkspace, normalizeHref, router]);
  const needsGstTotals = view === "dashboard" || view === "gst" || view === "reports" || view === "sales" || view === "purchases";
  const businessEntries = needsGstTotals && business ? ledger.entries.get(business.id) : undefined;
  const entries = businessEntries ? [...businessEntries.values()]
    .filter((entry) => entry.date >= start && entry.date < end)
    .sort((a, b) => +b.date - +a.date || +b.createdAt - +a.createdAt || b.id.localeCompare(a.id)) : [];
  const openingRecord = needsGstTotals && business ? ledger.opening(business.id, month) : undefined;
  const output = emptyTax();
  const input = emptyTax();
  const registered = entries.map((entry) => {
    const { tax, totalPaise } = invoiceAmounts(
      entry.inclusivePaise ?? entry.taxablePaise,
      entry.rateBps,
      entry.interstate,
      entry.inclusivePaise !== null,
    );
    for (const head of heads) {
      if (entry.type === "SALE") output[head] += tax[head];
      if (entry.type === "PURCHASE" && entry.claimCredit) input[head] += tax[head];
    }
    return { ...entry, invoiceRecordId: ledgerInvoiceIds.get(entry.id), totalPaise, gstPaise: totalTax(tax) };
  });
  for (const record of needsGstTotals ? invoiceRecords : []) {
    const { draft } = record;
    if (record.businessId !== business?.id || record.status !== "saved" || !draft.postedToGst || record.ledgerSource
      || (draft.format?.currency ?? "INR") !== "INR") continue;
    const date = new Date(draft.date + "T00:00:00Z");
    if (!(date >= start && date < end)) continue;
    const totals = calculateInvoice(draft);
    const tax = draft.reverseCharge ? emptyTax() : totals.tax;
    const claimCredit = draft.type === "PURCHASE" && Boolean(draft.claimCredit) && !draft.reverseCharge;
    for (const head of heads) {
      if (draft.type === "SALE") output[head] += tax[head];
      if (claimCredit) input[head] += tax[head];
    }
    registered.push({
      id: record.id, invoiceRecordId: record.id, businessId: record.businessId, type: draft.type, invoice: draft.number,
      referenceName: draft.client.name, date, createdAt: date, taxablePaise: totals.taxable, inclusivePaise: null,
      rateBps: 0, interstate: draft.interstate, claimCredit, hasInvoicePdf: false, totalPaise: totals.total, gstPaise: totalTax(tax),
    });
  }
  registered.sort((a, b) => +b.date - +a.date || +b.createdAt - +a.createdAt || b.id.localeCompare(a.id));
  const opening = openingRecord ?? emptyTax();
  const available = {
    igst: input.igst + opening.igst,
    cgst: input.cgst + opening.cgst,
    state: input.state + opening.state,
  };
  const { payable, remaining } = settle(output, available);
  const sales = registered.filter((entry) => entry.type === "SALE");
  const purchases = registered.filter((entry) => entry.type === "PURCHASE");
  const entryType = view === "sales" ? "SALE" : view === "purchases" ? "PURCHASE" : null;
  const visibleEntries = entryType === "SALE" ? sales : purchases;

  const financialView = view === "gst" || view === "reports";

  return <>
    <ScreenTitle title={workspaceTitle(query)} />
    <Shell userName={userName} businesses={businesses} business={business} view={view} month={month} period={period} settingsSection={settingsSection} invoiceSection={invoiceSection}
      onInvoiceList={() => setInvoiceListRevision((revision) => revision + 1)} />
    <main className={view === "gst" ? "container dashboard gst-summary" : view === "reports" ? "container dashboard reports-workspace" : "container dashboard"} id="main-content">
      {view !== "settings" && view !== "invoice" && view !== "items" && !paymentsView && <header className={view === "dashboard" || financialView ? "workspace-header dashboard-heading" : "workspace-header"}>
        {view !== "dashboard" && !financialView && <IndianRupee className="workspace-header-watermark" strokeWidth={1} aria-hidden="true" />}
        <div className="workspace-header-identity">
          {business && view !== "dashboard" && !financialView && <span className="workspace-header-icon"><Building2 aria-hidden /></span>}
          <div>
            <h1>{view === "dashboard" && business ? business.name : viewLabels[view]}</h1>
            {business && <p>
              {view !== "dashboard" && <strong>{business.name}</strong>}
              <span>GSTIN {business.gstin}</span>
            </p>}
          </div>
        </div>
        <div className="workspace-header-actions">
          {view === "gst" && business && workspaceSelection && businessLedger.status === "ready" && <OpeningCreditDialog key={business.id + month + period}
            businessId={business.id} month={month} period={period} periodLabel={periodLabel} values={{
              igst: rupees(opening.igst).replace(/[₹,]/g, ""),
              cgst: rupees(opening.cgst).replace(/[₹,]/g, ""),
              state: rupees(opening.state).replace(/[₹,]/g, ""),
            }} />}
          <PeriodFilter key={period + month + view + business?.id} businessId={business?.id}
            view={view} month={month} initialKind={period} />
        </div>
      </header>}

      {!workspaceSelection || businessLedger.status === "loading" ? <WorkspaceLoader />
        : businessLedger.status === "error" ? <section className="panel stack">
          <p role="alert">Could not load this business’s ledger.</p>
          <div><button type="button" onClick={businessLedger.retry}>Retry</button></div>
        </section> : view === "items" ? <InventoryWorkspace businessId={business?.id} /> : paymentsView ? <Payments key={`${business?.id}:${query.invoiceType ?? ""}:${query.openOnly ?? ""}:${query.recordPayment ?? ""}`} business={business} invoiceRecords={invoiceRecords} data={receivables}
        initialType={query.invoiceType} openOnly={query.openOnly === "1"} recordPayment={query.recordPayment}
        history={view === "payment-history"} navigationHref={viewUrl(view === "payments" ? "payment-history" : "payments", business?.id, month, undefined, period)} />
        : view === "invoice" && (invoiceSection === "customers" || invoiceSection === "suppliers")
          ? <TradingDirectory key={invoiceSection} kind={invoiceSection === "suppliers" ? "SUPPLIER" : "CUSTOMER"} />
        : view === "invoice" ? <InvoiceBuilder key={`${business?.id ?? "new"}:${invoiceSection ?? ""}:${invoiceListRevision}:${query.startInvoice ?? ""}:${query.invoiceType ?? ""}:${query.edit ?? ""}:${query.drafts ?? ""}`} businesses={businesses} activeBusinessId={business?.id} records={invoiceRecords}
        startInvoice={invoiceDestination} initialEditing={query.edit === "1" || (!route && !!invoiceDestination && invoiceDestination !== "new")} initialDraftsOnly={query.drafts === "1"} initialType={query.invoiceType === "PURCHASE" ? "PURCHASE" : "SALE"} period={period}
        section={invoiceSection} preferences={ledger.invoicePreferences}
        onPreferencesChange={(id, preferences) => ledger.commit({ kind: "invoice-preferences", businessId: id, value: preferences })}
        onSave={(record, receipt, movements) => ledger.commit({ kind: "invoice", value: record, receipt, movements })} />
        : view === "settings" ? <SettingsWorkspace query={query} business={business} businesses={businesses}
          month={month} period={period} settingsSection={settingsSection} phoneSandbox={phoneSandbox} /> : !business ? <section className="panel onboarding">
        <h2>Add your first business</h2>
        <BusinessForm month={month} period={period} />
      </section> : <>
        {view === "dashboard" && <BusinessDashboard key={business.id} businessId={business.id} month={month} period={period}
          start={start.toISOString().slice(0, 10)} end={end.toISOString().slice(0, 10)}
          gstPayable={totalTax(payable)} unusedItc={totalTax(remaining)} records={invoiceRecords} data={receivables} />}
        {view === "gst" && <GstSummary payable={payable} remaining={remaining} output={output} input={input} available={available} period={period} />}
        {entryType && <>
            <div className="builder-footer">
              <Link className="home-link secondary" href={newInvoiceUrl(entryType)}>
                <Plus aria-hidden /> {entryType === "SALE" ? "New sales invoice" : "New purchase invoice"}
              </Link>
            </div>
            <EntryList title={entryType === "SALE" ? "Sales invoices" : "Purchase invoices"} entries={visibleEntries} period={periodLabel}
              editHref={(entry) => entry.invoiceRecordId ? invoiceDetailUrl(entry.invoiceRecordId, true) : undefined} />
          </>}
        {view === "reports" && <>
          <section className="panel period-report">
            <div className="section-heading">
              <h2>Period report</h2>
              <PrintReport />
            </div>
            <div className="tax-grid report-grid">
              {([{ title: "Sales", items: sales }, { title: "Purchases", items: purchases }]).map(({ title, items }) =>
                <section key={title} className="tax-card">
                  <h3>{title}</h3>
                  <dl>
                    <div><dt>Entries</dt><dd>{items.length}</dd></div>
                    <div><dt>Taxable value</dt><dd>{rupees(items.reduce((sum, item) => sum + item.taxablePaise, 0n))}</dd></div>
                    <div><dt>GST</dt><dd>{rupees(items.reduce((sum, item) => sum + item.gstPaise, 0n))}</dd></div>
                    <div className="period-report-total"><dt>Invoice total</dt><dd>{rupees(items.reduce((sum, item) => sum + item.totalPaise, 0n))}</dd></div>
                  </dl>
                </section>)}
            </div>
          </section>
          <EntryList title="Period entries" entries={registered} period={periodLabel} className="report-entries" />
          <InventoryReports key={business.id} businessId={business.id} start={start.toISOString().slice(0, 10)}
            end={end.toISOString().slice(0, 10)} receivables={receivables} />
        </>}
      </>}
    </main>
  </>;
}
