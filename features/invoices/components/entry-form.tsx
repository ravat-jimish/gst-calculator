"use client";

import {
  permits,
  invoicePermission,
} from "@/features/business-team/permissions";
import { palette } from "@/lib/palette";

import { CloudUpload, Plus, X } from "lucide-react";
import { startTransition, useRef, useState, type ChangeEvent } from "react";
import { useFeedbackText, useToast } from "@/app/toast";
import { LoadingLabel, Spinner } from "@/app/loading-indicator";
import { appPath } from "@/lib/app-path";
import { useLedger } from "@/app/ledger-context";
import type { CachedEntry } from "@/lib/ledger-data";
import { saveEntry } from "@/features/gst-ledger/gst-actions";
import { useLedgerAction } from "@/features/workspace/use-ledger-action";
import { decimalToHundredths, invoiceAmounts, rupees } from "@/lib/gst";
import {
  invoiceRateOptions,
  maxInvoiceBytes,
  type InvoiceFields,
} from "@/features/invoices/domain/invoice-draft";
import { todayInIndia, type PeriodKind } from "@/lib/period";
import { InitialPaymentFields } from "@/features/payments/initial-payment-fields";
import { initialPaymentDetails } from "@/features/payments/initial-payment";
import { InvoiceStockFields } from "./invoice-stock-fields";
import {
  invoiceSupplyRegions,
  type InvoiceDraft,
} from "@/features/invoices/domain/invoice";

export function EntryForm({
  businessId,
  date,
  type,
  period,
  entry,
  savedPartyId,
  mode,
  onCancel,
  invoiceDetails,
}: {
  businessId: string;
  date: string;
  type: "SALE" | "PURCHASE";
  period: PeriodKind;
  entry?: CachedEntry;
  savedPartyId?: string;
  mode: "quick" | "upload" | "edit";
  onCancel: () => void;
  invoiceDetails?: InvoiceDraft;
}) {
  const [error, action, pending] = useLedgerAction(
    saveEntry.bind(null, businessId, period, entry?.id),
    entry
      ? "Invoice updated."
      : type === "SALE"
        ? "Sale posted."
        : "Purchase posted.",
  );
  const showToast = useToast();
  const requestId = useRef<string>(undefined);
  const storedRate = entry ? String(entry.rateBps / 100) : "";
  const [amount, setAmount] = useState(() =>
    entry
      ? rupees(entry.inclusivePaise ?? entry.taxablePaise).replace(/[₹,]/g, "")
      : "",
  );
  const [invoiceNumber, setInvoiceNumber] = useState(entry?.invoice ?? "");
  const [referenceName, setReferenceName] = useState(
    entry?.referenceName ?? "",
  );
  const [invoiceDate, setInvoiceDate] = useState(
    entry?.date.toISOString().slice(0, 10) ?? date,
  );
  const [rate, setRate] = useState(
    entry && !invoiceRateOptions.includes(storedRate) ? "other" : storedRate,
  );
  const [customRate, setCustomRate] = useState(storedRate);
  const [supply, setSupply] = useState(entry?.interstate ? "inter" : "intra");
  const [includesGst, setIncludesGst] = useState(entry?.inclusivePaise != null);
  const [claimCredit, setClaimCredit] = useState(entry?.claimCredit ?? false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useFeedbackText("error");
  const [draft, setDraft] = useState<{
    file: File;
    token: string;
    warnings: string[];
  }>();
  const [scannedItems, setScannedItems] =
    useState<InvoiceFields["suggestedItems"]>();
  const supplier = type === "PURCHASE";
  const directoryKind = supplier ? "SUPPLIER" : "CUSTOMER";
  const ledger = useLedger();
  const contacts = ledger.contacts[directoryKind];
  const access = ledger.access[businessId];
  const can = (action: string) =>
    permits(access, invoicePermission(type, action));
  const [partyId, setPartyId] = useState(
    savedPartyId && contacts.has(savedPartyId) ? savedPartyId : "",
  );
  const [contactSearch, setContactSearch] = useState("");
  const contactDialog = useRef<HTMLDialogElement>(null);
  const contactSearchInput = useRef<HTMLInputElement>(null);
  const partyLabel = supplier ? "supplier" : "customer";
  const search = contactSearch.trim().toLowerCase();
  const matchingContacts = [...contacts.values()]
    .filter(
      ({ name, gstin }) =>
        name.toLowerCase().includes(search) ||
        gstin.toLowerCase().includes(search),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 5);
  const [initialPayment, setInitialPayment] = useState({
    accountId: "",
    status: "unpaid",
    amount: "",
    date: todayInIndia(),
  });

  async function scanInvoice(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || scanning || pending) return;
    setScanError("");
    if (file.size > maxInvoiceBytes) {
      setScanError("Choose a PDF or image up to 10 MB.");
      return;
    }
    setScanning(true);
    try {
      const pdf = /\.(jpe?g|png|webp)$/i.test(file.name)
        ? await invoiceImageAsPdf(file)
        : file;
      if (pdf.size > maxInvoiceBytes) {
        setScanError("The invoice is too large to scan.");
        return;
      }
      const form = new FormData();
      form.set("pdf", pdf);
      form.set("businessId", businessId);
      form.set("type", type);
      const response = await fetch(appPath("/api/invoice-extraction"), {
        method: "POST",
        body: form,
      });
      const result = (await response.json()) as {
        error?: string;
        fields?: InvoiceFields;
        token?: string;
        warnings?: string[];
      };
      if (!response.ok || !result.fields || !result.token) {
        setScanError(result.error ?? "Could not scan the invoice.");
        return;
      }
      const fields = result.fields;
      setScannedItems(fields.suggestedItems);
      setInvoiceNumber(fields.invoice ?? "");
      if (!partyId) setReferenceName(fields.referenceName ?? "");
      setInvoiceDate(fields.date ?? "");
      setAmount(fields.amount ?? "");
      setIncludesGst(fields.includesGst ?? false);
      setClaimCredit(false);
      setSupply(fields.supply ?? "");
      const extractedRate = fields.rate ?? "";
      const custom =
        extractedRate !== "" && !invoiceRateOptions.includes(extractedRate);
      setRate(custom ? "other" : extractedRate);
      setCustomRate(custom ? extractedRate : "");
      setDraft({
        file: pdf,
        token: result.token,
        warnings: result.warnings ?? [],
      });
      showToast("Invoice scanned. Review the extracted details.", "info");
    } catch {
      setScanError("Could not scan the invoice. Try again.");
    } finally {
      setScanning(false);
    }
  }
  const enteredAmount = decimalToHundredths(amount);
  const rateValue = decimalToHundredths(rate === "other" ? customRate : rate);
  const preview =
    supply &&
    enteredAmount !== null &&
    enteredAmount > 0n &&
    rateValue !== null &&
    rateValue <= 10000n
      ? invoiceAmounts(
          enteredAmount,
          Number(rateValue),
          supply === "inter",
          includesGst,
        )
      : null;
  const previewPayment = preview
    ? initialPaymentDetails(initialPayment, preview.totalPaise)
    : null;
  const previewBalance = preview
    ? preview.totalPaise -
      (previewPayment && typeof previewPayment !== "string"
        ? previewPayment.amount
        : 0n)
    : 0n;

  return (
    <>
      <form
        action={action}
        className="invoice-entry-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending || scanning) return;
          if (mode === "upload" && !draft) {
            setScanError("Upload an invoice before posting.");
            return;
          }
          const data = new FormData(event.currentTarget);
          data.set("requestId", (requestId.current ??= crypto.randomUUID()));
          if (draft) {
            data.set("invoicePdf", draft.file);
            data.set("invoiceDraft", draft.token);
          }
          startTransition(() => action(data));
        }}
      >
        <input type="hidden" name="type" value={type} />
        <input
          type="hidden"
          name={supplier ? "supplierId" : "customerId"}
          value={partyId}
        />
        <section
          className="panel invoice-entry-details"
          aria-labelledby="invoice-entry-details-title"
        >
          <h2 id="invoice-entry-details-title">Invoice details</h2>
          {entry?.hasInvoicePdf && can("attachment.download") && (
            <a
              className="text-link"
              href={appPath(`/api/invoice-files/${entry.id}`)}
            >
              Download current PDF
            </a>
          )}
          {mode !== "quick" &&
            (mode === "edit" ? can("attachment.replace") : can("upload")) && (
              <div className="invoice-upload">
                <label className="invoice-upload-control">
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={scanInvoice}
                    disabled={scanning || pending}
                    aria-label={
                      draft || entry?.hasInvoicePdf
                        ? "Replace invoice attachment"
                        : "Upload invoice attachment"
                    }
                  />
                  <span className="invoice-upload-icon">
                    {scanning ? <Spinner /> : <CloudUpload aria-hidden />}
                  </span>
                  <span>
                    <strong>
                      {scanning
                        ? "Reading invoice…"
                        : draft || entry?.hasInvoicePdf
                          ? "Replace invoice attachment"
                          : "Upload invoice"}
                    </strong>
                    <small>PDF, JPEG, PNG or WebP up to 10 MB</small>
                  </span>
                </label>
                <span className="visually-hidden" role="status">
                  {scanning ? "Reading invoice…" : ""}
                </span>
                {scanError && (
                  <p className="error" role="alert">
                    {scanError}
                  </p>
                )}
                {draft && (
                  <div>
                    <div className="invoice-attachment">
                      <strong className="invoice-filename">
                        {draft.file.name}
                      </strong>
                      <button
                        type="button"
                        className="icon-button invoice-remove"
                        aria-label="Remove PDF"
                        title="Remove PDF"
                        disabled={scanning || pending}
                        onClick={() => {
                          setDraft(undefined);
                          setScannedItems(undefined);
                          showToast("PDF removed from this entry.", "info");
                          setScanError("");
                        }}
                      >
                        <X aria-hidden />
                      </button>
                    </div>
                    <p className="muted invoice-review-note">
                      Check the extracted details manually before saving.
                    </p>
                    {draft.warnings.map((warning) => (
                      <p className="muted note" key={warning}>
                        {warning}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          <div className="invoice-entry-fields">
            <label className="invoice-entry-wide">
              Invoice number
              <input
                name="invoice"
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
                required
                maxLength={100}
              />
            </label>
            <div className="invoice-entry-contact invoice-entry-wide">
              <button
                type="button"
                className="secondary button-with-icon"
                aria-label={`Choose saved ${partyLabel}`}
                aria-haspopup="dialog"
                disabled={scanning || pending}
                onClick={() => {
                  setContactSearch("");
                  contactDialog.current?.showModal();
                  contactSearchInput.current?.focus();
                }}
              >
                <Plus aria-hidden /> Saved {partyLabel}
              </button>
              <label>
                <span>
                  {supplier ? "Supplier name" : "Customer name"}{" "}
                  <span className="muted optional">(optional)</span>
                </span>
                <input
                  name={partyId ? undefined : "referenceName"}
                  value={
                    partyId
                      ? (contacts.get(partyId)?.name ?? referenceName)
                      : referenceName
                  }
                  onChange={(event) => {
                    setReferenceName(event.target.value);
                    setPartyId("");
                  }}
                  maxLength={100}
                />
              </label>
            </div>
            <label>
              Invoice date
              <input
                name="date"
                type="date"
                value={invoiceDate}
                onChange={(event) => setInvoiceDate(event.target.value)}
                required
              />
            </label>
            <label>
              Due date{" "}
              <input
                name="dueDate"
                type="date"
                min={invoiceDate}
                defaultValue={invoiceDetails?.dueDate ?? ""}
              />
            </label>
            <label>
              Place of supply
              <select
                name="placeOfSupply"
                defaultValue={invoiceDetails?.placeOfSupply ?? ""}
              >
                <option value="">Select state or UT</option>
                {Object.entries(invoiceSupplyRegions).map(
                  ([group, regions]) => (
                    <optgroup key={group} label={group}>
                      {regions.map((region) => (
                        <option key={region}>{region}</option>
                      ))}
                    </optgroup>
                  ),
                )}
              </select>
            </label>
            <label>
              Supply type
              <select
                name="supply"
                value={supply}
                onChange={(event) => setSupply(event.target.value)}
                required
              >
                <option value="" disabled>
                  Select supply type
                </option>
                <option value="intra">Within state or UT</option>
                <option value="inter">Interstate</option>
              </select>
            </label>
            <label>
              {includesGst
                ? "Amount including GST (₹)"
                : "Amount before GST (₹)"}
              <input
                name="amount"
                type="number"
                inputMode="decimal"
                min="0.01"
                max="999999999999.99"
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
            </label>
            <label>
              GST rate (%)
              <select
                name={rate === "other" ? undefined : "rate"}
                value={rate}
                onChange={(event) => setRate(event.target.value)}
                required
              >
                <option value="" disabled>
                  Select GST rate
                </option>
                <option value="0">0%</option>
                <option value="5">5%</option>
                <option value="18">18%</option>
                <optgroup label="Special rates">
                  <option value="0.25">0.25%</option>
                  <option value="1.5">1.5%</option>
                  <option value="3">3%</option>
                  <option value="40">40%</option>
                </optgroup>
                <option value="other">Other applicable rate</option>
              </select>
            </label>
            {rate === "other" && (
              <label>
                Applicable GST rate (%)
                <input
                  name="rate"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.01"
                  value={customRate}
                  onChange={(event) => setCustomRate(event.target.value)}
                  required
                />
              </label>
            )}
          </div>
          <label className="checkbox">
            <input
              name="includesGst"
              type="checkbox"
              checked={includesGst}
              onChange={(event) => {
                const checked = event.target.checked;
                if (
                  (draft || entry) &&
                  enteredAmount !== null &&
                  enteredAmount > 0n
                ) {
                  if (!preview) {
                    showToast(
                      "Complete the GST rate and supply type before switching the amount.",
                      "info",
                    );
                    return;
                  }
                  const converted = checked
                    ? preview.totalPaise
                    : preview.taxablePaise;
                  setAmount(rupees(converted).replace(/[₹,]/g, ""));
                }
                setIncludesGst(checked);
              }}
            />
            Invoice amount includes GST
          </label>
          {type === "PURCHASE" && (
            <label className="checkbox">
              <input
                name="credit"
                type="checkbox"
                checked={claimCredit}
                onChange={(event) => setClaimCredit(event.target.checked)}
              />
              Include as eligible input tax credit
            </label>
          )}
          {!entry && (
            <InitialPaymentFields
              businessId={businessId}
              value={initialPayment}
              onChange={setInitialPayment}
              purchase={type === "PURCHASE"}
            />
          )}
          <InvoiceStockFields
            purchase={supplier}
            editingPostedInvoice={Boolean(entry)}
            initialLines={invoiceDetails?.lines}
            initialTrack={invoiceDetails?.trackStock}
            initialDate={invoiceDetails?.stockDate}
            invoiceTotal={preview?.totalPaise}
            interstate={supply === "inter"}
            suggestions={scannedItems}
          />
        </section>
        <aside className="invoice-entry-summary" aria-label="Invoice summary">
          <section className="panel invoice-entry-totals" aria-live="polite">
            <h2>GST breakdown</h2>
            {preview ? (
              <dl>
                <div>
                  <dt>Taxable value</dt>
                  <dd>{rupees(preview.taxablePaise)}</dd>
                </div>
                {supply === "inter" ? (
                  <div>
                    <dt>IGST</dt>
                    <dd>{rupees(preview.tax.igst)}</dd>
                  </div>
                ) : (
                  <>
                    <div>
                      <dt>CGST</dt>
                      <dd>{rupees(preview.tax.cgst)}</dd>
                    </div>
                    <div>
                      <dt>SGST / UTGST</dt>
                      <dd>{rupees(preview.tax.state)}</dd>
                    </div>
                  </>
                )}
                <div className="invoice-entry-total">
                  <dt>Invoice total</dt>
                  <dd>{rupees(preview.totalPaise)}</dd>
                </div>
              </dl>
            ) : (
              <p className="muted">
                Enter the amount, GST rate, and supply type.
              </p>
            )}
          </section>
          {!entry && (
            <section className="panel invoice-posting-impact">
              <h2>Posting impact</h2>
              <ul>
                <li>Updates GST Ledger</li>
                <li>
                  {supplier ? "To pay" : "To receive"}{" "}
                  {preview ? rupees(previewBalance) : "—"}
                </li>
              </ul>
            </section>
          )}
        </aside>
        <div className="invoice-entry-actions">
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button disabled={pending || scanning}>
            <LoadingLabel
              pending={pending}
              label={
                draft ? "Saving invoice and attachment…" : "Saving invoice…"
              }
            >
              {entry ? "Save changes" : "Save & post invoice"}
            </LoadingLabel>
          </button>
        </div>
      </form>
      <dialog
        ref={contactDialog}
        className="workspace-dialog invoice-contact-dialog"
        aria-labelledby="invoice-contact-heading"
      >
        <div className="workspace-dialog-heading">
          <h2 id="invoice-contact-heading">Choose {partyLabel}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close contact picker"
            onClick={() => contactDialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        <input
          ref={contactSearchInput}
          type="search"
          aria-label={`Search saved ${partyLabel}s`}
          placeholder="Search by name or GSTIN"
          value={contactSearch}
          onChange={(event) => setContactSearch(event.target.value)}
        />
        {matchingContacts.length ? (
          <ul className="invoice-contact-options">
            {matchingContacts.map((contact) => (
              <li key={contact.id}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setReferenceName(contact.name);
                    setPartyId(contact.id);
                    contactDialog.current?.close();
                  }}
                >
                  <strong>{contact.name}</strong>
                  {contact.gstin && <small>{contact.gstin}</small>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" role="status">
            {contacts.size ? "No matches." : `No saved ${partyLabel}s.`}
          </p>
        )}
      </dialog>
    </>
  );
}

async function invoiceImageAsPdf(file: File) {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image conversion unavailable.");
    context.fillStyle = palette.white;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({
      orientation: canvas.width > canvas.height ? "landscape" : "portrait",
    });
    const fit = Math.min(190 / canvas.width, 190 / canvas.height);
    pdf.addImage(
      canvas.toDataURL("image/jpeg", 0.9),
      "JPEG",
      10,
      10,
      canvas.width * fit,
      canvas.height * fit,
    );
    return new File(
      [pdf.output("blob")],
      file.name.replace(/\.[^.]+$/, ".pdf"),
      { type: "application/pdf" },
    );
  } finally {
    image.close();
  }
}
