"use client";

import { AdminButton } from "@/features/admin/admin-button";

import { useActionState } from "react";
import { LockKeyhole } from "lucide-react";
import { saveRole, saveFeature } from "./role-actions";
import { isAdminPermission, isProtectedPermission } from "./permissions";
import type { ManagementResult } from "./actions";

const initial: ManagementResult = { message: "", success: false };
type Feature = {
  key: string;
  label: string;
  section: string;
  description: string;
};
type EditableRole = {
  key: string;
  label: string;
  description: string;
  revision: string;
  permissions: string[];
};

export function RoleEditor({
  role,
  features,
}: {
  role: EditableRole | null;
  features: Feature[];
}) {
  const protectedRole = role?.key === "admin";
  const [state, action, pending] = useActionState(
    saveRole.bind(null, role?.key ?? null),
    initial,
  );
  const sections = [...new Set(features.map((feature) => feature.section))];
  return (
    <form action={action} className="admin-form">
      <div className="admin-card admin-form-grid">
        <label>
          Role name
          <input
            name="label"
            defaultValue={role?.label ?? ""}
            maxLength={60}
            required
            disabled={protectedRole}
          />
        </label>
        <label>
          Description
          <input
            name="description"
            defaultValue={role?.description ?? ""}
            maxLength={250}
            disabled={protectedRole}
          />
        </label>
      </div>
      <input type="hidden" name="revision" value={role?.revision ?? ""} />
      {protectedRole && (
        <p className="admin-muted">
          Super Admin has full access to platform settings and account security.
        </p>
      )}
      <div className="admin-card admin-role-features">
        {sections.map((section) => (
          <fieldset key={section} className="admin-permission-group">
            <legend>{section}</legend>
            {features
              .filter((feature) => feature.section === section)
              .map((feature) => {
                const locked =
                  !isAdminPermission(feature.key) ||
                  isProtectedPermission(feature.key) ||
                  protectedRole;
                const selected =
                  protectedRole ||
                  role?.permissions.includes(feature.key) ||
                  (!role && feature.key === "overview:read");
                return (
                  <label className="admin-permission-row" key={feature.key}>
                    <span>
                      <strong>{feature.label}</strong>
                      <small>{feature.description}</small>
                    </span>
                    {locked && (
                      <LockKeyhole
                        size={15}
                        className="admin-muted"
                        aria-label="Protected permission"
                      />
                    )}
                    <input
                      type="checkbox"
                      name="permissions"
                      value={feature.key}
                      defaultChecked={Boolean(selected)}
                      disabled={Boolean(locked)}
                    />
                  </label>
                );
              })}
          </fieldset>
        ))}
      </div>
      {!protectedRole && (
        <div className="admin-role-actions">
          <AdminButton pending={pending} label="Saving…">
            {role ? "Save permissions" : "Create role"}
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

export function FeatureEditor({ feature }: { feature: Feature }) {
  const [state, action, pending] = useActionState(
    saveFeature.bind(null, feature.key),
    initial,
  );
  return (
    <form action={action} className="admin-form">
      <div className="admin-form-grid">
        <label>
          Feature name
          <input
            name="label"
            defaultValue={feature.label}
            maxLength={100}
            required
          />
        </label>
        <label>
          Group
          <input
            name="section"
            defaultValue={feature.section}
            maxLength={50}
            required
          />
        </label>
        <label>
          Description
          <input
            name="description"
            defaultValue={feature.description}
            maxLength={250}
          />
        </label>
      </div>
      <AdminButton pending={pending} label="Saving…">
        {"Save feature"}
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
