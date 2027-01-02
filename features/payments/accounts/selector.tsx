"use client";

import { useLedger } from "@/app/ledger-context";

export function AccountSelector({
  businessId,
  currency,
  outgoing,
  value,
  onChange,
}: {
  businessId: string;
  currency: string;
  outgoing: boolean;
  value?: string;
  onChange?: (id: string) => void;
}) {
  const accounts = useLedger()
    .paymentAccounts.get(businessId)
    ?.filter((account) => !account.archived && account.currency === currency);
  if (!accounts?.length) return null;
  return (
    <label>
      {outgoing ? "Debit from" : "Credit to"}
      <select
        name="paymentAccount"
        required
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
      >
        <option value="">Select account</option>
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
          </option>
        ))}
      </select>
    </label>
  );
}
