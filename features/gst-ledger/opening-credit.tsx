"use client";

import { startTransition, useRef, useState } from "react";
import { WalletCards, X } from "lucide-react";
import { LoadingLabel } from "@/app/loading-indicator";
import { saveOpeningCredit } from "./gst-actions";
import type { PeriodKind } from "@/lib/period";
import { useLedgerAction } from "@/features/workspace/use-ledger-action";

type OpeningCreditProps = {
  businessId: string;
  month: string;
  period: PeriodKind;
  values: { igst: string; cgst: string; state: string };
};

export function OpeningCreditDialog({
  periodLabel,
  ...props
}: OpeningCreditProps & { periodLabel: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [formVersion, setFormVersion] = useState(0);

  return (
    <>
      <button
        type="button"
        className="secondary button-with-icon opening-credit-trigger"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <WalletCards aria-hidden /> Opening credit
      </button>
      <dialog
        ref={dialog}
        className="workspace-dialog opening-credit-dialog"
        aria-labelledby="opening-credit-title"
        aria-describedby="opening-credit-period"
        onClose={() => setFormVersion((version) => version + 1)}
      >
        <div className="workspace-dialog-heading">
          <h2 id="opening-credit-title">Opening credit</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close opening credit"
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        <p id="opening-credit-period" className="muted">
          Carried-forward input tax credit for {periodLabel}.
        </p>
        <OpeningCreditForm
          key={formVersion}
          {...props}
          onSaved={() => dialog.current?.close()}
        />
      </dialog>
    </>
  );
}

function OpeningCreditForm({
  businessId,
  month,
  period,
  values,
  onSaved,
}: OpeningCreditProps & { onSaved: () => void }) {
  const [error, action, pending] = useLedgerAction(
    saveOpeningCredit.bind(null, businessId, month, period),
    "Opening credit saved.",
    onSaved,
  );
  return (
    <form
      className="stack opening-credit-form"
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        startTransition(() => action(values));
      }}
    >
      <div className="opening-credit-fields">
        {(
          [
            ["igst", "IGST"],
            ["cgst", "CGST"],
            ["state", "SGST / UTGST"],
          ] as const
        ).map(([head, label]) => (
          <label key={head}>
            {label} (₹)
            <input
              name={head}
              type="number"
              inputMode="decimal"
              min="0"
              max="999999999999.99"
              step="0.01"
              defaultValue={values[head]}
            />
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={pending}>
        <LoadingLabel pending={pending} label="Saving opening credit…">
          Save opening credit
        </LoadingLabel>
      </button>
    </form>
  );
}
