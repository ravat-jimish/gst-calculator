import { appPath } from "@/lib/app-path";
import { matchWorkspacePath } from "@/lib/views";
import type { PeriodKind } from "@/lib/period";

export type WorkspaceSelection = {
  businessId?: string;
  month?: string;
  period?: PeriodKind;
};

export function readWorkspacePath(pathname: string | null) {
  const base = appPath();
  const path =
    (pathname === base || pathname?.startsWith(base + "/")
      ? pathname.slice(base.length)
      : (pathname ?? "")
    ).replace(/\/$/, "") || "/";
  return { path, route: matchWorkspacePath(path) };
}

export function workspaceActionQuery(params: URLSearchParams) {
  const keys = [
    "business",
    "month",
    "period",
    "view",
    "section",
    "invoiceSection",
    "startInvoice",
    "invoiceType",
    "drafts",
    "recordPayment",
    "openOnly",
    "details",
    "edit",
    "security",
  ];
  const query = new URLSearchParams(params);
  for (const key of keys) query.delete(key);
  return query;
}

export function readWorkspaceSelection(ownerId: string): WorkspaceSelection {
  try {
    const saved: unknown = JSON.parse(
      window.localStorage.getItem("gst-workspace:" + ownerId) ?? "null",
    );
    if (saved && typeof saved === "object") {
      const { businessId, month, period } = saved as WorkspaceSelection;
      return {
        businessId: typeof businessId === "string" ? businessId : undefined,
        month: typeof month === "string" ? month : undefined,
        period: typeof period === "string" ? period : undefined,
      };
    }
  } catch {
    // Continue with the current session when browser storage is unavailable.
  }
  return {};
}

export function writeWorkspaceSelection(
  ownerId: string,
  value: WorkspaceSelection,
) {
  try {
    window.localStorage.setItem(
      "gst-workspace:" + ownerId,
      JSON.stringify(value),
    );
  } catch {
    // The selection stays available in memory.
  }
}
