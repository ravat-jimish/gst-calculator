"use client";

import { ListFilter, Search, X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";

export function ListSearch({
  label,
  placeholder,
  value,
  onChange,
  className,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={["invoice-index-search", className].filter(Boolean).join(" ")}
    >
      <Search aria-hidden />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          className="icon-button list-search-clear"
          aria-label="Clear search"
          title="Clear search"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <X aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ListFilterToggle({
  id,
  open,
  label,
  onToggle,
  disabled,
}: {
  id: string;
  open: boolean;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon-button secondary list-filter-toggle"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={id}
      onClick={onToggle}
      disabled={disabled}
    >
      <ListFilter aria-hidden />
    </button>
  );
}

export function ListFilterPanel({
  id,
  open,
  label,
  children,
}: {
  id: string;
  open: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      className="panel list-filter-panel"
      hidden={!open}
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}

export function ListFilterSummary({
  label,
  children,
  onReset,
}: {
  label: string;
  children: ReactNode;
  onReset: () => void;
}) {
  return (
    <div className="list-filter-summary" role="group" aria-label={label}>
      {children}
      <button
        type="button"
        className="secondary list-filter-reset"
        onClick={onReset}
      >
        Reset filters
      </button>
    </div>
  );
}

export function listDateRangeLabel(from: string, to: string) {
  if (from && to)
    return `${invoiceDisplayDate(from)} – ${invoiceDisplayDate(to)}`;
  if (from) return `From ${invoiceDisplayDate(from)}`;
  return to ? `Through ${invoiceDisplayDate(to)}` : "All dates";
}

export function ListDateRange({
  label,
  from,
  to,
  onFrom,
  onTo,
}: {
  label: string;
  from: string;
  to: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return (
    <>
      <label>
        {label} from
        <input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(event) => onFrom(event.target.value)}
        />
      </label>
      <label>
        {label} to
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(event) => onTo(event.target.value)}
        />
      </label>
    </>
  );
}
