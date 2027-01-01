"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Spinner } from "@/app/loading-indicator";

export function AdminButton({
  pending,
  label = "Saving…",
  disabled,
  children,
  ...props
}: ComponentProps<"button"> & { pending?: boolean; label?: string }) {
  const form = useFormStatus();
  const busy = pending || form.pending;
  return (
    <button {...props} disabled={disabled || busy} aria-busy={busy}>
      <span aria-live="polite" className={busy ? "loading-label" : undefined}>
        {busy ? (
          <>
            <Spinner /> {label}
          </>
        ) : (
          children
        )}
      </span>
    </button>
  );
}
