import { appPath } from "@/lib/app-path";
import { inventoryPath } from "@/lib/views";
import type { PeriodKind } from "@/lib/period";

export type WorkspaceSelection = { businessId?: string; month?: string; period?: PeriodKind };

export function inventoryLocation(pathname: string | null) {
  const path = pathname?.replace(/\/$/, "");
  return path === inventoryPath || path === appPath(inventoryPath);
}

export function readWorkspaceSelection(ownerId: string): WorkspaceSelection {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem("gst-workspace:" + ownerId) ?? "null");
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

export function writeWorkspaceSelection(ownerId: string, value: WorkspaceSelection) {
  try {
    window.localStorage.setItem("gst-workspace:" + ownerId, JSON.stringify(value));
  } catch {
    // The selection stays available in memory.
  }
}
