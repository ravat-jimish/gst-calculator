"use client";

import {
  permits,
  invoicePermission,
} from "@/features/business-team/permissions";
import { useLedger } from "@/app/ledger-context";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Pencil } from "lucide-react";
import { LedgerLink as Link } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { appPath } from "@/lib/app-path";
import { rupees } from "@/lib/gst";

const entryDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "UTC",
});

type LedgerEntry = {
  id: string;
  date: Date;
  invoice: string;
  type: "SALE" | "PURCHASE";
  invoiceRecordId?: string;
  referenceName: string | null;
  hasInvoicePdf: boolean;
  taxablePaise: bigint;
  gstPaise: bigint;
  totalPaise: bigint;
  rateBps: number;
  claimCredit: boolean;
};

export function EntryList({
  title,
  entries,
  period,
  reportsHref,
  className,
  editHref,
}: {
  title: string;
  entries: LedgerEntry[];
  period: string;
  reportsHref?: string;
  className?: string;
  editHref?: (entry: LedgerEntry) => string | undefined;
}) {
  const showToast = useToast();
  const ledger = useLedger();
  const access = ledger.workspaceSelection?.businessId
    ? ledger.access[ledger.workspaceSelection.businessId]
    : undefined;
  const can = (type: string, action: string) =>
    !access || permits(access, invoicePermission(type, action));
  return (
    <section className={className ? `panel ${className}` : "panel"}>
      <div className="section-heading">
        <h2>{title}</h2>
        {reportsHref && (
          <Link className="text-link" href={reportsHref}>
            View report
          </Link>
        )}
      </div>
      {entries.length === 0 ? (
        <div className="empty-state">
          <p>No entries for {period}.</p>
        </div>
      ) : (
        <ul className="entry-list">
          {entries.map((entry) => {
            const isSale = entry.type === "SALE";
            const Icon = isSale ? ArrowUpRight : ArrowDownLeft;
            const edit = can(entry.type, "edit")
              ? editHref?.(entry)
              : undefined;
            return (
              <li key={entry.id}>
                <details>
                  <summary>
                    <span
                      className={isSale ? "entry-icon" : "entry-icon green"}
                    >
                      <Icon aria-hidden />
                    </span>
                    <span className="entry-meta">
                      <strong>{entry.invoice}</strong>
                      {entry.referenceName && (
                        <span className="entry-reference">
                          {entry.referenceName}
                        </span>
                      )}
                      <small>
                        {isSale ? "Sale" : "Purchase"} ·{" "}
                        {entryDate.format(entry.date)}
                      </small>
                    </span>
                    <span className="entry-amount">
                      <strong>{rupees(entry.totalPaise)}</strong>
                      <small>GST {rupees(entry.gstPaise)}</small>
                    </span>
                    <ChevronDown className="entry-chevron" aria-hidden />
                  </summary>
                  <dl className="entry-details">
                    <div>
                      <dt>Taxable value</dt>
                      <dd>{rupees(entry.taxablePaise)}</dd>
                    </div>
                    <div>
                      <dt>GST rate</dt>
                      <dd>
                        {entry.invoiceRecordId === entry.id
                          ? "Per line item"
                          : `${entry.rateBps / 100}%`}
                      </dd>
                    </div>
                    {!isSale && (
                      <div>
                        <dt>ITC eligible</dt>
                        <dd>{entry.claimCredit ? "Yes" : "No"}</dd>
                      </div>
                    )}
                    {entry.hasInvoicePdf &&
                      can(entry.type, "attachment.download") && (
                        <div>
                          <dt>Attachment</dt>
                          <dd>
                            <a
                              className="text-link"
                              href={appPath(`/api/invoice-files/${entry.id}`)}
                              onClick={() =>
                                showToast("Invoice download requested.", "info")
                              }
                            >
                              Download PDF
                            </a>
                          </dd>
                        </div>
                      )}
                  </dl>
                </details>
                {edit && (
                  <Link
                    className="entry-edit-link home-link secondary"
                    href={edit}
                    aria-label={`Edit ${entry.invoice}`}
                  >
                    <Pencil aria-hidden /> Edit
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
