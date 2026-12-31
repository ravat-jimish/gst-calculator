"use client";

import { startTransition } from "react";

import { LedgerLink as Link } from "@/app/ledger-context";
import { LoadingLabel } from "@/app/loading-indicator";
import {
  businessConstitutions,
  gstinPattern,
  type BusinessDetails,
} from "@/lib/business";
import type { PeriodKind } from "@/lib/period";
import { useLedgerAction } from "@/features/workspace/use-ledger-action";
import { saveBusiness } from "./settings-actions";

export function BusinessForm({
  month,
  period,
  fromSettings = false,
  activeBusinessId = "",
  business,
  cancelHref,
}: {
  month: string;
  period: PeriodKind;
  fromSettings?: boolean;
  activeBusinessId?: string;
  business?: BusinessDetails;
  cancelHref?: string;
}) {
  const [error, action, pending] = useLedgerAction(
    saveBusiness.bind(null, {
      month,
      period,
      fromSettings,
      activeBusinessId,
      editingId: business?.id,
    }),
    business ? "Business updated." : "Business added.",
  );
  return (
    <form
      action={action}
      className={fromSettings ? "stack settings-form" : "stack"}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        startTransition(() => action(values));
      }}
    >
      <label>
        Business name
        <input
          name="name"
          defaultValue={business?.name}
          required
          maxLength={100}
        />
      </label>
      <label>
        GSTIN
        <input
          name="gstin"
          defaultValue={business?.gstin}
          required
          minLength={15}
          maxLength={15}
          pattern={gstinPattern}
          title="Enter a 15-character GSTIN, such as 24ABCDE1234F1Z5."
          autoCapitalize="characters"
          spellCheck={false}
        />
      </label>
      <label>
        <span>
          Owner or contact name{" "}
          <span className="muted optional">(optional)</span>
        </span>
        <input
          name="ownerName"
          defaultValue={business?.ownerName ?? ""}
          maxLength={100}
        />
      </label>
      <label>
        <span>
          Business address{" "}
          {business && <span className="muted optional">(optional)</span>}
        </span>
        <textarea
          name="address"
          required={!business}
          defaultValue={business?.address ?? ""}
          autoComplete="street-address"
          maxLength={500}
          rows={3}
        />
      </label>
      <label>
        <span>
          Business type <span className="muted optional">(optional)</span>
        </span>
        <select name="constitution" defaultValue={business?.constitution ?? ""}>
          <option value="">Select a business type</option>
          {businessConstitutions.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {business ? (
        <div className="profile-actions">
          <button disabled={pending}>
            <LoadingLabel pending={pending} label="Saving changes…">
              Save changes
            </LoadingLabel>
          </button>
          {cancelHref && (
            <Link className="secondary home-link" href={cancelHref}>
              Cancel
            </Link>
          )}
        </div>
      ) : (
        <button disabled={pending}>
          <LoadingLabel pending={pending} label="Adding business…">
            Add business
          </LoadingLabel>
        </button>
      )}
    </form>
  );
}
