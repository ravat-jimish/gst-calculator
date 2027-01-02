"use client";

import { todayInIndia } from "@/lib/period";
import type { InitialPayment } from "./initial-payment";
import { AccountSelector } from "./accounts/selector";

export function InitialPaymentFields({
  value,
  onChange,
  purchase,
  businessId,
  currency = "INR",
}: {
  value: InitialPayment;
  onChange: (value: InitialPayment) => void;
  purchase: boolean;
  businessId: string;
  currency?: string;
}) {
  return (
    <div className="stack">
      <label>
        Payment status
        <select
          name="paymentStatus"
          value={value.status}
          onChange={(event) =>
            onChange({
              ...value,
              status: event.target.value,
              accountId: event.target.value === "unpaid" ? "" : value.accountId,
            })
          }
        >
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partially paid</option>
          <option value="paid">Fully paid</option>
        </select>
      </label>
      {value.status !== "unpaid" && (
        <AccountSelector
          businessId={businessId}
          currency={currency}
          outgoing={purchase}
          value={value.accountId ?? ""}
          onChange={(accountId) => onChange({ ...value, accountId })}
        />
      )}
      {value.status === "partial" && (
        <label>
          {purchase ? "Amount already paid" : "Amount already received"}
          <input
            name="paymentAmount"
            type="number"
            min="0.01"
            step="0.01"
            required
            value={value.amount}
            onChange={(event) =>
              onChange({ ...value, amount: event.target.value })
            }
          />
        </label>
      )}
      {value.status !== "unpaid" && (
        <label>
          {purchase ? "Date paid" : "Date received"}
          <input
            name="paymentDate"
            type="date"
            max={todayInIndia()}
            required
            value={value.date}
            onChange={(event) =>
              onChange({ ...value, date: event.target.value })
            }
          />
        </label>
      )}
    </div>
  );
}
