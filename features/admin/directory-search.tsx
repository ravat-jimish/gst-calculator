"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { appPath } from "@/lib/app-path";
import { AdminButton } from "./admin-button";
import { AdminLink } from "./admin-link";

export function DirectorySearch({
  query,
  placeholder,
  status = "all",
  path,
}: {
  query: string;
  placeholder: string;
  status?: string;
  path: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="admin-search"
      action={appPath(path)}
      method="get"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const form = new FormData(event.currentTarget);
        const params = new URLSearchParams({
          q: String(form.get("q") ?? ""),
          status: String(form.get("status") ?? "all"),
        });
        startTransition(() => router.push(path + "?" + params));
      }}
    >
      <input
        name="q"
        type="search"
        defaultValue={query}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <select name="status" aria-label="Account status" defaultValue={status}>
        <option value="all">All statuses</option>
        <option value="active">Active</option>
        <option value="suspended">Suspended</option>
      </select>
      <AdminButton type="submit" pending={pending} label="Searching…">
        Search
      </AdminButton>
      {(query || status !== "all") && (
        <AdminLink className="admin-button-link" href={path}>
          Reset
        </AdminLink>
      )}
    </form>
  );
}
