"use client";

import { useState } from "react";
import { Check, Minus } from "lucide-react";
import {
  billingIntervals,
  type PlanView,
} from "@/features/admin/billing/configuration";
import type { BusinessDetails } from "@/lib/business";
import { changePlan, type loadSubscription } from "./actions";
import { upgradeRestriction } from "./upgrade";

type Subscription = NonNullable<Awaited<ReturnType<typeof loadSubscription>>>;
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
});

function price(plan: PlanView) {
  if (plan.billingInterval === "FREE") return "Free";
  const interval =
    billingIntervals[plan.billingInterval as keyof typeof billingIntervals];
  return plan.pricePaise && interval
    ? currency.format(plan.pricePaise / 100) + " · " + interval
    : "Pricing unavailable";
}

function availability(enabled: boolean) {
  return (
    <span className={enabled ? "subscription-included" : "muted"}>
      {enabled ? <Check aria-hidden /> : <Minus aria-hidden />}
      {enabled ? "Included" : "Unavailable"}
    </span>
  );
}

function allowance(value: number | null | undefined, key: string) {
  return value == null
    ? "Unlimited"
    : value.toLocaleString("en-IN") +
        (key === "document_storage_mb" ? " MB" : "");
}

export function PlanComparison({
  data,
  business,
  onChange,
}: {
  data: Subscription;
  business: BusinessDetails;
  onChange: (message: string) => void;
}) {
  const [selected, setSelected] = useState(
    data.pending?.planId ??
      data.plans.find((plan) => plan.id !== data.planId)?.id ??
      data.planId,
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = data.plans.find((item) => item.id === selected);
  const restriction =
    plan &&
    upgradeRestriction(
      plan,
      data.accountPlan?.id,
      data.accountPlan?.permissions ?? null,
      data.accountPlan?.limits ?? {},
    );
  const free = plan?.billingInterval === "FREE";
  const pending = data.pending?.planId === selected;
  const title = free ? "Activate free plan" : "Request upgrade";
  const exceeded = data.usage.filter((row) => {
    const cap = plan?.limits[row.key];
    return cap != null && row.used != null && row.used > cap;
  });

  async function submit(target: PlanView, cancel?: string) {
    setBusy(true);
    setError("");
    try {
      const result = await changePlan(
        business.id,
        target.id,
        target.revision,
        data.assignmentRevision,
        cancel,
      );
      if (result) setError(result);
      else
        onChange(
          cancel
            ? "Upgrade request cancelled."
            : free
              ? "Plan activated for all your businesses."
              : "Upgrade request sent for review.",
        );
    } catch {
      setError("Refresh to check your request status.");
    } finally {
      setBusy(false);
    }
  }

  if (!plan)
    return <p className="panel">No plans are available for comparison.</p>;
  return (
    <section className="stack subscription-comparison">
      <div
        className="subscription-options"
        role="group"
        aria-label="Available plans"
      >
        {data.plans.map((item) => (
          <button
            className="secondary"
            key={item.id}
            type="button"
            aria-pressed={item.id === selected}
            disabled={busy}
            onClick={() => {
              setSelected(item.id);
              setConfirming(false);
              setError("");
            }}
          >
            <strong>{item.name}</strong>
            <span>{price(item)}</span>
            {item.id === data.planId && <small>Current plan</small>}
            {item.id === data.pending?.planId && <small>Pending review</small>}
          </button>
        ))}
      </div>
      <section className="panel stack">
        <h3>{plan.name}</h3>
        {plan.description && <p className="muted">{plan.description}</p>}
        {exceeded.length > 0 && plan.id !== data.planId && (
          <p className="subscription-warning">
            Current usage exceeds this plan’s limits for{" "}
            {exceeded.map((row) => row.label).join(", ")}. Further additions may
            be blocked.
          </p>
        )}
        {!data.owner ? (
          <p>Only the business owner can change plans.</p>
        ) : pending ? (
          <div className="subscription-line">
            <span>
              Awaiting admin review. Your current plan is still active.
            </span>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => submit(plan, data.pending?.createdAt)}
            >
              Cancel request
            </button>
          </div>
        ) : data.reviewRequired ? (
          <p>
            Ask your administrator to review the existing plans before switching
            to one subscription.
          </p>
        ) : data.pending ? (
          <p>Cancel your pending request before choosing another plan.</p>
        ) : plan.limits.businesses != null &&
          plan.limits.businesses < data.businessCount ? (
          <p>Choose a plan that covers all your registered businesses.</p>
        ) : restriction ? (
          <p className="muted">{restriction}</p>
        ) : confirming ? (
          <>
            <strong>
              {plan.name} · {price(plan)} · {data.businessCount}{" "}
              {data.businessCount === 1 ? "business" : "businesses"}
            </strong>
            <p>
              {free
                ? "This activates the plan for all your businesses immediately. Each business has its own usage limits."
                : "Your administrator will review this upgrade for all your businesses. Payment will be arranged separately before activation."}
            </p>
            {data.customized && (
              <p>
                Your business-specific permissions and limits stay in place.
              </p>
            )}
            <div className="subscription-line">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Back
              </button>
              <button disabled={busy} onClick={() => submit(plan)}>
                {busy
                  ? "Submitting…"
                  : free
                    ? "Confirm activation"
                    : "Send request"}
              </button>
            </div>
          </>
        ) : (
          <div>
            <button onClick={() => setConfirming(true)}>{title}</button>
          </div>
        )}
        {error && (
          <p role="alert" className="subscription-warning">
            {error}
          </p>
        )}
      </section>
      <section className="panel stack">
        <h3>Plan limits</h3>
        <p className="muted">
          Business registrations are shared across your account. Other limits
          apply separately to each business.
        </p>
        <div className="subscription-compare-row subscription-compare-title">
          <strong>Allowance</strong>
          <strong>{data.name ?? "Unassigned"}</strong>
          <strong>{plan.name}</strong>
        </div>
        {data.limits.map((row) => (
          <div className="subscription-compare-row" key={row.key}>
            <span>
              {row.label}
              {row.period === "MONTHLY" && (
                <small className="muted">Monthly</small>
              )}
            </span>
            <span>
              {data.owner || data.planId
                ? allowance(data.currentLimits[row.key], row.key)
                : "—"}
            </span>
            <strong>{allowance(plan.limits[row.key], row.key)}</strong>
          </div>
        ))}
      </section>
      <section className="panel stack subscription-features">
        <h3>Feature comparison</h3>
        {data.features.map((feature) => (
          <details key={feature.key}>
            <summary>
              <strong>{feature.label}</strong>
              <small>
                {
                  feature.actions.filter(
                    (action) =>
                      !action.planned && plan.permissions.includes(action.key),
                  ).length
                }{" "}
                included
              </small>
            </summary>
            <div className="subscription-feature">
              <div className="subscription-compare-row subscription-compare-title">
                <strong>Action</strong>
                <strong>{data.owner ? "Current" : "Your access"}</strong>
                <strong>{plan.name}</strong>
              </div>
              {feature.actions
                .filter((action) => !action.planned)
                .map((action) => (
                  <div className="subscription-compare-row" key={action.key}>
                    <span>{action.label}</span>
                    {availability(action.enabled)}
                    {availability(plan.permissions.includes(action.key))}
                  </div>
                ))}
            </div>
          </details>
        ))}
      </section>
    </section>
  );
}
