"use client";

import { AdminButton } from "@/features/admin/admin-button";

import { AdminLink as Link } from "@/features/admin/admin-link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  saveBusinessFeature,
  saveBusinessPermission,
  saveLimitDefinition,
} from "./actions";
import type { FeatureOption, LimitOption } from "./configuration";
const initial = { message: "", success: false };

function Feedback({ state }: { state: typeof initial }) {
  return state.message ? (
    <p
      role="status"
      className={state.success ? "admin-success" : "admin-error"}
    >
      {state.message}
    </p>
  ) : null;
}

export function FeatureForm({ feature }: { feature: FeatureOption | null }) {
  const router = useRouter();
  const [opening, startTransition] = useTransition();
  const [state, action, pending] = useActionState(
    saveBusinessFeature.bind(null, feature?.key ?? null),
    initial,
  );
  useEffect(() => {
    if (
      !feature &&
      state.success &&
      "id" in state &&
      typeof state.id === "string"
    ) {
      const id = state.id;
      startTransition(() =>
        router.replace(`/admin/business-catalogue/${encodeURIComponent(id)}`),
      );
    }
  }, [state, feature, router]);
  return (
    <form action={action} className="admin-form admin-card">
      <h2>{feature ? "Feature details" : "New feature"}</h2>
      <div className="admin-form-grid">
        {!feature && (
          <label>
            Feature identifier
            <input
              name="key"
              pattern="[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)*"
              placeholder="module.feature"
              maxLength={100}
              required
            />
          </label>
        )}
        <label>
          Feature name
          <input
            name="label"
            defaultValue={feature?.label}
            maxLength={100}
            required
          />
        </label>
        <label>
          Module
          <input
            name="section"
            defaultValue={feature?.section}
            maxLength={60}
            required
          />
        </label>
        <label className="admin-wide-field">
          Description
          <textarea
            name="description"
            rows={2}
            defaultValue={feature?.description}
            maxLength={300}
          />
        </label>
      </div>
      <div className="admin-role-actions">
        <AdminButton
          pending={pending || opening}
          label={opening ? "Opening feature…" : "Saving…"}
        >
          Save feature
        </AdminButton>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function PermissionForm({
  featureKey,
  permission,
}: {
  featureKey: string;
  permission?: FeatureOption["permissions"][number];
}) {
  const [state, action, pending] = useActionState(
    saveBusinessPermission.bind(null, featureKey, permission?.key ?? null),
    initial,
  );
  return (
    <form action={action} className="admin-form">
      <div className="admin-form-grid">
        {!permission && (
          <label>
            Action identifier
            <input
              name="action"
              placeholder="view"
              pattern="[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)*"
              required
              maxLength={80}
            />
          </label>
        )}
        <label>
          Action name
          <input
            name="label"
            defaultValue={permission?.label}
            required
            maxLength={100}
          />
        </label>
        <label>
          Description
          <input
            name="description"
            defaultValue={permission?.description}
            maxLength={300}
          />
        </label>
      </div>
      <div className="admin-role-actions">
        <AdminButton pending={pending} label="Saving…">
          {permission ? "Save action" : "Add planned action"}
        </AdminButton>
        <Feedback state={state} />
      </div>
    </form>
  );
}

function LimitForm({ limit }: { limit: LimitOption }) {
  const [state, action, pending] = useActionState(
    saveLimitDefinition.bind(null, limit.key),
    initial,
  );
  return (
    <form action={action} className="admin-form">
      <label>
        Limit name
        <input
          name="label"
          defaultValue={limit.label}
          required
          maxLength={100}
        />
      </label>
      <label>
        Description
        <textarea
          name="description"
          defaultValue={limit.description}
          maxLength={300}
          rows={2}
        />
      </label>
      <AdminButton pending={pending} label="Saving…">
        {"Save limit"}
      </AdminButton>
      <Feedback state={state} />
    </form>
  );
}

export function CatalogueList({
  features,
  limits,
  canEdit,
}: {
  features: FeatureOption[];
  limits: LimitOption[];
  canEdit: boolean;
}) {
  const [tab, setTab] = useState<"features" | "limits">("features");
  const [query, setQuery] = useState("");
  const [module, setModule] = useState("");
  const term = query.trim().toLowerCase();
  const matches = features.filter(
    (feature) =>
      (!module || feature.section === module) &&
      (!term ||
        `${feature.key} ${feature.label} ${feature.section} ${feature.permissions.map((permission) => `${permission.key} ${permission.label}`).join(" ")}`
          .toLowerCase()
          .includes(term)),
  );
  const matchingLimits = limits.filter((limit) =>
    `${limit.key} ${limit.label} ${limit.description}`
      .toLowerCase()
      .includes(term),
  );
  return (
    <>
      <div className="admin-config-toolbar">
        <div className="admin-catalogue-tabs">
          <button
            className={tab === "features" ? "" : "secondary"}
            onClick={() => {
              setTab("features");
              setQuery("");
            }}
          >
            Features & actions ({features.length})
          </button>
          <button
            className={tab === "limits" ? "" : "secondary"}
            onClick={() => {
              setTab("limits");
              setQuery("");
            }}
          >
            Limit master ({limits.length})
          </button>
        </div>
        <input
          type="search"
          placeholder="Search catalogue"
          aria-label="Search catalogue"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {tab === "features" && (
          <select
            aria-label="Filter module"
            value={module}
            onChange={(event) => setModule(event.target.value)}
          >
            <option value="">All modules</option>
            {[...new Set(features.map((row) => row.section))].map((section) => (
              <option key={section}>{section}</option>
            ))}
          </select>
        )}
      </div>
      {tab === "features" ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Feature</th>
                <th>Module</th>
                <th>Permissions</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {matches.map((feature) => (
                <tr key={feature.key}>
                  <td>
                    <strong>{feature.label}</strong>
                    <small className="admin-block admin-muted">
                      {feature.key}
                    </small>
                  </td>
                  <td>{feature.section}</td>
                  <td>{feature.permissions.length}</td>
                  <td>
                    <Link
                      className="admin-button-link"
                      href={`/admin/business-catalogue/${encodeURIComponent(feature.key)}`}
                    >
                      {canEdit ? "Manage" : "View"}
                    </Link>
                  </td>
                </tr>
              ))}
              {!matches.length && (
                <tr>
                  <td colSpan={4}>No matching features.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Limit</th>
                <th>Scope</th>
                <th>Period</th>
                <th>Unit</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {matchingLimits.map((limit) => (
                <tr key={limit.key}>
                  <td>
                    <strong>{limit.label}</strong>
                    <small className="admin-block admin-muted">
                      {limit.description}
                    </small>
                  </td>
                  <td>{limit.scope}</td>
                  <td>{limit.period}</td>
                  <td>{limit.unit}</td>
                  <td>
                    {canEdit && (
                      <details className="admin-account-controls">
                        <summary>Edit</summary>
                        <LimitForm limit={limit} />
                      </details>
                    )}
                  </td>
                </tr>
              ))}
              {!matchingLimits.length && (
                <tr>
                  <td colSpan={5}>No matching limits.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
