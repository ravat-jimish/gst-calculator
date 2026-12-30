"use client";

import { useToast } from "./toast";

import { CalendarDays, ChevronDown, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  fiscalHalves,
  fiscalMonth,
  fiscalQuarters,
  fiscalYearLabel,
  periodKinds,
  reportingPeriod,
  type PeriodKind,
} from "../lib/period";
import { viewUrl, workspacePath, type View } from "../lib/views";
import { useLedger } from "./ledger-context";

export function PeriodFilter({
  businessId,
  view,
  month,
  initialKind,
}: {
  businessId?: string;
  view: View;
  month: string;
  initialKind: PeriodKind;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const showToast = useToast();
  const { navigate, rememberWorkspace } = useLedger();
  const initial = reportingPeriod(month, initialKind);
  const [kind, setKind] = useState(initialKind);
  const [selectedMonth, setSelectedMonth] = useState(
    month < "2000-01" ? "2000-01" : month > "2099-12" ? "2099-12" : month,
  );
  const [fiscalYear, setFiscalYear] = useState(initial.fiscalYear);
  const [quarter, setQuarter] = useState(
    Math.floor(((Number(month.slice(5)) + 8) % 12) / 3),
  );
  const [half, setHalf] = useState(
    Math.floor(((Number(month.slice(5)) + 8) % 12) / 6),
  );
  const filteredMonth =
    kind === "quarterly"
      ? fiscalMonth(fiscalYear, quarter * 3)
      : kind === "halfYearly"
        ? fiscalMonth(fiscalYear, half * 6)
        : fiscalMonth(fiscalYear, 0);

  return (
    <>
      <button
        type="button"
        className="icon-button period-trigger"
        aria-haspopup="dialog"
        aria-label={`Change reporting period: ${initial.label}`}
        onClick={() => dialog.current?.showModal()}
      >
        <CalendarDays aria-hidden />
        <span>{initial.label}</span>
        <ChevronDown className="dropdown-chevron" aria-hidden />
      </button>
      <p className="print-period">{initial.label}</p>
      <dialog
        ref={dialog}
        className="workspace-dialog period-dialog"
        aria-labelledby="period-dialog-title"
      >
        <div className="workspace-dialog-heading">
          <h2 id="period-dialog-title">Reporting period</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close reporting period"
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        <form
          method="get"
          className="month-form"
          onSubmit={(event) => {
            event.preventDefault();
            dialog.current?.close();
            const monthToApply =
              kind === "monthly" ? selectedMonth : filteredMonth;
            if (workspacePath(view))
              rememberWorkspace({
                businessId,
                month: monthToApply,
                period: kind,
              });
            else
              navigate(
                viewUrl(view, businessId, monthToApply, undefined, kind),
              );
            showToast(reportingPeriod(monthToApply, kind).label, "info");
          }}
        >
          {businessId && (
            <input type="hidden" name="business" value={businessId} />
          )}
          <input type="hidden" name="view" value={view} />
          <label>
            Reporting period
            <select
              name="period"
              value={kind}
              onChange={(event) => setKind(event.target.value as PeriodKind)}
            >
              {Object.entries(periodKinds).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {kind === "monthly" ? (
            <label>
              Month
              <input
                name="month"
                type="month"
                min="2000-01"
                max="2099-12"
                required
                value={selectedMonth}
                onChange={(event) => {
                  const next = event.target.value;
                  setSelectedMonth(next);
                  if (!next) return;
                  const period = reportingPeriod(next, "quarterly");
                  setFiscalYear(period.fiscalYear);
                  setQuarter(period.segment);
                  setHalf(Math.floor(period.segment / 2));
                }}
              />
            </label>
          ) : (
            <>
              <input type="hidden" name="month" value={filteredMonth} />
              <label>
                Financial year
                <select
                  value={fiscalYear}
                  onChange={(event) =>
                    setFiscalYear(Number(event.target.value))
                  }
                >
                  {Array.from({ length: 101 }, (_, index) => 2099 - index).map(
                    (year) => (
                      <option key={year} value={year}>
                        {fiscalYearLabel(year)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              {kind === "quarterly" && (
                <label>
                  Quarter
                  <select
                    value={quarter}
                    onChange={(event) => setQuarter(Number(event.target.value))}
                  >
                    {fiscalQuarters.map((label, index) => (
                      <option key={label} value={index}>
                        Q{index + 1} · {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "halfYearly" && (
                <label>
                  Half-year
                  <select
                    value={half}
                    onChange={(event) => setHalf(Number(event.target.value))}
                  >
                    {fiscalHalves.map((label, index) => (
                      <option key={label} value={index}>
                        H{index + 1} · {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          <button>Apply</button>
        </form>
      </dialog>
    </>
  );
}
