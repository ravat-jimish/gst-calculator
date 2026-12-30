"use client";

import { permits } from "@/features/business-team/permissions";
import { useLedger } from "./ledger-context";
import { InstallInvitation } from "@/features/pwa/install";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  ChevronRight,
  Clock3,
  FilePlus2,
  Layers,
  ReceiptIndianRupee,
  ShoppingBag,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import {
  formatInvoiceAmount,
  invoiceDefaults,
  invoiceDisplayDate,
  type InvoiceCurrency,
} from "@/features/invoices/domain/invoice";
import { todayInIndia, type PeriodKind } from "../lib/period";
import type { Receivables } from "@/features/payments/receivables";
import {
  invoiceDetailUrl,
  newInvoiceUrl,
  viewUrl,
  outstandingPaymentsUrl,
  paymentRecordUrl,
} from "../lib/views";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { LedgerLink } from "./ledger-context";
import { paymentDueStatus } from "@/features/payments/payment-due";
import type { CSSProperties } from "react";

type Amounts = Map<InvoiceCurrency, bigint>;

function addAmount(totals: Amounts, currency: InvoiceCurrency, amount: bigint) {
  totals.set(currency, (totals.get(currency) ?? 0n) + amount);
}

function CurrencyTotals({ totals }: { totals: Amounts }) {
  if (!totals.size) return <strong>{formatInvoiceAmount(0n)}</strong>;
  return (
    <>
      {[...totals.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, amount]) => {
          const formatted =
            formatInvoiceAmount(amount, { ...invoiceDefaults, currency }) +
            (currency === "INR" ? "" : ` ${currency}`);
          return (
            <strong
              key={currency}
              style={
                { "--amount-characters": formatted.length } as CSSProperties
              }
            >
              {formatted}
            </strong>
          );
        })}
    </>
  );
}

export function BusinessDashboard({
  businessId,
  month,
  period,
  start,
  end,
  gstPayable,
  unusedItc,
  records,
  data,
}: {
  businessId: string;
  month: string;
  period: PeriodKind;
  start: string;
  end: string;
  gstPayable: bigint;
  unusedItc: bigint;
  records: InvoiceRecord[];
  data: Receivables;
}) {
  const access = useLedger().access[businessId];
  const can = (key: string) => !access || permits(access, key);
  const url = (view: Parameters<typeof viewUrl>[0]) =>
    viewUrl(view, businessId, month, undefined, period);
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
    if (inPeriod(invoice.date))
      addAmount(
        invoice.type === "SALE" ? sales : purchases,
        invoice.format?.currency ?? "INR",
        invoice.total,
      );
  }
  for (const invoice of open) {
    addAmount(
      invoice.type === "SALE" ? receivable : payable,
      invoice.format?.currency ?? "INR",
      invoice.total - invoice.paid,
    );
  }

  const activity = invoices
    .filter((invoice) => inPeriod(invoice.date))
    .map((invoice) => ({
      id: invoice.id,
      date: invoice.date,
      title: `${invoice.type === "SALE" ? "Sale" : "Purchase"} · ${invoice.number}`,
      party: invoice.customer,
      amount: formatInvoiceAmount(invoice.total, invoice.format),
      href: invoiceDetailUrl(invoice.id),
    }));
  for (const receipt of data.receipts) {
    if (!inPeriod(receipt.date)) continue;
    const invoice = invoiceById.get(receipt.allocations[0]?.invoiceId);
    if (!invoice) continue;
    const total = receipt.allocations.reduce(
      (sum, line) => sum + line.amount,
      0n,
    );
    addAmount(
      invoice.type === "SALE" ? received : paid,
      invoice.format?.currency ?? "INR",
      total,
    );
    activity.push({
      id: receipt.id,
      date: receipt.date,
      title: invoice.type === "SALE" ? "Payment received" : "Payment made",
      party: invoice.customer,
      amount: formatInvoiceAmount(total, invoice.format),
      href: url("payment-history"),
    });
  }

  const today = todayInIndia();
  const attention = open
    .flatMap((invoice) => {
      const status = paymentDueStatus(invoice.dueDate, today);
      return invoice.date <= today &&
        invoice.dueDate &&
        (status === "overdue" || status === "today" || status === "soon")
        ? [{ invoice, dueDate: invoice.dueDate, status }]
        : [];
    })
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.invoice.date.localeCompare(b.invoice.date) ||
        a.invoice.number.localeCompare(b.invoice.number),
    );
  const draft = records.find(
    (record) => record.businessId === businessId && record.status === "draft",
  );

  return (
    <>
      {can("dashboard.financials.view") && (
        <div className="business-dashboard-balances">
          {(
            [
              {
                title: "To receive",
                totals: receivable,
                type: "SALE",
                tone: "receive",
                Icon: ArrowDownLeft,
              },
              {
                title: "To pay",
                totals: payable,
                type: "PURCHASE",
                tone: "pay",
                Icon: ArrowUpRight,
              },
            ] as const
          ).map(({ title, totals, type, tone, Icon }) => {
            const count = open.filter(
              (invoice) => invoice.type === type,
            ).length;
            return (
              <LedgerLink
                key={type}
                className={`panel dashboard-balance dashboard-tone-${tone}`}
                href={outstandingPaymentsUrl(type)}
              >
                <span className="dashboard-balance-label">
                  <span className="action-icon">
                    <Icon aria-hidden />
                  </span>
                  {title}
                </span>
                <span className="dashboard-balance-values">
                  <CurrencyTotals totals={totals} />
                </span>
                <small>
                  {count} open {count === 1 ? "invoice" : "invoices"}
                </small>
              </LedgerLink>
            );
          })}
        </div>
      )}
      <nav className="business-dashboard-actions" aria-label="Quick actions">
        {can("sales.invoice.create") && (
          <LedgerLink
            className="home-link dashboard-primary-action"
            href={newInvoiceUrl("SALE")}
            prefetch
          >
            <ReceiptIndianRupee aria-hidden /> Record sale
          </LedgerLink>
        )}
        {can("purchase.invoice.create") && (
          <LedgerLink
            className="home-link secondary"
            href={newInvoiceUrl("PURCHASE")}
            prefetch
          >
            <ShoppingBag aria-hidden /> Record purchase
          </LedgerLink>
        )}
        {(can("sales.invoice.create") || can("purchase.invoice.create")) && (
          <LedgerLink
            className="home-link secondary"
            href={newInvoiceUrl()}
            prefetch
          >
            <FilePlus2 aria-hidden /> Create invoice
          </LedgerLink>
        )}
        {(can("payments.receive.create") || can("payments.pay.create")) && (
          <LedgerLink
            className="home-link secondary"
            href={paymentRecordUrl()}
            prefetch
          >
            <Wallet aria-hidden /> Record payment
          </LedgerLink>
        )}
      </nav>
      <div className="business-dashboard-grid">
        {can("dashboard.gst.view") && (
          <section className="panel dashboard-gst dashboard-tone-gst">
            <div className="section-heading">
              <h2>
                <Layers aria-hidden /> GST Summary
              </h2>
              <LedgerLink className="text-link" href={url("gst")}>
                View breakdown
              </LedgerLink>
            </div>
            <dl className="dashboard-summary-values">
              <div>
                <dt>Est. GST payable</dt>
                <dd>
                  <strong>{formatInvoiceAmount(gstPayable)}</strong>
                </dd>
              </div>
              <div>
                <dt>Est. unused ITC</dt>
                <dd>
                  <strong>{formatInvoiceAmount(unusedItc)}</strong>
                </dd>
              </div>
            </dl>
          </section>
        )}
        {can("dashboard.attention.view") && (
          <section className="panel dashboard-attention dashboard-tone-attention">
            <div className="section-heading">
              <h2>
                <TriangleAlert aria-hidden /> Needs attention
              </h2>
              {open.length > 0 && (
                <LedgerLink
                  className="text-link"
                  href={outstandingPaymentsUrl("")}
                >
                  View outstanding
                </LedgerLink>
              )}
            </div>
            {attention.length > 0 || draft ? (
              <ul className="dashboard-rows">
                {attention.slice(0, 3).map(({ invoice, dueDate, status }) => (
                  <li key={invoice.id}>
                    <LedgerLink href={paymentRecordUrl(invoice.id)}>
                      <span>
                        <strong>{invoice.number}</strong>
                        <small>{invoice.customer}</small>
                        <small className="dashboard-due-date" data-due={status}>
                          {status === "overdue"
                            ? "Overdue · "
                            : status === "today"
                              ? "Due today · "
                              : "Due "}
                          <time dateTime={dueDate}>
                            {invoiceDisplayDate(dueDate)}
                          </time>
                        </small>
                      </span>
                      <span className="dashboard-row-amount">
                        {formatInvoiceAmount(
                          invoice.total - invoice.paid,
                          invoice.format,
                        )}
                        <small>
                          {invoice.type === "SALE" ? "To receive" : "To pay"}
                        </small>
                      </span>
                      <ChevronRight aria-hidden />
                    </LedgerLink>
                  </li>
                ))}
                {draft && (
                  <li>
                    <LedgerLink href={invoiceDetailUrl(draft.id, true)}>
                      <span>
                        <strong>
                          {draft.draft.number || "Untitled invoice"}
                        </strong>
                        <small>Draft</small>
                      </span>
                      <span className="dashboard-row-amount">
                        Continue draft
                      </span>
                      <ChevronRight aria-hidden />
                    </LedgerLink>
                  </li>
                )}
              </ul>
            ) : (
              <p className="muted">
                {open.length
                  ? "No invoices overdue or due in the next 7 days."
                  : "No outstanding invoices or drafts."}
              </p>
            )}
            {attention.length > 3 && (
              <p className="muted dashboard-attention-more">
                {attention.length - 3} more overdue or due soon
              </p>
            )}
          </section>
        )}
        {can("dashboard.financials.view") && (
          <section className="panel dashboard-period dashboard-tone-period">
            <h2>
              <ChartNoAxesCombined aria-hidden /> This period
            </h2>
            <dl className="dashboard-summary-values">
              {(
                [
                  ["Sales", sales],
                  ["Purchases", purchases],
                  ["Payments received", received],
                  ["Payments made", paid],
                ] as const
              ).map(([label, totals]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <CurrencyTotals totals={totals} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {can("dashboard.activity.view") && (
          <section className="panel dashboard-recent">
            <div className="section-heading">
              <h2>
                <Clock3 aria-hidden /> Recent activity
              </h2>
              <LedgerLink className="text-link" href={url("reports")}>
                Reports
              </LedgerLink>
            </div>
            {activity.length ? (
              <ul className="dashboard-rows">
                {activity
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 4)
                  .map((item) => (
                    <li key={item.id}>
                      <LedgerLink href={item.href}>
                        <span>
                          <strong>{item.title}</strong>
                          <small>
                            {item.party} · {invoiceDisplayDate(item.date)}
                          </small>
                        </span>
                        <span className="dashboard-row-amount">
                          {item.amount}
                        </span>
                        <ChevronRight aria-hidden />
                      </LedgerLink>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="muted">No activity in this period.</p>
            )}
          </section>
        )}
      </div>
      <InstallInvitation />
    </>
  );
}
