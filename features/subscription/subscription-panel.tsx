"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  CircleMinus,
  RefreshCw,
} from "lucide-react";
import { LedgerLink, useLedger } from "@/app/ledger-context";
import { ListSearch } from "@/app/list-controls";
import { billingIntervals } from "@/features/admin/billing/configuration";
import type { BusinessDetails } from "@/lib/business";
import { loadSubscription } from "./actions";
import { PlanComparison } from "./plan-comparison";
import "./subscription.css";

type Subscription = NonNullable<Awaited<ReturnType<typeof loadSubscription>>>;
type Usage = Subscription["usage"][number];
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
});
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function format(value: number) {
  return value > 0 && value < 0.01 ? "<0.01" : number.format(value);
}

function billingDate(value: string | null) {
  if (!value) return null;
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function UsageRow({ row }: { row: Usage }) {
  const { label, used, limit, key } = row;
  const unit = key === "document_storage_mb" ? " MB" : "";
  const status = row.blocked
    ? "Adding businesses is disabled"
    : used === null
      ? "Usage unavailable"
      : limit === null
        ? "Unlimited"
        : used > limit
          ? "Over limit"
          : limit === 0
            ? "Not included"
            : used === limit
              ? "Limit reached"
              : format(limit - used) + unit + " left";
  const warning =
    row.blocked || (used !== null && limit !== null && used >= limit);
  return (
    <li className="subscription-row">
      <div className="subscription-line">
        <strong>{label}</strong>
        <span>
          {used === null ? "—" : format(used) + unit} /{" "}
          {limit === null ? "Unlimited" : format(limit) + unit}
        </span>
      </div>
      {used !== null && limit !== null && limit > 0 && (
        <progress
          aria-label={label + " used"}
          value={Math.min(used, limit)}
          max={limit}
          data-full={warning}
        />
      )}
      <small className={warning ? "subscription-warning" : "muted"}>
        {status}
      </small>
      {key === "employees" && (
        <small className="muted">
          Includes the owner, active members and pending invitations.
        </small>
      )}
      {row.scope === "ACCOUNT" && (
        <small className="muted">Across your account</small>
      )}
    </li>
  );
}

function UsagePanel({ data }: { data: Subscription }) {
  const month = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(data.month + "-01T00:00:00Z"));
  return (
    <div className="subscription-usage">
      {["MONTHLY", "CURRENT"].map((period) => (
        <section className="panel" key={period}>
          <h3>{period === "MONTHLY" ? month : "Current usage"}</h3>
          <p className="muted">
            {period === "MONTHLY"
              ? "Resets on the first of each month, India time."
              : "Based on your current records."}
          </p>
          <ul>
            {data.usage
              .filter((row) => row.period === period)
              .map((row) => (
                <UsageRow row={row} key={row.key} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function FeaturePanel({ data }: { data: Subscription }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const term = query.trim().toLowerCase();
  const grouped = new Map<string, Subscription["features"]>();
  for (const feature of data.features) {
    const actions = feature.actions.filter(
      (action) =>
        (filter === "all" ||
          (filter === "included" ? action.enabled : !action.enabled)) &&
        [feature.section, feature.label, action.label].some((text) =>
          text.toLowerCase().includes(term),
        ),
    );
    if (!actions.length) continue;
    const group = grouped.get(feature.section) ?? [];
    group.push({ ...feature, actions });
    grouped.set(feature.section, group);
  }
  return (
    <section className="panel stack subscription-features">
      <h3>{data.owner ? "Plan features" : "Your access"}</h3>
      <div className="subscription-filters">
        <ListSearch
          label="Search features"
          placeholder="Search features or actions"
          value={query}
          onChange={setQuery}
        />
        <select
          aria-label="Filter features"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">All features</option>
          <option value="included">Included</option>
          <option value="unavailable">Unavailable</option>
        </select>
      </div>
      {[...grouped].map(([section, features]) => {
        const actions = features.flatMap((feature) => feature.actions);
        return (
          <details key={section} open={term ? true : undefined}>
            <summary>
              <strong>{section}</strong>
              <small>
                {actions.filter((action) => action.enabled).length} /{" "}
                {actions.length} included
              </small>
              <ChevronDown aria-hidden />
            </summary>
            {features.map((feature) => (
              <div className="subscription-feature" key={feature.key}>
                <h3>{feature.label}</h3>
                {feature.actions.map((action) => (
                  <div className="subscription-line" key={action.key}>
                    <span>{action.label}</span>
                    <small
                      className={
                        action.enabled ? "subscription-included" : "muted"
                      }
                    >
                      {action.enabled ? (
                        <Check aria-hidden />
                      ) : (
                        <CircleMinus aria-hidden />
                      )}
                      {action.planned
                        ? "Planned"
                        : action.enabled
                          ? "Included"
                          : "Unavailable"}
                    </small>
                  </div>
                ))}
              </div>
            ))}
          </details>
        );
      })}
      {!grouped.size && <p className="muted">No matching features.</p>}
    </section>
  );
}

export function SubscriptionPanel({
  business,
  businesses,
}: {
  business?: BusinessDetails;
  businesses: BusinessDetails[];
}) {
  const { workspaceSelection, rememberWorkspace } = useLedger();
  const [data, setData] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<"usage" | "features" | "plans">("usage");
  const [notice, setNotice] = useState("");
  const id = business?.id;
  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    loadSubscription(id)
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, revision]);

  if (!business)
    return (
      <section className="panel stack">
        <h2>Subscription</h2>
        <p className="muted">Add a business to see its plan and usage.</p>
        <div>
          <LedgerLink className="home-link secondary" href="/settings/business">
            Business settings
          </LedgerLink>
        </div>
      </section>
    );
  const interval =
    data?.interval && Object.hasOwn(billingIntervals, data.interval)
      ? billingIntervals[data.interval as keyof typeof billingIntervals]
      : null;
  return (
    <section className="subscription stack" aria-busy={loading}>
      <div className="subscription-heading">
        <h2>Subscription</h2>
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={loading}
          onClick={() => {
            setNotice("");
            setRevision((value) => value + 1);
          }}
        >
          <RefreshCw aria-hidden /> Refresh
        </button>
      </div>
      {businesses.length > 1 ? (
        <label>
          Business for usage and access
          <select
            value={id}
            onChange={(event) =>
              rememberWorkspace({
                ...workspaceSelection,
                businessId: event.target.value,
              })
            }
          >
            {businesses.map((row) => (
              <option value={row.id} key={row.id}>
                {row.name} · {row.gstin}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="subscription-business">
          <Building2 aria-hidden />
          {business.name}
        </p>
      )}
      {loading ? (
        <p role="status">Loading subscription…</p>
      ) : !data ? (
        <p role="alert" className="panel">
          Subscription details are unavailable. Check your business access and
          try refreshing.
        </p>
      ) : (
        <>
          <div className="subscription-plan">
            <div>
              <small>
                {data.owner && !data.reviewRequired
                  ? "Owner subscription"
                  : "Current business plan"}
              </small>
              <h3>{data.name ?? "No assigned plan"}</h3>
              {data.owner && !data.reviewRequired && (
                <span>
                  One plan for {data.businessCount}{" "}
                  {data.businessCount === 1 ? "business" : "businesses"}
                </span>
              )}
              {data.customized && <span>Custom business settings</span>}
            </div>
            {data.name && interval && (
              <div>
                <small>Billing</small>
                <strong>{interval}</strong>
                {data.owner &&
                  data.pricePaise !== null &&
                  data.interval !== "FREE" && (
                    <span>{currency.format(data.pricePaise / 100)}</span>
                  )}
                {data.owner &&
                  data.interval !== "FREE" &&
                  data.interval !== "ONE_TIME" &&
                  data.billing.renewalAt && (
                    <span>
                      Paid through {billingDate(data.billing.renewalAt)}
                    </span>
                  )}
              </div>
            )}
            {data.owner && (
              <div>
                <small>Included actions</small>
                <strong>
                  {
                    data.features
                      .flatMap((feature) => feature.actions)
                      .filter((action) => action.enabled).length
                  }
                </strong>
              </div>
            )}
          </div>
          {data.reviewRequired && (
            <p role="status" className="subscription-pending">
              Your existing access stays in place while an administrator reviews
              your account.
            </p>
          )}
          {data.billing.status === "grace" && (
            <p role="status" className="subscription-pending">
              Payment is due. The 10-day grace period ends{" "}
              {billingDate(data.billing.graceEndsAt)}. Contact support after
              paying by UPI so an administrator can verify and renew the plan.
            </p>
          )}
          {data.billing.pastDue && (
            <p role="alert" className="subscription-warning">
              The 10-day grace period has ended. Business access is now
              view-and-export only; existing records are preserved. Contact
              support to verify a UPI renewal.
            </p>
          )}
          {data.owner &&
            data.billing.status === "legacy" &&
            !data.billing.renewalAt && (
              <p role="status" className="subscription-pending">
                No renewal date is recorded for this paid account. Contact
                support to verify the payment history.
              </p>
            )}
          {!data.name && !data.reviewRequired && (
            <p className="muted">
              {data.owner
                ? "Your owner access includes all available features. Account limits still apply."
                : "Your role determines your access."}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {data.pending && (
            <p className="subscription-pending">
              Upgrade to{" "}
              {
                data.plans.find((plan) => plan.id === data.pending?.planId)
                  ?.name
              }{" "}
              for all your businesses awaiting review.
            </p>
          )}
          <div
            className="subscription-tabs"
            role="group"
            aria-label="Subscription details"
          >
            {data.owner && (
              <button
                className="secondary"
                aria-pressed={tab === "usage"}
                onClick={() => setTab("usage")}
              >
                Limits & usage
              </button>
            )}
            <button
              className="secondary"
              aria-pressed={tab === "features"}
              onClick={() => setTab("features")}
            >
              Features
            </button>
            <button
              className="secondary"
              aria-pressed={tab === "plans"}
              onClick={() => setTab("plans")}
            >
              Compare plans
            </button>
          </div>
          {tab === "plans" ? (
            <PlanComparison
              data={data}
              business={business}
              onChange={(message) => {
                setNotice(message);
                setRevision((value) => value + 1);
                setTab("usage");
              }}
            />
          ) : data.owner && tab === "usage" ? (
            <UsagePanel data={data} />
          ) : (
            <>
              {!data.owner && (
                <p className="muted">
                  Business owners can view billing and usage. Your access
                  reflects your role and this business’s plan.
                </p>
              )}
              <FeaturePanel data={data} />
            </>
          )}
        </>
      )}
    </section>
  );
}
