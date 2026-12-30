"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { assignBusinessPlan, customizeBusinessPlan, savePlan } from "./actions";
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
  assignBusiness?: { id: string; name: string; revision: string };
}) {
  const draft = plan ?? initialPlan;
  const router = useRouter();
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
      router.replace(
        assignBusiness
          ? `/admin/businesses/${encodeURIComponent(assignBusiness.id)}/plan`
          : `/admin/plans/${state.id}`,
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
          <p className="admin-muted">
            The new active template will be assigned to {assignBusiness.name}{" "}
            when saved.
          </p>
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
          <button disabled={pending}>
            {pending
              ? "Saving…"
              : plan
                ? "Save plan"
                : assignBusiness
                  ? "Create and assign plan"
                  : "Create plan"}
          </button>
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
  request,
  plans,
  assignment,
  features,
  limits,
  readOnly,
}: {
  businessId: string;
  request: { planId: string; revision: string } | null;
  plans: { id: string; name: string; active: boolean }[];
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
  useEffect(() => {
    if (state.success || custom.success) router.refresh();
  }, [state, custom, router]);
  return (
    <>
      <section className="admin-card admin-config-section">
        <div className="admin-page-heading">
          <h2>Assigned plan</h2>
          {assignment && (
            <span className="admin-status is-active">
              {assignment.customized ? "Customized" : "Template"}
            </span>
          )}
        </div>
        <p>
          {assignment
            ? `${assignment.planName} · revision ${assignment.planRevision}`
            : "No plan assigned"}
        </p>
        {!readOnly && (
          <form
            action={assign}
            className="admin-form"
            onSubmit={(event) => {
              if (
                request &&
                !window.confirm(
                  "Applying a plan closes the pending upgrade request. Confirm payment before activating a paid plan.",
                )
              ) {
                event.preventDefault();
                return;
              }
              if (
                assignment?.customized &&
                !window.confirm(
                  "Assign the selected plan template and clear this business’s overrides?",
                )
              )
                event.preventDefault();
            }}
          >
            <input
              type="hidden"
              name="revision"
              value={assignment?.revision ?? ""}
            />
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
                  defaultValue={request?.planId ?? assignment?.planId ?? ""}
                >
                  <option value="" disabled>
                    Select a plan
                  </option>
                  {plans
                    .filter(
                      (plan) => plan.active || plan.id === assignment?.planId,
                    )
                    .map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name}
                        {!plan.active ? " (inactive)" : ""}
                      </option>
                    ))}
                </select>
              </label>
              <button disabled={assigning}>
                {assigning ? "Assigning…" : "Apply plan template"}
              </button>
            </div>
            {assignment?.customized && (
              <p className="admin-muted">
                Applying a template clears business-specific overrides.
              </p>
            )}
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
      {assignment && (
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
            features={features}
            limits={limits}
            configuration={assignment}
            disabled={readOnly}
          />
          {!readOnly && (
            <div className="admin-role-actions">
              <button disabled={customizing}>
                {customizing ? "Saving…" : "Save business configuration"}
              </button>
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
      )}
    </>
  );
}
