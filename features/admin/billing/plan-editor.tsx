"use client";

import { AdminButton } from "@/features/admin/admin-button";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  assignBusinessPlan,
  customizeBusinessPlan,
  resetBusinessPlan,
  savePlan,
} from "./actions";
import {
  billingIntervals,
  type FeatureOption,
  type LimitOption,
  type PlanConfiguration,
  type PlanView,
} from "./configuration";
import { EntitlementFields } from "./entitlement-fields";

const initial = { message: "", success: false };
export function PlanEditor({
  plan,
  initialPlan,
  features,
  limits,
  readOnly,
  assignBusiness,
}: {
  plan: PlanView | null;
  initialPlan: PlanView | null;
  features: FeatureOption[];
  limits: LimitOption[];
  readOnly: boolean;
  assignBusiness?: {
    id: string;
    name: string;
    revision: string;
    ownerName: string;
    count: number;
  };
}) {
  const draft = plan ?? initialPlan;
  const router = useRouter();
  const [opening, startTransition] = useTransition();
  const [interval, setInterval] = useState(draft?.billingInterval ?? "FREE");
  const [price, setPrice] = useState(
    draft?.pricePaise == null ? "" : String(draft.pricePaise / 100),
  );
  const [state, action, pending] = useActionState(
    savePlan.bind(null, plan?.id ?? null),
    initial,
  );
  useEffect(() => {
    if (!plan && state.success && "id" in state && typeof state.id === "string")
      startTransition(() =>
        router.replace(
          assignBusiness
            ? `/admin/businesses/${encodeURIComponent(assignBusiness.id)}/plan`
            : `/admin/plans/${state.id}`,
        ),
      );
  }, [plan, state, router, assignBusiness]);
  return (
    <form action={action} className="admin-form">
      <section className="admin-card admin-config-section">
        <h2>Plan details</h2>
        <div className="admin-form-grid">
          <label>
            Plan name
            <input
              name="name"
              required
              maxLength={80}
              defaultValue={
                plan?.name ??
                (assignBusiness
                  ? `${assignBusiness.name} custom`
                  : initialPlan
                    ? `${initialPlan.name} copy`
                    : "")
              }
              disabled={readOnly}
            />
          </label>
          <label>
            Billing interval
            <select
              name="billingInterval"
              value={interval}
              onChange={(event) => setInterval(event.target.value)}
              disabled={readOnly}
            >
              {Object.entries(billingIntervals).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Price (₹)
            <input
              name="price"
              type="number"
              min={0}
              step="0.01"
              value={interval === "FREE" ? "0" : price}
              onChange={(event) => setPrice(event.target.value)}
              disabled={readOnly || interval === "FREE"}
              placeholder={interval === "FREE" ? "0" : "Set price"}
            />
          </label>
          <label className="admin-plan-active">
            <span>Available for assignment</span>
            <input
              type="checkbox"
              name="active"
              defaultChecked={plan?.active ?? !!assignBusiness}
              disabled={readOnly}
            />
          </label>
          {!assignBusiness && (
            <label className="admin-plan-active">
              <span>Show active plan to customers</span>
              <input
                type="checkbox"
                name="customerVisible"
                defaultChecked={plan?.customerVisible ?? true}
                disabled={readOnly}
              />
            </label>
          )}
          <label className="admin-wide-field">
            Description
            <textarea
              name="description"
              maxLength={500}
              rows={2}
              defaultValue={draft?.description ?? ""}
              disabled={readOnly}
            />
          </label>
        </div>
      </section>
      <input type="hidden" name="revision" value={plan?.revision ?? ""} />
      {assignBusiness && (
        <>
          <input
            type="hidden"
            name="assignBusinessId"
            value={assignBusiness.id}
          />
          <input
            type="hidden"
            name="assignmentRevision"
            value={assignBusiness.revision}
          />
          <label className="admin-plan-active">
            <span>
              Apply this plan to all {assignBusiness.count} businesses owned by{" "}
              {assignBusiness.ownerName}. This closes pending upgrade requests.
            </span>
            <input type="checkbox" name="confirmOwner" required />
          </label>
        </>
      )}
      <EntitlementFields
        features={features}
        limits={limits}
        configuration={draft ?? { permissions: [], limits: {} }}
        disabled={readOnly}
      />
      {!readOnly && (
        <div className="admin-role-actions">
          <AdminButton
            pending={pending || opening}
            label={opening ? "Opening plan…" : "Saving…"}
          >
            {plan
              ? "Save plan"
              : assignBusiness
                ? "Create and assign plan"
                : "Create plan"}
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
      )}
    </form>
  );
}

export function BusinessPlanEditor({
  businessId,
  accountRevision,
  reviewRequired,
  request,
  plans,
  assignment,
  features,
  limits,
  readOnly,
}: {
  businessId: string;
  accountRevision: string;
  reviewRequired: boolean;
  request: { planId: string; revision: string } | null;
  plans: {
    id: string;
    name: string;
    active: boolean;
    billingInterval: string;
    pricePaise: number | null;
  }[];
  assignment:
    | (PlanConfiguration & {
        planId: string;
        planName: string;
        revision: string;
        planRevision: number;
        customized: boolean;
      })
    | null;
  features: FeatureOption[];
  limits: LimitOption[];
  readOnly: boolean;
}) {
  const router = useRouter();
  const [state, assign, assigning] = useActionState(
    assignBusinessPlan.bind(null, businessId),
    initial,
  );
  const [custom, customize, customizing] = useActionState(
    customizeBusinessPlan.bind(null, businessId),
    initial,
  );
  const [resetState, reset, resetting] = useActionState(
    resetBusinessPlan.bind(null, businessId),
    initial,
  );
  const [refreshing, startTransition] = useTransition();
  const busy = assigning || customizing || resetting || refreshing;
  useEffect(() => {
    if (state.success || custom.success || resetState.success)
      startTransition(() => router.refresh());
  }, [state, custom, resetState, router]);
  return (
    <>
      <section className="admin-card admin-config-section">
        <div className="admin-page-heading">
          <h2>Owner subscription</h2>
          {assignment && (
            <span className="admin-status is-active">
              {assignment.customized ? "Customized" : "Template"}
            </span>
          )}
        </div>
        <p>
          {reviewRequired
            ? "Review required"
            : assignment
              ? `${assignment.planName} · revision ${assignment.planRevision}`
              : "No plan assigned"}
        </p>
        {!readOnly && (
          <form action={assign} className="admin-form">
            <input type="hidden" name="revision" value={accountRevision} />
            {request && (
              <input
                type="hidden"
                name="requestRevision"
                value={request.revision}
              />
            )}
            <div className="admin-form-grid">
              <label>
                Plan template
                <select
                  name="planId"
                  required
                  defaultValue={
                    request?.planId ??
                    (reviewRequired ? "" : assignment?.planId) ??
                    ""
                  }
                >
                  <option value="" disabled>
                    Select a plan
                  </option>
                  {plans
                    .filter(
                      (plan) => plan.active && plan.billingInterval === "FREE",
                    )
                    .map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name}
                      </option>
                    ))}
                </select>
              </label>
              <AdminButton
                disabled={busy}
                pending={assigning}
                label="Assigning…"
              >
                Apply to all businesses
              </AdminButton>
            </div>
            <label className="admin-plan-active">
              <span>
                Confirm this plan for every business owned by this user.
                {request
                  ? " Approving the customer request resets prior business-specific permission and limit overrides."
                  : " Business overrides stay in place."}{" "}
                Registration limits follow the selected plan. Pending requests
                will close.
              </span>
              <input name="confirmOwner" type="checkbox" required />
            </label>
            {state.message && (
              <p
                role="status"
                className={state.success ? "admin-success" : "admin-error"}
              >
                {state.message}
              </p>
            )}
          </form>
        )}
      </section>
      {assignment && !reviewRequired && (
        <>
          {assignment.customized && !readOnly && (
            <form action={reset} className="admin-form">
              <input
                type="hidden"
                name="revision"
                value={assignment.revision}
              />
              <label className="admin-plan-active">
                <span>
                  Reset only this business’s custom permissions and limits to
                  its assigned {assignment.planName} template. Any pending plan
                  request for this owner will also be cancelled.
                </span>
                <input name="confirmReset" type="checkbox" required />
              </label>
              <div className="admin-role-actions">
                <AdminButton
                  disabled={busy}
                  pending={resetting}
                  label="Resetting…"
                >
                  Reset to assigned plan
                </AdminButton>
                {resetState.message && (
                  <p
                    role="status"
                    className={
                      resetState.success ? "admin-success" : "admin-error"
                    }
                  >
                    {resetState.message}
                  </p>
                )}
              </div>
            </form>
          )}
          <form
            action={customize}
            className="admin-form"
            key={assignment.revision}
          >
            <input type="hidden" name="revision" value={assignment.revision} />
            <p className="admin-muted">
              Customize the permissions and limits for this business. Changes to
              the template will retain the customized differences.
            </p>
            <EntitlementFields
              features={features
                .map((feature) => ({
                  ...feature,
                  permissions: feature.permissions.filter(
                    (permission) => permission.key !== "business.create",
                  ),
                }))
                .filter((feature) => feature.permissions.length)}
              limits={limits.filter((limit) => limit.scope !== "ACCOUNT")}
              configuration={{
                ...assignment,
                permissions: assignment.permissions.filter(
                  (key) => key !== "business.create",
                ),
              }}
              disabled={readOnly}
            />
            {!readOnly && (
              <div className="admin-role-actions">
                <AdminButton disabled={busy} pending={customizing}>
                  Save business configuration
                </AdminButton>
                {custom.message && (
                  <p
                    role="status"
                    className={custom.success ? "admin-success" : "admin-error"}
                  >
                    {custom.message}
                  </p>
                )}
              </div>
            )}
          </form>
        </>
      )}
    </>
  );
}
