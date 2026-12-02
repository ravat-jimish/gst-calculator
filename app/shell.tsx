"use client";

import { Building2, ChartNoAxesCombined, CircleUserRound, ClipboardList, LayoutDashboard, Menu, Printer, ReceiptIndianRupee, Settings, ShoppingBag, X } from "lucide-react";
import Image from "next/image";
import PublicLink from "next/link";
import { LedgerLink as Link, useLedger } from "./ledger-context";
import { useRef } from "react";
import type { PeriodKind } from "../lib/period";
import { viewLabels, viewUrl, type SettingsSection, type View } from "../lib/views";
import { SignOut } from "./forms";
import { privacyPath, termsPath } from "../lib/legal";
import { appPath } from "../lib/app-path";
import { version } from "../package.json";

const icons = {
  dashboard: LayoutDashboard,
  sales: ReceiptIndianRupee,
  purchases: ShoppingBag,
  gst: ClipboardList,
  reports: ChartNoAxesCombined,
  settings: Settings,
};

type Business = { id: string; name: string; gstin: string };

export function Brand({ compact = false }: { compact?: boolean }) {
  if (compact) return <span className="brand">
    <Image src={appPath("/gst-ledger-icon.webp")} width={34} height={34} alt="" unoptimized />
    GST Ledger
  </span>;

  return <span className="brand-wordmark">
    <Image src={appPath("/gst-ledger-logo.webp")} width={512} height={512} alt="GST Ledger" unoptimized />
  </span>;
}

export function Shell({ businesses, business, view, month, period, settingsSection }: {
  businesses: Business[];
  business?: Business;
  view: View;
  month: string;
  period: PeriodKind;
  settingsSection: SettingsSection;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const { navigate } = useLedger();

  return <>
    <header className="topbar">
      <div className="container bar-content">
        <div className="header-group">
          <button type="button" className="icon-button" aria-label="Open menu" aria-haspopup="dialog"
            onClick={() => drawer.current?.showModal()}><Menu aria-hidden /></button>
          <Link href={viewUrl("dashboard", business?.id, month, undefined, period)} className="brand-link"><Brand compact /></Link>
        </div>
        <div className="header-group">
          <Link className="icon-button profile-button" href={viewUrl("settings", business?.id, month, undefined, period)}
            aria-label="Profile" title="Profile"><CircleUserRound aria-hidden /></Link>
          <SignOut />
        </div>
      </div>
    </header>

    <dialog ref={drawer} className="drawer" aria-labelledby="drawer-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) drawer.current?.close();
      }}>
      <div className="drawer-content">
        <div className="drawer-heading">
          <h2 id="drawer-title">Menu</h2>
          <button type="button" className="icon-button" aria-label="Close menu"
            onClick={() => drawer.current?.close()}><X aria-hidden /></button>
        </div>
        {business ? <div className="business-switch">
          <Building2 aria-hidden />
          <div>
            <label htmlFor="drawer-business">Active business</label>
            <select id="drawer-business" value={business.id} onChange={(event) => {
              navigate(viewUrl(view, event.target.value, month, settingsSection, period));
              drawer.current?.close();
            }}>
              {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <span className="gstin">{business.gstin}</span>
          </div>
        </div> : <Link className="nav-link" href={viewUrl("settings", "", month, "business", period)} onClick={() => drawer.current?.close()}>
          <Building2 aria-hidden /> Add a business
        </Link>}
        <nav aria-label="Main navigation">
          {(Object.keys(viewLabels) as View[]).map((destination) => {
            const Icon = icons[destination];
            return <Link key={destination} className="nav-link"
              aria-current={view === destination ? "page" : undefined}
              href={viewUrl(destination, business?.id, month, undefined, period)} onClick={() => drawer.current?.close()}>
              <Icon aria-hidden /> {viewLabels[destination]}
            </Link>;
          })}
        </nav>
        <footer className="drawer-footer">
          <nav className="legal-links" aria-label="Legal documents">
            <PublicLink href={privacyPath} onClick={() => drawer.current?.close()}>Privacy Policy</PublicLink>
            <PublicLink href={termsPath} onClick={() => drawer.current?.close()}>Terms and Conditions</PublicLink>
          </nav>
          <small>Version {version}</small>
        </footer>
      </div>
    </dialog>
  </>;
}

export function PrintReport() {
  return <button className="secondary button-with-icon" type="button" onClick={() => window.print()}>
    <Printer aria-hidden /> Print report
  </button>;
}
