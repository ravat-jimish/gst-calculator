"use client";

import { AdminLink as Link } from "@/features/admin/admin-link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  ClipboardList,
  ListChecks,
  LibraryBig,
  CreditCard,
  Scale,
} from "lucide-react";
import {
  hasAdminPermission,
  type AdminPermission,
  type RoleAccess,
} from "./permissions";

const items: {
  href: string;
  label: string;
  Icon: typeof LayoutDashboard;
  permission: AdminPermission;
}[] = [
  {
    href: "/admin",
    label: "Overview",
    Icon: LayoutDashboard,
    permission: "overview:read",
  },
  {
    href: "/admin/users",
    label: "Users",
    Icon: Users,
    permission: "users:read",
  },
  {
    href: "/admin/businesses",
    label: "Businesses",
    Icon: Building2,
    permission: "businesses:read",
  },
  {
    href: "/admin/administrators",
    label: "Administrators",
    Icon: ShieldCheck,
    permission: "administrators:manage",
  },
  {
    href: "/admin/incidents",
    label: "Security incidents",
    Icon: ShieldAlert,
    permission: "administrators:manage",
  },
  {
    href: "/admin/roles",
    label: "Roles & permissions",
    Icon: KeyRound,
    permission: "roles:manage",
  },
  {
    href: "/admin/features",
    label: "Permission master",
    Icon: ListChecks,
    permission: "roles:manage",
  },
  {
    href: "/admin/business-catalogue",
    label: "Business catalogue",
    Icon: LibraryBig,
    permission: "business_catalogue:read",
  },
  {
    href: "/admin/plans",
    label: "Subscription plans",
    Icon: CreditCard,
    permission: "plans:read",
  },
  {
    href: "/admin/legal",
    label: "Legal & Privacy",
    Icon: Scale,
    permission: "legal:read",
  },
  {
    href: "/admin/audit",
    label: "Audit history",
    Icon: ClipboardList,
    permission: "audit:read",
  },
];

export function AdminNavigation({ access }: { access: RoleAccess }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin navigation">
      {items
        .filter((item) => hasAdminPermission(access, item.permission))
        .map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={
              path === href ||
              (href !== "/admin" && path.startsWith(href + "/"))
                ? "page"
                : undefined
            }
          >
            <Icon aria-hidden="true" />
            {label}
          </Link>
        ))}
    </nav>
  );
}
