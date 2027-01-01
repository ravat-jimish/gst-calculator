"use client";

import { SubscriptionPanel } from "@/features/subscription/subscription-panel";
import { TeamPanel } from "@/features/business-team/team-panel";
import { permits } from "@/features/business-team/permissions";
import { UsersRound, CreditCard } from "lucide-react";
import { InstallSettings } from "@/features/pwa/install";
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Eye,
  FileText,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  Shield,
  Smartphone,
} from "lucide-react";
import { LedgerLink as Link, useLedger } from "@/app/ledger-context";
import { BusinessForm } from "./business-form";
import { phoneOnlyEmailSuffix } from "@/lib/phone";
import { businessDetailsUrl, type BusinessDetails } from "@/lib/business";
import type { PeriodKind } from "@/lib/period";
import {
  securityLabels,
  settingsLabels,
  viewUrl,
  type SettingsSection,
} from "@/lib/views";
import { ProfilePanel } from "./profile";
import { PhoneForm } from "./phone-form";
import { EmailSecurity, PasswordLink } from "./email-security";
import { PasswordForm } from "./password-form";
import { InvoiceConfiguration } from "@/features/invoices/configuration/invoice-configuration";
import { invoiceDefaults } from "@/features/invoices/domain/invoice";
import { AnalyticsConsentPanel } from "./analytics-consent-panel";
import { BusinessRepresentatives } from "./business-representatives";
import { PrivacyPanel } from "./privacy-panel";

const settingsIcons = {
  profile: CircleUserRound,
  business: Building2,
  security: Shield,
  invoices: FileText,
  team: UsersRound,
  subscription: CreditCard,
};
const securityItems = {
  email: { title: securityLabels.email, Icon: Mail },
  phone: { title: securityLabels.phone, Icon: Smartphone },
  password: { title: securityLabels.password, Icon: KeyRound },
};
type SecurityItem = keyof typeof securityItems;
export function SettingsWorkspace({
  query,
  business,
  businesses,
  month,
  period,
  settingsSection,
  phoneSandbox,
}: {
  query: Record<string, string>;
  business?: BusinessDetails;
  businesses: BusinessDetails[];
  month: string;
  period: PeriodKind;
  settingsSection: SettingsSection;
  phoneSandbox: boolean;
}) {
  const ledger = useLedger();
  const user = ledger.owner;
  const profile = settingsSection === "profile" ? user : null;
  const credential = user.hasPassword;
  const businessSection = settingsSection === "business";
  const detailId = query.details ?? "";
  const detail =
    businessSection &&
    detailId &&
    permits(ledger.access[detailId], "business.view")
      ? ledger.businesses.get(detailId)
      : null;
  const canEdit =
    !!detail && permits(ledger.access[detail.id], "business.edit");
  const canCreate = businesses.every(
    (item) =>
      !ledger.access[item.id]?.owner ||
      permits(ledger.access[item.id], "business.create"),
  );
  const securityHref = viewUrl(
    "settings",
    business?.id,
    month,
    "security",
    period,
  );
  const securityItemHref = (security: SecurityItem) =>
    securityHref + "/" + security;
  const securityItem =
    typeof query.security === "string" &&
    Object.hasOwn(securityItems, query.security)
      ? (query.security as SecurityItem)
      : null;
  const email = user.email.endsWith(phoneOnlyEmailSuffix) ? "" : user.email;
  const verifiedPhone = user.phoneNumberVerified ? user.phoneNumber : null;
  const securityStatus = {
    email: email || "Add an email address",
    phone: verifiedPhone || "Add a mobile number",
    password: credential ? "Change or reset password" : "Set a password",
  };
  const businessListHref = viewUrl(
    "settings",
    business?.id,
    month,
    "business",
    period,
  );
  const detailHref = (id: string, edit = false) =>
    businessDetailsUrl(id, business?.id ?? "", month, edit, period);

  return (
    <section className="settings-workspace">
      <header className="builder-heading">
        <h1>Settings</h1>
      </header>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {(Object.keys(settingsLabels) as SettingsSection[]).map((section) => {
            if (
              section === "invoices" &&
              business &&
              !permits(ledger.access[business.id], "invoice.settings.view")
            )
              return null;
            const Icon = settingsIcons[section];
            return (
              <Link
                key={section}
                className="nav-link"
                aria-current={settingsSection === section ? "page" : undefined}
                href={viewUrl("settings", business?.id, month, section, period)}
              >
                <Icon aria-hidden /> {settingsLabels[section]}
              </Link>
            );
          })}
        </nav>
        {profile && (
          <ProfilePanel
            profile={{
              ...profile,
              email: profile.email.endsWith(phoneOnlyEmailSuffix)
                ? ""
                : profile.email,
            }}
          />
        )}
        {settingsSection === "subscription" && (
          <SubscriptionPanel
            key={business?.id}
            business={business}
            businesses={businesses}
          />
        )}
        {settingsSection === "team" && (
          <TeamPanel key={business?.id} businessId={business?.id} />
        )}
        {settingsSection === "invoices" &&
          (business ? (
            <InvoiceConfiguration
              key={business.id}
              businessId={business.id}
              businessName={business.name}
              preferences={
                ledger.invoicePreferences[business.id] ?? invoiceDefaults
              }
              onSave={(value) =>
                ledger.commit({
                  kind: "invoice-preferences",
                  businessId: business.id,
                  value,
                })
              }
            />
          ) : (
            <section className="panel settings-panel">
              <h2>Configure Invoice</h2>
              <p className="muted">
                Add a business before configuring invoices.
              </p>
              <Link href={businessListHref} className="text-link">
                Go to Business settings
              </Link>
            </section>
          ))}
        {businessSection && detailId && (
          <section className="panel settings-panel">
            <Link href={businessListHref} className="text-link settings-back">
              <ArrowLeft aria-hidden /> Businesses
            </Link>
            <div className="section-heading settings-panel-heading">
              <h2>
                {detail && query.edit === "1"
                  ? "Edit business"
                  : "Business details"}
              </h2>
              {canEdit && detail && query.edit !== "1" && (
                <Link
                  className="icon-button profile-button"
                  href={detailHref(detail.id, true)}
                  aria-label="Edit business"
                  title="Edit business"
                >
                  <Pencil aria-hidden />
                </Link>
              )}
            </div>
            {!detail ? (
              <p className="muted">This business is unavailable.</p>
            ) : query.edit === "1" && canEdit ? (
              <BusinessForm
                key={detail.id}
                month={month}
                period={period}
                fromSettings
                activeBusinessId={business?.id}
                business={detail}
                cancelHref={detailHref(detail.id)}
              />
            ) : (
              <dl className="profile-details">
                <div>
                  <dt>Business name</dt>
                  <dd>{detail.name}</dd>
                </div>
                <div>
                  <dt>GSTIN</dt>
                  <dd>{detail.gstin}</dd>
                </div>
                <div>
                  <dt>Owner or contact name</dt>
                  <dd>{detail.ownerName || "Not added"}</dd>
                </div>
                <div>
                  <dt>Business address</dt>
                  <dd className="business-address">
                    {detail.address || "Not added"}
                  </dd>
                </div>
                <div>
                  <dt>Business type</dt>
                  <dd>{detail.constitution || "Not added"}</dd>
                </div>
              </dl>
            )}
          </section>
        )}
        {businessSection && !detailId && (
          <section className="panel settings-panel business-panel">
            <h2>GST registrations</h2>
            {businesses.length > 0 && (
              <ul className="registration-list">
                {businesses.map((item) => (
                  <li key={item.id}>
                    <span className="settings-row-icon">
                      <Building2 aria-hidden />
                    </span>
                    <div className="settings-registration-name">
                      <strong>{item.name}</strong>
                      <span>{item.gstin}</span>
                    </div>
                    {item.id === business?.id && (
                      <span className="settings-current-business">Active</span>
                    )}
                    {permits(ledger.access[item.id], "business.view") && (
                      <Link
                        className="icon-button view-business"
                        href={detailHref(item.id)}
                        aria-label={`View details for ${item.name}`}
                        title="View business details"
                      >
                        <Eye aria-hidden />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canCreate && (
              <details
                key={business?.id ?? "first-business"}
                className="add-business"
              >
                <summary className="home-link">
                  <Plus aria-hidden /> Add a business{" "}
                  <ChevronDown className="dropdown-chevron" aria-hidden />
                </summary>
                <div className="add-business-form">
                  <BusinessForm month={month} period={period} fromSettings />
                </div>
              </details>
            )}
          </section>
        )}
        {settingsSection === "security" &&
          (securityItem ? (
            <section className="panel settings-panel security-detail">
              <Link href={securityHref} className="text-link settings-back">
                <ArrowLeft aria-hidden /> Security
              </Link>
              <h2>{securityItems[securityItem].title}</h2>
              {securityItem === "email" && (
                <>
                  {query.error && (
                    <p className="error form-intro" role="alert">
                      This verification link is invalid or expired.
                    </p>
                  )}
                  <EmailSecurity
                    email={email}
                    verified={user.emailVerified}
                    returnTo={securityItemHref("email")}
                  />
                </>
              )}
              {securityItem === "phone" &&
                (verifiedPhone ? (
                  <p>
                    {verifiedPhone} <span className="muted">· Verified</span>
                  </p>
                ) : user.emailVerified ? (
                  <>
                    <p className="muted form-intro">
                      Verify a mobile number to sign in to this account by
                      phone.
                    </p>
                    <PhoneForm
                      link
                      sandbox={phoneSandbox}
                      onLinked={(phoneNumber) =>
                        ledger.commit({
                          kind: "profile",
                          value: { phoneNumber, phoneNumberVerified: true },
                        })
                      }
                    />
                  </>
                ) : (
                  <Link href={securityItemHref("email")} className="text-link">
                    Verify your email to add phone sign-in
                  </Link>
                ))}
              {securityItem === "password" && (
                <>
                  {credential && (
                    <>
                      <p className="muted form-intro">
                        Use at least 8 characters. Changing your password signs
                        out your other sessions.
                      </p>
                      <PasswordForm />
                    </>
                  )}
                  {email && user.emailVerified ? (
                    <PasswordLink email={email} hasPassword={!!credential} />
                  ) : (
                    <Link
                      href={securityItemHref("email")}
                      className="text-link"
                    >
                      Verify your email to receive a password link
                    </Link>
                  )}
                </>
              )}
            </section>
          ) : (
            <section className="panel settings-panel">
              <h2>Security</h2>
              <nav
                aria-label="Security options"
                className="settings-option-list"
              >
                <ul className="registration-list">
                  {(
                    Object.entries(securityItems) as [
                      SecurityItem,
                      (typeof securityItems)[SecurityItem],
                    ][]
                  ).map(([item, { title, Icon }]) => (
                    <li key={item}>
                      <Link
                        href={securityItemHref(item)}
                        className="settings-option"
                      >
                        <span className="settings-row-icon">
                          <Icon aria-hidden />
                        </span>
                        <span>
                          <strong>{title}</strong>
                          <small>{securityStatus[item]}</small>
                        </span>
                        <ChevronRight
                          className="settings-option-arrow"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </section>
          ))}
      </div>
      {profile && (
        <>
          <AnalyticsConsentPanel />
          <PrivacyPanel
            hasPassword={credential}
            phoneVerified={!!user.phoneNumberVerified}
          />
        </>
      )}
      {settingsSection === "team" &&
        business &&
        ledger.access[business.id]?.owner && (
          <BusinessRepresentatives key={business.id} businessId={business.id} />
        )}
      <InstallSettings />
    </section>
  );
}
