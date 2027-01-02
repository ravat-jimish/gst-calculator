"use client";

import {
  permits,
  reportPermissions,
} from "@/features/business-team/permissions";
import { brandName } from "@/lib/brand";
import { InstallAction } from "@/features/pwa/install";
import { useToast } from "./toast";

import {
  Building2,
  ChartNoAxesCombined,
  CircleUserRound,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptIndianRupee,
  Scale,
  ShieldCheck,
  Wallet,
  Settings,
  UsersRound,
  X,
} from "lucide-react";
import { BrandMark } from "./brand-mark";
import PublicLink from "next/link";
import { LedgerLink as Link, useLedger } from "./ledger-context";
import { useEffect, useRef } from "react";
import type { PeriodKind } from "../lib/period";
import {
  invoiceSectionLabels,
  invoiceSectionUrl,
  viewUrl,
  workspacePath,
  type InvoiceSection,
  type SettingsSection,
  type View,
} from "../lib/views";
import { SignOut } from "./forms";
import { privacyPath, termsPath } from "../lib/legal";
import packageInfo from "../package.json";

type Business = { id: string; name: string; gstin: string };

export function Brand() {
  return (
    <span className="brand">
      <BrandMark />
      <span>{brandName}</span>
    </span>
  );
}

export function Shell({
  userName,
  businesses,
  business,
  view,
  month,
  period,
  settingsSection,
  invoiceSection,
  onInvoiceList,
}: {
  userName: string;
  businesses: Business[];
  business?: Business;
  view: View;
  month: string;
  period: PeriodKind;
  settingsSection: SettingsSection;
  invoiceSection?: InvoiceSection;
  onInvoiceList?: () => void;
}) {
  const displayName = userName.trim();
  const profileLabel = displayName ? `Profile for ${displayName}` : "Profile";
  const customersActive = view === "invoice" && invoiceSection === "customers";
  const suppliersActive = view === "invoice" && invoiceSection === "suppliers";
  const invoiceActive =
    view === "invoice" && !customersActive && !suppliersActive;
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => {
      if (desktop.matches) drawer.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  const showToast = useToast();
  const { navigate, rememberWorkspace, access } = useLedger();
  const can = (key: string) => !!business && permits(access[business.id], key);
  const closeDrawer = () => drawer.current?.close();

  const navigation = (surface: "sidebar" | "drawer") => (
    <div className="drawer-content">
      {surface === "drawer" && (
        <div className="drawer-heading">
          <h2 id="drawer-title">Menu</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close menu"
            onClick={() => drawer.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
      )}
      {business ? (
        <div className="business-switch">
          <Building2 aria-hidden />
          <div className="business-switch-details">
            <select
              aria-label="Active business"
              aria-describedby={`${surface}-business-gstin`}
              value={business.id}
              onChange={(event) => {
                const destination = workspacePath(
                  view,
                  settingsSection,
                  invoiceSection,
                );
                if (destination) {
                  rememberWorkspace({
                    businessId: event.target.value,
                    month,
                    period,
                  });
                  navigate(destination);
                } else {
                  navigate(
                    view === "invoice" && invoiceSection
                      ? invoiceSectionUrl(
                          invoiceSection,
                          event.target.value,
                          month,
                          period,
                        )
                      : viewUrl(
                          view,
                          event.target.value,
                          month,
                          settingsSection,
                          period,
                        ),
                  );
                }
                drawer.current?.close();
                showToast("Active business changed.", "info");
              }}
            >
              {businesses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <span
              className="business-switch-gstin"
              id={`${surface}-business-gstin`}
            >
              {business.gstin}
            </span>
          </div>
        </div>
      ) : (
        <Link
          className="nav-link"
          href={viewUrl("settings", "", month, "business", period)}
          onClick={() => drawer.current?.close()}
        >
          <Building2 aria-hidden /> Add a business
        </Link>
      )}
      <nav className="drawer-nav" aria-label="Main navigation">
        {can("dashboard.view") && (
          <Link
            className="nav-link"
            aria-current={view === "dashboard" ? "page" : undefined}
            href={viewUrl("dashboard", business?.id, month, undefined, period)}
            onClick={closeDrawer}
          >
            <LayoutDashboard aria-hidden /> Dashboard
          </Link>
        )}
        {[
          "overview",
          "output",
          "input",
          "parties",
          "settlement",
          "review",
          "reconciliation",
          "filing.gstr1",
          "filing.hsn",
          "filing.purchase_register",
          "filing.gstr3b",
          "filing.gstr9",
        ].some((key) => can("gst." + key + ".view")) && (
          <Link
            className="nav-link"
            aria-current={view === "gst" ? "page" : undefined}
            href={viewUrl("gst", business?.id, month, undefined, period)}
            onClick={closeDrawer}
          >
            <Wallet aria-hidden /> GST Ledger
          </Link>
        )}
        {(can("sales.invoice.view") || can("purchase.invoice.view")) && (
          <Link
            className="nav-link"
            aria-current={invoiceActive ? "page" : undefined}
            href={invoiceSectionUrl("create", business?.id, month, period)}
            onNavigate={onInvoiceList}
            onClick={closeDrawer}
          >
            <FileText aria-hidden /> {invoiceSectionLabels.create}
          </Link>
        )}
        {can("customers.view") && (
          <Link
            className="nav-link"
            aria-current={customersActive ? "page" : undefined}
            href={invoiceSectionUrl("customers", business?.id, month, period)}
            onClick={closeDrawer}
          >
            <UsersRound aria-hidden /> {invoiceSectionLabels.customers}
          </Link>
        )}
        {can("suppliers.view") && (
          <Link
            className="nav-link"
            aria-current={suppliersActive ? "page" : undefined}
            href={invoiceSectionUrl("suppliers", business?.id, month, period)}
            onClick={closeDrawer}
          >
            <Building2 aria-hidden /> {invoiceSectionLabels.suppliers}
          </Link>
        )}
        {(can("inventory.items.view") ||
          can("inventory.movements.view") ||
          can("barcode.view")) && (
          <Link
            className="nav-link"
            aria-current={view === "items" ? "page" : undefined}
            href={viewUrl("items", business?.id, month, undefined, period)}
            onClick={closeDrawer}
          >
            <Package aria-hidden /> Inventory
          </Link>
        )}
        {(can("payments.receivable.view") ||
          can("payments.payable.view") ||
          can("payments.accounts.view") ||
          can("payments.history.view")) && (
          <Link
            className="nav-link"
            aria-current={
              view === "payments" ||
              view === "payment-history" ||
              view === "payment-accounts"
                ? "page"
                : undefined
            }
            href={viewUrl(
              can("payments.receivable.view") || can("payments.payable.view")
                ? "payments"
                : can("payments.history.view")
                  ? "payment-history"
                  : "payment-accounts",
              business?.id,
              month,
              undefined,
              period,
            )}
            onClick={closeDrawer}
          >
            <ReceiptIndianRupee aria-hidden /> Payments
          </Link>
        )}
        {(can("reports.generator.view") ||
          Object.values(reportPermissions).some((key) =>
            can(key + ".view"),
          )) && (
          <Link
            className="nav-link"
            aria-current={view === "reports" ? "page" : undefined}
            href={viewUrl("reports", business?.id, month, undefined, period)}
            onClick={closeDrawer}
          >
            <ChartNoAxesCombined aria-hidden /> Reports
          </Link>
        )}
        <Link
          className="nav-link"
          aria-current={view === "settings" ? "page" : undefined}
          href={viewUrl("settings", business?.id, month, undefined, period)}
          onClick={closeDrawer}
        >
          <Settings aria-hidden /> Settings
        </Link>
      </nav>
      <footer className="drawer-footer">
        <div className="drawer-legal-row">
          <nav className="drawer-legal-links" aria-label="Legal documents">
            <PublicLink href={privacyPath} onClick={closeDrawer}>
              <ShieldCheck aria-hidden />
              <span className="action-tooltip">Privacy Policy</span>
            </PublicLink>
            <span className="drawer-legal-divider" aria-hidden="true" />
            <PublicLink href={termsPath} onClick={closeDrawer}>
              <FileText aria-hidden />
              <span className="action-tooltip">Terms and Conditions</span>
            </PublicLink>
            <span className="drawer-legal-divider" aria-hidden="true" />
            <PublicLink href="/legal" onClick={closeDrawer}>
              <Scale aria-hidden />
              <span className="action-tooltip">All policies</span>
            </PublicLink>
          </nav>
          <small
            className="drawer-version"
            title={`Version ${packageInfo.version}`}
          >{`v${packageInfo.version}`}</small>
        </div>
      </footer>
    </div>
  );

  return (
    <>
      <header className="topbar workspace-topbar">
        <div className="container bar-content">
          <div className="header-group">
            <button
              type="button"
              className="icon-button mobile-menu-toggle"
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-controls="workspace-menu"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu aria-hidden />
            </button>
            <Link
              href={viewUrl(
                "dashboard",
                business?.id,
                month,
                undefined,
                period,
              )}
              className="brand-link"
            >
              <Brand />
            </Link>
          </div>
          <div className="header-group">
            <InstallAction iconOnly />
            <Link
              className="icon-button profile-button"
              href={viewUrl("settings", business?.id, month, undefined, period)}
              aria-label={profileLabel}
              title={profileLabel}
            >
              <CircleUserRound aria-hidden />
              {displayName && (
                <span className="header-profile-name">{displayName}</span>
              )}
            </Link>
            <SignOut />
          </div>
        </div>
      </header>
      <aside className="desktop-sidebar" aria-label="Sidebar">
        {navigation("sidebar")}
      </aside>
      <dialog
        id="workspace-menu"
        ref={drawer}
        className="drawer"
        aria-labelledby="drawer-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDrawer();
        }}
      >
        {navigation("drawer")}
      </dialog>
    </>
  );
}
