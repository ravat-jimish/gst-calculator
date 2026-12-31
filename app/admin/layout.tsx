import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@/features/admin/admin.css";

export const metadata: Metadata = {
  title: "LekhaVahi Admin",
  robots: { index: false, follow: false },
};
export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
