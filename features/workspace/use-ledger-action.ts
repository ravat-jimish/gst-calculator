"use client";

import { useActionState } from "react";
import { unstable_rethrow } from "next/navigation";
import { useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import type { LedgerWrite } from "@/lib/ledger-data";

export function useLedgerAction(
  write: (form: FormData) => Promise<LedgerWrite>,
  success: string,
  onSaved?: () => void,
) {
  const showToast = useToast();
  const { commit, navigate, rememberWorkspace } = useLedger();
  return useActionState(async (_: string, form: FormData) => {
    let result: LedgerWrite;
    try {
      result = await write(form);
    } catch (error) {
      unstable_rethrow(error);
      const message =
        "Could not confirm the save. Check your connection and try again.";
      showToast(message, "error");
      return message;
    }
    if (typeof result === "string") {
      showToast(result, "error");
      return result;
    }
    commit(result.change);
    onSaved?.();
    showToast(success);
    if (result.selection) rememberWorkspace(result.selection);
    if (result.destination) navigate(result.destination);
    return "";
  }, "");
}
