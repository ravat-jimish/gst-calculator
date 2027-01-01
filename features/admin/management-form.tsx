"use client";

import { AdminButton } from "@/features/admin/admin-button";

import { useActionState } from "react";
import { manageAccount, type ManagementResult } from "./actions";
import type { RoleOption } from "./permissions";
import type { ManagedTarget } from "./management";

const initial: ManagementResult = { message: "", success: false };

export function ManagementForm({
  target,
  id,
  suspended,
  role,
  roles = [],
}: {
  target: ManagedTarget;
  id: string;
  suspended: boolean;
  role?: string;
  roles?: RoleOption[];
}) {
  const [state, action, pending] = useActionState(
    manageAccount.bind(null, target, id),
    initial,
  );
  const label = target === "user" ? "customer account" : target;
  return (
    <div className="admin-management-form">
      {target === "administrator" && (
        <form action={action} className="admin-form">
          <input type="hidden" name="operation" value="role" />
          <label>
            Platform role
            <select name="role" defaultValue={role} required>
              {roles.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <AdminButton
            className="secondary"
            disabled={pending}
            label="Updating role…"
          >
            Update role
          </AdminButton>
        </form>
      )}
      <form
        action={action}
        className="admin-form"
        onSubmit={(event) => {
          if (
            !window.confirm(
              suspended
                ? `Restore access for this ${label}?`
                : `Suspend access for this ${label}?`,
            )
          )
            event.preventDefault();
        }}
      >
        <input
          type="hidden"
          name="operation"
          value={suspended ? "reactivate" : "suspend"}
        />
        <label>
          {suspended ? "Reactivation note (optional)" : "Reason for suspension"}
          <textarea
            name="reason"
            rows={2}
            maxLength={300}
            required={!suspended}
          />
        </label>
        <AdminButton
          className={suspended ? "secondary" : "admin-danger-button"}
          disabled={pending}
        >
          {suspended ? "Reactivate" : "Suspend access"}
        </AdminButton>
      </form>
      {state.message && (
        <p
          role="status"
          className={state.success ? "admin-success" : "admin-error"}
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
