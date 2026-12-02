import type { PeriodKind } from "./period";

export const viewLabels = {
  dashboard: "Dashboard",
  sales: "Sales",
  purchases: "Purchases",
  gst: "GST Summary",
  reports: "Reports",
  settings: "Settings",
};

export type View = keyof typeof viewLabels;

export const settingsLabels = { profile: "Profile", business: "Business", security: "Security" };
export type SettingsSection = keyof typeof settingsLabels;

export function viewUrl(view: View, business = "", month = "", section?: SettingsSection, period: PeriodKind = "monthly") {
  const params = new URLSearchParams({ view });
  if (business) params.set("business", business);
  if (month) params.set("month", month);
  if (period !== "monthly") params.set("period", period);
  if (view === "settings" && section) params.set("section", section);
  return `/?${params}`;
}

