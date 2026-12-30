"use client";

import { useRef, useState } from "react";
import { useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { permits } from "./permissions";
import { requestFile, saveFile } from "@/features/exports/client";
import type { FileAction, Filters } from "@/features/exports/contract";
import { printFinancialReport } from "@/features/reports/print-financial-report";
import { authorizeEmail } from "./export-actions";

export function useExportPermission(businessId?: string) {
  const ledger = useLedger();
  const toast = useToast();
  const id = businessId ?? ledger.workspaceSelection?.businessId;
  const access = id ? ledger.access[id] : undefined;
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  function can(permission: string) {
    return permits(access, permission);
  }

  async function run(
    permission: string,
    perform: () => void | Promise<void>,
    generatorPermission?: string,
  ) {
    if (!id || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const error = await authorizeEmail(id, permission, generatorPermission);
      if (error) {
        toast(error, "error");
        return;
      }
      await perform();
    } catch {
      toast("Could not complete the export. Try again.", "error");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function file(
    feature: string,
    action: FileAction,
    filters: Filters,
    generator = false,
  ) {
    if (!id || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await requestFile(id, {
        kind: "report",
        feature,
        action,
        filters,
        generator,
      });
      if (action === "print") printFinancialReport(result);
      else saveFile(result);
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "Could not complete the export. Try again.",
        "error",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { can, run, file, busy };
}
