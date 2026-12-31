import type { ReactNode } from "react";
import { requireAdmin } from "@/features/admin/access";
import { AdminNavigation } from "@/features/admin/navigation";
import { AdminSignOut } from "@/features/admin/auth-forms";
import { BrandMark } from "@/app/brand-mark";

export default async function Layout({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="admin-shell">
      <aside className="admin-nav">
        <div className="admin-brand">
          <BrandMark />
          <strong>
            LekhaVahi <span>Admin</span>
          </strong>
        </div>
        <AdminNavigation access={user.access} />
      </aside>
      <div className="admin-content">
        <header className="admin-top">
          <div>
            <strong>{user.name}</strong>
            <small>{user.access.label}</small>
          </div>
          <AdminSignOut />
        </header>
        <main className="admin-main">{children}</main>
      </div>
    </div>
  );
}
