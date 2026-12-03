"use client";

import { useToast } from "./toast";

import { Building2, ChartNoAxesCombined, ChevronDown, CircleUserRound, ClipboardList, FilePlus2, FileText, LayoutDashboard, Menu, Printer, ReceiptIndianRupee, Wallet, Settings, ShoppingBag, UsersRound, X } from "lucide-react";
import Image from "next/image";
import PublicLink from "next/link";
import { LedgerLink as Link, useLedger } from "./ledger-context";
import { useRef, useState, type ReactNode } from "react";
import type { PeriodKind } from "../lib/period";
import { invoiceSectionLabels, invoiceSectionUrl, viewLabels, viewUrl, type InvoiceSection, type SettingsSection, type View } from "../lib/views";
import { SignOut } from "./forms";
import { privacyPath, termsPath } from "../lib/legal";
import { appPath } from "../lib/app-path";
import { version } from "../package.json";

const icons = {
  sales: ReceiptIndianRupee,
  purchases: ShoppingBag,
  gst: ClipboardList,
  reports: ChartNoAxesCombined,
};

const gstViews = ["sales", "purchases", "gst", "reports"] as const;
type DrawerSection = "gst" | "invoice";

const invoiceIcons = { create: FileText, configure: Settings, customers: UsersRound };

type Business = { id: string; name: string; gstin: string };

export function Brand() {
  return <span className="brand">
    <Image src={appPath("/gst-ledger-icon.webp")} width={36} height={36} alt="" unoptimized />
    <span>GST <span className="brand-accent">Ledger</span></span>
  </span>;
}

export function Shell({ businesses, business, view, month, period, settingsSection, invoiceSection, onInvoiceList }: {
  businesses: Business[];
  business?: Business;
  view: View;
  month: string;
  period: PeriodKind;
  settingsSection: SettingsSection;
  invoiceSection?: InvoiceSection;
  onInvoiceList?: () => void;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [openSection, setOpenSection] = useState<DrawerSection>();
  const showToast = useToast();
  const { navigate } = useLedger();
  const closeDrawer = () => drawer.current?.close();
  const toggleSection = (section: DrawerSection) => setOpenSection((current) => current === section ? undefined : section);

  return <>
    <header className="topbar">
      <div className="container bar-content">
        <div className="header-group">
          <button type="button" className="icon-button" aria-label="Open menu" aria-haspopup="dialog"
            onClick={() => {
              setOpenSection(view === "invoice" ? "invoice" : gstViews.some((destination) => destination === view) ? "gst" : undefined);
              drawer.current?.showModal();
            }}><Menu aria-hidden /></button>
          <Link href={viewUrl("dashboard", business?.id, month, undefined, period)} className="brand-link"><Brand /></Link>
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
              navigate(view === "invoice" && invoiceSection ? invoiceSectionUrl(invoiceSection, event.target.value, month, period)
                : viewUrl(view, event.target.value, month, settingsSection, period));
              drawer.current?.close();
              showToast("Active business changed.", "info");
            }}>
              {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <span className="gstin">{business.gstin}</span>
          </div>
        </div> : <Link className="nav-link" href={viewUrl("settings", "", month, "business", period)} onClick={() => drawer.current?.close()}>
          <Building2 aria-hidden /> Add a business
        </Link>}
        <nav aria-label="Main navigation">
          <Link className="nav-link" aria-current={view === "dashboard" ? "page" : undefined}
            href={viewUrl("dashboard", business?.id, month, undefined, period)} onClick={closeDrawer}>
            <LayoutDashboard aria-hidden /> Dashboard
          </Link>
          <DrawerGroup id="gst" label="GST Ledger" icon={<Wallet aria-hidden />}
            open={openSection === "gst"} onToggle={() => toggleSection("gst")}>
            {gstViews.map((destination) => {
              const Icon = icons[destination];
              return <li key={destination}>
                <Link className="nav-link" aria-current={view === destination ? "page" : undefined}
                  href={viewUrl(destination, business?.id, month, undefined, period)} onClick={closeDrawer}>
                  <Icon aria-hidden /> {viewLabels[destination]}
                </Link>
              </li>;
            })}
          </DrawerGroup>
          <DrawerGroup id="invoice" label="Invoice Builder" icon={<FilePlus2 aria-hidden />}
            open={openSection === "invoice"} onToggle={() => toggleSection("invoice")}>
            {(Object.keys(invoiceSectionLabels) as InvoiceSection[]).map((section) => {
              const Icon = invoiceIcons[section];
              return <li key={section}>
                <Link className="nav-link" aria-current={view === "invoice" && (invoiceSection ?? "create") === section ? "page" : undefined}
                  href={invoiceSectionUrl(section, business?.id, month, period)} onNavigate={section === "create" ? onInvoiceList : undefined} onClick={closeDrawer}>
                  <Icon aria-hidden /> {invoiceSectionLabels[section]}
                </Link>
              </li>;
            })}
          </DrawerGroup>
          <Link className="nav-link" aria-current={view === "settings" ? "page" : undefined}
            href={viewUrl("settings", business?.id, month, undefined, period)} onClick={closeDrawer}>
            <Settings aria-hidden /> Settings
          </Link>
        </nav>
        <footer className="drawer-footer">
          <nav className="legal-links" aria-label="Legal documents">
            <PublicLink href={privacyPath} onClick={() => drawer.current?.close()}>Privacy Policy</PublicLink>
            <span aria-hidden="true">·</span>
            <PublicLink href={termsPath} onClick={() => drawer.current?.close()}>Terms and Conditions</PublicLink>
          </nav>
          <small>Version {version}</small>
        </footer>
      </div>
    </dialog>
  </>;
}

function DrawerGroup({ id, label, icon, open, onToggle, children }: {
  id: DrawerSection; label: string; icon: ReactNode; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  const listId = "drawer-" + id + "-links";
  return <div>
    <button type="button" className="nav-link drawer-group-toggle" aria-controls={listId} aria-expanded={open} onClick={onToggle}>
      {icon} {label} <ChevronDown className="drawer-group-chevron" aria-hidden />
    </button>
    <ul className="drawer-group-links" id={listId} hidden={!open}>{children}</ul>
  </div>;
}

export function PrintReport() {
  return <button className="secondary button-with-icon" type="button" onClick={() => window.print()}>
    <Printer aria-hidden /> Print report
  </button>;
}
