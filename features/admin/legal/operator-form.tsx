"use client";

import { useActionState } from "react";
import type { LegalProfile } from "@/generated/prisma/client";
import { AdminButton } from "../admin-button";
import { saveProfile } from "./actions";

const fields = [
  ["operator", "Legal operator name"],
  ["address", "Full postal address"],
  ["grievancePhone", "Grievance phone"],
  ["officer", "Grievance officer"],
  ["email", "Grievance email"],
  ["market", "Customer countries"],
  ["plans", "Launch plans"],
] as const;

export function OperatorForm({
  profile,
  canEdit,
}: {
  profile: LegalProfile;
  canEdit: boolean;
}) {
  const [result, action] = useActionState(saveProfile, {
    message: "",
    success: false,
  });
  return (
    <form className="admin-card admin-form" action={action}>
      <input type="hidden" name="revision" value={profile.revision} />
      <div className="legal-grid">
        {fields.map(([name, label]) => (
          <label key={name}>
            {label}
            <input
              type={
                name === "email"
                  ? "email"
                  : name === "grievancePhone"
                    ? "tel"
                    : "text"
              }
              name={name}
              defaultValue={profile[name]}
              readOnly={!canEdit}
              maxLength={500}
              required={name !== "email" && name !== "officer"}
            />
          </label>
        ))}
      </div>
      {(!profile.email ||
        !profile.officer ||
        profile.address === "Ahmedabad") && (
        <p className="admin-muted">
          Complete the postal address, grievance officer and email before
          finalising the documents.
        </p>
      )}
      {canEdit && <AdminButton>Save operator details</AdminButton>}
      {result.message && (
        <p
          role="status"
          className={result.success ? "admin-success" : "admin-error"}
        >
          {result.message}
        </p>
      )}
    </form>
  );
}
