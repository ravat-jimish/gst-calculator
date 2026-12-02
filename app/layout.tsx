import type { Metadata } from "next";
import type { ReactNode } from "react";
import { appPath } from "../lib/app-path";
import "./style.css";

export const metadata: Metadata = {
  title: "GST Ledger",
  icons: { icon: { url: appPath("/favicon.png"), type: "image/png", sizes: "96x96" } },
  description: "Track sales, purchases and estimated GST by registration.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
