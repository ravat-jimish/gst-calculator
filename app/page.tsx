import { ArrowDownLeft, ArrowUpRight, Building2, ChevronDown, CircleUserRound, Eye, House, KeyRound, Mail, Pencil, Plus, ReceiptIndianRupee, Shield, ShoppingBag, Smartphone, Wallet, WalletCards, type LucideIcon } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { appPath } from "../lib/app-path";
import { auth } from "../lib/auth";
import { phoneSandboxEnabled } from "../lib/minimoth";
import { phoneOnlyEmailSuffix } from "../lib/phone";
import { businessDetailsUrl } from "../lib/business";
import { db } from "../lib/db";
import { emptyTax, heads, invoiceAmounts, rupees, settle, totalTax } from "../lib/gst";
import { reportingPeriod, todayInIndia, validMonth } from "../lib/period";
import { settingsLabels, viewLabels, viewUrl, type SettingsSection, type View } from "../lib/views";
import { BusinessForm, EntryForm, LoginForm, OpeningCreditForm, PasswordForm } from "./forms";
import { Brand, PrintReport, Shell } from "./shell";
import { ProfilePanel } from "./profile";
import { PhoneForm } from "./phone-form";
import { EmailSecurity, PasswordLink } from "./email-security";
import { PeriodFilter } from "./period-filter";

const taxLabels = { igst: "IGST", cgst: "CGST", state: "SGST / UTGST" };
const settingsIcons = { profile: CircleUserRound, business: Building2, security: Shield };
const securityItems = { email: { title: "Email sign-in", Icon: Mail }, phone: { title: "Phone sign-in", Icon: Smartphone }, password: { title: "Password", Icon: KeyRound } };
type SecurityItem = keyof typeof securityItems;
const entryDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

export default async function Home({ searchParams }: {
  searchParams: Promise<{ business?: string; month?: string; period?: string; saved?: string; view?: string; section?: string; details?: string; edit?: string;
    security?: string; auth?: string; forgot?: string; verified?: string; error?: string }>;
}) {
  const query = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return <main className="login">
    <div className="login-brand"><Brand /></div>
    <section className="panel">
      <h1>Business GST ledger</h1>
      {query.verified === "1" && query.error && <p className="error">This verification link is invalid or expired.</p>}
      <LoginForm phoneSandbox={phoneSandboxEnabled()} startWithEmail={query.auth === "email"}
        startWithReset={query.forgot === "1"} verification={query.verified === "1" ? (query.error ? "error" : "success") : undefined} />
    </section>
  </main>;

  const view = Object.hasOwn(viewLabels, query.view ?? "") ? query.view as View : "dashboard";
  const settingsSection = Object.hasOwn(settingsLabels, query.section ?? "") ? query.section as SettingsSection : "profile";
  const credential = view === "settings" && settingsSection === "security" ? await db.account.findFirst({
    where: { userId: session.user.id, providerId: "credential", password: { not: null } }, select: { id: true },
  }) : null;
  const profile = view === "settings" && settingsSection === "profile" ? await db.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, contactPhone: true, jobTitle: true },
  }) : null;
  const businesses = await db.business.findMany({
    where: { ownerId: session.user.id }, orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, gstin: true },
  });
  const business = businesses.find(({ id }) => id === query.business) ?? businesses[0];
  const businessSection = view === "settings" && settingsSection === "business";
  const detailId = typeof query.details === "string" ? query.details : "";
  const detail = businessSection && detailId ? await db.business.findUnique({
    where: { id: detailId, ownerId: session.user.id },
    select: { id: true, name: true, gstin: true, ownerName: true, address: true, constitution: true },
  }) : null;
  const today = todayInIndia();
  const { kind: period, startMonth: month, start, end, label: periodLabel } = reportingPeriod(query.month, query.period);
  const [entries, openingRecord] = business && view !== "settings" ? await Promise.all([
    db.entry.findMany({
      where: { businessId: business.id, business: { ownerId: session.user.id }, date: { gte: start, lt: end } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    }),
    db.openingCredit.findUnique({
      where: { businessId_month: { businessId: business.id, month }, business: { ownerId: session.user.id } },
    }),
  ]) : [[], null] as const;
  const output = emptyTax();
  const input = emptyTax();
  const registered = entries.map((entry) => {
    const { tax, totalPaise } = invoiceAmounts(
      entry.inclusivePaise ?? entry.taxablePaise,
      entry.rateBps,
      entry.interstate,
      entry.inclusivePaise !== null,
    );
    for (const head of heads) {
      if (entry.type === "SALE") output[head] += tax[head];
      if (entry.type === "PURCHASE" && entry.claimCredit) input[head] += tax[head];
    }
    return { ...entry, totalPaise, gstPaise: totalTax(tax), hasInvoicePdf: entry.invoiceDocument !== null };
  });
  const opening = openingRecord ?? emptyTax();
  const available = {
    igst: input.igst + opening.igst,
    cgst: input.cgst + opening.cgst,
    state: input.state + opening.state,
  };
  const { payable, remaining } = settle(output, available);
  const sales = registered.filter((entry) => entry.type === "SALE");
  const purchases = registered.filter((entry) => entry.type === "PURCHASE");
  const entryType = view === "sales" ? "SALE" : view === "purchases" ? "PURCHASE" : null;
  const visibleEntries = entryType === "SALE" ? sales : purchases;
  const showBusinessHeader = !!business && (view === "dashboard" || view === "gst");
  const entrySaved = visibleEntries.some((entry) => entry.id === query.saved);
  const href = (destination: View) => viewUrl(destination, business?.id, month, undefined, period);
  const securityHref = viewUrl("settings", business?.id, month, "security", period);
  const securityItem = typeof query.security === "string" && Object.hasOwn(securityItems, query.security) ? query.security as SecurityItem : null;
  const email = session.user.email.endsWith(phoneOnlyEmailSuffix) ? "" : session.user.email;
  const verifiedPhone = session.user.phoneNumberVerified ? session.user.phoneNumber : null;
  const securityStatus = { email: email || "Add an email address", phone: verifiedPhone || "Add a mobile number",
    password: credential ? "Change or reset password" : "Set a password" };
  const businessListHref = viewUrl("settings", business?.id, month, "business", period);
  const detailHref = (id: string, edit = false) => businessDetailsUrl(id, business?.id ?? "", month, edit, period);

  return <>
    <Shell businesses={businesses} business={business} view={view} month={month} period={period} settingsSection={settingsSection} />
    <main className="container dashboard" id="main-content">
      {view !== "settings" && <div className="heading">
        <div>
          <h1>{showBusinessHeader ? business.name : viewLabels[view]}</h1>
          {showBusinessHeader && <p className="muted business-header-gstin">GSTIN {business.gstin}</p>}
          <p className="active-month">{periodLabel}</p>
        </div>
        <PeriodFilter key={period + month + view + business?.id} businessId={business?.id}
          view={view} month={month} initialKind={period} />
      </div>}
      {business && view !== "settings" && !showBusinessHeader && <div className="registration">
        <Building2 aria-hidden />
        <div><strong>{business.name}</strong><span>{business.gstin}</span></div>
      </div>}

      {view === "settings" ? <div className="settings-layout">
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
            <EmailSecurity email={email} verified={session.user.emailVerified} returnTo={securityHref + "&security=email"} />
          </>}
          {securityItem === "phone" && (verifiedPhone
            ? <p>{verifiedPhone} <span className="muted">· Verified</span></p>
            : session.user.emailVerified
              ? <><p className="muted form-intro">Verify a mobile number to sign in to this account by phone.</p>
                <PhoneForm link sandbox={phoneSandboxEnabled()} /></>
              : <Link href={securityHref + "&security=email"} className="text-link">Verify your email to add phone sign-in</Link>)}
          {securityItem === "password" && <>
            {credential && <>
              <p className="muted form-intro">Use at least 8 characters. Changing your password signs out your other sessions.</p>
              <PasswordForm />
            </>}
            {email && session.user.emailVerified
              ? <PasswordLink email={email} hasPassword={!!credential} />
              : <Link href={securityHref + "&security=email"} className="text-link">Verify your email to receive a password link</Link>}
          </>}
        </section> : <nav aria-label="Security options" className="panel security-list">
          <ul className="registration-list">
            {(Object.entries(securityItems) as [SecurityItem, typeof securityItems[SecurityItem]][]).map(([item, { title, Icon }]) =>
              <li key={item}>
                <Link href={securityHref + "&security=" + item} className="security-row">
                  <span className="action-icon"><Icon aria-hidden /></span>
                  <span><strong>{title}</strong><small>{securityStatus[item]}</small></span>
                </Link>
              </li>)}
          </ul>
        </nav>)}
      </div> : !business ? <section className="panel onboarding">
        <h2>Add your first business</h2>
        <BusinessForm month={month} period={period} />
      </section> : <>
        {(view === "dashboard" || view === "gst") && <>
          <div className="metrics">
            <Metric title="Est. GST payable" amount={totalTax(payable)} icon={Wallet} accent />
            <Metric title="Est. unused ITC" amount={totalTax(remaining)} icon={WalletCards} />
            <Metric title="Sales GST" amount={totalTax(output)} icon={ReceiptIndianRupee} />
            <Metric title="Purchase ITC" amount={totalTax(input)} icon={ShoppingBag} />
          </div>
          {view === "dashboard" ? <>
            <div className="quick-actions">
              <Link className="action-card action-sale" href={href("sales") + "#record-entry"}>
                <ReceiptIndianRupee aria-hidden /><strong>Record sale</strong>
              </Link>
              <Link className="action-card action-purchase" href={href("purchases") + "#record-entry"}>
                <ShoppingBag aria-hidden /><strong>Record purchase</strong>
              </Link>
            </div>
            <EntryList title="Recent activity" entries={registered.slice(0, 5)} period={periodLabel}
              reportsHref={href("reports")} className="recent-activity" />
          </> : <>
            <section className="panel">
              <h2>Tax breakdown</h2>
              <div className="tax-grid">
                {heads.map((head) => <section className="tax-card" key={head}>
                  <h3>{taxLabels[head]}</h3>
                  <dl>
                    <div><dt>Sales GST</dt><dd>{rupees(output[head])}</dd></div>
                    <div><dt>Available ITC</dt><dd>{rupees(available[head])}</dd></div>
                    <div><dt>Payable</dt><dd>{rupees(payable[head])}</dd></div>
                    <div><dt>Unused ITC</dt><dd>{rupees(remaining[head])}</dd></div>
                  </dl>
                </section>)}
              </div>
              <p className="muted note">Available ITC includes eligible purchases and opening credit. Check the GST portal for your official ledger balance.
                {period !== "monthly" && " This estimate combines the selected period using opening credit from its first month."}</p>
            </section>
            <section className="panel">
              <h2>Opening credit</h2>
              <p className="muted form-intro">Enter carried-forward input tax credit for {periodLabel}.</p>
              <OpeningCreditForm key={business.id + month + heads.map((head) => opening[head]).join("-")}
                businessId={business.id} month={month} period={period} values={{
                  igst: rupees(opening.igst).replace(/[₹,]/g, ""),
                  cgst: rupees(opening.cgst).replace(/[₹,]/g, ""),
                  state: rupees(opening.state).replace(/[₹,]/g, ""),
                }} />
            </section>
          </>}
        </>}
        {entryType && <div className="entry-layout">
            <section id="record-entry" className="panel">
              <div className="section-heading">
                <h2>{entryType === "SALE" ? "Record sale" : "Record purchase"}</h2>
                <Link className="secondary home-link" href={href("dashboard")}><House aria-hidden /> Home</Link>
              </div>
              {entrySaved && <p className="success" role="status">Entry saved.</p>}
              <EntryForm key={business.id + month + period + view + (entrySaved ? query.saved : "")}
                businessId={business.id} type={entryType} period={period}
                date={today >= month + "-01" && today < end.toISOString().slice(0, 10) ? today : validMonth(month) + "-01"} />
            </section>
            <EntryList title={entryType === "SALE" ? "Sales invoices" : "Purchase invoices"} entries={visibleEntries} period={periodLabel} />
          </div>}
        {view === "reports" && <>
          <section className="panel">
            <div className="section-heading">
              <h2>Period report</h2>
              <PrintReport />
            </div>
            <div className="tax-grid report-grid">
              {([{ title: "Sales", items: sales }, { title: "Purchases", items: purchases }]).map(({ title, items }) =>
                <section key={title} className="tax-card">
                  <h3>{title}</h3>
                  <dl>
                    <div><dt>Entries</dt><dd>{items.length}</dd></div>
                    <div><dt>Taxable value</dt><dd>{rupees(items.reduce((sum, item) => sum + item.taxablePaise, 0n))}</dd></div>
                    <div><dt>GST</dt><dd>{rupees(items.reduce((sum, item) => sum + item.gstPaise, 0n))}</dd></div>
                    <div><dt>Invoice total</dt><dd>{rupees(items.reduce((sum, item) => sum + item.totalPaise, 0n))}</dd></div>
                  </dl>
                </section>)}
            </div>
          </section>
          <EntryList title="Period entries" entries={registered} period={periodLabel} />
        </>}
      </>}
    </main>
  </>;
}

function Metric({ title, amount, icon: Icon, accent }: { title: string; amount: bigint; icon: LucideIcon; accent?: boolean }) {
  return <section className={accent ? "metric accent" : "metric"}>
    <p><span className="metric-icon"><Icon aria-hidden /></span>{title}</p>
    <strong>{rupees(amount)}</strong>
  </section>;
}

type LedgerEntry = {
  id: string; date: Date; invoice: string; type: "SALE" | "PURCHASE";
  referenceName: string | null;
  hasInvoicePdf: boolean;
  taxablePaise: bigint; gstPaise: bigint; totalPaise: bigint; rateBps: number; claimCredit: boolean;
};

function EntryList({ title, entries, period, reportsHref, className }: {
  title: string; entries: LedgerEntry[]; period: string; reportsHref?: string; className?: string;
}) {
  return <section className={className ? `panel ${className}` : "panel"}>
    <div className="section-heading">
      <h2>{title}</h2>
      {reportsHref && <Link className="text-link" href={reportsHref}>View report</Link>}
    </div>
    {entries.length === 0 ? <div className="empty-state">
      <p>No entries for {period}.</p>
    </div> : <ul className="entry-list">
      {entries.map((entry) => {
        const isSale = entry.type === "SALE";
        const Icon = isSale ? ArrowUpRight : ArrowDownLeft;
        return <li key={entry.id}>
          <details>
            <summary>
              <span className={isSale ? "entry-icon" : "entry-icon green"}><Icon aria-hidden /></span>
              <span className="entry-meta">
                <strong>{entry.invoice}</strong>
                {entry.referenceName && <span className="entry-reference">{entry.referenceName}</span>}
                <small>{isSale ? "Sale" : "Purchase"} · {entryDate.format(entry.date)}</small>
              </span>
              <span className="entry-amount"><strong>{rupees(entry.totalPaise)}</strong><small>GST {rupees(entry.gstPaise)}</small></span>
              <ChevronDown className="entry-chevron" aria-hidden />
            </summary>
            <dl className="entry-details">
              <div><dt>Taxable value</dt><dd>{rupees(entry.taxablePaise)}</dd></div>
              <div><dt>GST rate</dt><dd>{entry.rateBps / 100}%</dd></div>
              {!isSale && <div><dt>ITC eligible</dt><dd>{entry.claimCredit ? "Yes" : "No"}</dd></div>}
              {entry.hasInvoicePdf && <div><dt>Attachment</dt><dd>
                <a className="text-link" href={appPath(`/api/invoice-files/${entry.id}`)}>Download PDF</a>
              </dd></div>}
            </dl>
          </details>
        </li>;
      })}
    </ul>}
  </section>;
}
