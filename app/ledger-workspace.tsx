"use client";

import { useToast } from "./toast";
import { useSearchParams } from "next/navigation";
import { LedgerLink as Link, useLedger } from "./ledger-context";
import { ArrowDownLeft, ArrowUpRight, Building2, ChevronDown, CircleUserRound, Eye, IndianRupee, KeyRound, Mail, Pencil, Plus, ReceiptIndianRupee, Shield, ShoppingBag, Smartphone, Wallet, WalletCards, type LucideIcon } from "lucide-react";
import { appPath } from "../lib/app-path";
import { phoneOnlyEmailSuffix } from "../lib/phone";
import { businessDetailsUrl } from "../lib/business";
import { emptyTax, heads, invoiceAmounts, rupees, settle, totalTax } from "../lib/gst";
import { reportingPeriod, todayInIndia } from "../lib/period";
import { invoiceSectionLabels, invoiceSectionUrl, securityLabels, settingsLabels, viewLabels, viewUrl, workspaceTitle, type InvoiceSection, type SettingsSection, type View } from "../lib/views";
import { BusinessForm, OpeningCreditDialog, PasswordForm } from "./forms";
import { calculateInvoice } from "../lib/invoice-builder";
import { PrintReport, Shell } from "./shell";
import { ProfilePanel } from "./profile";
import { PhoneForm } from "./phone-form";
import { EmailSecurity, PasswordLink } from "./email-security";
import { ScreenTitle } from "./screen-title";
import { useMemo, useState } from "react";
import { InvoiceBuilder } from "./invoice-builder";
import { buildReceivables } from "../lib/receivables";
import { TradingDirectory } from "./trading-directory";
import { Payments } from "./payments";
import { BusinessDashboard } from "./business-dashboard";
import { Items } from "./items";
import { InventoryReports } from "./inventory-reports";
import { PeriodFilter } from "./period-filter";

const taxLabels = { igst: "IGST", cgst: "CGST", state: "SGST / UTGST" };
const settingsIcons = { profile: CircleUserRound, business: Building2, security: Shield };
const securityItems = { email: { title: securityLabels.email, Icon: Mail }, phone: { title: securityLabels.phone, Icon: Smartphone }, password: { title: securityLabels.password, Icon: KeyRound } };
type SecurityItem = keyof typeof securityItems;
const entryDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

export function LedgerWorkspace({ phoneSandbox }: { phoneSandbox: boolean }) {
  const [invoiceListRevision, setInvoiceListRevision] = useState(0);
  const query = Object.fromEntries(useSearchParams().entries());
  const ledger = useLedger();
  const invoiceRecords = useMemo(() => [...ledger.invoices.values()], [ledger.invoices]);
  const ledgerInvoiceIds = useMemo(() => new Map(invoiceRecords.flatMap((record) =>
    record.ledgerSource ? [[record.ledgerSource.entryId, record.id] as const] : [])), [invoiceRecords]);
  const user = ledger.owner;
  const view = Object.hasOwn(viewLabels, query.view ?? "") ? query.view as View : "dashboard";
  const paymentsView = view === "payments" || view === "payment-history";
  const invoiceSection = Object.hasOwn(invoiceSectionLabels, query.invoiceSection ?? "") ? query.invoiceSection as InvoiceSection : undefined;
  const settingsSection = Object.hasOwn(settingsLabels, query.section ?? "") ? query.section as SettingsSection : "profile";
  const profile = view === "settings" && settingsSection === "profile" ? user : null;
  const credential = user.hasPassword;
  const businesses = [...ledger.businesses.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const business = ledger.businesses.get(query.business) ?? businesses[0];
  const businessId = business?.id;
  const businessReceipts = businessId ? ledger.receipts.get(businessId) : undefined;
  const receivables = useMemo(() => buildReceivables(invoiceRecords, businessReceipts?.values() ?? [], businessId),
    [invoiceRecords, businessReceipts, businessId]);
  const businessSection = view === "settings" && settingsSection === "business";
  const detailId = query.details ?? "";
  const detail = businessSection && detailId ? ledger.businesses.get(detailId) : null;
  const today = todayInIndia();
  const { kind: period, startMonth: month, start, end, label: periodLabel } = reportingPeriod(query.month, query.period);
  const businessEntries = business && view !== "settings" ? ledger.entries.get(business.id) : undefined;
  const entries = businessEntries ? [...businessEntries.values()]
    .filter((entry) => entry.date >= start && entry.date < end)
    .sort((a, b) => +b.date - +a.date || +b.createdAt - +a.createdAt || b.id.localeCompare(a.id)) : [];
  const openingRecord = business && view !== "settings" ? ledger.opening(business.id, month) : undefined;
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
  for (const record of invoiceRecords) {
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
  const taxBreakdown = [
    { label: "Sales GST", amounts: output },
    { label: "Available ITC", amounts: available },
    { label: "Payable", amounts: payable },
    { label: "Unused ITC", amounts: remaining },
  ];
  const sales = registered.filter((entry) => entry.type === "SALE");
  const purchases = registered.filter((entry) => entry.type === "PURCHASE");
  const entryType = view === "sales" ? "SALE" : view === "purchases" ? "PURCHASE" : null;
  const visibleEntries = entryType === "SALE" ? sales : purchases;
  const href = (destination: View) => viewUrl(destination, business?.id, month, undefined, period);
  const securityHref = viewUrl("settings", business?.id, month, "security", period);
  const securityItem = typeof query.security === "string" && Object.hasOwn(securityItems, query.security) ? query.security as SecurityItem : null;
  const email = user.email.endsWith(phoneOnlyEmailSuffix) ? "" : user.email;
  const verifiedPhone = user.phoneNumberVerified ? user.phoneNumber : null;
  const securityStatus = { email: email || "Add an email address", phone: verifiedPhone || "Add a mobile number",
    password: credential ? "Change or reset password" : "Set a password" };
  const businessListHref = viewUrl("settings", business?.id, month, "business", period);
  const detailHref = (id: string, edit = false) => businessDetailsUrl(id, business?.id ?? "", month, edit, period);

  return <>
    <ScreenTitle title={workspaceTitle(query)} />
    <Shell businesses={businesses} business={business} view={view} month={month} period={period} settingsSection={settingsSection} invoiceSection={invoiceSection}
      onInvoiceList={() => setInvoiceListRevision((revision) => revision + 1)} />
    <main className={view === "gst" ? "container dashboard gst-summary" : "container dashboard"} id="main-content">
      {view !== "settings" && view !== "invoice" && view !== "items" && !paymentsView && <header className="workspace-header">
        <IndianRupee className="workspace-header-watermark" strokeWidth={1} aria-hidden="true" />
        <div className="workspace-header-identity">
          {business && <span className="workspace-header-icon"><Building2 aria-hidden /></span>}
          <div>
            <h1>{view === "dashboard" && business ? business.name : viewLabels[view]}</h1>
            {business && <p>
              {view !== "dashboard" && <strong>{business.name}</strong>}
              <span>GSTIN {business.gstin}</span>
            </p>}
          </div>
        </div>
        <div className="workspace-header-actions">
          {view === "gst" && business && <OpeningCreditDialog key={business.id + month + period}
            businessId={business.id} month={month} period={period} periodLabel={periodLabel} values={{
              igst: rupees(opening.igst).replace(/[₹,]/g, ""),
              cgst: rupees(opening.cgst).replace(/[₹,]/g, ""),
              state: rupees(opening.state).replace(/[₹,]/g, ""),
            }} />}
          <PeriodFilter key={period + month + view + business?.id} businessId={business?.id}
            view={view} month={month} initialKind={period} />
        </div>
      </header>}

      {view === "items" ? <Items businessId={business?.id} /> : paymentsView ? <Payments key={`${business?.id}:${query.invoiceType ?? ""}:${query.openOnly ?? ""}:${query.recordPayment ?? ""}`} business={business} invoiceRecords={invoiceRecords} data={receivables}
        initialType={query.invoiceType} openOnly={query.openOnly === "1"} recordPayment={query.recordPayment}
        history={view === "payment-history"} navigationHref={viewUrl(view === "payments" ? "payment-history" : "payments", business?.id, month, undefined, period)} />
        : view === "invoice" && (invoiceSection === "customers" || invoiceSection === "suppliers")
          ? <TradingDirectory key={invoiceSection} kind={invoiceSection === "suppliers" ? "SUPPLIER" : "CUSTOMER"} />
        : view === "invoice" ? <InvoiceBuilder key={`${business?.id ?? "new"}:${invoiceSection ?? ""}:${invoiceListRevision}:${query.startInvoice ?? ""}:${query.invoiceType ?? ""}`} businesses={businesses} activeBusinessId={business?.id} records={invoiceRecords}
        startInvoice={query.startInvoice} initialType={query.invoiceType === "PURCHASE" ? "PURCHASE" : "SALE"} period={period}
        section={invoiceSection} preferences={ledger.invoicePreferences}
        onPreferencesChange={(id, preferences) => ledger.commit({ kind: "invoice-preferences", businessId: id, value: preferences })}
        onSave={(record, receipt, movements) => ledger.commit({ kind: "invoice", value: record, receipt, movements })} />
        : view === "settings" ? <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {(Object.keys(settingsLabels) as SettingsSection[]).map((section) => {
            const Icon = settingsIcons[section];
            return <Link key={section} className="nav-link" aria-current={settingsSection === section ? "page" : undefined}
              href={viewUrl("settings", business?.id, month, section, period)}>
              <Icon aria-hidden /> {settingsLabels[section]}
            </Link>;
          })}
        </nav>
        {profile && <ProfilePanel profile={{
          ...profile, email: profile.email.endsWith(phoneOnlyEmailSuffix) ? "" : profile.email,
        }} />}
        {businessSection && detailId && <section className="panel">
          <Link href={businessListHref} className="text-link">Back to businesses</Link>
          <div className="section-heading business-detail-heading">
            <h2>{detail && query.edit === "1" ? "Edit business" : "Business details"}</h2>
            {detail && query.edit !== "1" && <Link className="icon-button profile-button" href={detailHref(detail.id, true)}
              aria-label="Edit business" title="Edit business"><Pencil aria-hidden /></Link>}
          </div>
          {!detail ? <p className="muted">This business is unavailable.</p> : query.edit === "1"
            ? <BusinessForm key={detail.id} month={month} period={period} fromSettings activeBusinessId={business?.id}
              business={detail} cancelHref={detailHref(detail.id)} />
            : <dl className="profile-details">
              <div><dt>Business name</dt><dd>{detail.name}</dd></div>
              <div><dt>GSTIN</dt><dd>{detail.gstin}</dd></div>
              <div><dt>Owner or contact name</dt><dd>{detail.ownerName || "Not added"}</dd></div>
              <div><dt>Business address</dt><dd className="business-address">{detail.address || "Not added"}</dd></div>
              <div><dt>Business type</dt><dd>{detail.constitution || "Not added"}</dd></div>
            </dl>}
        </section>}
        {businessSection && !detailId && <section className="panel business-panel">
          <h2>GST registrations</h2>
          {businesses.length > 0 && <ul className="registration-list">
            {businesses.map((item) => <li key={item.id}>
              <Building2 aria-hidden /><div><strong>{item.name}</strong><span>{item.gstin}</span></div>
              <Link className="icon-button view-business" href={detailHref(item.id)}
                aria-label={`View details for ${item.name}`} title="View business details"><Eye aria-hidden /></Link>
            </li>)}
          </ul>}
          <details key={business?.id ?? "first-business"} className="add-business">
            <summary className="icon-button" aria-label="Add a business" title="Add a business">
              <Plus aria-hidden />
            </summary>
            <div className="add-business-form">
              <h3>Add a business</h3>
              <BusinessForm month={month} period={period} fromSettings />
            </div>
          </details>
        </section>}
        {settingsSection === "security" && (securityItem ? <section className="panel security-detail">
          <Link href={securityHref} className="secondary home-link">Back to Security</Link>
          <h2>{securityItems[securityItem].title}</h2>
          {securityItem === "email" && <>
            {query.error && <p className="error form-intro" role="alert">This verification link is invalid or expired.</p>}
            <EmailSecurity email={email} verified={user.emailVerified} returnTo={securityHref + "&security=email"} />
          </>}
          {securityItem === "phone" && (verifiedPhone
            ? <p>{verifiedPhone} <span className="muted">· Verified</span></p>
            : user.emailVerified
              ? <><p className="muted form-intro">Verify a mobile number to sign in to this account by phone.</p>
                <PhoneForm link sandbox={phoneSandbox} onLinked={(phoneNumber) => ledger.commit({ kind: "profile", value: { phoneNumber, phoneNumberVerified: true } })} /></>
              : <Link href={securityHref + "&security=email"} className="text-link">Verify your email to add phone sign-in</Link>)}
          {securityItem === "password" && <>
            {credential && <>
              <p className="muted form-intro">Use at least 8 characters. Changing your password signs out your other sessions.</p>
              <PasswordForm />
            </>}
            {email && user.emailVerified
              ? <PasswordLink email={email} hasPassword={!!credential} />
              : <Link href={securityHref + "&security=email"} className="text-link">Verify your email to receive a password link</Link>}
          </>}
        </section> : <nav aria-label="Security options" className="panel security-list">
          <ul className="registration-list">
            {(Object.entries(securityItems) as [SecurityItem, typeof securityItems[SecurityItem]][]).map(([item, { title, Icon }]) =>
              <li key={item}>
                <Link href={securityHref + "&security=" + item} className="security-row">
                  <span className="action-icon"><Icon aria-hidden /></span>
                  <span><strong>{title}</strong><small>{securityStatus[item]}</small></span>
                </Link>
              </li>)}
          </ul>
        </nav>)}
      </div> : !business ? <section className="panel onboarding">
        <h2>Add your first business</h2>
        <BusinessForm month={month} period={period} />
      </section> : <>
        {view === "dashboard" && <BusinessDashboard key={business.id} businessId={business.id} month={month} period={period}
          start={start.toISOString().slice(0, 10)} end={end.toISOString().slice(0, 10)}
          gstPayable={totalTax(payable)} unusedItc={totalTax(remaining)} records={invoiceRecords} data={receivables} />}
        {view === "gst" && <>
          <div className="metrics">
            <Metric title="Est. GST payable" amount={totalTax(payable)} icon={Wallet} accent />
            <Metric title="Est. unused ITC" amount={totalTax(remaining)} icon={WalletCards} />
            <Metric title="Sales GST" amount={totalTax(output)} icon={ReceiptIndianRupee} />
            <Metric title="Purchase ITC" amount={totalTax(input)} icon={ShoppingBag} />
          </div>
            <section className="panel gst-tax-breakdown">
              <div className="section-heading">
                <h2>Tax breakdown</h2>
                <PrintReport />
              </div>
              <div className="tax-grid">
                {heads.map((head) => <section className="tax-card" key={head}>
                  <h3>{taxLabels[head]}</h3>
                  <dl>
                    {taxBreakdown.map(({ label, amounts }) =>
                      <div key={label}><dt>{label}</dt><dd>{rupees(amounts[head])}</dd></div>)}
                  </dl>
                </section>)}
              </div>
              <table className="gst-print-table" aria-label="Tax breakdown">
                <thead>
                  <tr>
                    <th scope="col">Tax head</th>
                    {taxBreakdown.map(({ label }) => <th key={label} scope="col">{label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {heads.map((head) => <tr key={head}>
                    <th scope="row">{taxLabels[head]}</th>
                    {taxBreakdown.map(({ label, amounts }) => <td key={label}>{rupees(amounts[head])}</td>)}
                  </tr>)}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    {taxBreakdown.map(({ label, amounts }) => <td key={label}>{rupees(totalTax(amounts))}</td>)}
                  </tr>
                </tfoot>
              </table>
              <p className="muted note">Available ITC includes eligible purchases and opening credit. Check the GST portal for your official ledger balance.
                {period !== "monthly" && " This estimate combines the selected period using opening credit from its first month."}</p>
            </section>
        </>}
        {entryType && <>
            <div className="builder-footer">
              <Link className="home-link secondary" href={invoiceSectionUrl("create", business.id, month, period) + `&startInvoice=new&invoiceType=${entryType}`}>
                <Plus aria-hidden /> {entryType === "SALE" ? "New sales invoice" : "New purchase invoice"}
              </Link>
            </div>
            <EntryList title={entryType === "SALE" ? "Sales invoices" : "Purchase invoices"} entries={visibleEntries} period={periodLabel}
              editHref={(entry) => entry.invoiceRecordId ? invoiceSectionUrl("create", business.id, month, period) + `&startInvoice=${encodeURIComponent(entry.invoiceRecordId)}` : undefined} />
          </>}
        {view === "reports" && <>
          <section className="panel">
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
                    <div><dt>Invoice total</dt><dd>{rupees(items.reduce((sum, item) => sum + item.totalPaise, 0n))}</dd></div>
                  </dl>
                </section>)}
            </div>
          </section>
          <EntryList title="Period entries" entries={registered} period={periodLabel} />
          <InventoryReports key={business.id} businessId={business.id} start={start.toISOString().slice(0, 10)}
            end={end.toISOString().slice(0, 10)} receivables={receivables} />
        </>}
      </>}
    </main>
  </>;
}

function Metric({ title, amount, icon: Icon, accent }: { title: string; amount: bigint; icon: LucideIcon; accent?: boolean }) {
  return <section className={accent ? "metric accent" : "metric"}>
    <p><span className="metric-icon"><Icon aria-hidden /></span>{title}</p>
    <strong>{rupees(amount)}</strong>
  </section>;
}

type LedgerEntry = {
  id: string; date: Date; invoice: string; type: "SALE" | "PURCHASE";
  invoiceRecordId?: string;
  referenceName: string | null;
  hasInvoicePdf: boolean;
  taxablePaise: bigint; gstPaise: bigint; totalPaise: bigint; rateBps: number; claimCredit: boolean;
};

function EntryList({ title, entries, period, reportsHref, className, editHref }: {
  title: string; entries: LedgerEntry[]; period: string; reportsHref?: string; className?: string;
  editHref?: (entry: LedgerEntry) => string | undefined;
}) {
  const showToast = useToast();
  return <section className={className ? `panel ${className}` : "panel"}>
    <div className="section-heading">
      <h2>{title}</h2>
      {reportsHref && <Link className="text-link" href={reportsHref}>View report</Link>}
    </div>
    {entries.length === 0 ? <div className="empty-state">
      <p>No entries for {period}.</p>
    </div> : <ul className="entry-list">
      {entries.map((entry) => {
        const isSale = entry.type === "SALE";
        const Icon = isSale ? ArrowUpRight : ArrowDownLeft;
        const edit = editHref?.(entry);
        return <li key={entry.id}>
          <details>
            <summary>
              <span className={isSale ? "entry-icon" : "entry-icon green"}><Icon aria-hidden /></span>
              <span className="entry-meta">
                <strong>{entry.invoice}</strong>
                {entry.referenceName && <span className="entry-reference">{entry.referenceName}</span>}
                <small>{isSale ? "Sale" : "Purchase"} · {entryDate.format(entry.date)}</small>
              </span>
              <span className="entry-amount"><strong>{rupees(entry.totalPaise)}</strong><small>GST {rupees(entry.gstPaise)}</small></span>
              <ChevronDown className="entry-chevron" aria-hidden />
            </summary>
            <dl className="entry-details">
              <div><dt>Taxable value</dt><dd>{rupees(entry.taxablePaise)}</dd></div>
              <div><dt>GST rate</dt><dd>{entry.invoiceRecordId === entry.id ? "Per line item" : `${entry.rateBps / 100}%`}</dd></div>
              {!isSale && <div><dt>ITC eligible</dt><dd>{entry.claimCredit ? "Yes" : "No"}</dd></div>}
              {entry.hasInvoicePdf && <div><dt>Attachment</dt><dd>
                <a className="text-link" href={appPath(`/api/invoice-files/${entry.id}`)}
                  onClick={() => showToast("Invoice download requested.", "info")}>Download PDF</a>
              </dd></div>}
            </dl>
          </details>
          {edit && <Link className="entry-edit-link home-link secondary" href={edit}
            aria-label={`Edit ${entry.invoice}`}><Pencil aria-hidden /> Edit</Link>}
        </li>;
      })}
    </ul>}
  </section>;
}
