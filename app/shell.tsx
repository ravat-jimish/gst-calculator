"use client";

import { useToast } from "./toast";

import { Building2, ChartNoAxesCombined, ChevronDown, CircleUserRound, ClipboardList, FilePlus2, FileText, LayoutDashboard, Menu, Package, Printer, ReceiptIndianRupee, Wallet, Settings, ShoppingBag, UsersRound, X } from "lucide-react";
import Image from "next/image";
import PublicLink from "next/link";
import { LedgerLink as Link, useLedger } from "./ledger-context";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
};

const gstViews = ["sales", "purchases", "gst"] as const;
type DrawerSection = "gst" | "invoice";

const invoiceIcons = { create: FileText, configure: Settings };
const invoiceDrawerSections = ["create", "configure"] as const;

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
  const customersActive = view === "invoice" && invoiceSection === "customers";
  const suppliersActive = view === "invoice" && invoiceSection === "suppliers";
  const activeSection = view === "invoice" && !customersActive && !suppliersActive ? "invoice"
    : gstViews.some((destination) => destination === view) ? "gst" : undefined;
  const drawer = useRef<HTMLDialogElement>(null);
  const [openSection, setOpenSection] = useState<DrawerSection | undefined>(activeSection);
  useEffect(() => { if (activeSection) setOpenSection(activeSection); }, [activeSection]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => { if (desktop.matches) drawer.current?.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  const showToast = useToast();
  const { navigate } = useLedger();
  const closeDrawer = () => drawer.current?.close();
  const toggleSection = (section: DrawerSection) => setOpenSection((current) => current === section ? undefined : section);

  const navigation = (surface: "sidebar" | "drawer") => (
      <div className="drawer-content">
        {surface === "drawer" && <div className="drawer-heading">
          <h2 id="drawer-title">Menu</h2>
          <button type="button" className="icon-button" aria-label="Close menu"
            onClick={() => drawer.current?.close()}><X aria-hidden /></button>
        </div>}
        {business ? <div className="business-switch">
          <Building2 aria-hidden />
          <div>
            <label htmlFor={`${surface}-business`}>Active business</label>
            <select id={`${surface}-business`} value={business.id} onChange={(event) => {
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
          <DrawerGroup id={`${surface}-gst-links`} label="GST Ledger" icon={<Wallet aria-hidden />}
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
          <DrawerGroup id={`${surface}-invoice-links`} label="Invoice Builder" icon={<FilePlus2 aria-hidden />}
            open={openSection === "invoice"} onToggle={() => toggleSection("invoice")}>
            {invoiceDrawerSections.map((section) => {
              const Icon = invoiceIcons[section];
              return <li key={section}>
                <Link className="nav-link" aria-current={view === "invoice" && (invoiceSection ?? "create") === section ? "page" : undefined}
                  href={invoiceSectionUrl(section, business?.id, month, period)} onNavigate={section === "create" ? onInvoiceList : undefined} onClick={closeDrawer}>
                  <Icon aria-hidden /> {invoiceSectionLabels[section]}
                </Link>
              </li>;
            })}
          </DrawerGroup>
          <Link className="nav-link" aria-current={customersActive ? "page" : undefined}
            href={invoiceSectionUrl("customers", business?.id, month, period)} onClick={closeDrawer}>
            <UsersRound aria-hidden /> {invoiceSectionLabels.customers}
          </Link>
          <Link className="nav-link" aria-current={suppliersActive ? "page" : undefined}
            href={invoiceSectionUrl("suppliers", business?.id, month, period)} onClick={closeDrawer}>
            <Building2 aria-hidden /> {invoiceSectionLabels.suppliers}
          </Link>
          <Link className="nav-link" aria-current={view === "items" ? "page" : undefined}
            href={viewUrl("items", business?.id, month, undefined, period)} onClick={closeDrawer}>
            <Package aria-hidden /> Items
          </Link>
          <Link className="nav-link" aria-current={view === "payments" || view === "payment-history" ? "page" : undefined}
            href={viewUrl("payments", business?.id, month, undefined, period)} onClick={closeDrawer}>
            <ReceiptIndianRupee aria-hidden /> Payments
          </Link>
          <Link className="nav-link" aria-current={view === "reports" ? "page" : undefined}
            href={viewUrl("reports", business?.id, month, undefined, period)} onClick={closeDrawer}>
            <ChartNoAxesCombined aria-hidden /> Reports
          </Link>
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
  );

  return <>
    <header className="topbar workspace-topbar">
      <div className="container bar-content">
        <div className="header-group">
          <button type="button" className="icon-button mobile-menu-toggle" aria-label="Open menu" aria-haspopup="dialog"
            onClick={() => {
              setOpenSection(activeSection);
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
    <aside className="desktop-sidebar" aria-label="Sidebar">{navigation("sidebar")}</aside>
    <dialog ref={drawer} className="drawer" aria-labelledby="drawer-title"
      onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
      {navigation("drawer")}
    </dialog>
  </>;
}

function DrawerGroup({ id, label, icon, open, onToggle, children }: {
  id: string; label: string; icon: ReactNode; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  return <div>
    <button type="button" className="nav-link drawer-group-toggle" aria-controls={id} aria-expanded={open} onClick={onToggle}>
      {icon} {label} <ChevronDown className="drawer-group-chevron" aria-hidden />
    </button>
    <ul className="drawer-group-links" id={id} hidden={!open}>{children}</ul>
  </div>;
}

export function PrintReport() {
  return <button className="secondary button-with-icon" type="button" onClick={() => window.print()}>
    <Printer aria-hidden /> Print report
  </button>;
}
