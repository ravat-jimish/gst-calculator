"use client";

import { todayInIndia } from "@/lib/period";
import type { InitialPayment } from "./initial-payment";

export function InitialPaymentFields({
  value,
  onChange,
  purchase,
}: {
  value: InitialPayment;
  onChange: (value: InitialPayment) => void;
  purchase: boolean;
}) {
  return (
    <div className="stack">
      <label>
        Payment status
        <select
          name="paymentStatus"
          value={value.status}
          onChange={(event) =>
            onChange({ ...value, status: event.target.value })
          }
        >
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partially paid</option>
          <option value="paid">Fully paid</option>
        </select>
      </label>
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
