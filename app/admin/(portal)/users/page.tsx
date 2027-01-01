import { AdminLink as Link } from "@/features/admin/admin-link";
import { requireAdmin } from "@/features/admin/access";
import { db } from "@/lib/db";
import {
  directoryFilters,
  DirectoryPagination,
  DirectorySearch,
  pageSize,
  StatusBadge,
  type DirectoryParams,
} from "@/features/admin/directory";
import { phoneOnlyEmailSuffix } from "@/lib/phone";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<DirectoryParams>;
}) {
  await requireAdmin("users:read");
  const { query, page, status } = directoryFilters(await searchParams);
  const where = {
    ...(status === "all"
      ? {}
      : { suspendedAt: status === "active" ? null : { not: null } }),
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" as const } },
            { email: { contains: query, mode: "insensitive" as const } },
            { phoneNumber: { contains: query } },
            { contactPhone: { contains: query } },
          ],
        }
      : {}),
  };
  const [users, total, active, suspended] = await Promise.all([
    db.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        phoneNumber: true,
        emailVerified: true,
        phoneNumberVerified: true,
        suspendedAt: true,
        createdAt: true,
        _count: { select: { businesses: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.user.count({ where }),
    db.user.count({ where: { suspendedAt: null } }),
    db.user.count({ where: { suspendedAt: { not: null } } }),
  ]);
  return (
    <>
      <h1>Users</h1>
      <div className="admin-metrics">
        <div className="admin-card">
          <span>Registered users</span>
          <strong>{active + suspended}</strong>
        </div>
        <div className="admin-card">
          <span>Active</span>
          <strong>{active}</strong>
        </div>
        <div className="admin-card">
          <span>Suspended</span>
          <strong>{suspended}</strong>
        </div>
      </div>
      <DirectorySearch
        query={query}
        status={status}
        path="/admin/users"
        placeholder="Search users"
      />
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Contact</th>
              <th>Businesses</th>
              <th>Verification</th>
              <th>Status</th>
              <th>Joined</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>
                  {user.email.endsWith(phoneOnlyEmailSuffix)
                    ? user.phoneNumber || "—"
                    : user.email}
                </td>
                <td>{user._count.businesses}</td>
                <td>
                  {user.emailVerified || user.phoneNumberVerified
                    ? "Verified"
                    : "Pending"}
                </td>
                <td>
                  <StatusBadge suspended={!!user.suspendedAt} />
                </td>
                <td>{user.createdAt.toLocaleDateString("en-IN")}</td>
                <td>
                  <Link
                    className="admin-button-link"
                    href={`/admin/users/${encodeURIComponent(user.id)}`}
                  >
                    View
                  </Link>
                </td>
              </tr>
            ))}
            {!users.length && (
              <tr>
                <td colSpan={7}>No users found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <DirectoryPagination
        page={page}
        total={total}
        query={query}
        status={status}
        path="/admin/users"
      />
    </>
  );
}
