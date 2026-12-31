import Link from "next/link";

export const pageSize = 50;
export type DirectoryParams = { q?: string; page?: string; status?: string };
export function directoryFilters(params: DirectoryParams) {
  const status =
    params.status === "active" || params.status === "suspended"
      ? params.status
      : "all";
  return {
    query: typeof params.q === "string" ? params.q.trim().slice(0, 100) : "",
    page: Math.min(100000, Math.max(1, Math.trunc(Number(params.page)) || 1)),
    status,
  };
}

export function DirectorySearch({
  query,
  placeholder,
  status = "all",
  path,
}: {
  query: string;
  placeholder: string;
  status?: string;
  path?: string;
}) {
  return (
    <form className="admin-search" method="get">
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
      <button type="submit">Search</button>
      {path && (query || status !== "all") && (
        <Link className="admin-button-link" href={path}>
          Reset
        </Link>
      )}
    </form>
  );
}

export function DirectoryPagination({
  page,
  total,
  query,
  path,
  status = "all",
}: {
  page: number;
  total: number;
  query: string;
  path: string;
  status?: string;
}) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  const url = (number: number) => ({
    pathname: path,
    query: {
      ...(query ? { q: query } : {}),
      ...(status !== "all" ? { status } : {}),
      ...(number > 1 ? { page: number } : {}),
    },
  });
  return (
    <div className="admin-pagination">
      <span>{total.toLocaleString("en-IN")} results</span>
      {page > 1 && <Link href={url(page - 1)}>Previous</Link>}
      <span>
        Page {page} of {last}
      </span>
      {page < last && <Link href={url(page + 1)}>Next</Link>}
    </div>
  );
}

export function StatusBadge({ suspended }: { suspended: boolean }) {
  return (
    <span
      className={`admin-status ${suspended ? "is-suspended" : "is-active"}`}
    >
      {suspended ? "Suspended" : "Active"}
    </span>
  );
}
