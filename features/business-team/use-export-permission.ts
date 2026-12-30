"use client";

import { useRef, useState } from "react";
import { useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { permits } from "./permissions";
import { authorizeExport } from "./export-actions";

export function useExportPermission(businessId?: string) {
  const ledger = useLedger();
  const toast = useToast();
  const id = businessId ?? ledger.workspaceSelection?.businessId;
  const access = id ? ledger.access[id] : undefined;
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  function can(permission: string) {
    return Boolean(
      id && (access ? permits(access, permission) : ledger.businesses.has(id)),
    );
  }

  async function run(
    permission: string,
    perform: () => void | Promise<void>,
    amount = 1,
    generatorPermission?: string,
  ) {
    if (!id || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const error = await authorizeExport(
        id,
        permission,
        amount,
        generatorPermission,
      );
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
  return { can, run, busy };
}
