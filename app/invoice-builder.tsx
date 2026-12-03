"use client";

import { ArrowLeft, ArrowRight, Building2, CalendarDays, Dice5, Download, Eye, FileText, Package, Pencil, Plus, Trash2, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { businessDetailsUrl, type BusinessDetails } from "../lib/business";
import { calculateInvoice, configuredInvoiceNumber, formatInvoiceAmount, invoiceAccent, invoiceDefaults, invoiceDecimal, invoiceDisplayDate, invoiceParties, invoiceQuantity, invoiceSupplyRegions, invoiceTemplates, invoiceTotalRows, invoiceUnits, type InvoiceDraft, type InvoiceFormat, type InvoicePreferences, type InvoiceLine, type InvoiceParty, type InvoiceTemplate } from "../lib/invoice-builder";
import { todayInIndia } from "../lib/period";
import { viewUrl, type InvoiceSection } from "../lib/views";
import { LedgerLink } from "./ledger-context";
import { LoadingLabel } from "./loading-indicator";
import { InvoiceConfiguration } from "./invoice-configuration";
import { useToast } from "./toast";

const steps = ["Details", "Parties", "Items", "Preview"];
const emptyParty = { name: "", gstin: "", address: "" };
const gstinPattern = "[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]";
const newLine = (id: number): InvoiceLine => ({ id, description: "", hsn: "", quantity: "1", unit: "NOS", price: "", rate: "18" });

export type InvoiceRecord = {
  id: string;
  businessId: string;
  draft: InvoiceDraft;
  template: InvoiceTemplate;
  status: "draft" | "saved";
};

type InvoiceWorkspaceProps = {
  businesses: BusinessDetails[];
  activeBusinessId?: string;
  records: InvoiceRecord[];
  onSave: (record: InvoiceRecord) => void;
  section?: InvoiceSection;
  preferences: Record<string, InvoicePreferences>;
  onPreferencesChange: (businessId: string, value: InvoicePreferences) => void;
};

export function InvoiceBuilder({ businesses, activeBusinessId, records, onSave, section, preferences, onPreferencesChange }: InvoiceWorkspaceProps) {
  const [draftsOnly, setDraftsOnly] = useState(false);
  const [listBusinessId, setListBusinessId] = useState(activeBusinessId);
  const [active, setActive] = useState<"new" | InvoiceRecord>();
  const toast = useToast();
  const visible = records.filter((record) => record.businessId === listBusinessId && (!draftsOnly || record.status === "draft"));
  const back = () => { setActive(undefined); window.scrollTo(0, 0); };
  const open = (record: "new" | InvoiceRecord) => { setActive(record); window.scrollTo(0, 0); };

  if (section === "configure") {
    const business = businesses.find(({ id }) => id === activeBusinessId);
    return business ? <InvoiceConfiguration businessName={business.name} preferences={preferences[business.id] ?? invoiceDefaults}
      onSave={(values) => onPreferencesChange(business.id, values)} /> : <>
      <header className="builder-heading"><h1>Configure Invoice</h1></header>
      <p className="panel muted">Add a business before configuring invoices.</p>
    </>;
  }

  if (section === "customers") {
    const customers = new Map<string, InvoiceParty>();
    for (const { businessId, draft } of records) {
      const customer = draft.client;
      if (businessId !== activeBusinessId || draft.type !== "SALE" || !customer.name) continue;
      const key = customer.gstin || JSON.stringify([customer.name.toLowerCase(), customer.address.toLowerCase()]);
      if (!customers.has(key)) customers.set(key, customer);
    }
    return <>
      <header className="builder-heading"><h1>Customers</h1></header>
      {customers.size ? <ul className="invoice-records">
        {[...customers].map(([key, customer]) => <li className="panel stack" key={key}>
          <div className="builder-party-heading">
            <span className="workspace-header-icon"><UserRound aria-hidden /></span><h2>{customer.name}</h2>
          </div>
          <dl className="builder-business-details">
            <div><dt>GSTIN</dt><dd>{customer.gstin || "Not provided"}</dd></div>
            <div><dt>Address</dt><dd className="invoice-address">{customer.address}</dd></div>
          </dl>
        </li>)}
      </ul> : <p className="panel muted">Customers from this business’s sales invoices will appear here.</p>}
    </>;
  }

  if (active === "new" || active?.status === "draft") return <InvoiceEditor
    businesses={businesses} activeBusinessId={listBusinessId} preferences={preferences} records={records}
    onPreferencesChange={onPreferencesChange} initial={active === "new" ? undefined : active}
    onBack={back} onSave={(record) => {
      onSave(record);
      setListBusinessId(record.businessId);
      setDraftsOnly(record.status === "draft");
      toast(record.status === "draft" ? "Invoice draft saved." : "Invoice saved.");
      back();
    }} />;

  if (active?.status === "saved") return <>
    <header className="builder-heading">
      <h1>{active.draft.number}</h1>
      <button className="secondary button-with-icon" onClick={back}><ArrowLeft aria-hidden /> Invoices</button>
    </header>
    <InvoicePreview draft={active.draft} totals={calculateInvoice(active.draft)} template={active.template} />
    <div className="builder-footer"><DownloadInvoice draft={active.draft} template={active.template} /></div>
  </>;

  return <>
    <header className="builder-heading invoices-heading">
      <h1>Invoices</h1>
      <div className="invoice-list-actions">
        <button type="button" className="secondary invoice-drafts-filter" aria-pressed={draftsOnly}
          onClick={() => setDraftsOnly(!draftsOnly)}>Drafts</button>
        <button type="button" className="button-with-icon" disabled={!listBusinessId} onClick={() => open("new")}>
          <Plus aria-hidden /> Create
        </button>
      </div>
    </header>
    {businesses.length > 1 && <label className="invoice-list-business">
      <span className="visually-hidden">Invoice business</span>
      <select value={listBusinessId} onChange={(event) => setListBusinessId(event.target.value)}>
        {businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
      </select>
    </label>}
    {!listBusinessId ? <section className="panel stack">
      <p>Add a business registration to create an invoice.</p>
      <LedgerLink className="text-link" href={viewUrl("settings", "", "", "business")}>Add a business</LedgerLink>
    </section> : visible.length ? <ul className="invoice-records">
      {visible.map((record) => <li key={record.id} className="panel invoice-record">
        <span className="workspace-header-icon"><FileText aria-hidden /></span>
        <div className="invoice-record-details">
          <h2>{record.draft.number || "Untitled invoice"}</h2>
          <p>{record.status === "draft" && <span className="invoice-draft-badge">Draft</span>}
            <span>{record.draft.client.name || (record.draft.type === "SALE" ? "No customer added" : "No supplier added")}</span>
          </p>
        </div>
        <div className="invoice-record-actions">
          <strong>{formatInvoiceAmount(calculateInvoice(record.draft).total, record.draft.format)}</strong>
          <button type="button" className="icon-button" aria-label={`${record.status === "draft" ? "Edit" : "View"} ${record.draft.number || "invoice"}`}
            onClick={() => open(record)}>{record.status === "draft" ? <Pencil aria-hidden /> : <Eye aria-hidden />}</button>
        </div>
      </li>)}
    </ul> : <p className="panel muted">{draftsOnly ? "No invoice drafts for this business." : "No invoices for this business yet."}</p>}
    {visible.length > 0 && <p className="invoice-session-note muted">Invoices and drafts in this list are cleared when you reload this tab.</p>}
  </>;
}

function DownloadInvoice({ draft, template }: { draft: InvoiceDraft; template: InvoiceTemplate }) {
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();
  async function download() {
    setDownloading(true);
    try {
      const { buildInvoicePdf } = await import("../lib/invoice-pdf");
      const filename = draft.number.replace(/[^A-Za-z0-9_-]+/g, "-");
      const pdf = buildInvoicePdf(draft, template);
      const name = `${draft.type.toLowerCase()}-${filename}.pdf`;
      if (draft.format?.delivery === "share") {
        const files = [new File([pdf.output("blob")], name, { type: "application/pdf" })];
        if (navigator.canShare?.({ files })) {
          try { await navigator.share({ files, title: draft.number }); return; }
          catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
        }
        toast("Sharing was unavailable. The PDF was downloaded instead.", "info");
      } else toast("Invoice PDF prepared.");
      pdf.save(name);
    } catch {
      toast("Could not create the invoice PDF. Try again.", "error");
    } finally {
      setDownloading(false);
    }
  }

  return <button type="button" className="button-with-icon" onClick={() => void download()} disabled={downloading}>
    {!downloading && <Download aria-hidden />}<LoadingLabel pending={downloading} label="Preparing PDF…">{draft.format?.delivery === "share" ? "Share PDF" : "Download PDF"}</LoadingLabel>
  </button>;
}

function InvoiceEditor({ businesses, activeBusinessId, initial, preferences, records, onPreferencesChange, onBack, onSave }: {
  businesses: BusinessDetails[]; activeBusinessId?: string; initial?: InvoiceRecord; preferences: Record<string, InvoicePreferences>; records: InvoiceRecord[];
  onPreferencesChange: (businessId: string, value: InvoicePreferences) => void;
  onBack: () => void; onSave: (record: InvoiceRecord) => void;
}) {
  const dateId = useId();
  const numberId = useId();
  const dateInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [editingParty, setEditingParty] = useState(false);
  const [item, setItem] = useState<InvoiceLine | null>(null);
  const [templateChoice, setTemplate] = useState<InvoiceTemplate | undefined>(initial?.template);
  const [businessId, setBusinessId] = useState(initial?.businessId ?? activeBusinessId);
  const [details, setDraft] = useState<Omit<InvoiceDraft, "business">>(() => initial?.draft ?? ({
    type: "SALE", number: "", date: todayInIndia(), interstate: false, placeOfSupply: "", reverseCharge: false,
    client: emptyParty, lines: [],
  }));
  const toast = useToast();
  const business = businesses.find((item) => item.id === businessId) ?? businesses[0];
  const defaults = (business && preferences[business.id]) ?? invoiceDefaults;
  const template = templateChoice ?? defaults.template;
  const usedNumbers = new Set(records.filter((record) => record.businessId === business?.id && record.status === "saved")
    .map((record) => record.draft.number.toUpperCase()));
  let sequence = defaults.nextNumber;
  while (usedNumbers.has(configuredInvoiceNumber(defaults, details.type, sequence).toUpperCase())) sequence++;
  const suggestedNumber = configuredInvoiceNumber(defaults, details.type, sequence);
  const { currency, grouping, paper, delivery, customAccent } = defaults;
  const address = business?.address?.trim() ?? "";
  const draft: InvoiceDraft = {
    ...details,
    number: details.number || (defaults.autoIncrement ? suggestedNumber : ""),
    notes: details.notes ?? defaults.notes,
    format: details.format ?? { currency, grouping, paper, delivery, customAccent },
    business: business ? { name: business.name, gstin: business.gstin, address } : emptyParty,
  };
  const totals = calculateInvoice(draft);

  function update<K extends keyof typeof details>(key: K, value: (typeof details)[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function goTo(next: number) {
    setStep(next);
    window.scrollTo(0, 0);
  }

  function save(status: InvoiceRecord["status"]) {
    if (!business) return;
    if (status === "saved" && usedNumbers.has(draft.number.toUpperCase())) {
      toast("That invoice number is already in use for this business.", "error");
      goTo(0);
      return;
    }
    if (status === "saved" && defaults.autoIncrement && draft.number.toUpperCase() === suggestedNumber.toUpperCase()) {
      onPreferencesChange(business.id, { ...defaults, nextNumber: sequence + 1 });
    }
    onSave({ id: initial?.id ?? crypto.randomUUID(), businessId: business.id, draft, template, status });
  }

  function advance() {
    if (step === 0 && (!draft.placeOfSupply || !/^[A-Za-z0-9/\-]{1,16}$/.test(draft.number))) {
      toast("Enter a valid invoice number and place of supply.", "error");
      return;
    }
    if (step === 1 && !address) {
      toast("Add an address to the selected business in Settings before continuing.", "error");
      return;
    }
    if (step === 1 && (editingParty || !draft.client.name || !draft.client.address || (draft.type === "PURCHASE" && !draft.client.gstin))) {
      toast(draft.type === "SALE" ? "Save the customer details before continuing." : "Save the supplier details and GSTIN before continuing.", "error");
      return;
    }
    if (step === 2 && (item || !draft.lines.length)) {
      toast(item ? "Save or cancel the item you’re editing." : "Add at least one invoice item.", "info");
      return;
    }
    goTo(step + 1);
  }

  return <div className="invoice-editor">
    <header className="builder-heading invoices-heading">
      <h1>{initial ? "Edit invoice" : "Create invoice"}</h1>
      <button type="button" className="secondary button-with-icon" onClick={onBack}><ArrowLeft aria-hidden /> Invoices</button>
    </header>
    <ol className="invoice-steps" aria-label="Invoice progress">
      {steps.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined}
        className={index < step ? "invoice-step-complete" : undefined}>
        <span>{index + 1}</span><span>{label}</span>
      </li>)}
    </ol>
    {business && step < 3 && <form className="stack builder-form" onSubmit={(event) => {
      event.preventDefault();
      advance();
    }}>
      <div className="builder-footer invoice-step-actions">
        <button type="button" className="secondary button-with-icon" disabled={step === 0} onClick={() => goTo(step - 1)}>
          <ArrowLeft aria-hidden /> Previous
        </button>
        <button type="button" className="secondary" onClick={() => save("draft")}>Save draft</button>
        <button type="submit" className="button-with-icon">Next <ArrowRight aria-hidden /></button>
      </div>
      {step === 0 && <section className="panel stack" aria-label="Invoice information">
        <fieldset className="builder-type">
          <legend className="visually-hidden">Invoice type</legend>
          <div className="builder-type-options">
            {([["SALE", "Sales"], ["PURCHASE", "Purchase"]] as const).map(([type, label]) => (
              <label key={type}>
                <input className="visually-hidden" type="radio" name="invoice-type" value={type}
                  checked={draft.type === type} onChange={() => update("type", type)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="builder-fields">
          <div className="builder-inline-field">
            <label htmlFor={numberId}>Invoice number</label>
            <div className="builder-inline-control">
              <input id={numberId} required maxLength={16}
                value={draft.number} onChange={(event) => update("number", event.target.value)} />
              <button type="button" className="icon-button" aria-label="Generate invoice number" title="Generate invoice number"
                onClick={() => {
                  if (defaults.autoIncrement) { update("number", suggestedNumber); return; }
                  const prefix = defaults.prefix || (draft.type === "SALE" ? "S-" : "P-");
                  const random = crypto.randomUUID().slice(0, 6).toUpperCase();
                  update("number", prefix + random + defaults.suffix);
                }}><Dice5 aria-hidden /></button>
            </div>
          </div>
          <div className="builder-inline-field">
            <label htmlFor={dateId}>Invoice date</label>
            <div className="builder-inline-control">
              <input id={dateId} ref={dateInput} type="date" required value={draft.date}
                onChange={(event) => update("date", event.target.value)} />
              <button type="button" className="icon-button" aria-label="Open invoice date picker"
                onClick={() => {
                  const input = dateInput.current;
                  if (!input) return;
                  input.focus();
                  try { input.showPicker?.(); } catch { /* The native date field remains editable. */ }
                }}><CalendarDays aria-hidden /></button>
            </div>
          </div>
          <label>Supply type
            <select value={draft.interstate ? "inter" : "intra"} onChange={(event) => update("interstate", event.target.value === "inter")}>
              <option value="intra">Within state or UT</option><option value="inter">Interstate</option>
            </select>
          </label>
          <label>Place of supply
            <select required value={draft.placeOfSupply} onChange={(event) => update("placeOfSupply", event.target.value)}>
              <option value="" disabled>Select state or UT</option>
              {Object.entries(invoiceSupplyRegions).map(([group, regions]) => (
                <optgroup key={group} label={group}>
                  {regions.map((region) => <option key={region} value={region}>{region}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="checkbox builder-reverse-charge">
            <input type="checkbox" checked={draft.reverseCharge} onChange={(event) => update("reverseCharge", event.target.checked)} />
            Reverse charge
          </label>
        </div>
      </section>}
      {step === 1 && <div className="builder-parties">
        <section className="panel stack" aria-label="Your business">
          <div className="builder-business-picker">
            <span className="workspace-header-icon"><Building2 aria-hidden /></span>
            <select aria-label="Business registration" value={business.id} onChange={(event) => setBusinessId(event.target.value)}>
              {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <dl className="builder-business-details">
            <div><dt>GSTIN</dt><dd>{business.gstin}</dd></div>
            <div><dt>Address</dt><dd className="invoice-address">{address || "No address saved"}</dd></div>
          </dl>
          {!address && <LedgerLink className="text-link" href={businessDetailsUrl(business.id, business.id, todayInIndia().slice(0, 7), true)}>
            Add address in Settings
          </LedgerLink>}
        </section>
        <PartyForm title={draft.type === "SALE" ? "Customer" : "Supplier"} party={draft.client} supplier={draft.type === "PURCHASE"}
          editing={editingParty} onEdit={setEditingParty} onChange={(party) => update("client", party)} />
      </div>}
      {step === 2 && <section className="panel stack">
        <div className="builder-row">
          <h2>Invoice items</h2>
          <button type="button" className="secondary button-with-icon builder-item-add"
            onClick={() => setItem(newLine(Math.max(0, ...draft.lines.map(({ id }) => id)) + 1))}>
            <Plus aria-hidden /> Add
          </button>
        </div>
        {totals.lines.map((line, index) => <article key={line.id} className="builder-line builder-item-card">
          <div className="builder-item-summary">
            <span className="workspace-header-icon"><Package aria-hidden /></span>
            <div><h3>{line.description}</h3>{line.hsn && <small>HSN / SAC {line.hsn}</small>}</div>
            <div className="builder-item-total">
              <span>Total</span><strong>{formatInvoiceAmount(line.totalPaise, draft.format)}</strong><span>GST {line.rate}%</span>
            </div>
          </div>
          <div className="builder-item-summary-footer">
            <dl>
              <div><dt>Unit price</dt><dd>{formatInvoiceAmount(invoiceDecimal(line.price) ?? 0n, draft.format)}</dd></div>
              <div><dt>Qty</dt><dd>{line.quantity}</dd></div>
              <div><dt>Unit</dt><dd>{invoiceUnits.find(([code]) => code === line.unit)?.[1] ?? line.unit}</dd></div>
            </dl>
            <button type="button" className="icon-button builder-item-remove" aria-label={`Edit item ${index + 1}`}
              onClick={() => setItem(draft.lines[index])}><Pencil aria-hidden /></button>
          </div>
        </article>)}
        {item && <ItemEditor item={item} draft={draft} onChange={setItem} onCancel={() => setItem(null)}
          onSave={(saved) => {
            const exists = draft.lines.some(({ id }) => id === saved.id);
            update("lines", exists ? draft.lines.map((line) => line.id === saved.id ? saved : line) : [...draft.lines, saved]);
            setItem(null);
            toast(exists ? "Item updated." : "Item added.");
          }}
          onRemove={draft.lines.some(({ id }) => id === item.id) ? () => {
            update("lines", draft.lines.filter(({ id }) => id !== item.id));
            setItem(null);
            toast("Item removed.", "info");
          } : undefined} />}
        {draft.lines.length > 0 && <InvoiceTotals totals={totals} reverseCharge={draft.reverseCharge} format={draft.format} />}
      </section>}
    </form>}

    {business && step === 3 && <>
      <div className="builder-footer invoice-step-actions">
        <button type="button" className="secondary button-with-icon" onClick={() => goTo(2)}><ArrowLeft aria-hidden /> Previous</button>
        <button type="button" className="secondary" onClick={() => save("draft")}>Save draft</button>
        <button type="button" onClick={() => save("saved")}>Save invoice</button>
      </div>
      <details className="panel invoice-template-options">
        <summary>Template · {invoiceTemplates[template].label}</summary>
        <div className="builder-templates">
          {(Object.keys(invoiceTemplates) as InvoiceTemplate[]).filter((key) => key !== "custom" || draft.format?.customAccent || template === "custom").map((key) => {
            const option = invoiceTemplates[key];
            return <label key={key} className="builder-template" style={{ "--invoice-accent": invoiceAccent(key, draft.format) } as CSSProperties}>
              <span className={`builder-template-preview template-${key}`} aria-hidden><i /><i /><i /><i /></span>
              <span className="builder-template-label"><input type="radio" name="invoice-template" checked={template === key}
                onChange={() => setTemplate(key)} />{option.label}</span>
              <span className="muted">{option.description}</span>
            </label>;
          })}
        </div>
      </details>
      <label className="panel">Invoice note<textarea rows={2} maxLength={500} value={draft.notes} onChange={(event) => update("notes", event.target.value)} /></label>
      <InvoicePreview draft={draft} totals={totals} template={template} />
      <div className="builder-footer"><DownloadInvoice draft={draft} template={template} /></div>
    </>}
  </div>;
}

function ItemEditor({ item, draft, onChange, onCancel, onSave, onRemove }: {
  item: InvoiceLine; draft: InvoiceDraft; onChange: (item: InvoiceLine) => void;
  onCancel: () => void; onSave: (item: InvoiceLine) => void; onRemove?: () => void;
}) {
  const fields = useRef<HTMLFieldSetElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    fields.current?.querySelector("input")?.focus();
  }, []);
  const toast = useToast();
  const total = calculateInvoice({ ...draft, lines: [item] }).total;
  const index = draft.lines.findIndex(({ id }) => id === item.id);

  function save() {
    for (const field of fields.current?.querySelectorAll("input") ?? []) {
      if (!field.reportValidity()) return;
    }
    if (!item.description.trim() || !invoiceQuantity(item.quantity) || invoiceDecimal(item.price) === null || invoiceDecimal(item.rate) === null) {
      toast("Enter a description and use plain decimals for quantity, price, and GST.", "error");
      return;
    }
    dialog.current?.close();
    onSave({ ...item, description: item.description.trim() });
  }

  return <dialog ref={dialog} className="workspace-dialog builder-item-dialog" aria-labelledby={titleId} onClose={onCancel}>
    <div className="workspace-dialog-heading">
      <h2 id={titleId}>{index === -1 ? "Add item" : "Edit item"}</h2>
      <button type="button" className="icon-button" aria-label="Close item editor" onClick={() => dialog.current?.close()}>
        <X aria-hidden />
      </button>
    </div>
    <fieldset ref={fields} className="builder-line builder-item-editor" onKeyDown={(event) => {
      if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        save();
      }
    }}>
      <legend>Item {index === -1 ? draft.lines.length + 1 : index + 1}</legend>
      <label className="builder-item-wide">Description
        <input required maxLength={180} value={item.description} onChange={(event) => onChange({ ...item, description: event.target.value })} />
      </label>
      <label className="builder-item-wide">HSN / SAC
        <input inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} value={item.hsn} onChange={(event) => onChange({ ...item, hsn: event.target.value })} />
      </label>
      <div className="builder-item-pair">
        <label>Quantity
          <input type="number" required min=".001" max="999999999.999" step=".001" inputMode="decimal" value={item.quantity}
            onChange={(event) => onChange({ ...item, quantity: event.target.value })} />
        </label>
        <label>Unit
          <select value={item.unit} onChange={(event) => onChange({ ...item, unit: event.target.value })}>
            {invoiceUnits.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      </div>
      <div className="builder-item-pair">
        <label>Unit price before GST ({draft.format?.currency ?? "INR"})
          <input type="number" required min="0" max="999999999999.99" step=".01" inputMode="decimal" value={item.price}
            onChange={(event) => onChange({ ...item, price: event.target.value })} />
        </label>
        <label>GST rate (%)
          <input type="number" required min="0" max="100" step=".01" inputMode="decimal" value={item.rate}
            onChange={(event) => onChange({ ...item, rate: event.target.value })} />
        </label>
      </div>
      <p className="builder-item-live">Total <strong>{formatInvoiceAmount(total, draft.format)}</strong></p>
      <div className="builder-party-actions">
        <button type="button" onClick={save}>Save</button>
        <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Cancel</button>
        {onRemove && <button type="button" className="icon-button builder-item-remove" aria-label="Remove item" onClick={() => { dialog.current?.close(); onRemove(); }}><Trash2 aria-hidden /></button>}
      </div>
    </fieldset>
  </dialog>;
}

function PartyForm({ title, party, supplier, editing, onEdit, onChange }: {
  title: string; party: InvoiceParty; supplier: boolean; editing: boolean;
  onEdit: (editing: boolean) => void; onChange: (party: InvoiceParty) => void;
}) {
  const [values, setValues] = useState(party);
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
    setValues(party);
    onEdit(true);
  }

  function closeEdit() {
    onEdit(false);
    requestAnimationFrame(() => actionRef.current?.focus());
  }

  function save() {
    for (const field of fields.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea") ?? []) {
      if (!field.reportValidity()) return;
    }
    const name = values.name.trim();
    const address = values.address.trim();
    if (!name || !address) {
      setError("Enter a name and address.");
      return;
    }
    onChange({ name, address, gstin: values.gstin });
    dialog.current?.close();
    closeEdit();
    toast(title + " details saved.");
  }

  return <>
    {!party.name ? <button ref={actionRef} type="button" className="secondary builder-party-add" onClick={beginEdit}>
      Add {title.toLowerCase()} <Plus aria-hidden />
    </button> : <section className="panel stack" aria-label={title}>
      <div className="builder-party-heading">
        <span className="workspace-header-icon"><UserRound aria-hidden /></span>
        <h2>{party.name}</h2>
        <button ref={actionRef} type="button" className="icon-button" aria-label={`Edit ${title.toLowerCase()}`} onClick={beginEdit}>
          <Pencil aria-hidden />
        </button>
      </div>
      <dl className="builder-business-details">
        <div><dt>GSTIN</dt><dd>{party.gstin || "Not provided"}</dd></div>
        <div><dt>Address</dt><dd className="invoice-address">{party.address}</dd></div>
      </dl>
    </section>}
    {editing && <dialog ref={dialog} className="workspace-dialog builder-party-dialog" aria-labelledby={titleId} onClose={closeEdit}>
      <div className="workspace-dialog-heading">
        <h2 id={titleId}>{party.name ? "Edit" : "Add"} {title.toLowerCase()}</h2>
        <button type="button" className="icon-button" aria-label="Close details" onClick={() => dialog.current?.close()}><X aria-hidden /></button>
      </div>
      <div ref={fields} className="builder-party-fields" onChange={() => setError("")} onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        save();
      }}>
        <label>Name<input ref={nameRef} required maxLength={120} value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })} /></label>
        <label>GSTIN {supplier ? "" : "(optional)"}
          <input required={supplier} pattern={gstinPattern} maxLength={15} autoCapitalize="characters" spellCheck={false}
            value={values.gstin} onChange={(event) => setValues({ ...values, gstin: event.target.value.toUpperCase() })} />
        </label>
        <label>Address<textarea required rows={2} maxLength={360} value={values.address}
          onChange={(event) => setValues({ ...values, address: event.target.value })} /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="builder-party-actions">
        <button type="button" onClick={save}>Save</button>
        <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>}
  </>;
}

function InvoiceTotals({ totals, reverseCharge, format }: { totals: ReturnType<typeof calculateInvoice>; reverseCharge: boolean; format?: InvoiceFormat }) {
  const rows = invoiceTotalRows(totals, reverseCharge);
  return <dl className="builder-totals">{rows.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{formatInvoiceAmount(value, format)}</dd></div>)}</dl>;
}

function InvoicePreview({ draft, totals, template }: {
  draft: InvoiceDraft; totals: ReturnType<typeof calculateInvoice>; template: InvoiceTemplate;
}) {
  const { supplier, recipient } = invoiceParties(draft);
  return <article className={`panel invoice-preview template-${template}`} style={{ "--invoice-accent": invoiceAccent(template, draft.format) } as CSSProperties}>
    <header className="invoice-preview-header">
      <PreviewParty label="Supplier" party={supplier} />
      <div className="invoice-preview-meta">
        <h2>{draft.type === "SALE" ? "Tax invoice" : "Purchase invoice"}</h2>
        <p>Invoice no. {draft.number}</p><p>Issued {invoiceDisplayDate(draft.date)}</p>
      </div>
    </header>
    <div className="invoice-preview-parties">
      <PreviewParty label="Bill to" party={recipient} />
      <dl className="invoice-supply">
        <div><dt>Place of supply</dt><dd>{draft.placeOfSupply}</dd></div>
        <div><dt>Supply type</dt><dd>{draft.interstate ? "Interstate" : "Within state or UT"}</dd></div>
        <div><dt>Reverse charge</dt><dd>{draft.reverseCharge ? "Yes" : "No"}</dd></div>
      </dl>
    </div>
    <div className="invoice-table-scroll" role="region" tabIndex={0} aria-label="Invoice line items">
      <table className="builder-table">
        <thead><tr>{["Description", "HSN/SAC", "Qty / unit", "Unit price", "GST", "Taxable", "Total"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{totals.lines.map((line) => <tr key={line.id}>
          <td>{line.description}</td><td>{line.hsn || "–"}</td><td>{line.quantity} {line.unit}</td><td>{formatInvoiceAmount(invoiceDecimal(line.price) ?? 0n, draft.format)}</td>
          <td>{line.rate}%</td><td>{formatInvoiceAmount(line.taxablePaise, draft.format)}</td><td>{formatInvoiceAmount(line.totalPaise, draft.format)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <InvoiceTotals totals={totals} reverseCharge={draft.reverseCharge} format={draft.format} />
    {draft.notes?.trim() && <p className="invoice-address">{draft.notes.trim()}</p>}
  </article>;
}

function PreviewParty({ label, party }: { label: string; party: InvoiceParty }) {
  return <section className="invoice-preview-party">
    <h3>{label}</h3><p><strong>{party.name}</strong></p><p className="invoice-address">{party.address}</p>
    {party.gstin && <p>GSTIN {party.gstin}</p>}
  </section>;
}
