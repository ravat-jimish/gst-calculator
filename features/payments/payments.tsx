"use client";

import { permits } from "@/features/business-team/permissions";
import { ArrowLeft, Eye, History, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { decimalToHundredths } from "@/lib/gst";
import {
  formatInvoiceAmount,
  invoiceDisplayDate,
} from "@/features/invoices/domain/invoice";
import { SavedInvoiceContent } from "@/features/invoices/components/invoice-builder";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { LedgerLink, useLedger } from "@/app/ledger-context";
import { todayInIndia } from "@/lib/period";
import type { Receipt, Receivable, Receivables } from "./receivables";
import { LoadingLabel } from "@/app/loading-indicator";
import { recordReceipt } from "./payment-actions";
import { AccountSelector } from "./accounts/selector";
import { assignPayment } from "./accounts/actions";
import { useToast } from "@/app/toast";
import {
  ListDateRange,
  ListFilterPanel,
  ListFilterSummary,
  ListFilterToggle,
  ListSearch,
  listDateRangeLabel,
} from "@/app/list-controls";
import { dueLabels, paymentDueStatus } from "./payment-due";

const balance = (invoice: Receivable) => invoice.total - invoice.paid;
const currency = (invoice: Receivable) => invoice.format?.currency ?? "INR";
const group = (invoice: Receivable) =>
  JSON.stringify([invoice.type, invoice.customerKey, currency(invoice)]);
const partyGstin = (invoice: Receivable) =>
  invoice.customerKey.startsWith("gstin:") ? invoice.customerKey.slice(6) : "";
const partyLabel = (invoice: Receivable) =>
  [invoice.customer, partyGstin(invoice)].filter(Boolean).join(" · ");
const matchesInvoice = (invoice: Receivable, query: string) =>
  [invoice.number, invoice.customer, partyGstin(invoice)].some((value) =>
    value.toLowerCase().includes(query),
  );
const amountText = (value: bigint) =>
  `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}`;
const paymentLabels = {
  paid: "Fully paid",
  partial: "Partially paid",
  unpaid: "Unpaid",
};

function paymentStatus(invoice: Receivable): keyof typeof paymentLabels {
  return balance(invoice) === 0n
    ? "paid"
    : invoice.paid > 0n
      ? "partial"
      : "unpaid";
}

function parseReceivedAmount(value: string) {
  const amount = value.trim();
  const grouped =
    /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{0,2})?$/.test(
      amount,
    );
  return decimalToHundredths(
    (grouped ? amount.replaceAll(",", "") : amount)
      .replace(/^\./, "0.")
      .replace(/\.$/, ""),
  );
}

export function Payments({
  business,
  invoiceRecords,
  history,
  navigationHref,
  initialType,
  openOnly,
  recordPayment,
  data,
}: {
  business?: { id: string; name: string };
  invoiceRecords: InvoiceRecord[];
  history: boolean;
  navigationHref: string;
  initialType?: string;
  openOnly?: boolean;
  recordPayment?: string;
  data: Receivables;
}) {
  const businessId = business?.id;
  const { commit, access, paymentAccounts } = useLedger();
  const accounts = businessId ? (paymentAccounts.get(businessId) ?? []) : [];
  const [assigning, setAssigning] = useState(false);
  const scope = businessId ? access[businessId] : undefined;
  const can = (key: string) => permits(scope, key);
  const canRecord = (invoice: Receivable) =>
    can("payments.allocation.create") &&
    can(
      invoice.type === "SALE"
        ? "payments.receive.create"
        : "payments.pay.create",
    );
  const outstanding = data.invoices.filter(
    (invoice) => balance(invoice) > 0n && canRecord(invoice),
  );
  const [receipt, setReceipt] = useState<{ invoice?: Receivable } | undefined>(
    () => {
      const invoice = outstanding.find(({ id }) => id === recordPayment);
      return !history &&
        (invoice || (recordPayment === "1" && outstanding.length))
        ? { invoice }
        : undefined;
    },
  );
  const [invoiceType, setInvoiceType] = useState(
    initialType === "SALE" || initialType === "PURCHASE" ? initialType : "",
  );
  const [status, setStatus] = useState(openOnly ? "open" : "");
  const [dueFilter, setDueFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [preview, setPreview] = useState<InvoiceRecord>();
  const [search, setSearch] = useState("");
  const toast = useToast();

  const invoices = data.invoices;
  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const recordById = new Map(
    invoiceRecords
      .filter(
        (record) =>
          record.businessId === businessId && record.status === "saved",
      )
      .map((record) => [record.id, record]),
  );
  const matchingType = invoices.filter(
    (invoice) => !invoiceType || invoice.type === invoiceType,
  );
  const parties = new Map(
    matchingType.map((invoice) => [invoice.customerKey, partyLabel(invoice)]),
  );
  const query = search.trim().toLowerCase();
  const today = todayInIndia();
  const inRange = (date: string) =>
    (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
  const visibleInvoices = matchingType.filter(
    (invoice) =>
      matchesInvoice(invoice, query) &&
      inRange(invoice.date) &&
      (!dueFilter ||
        (balance(invoice) > 0n &&
          paymentDueStatus(invoice.dueDate, today) === dueFilter)) &&
      (!customerFilter || customerFilter === invoice.customerKey) &&
      (!status ||
        (status === "open"
          ? balance(invoice) > 0n
          : paymentStatus(invoice) === status)),
  );
  const visibleReceipts = history
    ? data.receipts.filter(
        (receipt) =>
          inRange(receipt.date) &&
          (!invoiceType ||
            receipt.allocations.some(
              ({ invoiceId }) =>
                invoiceById.get(invoiceId)?.type === invoiceType,
            )) &&
          (!query ||
            receipt.reference.toLowerCase().includes(query) ||
            accounts.some(
              (a) =>
                a.id === receipt.accountId &&
                a.name.toLowerCase().includes(query),
            ) ||
            receipt.allocations.some(({ invoiceId }) => {
              const invoice = invoiceById.get(invoiceId);
              return invoice && matchesInvoice(invoice, query);
            })),
      )
    : [];
  const typeLabel =
    invoiceType === "SALE"
      ? history
        ? "Received"
        : "Sales"
      : invoiceType === "PURCHASE"
        ? history
          ? "Paid"
          : "Purchases"
        : history
          ? "All payments"
          : "All invoices";
  const filtersLabel = history ? "Payment history filters" : "Invoice filters";
  const filterToggle = (
    <ListFilterToggle
      id="payment-filters"
      open={filtersOpen}
      label={filtersLabel}
      onToggle={() => setFiltersOpen(!filtersOpen)}
      disabled={!business}
    />
  );

  return (
    <>
      <header className="builder-heading payments-heading">
        <div>
          <h1>{history ? "Payment history" : "Payments"}</h1>
          {business && <p className="muted">{business.name}</p>}
        </div>
        {business && (
          <ListSearch
            className="payment-search"
            label={
              history ? "Search payment history" : "Search payment invoices"
            }
            placeholder={
              history
                ? "Invoice, party, account, or reference"
                : "Invoice number, party, or GSTIN"
            }
            value={search}
            onChange={setSearch}
          />
        )}
        {history ? (
          <div className="payment-heading-actions">
            {filterToggle}
            {business && can("payments.accounts.view") && (
              <LedgerLink
                className="home-link secondary"
                href="/payments/accounts"
              >
                Accounts
              </LedgerLink>
            )}
            <LedgerLink className="home-link secondary" href={navigationHref}>
              <ArrowLeft aria-hidden /> Payments
            </LedgerLink>
          </div>
        ) : (
          <div className="payment-heading-actions">
            {filterToggle}
            {business && can("payments.accounts.view") && (
              <LedgerLink
                className="home-link secondary"
                href="/payments/accounts"
              >
                Accounts
              </LedgerLink>
            )}
            {business && can("payments.history.view") && (
              <LedgerLink
                className="icon-button secondary"
                href={navigationHref}
                aria-label="Payment history"
                title="Payment history"
              >
                <History aria-hidden />
              </LedgerLink>
            )}
            <button
              type="button"
              className="button-with-icon"
              disabled={!outstanding.length}
              onClick={() => setReceipt({})}
            >
              <Plus aria-hidden /> Record payment
            </button>
          </div>
        )}
      </header>
      {business && (
        <>
          <ListFilterSummary
            label={
              history
                ? "Current payment history filters"
                : "Current invoice filters"
            }
            onReset={() => {
              setInvoiceType("");
              setCustomerFilter("");
              setStatus("");
              setDueFilter("");
              setSearch("");
              setFromDate("");
              setToDate("");
            }}
          >
            <span>{typeLabel}</span>
            {!history && (
              <>
                <span>
                  {parties.get(customerFilter) ??
                    (invoiceType === "SALE"
                      ? "All customers"
                      : invoiceType === "PURCHASE"
                        ? "All suppliers"
                        : "All parties")}
                </span>
                <span>
                  {status === "open"
                    ? "Outstanding"
                    : (paymentLabels[status as keyof typeof paymentLabels] ??
                      "All statuses")}
                </span>
                {dueFilter && (
                  <span>{dueLabels[dueFilter as keyof typeof dueLabels]}</span>
                )}
              </>
            )}
            {(fromDate || toDate) && (
              <span>{listDateRangeLabel(fromDate, toDate)}</span>
            )}
          </ListFilterSummary>
          <ListFilterPanel
            id="payment-filters"
            open={filtersOpen}
            label={filtersLabel}
          >
            <label>
              {history ? "Payment direction" : "Invoice type"}
              <select
                value={invoiceType}
                onChange={(event) => {
                  setInvoiceType(event.target.value);
                  setCustomerFilter("");
                }}
              >
                <option value="">
                  {history ? "All payments" : "All invoices"}
                </option>
                <option value="SALE">{history ? "Received" : "Sales"}</option>
                <option value="PURCHASE">
                  {history ? "Paid" : "Purchases"}
                </option>
              </select>
            </label>
            {!history && (
              <>
                <label>
                  {invoiceType === "SALE"
                    ? "Customer"
                    : invoiceType === "PURCHASE"
                      ? "Supplier"
                      : "Customer or supplier"}
                  <select
                    value={customerFilter}
                    onChange={(event) => setCustomerFilter(event.target.value)}
                  >
                    <option value="">All parties</option>
                    {[...parties]
                      .sort(([, a], [, b]) => a.localeCompare(b))
                      .map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Payment status
                  <select
                    value={status}
                    onChange={(event) => setStatus(event.target.value)}
                  >
                    <option value="">All statuses</option>
                    <option value="open">Outstanding</option>
                    {Object.entries(paymentLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Outstanding due status
                  <select
                    value={dueFilter}
                    onChange={(event) => setDueFilter(event.target.value)}
                  >
                    <option value="">All due statuses</option>
                    {Object.entries(dueLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <ListDateRange
              label={history ? "Payment date" : "Invoice date"}
              from={fromDate}
              to={toDate}
              onFrom={setFromDate}
              onTo={setToDate}
            />
          </ListFilterPanel>
        </>
      )}
      {!business ? (
        <p className="panel">Add a business to record customer payments.</p>
      ) : history ? (
        visibleReceipts.length ? (
          <ul className="invoice-records">
            {visibleReceipts.map((payment) => {
              const first = invoiceById.get(payment.allocations[0]?.invoiceId);
              const total = payment.allocations.reduce(
                (sum, { amount }) => sum + amount,
                0n,
              );
              return (
                <li className="panel payment-history-card" key={payment.id}>
                  <div className="payment-history-heading">
                    <div>
                      <h2>
                        {payment.allocations.length === 1 && first
                          ? `Invoice ${first.number}`
                          : first?.customer || "Payment"}
                      </h2>
                      <p className="muted">
                        {payment.allocations.length === 1 &&
                          first &&
                          `${first.customer} · `}
                        {first?.type === "PURCHASE" ? "Paid" : "Received"} ·{" "}
                        {invoiceDisplayDate(payment.date)}
                        {payment.allocations.length > 1 &&
                          ` · ${payment.allocations.length} invoices`}
                        {payment.reference && ` · ${payment.reference}`}
                      </p>
                    </div>
                    <strong>{formatInvoiceAmount(total, first?.format)}</strong>
                  </div>
                  {first && businessId && can("payments.accounts.view") && (
                    <div className="account-assignment">
                      <span>
                        {first.type === "SALE" ? "Credit" : "Debit"} ·{" "}
                        {accounts.find((a) => a.id === payment.accountId)
                          ?.name ?? "Unassigned"}
                      </span>
                      {can("payments.accounts.assign") &&
                        can(
                          first.type === "SALE"
                            ? "payments.receive.create"
                            : "payments.pay.create",
                        ) &&
                        accounts.some(
                          (a) =>
                            !a.archived &&
                            a.currency === currency(first) &&
                            a.id !== payment.accountId,
                        ) && (
                          <select
                            aria-label="Assign payment account"
                            value=""
                            disabled={assigning}
                            onChange={async (event) => {
                              const id = event.target.value;
                              if (!id || assigning) return;
                              setAssigning(true);
                              try {
                                const result = await assignPayment(
                                  businessId,
                                  payment.id,
                                  payment.accountId ?? null,
                                  id,
                                );
                                if (typeof result === "string")
                                  return toast(result, "error");
                                commit({ kind: "receipt", value: result });
                                toast("Payment account updated.");
                              } catch {
                                toast(
                                  "Could not change this account. Try again.",
                                  "error",
                                );
                              } finally {
                                setAssigning(false);
                              }
                            }}
                          >
                            <option value="">
                              {payment.accountId
                                ? "Change account"
                                : "Assign account"}
                            </option>
                            {accounts
                              .filter(
                                (a) =>
                                  !a.archived &&
                                  a.currency === currency(first) &&
                                  a.id !== payment.accountId,
                              )
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                          </select>
                        )}
                    </div>
                  )}
                  <dl className="payment-history-allocations">
                    {payment.allocations.map(({ invoiceId, amount }) => (
                      <div key={invoiceId}>
                        <dt>{invoiceById.get(invoiceId)?.number}</dt>
                        <dd>{formatInvoiceAmount(amount, first?.format)}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="panel muted" role="status">
            {data.receipts.length
              ? "No payments match your search or filters."
              : "No payments recorded yet. Open Payments to record a payment against an invoice."}
          </p>
        )
      ) : (
        <>
          {visibleInvoices.length ? (
            <ul className="invoice-records">
              {visibleInvoices.map((invoice) => (
                <li className="panel payment-card" key={invoice.id}>
                  <div className="payment-card-identity">
                    <h2>{invoice.number}</h2>
                    <p className="muted">
                      {invoice.customer} ·{" "}
                      <time dateTime={invoice.date}>
                        {invoiceDisplayDate(invoice.date)}
                      </time>
                    </p>
                    {invoice.dueDate &&
                      balance(invoice) > 0n &&
                      paymentDueStatus(invoice.dueDate, today) !==
                        "undated" && (
                        <p className="muted">
                          Due{" "}
                          <time dateTime={invoice.dueDate}>
                            {invoiceDisplayDate(invoice.dueDate)}
                          </time>
                        </p>
                      )}
                  </div>
                  <span
                    className="payment-status"
                    data-status={paymentStatus(invoice)}
                  >
                    {paymentLabels[paymentStatus(invoice)]}
                  </span>
                  <dl className="payment-card-amounts">
                    <div>
                      <dt>Total</dt>
                      <dd>
                        {formatInvoiceAmount(invoice.total, invoice.format)}
                      </dd>
                    </div>
                    <div>
                      <dt>
                        {invoice.type === "SALE"
                          ? "Received"
                          : "Paid to supplier"}
                      </dt>
                      <dd>
                        {formatInvoiceAmount(invoice.paid, invoice.format)}
                      </dd>
                    </div>
                  </dl>
                  <div className="payment-card-settlement">
                    <dl
                      className="payment-card-balance"
                      data-settled={balance(invoice) === 0n}
                    >
                      <dt>
                        {invoice.type === "SALE" ? "To receive" : "To pay"}
                      </dt>
                      <dd>
                        {formatInvoiceAmount(balance(invoice), invoice.format)}
                      </dd>
                    </dl>
                    <div className="payment-card-actions">
                      {balance(invoice) > 0n && canRecord(invoice) && (
                        <button
                          type="button"
                          className="secondary button-with-icon"
                          onClick={() => setReceipt({ invoice })}
                        >
                          <Plus aria-hidden /> Record payment
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary button-with-icon"
                        onClick={() => {
                          const record = recordById.get(invoice.id);
                          if (record) setPreview(record);
                          else
                            toast(
                              "Refresh the page to view this invoice.",
                              "info",
                            );
                        }}
                      >
                        <Eye aria-hidden /> View invoice
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel muted" role="status">
              {invoices.length
                ? "No invoices match your search or filters."
                : "Saved invoices will appear here."}
            </p>
          )}
        </>
      )}
      {businessId && receipt && (
        <ReceiptEditor
          businessId={businessId}
          invoices={outstanding}
          selected={receipt.invoice}
          onClose={() => setReceipt(undefined)}
          onSave={(value) => {
            commit({ kind: "receipt", value });
            toast("Payment recorded.");
          }}
        />
      )}
      {preview && (
        <PaymentInvoiceDialog
          record={preview}
          onClose={() => setPreview(undefined)}
        />
      )}
    </>
  );
}

function PaymentInvoiceDialog({
  record,
  onClose,
}: {
  record: InvoiceRecord;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="workspace-dialog payment-invoice-dialog"
      aria-labelledby="payment-invoice-title"
      onClose={onClose}
    >
      <div className="workspace-dialog-heading">
        <h2 id="payment-invoice-title">Invoice {record.draft.number}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close invoice"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden />
        </button>
      </div>
      <SavedInvoiceContent record={record} />
    </dialog>
  );
}

function ReceiptEditor({
  businessId,
  invoices,
  selected,
  onClose,
  onSave,
}: {
  businessId: string;
  invoices: Receivable[];
  selected?: Receivable;
  onClose: () => void;
  onSave: (receipt: Receipt) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const receiptId = useRef<string>(undefined);
  const [customer, setCustomer] = useState("");
  const [received, setReceived] = useState(
    selected ? amountText(balance(selected)) : "",
  );
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const groups = new Map(invoices.map((invoice) => [group(invoice), invoice]));
  const eligible = selected
    ? [selected]
    : invoices
        .filter((invoice) => group(invoice) === customer)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) || a.number.localeCompare(b.number),
        );
  const outgoing = eligible[0]?.type === "PURCHASE";
  const receivedMinor = parseReceivedAmount(received) ?? 0n;
  const allocations = selected
    ? [{ invoiceId: selected.id, amount: receivedMinor }]
    : eligible.flatMap((invoice) => {
        const amount = decimalToHundredths(amounts[invoice.id] ?? "");
        return amount && amount > 0n ? [{ invoiceId: invoice.id, amount }] : [];
      });
  const allocated = allocations.reduce((sum, { amount }) => sum + amount, 0n);
  const available = eligible.reduce(
    (sum, invoice) => sum + balance(invoice),
    0n,
  );

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  function allocateOldest() {
    let remaining = receivedMinor;
    const next: Record<string, string> = {};
    for (const invoice of eligible) {
      if (remaining <= 0n) break;
      const due = balance(invoice);
      const amount = remaining < due ? remaining : due;
      next[invoice.id] = amountText(amount);
      remaining -= amount;
    }
    setAmounts(next);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (receivedMinor <= 0n)
      return setError("Enter a positive amount with up to two decimal places.");
    if (selected && receivedMinor > balance(selected))
      return setError("The amount exceeds this invoice’s outstanding balance.");
    if (allocated !== receivedMinor)
      return setError("Allocate the full payment amount before saving.");
    if (
      allocations.some(({ invoiceId, amount }) =>
        eligible.some(
          (invoice) => invoice.id === invoiceId && amount > balance(invoice),
        ),
      )
    ) {
      return setError("An allocation exceeds the invoice balance.");
    }
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const result = await recordReceipt({
        id: (receiptId.current ??= crypto.randomUUID()),
        businessId,
        accountId: String(form.get("paymentAccount") ?? ""),
        date: String(form.get("date")),
        reference: String(form.get("reference") ?? ""),
        received: receivedMinor,
        allocations,
      });
      if (typeof result === "string") return setError(result);
      dialog.current?.close();
      onSave(result);
    } catch {
      setError("Could not record the payment. Try again.");
    } finally {
      setPending(false);
    }
  }

  const overallocated = allocated > receivedMinor;
  const allocationDifference = overallocated
    ? allocated - receivedMinor
    : receivedMinor - allocated;

  return (
    <dialog
      ref={dialog}
      className="workspace-dialog receipt-dialog"
      data-layout={selected ? "single" : "allocation"}
      aria-labelledby="receipt-title"
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <form className="receipt-form" onSubmit={submit}>
        <header className="workspace-dialog-heading receipt-heading">
          <h2 id="receipt-title">Record payment</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close payment form"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </header>
        <fieldset className="payment-fields receipt-fields" disabled={pending}>
          <div className="receipt-details">
            {selected ? (
              <div className="receipt-invoice-context">
                <div>
                  <strong>{selected.number}</strong>
                  <p>{selected.customer}</p>
                </div>
                <dl>
                  <dt>Outstanding</dt>
                  <dd>
                    {formatInvoiceAmount(balance(selected), selected.format)}
                  </dd>
                </dl>
              </div>
            ) : (
              <label>
                Customer or supplier
                <select
                  required
                  value={customer}
                  onChange={(event) => {
                    setCustomer(event.target.value);
                    setAmounts({});
                    setError("");
                  }}
                >
                  <option value="">Select customer or supplier</option>
                  {[...groups].map(([key, invoice]) => (
                    <option key={key} value={key}>
                      {invoice.customer} ·{" "}
                      {invoice.type === "SALE" ? "Sales" : "Purchases"} ·{" "}
                      {currency(invoice)}
                      {partyGstin(invoice) && ` · ${partyGstin(invoice)}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {eligible[0] && (
              <AccountSelector
                key={group(eligible[0])}
                businessId={businessId}
                currency={currency(eligible[0])}
                outgoing={outgoing}
              />
            )}
            <div className="receipt-date-amount">
              <label>
                {outgoing ? "Date paid" : "Date received"}
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={todayInIndia()}
                  max={todayInIndia()}
                />
              </label>
              <label>
                {outgoing ? "Amount paid" : "Amount received"}
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={received}
                  onChange={(event) => {
                    setReceived(event.target.value);
                    setError("");
                  }}
                />
              </label>
            </div>
            <label>
              Reference (optional)
              <input
                name="reference"
                maxLength={120}
                placeholder="Bank reference or payment method"
              />
            </label>
            {selected &&
              receivedMinor > 0n &&
              receivedMinor <= balance(selected) && (
                <dl className="receipt-allocation-totals" aria-live="polite">
                  <div>
                    <dt>Balance after payment</dt>
                    <dd>
                      {formatInvoiceAmount(
                        balance(selected) - receivedMinor,
                        selected.format,
                      )}
                    </dd>
                  </div>
                </dl>
              )}
          </div>
          {!selected && eligible.length > 0 && (
            <section
              className="receipt-allocation"
              aria-labelledby="receipt-allocation-title"
            >
              <div className="workspace-dialog-heading receipt-allocation-heading">
                <h3 id="receipt-allocation-title">Allocate to invoices</h3>
                <button
                  type="button"
                  className="secondary"
                  disabled={receivedMinor <= 0n}
                  onClick={allocateOldest}
                >
                  Apply oldest first
                </button>
              </div>
              <dl className="receipt-allocation-totals" aria-live="polite">
                <div>
                  <dt>Allocated</dt>
                  <dd>{formatInvoiceAmount(allocated, eligible[0].format)}</dd>
                </div>
                <div data-overallocated={overallocated}>
                  <dt>{overallocated ? "Overallocated" : "Unallocated"}</dt>
                  <dd>
                    {formatInvoiceAmount(
                      allocationDifference,
                      eligible[0].format,
                    )}
                  </dd>
                </div>
              </dl>
              {receivedMinor > available && (
                <p className="error" role="status">
                  The payment exceeds the open balance for these invoices.
                </p>
              )}
              <ul className="receipt-allocation-list">
                {eligible.map((invoice) => (
                  <li key={invoice.id}>
                    <label className="receipt-allocation-row">
                      <span>
                        <strong>{invoice.number}</strong>
                        <small>
                          {formatInvoiceAmount(
                            balance(invoice),
                            invoice.format,
                          )}{" "}
                          due
                        </small>
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        max={amountText(balance(invoice))}
                        inputMode="decimal"
                        aria-label={`Amount for invoice ${invoice.number}`}
                        value={amounts[invoice.id] ?? ""}
                        onChange={(event) => {
                          setAmounts({
                            ...amounts,
                            [invoice.id]: event.target.value,
                          });
                          setError("");
                        }}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </fieldset>
        {error && (
          <p className="error receipt-error" role="alert">
            {error}
          </p>
        )}
        <footer className="receipt-actions">
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              pending ||
              (!selected &&
                (receivedMinor <= 0n ||
                  receivedMinor !== allocated ||
                  receivedMinor > available))
            }
          >
            <LoadingLabel pending={pending} label="Recording…">
              Save payment
            </LoadingLabel>
          </button>
        </footer>
      </form>
    </dialog>
  );
}
