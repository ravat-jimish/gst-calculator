"use client";

import { Building2, CircleUserRound, Eye, KeyRound, Mail, Pencil, Plus, Shield, Smartphone } from "lucide-react";
import { LedgerLink as Link, useLedger } from "@/app/ledger-context";
import { BusinessForm } from "./business-form";
import { phoneOnlyEmailSuffix } from "@/lib/phone";
import { businessDetailsUrl, type BusinessDetails } from "@/lib/business";
import type { PeriodKind } from "@/lib/period";
import { securityLabels, settingsLabels, viewUrl, type SettingsSection } from "@/lib/views";
import { ProfilePanel } from "./profile";
import { PhoneForm } from "./phone-form";
import { EmailSecurity, PasswordLink } from "./email-security";
import { PasswordForm } from "./password-form";

const settingsIcons = { profile: CircleUserRound, business: Building2, security: Shield };
const securityItems = { email: { title: securityLabels.email, Icon: Mail }, phone: { title: securityLabels.phone, Icon: Smartphone }, password: { title: securityLabels.password, Icon: KeyRound } };
type SecurityItem = keyof typeof securityItems;
export function SettingsWorkspace({ query, business, businesses, month, period, settingsSection, phoneSandbox }: {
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
  const detail = businessSection && detailId ? ledger.businesses.get(detailId) : null;
  const securityHref = viewUrl("settings", business?.id, month, "security", period);
  const securityItemHref = (security: SecurityItem) => securityHref + "/" + security;
  const securityItem = typeof query.security === "string" && Object.hasOwn(securityItems, query.security) ? query.security as SecurityItem : null;
  const email = user.email.endsWith(phoneOnlyEmailSuffix) ? "" : user.email;
  const verifiedPhone = user.phoneNumberVerified ? user.phoneNumber : null;
  const securityStatus = { email: email || "Add an email address", phone: verifiedPhone || "Add a mobile number",
    password: credential ? "Change or reset password" : "Set a password" };
  const businessListHref = viewUrl("settings", business?.id, month, "business", period);
  const detailHref = (id: string, edit = false) => businessDetailsUrl(id, business?.id ?? "", month, edit, period);

  return <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {(Object.keys(settingsLabels) as SettingsSection[]).map((section) => {
            const Icon = settingsIcons[section];
            return <Link key={section} className="nav-link" aria-current={settingsSection === section ? "page" : undefined}
              href={viewUrl("settings", business?.id, month, section, period)}>
              <Icon aria-hidden /> {settingsLabels[section]}
            </Link>;
          })}
        </nav>
        {profile && <ProfilePanel profile={{
          ...profile, email: profile.email.endsWith(phoneOnlyEmailSuffix) ? "" : profile.email,
        }} />}
        {businessSection && detailId && <section className="panel">
          <Link href={businessListHref} className="text-link">Back to businesses</Link>
          <div className="section-heading business-detail-heading">
            <h2>{detail && query.edit === "1" ? "Edit business" : "Business details"}</h2>
            {detail && query.edit !== "1" && <Link className="icon-button profile-button" href={detailHref(detail.id, true)}
              aria-label="Edit business" title="Edit business"><Pencil aria-hidden /></Link>}
          </div>
          {!detail ? <p className="muted">This business is unavailable.</p> : query.edit === "1"
            ? <BusinessForm key={detail.id} month={month} period={period} fromSettings activeBusinessId={business?.id}
              business={detail} cancelHref={detailHref(detail.id)} />
            : <dl className="profile-details">
              <div><dt>Business name</dt><dd>{detail.name}</dd></div>
              <div><dt>GSTIN</dt><dd>{detail.gstin}</dd></div>
              <div><dt>Owner or contact name</dt><dd>{detail.ownerName || "Not added"}</dd></div>
              <div><dt>Business address</dt><dd className="business-address">{detail.address || "Not added"}</dd></div>
              <div><dt>Business type</dt><dd>{detail.constitution || "Not added"}</dd></div>
            </dl>}
        </section>}
        {businessSection && !detailId && <section className="panel business-panel">
          <h2>GST registrations</h2>
          {businesses.length > 0 && <ul className="registration-list">
            {businesses.map((item) => <li key={item.id}>
              <Building2 aria-hidden /><div><strong>{item.name}</strong><span>{item.gstin}</span></div>
              <Link className="icon-button view-business" href={detailHref(item.id)}
                aria-label={`View details for ${item.name}`} title="View business details"><Eye aria-hidden /></Link>
            </li>)}
          </ul>}
          <details key={business?.id ?? "first-business"} className="add-business">
            <summary className="icon-button" aria-label="Add a business" title="Add a business">
              <Plus aria-hidden />
            </summary>
            <div className="add-business-form">
              <h3>Add a business</h3>
              <BusinessForm month={month} period={period} fromSettings />
            </div>
          </details>
        </section>}
        {settingsSection === "security" && (securityItem ? <section className="panel security-detail">
          <Link href={securityHref} className="secondary home-link">Back to Security</Link>
          <h2>{securityItems[securityItem].title}</h2>
          {securityItem === "email" && <>
            {query.error && <p className="error form-intro" role="alert">This verification link is invalid or expired.</p>}
            <EmailSecurity email={email} verified={user.emailVerified} returnTo={securityItemHref("email")} />
          </>}
          {securityItem === "phone" && (verifiedPhone
            ? <p>{verifiedPhone} <span className="muted">· Verified</span></p>
            : user.emailVerified
              ? <><p className="muted form-intro">Verify a mobile number to sign in to this account by phone.</p>
                <PhoneForm link sandbox={phoneSandbox} onLinked={(phoneNumber) => ledger.commit({ kind: "profile", value: { phoneNumber, phoneNumberVerified: true } })} /></>
              : <Link href={securityItemHref("email")} className="text-link">Verify your email to add phone sign-in</Link>)}
          {securityItem === "password" && <>
            {credential && <>
              <p className="muted form-intro">Use at least 8 characters. Changing your password signs out your other sessions.</p>
              <PasswordForm />
            </>}
            {email && user.emailVerified
              ? <PasswordLink email={email} hasPassword={!!credential} />
              : <Link href={securityItemHref("email")} className="text-link">Verify your email to receive a password link</Link>}
          </>}
        </section> : <nav aria-label="Security options" className="panel security-list">
          <ul className="registration-list">
            {(Object.entries(securityItems) as [SecurityItem, typeof securityItems[SecurityItem]][]).map(([item, { title, Icon }]) =>
              <li key={item}>
                <Link href={securityItemHref(item)} className="security-row">
                  <span className="action-icon"><Icon aria-hidden /></span>
                  <span><strong>{title}</strong><small>{securityStatus[item]}</small></span>
                </Link>
              </li>)}
          </ul>
        </nav>)}
      </div>;
}
