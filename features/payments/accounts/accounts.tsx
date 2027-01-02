"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  Pencil,
  Plus,
  QrCode,
  Wallet,
  X,
} from "lucide-react";
import { LedgerLink, useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { WorkspaceLoader } from "@/app/workspace-loader";
import { permits } from "@/features/business-team/permissions";
import {
  invoiceCurrencies,
  invoiceDisplayDate,
} from "@/features/invoices/domain/invoice";
import { ReportActions } from "@/features/reports/report-actions";
import { todayInIndia, validDate } from "@/lib/period";
import {
  loadAccounts,
  saveAccount,
  saveAccountEntry,
  transferMoney,
} from "./actions";
import {
  accountKinds,
  accountLedger,
  canTransfer,
  ledgerSummary,
  money,
  type AccountBook,
  type Movement,
} from "./model";
import "./accounts.css";
import { detailFields } from "./details";
import { UpiCard } from "./upi-card";

type Editor =
  | { type: "account"; account?: AccountBook }
  | { type: "transfer"; account?: AccountBook; choices: AccountBook[] }
  | { type: "entry"; account: AccountBook; entry?: Movement };

export function Accounts({
  business,
  report = false,
}: {
  business: { id: string; name: string };
  report?: boolean;
}) {
  const { access, commit } = useLedger();
  const toast = useToast();
  const can = (key: string) => permits(access[business.id], key);
  const [books, setBooks] = useState<AccountBook[]>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [accountId, setAccountId] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [showQr, setShowQr] = useState(false);
  const today = todayInIndia();
  const [from, setFrom] = useState(today.slice(0, 7) + "-01");
  const [to, setTo] = useState(today);
  useEffect(() => {
    let active = true;
    setError("");
    loadAccounts(business.id)
      .then((result) => {
        if (!active) return;
        if (typeof result === "string") setError(result);
        else setBooks(result);
      })
      .catch(() => {
        if (active) setError("Could not load accounts.");
      });
    return () => {
      active = false;
    };
  }, [business.id, refresh]);
  if (error)
    return (
      <div className="panel stack" role="alert">
        {error}
        <button type="button" onClick={() => setRefresh(refresh + 1)}>
          Retry
        </button>
      </div>
    );
  if (!books) return <WorkspaceLoader />;
  const account =
    books.find((a) => a.id === accountId) ?? (report ? books[0] : undefined);
  const ledger =
    account && validDate(from) && validDate(to) && from <= to && to <= today
      ? accountLedger(account.movements, from, to)
      : null;
  const canAdd =
    can("payments.accounts.entry.create") &&
    (can("payments.receive.create") || can("payments.pay.create"));
  const active = books.filter((book) => !book.archived);
  const choices = active.filter((book) =>
    active.some(
      (other) => other.id !== book.id && other.currency === book.currency,
    ),
  );
  return (
    <section className="accounts-page stack">
      <header className="builder-heading">
        <h2>{report ? "Account ledger" : (account?.name ?? "Accounts")}</h2>
        {!report && (
          <div className="account-actions">
            {account ? (
              <button
                type="button"
                className="secondary button-with-icon"
                onClick={() => setAccountId("")}
              >
                <ArrowLeft aria-hidden /> All accounts
              </button>
            ) : (
              (can("payments.receivable.view") ||
                can("payments.payable.view")) && (
                <LedgerLink className="secondary home-link" href="/payments">
                  <ArrowLeft aria-hidden /> Payments
                </LedgerLink>
              )
            )}
            {account?.upiId && (
              <button
                type="button"
                className="secondary button-with-icon"
                onClick={() => setShowQr(true)}
              >
                <QrCode aria-hidden /> UPI QR
              </button>
            )}
            {account && can("payments.accounts.edit") && (
              <button
                type="button"
                className="secondary button-with-icon"
                onClick={() => setEditor({ type: "account", account })}
              >
                <Pencil aria-hidden /> Edit account
              </button>
            )}
            {canTransfer(access[business.id]) &&
              choices.length > 0 &&
              (!account || choices.includes(account)) && (
                <button
                  type="button"
                  className="secondary button-with-icon"
                  onClick={() =>
                    setEditor({ type: "transfer", account, choices })
                  }
                >
                  <ArrowRightLeft aria-hidden /> Transfer money
                </button>
              )}
            {account && !account.archived && canAdd && (
              <button
                type="button"
                className="button-with-icon"
                onClick={() => setEditor({ type: "entry", account })}
              >
                <Plus aria-hidden /> Add entry
              </button>
            )}
            {!account && can("payments.accounts.create") && (
              <button
                type="button"
                className="button-with-icon"
                onClick={() => setEditor({ type: "account" })}
              >
                <Plus aria-hidden /> Add account
              </button>
            )}
          </div>
        )}
      </header>
      {!books.length && <p className="panel">No accounts available.</p>}
      {!account && !report && (
        <>
          <div className="account-cards">
            {books.map((book) => (
              <button
                className="panel account-card"
                type="button"
                key={book.id}
                onClick={() => setAccountId(book.id)}
              >
                <span>
                  <Wallet aria-hidden /> {book.name}
                </span>
                <small>
                  {accountKinds[book.kind as keyof typeof accountKinds]} ·{" "}
                  {book.currency}
                  {book.archived && " · Archived"}
                </small>
                <strong>
                  {money(
                    book.movements.reduce((sum, m) => sum + m.amount, 0n),
                    book.currency,
                  )}
                </strong>
                {book.missing.length > 0 && (
                  <span className="missing-details">Missing information</span>
                )}
                <small>
                  {book.upiId ? "View ledger & UPI QR" : "View ledger"}
                </small>
              </button>
            ))}
          </div>
          {can("payments.history.view") && (
            <p className="muted">
              Earlier payments without an account are excluded from balances.{" "}
              <LedgerLink href="/payments/history">
                Assign them in payment history
              </LedgerLink>
              .
            </p>
          )}
        </>
      )}
      {account && (
        <>
          {!report && account.missing.length > 0 && (
            <div className="account-missing">
              <span className="missing-details">Missing information</span>
              <span>{account.missing.join(" · ")}</span>
            </div>
          )}
          {!report && account.kind === "UPI" && account.currency !== "INR" && (
            <p className="muted">
              UPI payment QR codes are available for INR accounts.
            </p>
          )}
          <div className="panel account-filters">
            <label>
              Account
              <select
                value={account.id}
                onChange={(e) => setAccountId(e.target.value)}
              >
                {books.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.name} · {book.currency}
                    {book.archived && " · Archived"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              From
              <input
                type="date"
                value={from}
                max={to || today}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
          {!ledger ? (
            <p role="alert">Choose a valid date range up to today.</p>
          ) : (
            <>
              <div className="account-totals">
                {(
                  [
                    ["Opening balance", ledger.opening],
                    ["Credits", ledger.credit],
                    ["Debits", ledger.debit],
                    ["Closing balance", ledger.closing],
                  ] as const
                ).map(([label, value]) => (
                  <div className="panel" key={label}>
                    <span>{label}</span>
                    <strong>{money(value, account.currency)}</strong>
                  </div>
                ))}
              </div>
              {can("reports.account_ledger.view") && (
                <ReportActions
                  title="Account ledger"
                  featureKey="reports.account_ledger"
                  csv
                  filters={{ accountId: account.id, from, to }}
                  summary={ledgerSummary(
                    business.name,
                    account,
                    from,
                    to,
                    ledger,
                  )}
                />
              )}
              <div className="panel account-ledger">
                <h3>Transactions</h3>
                {!ledger.rows.length ? (
                  <p className="muted">No entries in this period.</p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Details</th>
                        <th>Credit</th>
                        <th>Debit</th>
                        <th>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.rows.map((row) => (
                        <tr key={row.id}>
                          <td data-label="Date">
                            {invoiceDisplayDate(row.date)}
                          </td>
                          <td data-label="Details">
                            {row.description}
                            {row.reference && <small>{row.reference}</small>}
                            {row.manual && <small>Standalone entry</small>}
                            {row.manual &&
                              !account.archived &&
                              !report &&
                              can("payments.accounts.entry.edit") &&
                              can(
                                row.amount > 0n
                                  ? "payments.receive.create"
                                  : "payments.pay.create",
                              ) && (
                                <button
                                  className="text-button"
                                  type="button"
                                  onClick={() =>
                                    setEditor({
                                      type: "entry",
                                      account,
                                      entry: row,
                                    })
                                  }
                                >
                                  Edit entry
                                </button>
                              )}
                          </td>
                          <td data-label="Credit">
                            {row.amount > 0n
                              ? money(row.amount, account.currency)
                              : "–"}
                          </td>
                          <td data-label="Debit">
                            {row.amount < 0n
                              ? money(-row.amount, account.currency)
                              : "–"}
                          </td>
                          <td data-label="Balance">
                            {money(row.balance, account.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </>
      )}
      {showQr && account?.upiId && (
        <UpiCard
          businessName={business.name}
          upiId={account.upiId}
          onClose={() => setShowQr(false)}
        />
      )}
      {editor && (
        <AccountEditor
          editor={editor}
          businessId={business.id}
          onClose={() => setEditor(undefined)}
          onSave={async (form) => {
            if (editor.type === "account") {
              const result = await saveAccount(business.id, form);
              if (typeof result === "string") return result;
              commit({
                kind: "payment-accounts",
                businessId: business.id,
                value: result,
              });
            } else if (editor.type === "transfer") {
              const issue = await transferMoney(business.id, form);
              if (issue) return issue;
            } else {
              const result = await saveAccountEntry(business.id, form);
              if (typeof result === "string") return result;
              if (can("reports.cash_flow.view"))
                commit({
                  kind: "standalone-entry",
                  businessId: business.id,
                  value: result,
                });
            }
            if (editor.type !== "account") {
              const date = String(form.get("date"));
              if (date < from) setFrom(date);
              if (date > to) setTo(date);
            }
            setBooks(undefined);
            setRefresh(refresh + 1);
            setEditor(undefined);
            toast(
              editor.type === "account"
                ? "Account saved."
                : editor.type === "transfer"
                  ? "Transfer recorded."
                  : "Entry saved.",
            );
          }}
        />
      )}
    </section>
  );
}

function AccountEditor({
  editor,
  businessId,
  onSave,
  onClose,
}: {
  editor: Editor;
  businessId: string;
  onSave: (form: FormData) => Promise<string | void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const entryId = useRef<string>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const access = useLedger().access[businessId];
  const account = editor.account;
  const [kind, setKind] = useState(account?.kind ?? "BANK");
  const entry = editor.type === "entry" ? editor.entry : undefined;
  const amount = entry
    ? entry.amount < 0n
      ? -entry.amount
      : entry.amount
    : 0n;
  const title =
    editor.type === "transfer"
      ? "Transfer money"
      : editor.type === "account"
        ? account
          ? "Edit account"
          : "Add account"
        : entry
          ? "Edit entry"
          : "Add entry";
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    if (editor.type !== "account")
      form.set("id", entry?.id ?? (entryId.current ??= crypto.randomUUID()));
    setPending(true);
    setError("");
    try {
      const issue = await onSave(form);
      if (issue) setError(issue);
    } catch {
      setError("Could not save. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="workspace-dialog account-editor"
      aria-labelledby="account-editor-title"
      onClose={onClose}
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
    >
      <form className="stack" onSubmit={submit}>
        <header className="workspace-dialog-heading">
          <h2 id="account-editor-title">{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            disabled={pending}
            onClick={onClose}
          >
            <X aria-hidden />
          </button>
        </header>
        <fieldset className="stack" disabled={pending}>
          {editor.type === "account" ? (
            <>
              <input type="hidden" name="id" value={account?.id ?? ""} />
              <input
                type="hidden"
                name="version"
                value={account?.updatedAt.toISOString() ?? ""}
              />
              <label>
                Account name
                <input
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={account?.name}
                  placeholder="e.g. Axis Bank"
                />
              </label>
              <label>
                Type
                <select
                  name="kind"
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                >
                  {Object.entries(accountKinds).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Currency
                <select
                  name="currency"
                  defaultValue={account?.currency ?? "INR"}
                  disabled={!!account}
                >
                  {Object.entries(invoiceCurrencies).map(([key, label]) => (
                    <option key={key} value={key}>
                      {key} · {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="account-extra">
                <h3>
                  Account details <small>Optional</small>
                </h3>
                {detailFields[kind].map((field) => (
                  <label key={field.key}>
                    {field.label}
                    <input
                      name={field.key}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      defaultValue={account?.details?.[field.key] ?? ""}
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize={
                        field.key === "ifsc" ? "characters" : "off"
                      }
                    />
                  </label>
                ))}
              </div>
              {account && (
                <>
                  <input
                    type="hidden"
                    name="currency"
                    value={account.currency}
                  />
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      name="archived"
                      defaultChecked={account.archived}
                    />{" "}
                    Archive account
                  </label>
                  <p className="muted">
                    Archived accounts keep their history and cannot receive new
                    entries.
                  </p>
                </>
              )}
            </>
          ) : (
            <>
              {editor.type === "transfer" ? (
                <TransferFields
                  choices={editor.choices}
                  initial={editor.account}
                />
              ) : (
                <>
                  <p>
                    {editor.account.name} · {editor.account.currency}
                  </p>
                  <input
                    type="hidden"
                    name="accountId"
                    value={editor.account.id}
                  />
                  <input
                    type="hidden"
                    name="version"
                    value={entry?.updatedAt?.toISOString() ?? ""}
                  />
                  <label>
                    Direction
                    <select
                      name="direction"
                      defaultValue={
                        entry && entry.amount < 0n ? "DEBIT" : "CREDIT"
                      }
                    >
                      {permits(access, "payments.receive.create") && (
                        <option value="CREDIT">Credit · Money in</option>
                      )}
                      {permits(access, "payments.pay.create") && (
                        <option value="DEBIT">Debit · Money out</option>
                      )}
                    </select>
                  </label>
                </>
              )}
              <label>
                Date
                <input
                  type="date"
                  name="date"
                  required
                  max={todayInIndia()}
                  defaultValue={entry?.date ?? todayInIndia()}
                />
              </label>
              <label>
                Amount
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={
                    entry
                      ? amount / 100n +
                        "." +
                        String(amount % 100n).padStart(2, "0")
                      : ""
                  }
                />
              </label>
              {editor.type === "entry" && (
                <label>
                  Description
                  <input
                    name="description"
                    required
                    maxLength={200}
                    defaultValue={entry?.description}
                    placeholder="e.g. Opening balance or bank charges"
                  />
                </label>
              )}
              <label>
                Reference (optional)
                <input
                  name="reference"
                  maxLength={120}
                  defaultValue={entry?.reference}
                />
              </label>
            </>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="account-actions">
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="submit" disabled={pending}>
            {pending
              ? "Saving…"
              : editor.type === "account"
                ? "Save account"
                : editor.type === "transfer"
                  ? "Record transfer"
                  : "Save entry"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function TransferFields({
  choices,
  initial,
}: {
  choices: AccountBook[];
  initial?: AccountBook;
}) {
  const [source, setSource] = useState(initial);
  return (
    <>
      <p className="muted">
        This moves money between your accounts without recording income or an
        expense.
      </p>
      <label>
        From account · Debit
        <select
          name="sourceId"
          required
          value={source?.id ?? ""}
          onChange={(event) =>
            setSource(
              choices.find((account) => account.id === event.target.value),
            )
          }
        >
          <option value="">Select source</option>
          {choices.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} · {account.currency}
            </option>
          ))}
        </select>
      </label>
      <label>
        To account · Credit
        <select
          key={source?.id}
          name="destinationId"
          required
          disabled={!source}
          defaultValue=""
        >
          <option value="">Select destination</option>
          {choices
            .filter(
              (account) =>
                account.id !== source?.id &&
                account.currency === source?.currency,
            )
            .map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {account.currency}
              </option>
            ))}
        </select>
      </label>
    </>
  );
}
