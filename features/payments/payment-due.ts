import { validDate } from "@/lib/period";

export const dueSoonDays = 7;
export const dueLabels = {
  overdue: "Overdue",
  today: "Due today",
  soon: "Due in the next 7 days",
  later: "Due later",
  undated: "No due date",
} as const;

export function paymentDueStatus(
  dueDate: string | undefined,
  today: string,
): keyof typeof dueLabels {
  const due = dueDate ? validDate(dueDate) : null;
  const current = validDate(today);
  if (!due || !current) return "undated";
  const days = (+due - +current) / 86_400_000;
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days <= dueSoonDays ? "soon" : "later";
}
