import localFont from "next/font/local";
import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { appPath } from "../lib/app-path";
import { paletteVariables } from "../lib/palette";
import { LedgerBackdrop } from "./ledger-backdrop";
import { ToastProvider } from "./toast";
import "./theme.css";
import "./style.css";
import "@/features/inventory/barcodes/barcode.css";

const manrope = localFont({ src: "./fonts/manrope-latin.woff2", weight: "200 800", display: "swap", variable: "--font-manrope" });

export const metadata: Metadata = {
  title: "ArthDesk",
  icons: {
    icon: [
      { url: appPath("/favicon-16.png"), type: "image/png", sizes: "16x16" },
      { url: appPath("/favicon-32.png"), type: "image/png", sizes: "32x32" },
      { url: appPath("/favicon.png"), type: "image/png", sizes: "96x96" },
    ],
    apple: { url: appPath("/apple-touch-icon.png"), sizes: "180x180", type: "image/png" },
  },
  description: "Track sales, purchases and estimated GST by registration.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en-IN" className={manrope.variable} style={paletteVariables as CSSProperties}>
    <body>
      <LedgerBackdrop />
      <ToastProvider>{children}</ToastProvider>
    </body>
  </html>;
}
