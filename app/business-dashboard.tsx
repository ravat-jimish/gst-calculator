"use client";

import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined, ChevronRight, Clock3, FilePlus2, Layers, ReceiptIndianRupee, ShoppingBag, TriangleAlert, Wallet } from "lucide-react";
import { formatInvoiceAmount, invoiceDefaults, invoiceDisplayDate, type InvoiceCurrency } from "@/features/invoices/domain/invoice";
import type { PeriodKind } from "../lib/period";
import type { Receivables } from "@/features/payments/receivables";
import { invoiceSectionUrl, viewUrl } from "../lib/views";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { LedgerLink } from "./ledger-context";

type Amounts = Map<InvoiceCurrency, bigint>;

function addAmount(totals: Amounts, currency: InvoiceCurrency, amount: bigint) {
  totals.set(currency, (totals.get(currency) ?? 0n) + amount);
}

function CurrencyTotals({ totals }: { totals: Amounts }) {
  if (!totals.size) return <strong>{formatInvoiceAmount(0n)}</strong>;
  return <>{[...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) =>
    <strong key={currency}>{formatInvoiceAmount(amount, { ...invoiceDefaults, currency })}{currency !== "INR" && ` ${currency}`}</strong>)}</>;
}

export function BusinessDashboard({ businessId, month, period, start, end, gstPayable, unusedItc, records, data }: {
  businessId: string; month: string; period: PeriodKind; start: string; end: string;
  gstPayable: bigint; unusedItc: bigint; records: InvoiceRecord[]; data: Receivables;
}) {

  const url = (view: Parameters<typeof viewUrl>[0]) => viewUrl(view, businessId, month, undefined, period);
  const invoiceUrl = invoiceSectionUrl("create", businessId, month, period);
  const paymentsUrl = url("payments");
  const inPeriod = (date: string) => date >= start && date < end;
  const sales: Amounts = new Map();
  const purchases: Amounts = new Map();
  const received: Amounts = new Map();
  const paid: Amounts = new Map();
  const receivable: Amounts = new Map();
  const payable: Amounts = new Map();
  const invoices = data.invoices;
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const open = invoices.filter((invoice) => invoice.total > invoice.paid);
  for (const invoice of invoices) {
    if (inPeriod(invoice.date)) addAmount(invoice.type === "SALE" ? sales : purchases, invoice.format?.currency ?? "INR", invoice.total);
  }
  for (const invoice of open) {
    addAmount(invoice.type === "SALE" ? receivable : payable, invoice.format?.currency ?? "INR", invoice.total - invoice.paid);
  }

  const activity = invoices.filter((invoice) => inPeriod(invoice.date)).map((invoice) => ({
    id: invoice.id, date: invoice.date, title: `${invoice.type === "SALE" ? "Sale" : "Purchase"} · ${invoice.number}`,
    party: invoice.customer, amount: formatInvoiceAmount(invoice.total, invoice.format), href: invoiceUrl,
  }));
  for (const receipt of data.receipts) {
    if (!inPeriod(receipt.date)) continue;
    const invoice = invoiceById.get(receipt.allocations[0]?.invoiceId);
    if (!invoice) continue;
    const total = receipt.allocations.reduce((sum, line) => sum + line.amount, 0n);
    addAmount(invoice.type === "SALE" ? received : paid, invoice.format?.currency ?? "INR", total);
    activity.push({ id: receipt.id, date: receipt.date, title: invoice.type === "SALE" ? "Payment received" : "Payment made",
      party: invoice.customer, amount: formatInvoiceAmount(total, invoice.format), href: url("payment-history") });
  }

  const attention = [...open].sort((a, b) => Number(b.paid > 0n) - Number(a.paid > 0n) || a.date.localeCompare(b.date)).slice(0, 2);
  const draft = records.find((record) => record.businessId === businessId && record.status === "draft");

  return <>
    <nav className="business-dashboard-actions" aria-label="Quick actions">
      <LedgerLink className="home-link dashboard-primary-action" href={invoiceUrl + "&startInvoice=new&invoiceType=SALE"}><ReceiptIndianRupee aria-hidden /> Record sale</LedgerLink>
      <LedgerLink className="home-link secondary" href={invoiceUrl + "&startInvoice=new&invoiceType=PURCHASE"}><ShoppingBag aria-hidden /> Record purchase</LedgerLink>
      <LedgerLink className="home-link secondary" href={invoiceUrl + "&startInvoice=new"}><FilePlus2 aria-hidden /> Create invoice</LedgerLink>
      <LedgerLink className="home-link secondary" href={paymentsUrl + "&recordPayment=1"}><Wallet aria-hidden /> Record payment</LedgerLink>
    </nav>
    <div className="business-dashboard-balances">
      {([
        { title: "To receive", totals: receivable, type: "SALE", tone: "receive", Icon: ArrowDownLeft },
        { title: "To pay", totals: payable, type: "PURCHASE", tone: "pay", Icon: ArrowUpRight },
      ] as const).map(({ title, totals, type, tone, Icon }) => <LedgerLink key={type} className={`panel dashboard-balance dashboard-tone-${tone}`}
        href={paymentsUrl + `&invoiceType=${type}&openOnly=1`}>
        <span className="action-icon"><Icon aria-hidden /></span>
        <span className="dashboard-balance-text">
          <span>{title}</span>
          <span className="dashboard-balance-values"><CurrencyTotals totals={totals} /></span>
          <small>{open.filter((invoice) => invoice.type === type).length} open invoices</small>
        </span>
      </LedgerLink>)}
    </div>
    <div className="business-dashboard-grid">
      <section className="panel dashboard-period dashboard-tone-period">
        <h2><ChartNoAxesCombined aria-hidden /> This period</h2>
        <dl className="dashboard-summary-values">
          {([["Sales", sales], ["Purchases", purchases], ["Payments received", received], ["Payments made", paid]] as const)
            .map(([label, totals]) => <div key={label}><dt>{label}</dt><dd><CurrencyTotals totals={totals} /></dd></div>)}
        </dl>
      </section>
      <section className="panel dashboard-gst dashboard-tone-gst">
        <div className="section-heading"><h2><Layers aria-hidden /> GST Summary</h2>
          <LedgerLink className="text-link" href={url("gst")}>View breakdown</LedgerLink>
        </div>
        <dl className="dashboard-summary-values">
          <div><dt>Est. GST payable</dt><dd><strong>{formatInvoiceAmount(gstPayable)}</strong></dd></div>
          <div><dt>Est. unused ITC</dt><dd><strong>{formatInvoiceAmount(unusedItc)}</strong></dd></div>
        </dl>
      </section>
      <section className="panel dashboard-attention dashboard-tone-attention">
        <h2><TriangleAlert aria-hidden /> Needs attention</h2>
        {(attention.length > 0 || draft) ? <ul className="dashboard-rows">
          {attention.map((invoice) => <li key={invoice.id}><LedgerLink href={paymentsUrl + `&recordPayment=${encodeURIComponent(invoice.id)}`}>
            <span><strong>{invoice.number}</strong><small>{invoice.customer}{invoice.paid > 0n && " · Partially paid"}</small></span>
            <span className="dashboard-row-amount">{formatInvoiceAmount(invoice.total - invoice.paid, invoice.format)}<small>{invoice.type === "SALE" ? "To receive" : "To pay"}</small></span>
            <ChevronRight aria-hidden />
          </LedgerLink></li>)}
          {draft && <li><LedgerLink href={invoiceUrl + `&startInvoice=${encodeURIComponent(draft.id)}`}>
            <span><strong>{draft.draft.number || "Untitled invoice"}</strong><small>Draft</small></span>
            <span className="dashboard-row-amount">Continue draft</span><ChevronRight aria-hidden />
          </LedgerLink></li>}
        </ul> : <p className="muted">No outstanding invoices or drafts.</p>}
      </section>
      <section className="panel dashboard-recent">
        <div className="section-heading"><h2><Clock3 aria-hidden /> Recent activity</h2>
          <LedgerLink className="text-link" href={url("reports")}>Reports</LedgerLink>
        </div>
        {activity.length ? <ul className="dashboard-rows">
          {activity.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map((item) => <li key={item.id}>
            <LedgerLink href={item.href}>
              <span><strong>{item.title}</strong><small>{item.party} · {invoiceDisplayDate(item.date)}</small></span>
              <span className="dashboard-row-amount">{item.amount}</span><ChevronRight aria-hidden />
            </LedgerLink>
          </li>)}
        </ul> : <p className="muted">No activity in this period.</p>}
      </section>
    </div>
  </>;
}
