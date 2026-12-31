"use client";

import { useMemo, useState } from "react";
import type {
  FeatureOption,
  LimitOption,
  PlanConfiguration,
} from "./configuration";

export function EntitlementFields({
  features,
  limits,
  configuration,
  disabled = false,
}: {
  features: FeatureOption[];
  limits: LimitOption[];
  configuration: PlanConfiguration;
  disabled?: boolean;
}) {
  const [selected, setSelected] = useState(
    () => new Set(configuration.permissions),
  );
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const sections = [...new Set(features.map((feature) => feature.section))];
  const visible = useMemo(
    () =>
      features
        .filter((feature) => !section || feature.section === section)
        .map((feature) => {
          const term = query.trim().toLowerCase();
          const wholeFeature =
            !term ||
            `${feature.label} ${feature.key} ${feature.section} ${feature.description}`
              .toLowerCase()
              .includes(term);
          return {
            ...feature,
            permissions: feature.permissions.filter(
              (permission) =>
                wholeFeature ||
                `${permission.label} ${permission.key} ${permission.description}`
                  .toLowerCase()
                  .includes(term),
            ),
          };
        })
        .filter((feature) => feature.permissions.length > 0),
    [features, section, query],
  );
  const visibleKeys = visible.flatMap((feature) =>
    feature.permissions.map((permission) => permission.key),
  );
  function toggle(keys: string[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const key of keys) checked ? next.add(key) : next.delete(key);
      return next;
    });
  }
  return (
    <>
      <section className="admin-card admin-config-section">
        <div className="admin-page-heading">
          <h2>Permissions</h2>
          <span className="admin-muted">{selected.size} enabled</span>
        </div>
        {!disabled &&
          [...selected].map((key) => (
            <input type="hidden" name="permissions" key={key} value={key} />
          ))}
        <div className="admin-config-toolbar">
          <input
            type="search"
            aria-label="Search permissions"
            placeholder="Search permissions"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="Filter module"
            value={section}
            onChange={(event) => setSection(event.target.value)}
          >
            <option value="">All modules</option>
            {sections.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          {!disabled && (
            <>
              <button
                type="button"
                className="secondary"
                onClick={() => toggle(visibleKeys, true)}
              >
                Select visible
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => toggle(visibleKeys, false)}
              >
                Clear visible
              </button>
            </>
          )}
        </div>
        <div className="admin-feature-grid">
          {visible.map((feature) => (
            <details
              className="admin-feature-panel"
              key={`${feature.key}:${query}`}
              open={query.trim() ? true : undefined}
            >
              <summary>
                <span>
                  <strong>{feature.label}</strong>
                  <small>{feature.section}</small>
                </span>
                <span className="admin-muted">
                  {
                    feature.permissions.filter((permission) =>
                      selected.has(permission.key),
                    ).length
                  }
                  /{feature.permissions.length}
                </span>
              </summary>
              {!disabled && (
                <div className="admin-feature-select">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      toggle(
                        feature.permissions.map((permission) => permission.key),
                        true,
                      )
                    }
                  >
                    Enable all
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      toggle(
                        feature.permissions.map((permission) => permission.key),
                        false,
                      )
                    }
                  >
                    Clear
                  </button>
                </div>
              )}
              {feature.permissions.map((permission) => (
                <label
                  className="admin-feature-permission"
                  key={permission.key}
                >
                  <span>
                    {permission.label}
                    {permission.planned && <small>Planned</small>}
                    {permission.description && (
                      <small>{permission.description}</small>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={selected.has(permission.key)}
                    onChange={(event) =>
                      toggle([permission.key], event.target.checked)
                    }
                    disabled={disabled}
                    aria-label={`${feature.label}: ${permission.label}`}
                  />
                </label>
              ))}
            </details>
          ))}
          {!visible.length && (
            <p className="admin-muted">No permissions match the search.</p>
          )}
        </div>
      </section>
      {["ACCOUNT", "BUSINESS"].map((scope) => {
        const fields = limits.filter((limit) => limit.scope === scope);
        if (!fields.length) return null;
        return (
          <section key={scope} className="admin-card admin-config-section">
            <div className="admin-page-heading">
              <h2>
                {scope === "ACCOUNT"
                  ? "Owner account capacity"
                  : "Limits per business"}
              </h2>
              <span className="admin-muted">
                Blank = unlimited · 0 = zero allowance
              </span>
            </div>
            <div className="admin-limit-grid">
              {fields.map((limit) => (
                <label key={limit.key} className="admin-limit-field">
                  <span>{limit.label}</span>
                  <small>
                    {limit.scope === "ACCOUNT" ? "Account" : "Business"} ·{" "}
                    {limit.period === "MONTHLY" ? "Monthly" : "Current"} ·{" "}
                    {limit.unit}
                  </small>
                  <input
                    name={`limit:${limit.key}`}
                    type="number"
                    min={0}
                    max={1_000_000_000}
                    step={1}
                    placeholder="Unlimited"
                    defaultValue={configuration.limits[limit.key] ?? ""}
                    disabled={disabled}
                  />
                  <small>{limit.description}</small>
                </label>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
