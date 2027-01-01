"use client";

import { AdminButton } from "@/features/admin/admin-button";

import { useActionState } from "react";
import type { RoleOption } from "./permissions";
import { createAdministrator } from "./actions";

export function CreateAdminForm({ roles }: { roles: RoleOption[] }) {
  const [message, action, pending] = useActionState(createAdministrator, "");
  return (
    <form action={action} className="admin-form">
      <h2>Add administrator</h2>
      <div className="admin-form-grid">
        <label>
          Full name
          <input name="name" required maxLength={100} />
        </label>
        <label>
          Verified email address
          <input name="email" type="email" required maxLength={254} />
        </label>
        <label>
          Initial password
          <input
            name="password"
            type="password"
            minLength={12}
            maxLength={128}
            autoComplete="new-password"
            required
          />
        </label>
        <label>
          Role
          <select name="role" defaultValue="administrator">
            {roles.map((role) => (
              <option key={role.key} value={role.key}>
                {role.label}
              </option>
            ))}
          </select>
        </label>
        <AdminButton pending={pending} label="Creating…">
          {"Create administrator"}
        </AdminButton>
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
