"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ReportGenerator } from "./report-generator";
import { filingFeatures } from "@/features/gst-ledger/filing/filing-documents";
import {
  permits,
  reportPermissions,
} from "@/features/business-team/permissions";
import { useLedger } from "@/app/ledger-context";
import { LedgerLink } from "@/app/ledger-context";
import {
  ArrowLeft,
  BookOpen,
  ChartNoAxesCombined,
  ClipboardList,
  FileText,
  ReceiptIndianRupee,
  Search,
  Wallet,
} from "lucide-react";

const reports = {
  customerLedger: "Customer general ledger",
  supplierLedger: "Supplier general ledger",
  balances: "Opening & closing balances",
  statement: "Statement of account",
  confirmation: "Balance confirmation",
  receivables: "Receivables",
  payables: "Payables",
  sales: "Sales vs purchases",
  cash: "Cash in vs cash out",
  accountLedger: "Account ledger",
  period: "GST period report",
  inventory: "Inventory and margins",
} as const;

export type ReportKey = keyof typeof reports;
const gstGeneratorReports = [
  { key: "gstOverview", title: "GST overview" },
  { key: "gstOutput", title: "Output GST register" },
  { key: "gstInput", title: "Input GST register" },
  { key: "gstParties", title: "Party-wise GST" },
  { key: "gstSettlement", title: "GST settlement estimate" },
  { key: "gstReview", title: "GST review queue" },
  { key: "gstPreparation", title: "GST return preparation summary" },
] as const;
export type GeneratorReportKey =
  ReportKey | (typeof gstGeneratorReports)[number]["key"];

const groups: { title: string; icon: typeof Wallet; reports: ReportKey[] }[] = [
  {
    title: "Money owed",
    icon: Wallet,
    reports: ["receivables", "payables", "balances"],
  },
  {
    title: "Sales & cash",
    icon: ChartNoAxesCombined,
    reports: ["sales", "cash", "accountLedger", "inventory"],
  },
  {
    title: "Party statements",
    icon: BookOpen,
    reports: ["customerLedger", "supplierLedger", "statement", "confirmation"],
  },
  { title: "GST", icon: ReceiptIndianRupee, reports: ["period"] },
];

const descriptions: Record<ReportKey, string> = {
  receivables: "Who owes you and what’s overdue",
  payables: "Bills due to suppliers",
  balances: "Balances before and after a period",
  sales: "Invoice values and GST by period",
  cash: "Invoice payments and standalone entries",
  accountLedger: "Credits, debits and running balances by account",
  inventory: "Item sales, costs and stock value",
  customerLedger: "Invoices, receipts and running balance",
  supplierLedger: "Bills, payments and running balance",
  statement: "Share one party’s recorded transactions",
  confirmation: "Ask a party to confirm its balance",
  period: "Taxable value and GST by period",
};

const gstLinks = [
  {
    name: "Output and input GST registers",
    area: "transactions",
    description: "Invoice tax by head",
  },
  {
    name: "Party-wise GST",
    area: "parties",
    description: "Tax by customer or supplier",
  },
  {
    name: "GST settlement estimate",
    area: "settlement",
    description: "Opening credit, ITC used and payable",
  },
  {
    name: "GST reconciliation and review",
    area: "reconcile",
    description: "Invoices with issues to check",
  },
];

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function currentReport(): ReportKey | "generator" | null {
  if (window.location.hash === "#report-generator") return "generator";
  const key = window.location.hash.slice("#report-".length);
  return window.location.hash.startsWith("#report-") &&
    Object.hasOwn(reports, key)
    ? (key as ReportKey)
    : null;
}

export function ReportIndex({
  render,
  businessName,
}: {
  render: (report: GeneratorReportKey) => ReactNode;
  businessName: string;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const ledger = useLedger();
  const access = ledger.workspaceSelection?.businessId
    ? ledger.access[ledger.workspaceSelection.businessId]
    : undefined;
  const can = (key: GeneratorReportKey) =>
    !access ||
    ((key !== "accountLedger" || permits(access, "payments.accounts.view")) &&
      (key === "gstPreparation"
        ? Object.values(filingFeatures).some((feature) =>
            permits(access, feature + ".view"),
          )
        : permits(access, reportPermissions[key] + ".view")));
  const active = useSyncExternalStore(subscribe, currentReport, () => null);
  if (active)
    return (
      <>
        <div className="financial-controls">
          <a className="home-link secondary report-back" href="#reports-index">
            <ArrowLeft aria-hidden /> Back to reports
          </a>
        </div>
        {active === "generator" ? (
          !access || permits(access, "reports.generator.view") ? (
            <ReportGenerator
              businessName={businessName}
              render={render}
              options={[
                ...groups.map((group) => ({
                  title: group.title,
                  reports: group.reports
                    .filter(can)
                    .map((key) => ({ key, title: reports[key] })),
                })),
                {
                  title: "GST registers and summaries",
                  reports: gstGeneratorReports.filter((row) => can(row.key)),
                },
              ]}
            />
          ) : (
            <p className="panel">Report generator is unavailable.</p>
          )
        ) : can(active) ? (
          render(active)
        ) : (
          <p className="panel">
            Your role or plan does not include this report.
          </p>
        )}
      </>
    );
  const term = query.trim().toLowerCase();
  const gstReports =
    !category || category === "GST"
      ? gstLinks.filter(
          ({ name, description, area }) =>
            (!access ||
              (area === "transactions"
                ? permits(access, "gst.output.view") ||
                  permits(access, "gst.input.view")
                : permits(
                    access,
                    "gst." + (area === "reconcile" ? "review" : area) + ".view",
                  ))) &&
            (!term ||
              [name, description, "GST"].some((value) =>
                value.toLowerCase().includes(term),
              )),
        )
      : [];
  const matches = groups
    .filter((group) => !category || group.title === category)
    .map((group) => ({
      ...group,
      reports: group.reports.filter(
        (key) =>
          can(key) &&
          (!term ||
            [reports[key], descriptions[key], group.title].some((value) =>
              value.toLowerCase().includes(term),
            )),
      ),
    }))
    .filter(
      (group) =>
        group.reports.length || (group.title === "GST" && gstReports.length),
    );
  return (
    <div id="reports-index" className="reports-directory">
      {(!access || permits(access, "reports.generator.view")) && (
        <section className="panel report-generator-export">
          <div>
            <h2>Report Generator</h2>
            <p className="muted">
              Choose, preview and export reports in one place.
            </p>
          </div>
          <a className="home-link" href="#report-generator">
            <FileText aria-hidden /> Open generator
          </a>
        </section>
      )}
      <div className="panel reports-directory-controls">
        <label className="report-search">
          Search reports
          <span>
            <Search aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
        </label>
        <div
          className="report-category-filters"
          role="group"
          aria-label="Report category"
        >
          {["", ...groups.map((group) => group.title)].map((value) => (
            <button
              key={value}
              type="button"
              className="secondary"
              aria-pressed={category === value}
              onClick={() => setCategory(value)}
            >
              {value || "All reports"}
            </button>
          ))}
        </div>
      </div>
      <div className="reports-directory-groups">
        {matches.map(({ title, icon: Icon, reports: keys }) => (
          <section key={title} className="panel report-group">
            <h2>
              <Icon aria-hidden /> {title}
            </h2>
            <nav aria-label={title}>
              {keys.map((key) => (
                <a
                  className="report-directory-link"
                  key={key}
                  href={"#report-" + key}
                >
                  <span>{reports[key]}</span>
                  <small>{descriptions[key]}</small>
                </a>
              ))}
              {title === "GST" &&
                gstReports.map(({ name, area, description }) => (
                  <LedgerLink
                    className="report-directory-link"
                    key={area}
                    href={"/gst-ledger#gst-" + area}
                  >
                    <span>{name}</span>
                    <small>{description}</small>
                  </LedgerLink>
                ))}
            </nav>
          </section>
        ))}
      </div>
      {!matches.length && (
        <p>
          <ClipboardList aria-hidden /> No reports match these filters.
        </p>
      )}
    </div>
  );
}
