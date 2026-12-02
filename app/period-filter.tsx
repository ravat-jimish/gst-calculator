"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";
import {
  fiscalHalves, fiscalMonth, fiscalQuarters, fiscalYearLabel, periodKinds, reportingPeriod, type PeriodKind,
} from "../lib/period";
import { viewUrl, type View } from "../lib/views";
import { useLedger } from "./ledger-context";

export function PeriodFilter({ businessId, view, month, initialKind }: {
  businessId?: string; view: View; month: string; initialKind: PeriodKind;
}) {
  const { navigate } = useLedger();
  const initial = reportingPeriod(month, initialKind);
  const [kind, setKind] = useState(initialKind);
  const [selectedMonth, setSelectedMonth] = useState(month < "2000-01" ? "2000-01" : month > "2099-12" ? "2099-12" : month);
  const [fiscalYear, setFiscalYear] = useState(initial.fiscalYear);
  const [quarter, setQuarter] = useState(Math.floor((Number(month.slice(5)) + 8) % 12 / 3));
  const [half, setHalf] = useState(Math.floor((Number(month.slice(5)) + 8) % 12 / 6));
  const filteredMonth = kind === "quarterly" ? fiscalMonth(fiscalYear, quarter * 3)
    : kind === "halfYearly" ? fiscalMonth(fiscalYear, half * 6) : fiscalMonth(fiscalYear, 0);

  return <details className="month-picker">
    <summary className="icon-button" aria-label="Change reporting period" title="Change reporting period">
      <CalendarDays aria-hidden />
    </summary>
    <form method="get" className="month-form" onSubmit={(event) => {
      event.preventDefault();
      event.currentTarget.closest("details")?.removeAttribute("open");
      navigate(viewUrl(view, businessId, kind === "monthly" ? selectedMonth : filteredMonth, undefined, kind));
    }}>
      {businessId && <input type="hidden" name="business" value={businessId} />}
      <input type="hidden" name="view" value={view} />
      <label>Reporting period
        <select name="period" value={kind} onChange={(event) => setKind(event.target.value as PeriodKind)}>
          {Object.entries(periodKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {kind === "monthly" ? <label>Month
        <input name="month" type="month" min="2000-01" max="2099-12" required value={selectedMonth}
          onChange={(event) => {
            const next = event.target.value;
            setSelectedMonth(next);
            if (!next) return;
            const period = reportingPeriod(next, "quarterly");
            setFiscalYear(period.fiscalYear);
            setQuarter(period.segment);
            setHalf(Math.floor(period.segment / 2));
          }} />
      </label> : <>
        <input type="hidden" name="month" value={filteredMonth} />
        <label>Financial year
          <select value={fiscalYear} onChange={(event) => setFiscalYear(Number(event.target.value))}>
            {Array.from({ length: 101 }, (_, index) => 2099 - index).map((year) =>
              <option key={year} value={year}>{fiscalYearLabel(year)}</option>)}
          </select>
        </label>
        {kind === "quarterly" && <label>Quarter
          <select value={quarter} onChange={(event) => setQuarter(Number(event.target.value))}>
            {fiscalQuarters.map((label, index) => <option key={label} value={index}>Q{index + 1} · {label}</option>)}
          </select>
        </label>}
        {kind === "halfYearly" && <label>Half-year
          <select value={half} onChange={(event) => setHalf(Number(event.target.value))}>
            {fiscalHalves.map((label, index) => <option key={label} value={index}>H{index + 1} · {label}</option>)}
          </select>
        </label>}
      </>}
      <button>Apply</button>
    </form>
  </details>;
}
