import type { ReactNode } from "react";
import { BrandMark } from "@/app/brand-mark";

export function AdminAuthFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="admin-auth-screen">
      <section className="admin-auth-card">
        <div className="admin-brand">
          <BrandMark />
          <strong>
            LekhaVahi <span>Admin</span>
          </strong>
        </div>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}
