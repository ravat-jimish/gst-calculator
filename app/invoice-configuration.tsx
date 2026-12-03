"use client";

import { ArrowLeft, ChevronRight, FileOutput, Hash, LayoutTemplate, NotebookPen, Wallet } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { configuredInvoiceNumber, formatInvoiceAmount, invoiceAccent, invoiceCurrencies, invoiceTemplates, type InvoiceCurrency, type InvoicePreferences, type InvoiceTemplate } from "../lib/invoice-builder";
import { useToast } from "./toast";

const groups = {
  numbering: { title: "Invoice numbering", icon: Hash },
  currency: { title: "Currency & amounts", icon: Wallet },
  template: { title: "PDF template", icon: LayoutTemplate },
  notes: { title: "Invoice notes", icon: NotebookPen },
  delivery: { title: "PDF & delivery", icon: FileOutput },
} as const;
type Group = keyof typeof groups;

export function InvoiceConfiguration({ businessName, preferences, onSave }: {
  businessName: string; preferences: InvoicePreferences; onSave: (value: InvoicePreferences) => void;
}) {
  const [group, setGroup] = useState<Group>();
  const [values, setValues] = useState(preferences);
  const [preview, setPreview] = useState(false);
  const toast = useToast();

  function update<K extends keyof InvoicePreferences>(key: K, value: InvoicePreferences[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function select(next: Group) {
    setValues(preferences);
    setPreview(false);
    setGroup(next);
  }

  const summaries: Record<Group, string> = {
    numbering: preferences.autoIncrement ? "Next " + configuredInvoiceNumber(preferences, "SALE") : "Manual or random",
    currency: preferences.currency + " · " + formatInvoiceAmount(12345678n, preferences, false),
    template: invoiceTemplates[preferences.template].label,
    notes: preferences.notes ? "Default note set" : "No default note",
    delivery: (preferences.paper === "a4" ? "A4" : "Letter") + " · " + (preferences.delivery === "share" ? "Share PDF" : "Download PDF"),
  };

  if (!group) return <div className="invoice-config">
    <header className="builder-heading invoice-config-heading"><h1>Configure Invoice</h1><p>{businessName}</p></header>
    <nav className="panel invoice-config-nav" aria-label="Invoice configuration">
      <ul className="invoice-config-list">
        {(Object.keys(groups) as Group[]).map((key) => {
          const { title, icon: Icon } = groups[key];
          return <li key={key}><button type="button" className="security-row invoice-config-row" onClick={() => select(key)}>
            <span className="action-icon"><Icon aria-hidden /></span>
            <span className="invoice-config-label"><strong>{title}</strong><small title={summaries[key]}>{summaries[key]}</small></span>
            <ChevronRight aria-hidden className="invoice-config-chevron" />
          </button></li>;
        })}
      </ul>
    </nav>
  </div>;

  let controls: ReactNode;
  switch (group) {
    case "numbering":
      controls = <>
        <div className="invoice-config-number-fields">
          <label>Prefix<input value={values.prefix} maxLength={5} onChange={(e) => update("prefix", e.target.value)} /></label>
          <label>Suffix<input value={values.suffix} maxLength={5} onChange={(e) => update("suffix", e.target.value)} /></label>
          <label>Start at<input type="number" required min="1" max="999999" step="1" value={values.startsAt || ""} onChange={(e) => update("startsAt", e.target.valueAsNumber || 0)} /></label>
        </div>
        <div className="builder-row invoice-config-next">
          <p>Next number <strong>{configuredInvoiceNumber(values, "SALE")}</strong></p>
          <button type="button" className="secondary" onClick={() => update("nextNumber", values.startsAt)}>Reset to start</button>
        </div>
        <label className="checkbox"><input type="checkbox" role="switch" checked={values.autoIncrement} onChange={(e) => update("autoIncrement", e.target.checked)} />Auto-increment on save</label>
        <p className="muted note">Sequence resets on reload.</p>
      </>;
      break;
    case "currency":
      controls = <>
        <label>Default currency<select value={values.currency} onChange={(e) => update("currency", e.target.value as InvoiceCurrency)}>
          {Object.entries(invoiceCurrencies).map(([key, label]) => <option key={key} value={key}>{key} · {label}</option>)}
        </select></label>
        <label>Number format<select value={values.grouping} onChange={(e) => update("grouping", e.target.value === "indian" ? "indian" : "international")}>
          <option value="indian">Indian · 1,23,456.78</option><option value="international">International · 123,456.78</option>
        </select></label>
        <p className="muted note">Amounts are entered in the selected currency.</p>
      </>;
      break;
    case "template":
      controls = <>
        <label>Default PDF template<select value={values.template} onChange={(e) => update("template", e.target.value as InvoiceTemplate)}>
          {Object.entries(invoiceTemplates).filter(([key]) => key !== "custom" || values.customAccent || values.template === "custom")
            .map(([key, template]) => <option key={key} value={key}>{template.label}</option>)}
        </select></label>
        <div className="builder-party-actions">
          <button type="button" className="secondary" onClick={() => { setValues({ ...values, template: "custom", customAccent: values.customAccent ?? "#344664" }); setPreview(true); }}>Customize</button>
          <button type="button" className="secondary" onClick={() => setPreview(!preview)}>{preview ? "Hide preview" : "View template"}</button>
        </div>
        {values.template === "custom" && <label>Accent colour<select value={values.customAccent ?? "#344664"} onChange={(e) => update("customAccent", e.target.value)}>
          <option value="#344664">Slate</option><option value="#234eb5">Blue</option><option value="#146959">Green</option><option value="#713952">Plum</option>
        </select></label>}
        {preview && <div className={`panel invoice-preview invoice-config-preview template-${values.template}`} style={{ "--invoice-accent": invoiceAccent(values.template, values) } as CSSProperties}>
          <header className="invoice-preview-header"><strong>{businessName}</strong><div className="invoice-preview-meta"><h2>Tax invoice</h2></div></header>
          <div className="builder-row"><span>Example item</span><strong>{formatInvoiceAmount(118000n, values)}</strong></div>
        </div>}
      </>;
      break;
    case "notes":
      controls = <label>Default note<textarea rows={3} maxLength={500} value={values.notes} onChange={(e) => update("notes", e.target.value)} /></label>;
      break;
    case "delivery":
      controls = <>
        <label>PDF paper size<select value={values.paper} onChange={(e) => update("paper", e.target.value === "letter" ? "letter" : "a4")}>
          <option value="a4">A4 PDF</option><option value="letter">Letter PDF</option>
        </select></label>
        <label>Delivery method<select value={values.delivery} onChange={(e) => update("delivery", e.target.value === "share" ? "share" : "download")}>
          <option value="download">Download PDF</option><option value="share">Share PDF from this device</option>
        </select></label>
      </>;
  }

  return <div className="invoice-config">
    <header className="builder-heading invoice-config-heading"><h1>{groups[group].title}</h1>
      <button type="button" className="secondary button-with-icon" onClick={() => setGroup(undefined)}><ArrowLeft aria-hidden /> Back</button>
    </header>
    <form className="panel stack invoice-config-form" onSubmit={(event) => {
      event.preventDefault();
      if (group === "numbering" && (!/^[A-Za-z0-9/\-]{0,5}$/.test(values.prefix) || !/^[A-Za-z0-9/\-]{0,5}$/.test(values.suffix))) {
        toast("Use letters, numbers, slashes, or hyphens in the prefix and suffix.", "error");
        return;
      }
      const nextNumber = group === "numbering" && values.nextNumber === preferences.startsAt && !preferences.autoIncrement
        ? values.startsAt : values.nextNumber;
      onSave({ ...values, nextNumber });
      toast("Invoice settings saved for this tab.");
      setGroup(undefined);
    }}>
      {controls}
      <div className="builder-footer"><button type="submit">Save settings</button></div>
    </form>
  </div>;
}
