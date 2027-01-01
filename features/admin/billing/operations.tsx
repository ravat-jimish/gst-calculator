"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminButton } from "@/features/admin/admin-button";
import { recordBillingRefund, recordVerifiedUpiPayment } from "./actions";
import type { BillingStatus } from "@/features/subscription/billing-policy";

type PlanOption = {
  id: string;
  name: string;
  active: boolean;
  billingInterval: string;
  pricePaise: number | null;
};

type PaymentRecord = {
  id: string;
  planName: string;
  billingInterval: string;
  amountPaise: number;
  upiReference: string;
  paidAt: Date;
  paidThrough: Date | null;
  refunds: {
    id: string;
    amountPaise: number;
    refundReference: string;
    note: string;
    createdAt: Date;
  }[];
};

const initial = { message: "", success: false };
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
});

function displayDate(value: Date | string | null) {
  if (!value) return "No renewal date";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function RefundForm({ payment }: { payment: PaymentRecord }) {
  const [state, action, pending] = useActionState(
    recordBillingRefund.bind(null, payment.id),
    initial,
  );
  const refunded = payment.refunds.reduce(
    (total, refund) => total + refund.amountPaise,
    0,
  );
  if (refunded >= payment.amountPaise) return null;
  return (
    <form action={action} className="admin-form">
      <label>
        Completed refund amount (₹)
        <input
          name="amount"
          inputMode="decimal"
          pattern="[0-9]+([.][0-9]{1,2})?"
          required
        />
      </label>
      <label>
        Refund UPI reference
        <input name="refundReference" minLength={6} maxLength={80} required />
      </label>
      <label>
        Note
        <input name="note" maxLength={500} />
      </label>
      <AdminButton pending={pending} label="Recording refund…">
        Record completed refund
      </AdminButton>
      {state.message && (
        <p
          role="status"
          className={state.success ? "admin-success" : "admin-error"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

export function BillingOperations({
  ownerId,
  ownerName,
  ownerEmail,
  accountRevision,
  currentPlanId,
  renewalAt,
  status,
  request,
  plans,
  payments,
  readOnly,
}: {
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  accountRevision: string;
  currentPlanId: string | null;
  renewalAt: string | null;
  status: BillingStatus;
  request: { planId: string; revision: string } | null;
  plans: PlanOption[];
  payments: PaymentRecord[];
  readOnly: boolean;
}) {
  const router = useRouter();
  const paidPlans = plans.filter(
    (plan) =>
      plan.active &&
      plan.billingInterval !== "FREE" &&
      plan.pricePaise != null &&
      plan.pricePaise > 0,
  );
  const firstPlan =
    paidPlans.find((plan) => plan.id === request?.planId) ??
    paidPlans.find((plan) => plan.id === currentPlanId) ??
    paidPlans[0];
  const [planId, setPlanId] = useState(firstPlan?.id ?? "");
  const selectedPlan = paidPlans.find((plan) => plan.id === planId);
  const [amount, setAmount] = useState(
    selectedPlan?.pricePaise == null
      ? ""
      : (selectedPlan.pricePaise / 100).toFixed(2),
  );
  const [state, action, pending] = useActionState(
    recordVerifiedUpiPayment.bind(null, ownerId),
    initial,
  );
  useEffect(() => {
    if (state.success) router.refresh();
  }, [router, state]);

  return (
    <section className="admin-card admin-config-section">
      <h2>Manual UPI billing</h2>
      <p>
        {ownerName} · {ownerEmail}
      </p>
      <p>
        Status: <strong>{status.replace("_", " ")}</strong> · Paid through:{" "}
        {displayDate(renewalAt)}
      </p>
      {status === "legacy" && (
        <p role="status">
          No renewal date is recorded for this existing paid account. Set one
          after verifying its payment history.
        </p>
      )}
      {!readOnly && paidPlans.length > 0 && (
        <form action={action} className="admin-form">
          <input type="hidden" name="revision" value={accountRevision} />
          <input
            type="hidden"
            name="requestRevision"
            value={request?.revision ?? ""}
          />
          <div className="admin-form-grid">
            <label>
              Paid plan
              <select
                name="planId"
                required
                value={planId}
                onChange={(event) => {
                  const nextPlan = paidPlans.find(
                    (plan) => plan.id === event.target.value,
                  );
                  setPlanId(event.target.value);
                  setAmount(
                    nextPlan?.pricePaise == null
                      ? ""
                      : (nextPlan.pricePaise / 100).toFixed(2),
                  );
                }}
              >
                {paidPlans.map((plan) => (
                  <option value={plan.id} key={plan.id}>
                    {plan.name} · {plan.billingInterval} ·{" "}
                    {currency.format((plan.pricePaise ?? 0) / 100)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Verified amount (₹)
              <input
                name="amount"
                inputMode="decimal"
                pattern="[0-9]+([.][0-9]{1,2})?"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </label>
            <label>
              UPI transaction reference
              <input
                name="upiReference"
                minLength={6}
                maxLength={80}
                required
              />
            </label>
            {selectedPlan?.billingInterval !== "ONE_TIME" && (
              <label>
                Paid through
                <input
                  type="date"
                  name="paidThrough"
                  required
                  defaultValue={renewalAt ?? ""}
                />
              </label>
            )}
          </div>
          <label className="admin-plan-active">
            <span>
              I verified the UPI payment and confirm activation for every
              business owned by {ownerName}.
            </span>
            <input name="confirmOwner" type="checkbox" required />
          </label>
          <div className="admin-role-actions">
            <AdminButton pending={pending} label="Recording payment…">
              Verify payment and activate
            </AdminButton>
            {state.message && (
              <p
                role="status"
                className={state.success ? "admin-success" : "admin-error"}
              >
                {state.message}
              </p>
            )}
          </div>
        </form>
      )}
      {!readOnly && paidPlans.length === 0 && (
        <p className="admin-muted">Create and activate a paid plan first.</p>
      )}
      <h3>Payment and refund history</h3>
      {payments.length ? (
        <ul className="admin-record-list">
          {payments.map((payment) => {
            const refunded = payment.refunds.reduce(
              (total, refund) => total + refund.amountPaise,
              0,
            );
            return (
              <li key={payment.id}>
                <strong>
                  {payment.planName} ·{" "}
                  {currency.format(payment.amountPaise / 100)}
                </strong>
                <p>
                  UPI {payment.upiReference} · Paid{" "}
                  {displayDate(payment.paidAt)} · Through{" "}
                  {displayDate(payment.paidThrough)}
                </p>
                {payment.refunds.map((refund) => (
                  <p key={refund.id}>
                    Refunded {currency.format(refund.amountPaise / 100)} ·{" "}
                    {refund.refundReference}
                    {refund.note ? ` · ${refund.note}` : ""}
                  </p>
                ))}
                {refunded < payment.amountPaise && !readOnly && (
                  <RefundForm payment={payment} />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="admin-muted">No UPI payments recorded.</p>
      )}
    </section>
  );
}
