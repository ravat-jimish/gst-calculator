import type { ReactNode } from "react";
import {
  ReceiptIndianRupee,
  ShoppingBag,
  Wallet,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { heads, rupees, totalTax, type emptyTax } from "@/lib/gst";
import type { PeriodKind } from "@/lib/period";

type TaxAmounts = ReturnType<typeof emptyTax>;
const taxLabels = { igst: "IGST", cgst: "CGST", state: "SGST / UTGST" };

export function GstSummary({
  payable,
  remaining,
  output,
  input,
  available,
  period,
  onInvoices,
  afterMetrics,
}: {
  afterMetrics?: ReactNode;
  onInvoices?: (scope: "output" | "itc") => void;
  payable: TaxAmounts;
  remaining: TaxAmounts;
  output: TaxAmounts;
  input: TaxAmounts;
  available: TaxAmounts;
  period: PeriodKind;
}) {
  const taxBreakdown = [
    { label: "Sales GST", amounts: output },
    { label: "Available ITC", amounts: available },
    { label: "Payable", amounts: payable },
    { label: "Unused ITC", amounts: remaining },
  ];
  return (
    <>
      <div className="metrics gst-metrics">
        <Metric
          title="Estimated GST payable"
          amount={totalTax(payable)}
          icon={Wallet}
          accent
        />
        <Metric
          title="Unused ITC"
          amount={totalTax(remaining)}
          icon={WalletCards}
        />
        <Metric
          title="Sales GST"
          amount={totalTax(output)}
          icon={ReceiptIndianRupee}
          onClick={onInvoices && (() => onInvoices("output"))}
        />
        <Metric
          title="Purchase ITC"
          amount={totalTax(input)}
          icon={ShoppingBag}
          onClick={onInvoices && (() => onInvoices("itc"))}
        />
      </div>
      {afterMetrics}
      <section className="panel gst-tax-breakdown">
        <div className="section-heading">
          <h2>Tax breakdown</h2>
        </div>
        <div className="tax-grid gst-tax-cards">
          {heads.map((head) => (
            <section className="tax-card" key={head}>
              <h3>{taxLabels[head]}</h3>
              <dl>
                {taxBreakdown.map(({ label, amounts }) => (
                  <div
                    key={label}
                    className={
                      label === "Payable" ? "gst-payable-line" : undefined
                    }
                  >
                    <dt>{label}</dt>
                    <dd>{rupees(amounts[head])}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <table className="gst-tax-table" aria-label="Tax breakdown">
          <thead>
            <tr>
              <th scope="col">Tax head</th>
              {taxBreakdown.map(({ label }) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {heads.map((head) => (
              <tr key={head}>
                <th scope="row">{taxLabels[head]}</th>
                {taxBreakdown.map(({ label, amounts }) => (
                  <td key={label}>{rupees(amounts[head])}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              {taxBreakdown.map(({ label, amounts }) => (
                <td key={label}>{rupees(totalTax(amounts))}</td>
              ))}
            </tr>
          </tfoot>
        </table>
        <p className="muted note">
          Available ITC includes eligible purchases and opening credit. Check
          the GST portal for your official ledger balance.
          {period !== "monthly" &&
            " This estimate combines the selected period using opening credit from its first month."}
        </p>
      </section>
    </>
  );
}

function Metric({
  title,
  amount,
  icon: Icon,
  accent,
  onClick,
}: {
  title: string;
  amount: bigint;
  icon: LucideIcon;
  accent?: boolean;
  onClick?: () => void;
}) {
  return (
    <section className={accent ? "metric accent" : "metric"}>
      <p>
        <span className="metric-icon">
          <Icon aria-hidden />
        </span>
        {title}
      </p>
      {onClick ? (
        <button
          type="button"
          className="gst-metric-drill"
          onClick={onClick}
          aria-label={title + ", view invoices"}
        >
          {rupees(amount)}
        </button>
      ) : (
        <strong>{rupees(amount)}</strong>
      )}
    </section>
  );
}
