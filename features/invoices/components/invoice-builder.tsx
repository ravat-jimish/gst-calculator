"use client";

import { requestFile, saveFile, fileBlob } from "@/features/exports/client";
import {
  permits,
  invoicePermission,
} from "@/features/business-team/permissions";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  ChevronDown,
  CloudUpload,
  Dice5,
  Download,
  Eye,
  FileText,
  Package,
  Pencil,
  Plus,
  Share2,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { QRCodeSVG } from "qrcode.react";
import { upiPaymentUri } from "@/features/payments/accounts/details";
import { accountKinds } from "@/features/payments/accounts/model";
import type { FooterOption } from "../server/payment-footer";
import { businessDetailsUrl, type BusinessDetails } from "@/lib/business";
import {
  businessSignatureNotice,
  invoiceAmountInWords,
  paymentRows,
  upiInstructions,
} from "../domain/invoice-footer";
import { totalTax } from "@/lib/gst";
import {
  calculateInvoice,
  configuredInvoiceNumber,
  invoiceNumberingKey,
  formatInvoiceAmount,
  invoiceAccent,
  invoiceDefaults,
  invoiceDecimal,
  invoiceDisplayDate,
  invoiceParties,
  invoiceQuantity,
  invoiceSupplyRegions,
  invoiceSupplyLabel,
  invoiceTemplates,
  invoiceTotalRows,
  invoiceUnits,
  type InvoiceDraft,
  type InvoiceFormat,
  type InvoicePreferences,
  type InvoiceLine,
  type InvoiceParty,
  type InvoiceTemplate,
} from "@/features/invoices/domain/invoice";
import { todayInIndia, validDate, type PeriodKind } from "@/lib/period";
import { invoiceDetailUrl, newInvoiceUrl, viewUrl } from "@/lib/views";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { EntryForm } from "./entry-form";
import { LedgerLink, useBusinessLedger, useLedger } from "@/app/ledger-context";
import { LoadingLabel } from "@/app/loading-indicator";
import type { Receipt } from "@/features/payments/receivables";
import {
  decimalPrice,
  marginBasisPoints,
  roundRatio,
  stockBalance,
  stockIssueCost,
  type Movement,
} from "@/features/inventory/stock/stock-calculations";
import {
  discardInvoiceDraft,
  loadInvoicePaymentOptions,
  persistInvoice,
} from "@/features/invoices/server/invoice-actions";
import { InitialPaymentFields } from "@/features/payments/initial-payment-fields";
import { initialPaymentDetails } from "@/features/payments/initial-payment";
import { appPath } from "@/lib/app-path";
import {
  saveTradingParty,
  type DirectoryParty,
} from "@/features/contacts/trading-party-actions";
import { useToast } from "@/app/toast";
import {
  ListDateRange,
  ListFilterPanel,
  ListFilterSummary,
  ListFilterToggle,
  ListSearch,
  listDateRangeLabel,
} from "@/app/list-controls";

const steps = ["Details", "Parties", "Items", "Preview"];
const emptyParty = { name: "", gstin: "", address: "" };
const gstinPattern =
  "[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]";
const newLine = (id: number): InvoiceLine => ({
  id,
  description: "",
  hsn: "",
  quantity: "1",
  unit: "NOS",
  price: "",
  rate: "18",
});

type InvoiceWorkspaceProps = {
  businesses: BusinessDetails[];
  activeBusinessId?: string;
  records: InvoiceRecord[];
  onSave: (
    record: InvoiceRecord,
    receipt?: Receipt,
    movements?: Movement[],
  ) => void;
  startInvoice?: string;
  initialEditing: boolean;
  initialDraftsOnly: boolean;
  initialType: InvoiceDraft["type"];
  period: PeriodKind;
  preferences: Record<string, InvoicePreferences>;
  onPreferencesChange: (businessId: string, value: InvoicePreferences) => void;
};

export function InvoiceBuilder({
  businesses,
  activeBusinessId,
  records,
  onSave,
  startInvoice,
  initialEditing,
  initialDraftsOnly,
  initialType,
  period,
  preferences,
  onPreferencesChange,
}: InvoiceWorkspaceProps) {
  const [draftsOnly, setDraftsOnly] = useState(initialDraftsOnly);
  const [itemsPending, setItemsPending] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [listBusinessId, setListBusinessId] = useState(activeBusinessId);
  const listLedger = useBusinessLedger(listBusinessId);
  const active =
    startInvoice === "new" && activeBusinessId
      ? "new"
      : records.find(
          (record) =>
            record.id === startInvoice &&
            record.businessId === activeBusinessId,
        );
  const editing = initialEditing;
  const [method, setMethod] = useState<"create" | "quick" | "upload">();
  const [invoiceType, setInvoiceType] = useState(initialType);
  const ledger = useLedger();
  const can = (type: string, action: string, id = listBusinessId) =>
    !!id && permits(ledger.access[id], invoicePermission(type, action));
  const discardDialog = useRef<HTMLDialogElement>(null);
  const [draftToDiscard, setDraftToDiscard] = useState<InvoiceRecord>();
  const [discardPending, setDiscardPending] = useState(false);
  const [discardError, setDiscardError] = useState("");
  const toast = useToast();
  const query = search.trim().toLowerCase();
  const visible = records.filter(
    (record) =>
      record.businessId === listBusinessId &&
      (!draftsOnly || record.status === "draft") &&
      (!itemsPending ||
        (record.ledgerSource &&
          !record.draft.lines.some((line) => line.catalogItemId))) &&
      (!typeFilter || record.draft.type === typeFilter) &&
      (!fromDate || record.draft.date >= fromDate) &&
      (!toDate || record.draft.date <= toDate) &&
      (!query ||
        [
          record.draft.number,
          record.draft.client.name,
          record.draft.client.gstin,
        ].some((value) => value?.toLowerCase().includes(query))),
  );
  function resetFilters() {
    setDraftsOnly(false);
    setItemsPending(false);
    setTypeFilter("");
    setFromDate("");
    setToDate("");
    setSearch("");
  }
  const back = () => ledger.navigate("/invoices");
  const open = (record: "new" | InvoiceRecord, edit = false) => {
    if (
      record === "new" &&
      listBusinessId &&
      listBusinessId !== activeBusinessId
    ) {
      ledger.rememberWorkspace({
        ...ledger.workspaceSelection,
        businessId: listBusinessId,
      });
    }
    ledger.navigate(
      record === "new" ? newInvoiceUrl() : invoiceDetailUrl(record.id, edit),
    );
  };
  async function confirmDiscard() {
    if (!draftToDiscard || discardPending) return;
    setDiscardPending(true);
    setDiscardError("");
    try {
      const error = await discardInvoiceDraft(draftToDiscard.id);
      if (error) return setDiscardError(error);
      ledger.commit({ kind: "discard-draft", id: draftToDiscard.id });
      discardDialog.current?.close();
      toast("Draft discarded.");
    } catch {
      setDiscardError("Could not discard the draft. Try again.");
    } finally {
      setDiscardPending(false);
    }
  }
  const recordActions = (record: InvoiceRecord) => (
    <div className="invoice-list-actions">
      {record.status === "saved" && (
        <button
          type="button"
          className="icon-button"
          aria-label={`View ${record.draft.number}`}
          onClick={() => open(record)}
        >
          <Eye aria-hidden />
        </button>
      )}
      {can(
        record.draft.type,
        record.status === "draft" ? "draft.save" : "edit",
        record.businessId,
      ) && (
        <button
          type="button"
          className="icon-button"
          aria-label={`Edit ${record.draft.number || "invoice"}`}
          onClick={() => open(record, true)}
        >
          <Pencil aria-hidden />
        </button>
      )}
      {record.status === "draft" &&
        can(record.draft.type, "draft.delete", record.businessId) && (
          <button
            type="button"
            className="icon-button"
            title="Discard draft"
            aria-label={`Discard draft ${record.draft.number || "invoice"}`}
            onClick={() => {
              setDraftToDiscard(record);
              setDiscardError("");
              discardDialog.current?.showModal();
            }}
          >
            <Trash2 aria-hidden />
          </button>
        )}
    </div>
  );
  const recordTotal = (record: InvoiceRecord) =>
    formatInvoiceAmount(
      record.ledgerSource?.total ?? calculateInvoice(record.draft).total,
      record.draft.format,
    );

  if (active === "new" && !method)
    return (
      <>
        <header className="builder-heading invoice-flow-heading">
          <h1>New invoice</h1>
          <button type="button" className="secondary home-link" onClick={back}>
            <ArrowLeft aria-hidden /> Invoices
          </button>
        </header>
        <section className="panel stack invoice-method-picker">
          <div
            className="invoice-entry-types"
            role="group"
            aria-label="Invoice type"
          >
            <button
              type="button"
              className="secondary"
              aria-pressed={invoiceType === "SALE"}
              onClick={() => setInvoiceType("SALE")}
            >
              Sales
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={invoiceType === "PURCHASE"}
              onClick={() => setInvoiceType("PURCHASE")}
            >
              Purchase
            </button>
          </div>
          <h2>Recording method</h2>
          <div className="invoice-entry-methods">
            <button
              type="button"
              className="secondary"
              disabled={!can(invoiceType, "create")}
              onClick={() => setMethod("create")}
            >
              <span className="invoice-method-icon">
                <Package aria-hidden />
              </span>
              <strong>Create invoice</strong>
              <small>Add items, quantities and prices</small>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!can(invoiceType, "quick_entry")}
              onClick={() => setMethod("quick")}
            >
              <span className="invoice-method-icon">
                <FileText aria-hidden />
              </span>
              <strong>Quick entry</strong>
              <small>Record invoice amount and GST only</small>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!can(invoiceType, "upload")}
              onClick={() => setMethod("upload")}
            >
              <span className="invoice-method-icon">
                <CloudUpload aria-hidden />
              </span>
              <strong>Upload invoice</strong>
              <small>Record an existing PDF or image</small>
            </button>
          </div>
        </section>
      </>
    );

  if (
    active &&
    active !== "new" &&
    (editing || active.status === "draft") &&
    !can(
      active.draft.type,
      active.status === "draft" ? "draft.save" : "edit",
      active.businessId,
    )
  )
    return (
      <section className="panel stack">
        <p>Your role cannot edit this invoice.</p>
        <button type="button" onClick={back}>
          Back to invoices
        </button>
      </section>
    );
  const imported =
    active && active !== "new" && editing && active.ledgerSource
      ? active
      : undefined;
  if (
    (active === "new" && (method === "quick" || method === "upload")) ||
    imported
  ) {
    const type = imported?.draft.type ?? invoiceType;
    const heading = type === "SALE" ? "Sales invoice" : "Purchase invoice";
    const businessId = imported?.businessId ?? listBusinessId;
    const entry =
      imported?.ledgerSource && businessId
        ? ledger.entries.get(businessId)?.get(imported.ledgerSource.entryId)
        : undefined;
    return (
      <>
        <header className="builder-heading invoice-flow-heading">
          <div>
            <h1>{imported ? `Edit ${heading.toLowerCase()}` : heading}</h1>
            {!imported && (
              <p>{method === "quick" ? "Quick entry" : "Upload invoice"}</p>
            )}
          </div>
          <button
            type="button"
            className="secondary home-link"
            onClick={imported ? back : () => setMethod(undefined)}
          >
            <ArrowLeft aria-hidden /> Back
          </button>
        </header>
        <section
          className="invoice-entry-workspace"
          aria-label={
            imported
              ? "Edit invoice"
              : method === "quick"
                ? "Quick entry"
                : "Upload invoice"
          }
        >
          {businessId && (!imported || entry) ? (
            <EntryForm
              businessId={businessId}
              period={period}
              date={todayInIndia()}
              type={type}
              entry={entry}
              invoiceDetails={imported?.draft}
              savedPartyId={
                imported?.draft.client.customerId ??
                imported?.draft.client.supplierId
              }
              mode={imported ? "edit" : method === "quick" ? "quick" : "upload"}
              onCancel={imported ? back : () => setMethod(undefined)}
            />
          ) : (
            <p className="panel" role="alert">
              The invoice or its business is unavailable.
            </p>
          )}
        </section>
      </>
    );
  }

  if (active === "new" || (active && (editing || active.status === "draft")))
    return (
      <InvoiceEditor
        businesses={businesses}
        activeBusinessId={listBusinessId}
        preferences={preferences}
        records={records}
        onPreferencesChange={onPreferencesChange}
        initial={active === "new" ? undefined : active}
        initialType={invoiceType}
        onBack={active === "new" ? () => setMethod(undefined) : back}
        onSave={(record, receipt, movements) => {
          onSave(record, receipt, movements);
          ledger.rememberWorkspace({
            ...ledger.workspaceSelection,
            businessId: record.businessId,
          });
          toast(
            record.status === "draft"
              ? "Invoice draft saved."
              : "Invoice saved.",
          );
          ledger.navigate(
            record.status === "draft" ? "/invoices/drafts" : "/invoices",
          );
        }}
      />
    );

  if (active?.status === "saved")
    return (
      <div className="saved-invoice">
        <header className="builder-heading invoice-flow-heading saved-invoice-heading">
          <div>
            <h1>{active.draft.number}</h1>
            <p>
              {active.draft.type === "SALE"
                ? "Sales invoice"
                : "Purchase invoice"}{" "}
              ·{" "}
              <time dateTime={active.draft.date}>
                {invoiceDisplayDate(active.draft.date)}
              </time>
            </p>
          </div>
          <div className="invoice-list-actions saved-invoice-actions">
            <button
              type="button"
              className="secondary button-with-icon"
              onClick={back}
            >
              <ArrowLeft aria-hidden /> Invoices
            </button>
            {can(active.draft.type, "edit", active.businessId) && (
              <button
                type="button"
                className="secondary button-with-icon"
                onClick={() => open(active, true)}
              >
                <Pencil aria-hidden /> Edit invoice
              </button>
            )}
            {active.ledgerSource &&
              can(active.draft.type, "items.edit", active.businessId) &&
              can(active.draft.type, "edit", active.businessId) && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => open(active, true)}
                >
                  {active.draft.lines.length ? "Edit items" : "Add items"}
                </button>
              )}
            <SavedInvoiceExport record={active} />
          </div>
        </header>
        <SavedInvoiceContent record={active} showExport={false} />
      </div>
    );

  return (
    <>
      <header className="builder-heading invoice-index-heading">
        <h1>Invoices</h1>
        <div className="invoice-index-tools">
          {listBusinessId && (
            <ListSearch
              label="Search invoices"
              placeholder="Invoice number, party, or GSTIN"
              value={search}
              onChange={setSearch}
            />
          )}
          <ListFilterToggle
            id="invoice-list-filter-panel"
            open={filtersOpen}
            label="Invoice list filters"
            onToggle={() => setFiltersOpen(!filtersOpen)}
            disabled={!listBusinessId}
          />
          <button
            type="button"
            className="button-with-icon"
            disabled={
              !listBusinessId ||
              !["SALE", "PURCHASE"].some((type) =>
                ["create", "quick_entry", "upload"].some((action) =>
                  can(type, action),
                ),
              )
            }
            onClick={() => open("new")}
          >
            <Plus aria-hidden /> Create invoice
          </button>
        </div>
      </header>
      <div className="invoice-index-filters">
        <div
          className="invoice-index-filter-group"
          role="group"
          aria-label="Invoice filters"
        >
          <button
            type="button"
            className="secondary invoice-drafts-filter"
            aria-pressed={!draftsOnly && !itemsPending}
            onClick={() => {
              setDraftsOnly(false);
              setItemsPending(false);
            }}
          >
            All
          </button>
          <button
            type="button"
            className="secondary invoice-drafts-filter"
            aria-pressed={draftsOnly}
            onClick={() => {
              setDraftsOnly(!draftsOnly);
              setItemsPending(false);
            }}
          >
            Drafts
          </button>
          <button
            type="button"
            className="secondary invoice-drafts-filter"
            aria-pressed={itemsPending}
            onClick={() => {
              setItemsPending(!itemsPending);
              setDraftsOnly(false);
            }}
          >
            Items pending
          </button>
        </div>
        {listBusinessId && (
          <ListFilterSummary
            label="Current invoice filters"
            onReset={resetFilters}
          >
            {typeFilter && (
              <span>{typeFilter === "SALE" ? "Sales" : "Purchases"}</span>
            )}
            {(fromDate || toDate) && (
              <span>{listDateRangeLabel(fromDate, toDate)}</span>
            )}
          </ListFilterSummary>
        )}
        {businesses.length > 1 && (
          <label className="invoice-list-business">
            <span className="visually-hidden">Invoice business</span>
            <select
              value={listBusinessId}
              onChange={(event) => {
                setListBusinessId(event.target.value);
                setSearch("");
              }}
            >
              {businesses.map((business) => (
                <option key={business.id} value={business.id}>
                  {business.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {listBusinessId && (
        <ListFilterPanel
          id="invoice-list-filter-panel"
          open={filtersOpen}
          label="Invoice list filters"
        >
          <label>
            Invoice type
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="">All invoice types</option>
              <option value="SALE">Sales</option>
              <option value="PURCHASE">Purchases</option>
            </select>
          </label>
          <ListDateRange
            label="Invoice date"
            from={fromDate}
            to={toDate}
            onFrom={setFromDate}
            onTo={setToDate}
          />
        </ListFilterPanel>
      )}
      {listLedger.status === "loading" ? (
        <p className="panel invoice-index-state muted" role="status">
          Loading invoices…
        </p>
      ) : listLedger.status === "error" ? (
        <p role="alert">
          Could not load invoices.{" "}
          <button type="button" onClick={listLedger.retry}>
            Retry
          </button>
        </p>
      ) : !listBusinessId ? (
        <section className="panel stack">
          <p>Add a business registration to create an invoice.</p>
          <LedgerLink
            className="text-link"
            href={viewUrl("settings", "", "", "business")}
          >
            Add a business
          </LedgerLink>
        </section>
      ) : visible.length ? (
        <>
          <ul
            className="invoice-records invoice-mobile-records"
            aria-label="Invoices"
          >
            {visible.map((record) => (
              <li key={record.id} className="panel invoice-record">
                <div className="invoice-record-details">
                  <h2>{record.draft.number || "Untitled invoice"}</h2>
                  <p>
                    {record.draft.client.name ||
                      (record.draft.type === "SALE"
                        ? "No customer added"
                        : "No supplier added")}
                  </p>
                </div>
                <strong className="invoice-record-total">
                  {recordTotal(record)}
                </strong>
                <p className="invoice-record-meta">
                  <span>
                    {record.draft.type === "SALE" ? "Sale" : "Purchase"}
                  </span>
                  {validDate(record.draft.date) && (
                    <time dateTime={record.draft.date}>
                      {invoiceDisplayDate(record.draft.date)}
                    </time>
                  )}
                  {record.status === "draft" && (
                    <span className="invoice-draft-badge">Draft</span>
                  )}
                </p>
                <div className="invoice-record-actions">
                  {recordActions(record)}
                </div>
              </li>
            ))}
          </ul>
          <div
            className="invoice-table-scroll invoice-index-table-wrap"
            role="region"
            aria-label="Invoice list"
            tabIndex={0}
          >
            <table className="invoice-table invoice-index-table">
              <thead>
                <tr>
                  <th scope="col">Invoice number</th>
                  <th scope="col">Type</th>
                  <th scope="col">Date</th>
                  <th scope="col">Customer or supplier</th>
                  <th scope="col">Status</th>
                  <th scope="col">Total</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((record) => (
                  <tr key={record.id}>
                    <th scope="row">
                      {record.draft.number || "Untitled invoice"}
                    </th>
                    <td>
                      {record.draft.type === "SALE" ? "Sale" : "Purchase"}
                    </td>
                    <td>
                      {validDate(record.draft.date) ? (
                        <time dateTime={record.draft.date}>
                          {invoiceDisplayDate(record.draft.date)}
                        </time>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{record.draft.client.name || "—"}</td>
                    <td>
                      {record.status === "draft" ? (
                        <span className="invoice-draft-badge">Draft</span>
                      ) : (
                        "Saved"
                      )}
                    </td>
                    <td>{recordTotal(record)}</td>
                    <td>{recordActions(record)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="panel invoice-index-state muted" role="status">
          {query || typeFilter || fromDate || toDate
            ? "No invoices match your search or filters."
            : draftsOnly
              ? "No invoice drafts for this business."
              : itemsPending
                ? "No invoices are waiting for items."
                : "No invoices for this business yet."}
        </p>
      )}
      <dialog
        ref={discardDialog}
        className="workspace-dialog builder-party-dialog"
        aria-labelledby="discard-invoice-title"
        onClose={() => setDraftToDiscard(undefined)}
        onCancel={(event) => {
          if (discardPending) event.preventDefault();
        }}
      >
        <div className="stack">
          <h2 id="discard-invoice-title">Discard draft?</h2>
          <p>
            Delete{" "}
            <strong>{draftToDiscard?.draft.number || "this draft"}</strong> and
            its saved invoice details?
          </p>
          {discardError && (
            <p className="error" role="alert">
              {discardError}
            </p>
          )}
          <div className="builder-party-actions">
            <button
              type="button"
              className="secondary"
              disabled={discardPending}
              onClick={() => discardDialog.current?.close()}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={discardPending}
              onClick={() => void confirmDiscard()}
            >
              <LoadingLabel pending={discardPending} label="Discarding…">
                Discard draft
              </LoadingLabel>
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

export function DownloadInvoice({
  draft,
  template,
  businessId,
  invoiceId,
  editingId,
  disabled,
}: {
  draft: InvoiceDraft;
  template: InvoiceTemplate;
  businessId: string;
  invoiceId?: string;
  editingId?: string;
  disabled?: boolean;
}) {
  const [downloading, setDownloading] = useState(false);
  const access = useLedger().access[businessId];
  const canDownload = permits(
    access,
    invoicePermission(draft.type, "download"),
  );
  const canShare = permits(access, invoicePermission(draft.type, "share"));
  const share =
    (draft.format?.delivery === "share" || !canDownload) && canShare;
  const toast = useToast();
  async function download() {
    if (downloading) return;
    setDownloading(true);
    try {
      const prepare = (action: "download" | "share") =>
        requestFile(businessId, {
          kind: "invoice",
          type: draft.type,
          action,
          ...(invoiceId
            ? { invoiceId }
            : { preview: { draft, template, editingId } }),
        });
      let file = await prepare(share ? "share" : "download");
      if (share) {
        const files = [
          new File([fileBlob(file)], file.name, { type: "application/pdf" }),
        ];
        if (navigator.canShare?.({ files })) {
          try {
            await navigator.share({ files, title: draft.number });
            return;
          } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError")
              return;
          }
        }
        if (!canDownload) {
          toast("Sharing is unavailable on this device.", "error");
          return;
        }
        file = await prepare("download");
        toast(
          "Sharing was unavailable. The PDF was downloaded instead.",
          "info",
        );
      } else toast("Invoice PDF prepared.");
      saveFile(file);
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Could not create the invoice PDF. Try again.",
        "error",
      );
    } finally {
      setDownloading(false);
    }
  }

  if (!share && !canDownload) return null;
  const Icon = share ? Share2 : Download;
  return (
    <button
      type="button"
      className="button-with-icon"
      onClick={() => void download()}
      disabled={downloading || disabled}
    >
      {!downloading && <Icon aria-hidden />}
      <LoadingLabel pending={downloading} label="Preparing PDF…">
        {share ? "Share PDF" : "Download PDF"}
      </LoadingLabel>
    </button>
  );
}

function InvoiceEditor({
  businesses,
  activeBusinessId,
  initial,
  initialType,
  preferences,
  records,
  onPreferencesChange,
  onBack,
  onSave,
}: {
  businesses: BusinessDetails[];
  activeBusinessId?: string;
  initial?: InvoiceRecord;
  preferences: Record<string, InvoicePreferences>;
  records: InvoiceRecord[];
  initialType: InvoiceDraft["type"];
  onPreferencesChange: (businessId: string, value: InvoicePreferences) => void;
  onBack: () => void;
  onSave: (
    record: InvoiceRecord,
    receipt?: Receipt,
    movements?: Movement[],
  ) => void;
}) {
  const dateId = useId();
  const numberId = useId();
  const dateInput = useRef<HTMLInputElement>(null);
  const invoiceId = useRef(initial?.id);
  const editingSaved = initial?.status === "saved";
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [initialPayment, setInitialPayment] = useState({
    accountId: "",
    status: "unpaid",
    amount: "",
    date: todayInIndia(),
  });
  const [step, setStep] = useState(0);
  const [editingParty, setEditingParty] = useState(false);
  const [item, setItem] = useState<InvoiceLine | null>(null);
  const [templateChoice, setTemplate] = useState<InvoiceTemplate | undefined>(
    initial?.template,
  );
  const [businessId, setBusinessId] = useState(
    initial?.businessId ?? activeBusinessId,
  );
  const businessLedger = useBusinessLedger(businessId);
  const saveDisabled = savingInvoice || businessLedger.status !== "ready";
  const [details, setDraft] = useState<Omit<InvoiceDraft, "business">>(
    () =>
      initial?.draft ?? {
        type: initialType,
        number: "",
        date: todayInIndia(),
        interstate: false,
        placeOfSupply: "",
        reverseCharge: false,
        client: emptyParty,
        lines: [],
      },
  );
  const toast = useToast();
  const { items, access } = useLedger();
  const business =
    businesses.find((item) => item.id === businessId) ?? businesses[0];
  const defaults = (business && preferences[business.id]) ?? invoiceDefaults;
  const template = templateChoice ?? defaults.template;
  const usedNumbers = new Set(
    records
      .filter(
        (record) =>
          record.id !== initial?.id &&
          record.businessId === business?.id &&
          record.status === "saved",
      )
      .map((record) => record.draft.number.toUpperCase()),
  );
  const numbering = defaults[invoiceNumberingKey(details.type)];
  let sequence = numbering.nextNumber;
  while (
    usedNumbers.has(
      configuredInvoiceNumber(numbering, details.type, sequence).toUpperCase(),
    )
  )
    sequence++;
  const suggestedNumber = configuredInvoiceNumber(
    numbering,
    details.type,
    sequence,
  );
  const { currency, grouping, paper, delivery, customAccent } = defaults;
  const [options, setOptions] = useState<FooterOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const canChoose = permits(access[business?.id], "payments.accounts.view");
  useEffect(() => {
    if (step !== 3 || details.type !== "SALE" || !canChoose || !business?.id)
      return;
    let current = true;
    setLoadingOptions(true);
    setOptionsFailed(false);
    loadInvoicePaymentOptions(business.id)
      .then((accounts) => {
        if (current) setOptions(accounts);
      })
      .catch(() => {
        if (current) setOptionsFailed(true);
      })
      .finally(() => {
        if (current) setLoadingOptions(false);
      });
    return () => {
      current = false;
    };
  }, [business?.id, canChoose, details.type, step]);
  const footerId = details.footerAccountId ?? "";
  const savedFooter =
    editingSaved && (initial.draft.footerAccountId ?? "") === footerId
      ? initial.draft
      : undefined;
  const choices = options.filter(
    (account) => account.currency === (details.format?.currency ?? currency),
  );
  const selected = choices.find((account) => account.id === footerId);
  const footerError =
    footerId && !savedFooter && !loadingOptions
      ? (selected?.error ??
        (!selected ? "Choose an available payment account." : ""))
      : "";
  const footerBlocked = Boolean(
    footerError || (loadingOptions && footerId && !savedFooter),
  );
  const address = business?.address?.trim() ?? "";
  const stockLines = details.lines.filter(
    (line) =>
      line.catalogItemId && items.get(line.catalogItemId)?.trackInventory,
  );
  const tracksItems = stockLines.length > 0;
  const trackStock = tracksItems && (details.trackStock ?? !editingSaved);
  const draft: InvoiceDraft = {
    ...details,
    paymentFooter: savedFooter ? savedFooter.paymentFooter : selected?.footer,
    bankDetails:
      details.type !== "SALE"
        ? undefined
        : savedFooter
          ? savedFooter.bankDetails
          : !footerId || selected?.kind === "CASH"
            ? defaults.bankDetails
            : undefined,
    signatureImage:
      details.type === "SALE"
        ? editingSaved
          ? details.signatureImage
          : defaults.signatureImage
        : undefined,
    trackStock,
    stockDate:
      trackStock && !initial?.draft.trackStock
        ? details.stockDate || todayInIndia()
        : details.stockDate,
    number: details.number || (numbering.autoIncrement ? suggestedNumber : ""),
    notes: details.notes ?? defaults.notes,
    format: details.format ?? {
      currency,
      grouping,
      paper,
      delivery,
      customAccent,
    },
    business: business
      ? { name: business.name, gstin: business.gstin, address }
      : emptyParty,
  };
  const totals = calculateInvoice(draft);
  const previewPayment = initialPaymentDetails(initialPayment, totals.total);
  const outstanding =
    totals.total -
    (previewPayment && typeof previewPayment !== "string"
      ? previewPayment.amount
      : 0n);

  function update<K extends keyof typeof details>(
    key: K,
    value: (typeof details)[K],
  ) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function goTo(next: number) {
    setStep(next);
    window.scrollTo(0, 0);
  }

  async function save(status: InvoiceRecord["status"]) {
    if (!business || savingInvoice || businessLedger.status !== "ready") return;
    if (status === "saved" && usedNumbers.has(draft.number.toUpperCase())) {
      toast(
        "That invoice number is already in use for this business.",
        "error",
      );
      goTo(0);
      return;
    }
    const record = {
      id: (invoiceId.current ??= crypto.randomUUID()),
      businessId: business.id,
      draft,
      template,
      status,
    };
    setSavingInvoice(true);
    try {
      const generatedSequence =
        !editingSaved &&
        status === "saved" &&
        numbering.autoIncrement &&
        draft.number.toUpperCase() === suggestedNumber.toUpperCase()
          ? sequence
          : undefined;
      const result = await persistInvoice(
        record,
        initialPayment,
        editingSaved,
        initial?.status === "draft",
        generatedSequence,
      );
      if (typeof result === "string") return toast(result, "error");
      if (result.preferences)
        onPreferencesChange(business.id, result.preferences);
      onSave(
        { ...record, draft: result.draft },
        result.receipt,
        result.movements,
      );
    } catch {
      return toast("Could not save the invoice. Try again.", "error");
    } finally {
      setSavingInvoice(false);
    }
  }

  function advance() {
    if (
      step === 0 &&
      (!draft.placeOfSupply || !/^[A-Za-z0-9/\-]{1,16}$/.test(draft.number))
    ) {
      toast("Enter a valid invoice number and place of supply.", "error");
      return;
    }
    if (step === 1 && !address) {
      toast(
        "Add an address to the selected business in Settings before continuing.",
        "error",
      );
      return;
    }
    if (
      step === 1 &&
      (editingParty ||
        !draft.client.name ||
        !draft.client.address ||
        (draft.type === "PURCHASE" && !draft.client.gstin))
    ) {
      toast(
        draft.type === "SALE"
          ? "Save the customer details before continuing."
          : "Save the supplier details and GSTIN before continuing.",
        "error",
      );
      return;
    }
    if (step === 2 && (item || !draft.lines.length)) {
      toast(
        item
          ? "Save or cancel the item you’re editing."
          : "Add at least one invoice item.",
        "info",
      );
      return;
    }
    goTo(step + 1);
  }

  return (
    <div className="invoice-editor">
      <header className="builder-heading invoice-flow-heading">
        <h1>
          {initial ? "Edit" : "Create"}{" "}
          {draft.type === "SALE" ? "sales invoice" : "purchase invoice"}
        </h1>
        <button
          type="button"
          className="secondary button-with-icon"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden /> {initial ? "Invoices" : "Back"}
        </button>
      </header>
      <ol className="invoice-steps" aria-label="Invoice progress">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={step === index ? "step" : undefined}
            className={index < step ? "invoice-step-complete" : undefined}
          >
            <span>{index + 1}</span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      {business && step < 3 && (
        <form
          className="stack builder-form"
          onSubmit={(event) => {
            event.preventDefault();
            advance();
          }}
        >
          {step === 0 && (
            <section className="panel stack" aria-label="Invoice information">
              <div className="builder-fields">
                <div className="builder-inline-field">
                  <label htmlFor={numberId}>Invoice number</label>
                  <div className="builder-inline-control">
                    <input
                      id={numberId}
                      required
                      maxLength={16}
                      value={draft.number}
                      onChange={(event) => update("number", event.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Generate invoice number"
                      title="Generate invoice number"
                      onClick={() => {
                        if (numbering.autoIncrement) {
                          update("number", suggestedNumber);
                          return;
                        }
                        const prefix =
                          numbering.prefix ||
                          (draft.type === "SALE" ? "S-" : "P-");
                        const random = crypto
                          .randomUUID()
                          .slice(0, 6)
                          .toUpperCase();
                        update("number", prefix + random + numbering.suffix);
                      }}
                    >
                      <Dice5 aria-hidden />
                    </button>
                  </div>
                </div>
                <div className="builder-inline-field">
                  <label htmlFor={dateId}>Invoice date</label>
                  <div className="builder-inline-control">
                    <input
                      id={dateId}
                      ref={dateInput}
                      type="date"
                      required
                      value={draft.date}
                      onChange={(event) => update("date", event.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Open invoice date picker"
                      onClick={() => {
                        const input = dateInput.current;
                        if (!input) return;
                        input.focus();
                        try {
                          input.showPicker?.();
                        } catch {
                          /* The native date field remains editable. */
                        }
                      }}
                    >
                      <CalendarDays aria-hidden />
                    </button>
                  </div>
                </div>
                <label>
                  Due date{" "}
                  <input
                    type="date"
                    min={draft.date}
                    value={draft.dueDate ?? ""}
                    onChange={(event) =>
                      update("dueDate", event.target.value || undefined)
                    }
                  />
                </label>
                <label>
                  Supply type
                  <select
                    value={draft.interstate ? "inter" : "intra"}
                    onChange={(event) =>
                      update("interstate", event.target.value === "inter")
                    }
                  >
                    <option value="intra">Within state or UT</option>
                    <option value="inter">Interstate</option>
                  </select>
                </label>
                <div className="builder-supply-row">
                  <label>
                    Place of supply
                    <select
                      required
                      value={draft.placeOfSupply}
                      onChange={(event) =>
                        update("placeOfSupply", event.target.value)
                      }
                    >
                      <option value="" disabled>
                        Select state or UT
                      </option>
                      {Object.entries(invoiceSupplyRegions).map(
                        ([group, regions]) => (
                          <optgroup key={group} label={group}>
                            {regions.map((region) => (
                              <option key={region} value={region}>
                                {region}
                              </option>
                            ))}
                          </optgroup>
                        ),
                      )}
                    </select>
                  </label>
                  <label className="checkbox builder-reverse-charge">
                    <input
                      type="checkbox"
                      checked={draft.reverseCharge}
                      onChange={(event) =>
                        update("reverseCharge", event.target.checked)
                      }
                    />
                    Reverse charge
                  </label>
                </div>
              </div>
            </section>
          )}
          {step === 1 && (
            <div className="builder-parties">
              <section className="panel stack" aria-label="Your business">
                <div className="builder-business-picker">
                  <span className="workspace-header-icon">
                    <Building2 aria-hidden />
                  </span>
                  <select
                    aria-label="Business registration"
                    value={business.id}
                    disabled={editingSaved}
                    onChange={(event) => {
                      setBusinessId(event.target.value);
                      setOptions([]);
                      update("footerAccountId", "");
                      setInitialPayment((payment) => ({
                        ...payment,
                        accountId: "",
                      }));
                    }}
                  >
                    {businesses.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
                <dl className="builder-business-details">
                  <div>
                    <dt>GSTIN</dt>
                    <dd>{business.gstin}</dd>
                  </div>
                  <div>
                    <dt>Address</dt>
                    <dd className="invoice-address">
                      {address || "No address saved"}
                    </dd>
                  </div>
                </dl>
                {!address && (
                  <LedgerLink
                    className="text-link"
                    href={businessDetailsUrl(
                      business.id,
                      business.id,
                      todayInIndia().slice(0, 7),
                      true,
                    )}
                  >
                    Add address in Settings
                  </LedgerLink>
                )}
              </section>
              <PartyForm
                title={draft.type === "SALE" ? "Customer" : "Supplier"}
                party={draft.client}
                supplier={draft.type === "PURCHASE"}
                editing={editingParty}
                onEdit={setEditingParty}
                onChange={(party) => update("client", party)}
              />
              <label>
                Delivery address, if different from billing
                <textarea
                  rows={2}
                  maxLength={500}
                  value={draft.deliveryAddress ?? ""}
                  onChange={(event) =>
                    update("deliveryAddress", event.target.value)
                  }
                />
              </label>
            </div>
          )}
          {step === 2 && (
            <section className="panel stack">
              <div className="builder-row">
                <h2>Invoice items</h2>
                <button
                  type="button"
                  className="secondary button-with-icon builder-item-add"
                  onClick={() =>
                    setItem(
                      newLine(
                        Math.max(0, ...draft.lines.map(({ id }) => id)) + 1,
                      ),
                    )
                  }
                >
                  <Plus aria-hidden /> Add
                </button>
              </div>
              {totals.lines.map((line, index) => (
                <article
                  key={line.id}
                  className="builder-line builder-item-card"
                >
                  <div className="builder-item-summary">
                    <span className="workspace-header-icon">
                      <Package aria-hidden />
                    </span>
                    <div>
                      <h3>{line.description}</h3>
                      {line.hsn && <small>HSN / SAC {line.hsn}</small>}
                    </div>
                    <div className="builder-item-total">
                      <span>Total</span>
                      <strong>
                        {formatInvoiceAmount(line.totalPaise, draft.format)}
                      </strong>
                      <span>GST {line.rate}%</span>
                    </div>
                  </div>
                  <div className="builder-item-summary-footer">
                    <dl>
                      <div>
                        <dt>Unit price</dt>
                        <dd>
                          {formatInvoiceAmount(
                            invoiceDecimal(line.price) ?? 0n,
                            draft.format,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>Qty</dt>
                        <dd>{line.quantity}</dd>
                      </div>
                      <div>
                        <dt>Unit</dt>
                        <dd>
                          {invoiceUnits.find(
                            ([code]) => code === line.unit,
                          )?.[1] ?? line.unit}
                        </dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      className="icon-button builder-item-remove"
                      aria-label={`Edit item ${index + 1}`}
                      onClick={() => setItem(draft.lines[index])}
                    >
                      <Pencil aria-hidden />
                    </button>
                  </div>
                </article>
              ))}
              {item && (
                <ItemEditor
                  item={item}
                  draft={draft}
                  businessId={business.id}
                  onChange={setItem}
                  onCancel={() => setItem(null)}
                  onSave={(saved) => {
                    const exists = draft.lines.some(
                      ({ id }) => id === saved.id,
                    );
                    update(
                      "lines",
                      exists
                        ? draft.lines.map((line) =>
                            line.id === saved.id ? saved : line,
                          )
                        : [...draft.lines, saved],
                    );
                    setItem(null);
                    toast(exists ? "Item updated." : "Item added.");
                  }}
                  onRemove={
                    draft.lines.some(({ id }) => id === item.id)
                      ? () => {
                          update(
                            "lines",
                            draft.lines.filter(({ id }) => id !== item.id),
                          );
                          setItem(null);
                          toast("Item removed.", "info");
                        }
                      : undefined
                  }
                />
              )}
              {draft.lines.length > 0 && (
                <InvoiceTotals
                  totals={totals}
                  reverseCharge={draft.reverseCharge}
                  format={draft.format}
                />
              )}
              {(tracksItems || draft.trackStock) && (
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.trackStock)}
                    onChange={(event) => {
                      update("trackStock", event.target.checked);
                      if (event.target.checked && !draft.stockDate)
                        update("stockDate", todayInIndia());
                    }}
                  />
                  {draft.type === "PURCHASE"
                    ? "Record stock receipt"
                    : "Record stock issue"}{" "}
                  for Item Master lines
                </label>
              )}
              {draft.trackStock && (
                <label>
                  Stock movement date
                  <input
                    type="date"
                    max={todayInIndia()}
                    value={draft.stockDate || draft.date}
                    onChange={(event) =>
                      update("stockDate", event.target.value)
                    }
                    required
                  />
                </label>
              )}
              {(draft.trackStock || initial?.draft.trackStock) && (
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.allowNegativeStock)}
                    onChange={(event) =>
                      update("allowNegativeStock", event.target.checked)
                    }
                  />
                  Allow negative stock if there is a shortage
                </label>
              )}
            </section>
          )}
          <div className="builder-footer invoice-step-actions">
            <button
              type="button"
              className="secondary button-with-icon"
              disabled={step === 0}
              onClick={() => goTo(step - 1)}
            >
              <ArrowLeft aria-hidden /> Previous
            </button>
            {!editingSaved && (
              <button
                type="button"
                className="secondary"
                disabled={saveDisabled}
                onClick={() => save("draft")}
              >
                Save draft
              </button>
            )}
            <button type="submit" className="button-with-icon">
              Next <ArrowRight aria-hidden />
            </button>
          </div>
        </form>
      )}

      {business && step === 3 && (
        <>
          <div className="invoice-review-layout">
            <div className="invoice-review-controls">
              {draft.type === "SALE" && (
                <section className="panel stack invoice-footer-picker">
                  <label>
                    Payment details on invoice
                    <select
                      value={footerId}
                      disabled={loadingOptions || savingInvoice}
                      onChange={(event) =>
                        update("footerAccountId", event.target.value)
                      }
                    >
                      <option value="">Cash · Configure Invoice default</option>
                      {footerId && !selected && (
                        <option value={footerId}>
                          {savedFooter?.paymentFooter?.name ??
                            "Previously selected account"}
                        </option>
                      )}
                      {choices
                        .filter(
                          (account) =>
                            account.kind !== "CASH" || account.id === footerId,
                        )
                        .map((account) => {
                          const kind =
                            accountKinds[
                              account.kind as keyof typeof accountKinds
                            ];
                          const label =
                            account.name.toLowerCase() === kind.toLowerCase()
                              ? account.name
                              : account.name + " · " + kind;
                          return (
                            <option key={account.id} value={account.id}>
                              {label}
                            </option>
                          );
                        })}
                    </select>
                  </label>
                  {loadingOptions ? (
                    <small role="status">Loading accounts…</small>
                  ) : optionsFailed ? (
                    <small role="alert">
                      Could not load accounts. Go back and try again.
                    </small>
                  ) : footerError ? (
                    <small role="alert">
                      {footerError}. Update the account in Payments or choose
                      another.
                    </small>
                  ) : (
                    <small className="muted">
                      {savedFooter
                        ? "Using the original invoice details."
                        : draft.paymentFooter?.upiId
                          ? "The QR code will replace the bank details."
                          : !footerId || selected?.kind === "CASH"
                            ? "Uses Settings → Configure Invoice."
                            : "These details will appear below the invoice totals."}
                    </small>
                  )}
                </section>
              )}
              {!editingSaved && (
                <section className="panel invoice-preview-payment">
                  <InitialPaymentFields
                    businessId={business.id}
                    currency={currency}
                    value={initialPayment}
                    onChange={setInitialPayment}
                    purchase={draft.type === "PURCHASE"}
                  />
                </section>
              )}
              <section className="panel stack invoice-posting-impact">
                {draft.type === "PURCHASE" &&
                  !draft.reverseCharge &&
                  (!editingSaved || draft.postedToGst) &&
                  (draft.format?.currency ?? "INR") === "INR" && (
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.claimCredit)}
                        onChange={(event) =>
                          update("claimCredit", event.target.checked)
                        }
                      />
                      Include as eligible input tax credit
                    </label>
                  )}
                <h2>Posting impact</h2>
                <ul>
                  {(!editingSaved || draft.postedToGst) && (
                    <li>
                      {(draft.format?.currency ?? "INR") === "INR"
                        ? "Updates GST Ledger"
                        : "GST Ledger posting requires an INR invoice"}
                    </li>
                  )}
                  <li>
                    {editingSaved
                      ? "Updates the invoice balance in Payments"
                      : `${draft.type === "SALE" ? "To receive" : "To pay"} ${formatInvoiceAmount(outstanding, draft.format)}`}
                  </li>
                  {draft.trackStock &&
                    stockLines
                      .filter(
                        (line) =>
                          invoiceQuantity(line.stockQuantity ?? line.quantity) >
                          0n,
                      )
                      .map((line) => (
                        <li key={line.id}>
                          {draft.type === "PURCHASE" ? "+" : "−"}
                          {line.stockQuantity ?? line.quantity} {line.unit} ·{" "}
                          {line.description}
                        </li>
                      ))}
                  {tracksItems && !draft.trackStock && (
                    <li>No stock movement will be recorded.</li>
                  )}
                </ul>
              </section>
              <details className="panel invoice-template-options">
                <summary>
                  <span>Template · {invoiceTemplates[template].label}</span>
                  <ChevronDown className="dropdown-chevron" aria-hidden />
                </summary>
                <div className="builder-templates">
                  {(Object.keys(invoiceTemplates) as InvoiceTemplate[])
                    .filter(
                      (key) =>
                        key !== "custom" ||
                        draft.format?.customAccent ||
                        template === "custom",
                    )
                    .map((key) => {
                      const option = invoiceTemplates[key];
                      return (
                        <label
                          key={key}
                          className="builder-template"
                          style={
                            {
                              "--invoice-accent": invoiceAccent(
                                key,
                                draft.format,
                              ),
                            } as CSSProperties
                          }
                        >
                          <span
                            className={`builder-template-preview template-${key}`}
                            aria-hidden
                          >
                            <i />
                            <i />
                            <i />
                            <i />
                          </span>
                          <span className="builder-template-label">
                            <input
                              type="radio"
                              name="invoice-template"
                              checked={template === key}
                              onChange={() => setTemplate(key)}
                            />
                            {option.label}
                          </span>
                          <span className="muted">{option.description}</span>
                        </label>
                      );
                    })}
                </div>
              </details>
              <label className="panel">
                Invoice note
                <textarea
                  rows={2}
                  maxLength={500}
                  value={draft.notes}
                  onChange={(event) => update("notes", event.target.value)}
                />
              </label>
            </div>
            <div className="builder-footer invoice-step-actions">
              <button
                type="button"
                className="secondary button-with-icon"
                onClick={() => goTo(2)}
              >
                <ArrowLeft aria-hidden /> Previous
              </button>
              {!editingSaved && (
                <button
                  type="button"
                  className="secondary"
                  disabled={saveDisabled || footerBlocked}
                  onClick={() => save("draft")}
                >
                  Save draft
                </button>
              )}
              <button
                type="button"
                disabled={saveDisabled || footerBlocked}
                onClick={() => save("saved")}
              >
                <LoadingLabel pending={savingInvoice} label="Saving…">
                  {editingSaved ? "Save changes" : "Save & post invoice"}
                </LoadingLabel>
              </button>
            </div>
            <div className="invoice-review-paper">
              <InvoicePreview
                draft={draft}
                totals={totals}
                template={template}
              />
              <div className="builder-footer">
                <DownloadInvoice
                  editingId={editingSaved ? initial.id : undefined}
                  disabled={footerBlocked}
                  draft={draft}
                  template={template}
                  businessId={business.id}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ItemEditor({
  item,
  draft,
  businessId,
  onChange,
  onCancel,
  onSave,
  onRemove,
}: {
  item: InvoiceLine;
  draft: InvoiceDraft;
  businessId: string;
  onChange: (item: InvoiceLine) => void;
  onCancel: () => void;
  onSave: (item: InvoiceLine) => void;
  onRemove?: () => void;
}) {
  const fields = useRef<HTMLFieldSetElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { items, stockMovements, invoices, access } = useLedger();
  const permission = access[businessId];
  const mayView = (key: string) => permits(permission, key);
  const [catalogId, setCatalogId] = useState("");
  const index = draft.lines.findIndex(({ id }) => id === item.id);
  const currency = draft.format?.currency ?? "INR";
  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    fields.current?.querySelector(index === -1 ? "select" : "input")?.focus();
  }, [index]);
  const toast = useToast();
  const total = calculateInvoice({ ...draft, lines: [item] }).total;

  function chooseItem(id: string) {
    setCatalogId(id);
    const saved = items.get(id);
    if (!saved) {
      onChange({ ...item, catalogItemId: undefined, stockQuantity: undefined });
      return;
    }
    const price =
      (draft.type === "PURCHASE"
        ? saved.purchasePricePaise
        : saved.sellingPricePaise) ?? saved.basePricePaise;
    const description = saved.description
      ? `${saved.name} — ${saved.description}`
      : saved.name;
    onChange({
      ...item,
      catalogItemId: saved.id,
      description: description.slice(0, 180).trimEnd(),
      hsn: saved.hsnSac,
      unit: saved.unit,
      price: currency === "INR" ? decimalPrice(price) : "",
      rate: String(saved.gstRateBps / 100),
    });
  }
  const selectedItem = item.catalogItemId
    ? items.get(item.catalogItemId)
    : undefined;
  const balance = stockBalance(
    [...stockMovements.values()].filter((row) => row.businessId === businessId),
    item.catalogItemId ?? "",
  );
  const issueCost = stockIssueCost(balance, invoiceQuantity(item.quantity));
  const revenue = roundRatio(
    (invoiceDecimal(item.price) ?? 0n) * invoiceQuantity(item.quantity),
    1000n,
  );
  const margin =
    issueCost !== null ? marginBasisPoints(revenue, issueCost) : null;
  const latestPurchase = [...invoices.values()]
    .filter(
      (record) =>
        record.businessId === businessId &&
        record.status === "saved" &&
        record.draft.type === "PURCHASE" &&
        (record.draft.format?.currency ?? "INR") === "INR",
    )
    .sort((a, b) => b.draft.date.localeCompare(a.draft.date))
    .flatMap((record) => record.draft.lines)
    .find((line) => line.catalogItemId === item.catalogItemId);

  function save() {
    for (const field of fields.current?.querySelectorAll("input") ?? []) {
      if (!field.reportValidity()) return;
    }
    if (
      !item.description.trim() ||
      !invoiceQuantity(item.quantity) ||
      invoiceDecimal(item.price) === null ||
      invoiceDecimal(item.rate) === null
    ) {
      toast(
        "Enter a description and use plain decimals for quantity, price, and GST.",
        "error",
      );
      return;
    }
    dialog.current?.close();
    onSave({ ...item, description: item.description.trim() });
  }

  return (
    <dialog
      ref={dialog}
      className="workspace-dialog builder-item-dialog"
      aria-labelledby={titleId}
      onClose={onCancel}
    >
      <div className="workspace-dialog-heading">
        <h2 id={titleId}>{index === -1 ? "Add item" : "Edit item"}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close item editor"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden />
        </button>
      </div>
      <fieldset
        ref={fields}
        className="builder-line builder-item-editor"
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            event.target instanceof HTMLInputElement
          ) {
            event.preventDefault();
            save();
          }
        }}
      >
        <legend>
          Item {index === -1 ? draft.lines.length + 1 : index + 1}
        </legend>
        {index === -1 && (
          <>
            <label className="builder-item-wide">
              Saved item
              <select
                value={catalogId}
                onChange={(event) => chooseItem(event.target.value)}
              >
                <option value="">Enter item manually</option>
                {[...items.values()]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((saved) => (
                    <option key={saved.id} value={saved.id}>
                      {saved.name}
                      {saved.hsnSac ? ` · ${saved.hsnSac}` : ""}
                    </option>
                  ))}
              </select>
            </label>
            {catalogId && currency !== "INR" && (
              <p className="muted">
                Catalog prices are in INR. Enter the unit price in {currency}.
              </p>
            )}
          </>
        )}
        <label className="builder-item-wide">
          Description
          <input
            required
            maxLength={180}
            value={item.description}
            onChange={(event) =>
              onChange({ ...item, description: event.target.value })
            }
          />
        </label>
        <label className="builder-item-wide">
          HSN / SAC
          <input
            inputMode="numeric"
            pattern="[0-9]{4,8}"
            maxLength={8}
            value={item.hsn}
            onChange={(event) => onChange({ ...item, hsn: event.target.value })}
          />
        </label>
        <div className="builder-item-pair">
          <label>
            Quantity
            <input
              type="number"
              required
              min=".001"
              max="999999999.999"
              step=".001"
              inputMode="decimal"
              value={item.quantity}
              onChange={(event) =>
                onChange({ ...item, quantity: event.target.value })
              }
            />
          </label>
          <label>
            Unit
            <select
              value={item.unit}
              onChange={(event) =>
                onChange({ ...item, unit: event.target.value })
              }
            >
              {invoiceUnits.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="builder-item-pair">
          <label>
            Unit price before GST ({currency})
            <input
              type="number"
              required
              min="0"
              max="999999999999.99"
              step=".01"
              inputMode="decimal"
              value={item.price}
              onChange={(event) =>
                onChange({ ...item, price: event.target.value })
              }
            />
          </label>
          <label>
            GST rate (%)
            <input
              type="number"
              required
              min="0"
              max="100"
              step=".01"
              inputMode="decimal"
              value={item.rate}
              onChange={(event) =>
                onChange({ ...item, rate: event.target.value })
              }
            />
          </label>
        </div>
        {selectedItem?.trackInventory && (
          <label className="builder-item-wide">
            {draft.type === "PURCHASE"
              ? "Quantity received"
              : "Quantity issued"}
            <input
              type="number"
              min="0"
              max={item.quantity}
              step=".001"
              value={item.stockQuantity ?? item.quantity}
              onChange={(event) =>
                onChange({
                  ...item,
                  stockQuantity:
                    event.target.value === "" ? undefined : event.target.value,
                })
              }
            />
          </label>
        )}
        <p className="builder-item-live">
          Total <strong>{formatInvoiceAmount(total, draft.format)}</strong>
        </p>
        {selectedItem &&
          draft.type === "SALE" &&
          currency === "INR" &&
          (mayView("inventory.purchase_price.view") ||
            mayView("inventory.margin.view")) && (
            <div className="panel stock-margin">
              {mayView("inventory.purchase_price.view") && latestPurchase && (
                <p>
                  Last purchase price <strong>₹{latestPurchase.price}</strong>
                </p>
              )}
              {mayView("inventory.margin.view") &&
                (margin === null ? (
                  <p>Estimated margin unavailable for this quantity.</p>
                ) : (
                  <p>
                    Estimated gross margin{" "}
                    <strong>{(margin / 100).toFixed(2)}%</strong>
                  </p>
                ))}
              {mayView("inventory.margin.view") &&
                margin !== null &&
                selectedItem.targetMarginBps !== null &&
                margin < selectedItem.targetMarginBps && (
                  <p role="status">
                    Below your {selectedItem.targetMarginBps / 100}% target
                    margin.
                  </p>
                )}
            </div>
          )}
        <div className="builder-party-actions">
          <button type="button" onClick={save}>
            Save
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          {onRemove && (
            <button
              type="button"
              className="icon-button builder-item-remove"
              aria-label="Remove item"
              onClick={() => {
                dialog.current?.close();
                onRemove();
              }}
            >
              <Trash2 aria-hidden />
            </button>
          )}
        </div>
      </fieldset>
    </dialog>
  );
}

function PartyForm({
  title,
  party,
  supplier,
  editing,
  onEdit,
  onChange,
}: {
  title: string;
  party: InvoiceParty;
  supplier: boolean;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onChange: (party: InvoiceParty) => void;
}) {
  const [values, setValues] = useState(party);
  const ledger = useLedger();
  const [contactChoice, setContactChoice] = useState("new");
  const kind = supplier ? "SUPPLIER" : "CUSTOMER";
  const contacts = ledger.contacts[kind];
  const label = title.toLowerCase();
  const [saving, setSaving] = useState(false);
  const fields = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [error, setError] = useState("");
  const actionRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (editing && element && !element.open) {
      element.showModal();
      nameRef.current?.focus();
    }
  }, [editing]);

  function beginEdit() {
    setError("");
    setContactChoice(party.name ? "invoice" : "new");
    setValues(party);
    onEdit(true);
  }

  function useContact(contact: DirectoryParty): InvoiceParty {
    return {
      name: contact.name,
      gstin: contact.gstin,
      address: contact.address,
      ...(supplier ? { supplierId: contact.id } : { customerId: contact.id }),
    };
  }

  function chooseContact(choice: string) {
    const contact = contacts.get(choice);
    setContactChoice(choice);
    setError("");
    if (contact) {
      setValues(useContact(contact));
    } else {
      setValues(choice === "invoice" ? party : emptyParty);
    }
  }

  function closeEdit() {
    onEdit(false);
    requestAnimationFrame(() => actionRef.current?.focus());
  }

  async function save() {
    if (saving) return;
    for (const field of fields.current?.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement
    >("input, textarea") ?? []) {
      if (!field.reportValidity()) return;
    }
    const name = values.name.trim();
    const address = values.address.trim();
    if (!name || !address) {
      setError("Enter a name and address.");
      return;
    }
    let details: InvoiceParty = { ...values, name, address };
    if (contactChoice === "new") {
      setSaving(true);
      try {
        const form = new FormData();
        form.set("name", name);
        form.set("gstin", values.gstin);
        form.set("address", address);
        const result = await saveTradingParty(
          kind,
          null,
          form,
          ledger.workspaceSelection?.businessId,
        );
        if (typeof result === "string") return setError(result);
        ledger.commit({ kind: "contact", directory: kind, value: result });
        details = useContact(result);
      } catch {
        return setError(`Could not add the ${label}. Try again.`);
      } finally {
        setSaving(false);
      }
    }
    onChange(details);
    dialog.current?.close();
    toast(
      contactChoice === "new"
        ? `${title} added to your list and invoice.`
        : `${title} details saved.`,
    );
  }

  return (
    <>
      {!party.name ? (
        <button
          ref={actionRef}
          type="button"
          className="secondary builder-party-add"
          onClick={beginEdit}
        >
          Add {title.toLowerCase()} <Plus aria-hidden />
        </button>
      ) : (
        <section className="panel stack" aria-label={title}>
          <div className="builder-party-heading">
            <span className="workspace-header-icon">
              <UserRound aria-hidden />
            </span>
            <h2>{party.name}</h2>
            <button
              ref={actionRef}
              type="button"
              className="icon-button"
              aria-label={`Edit ${title.toLowerCase()}`}
              onClick={beginEdit}
            >
              <Pencil aria-hidden />
            </button>
          </div>
          <dl className="builder-business-details">
            <div>
              <dt>GSTIN</dt>
              <dd>{party.gstin || "Not provided"}</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd className="invoice-address">{party.address}</dd>
            </div>
          </dl>
        </section>
      )}
      {editing && (
        <dialog
          ref={dialog}
          className="workspace-dialog builder-party-dialog"
          aria-labelledby={titleId}
          onClose={closeEdit}
          onCancel={(event) => {
            if (saving) event.preventDefault();
          }}
        >
          <div className="workspace-dialog-heading">
            <h2 id={titleId}>
              {party.name ? "Edit" : "Add"} {title.toLowerCase()}
            </h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close details"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              <X aria-hidden />
            </button>
          </div>
          <div className="builder-party-fields">
            <label>
              {title}
              <select
                value={contactChoice}
                disabled={saving}
                onChange={(event) => chooseContact(event.target.value)}
              >
                <option value="new">Add new {label}</option>
                {party.name && (
                  <option value="invoice">Edit details on this invoice</option>
                )}
                {[...contacts.values()]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(({ id, name, gstin, address }) => (
                    <option key={id} value={id}>
                      {name}
                      {gstin ? ` · ${gstin}` : address ? ` · ${address}` : ""}
                    </option>
                  ))}
              </select>
            </label>
            {contacts.has(contactChoice) && (
              <p className="muted">Changes here apply to this invoice only.</p>
            )}
          </div>
          <div
            ref={fields}
            className="builder-party-fields"
            onChange={() => setError("")}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                !(event.target instanceof HTMLInputElement)
              )
                return;
              event.preventDefault();
              save();
            }}
          >
            <label>
              Name
              <input
                ref={nameRef}
                required
                disabled={saving}
                maxLength={120}
                value={values.name}
                onChange={(event) =>
                  setValues({ ...values, name: event.target.value })
                }
              />
            </label>
            <label>
              GSTIN {supplier ? "" : "(optional)"}
              <input
                required={supplier}
                disabled={saving}
                pattern={gstinPattern}
                maxLength={15}
                autoCapitalize="characters"
                spellCheck={false}
                value={values.gstin}
                onChange={(event) =>
                  setValues({
                    ...values,
                    gstin: event.target.value.toUpperCase(),
                  })
                }
              />
            </label>
            <label>
              Address
              <textarea
                required
                disabled={saving}
                rows={2}
                maxLength={500}
                value={values.address}
                onChange={(event) =>
                  setValues({ ...values, address: event.target.value })
                }
              />
            </label>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="builder-party-actions">
            <button type="button" disabled={saving} onClick={save}>
              <LoadingLabel pending={saving} label="Saving…">
                Save
              </LoadingLabel>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

function InvoiceTotals({
  totals,
  reverseCharge,
  format,
}: {
  totals: ReturnType<typeof calculateInvoice>;
  reverseCharge: boolean;
  format?: InvoiceFormat;
}) {
  const rows = invoiceTotalRows(totals, reverseCharge);
  return (
    <dl className="builder-totals">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formatInvoiceAmount(value, format)}</dd>
        </div>
      ))}
    </dl>
  );
}

function SavedInvoiceExport({ record }: { record: InvoiceRecord }) {
  const { draft, template, ledgerSource } = record;
  const access = useLedger().access[record.businessId];
  if (ledgerSource)
    return ledgerSource.hasPdf &&
      permits(access, invoicePermission(draft.type, "attachment.download")) ? (
      <a
        className="home-link secondary"
        href={appPath(`/api/invoice-files/${ledgerSource.entryId}`)}
      >
        <Download aria-hidden /> Download original PDF
      </a>
    ) : null;
  return (
    <DownloadInvoice
      draft={draft}
      template={template}
      businessId={record.businessId}
      invoiceId={record.id}
    />
  );
}

export function SavedInvoiceContent({
  record,
  showExport = true,
}: {
  record: InvoiceRecord;
  showExport?: boolean;
}) {
  const { draft, template, ledgerSource } = record;
  return (
    <div className="saved-invoice-content">
      {ledgerSource ? (
        <section className="panel saved-invoice-summary">
          <h3>{draft.type === "SALE" ? "GST sale" : "GST purchase"}</h3>
          <dl>
            <div>
              <dt>Invoice date</dt>
              <dd>
                <time dateTime={draft.date}>
                  {invoiceDisplayDate(draft.date)}
                </time>
              </dd>
            </div>
            <div>
              <dt>{draft.type === "SALE" ? "Customer" : "Supplier"}</dt>
              <dd>{draft.client.name || "Unspecified party"}</dd>
            </div>
            <div className="saved-invoice-total">
              <dt>Invoice total</dt>
              <dd>{formatInvoiceAmount(ledgerSource.total, draft.format)}</dd>
            </div>
          </dl>
          {draft.lines.length > 0 && (
            <div className="saved-invoice-items">
              <h4>Recorded items</h4>
              <ul className="invoice-records">
                {draft.lines.map((line) => (
                  <li key={line.id}>
                    <strong>{line.description}</strong>
                    <span>
                      {line.quantity} {line.unit} ·{" "}
                      {formatInvoiceAmount(
                        invoiceDecimal(line.price) ?? 0n,
                        draft.format,
                      )}{" "}
                      per unit
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        <InvoicePreview
          draft={draft}
          totals={calculateInvoice(draft)}
          template={template}
        />
      )}
      {showExport && (!ledgerSource || ledgerSource.hasPdf) && (
        <div className="saved-invoice-export">
          <SavedInvoiceExport record={record} />
        </div>
      )}
    </div>
  );
}

function InvoicePreview({
  draft,
  totals,
  template,
}: {
  draft: InvoiceDraft;
  totals: ReturnType<typeof calculateInvoice>;
  template: InvoiceTemplate;
}) {
  const { supplier, recipient } = invoiceParties(draft);
  return (
    <article
      className={`panel invoice-preview invoice-document template-${template}`}
      style={
        {
          "--invoice-accent": invoiceAccent(template, draft.format),
        } as CSSProperties
      }
    >
      <header className="invoice-preview-header">
        <PreviewParty label="Supplier" party={supplier} />
        <div className="invoice-preview-meta">
          <h2>{draft.type === "SALE" ? "Tax invoice" : "Purchase invoice"}</h2>
          <p>Invoice no. {draft.number}</p>
          <p>Issued {invoiceDisplayDate(draft.date)}</p>
          {draft.dueDate && <p>Due {invoiceDisplayDate(draft.dueDate)}</p>}
        </div>
      </header>
      <div className="invoice-preview-parties">
        <PreviewParty label="Bill to" party={recipient} />
        <dl className="invoice-supply">
          <div className="invoice-supply-wide">
            <dt>Place of supply</dt>
            <dd>{invoiceSupplyLabel(draft.placeOfSupply)}</dd>
          </div>
          <div>
            <dt>Supply type</dt>
            <dd>{draft.interstate ? "Interstate" : "Within state or UT"}</dd>
          </div>
          <div>
            <dt>Reverse charge</dt>
            <dd>{draft.reverseCharge ? "Yes" : "No"}</dd>
          </div>
          {draft.deliveryAddress?.trim() && (
            <div className="invoice-supply-wide">
              <dt>Delivery address</dt>
              <dd className="invoice-address">
                {draft.deliveryAddress.trim()}
              </dd>
            </div>
          )}
        </dl>
      </div>
      <div
        className="invoice-document-table"
        role="region"
        tabIndex={0}
        aria-label="Invoice line items"
      >
        <table className="builder-table">
          <thead>
            <tr>
              {[
                "Description",
                "HSN/SAC",
                "Qty / unit",
                "Unit price",
                "GST",
                "Total",
              ].map((label) => (
                <th scope="col" key={label}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {totals.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.description}</td>
                <td>{line.hsn || "–"}</td>
                <td>
                  {line.quantity} {line.unit}
                </td>
                <td>
                  {formatInvoiceAmount(
                    invoiceDecimal(line.price) ?? 0n,
                    draft.format,
                  )}
                </td>
                <td>
                  {line.rate}%<br />
                  {formatInvoiceAmount(totalTax(line.tax), draft.format)}
                </td>
                <td>{formatInvoiceAmount(line.totalPaise, draft.format)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="invoice-footer-row">
        <section className="invoice-footer-words">
          <h3>Amount in words</h3>
          <p>{invoiceAmountInWords(totals.total, draft.format)}</p>
        </section>
        <InvoiceTotals
          totals={totals}
          reverseCharge={draft.reverseCharge}
          format={draft.format}
        />
      </div>
      {draft.type === "SALE" && (
        <div className="invoice-footer-row invoice-footer-payment">
          {draft.paymentFooter?.upiId ? (
            <section className="invoice-footer-upi">
              <QRCodeSVG
                value={upiPaymentUri(draft.paymentFooter.upiId, supplier.name)}
                size={144}
                level="M"
                marginSize={4}
                bgColor="#ffffff"
                fgColor="#000000"
                title={"UPI QR for " + supplier.name}
              />
              <div>
                <h3>UPI payment</h3>
                <p>{upiInstructions(supplier.name)}</p>
                <strong>{draft.paymentFooter.upiId}</strong>
              </div>
            </section>
          ) : (
            paymentRows(draft).length > 0 && (
              <section className="invoice-footer-bank">
                <h3>
                  {draft.paymentFooter?.name ?? "Bank and payment details"}
                </h3>
                <dl>
                  {paymentRows(draft).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )
          )}
          <section className="invoice-signature-block">
            <p>For {supplier.name}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {draft.signatureImage && (
              <img
                className="invoice-signature-image"
                src={draft.signatureImage}
                alt="Authorised signature"
              />
            )}
            <strong>Authorised signatory</strong>
            {draft.signatureImage && (
              <small className="business-signature-note">
                {businessSignatureNotice}
              </small>
            )}
          </section>
        </div>
      )}
      {draft.notes?.trim() && (
        <section className="invoice-document-notes">
          <h3>Notes</h3>
          <p className="invoice-address">{draft.notes.trim()}</p>
        </section>
      )}
    </article>
  );
}

function PreviewParty({
  label,
  party,
}: {
  label: string;
  party: InvoiceParty;
}) {
  return (
    <section className="invoice-preview-party">
      <h3>{label}</h3>
      <p>
        <strong>{party.name}</strong>
      </p>
      <p className="invoice-address">{party.address}</p>
      {party.gstin && <p>GSTIN {party.gstin}</p>}
    </section>
  );
}
