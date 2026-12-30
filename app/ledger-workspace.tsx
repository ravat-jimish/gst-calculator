"use client";

import {
  permits,
  reportPermissions,
} from "@/features/business-team/permissions";
import {
  readWorkspacePath,
  workspaceActionQuery,
} from "@/features/workspace/workspace-selection";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LedgerLink as Link,
  useBusinessLedger,
  useLedger,
} from "./ledger-context";
import { Building2, IndianRupee, Plus } from "lucide-react";
import {
  emptyTax,
  heads,
  invoiceAmounts,
  rupees,
  settle,
  totalTax,
} from "../lib/gst";
import { reportingPeriod, todayInIndia } from "../lib/period";
import {
  invoiceDetailUrl,
  newInvoiceUrl,
  invoiceSectionLabels,
  settingsLabels,
  viewLabels,
  viewUrl,
  workspaceDestination,
  workspaceTitle,
  type InvoiceSection,
  type SettingsSection,
  type View,
} from "../lib/views";
import { ActivityReport } from "@/features/reports/activity/activity-report";
import {
  cashActivity,
  invoiceActivity,
} from "@/features/reports/activity/activity-data";
import { AgeingReport } from "@/features/reports/ageing/ageing-report";
import {
  GstWorkspace,
  type GstSection,
} from "@/features/gst-ledger/gst-workspace";
import { PartyBalancesReport } from "@/features/reports/party/party-balances-report";
import { PartyLedgerReport } from "@/features/reports/party/party-ledger-report";
import { EntryList } from "@/features/gst-ledger/entry-list";
import { OpeningCreditDialog } from "@/features/gst-ledger/opening-credit";
import { BusinessForm } from "@/features/settings/business-form";
import { calculateInvoice } from "@/features/invoices/domain/invoice";
import { Shell } from "./shell";
import {
  ReportIndex,
  type GeneratorReportKey,
} from "@/features/reports/report-index";
import {
  ReportActions,
  ReportComparison,
} from "@/features/reports/report-actions";
import { documentName, lastDayOfPeriod } from "@/lib/document-name";
import { SettingsWorkspace } from "@/features/settings/settings-workspace";
import { ScreenTitle } from "./screen-title";
import { useEffect, useMemo, useRef, useState } from "react";
import { InvoiceBuilder } from "@/features/invoices/components/invoice-builder";
import { buildReceivables } from "@/features/payments/receivables";
import { TradingDirectory } from "@/features/contacts/trading-directory";
import { Payments } from "@/features/payments/payments";
import { BusinessDashboard } from "./business-dashboard";
import { InventoryWorkspace } from "@/features/inventory/inventory-workspace";
import { InventoryReports } from "@/features/reports/inventory/inventory-reports";
import { WorkspaceLoader } from "./workspace-loader";
import { PeriodFilter } from "./period-filter";

export function LedgerWorkspace({
  userName,
  phoneSandbox,
  invoiceBusinessId,
}: {
  userName: string;
  phoneSandbox: boolean;
  invoiceBusinessId?: string;
}) {
  const lastGstBusiness = useRef<string | undefined>(undefined);
  const [invoiceListRevision, setInvoiceListRevision] = useState(0);
  const params = useSearchParams();
  const { path: currentPath, route } = readWorkspacePath(usePathname());
  const query = { ...Object.fromEntries(params.entries()), ...route } as Record<
    string,
    string
  >;
  const router = useRouter();
  const ledger = useLedger();
  const { workspaceSelection, rememberWorkspace } = ledger;
  const invoiceRecords = useMemo(
    () => [...ledger.invoices.values()],
    [ledger.invoices],
  );
  const ledgerInvoiceIds = useMemo(
    () =>
      new Map(
        invoiceRecords.flatMap((record) =>
          record.ledgerSource
            ? [[record.ledgerSource.entryId, record.id] as const]
            : [],
        ),
      ),
    [invoiceRecords],
  );
  const view = Object.hasOwn(viewLabels, query.view ?? "")
    ? (query.view as View)
    : "dashboard";
  const paymentsView = view === "payments" || view === "payment-history";
  const invoiceSection = Object.hasOwn(
    invoiceSectionLabels,
    query.invoiceSection ?? "",
  )
    ? (query.invoiceSection as InvoiceSection)
    : undefined;
  const settingsSection = Object.hasOwn(settingsLabels, query.section ?? "")
    ? (query.section as SettingsSection)
    : "profile";
  const businesses = [...ledger.businesses.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  const business =
    ledger.businesses.get(
      invoiceBusinessId ||
        query.business ||
        workspaceSelection?.businessId ||
        "",
    ) ?? businesses[0];
  const businessId = business?.id;
  const access = businessId ? ledger.access[businessId] : undefined;
  const can = (key: string) => permits(access, key);
  const blocked =
    !!access &&
    (view === "dashboard"
      ? !can("dashboard.view")
      : view === "invoice"
        ? invoiceSection === "customers"
          ? !can("customers.view")
          : invoiceSection === "suppliers"
            ? !can("suppliers.view")
            : !(can("sales.invoice.view") || can("purchase.invoice.view"))
        : view === "payments"
          ? !(can("payments.receivable.view") || can("payments.payable.view"))
          : view === "payment-history"
            ? !can("payments.history.view")
            : view === "items"
              ? !(
                  can("inventory.items.view") ||
                  can("inventory.movements.view") ||
                  can("barcode.view")
                )
              : view === "gst"
                ? ![
                    "overview",
                    "output",
                    "input",
                    "parties",
                    "settlement",
                    "review",
                    "reconciliation",
                    "filing.gstr1",
                    "filing.hsn",
                    "filing.purchase_register",
                    "filing.gstr3b",
                    "filing.gstr9",
                  ].some((key) => can("gst." + key + ".view"))
                : view === "reports"
                  ? !Object.keys(reportPermissions).some((key) =>
                      can(reportPermissions[key] + ".view"),
                    ) && !can("reports.generator.view")
                  : view === "sales"
                    ? !can("sales.invoice.view")
                    : view === "purchases"
                      ? !can("purchase.invoice.view")
                      : settingsSection === "invoices"
                        ? !can("invoice.settings.view")
                        : false);
  const preferredGstPeriod = businessId
    ? ledger.invoicePreferences[businessId]?.gstReportingPeriod
    : undefined;
  const needsLedger =
    !blocked &&
    view !== "settings" &&
    (access?.owner === false ||
      !(view === "invoice" && invoiceSection && invoiceSection !== "create"));
  const businessLedger = useBusinessLedger(
    needsLedger && workspaceSelection ? businessId : undefined,
  );
  const businessReceipts = businessId
    ? ledger.receipts.get(businessId)
    : undefined;
  const needsReceivables =
    paymentsView || view === "dashboard" || view === "reports";
  const receivables = useMemo(
    () =>
      buildReceivables(
        needsReceivables
          ? invoiceRecords.filter(
              (record) =>
                !paymentsView ||
                !access ||
                view === "payment-history" ||
                permits(
                  access,
                  record.draft.type === "SALE"
                    ? "payments.receivable.view"
                    : "payments.payable.view",
                ),
            )
          : [],
        needsReceivables ? (businessReceipts?.values() ?? []) : [],
        businessId,
      ),
    [
      needsReceivables,
      invoiceRecords,
      businessReceipts,
      businessId,
      paymentsView,
      access,
      view,
    ],
  );
  const activityEntries = businessId
    ? ledger.entries.get(businessId)
    : undefined;
  const invoiceRows = useMemo(
    () =>
      view === "reports"
        ? invoiceActivity(receivables, invoiceRecords, activityEntries)
        : [],
    [view, receivables, invoiceRecords, activityEntries],
  );
  const cashRows = useMemo(
    () => (view === "reports" ? cashActivity(receivables) : []),
    [view, receivables],
  );
  const today = todayInIndia();
  const {
    kind: period,
    startMonth: month,
    start,
    end,
    label: periodLabel,
  } = reportingPeriod(
    query.month ?? workspaceSelection?.month,
    query.month || query.period ? query.period : workspaceSelection?.period,
  );
  const invoiceDestination =
    view === "invoice" && (!invoiceSection || invoiceSection === "create")
      ? query.startInvoice
      : undefined;
  const canonicalPath = workspaceDestination(view, query, route);
  const actionParams = workspaceActionQuery(params);
  const actionQuery =
    canonicalPath && view !== "dashboard" ? actionParams.toString() : "";
  const normalizeHref =
    canonicalPath &&
    (currentPath !== canonicalPath || actionQuery !== params.toString())
      ? canonicalPath + (actionQuery ? "?" + actionQuery : "")
      : null;
  useEffect(() => {
    if (!workspaceSelection) return;
    const selectedBusiness = businessId;
    const enteringGst =
      view === "gst" && lastGstBusiness.current !== businessId;
    lastGstBusiness.current = view === "gst" ? businessId : undefined;
    const selectedPeriod =
      enteringGst && !query.period ? (preferredGstPeriod ?? period) : period;
    if (
      workspaceSelection.businessId !== selectedBusiness ||
      workspaceSelection.month !== month ||
      workspaceSelection.period !== selectedPeriod
    ) {
      rememberWorkspace({
        businessId: selectedBusiness,
        month,
        period: selectedPeriod,
      });
    }
    if (normalizeHref) router.replace(normalizeHref);
  }, [
    businessId,
    invoiceBusinessId,
    month,
    period,
    workspaceSelection,
    rememberWorkspace,
    normalizeHref,
    router,
    view,
    query.period,
    preferredGstPeriod,
  ]);
  const needsGstTotals =
    view === "dashboard" ||
    view === "gst" ||
    view === "reports" ||
    view === "sales" ||
    view === "purchases";
  const businessEntries =
    needsGstTotals && business ? ledger.entries.get(business.id) : undefined;
  const entries = businessEntries
    ? [...businessEntries.values()]
        .filter((entry) => entry.date >= start && entry.date < end)
        .sort(
          (a, b) =>
            +b.date - +a.date ||
            +b.createdAt - +a.createdAt ||
            b.id.localeCompare(a.id),
        )
    : [];
  const openingRecord =
    needsGstTotals && business ? ledger.opening(business.id, month) : undefined;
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
      if (entry.type === "PURCHASE" && entry.claimCredit)
        input[head] += tax[head];
    }
    return {
      ...entry,
      invoiceRecordId: ledgerInvoiceIds.get(entry.id),
      totalPaise,
      gstPaise: totalTax(tax),
      tax,
    };
  });
  for (const record of needsGstTotals ? invoiceRecords : []) {
    const { draft } = record;
    if (
      record.businessId !== business?.id ||
      record.status !== "saved" ||
      !draft.postedToGst ||
      record.ledgerSource ||
      (draft.format?.currency ?? "INR") !== "INR"
    )
      continue;
    const date = new Date(draft.date + "T00:00:00Z");
    if (!(date >= start && date < end)) continue;
    const totals = calculateInvoice(draft);
    const tax = draft.reverseCharge ? emptyTax() : totals.tax;
    const claimCredit =
      draft.type === "PURCHASE" &&
      Boolean(draft.claimCredit) &&
      !draft.reverseCharge;
    for (const head of heads) {
      if (draft.type === "SALE") output[head] += tax[head];
      if (claimCredit) input[head] += tax[head];
    }
    registered.push({
      id: record.id,
      invoiceRecordId: record.id,
      businessId: record.businessId,
      type: draft.type,
      invoice: draft.number,
      referenceName: draft.client.name,
      date,
      createdAt: date,
      taxablePaise: totals.taxable,
      inclusivePaise: null,
      rateBps: 0,
      interstate: draft.interstate,
      claimCredit,
      hasInvoicePdf: false,
      totalPaise: totals.total,
      gstPaise: totalTax(tax),
      tax,
    });
  }
  registered.sort(
    (a, b) =>
      +b.date - +a.date ||
      +b.createdAt - +a.createdAt ||
      b.id.localeCompare(a.id),
  );
  const opening = openingRecord ?? emptyTax();
  const available = {
    igst: input.igst + opening.igst,
    cgst: input.cgst + opening.cgst,
    state: input.state + opening.state,
  };
  const { payable, remaining } = settle(output, available);
  const sales = registered.filter((entry) => entry.type === "SALE");
  const purchases = registered.filter((entry) => entry.type === "PURCHASE");
  const entryType =
    view === "sales" ? "SALE" : view === "purchases" ? "PURCHASE" : null;
  const visibleEntries = entryType === "SALE" ? sales : purchases;

  const generatedGst: Partial<
    Record<GeneratorReportKey, [GstSection, ("SALE" | "PURCHASE")?]>
  > = {
    gstOverview: ["overview"],
    gstOutput: ["transactions", "SALE"],
    gstInput: ["transactions", "PURCHASE"],
    gstParties: ["parties"],
    gstSettlement: ["settlement"],
    gstReview: ["reconcile"],
    gstPreparation: ["returns"],
  };
  const renderGst = (section?: GstSection, register?: "SALE" | "PURCHASE") =>
    business && (
      <GstWorkspace
        key={"gst:" + business.id + (section ?? "") + (register ?? "")}
        initialSection={section}
        initialRegister={register}
        business={business}
        period={period}
        periodLabel={periodLabel}
        start={start.toISOString().slice(0, 10)}
        end={end.toISOString().slice(0, 10)}
        entries={registered}
        records={invoiceRecords}
        opening={opening}
        output={output}
        input={input}
        available={available}
        payable={payable}
        remaining={remaining}
        applyPeriod={(period) =>
          rememberWorkspace({ businessId: business.id, month, period })
        }
        openingControl={
          <OpeningCreditDialog
            businessId={business.id}
            month={month}
            period={period}
            periodLabel={periodLabel}
            values={{
              igst: rupees(opening.igst).replace(/[₹,]/g, ""),
              cgst: rupees(opening.cgst).replace(/[₹,]/g, ""),
              state: rupees(opening.state).replace(/[₹,]/g, ""),
            }}
          />
        }
      />
    );

  const financialView = view === "gst" || view === "reports";

  return (
    <>
      <ScreenTitle title={workspaceTitle(query)} />
      <Shell
        userName={userName}
        businesses={businesses}
        business={business}
        view={view}
        month={month}
        period={period}
        settingsSection={settingsSection}
        invoiceSection={invoiceSection}
        onInvoiceList={() => setInvoiceListRevision((revision) => revision + 1)}
      />
      <main
        className={
          view === "gst"
            ? "container dashboard gst-summary"
            : view === "reports"
              ? "container dashboard reports-workspace"
              : "container dashboard"
        }
        id="main-content"
      >
        {ledger.suspendedBusinessCount > 0 && (
          <p className="gstr2b-notice" role="status">
            {ledger.suspendedBusinessCount === 1
              ? "One business is suspended."
              : `${ledger.suspendedBusinessCount} businesses are suspended.`}{" "}
            Contact LekhaVahi support to restore access.
          </p>
        )}
        {view !== "settings" &&
          view !== "invoice" &&
          view !== "items" &&
          !paymentsView && (
            <header
              className={
                view === "dashboard" || financialView
                  ? "workspace-header dashboard-heading"
                  : "workspace-header"
              }
            >
              {view !== "dashboard" && !financialView && (
                <IndianRupee
                  className="workspace-header-watermark"
                  strokeWidth={1}
                  aria-hidden="true"
                />
              )}
              <div className="workspace-header-identity">
                {business && view !== "dashboard" && !financialView && (
                  <span className="workspace-header-icon">
                    <Building2 aria-hidden />
                  </span>
                )}
                <div>
                  <h1>
                    {view === "dashboard" && business
                      ? business.name
                      : viewLabels[view]}
                  </h1>
                  {business && (
                    <p>
                      {view !== "dashboard" && <strong>{business.name}</strong>}
                      <span>GSTIN {business.gstin}</span>
                    </p>
                  )}
                </div>
              </div>
              <div className="workspace-header-actions">
                <PeriodFilter
                  key={period + month + view + business?.id}
                  businessId={business?.id}
                  view={view}
                  month={month}
                  initialKind={period}
                />
              </div>
            </header>
          )}

        {blocked ? (
          <section className="panel stack">
            <h2>Access unavailable</h2>
            <p>Your business role or plan does not include this section.</p>
            <Link href="/settings/team">Business team</Link>
          </section>
        ) : !workspaceSelection || businessLedger.status === "loading" ? (
          <WorkspaceLoader />
        ) : businessLedger.status === "error" ? (
          <section className="panel stack">
            <p role="alert">Could not load this business’s ledger.</p>
            <div>
              <button type="button" onClick={businessLedger.retry}>
                Retry
              </button>
            </div>
          </section>
        ) : view === "items" ? (
          <InventoryWorkspace businessId={business?.id} />
        ) : paymentsView ? (
          <Payments
            key={`${view}:${business?.id}:${query.invoiceType ?? ""}:${query.openOnly ?? ""}:${query.recordPayment ?? ""}`}
            business={business}
            invoiceRecords={invoiceRecords}
            data={receivables}
            initialType={query.invoiceType}
            openOnly={query.openOnly === "1"}
            recordPayment={query.recordPayment}
            history={view === "payment-history"}
            navigationHref={viewUrl(
              view === "payments" ? "payment-history" : "payments",
              business?.id,
              month,
              undefined,
              period,
            )}
          />
        ) : view === "invoice" &&
          (invoiceSection === "customers" || invoiceSection === "suppliers") ? (
          <TradingDirectory
            key={invoiceSection}
            kind={invoiceSection === "suppliers" ? "SUPPLIER" : "CUSTOMER"}
          />
        ) : view === "invoice" ? (
          <InvoiceBuilder
            key={`${business?.id ?? "new"}:${invoiceSection ?? ""}:${invoiceListRevision}:${query.startInvoice ?? ""}:${query.invoiceType ?? ""}:${query.edit ?? ""}:${query.drafts ?? ""}`}
            businesses={
              access?.owner === false && business ? [business] : businesses
            }
            activeBusinessId={business?.id}
            records={invoiceRecords}
            startInvoice={invoiceDestination}
            initialEditing={
              query.edit === "1" ||
              (!route && !!invoiceDestination && invoiceDestination !== "new")
            }
            initialDraftsOnly={query.drafts === "1"}
            initialType={query.invoiceType === "PURCHASE" ? "PURCHASE" : "SALE"}
            period={period}
            preferences={ledger.invoicePreferences}
            onPreferencesChange={(id, preferences) =>
              ledger.commit({
                kind: "invoice-preferences",
                businessId: id,
                value: preferences,
              })
            }
            onSave={(record, receipt, movements) =>
              ledger.commit({
                kind: "invoice",
                value: record,
                receipt,
                movements,
              })
            }
          />
        ) : view === "settings" ? (
          <SettingsWorkspace
            query={query}
            business={business}
            businesses={businesses}
            month={month}
            period={period}
            settingsSection={settingsSection}
            phoneSandbox={phoneSandbox}
          />
        ) : !business ? (
          <section className="panel onboarding">
            <h2>Add your first business</h2>
            <BusinessForm month={month} period={period} />
          </section>
        ) : (
          <>
            {view === "dashboard" && (
              <BusinessDashboard
                key={business.id}
                businessId={business.id}
                month={month}
                period={period}
                start={start.toISOString().slice(0, 10)}
                end={end.toISOString().slice(0, 10)}
                gstPayable={totalTax(payable)}
                unusedItc={totalTax(remaining)}
                records={invoiceRecords}
                data={receivables}
              />
            )}
            {view === "gst" && renderGst()}
            {entryType && (
              <>
                <div className="builder-footer">
                  <Link
                    className="home-link secondary"
                    href={newInvoiceUrl(entryType)}
                  >
                    <Plus aria-hidden />{" "}
                    {entryType === "SALE"
                      ? "New sales invoice"
                      : "New purchase invoice"}
                  </Link>
                </div>
                <EntryList
                  title={
                    entryType === "SALE"
                      ? "Sales invoices"
                      : "Purchase invoices"
                  }
                  entries={visibleEntries}
                  period={periodLabel}
                  editHref={(entry) =>
                    entry.invoiceRecordId
                      ? invoiceDetailUrl(entry.invoiceRecordId, true)
                      : undefined
                  }
                />
              </>
            )}
            {view === "reports" && (
              <ReportIndex
                businessName={business.name}
                render={(report) => {
                  const gst = generatedGst[report];
                  if (gst) return renderGst(...gst);
                  if (report === "balances")
                    return (
                      <PartyBalancesReport
                        key={business.id + periodLabel}
                        businessName={business.name}
                        invoices={invoiceRows}
                        payments={cashRows}
                        start={start.toISOString().slice(0, 10)}
                        end={new Date(+end - 86_400_000)
                          .toISOString()
                          .slice(0, 10)}
                      />
                    );
                  if (
                    report === "customerLedger" ||
                    report === "supplierLedger" ||
                    report === "statement" ||
                    report === "confirmation"
                  ) {
                    return (
                      <PartyLedgerReport
                        key={
                          business.id +
                          report +
                          start.toISOString() +
                          end.toISOString()
                        }
                        businessName={business.name}
                        invoices={invoiceRows}
                        payments={cashRows}
                        direction={
                          report === "customerLedger"
                            ? "SALE"
                            : report === "supplierLedger"
                              ? "PURCHASE"
                              : undefined
                        }
                        confirmation={report === "confirmation"}
                        signatureImage={
                          ledger.invoicePreferences[business.id]?.signatureImage
                        }
                        start={start.toISOString().slice(0, 10)}
                        end={new Date(+end - 86_400_000)
                          .toISOString()
                          .slice(0, 10)}
                      />
                    );
                  }
                  if (report === "receivables" || report === "payables") {
                    return (
                      <AgeingReport
                        key={business.id + report}
                        type={report === "receivables" ? "SALE" : "PURCHASE"}
                        data={receivables}
                        businessName={business.name}
                      />
                    );
                  }
                  if (report === "sales" || report === "cash") {
                    const kind = report === "sales" ? "invoices" : "cash";
                    return (
                      <ActivityReport
                        key={
                          business.id +
                          kind +
                          start.toISOString() +
                          end.toISOString()
                        }
                        kind={kind}
                        rows={report === "sales" ? invoiceRows : cashRows}
                        businessName={business.name}
                        start={start.toISOString().slice(0, 10)}
                        end={new Date(+end - 86_400_000)
                          .toISOString()
                          .slice(0, 10)}
                      />
                    );
                  }
                  if (report === "inventory") {
                    return (
                      <InventoryReports
                        key={"inventory:" + business.id}
                        businessId={business.id}
                        businessName={business.name}
                        start={start.toISOString().slice(0, 10)}
                        end={end.toISOString().slice(0, 10)}
                        receivables={receivables}
                      />
                    );
                  }
                  const groups = [
                    { label: "Sales", entries: sales },
                    { label: "Purchases", entries: purchases },
                  ].map(({ label, entries }) => ({
                    label,
                    count: entries.length,
                    total: entries.reduce(
                      (sum, entry) => sum + entry.totalPaise,
                      0n,
                    ),
                    taxable: entries.reduce(
                      (sum, entry) => sum + entry.taxablePaise,
                      0n,
                    ),
                    gst: entries.reduce(
                      (sum, entry) => sum + entry.gstPaise,
                      0n,
                    ),
                  }));
                  return (
                    <section
                      className="panel stack financial-report"
                      id="gst-period-report"
                    >
                      <div className="section-heading">
                        <h2>GST period report</h2>
                        <ReportActions
                          id="gst-period-report"
                          title="GST period report"
                          filename={documentName(
                            business.name,
                            "GST-PERIOD-REPORT",
                            start.toISOString().slice(0, 10),
                            lastDayOfPeriod(end.toISOString().slice(0, 10)),
                          )}
                          summary={[
                            business.name,
                            periodLabel,
                            ...groups.map(
                              (group) =>
                                group.label +
                                ": " +
                                rupees(group.total) +
                                " · GST " +
                                rupees(group.gst),
                            ),
                          ]}
                        />
                      </div>
                      <p>
                        {business.name} · {periodLabel}
                      </p>
                      <ReportComparison
                        rows={groups.map((group) => ({
                          label: group.label,
                          value: group.total,
                          formatted: rupees(group.total),
                        }))}
                      />
                      <div className="tax-grid report-grid">
                        {groups.map((group) => (
                          <section key={group.label} className="tax-card">
                            <h3>{group.label}</h3>
                            <dl>
                              <div>
                                <dt>Entries</dt>
                                <dd>{group.count}</dd>
                              </div>
                              <div>
                                <dt>Taxable value</dt>
                                <dd>{rupees(group.taxable)}</dd>
                              </div>
                              <div>
                                <dt>GST</dt>
                                <dd>{rupees(group.gst)}</dd>
                              </div>
                              <div>
                                <dt>Invoice total</dt>
                                <dd>{rupees(group.total)}</dd>
                              </div>
                            </dl>
                          </section>
                        ))}
                      </div>
                      <EntryList
                        title="Period entries"
                        entries={registered}
                        period={periodLabel}
                        className="report-entries"
                      />
                    </section>
                  );
                }}
              />
            )}
          </>
        )}
      </main>
    </>
  );
}
