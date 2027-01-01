"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { Spinner } from "@/app/loading-indicator";

function LinkProgress() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="admin-link-progress" aria-hidden="true">
      <Spinner />
    </span>
  ) : null;
}

export function AdminLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <LinkProgress />
    </Link>
  );
}
