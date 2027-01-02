"use client";

import { invoiceBankFields } from "../domain/invoice-footer";
import { palette } from "@/lib/palette";

import {
  ArrowLeft,
  ChevronRight,
  FileOutput,
  Hash,
  LayoutTemplate,
  NotebookPen,
  Wallet,
} from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import {
  configuredInvoiceNumber,
  formatInvoiceAmount,
  invoiceAccent,
  invoiceCurrencies,
  invoiceTemplates,
  type InvoiceCurrency,
  type InvoiceNumbering,
  type InvoicePreferences,
  type InvoiceTemplate,
} from "@/features/invoices/domain/invoice";
import { useBusinessLedger, useLedger } from "@/app/ledger-context";
import { accountLabel } from "@/features/payments/accounts/model";
import { permits } from "@/features/business-team/permissions";
import { saveInvoicePreferences } from "./invoice-preference-actions";
import { useToast } from "@/app/toast";

const groups = {
  numbering: { title: "Invoice numbering", icon: Hash },
  currency: { title: "Currency & amounts", icon: Wallet },
  template: { title: "PDF template", icon: LayoutTemplate },
  bank: { title: "Payment details", icon: Wallet },
  signature: { title: "Sales invoice signature", icon: NotebookPen },
  notes: { title: "Invoice notes", icon: NotebookPen },
  delivery: { title: "PDF & delivery", icon: FileOutput },
} as const;
type Group = keyof typeof groups;

export function InvoiceConfiguration({
  businessId,
  businessName,
  preferences,
  onSave,
}: {
  businessId: string;
  businessName: string;
  preferences: InvoicePreferences;
  onSave: (value: InvoicePreferences) => void;
}) {
  const [group, setGroup] = useState<Group>();
  const selectedGroup = group ?? "numbering";
  const [values, setValues] = useState(preferences);
  const [numberingKey, setNumberingKey] = useState<
    "salesNumbering" | "purchaseNumbering"
  >("salesNumbering");
  const [numberingResets, setNumberingResets] = useState({
    salesNumbering: false,
    purchaseNumbering: false,
  });
  const ledger = useLedger();
  const access = ledger.access[businessId];
  const accountsStatus = useBusinessLedger(
    group === "bank" ? businessId : undefined,
  );
  const can = (permission: string) => permits(access, permission);
  const accounts = (ledger.paymentAccounts.get(businessId) ?? []).filter(
    (account) =>
      !account.archived &&
      account.currency === preferences.currency &&
      (account.kind !== "UPI" || can("payments.accounts.qr.print")),
  );
  const selectedAccount = accounts.find(
    (account) => account.id === values.defaultPaymentAccountId,
  );
  const defaultAccount = accounts.find(
    (account) => account.id === preferences.defaultPaymentAccountId,
  );
  const canSave = can(
    "invoice.settings." +
      (selectedGroup === "numbering"
        ? numberingKey === "salesNumbering"
          ? "sales_numbering"
          : "purchase_numbering"
        : selectedGroup) +
      ".edit",
  );
  const resetNumbering = numberingResets[numberingKey];
  const numberingType = numberingKey === "salesNumbering" ? "SALE" : "PURCHASE";
  const numbering = values[numberingKey];
  const nextNumber =
    resetNumbering ||
    numbering.nextNumber === preferences[numberingKey].startsAt
      ? numbering.startsAt
      : numbering.nextNumber;
  const [saving, setSaving] = useState(false);
  const [readingSignature, setReadingSignature] = useState(false);
  const [preview, setPreview] = useState(false);
  const toast = useToast();

  function update<K extends keyof InvoicePreferences>(
    key: K,
    value: InvoicePreferences[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function updateNumbering<K extends keyof InvoiceNumbering>(
    key: K,
    value: InvoiceNumbering[K],
  ) {
    setValues((current) => ({
      ...current,
      [numberingKey]: { ...current[numberingKey], [key]: value },
    }));
  }

  function select(next: Group) {
    if (group === next) return;
    setValues(preferences);
    setPreview(false);
    setNumberingResets({ salesNumbering: false, purchaseNumbering: false });
    setGroup(next);
  }

  const summaries: Record<Group, string> = {
    numbering: "Sales and purchase sequences",
    currency:
      preferences.currency +
      " · " +
      formatInvoiceAmount(12345678n, preferences, false),
    template: invoiceTemplates[preferences.template].label,
    bank:
      defaultAccount?.name ??
      (preferences.defaultPaymentAccountId
        ? "Default payment account"
        : preferences.bankDetails?.bank || "Cash · Invoice payment details"),
    signature: preferences.signatureImage
      ? "Signature configured"
      : "No signature configured",
    notes: preferences.notes ? "Default note set" : "No default note",
    delivery:
      (preferences.paper === "a4" ? "A4" : "Letter") +
      " · " +
      (preferences.delivery === "share" ? "Share PDF" : "Download PDF"),
  };

  let controls: ReactNode;
  switch (selectedGroup) {
    case "numbering":
      controls = (
        <>
          <div
            className="invoice-config-number-tabs"
            role="group"
            aria-label="Invoice numbering type"
          >
            <button
              type="button"
              className="secondary"
              aria-pressed={numberingKey === "salesNumbering"}
              onClick={() => setNumberingKey("salesNumbering")}
            >
              Sales invoices
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={numberingKey === "purchaseNumbering"}
              onClick={() => setNumberingKey("purchaseNumbering")}
            >
              Purchase invoices
            </button>
          </div>
          <div className="invoice-config-number-fields">
            <label>
              Prefix
              <input
                value={numbering.prefix}
                onChange={(e) => updateNumbering("prefix", e.target.value)}
              />
            </label>
            <label>
              Suffix
              <input
                value={numbering.suffix}
                onChange={(e) => updateNumbering("suffix", e.target.value)}
              />
            </label>
            <label>
              Start at
              <input
                type="number"
                required
                min="1"
                max="999999"
                step="1"
                value={numbering.startsAt || ""}
                onChange={(e) =>
                  updateNumbering("startsAt", e.target.valueAsNumber || 0)
                }
              />
            </label>
          </div>
          <div className="invoice-config-next">
            <p>
              <span>Next invoice number</span>
              <strong>
                {configuredInvoiceNumber(numbering, numberingType, nextNumber)}
              </strong>
            </p>
            <button
              type="button"
              className="secondary"
              disabled={!can("invoice.settings.numbering.reset")}
              onClick={() =>
                setNumberingResets((current) => ({
                  ...current,
                  [numberingKey]: true,
                }))
              }
            >
              Reset to start
            </button>
          </div>
          {resetNumbering && (
            <p className="note muted" role="status">
              Save numbering to apply the reset.
            </p>
          )}
          <label className="checkbox invoice-config-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={numbering.autoIncrement}
              onChange={(e) =>
                updateNumbering("autoIncrement", e.target.checked)
              }
            />
            Auto-increment on save
          </label>
          <p className="muted note">
            This sequence applies to new{" "}
            {numberingType === "SALE" ? "sales" : "purchase"} invoices created
            for this business.
          </p>
        </>
      );
      break;
    case "currency":
      controls = (
        <>
          <label>
            Default currency
            <select
              value={values.currency}
              onChange={(e) =>
                update("currency", e.target.value as InvoiceCurrency)
              }
            >
              {Object.entries(invoiceCurrencies).map(([key, label]) => (
                <option key={key} value={key}>
                  {key} · {label}
                </option>
              ))}
            </select>
          </label>
          {preferences.defaultPaymentAccountId &&
            values.currency !== preferences.currency && (
              <p className="note">
                Changing currency resets the default payment account to Cash.
                Choose an account for the new currency in Payment details.
              </p>
            )}
          <label>
            Number format
            <select
              value={values.grouping}
              onChange={(e) =>
                update(
                  "grouping",
                  e.target.value === "indian" ? "indian" : "international",
                )
              }
            >
              <option value="indian">Indian · 1,23,456.78</option>
              <option value="international">International · 123,456.78</option>
            </select>
          </label>
          <div className="invoice-config-next invoice-config-example">
            <p>
              <span>Amount preview</span>
              <strong>{formatInvoiceAmount(12345678n, values)}</strong>
            </p>
          </div>
        </>
      );
      break;
    case "template":
      controls = (
        <>
          <label>
            Default PDF template
            <select
              value={values.template}
              onChange={(e) =>
                update("template", e.target.value as InvoiceTemplate)
              }
            >
              {Object.entries(invoiceTemplates)
                .filter(
                  ([key]) =>
                    key !== "custom" ||
                    values.customAccent ||
                    values.template === "custom",
                )
                .map(([key, template]) => (
                  <option key={key} value={key}>
                    {template.label}
                  </option>
                ))}
            </select>
          </label>
          <div className="builder-party-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setValues({
                  ...values,
                  template: "custom",
                  customAccent: values.customAccent ?? palette.forest,
                });
                setPreview(true);
              }}
            >
              Customize
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setPreview(!preview)}
            >
              {preview ? "Hide preview" : "View template"}
            </button>
          </div>
          {values.template === "custom" && (
            <label>
              Accent colour
              <select
                value={values.customAccent ?? palette.forest}
                onChange={(e) => update("customAccent", e.target.value)}
              >
                {values.customAccent &&
                  ![
                    palette.forest,
                    palette.jade,
                    palette.success,
                    palette.plum,
                  ].some((accent) => accent === values.customAccent) && (
                    <option value={values.customAccent}>Saved accent</option>
                  )}
                <option value={palette.forest}>Forest</option>
                <option value={palette.jade}>Jade</option>
                <option value={palette.success}>Green</option>
                <option value={palette.plum}>Plum</option>
              </select>
            </label>
          )}
          {preview && (
            <div
              className={`panel invoice-preview invoice-config-preview template-${values.template}`}
              style={
                {
                  "--invoice-accent": invoiceAccent(values.template, values),
                } as CSSProperties
              }
            >
              <header className="invoice-preview-header">
                <strong>{businessName}</strong>
                <div className="invoice-preview-meta">
                  <h2>Tax invoice</h2>
                </div>
              </header>
              <div className="builder-row">
                <span>Example item</span>
                <strong>{formatInvoiceAmount(118000n, values)}</strong>
              </div>
            </div>
          )}
        </>
      );
      break;
    case "notes":
      controls = (
        <label>
          Default note
          <textarea
            rows={3}
            maxLength={500}
            value={values.notes}
            onChange={(e) => update("notes", e.target.value)}
          />
        </label>
      );
      break;
    case "bank":
      controls = (
        <>
          <label>
            Default account for sales invoices
            <select
              value={values.defaultPaymentAccountId ?? ""}
              disabled={
                !canSave ||
                !can("payments.accounts.view") ||
                accountsStatus.status !== "ready"
              }
              onChange={(event) =>
                update(
                  "defaultPaymentAccountId",
                  event.target.value || undefined,
                )
              }
            >
              <option value="">Cash · Configure Invoice details</option>
              {values.defaultPaymentAccountId && !selectedAccount && (
                <option value={values.defaultPaymentAccountId}>
                  Previously selected account
                </option>
              )}
              {accounts
                .filter(
                  (account) =>
                    account.kind !== "CASH" ||
                    account.name.toLowerCase() !== "cash" ||
                    account.id === values.defaultPaymentAccountId,
                )
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {accountLabel(account)}
                  </option>
                ))}
            </select>
          </label>
          <p className="note">
            {!can("payments.accounts.view")
              ? "Viewing payment accounts requires account access."
              : accountsStatus.status === "loading"
                ? "Loading accounts…"
                : accountsStatus.status !== "ready"
                  ? "Could not load accounts. Refresh to try again."
                  : values.defaultPaymentAccountId && !selectedAccount
                    ? "Choose an available account or Cash."
                    : "New sales invoices use this account. You can change it in the invoice preview."}
          </p>
          <h4>Payment details for Cash</h4>
          {Object.entries(invoiceBankFields).map(([key, label]) => {
            const field = key as keyof typeof invoiceBankFields;
            return (
              <label key={key}>
                {label}
                <input
                  maxLength={100}
                  value={values.bankDetails?.[field] ?? ""}
                  onChange={(event) =>
                    update("bankDetails", {
                      ...values.bankDetails,
                      [field]: event.target.value,
                    })
                  }
                />
              </label>
            );
          })}
        </>
      );
      break;
    case "signature":
      controls = (
        <>
          <label>
            Upload signature image
            <input
              type="file"
              accept="image/png,image/jpeg"
              disabled={readingSignature || saving}
              onChange={async (event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (!file) return;
                setReadingSignature(true);
                try {
                  if (
                    file.size > 5_000_000 ||
                    !["image/png", "image/jpeg"].includes(file.type)
                  )
                    throw new Error();
                  const image = await createImageBitmap(file);
                  try {
                    const canvas = document.createElement("canvas");
                    const scale = Math.min(
                      1,
                      480 / image.width,
                      160 / image.height,
                    );
                    canvas.width = Math.max(1, Math.round(image.width * scale));
                    canvas.height = Math.max(
                      1,
                      Math.round(image.height * scale),
                    );
                    const context = canvas.getContext("2d");
                    if (!context) throw new Error();
                    context.drawImage(image, 0, 0, canvas.width, canvas.height);
                    const signature = canvas.toDataURL("image/png");
                    if (signature.length > 180_000) throw new Error();
                    update("signatureImage", signature);
                  } finally {
                    image.close();
                  }
                } catch {
                  toast(
                    "Choose a clear PNG or JPEG signature image under 5 MB.",
                    "error",
                  );
                } finally {
                  setReadingSignature(false);
                }
              }}
            />
          </label>
          <p>
            Applies automatically to sales invoices issued from the invoice
            builder for this business.
          </p>
          {values.signatureImage && (
            <>
              {/* Uploaded signature images are stored as bounded PNG data URLs. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="invoice-signature-image"
                src={values.signatureImage}
                alt="Signature preview"
              />
              <button
                type="button"
                className="secondary"
                disabled={readingSignature || saving}
                onClick={() => update("signatureImage", undefined)}
              >
                Remove signature
              </button>
            </>
          )}
        </>
      );
      break;
    case "delivery":
      controls = (
        <>
          <label>
            PDF paper size
            <select
              value={values.paper}
              onChange={(e) =>
                update("paper", e.target.value === "letter" ? "letter" : "a4")
              }
            >
              <option value="a4">A4 PDF</option>
              <option value="letter">Letter PDF</option>
            </select>
          </label>
          <label>
            Delivery method
            <select
              value={values.delivery}
              onChange={(e) =>
                update(
                  "delivery",
                  e.target.value === "share" ? "share" : "download",
                )
              }
            >
              <option value="download">Download PDF</option>
              <option value="share">Share PDF from this device</option>
            </select>
          </label>
        </>
      );
  }

  return (
    <section
      className="panel settings-panel invoice-config"
      aria-labelledby="invoice-config-title"
      data-section-open={Boolean(group)}
    >
      <h2 id="invoice-config-title">Configure Invoice</h2>
      <p className="muted invoice-config-business">{businessName}</p>
      <div className="invoice-config-layout">
        <nav
          className="settings-option-list invoice-config-nav"
          aria-label="Invoice configuration"
        >
          <ul className="registration-list">
            {(Object.keys(groups) as Group[]).map((key) => {
              const { title, icon: Icon } = groups[key];
              return (
                <li key={key}>
                  <button
                    type="button"
                    className="settings-option invoice-config-row"
                    aria-controls="invoice-config-detail"
                    disabled={saving || readingSignature}
                    aria-current={key === selectedGroup ? "true" : undefined}
                    onClick={() => select(key)}
                  >
                    <span className="settings-row-icon">
                      <Icon aria-hidden />
                    </span>
                    <span>
                      <strong>{title}</strong>
                      <small>{summaries[key]}</small>
                    </span>
                    <ChevronRight
                      aria-hidden
                      className="settings-option-arrow"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <form
          id="invoice-config-detail"
          aria-labelledby="invoice-config-section-title"
          className="stack invoice-config-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (saving || !canSave) return;
            setSaving(true);
            try {
              const saveGroup =
                selectedGroup === "numbering" ? numberingKey : selectedGroup;
              const result = await saveInvoicePreferences(
                businessId,
                saveGroup,
                values,
                resetNumbering,
              );
              if (typeof result === "string") return toast(result, "error");
              onSave(result);
              const otherNumbering =
                numberingKey === "salesNumbering"
                  ? "purchaseNumbering"
                  : "salesNumbering";
              setValues(
                selectedGroup === "numbering" &&
                  values[otherNumbering] !== preferences[otherNumbering]
                  ? { ...result, [otherNumbering]: values[otherNumbering] }
                  : result,
              );
              setNumberingResets((current) => ({
                ...current,
                [numberingKey]: false,
              }));
              toast("Invoice settings saved.");
              if (
                selectedGroup !== "numbering" &&
                !window.matchMedia("(min-width: 72rem)").matches
              )
                setGroup(undefined);
            } catch {
              toast("Could not save invoice settings. Try again.", "error");
            } finally {
              setSaving(false);
            }
          }}
        >
          <button
            type="button"
            className="text-button text-link settings-back invoice-config-back"
            disabled={saving || readingSignature}
            onClick={() => setGroup(undefined)}
          >
            <ArrowLeft aria-hidden /> Back
          </button>
          <h3 id="invoice-config-section-title">
            {groups[selectedGroup].title}
          </h3>
          <fieldset
            className="invoice-config-controls"
            disabled={saving || readingSignature}
          >
            {controls}
          </fieldset>
          <div className="invoice-config-actions">
            <button
              type="submit"
              disabled={saving || readingSignature || !canSave}
            >
              {saving
                ? "Saving…"
                : selectedGroup === "numbering"
                  ? numberingType === "SALE"
                    ? "Save sales numbering"
                    : "Save purchase numbering"
                  : "Save settings"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
