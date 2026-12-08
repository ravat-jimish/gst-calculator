"use client";

import { flashSessionToast, useFeedbackMessage, useFeedbackText, useToast } from "./toast";

import { homeTitle } from "../lib/seo";
import { ScreenTitle } from "./screen-title";
import { LoadingLabel, Spinner } from "./loading-indicator";
import { unstable_rethrow } from "next/navigation";
import { CloudUpload, LogOut, WalletCards, X } from "lucide-react";
import { appPath } from "../lib/app-path";
import { authClient } from "../lib/auth-client";
import { PhoneForm } from "./phone-form";
import { LegalAgreement } from "./legal-agreement";
import { agreementHeaders } from "../lib/legal";
import { LedgerLink as Link, useLedger } from "./ledger-context";
import type { CachedEntry, LedgerWrite } from "../lib/ledger-data";
import { startTransition, useActionState, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { saveEntry, saveBusiness, saveOpeningCredit } from "./actions";
import { businessConstitutions, type BusinessDetails } from "../lib/business";
import { decimalToHundredths, invoiceAmounts, rupees } from "../lib/gst";
import { invoiceRateOptions, maxInvoiceBytes, type InvoiceFields } from "../lib/invoice-draft";
import { todayInIndia, type PeriodKind } from "../lib/period";
import { InitialPaymentFields } from "./initial-payment-fields";

export function LoginForm({ phoneSandbox, startWithEmail, startWithReset, verification }: {
  phoneSandbox: boolean; startWithEmail: boolean; startWithReset: boolean; verification?: "success" | "error";
}) {
  const showToast = useToast();
  const [signup, setSignup] = useState(false);
  const [emailMode, setEmailMode] = useState(startWithEmail);
  const [forgot, setForgot] = useState(startWithReset);
  const [emailAddress, setEmailAddress] = useState("");
  const [phonePending, setPhonePending] = useState(false);
  const [error, setError] = useFeedbackText("error");
  const [pending, setPending] = useState<"submit" | "verification" | "ledger">();
  const [notice, setNotice] = useFeedbackText("info", verification === "success" ? "Email verified. Sign in with your password." : "");
  const [verificationRequired, setVerificationRequired] = useState(verification === "error");

  useEffect(() => {
    if (verification === "success") showToast("Email verified.");
    if (verification === "error") showToast("This verification link is invalid or expired.", "error");
  }, [showToast, verification]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    if (!forgot && data.get("legalAgreement") !== "on") return;
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    setError("");
    setNotice("");
    setVerificationRequired(false);
    setPending("submit");
    let openingLedger = false;
    try {
      if (forgot) {
        const result = await authClient.requestPasswordReset({ email, redirectTo: appPath("/reset-password") });
        if (result.error) setError(result.error.message ?? "Could not request a password reset.");
        else setNotice("If a verified account uses this email, you’ll receive a password reset link.");
        return;
      }
      const callbackURL = appPath("/?auth=email&verified=1");
      const result = signup
        ? await authClient.signUp.email({
            name: String(data.get("name")).trim(),
            email,
            password,
            callbackURL,
            fetchOptions: { headers: agreementHeaders },
          })
        : await authClient.signIn.email({ email, password, callbackURL, fetchOptions: { headers: agreementHeaders } });
      if (result.error?.code === "EMAIL_NOT_VERIFIED") {
        setVerificationRequired(true);
        setNotice("Verify your email before signing in. Check your inbox for the link.");
      } else if (result.error) setError(result.error.message ?? "Unable to continue.");
      else if (signup) {
        setVerificationRequired(true);
        setNotice("Check your inbox for a verification link if this is a new account.");
      }
      else {
        flashSessionToast("signedIn");
        window.location.assign(appPath());
        openingLedger = true;
        setPending("ledger");
      }
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      if (!openingLedger) setPending(undefined);
    }
  }

  return (
    <>
      <ScreenTitle title={forgot ? "Request a password reset | GST Ledger" : signup ? "Create an account | GST Ledger"
        : emailMode || startWithReset ? "Sign in | GST Ledger" : homeTitle} />
      {emailMode ? <form method="post" onSubmit={submit} className="stack">
        {signup && (
          <label>
            Name
            <input name="name" autoComplete="name" maxLength={100} required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required value={emailAddress}
            onChange={(event) => setEmailAddress(event.target.value)} />
        </label>
        {!forgot && <label>
          Password
          <input
            name="password"
            type="password"
            minLength={8}
            autoComplete={signup ? "new-password" : "current-password"}
            required
          />
        </label>}
        {!forgot && <LegalAgreement key={signup ? "signup" : "signin"} />}
        {notice && <p role="status" className="muted">{notice}</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button disabled={!!pending}>
          <LoadingLabel pending={pending === "submit" || pending === "ledger"}
            label={pending === "ledger" ? "Opening ledger…" : forgot ? "Sending reset link…" : signup ? "Creating account…" : "Signing in…"}>
            {forgot ? "Send password reset link" : signup ? "Create account" : "Sign in"}
          </LoadingLabel>
        </button>
        {verificationRequired && !forgot && <button type="button" className="secondary"
          disabled={!!pending || !emailAddress.trim()} onClick={async () => {
            setPending("verification");
            setError("");
            setNotice("");
            try {
              const { error } = await authClient.sendVerificationEmail({
                email: emailAddress.trim(), callbackURL: appPath("/?auth=email&verified=1"),
              });
              if (error) setError(error.message ?? "Could not request verification.");
              else setNotice("If verification is still needed, check your inbox for a link.");
            } catch {
              setError("Unable to connect. Try again.");
            } finally {
              setPending(undefined);
            }
          }}><LoadingLabel pending={pending === "verification"} label="Sending verification link…">Send verification link</LoadingLabel></button>}
        {!signup && <button type="button" className="text-button auth-forgot" disabled={!!pending} onClick={() => {
          setForgot(!forgot);
          setNotice("");
          setError("");
          setVerificationRequired(false);
        }}>{forgot ? "Back to email sign-in" : "Forgot password?"}</button>}
      </form> : <PhoneForm key={String(signup)} signup={signup} sandbox={phoneSandbox} onPendingChange={setPhonePending} />}
      <div className="login-options">
      <button type="button" className="secondary" disabled={!!pending || phonePending} onClick={() => {
        setEmailMode(!emailMode);
        setForgot(false);
        setNotice("");
        setVerificationRequired(false);
        setError("");
      }}>
        {signup ? (emailMode ? "Sign up with phone" : "Sign up with email")
          : (emailMode ? "Sign in with phone" : "Sign in with email")}
      </button>
      <button
        type="button"
        className="text-button"
        disabled={!!pending || phonePending}
        onClick={() => {
          setSignup(!signup);
          setEmailMode(false);
          setForgot(false);
          setNotice("");
          setVerificationRequired(false);
          setError("");
        }}
      >
        {signup ? "Already registered? Sign in" : "New here? Create an account"}
      </button>
      </div>
    </>
  );
}

export function SignOut() {
  const showToast = useToast();
  const { leave } = useLedger();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <div className="signout">
      <button
        className="icon-button logout-button"
        aria-label={pending ? "Signing out…" : "Sign out"}
        aria-busy={pending}
        title="Sign out"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError(false);
          try {
            const result = await authClient.signOut();
            if (result.error) {
              setError(true);
              showToast("Could not sign out. Try again.", "error");
            }
            else {
              flashSessionToast("signedOut");
              leave();
              return;
            }
          } catch {
            setError(true);
            showToast("Could not sign out. Try again.", "error");
          }
          setPending(false);
        }}
      >
        {pending ? <Spinner /> : <LogOut aria-hidden />}
      </button>
      {error && <small role="alert">Could not sign out. Try again.</small>}
    </div>
  );
}

function useLedgerAction(write: (form: FormData) => Promise<LedgerWrite>, success: string, onSaved?: () => void) {
  const showToast = useToast();
  const { commit, navigate } = useLedger();
  return useActionState(async (_: string, form: FormData) => {
    let result: LedgerWrite;
    try {
      result = await write(form);
    } catch (error) {
      unstable_rethrow(error);
      const message = "Could not confirm the save. Check your connection and try again.";
      showToast(message, "error");
      return message;
    }
    if (typeof result === "string") {
      showToast(result, "error");
      return result;
    }
    commit(result.change);
    onSaved?.();
    showToast(success);
    if (result.destination) navigate(result.destination);
    return "";
  }, "");
}

export function BusinessForm({ month, period, fromSettings = false, activeBusinessId = "", business, cancelHref }: {
  month: string;
  period: PeriodKind;
  fromSettings?: boolean;
  activeBusinessId?: string;
  business?: BusinessDetails;
  cancelHref?: string;
}) {
  const [error, action, pending] = useLedgerAction(saveBusiness.bind(null, {
    month, period, fromSettings, activeBusinessId, editingId: business?.id,
  }), business ? "Business updated." : "Business added.");
  return (
    <form action={action} className="stack" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      const values = new FormData(event.currentTarget);
      startTransition(() => action(values));
    }}>
      <label>
        Business name
        <input name="name" defaultValue={business?.name} required maxLength={100} />
      </label>
      <label>
        GSTIN
        <input
          name="gstin"
          defaultValue={business?.gstin}
          required
          minLength={15}
          maxLength={15}
          pattern="[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]"
          title="Enter a 15-character GSTIN, such as 24ABCDE1234F1Z5."
          autoCapitalize="characters"
          spellCheck={false}
        />
      </label>
      <label>
        <span>Owner or contact name <span className="muted optional">(optional)</span></span>
        <input name="ownerName" defaultValue={business?.ownerName ?? ""} maxLength={100} />
      </label>
      <label>
        <span>Business address <span className="muted optional">(optional)</span></span>
        <textarea name="address" defaultValue={business?.address ?? ""} autoComplete="street-address" maxLength={500} rows={3} />
      </label>
      <label>
        <span>Business type <span className="muted optional">(optional)</span></span>
        <select name="constitution" defaultValue={business?.constitution ?? ""}>
          <option value="">Select a business type</option>
          {businessConstitutions.map((type) => <option key={type}>{type}</option>)}
        </select>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {business ? <div className="profile-actions">
        <button disabled={pending}><LoadingLabel pending={pending} label="Saving changes…">Save changes</LoadingLabel></button>
        {cancelHref && <Link className="secondary home-link" href={cancelHref}>Cancel</Link>}
      </div> : <button disabled={pending}><LoadingLabel pending={pending} label="Adding business…">Add business</LoadingLabel></button>}
    </form>
  );
}

export function PasswordForm() {
  const [message, setMessage] = useFeedbackMessage();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword"));
    const newPassword = String(data.get("newPassword"));
    setMessage(undefined);
    if (newPassword !== data.get("confirmPassword")) {
      setMessage({ text: "The new passwords do not match.", error: true });
      return;
    }
    if (newPassword === currentPassword) {
      setMessage({ text: "Choose a password different from your current password.", error: true });
      return;
    }
    setPending(true);
    try {
      const result = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (result.error) {
        setMessage({ text: result.error.message ?? "Could not change your password.", error: true });
      } else {
        form.reset();
        setMessage({ text: "Password updated. Your other sessions have been signed out.", error: false });
      }
    } catch {
      setMessage({ text: "Unable to connect. Try again.", error: true });
    } finally {
      setPending(false);
    }
  }

  return <form className="stack" method="post" onSubmit={submit}>
    <label>Current password
      <input type="password" name="currentPassword" autoComplete="current-password" required />
    </label>
    <label>New password
      <input type="password" name="newPassword" autoComplete="new-password" minLength={8} maxLength={128} required />
    </label>
    <label>Confirm new password
      <input type="password" name="confirmPassword" autoComplete="new-password" minLength={8} maxLength={128} required />
    </label>
    {message && <p role={message.error ? "alert" : "status"} className={message.error ? "error" : "success"}>
      {message.text}
    </p>}
    <button disabled={pending}><LoadingLabel pending={pending} label="Updating password…">Change password</LoadingLabel></button>
  </form>;
}

type OpeningCreditProps = {
  businessId: string;
  month: string;
  period: PeriodKind;
  values: { igst: string; cgst: string; state: string };
};

export function OpeningCreditDialog({ periodLabel, ...props }: OpeningCreditProps & { periodLabel: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [formVersion, setFormVersion] = useState(0);

  return <>
    <button type="button" className="secondary button-with-icon opening-credit-trigger" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      <WalletCards aria-hidden /> Opening credit
    </button>
    <dialog ref={dialog} className="workspace-dialog opening-credit-dialog" aria-labelledby="opening-credit-title"
      aria-describedby="opening-credit-period" onClose={() => setFormVersion((version) => version + 1)}>
      <div className="workspace-dialog-heading">
        <h2 id="opening-credit-title">Opening credit</h2>
        <button type="button" className="icon-button" aria-label="Close opening credit"
          onClick={() => dialog.current?.close()}><X aria-hidden /></button>
      </div>
      <p id="opening-credit-period" className="muted">Carried-forward input tax credit for {periodLabel}.</p>
      <OpeningCreditForm key={formVersion} {...props} onSaved={() => dialog.current?.close()} />
    </dialog>
  </>;
}

function OpeningCreditForm({
  businessId,
  month,
  period,
  values,
  onSaved,
}: OpeningCreditProps & { onSaved: () => void }) {
  const [error, action, pending] = useLedgerAction(saveOpeningCredit.bind(null, businessId, month, period),
    "Opening credit saved.", onSaved);
  return (
    <form className="stack opening-credit-form" action={action} onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      const values = new FormData(event.currentTarget);
      startTransition(() => action(values));
    }}>
      <div className="opening-credit-fields">
        {(
          [
            ["igst", "IGST"],
            ["cgst", "CGST"],
            ["state", "SGST / UTGST"],
          ] as const
        ).map(([head, label]) => (
          <label key={head}>
            {label} (₹)
            <input
              name={head}
              type="number"
              inputMode="decimal"
              min="0"
              max="999999999999.99"
              step="0.01"
              defaultValue={values[head]}
            />
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={pending}>
        <LoadingLabel pending={pending} label="Saving opening credit…">Save opening credit</LoadingLabel>
      </button>
    </form>
  );
}

export function EntryForm({
  businessId,
  date,
  type,
  period,
  entry,
  savedPartyId,
}: {
  businessId: string;
  date: string;
  type: "SALE" | "PURCHASE";
  period: PeriodKind;
  entry?: CachedEntry;
  savedPartyId?: string;
}) {
  const [error, action, pending] = useLedgerAction(saveEntry.bind(null, businessId, period, entry?.id),
    entry ? "Invoice updated." : type === "SALE" ? "Sale saved." : "Purchase saved.");
  const showToast = useToast();
  const storedRate = entry ? String(entry.rateBps / 100) : "";
  const [amount, setAmount] = useState(() => entry ? rupees(entry.inclusivePaise ?? entry.taxablePaise).replace(/[₹,]/g, "") : "");
  const [invoiceNumber, setInvoiceNumber] = useState(entry?.invoice ?? "");
  const [referenceName, setReferenceName] = useState(entry?.referenceName ?? "");
  const [invoiceDate, setInvoiceDate] = useState(entry?.date.toISOString().slice(0, 10) ?? date);
  const [rate, setRate] = useState(entry && !invoiceRateOptions.includes(storedRate) ? "other" : storedRate);
  const [customRate, setCustomRate] = useState(storedRate);
  const [supply, setSupply] = useState(entry?.interstate ? "inter" : "intra");
  const [includesGst, setIncludesGst] = useState(entry?.inclusivePaise != null);
  const [claimCredit, setClaimCredit] = useState(entry?.claimCredit ?? false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useFeedbackText("error");
  const [draft, setDraft] = useState<{ file: File; token: string; warnings: string[] }>();
  const supplier = type === "PURCHASE";
  const directoryKind = supplier ? "SUPPLIER" : "CUSTOMER";
  const contacts = useLedger().contacts[directoryKind];
  const [partyId, setPartyId] = useState(savedPartyId && contacts.has(savedPartyId) ? savedPartyId : "");
  const [initialPayment, setInitialPayment] = useState({ status: "unpaid", amount: "", date: todayInIndia() });

  async function scanInvoice(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || scanning || pending) return;
    setScanError("");
    if (file.size > maxInvoiceBytes) {
      setScanError("Choose a PDF up to 10 MB.");
      return;
    }
    const form = new FormData();
    form.set("pdf", file);
    form.set("businessId", businessId);
    form.set("type", type);
    setScanning(true);
    try {
      const response = await fetch(appPath("/api/invoice-extraction"), { method: "POST", body: form });
      const result = await response.json() as { error?: string; fields?: InvoiceFields; token?: string; warnings?: string[] };
      if (!response.ok || !result.fields || !result.token) {
        setScanError(result.error ?? "Could not scan the invoice.");
        return;
      }
      const fields = result.fields;
      setInvoiceNumber(fields.invoice ?? "");
      setReferenceName(fields.referenceName ?? "");
      setInvoiceDate(fields.date ?? "");
      setAmount(fields.amount ?? "");
      setIncludesGst(fields.includesGst ?? false);
      setClaimCredit(false);
      setSupply(fields.supply ?? "");
      const extractedRate = fields.rate ?? "";
      const custom = extractedRate !== "" && !invoiceRateOptions.includes(extractedRate);
      setRate(custom ? "other" : extractedRate);
      setCustomRate(custom ? extractedRate : "");
      setDraft({ file, token: result.token, warnings: result.warnings ?? [] });
      showToast("Invoice scanned. Review the extracted details.", "info");
    } catch {
      setScanError("Could not scan the invoice. Try again.");
    } finally {
      setScanning(false);
    }
  }
  const enteredAmount = decimalToHundredths(amount);
  const rateValue = decimalToHundredths(rate === "other" ? customRate : rate);
  const preview =
    supply && enteredAmount !== null && enteredAmount > 0n && rateValue !== null && rateValue <= 10000n
      ? invoiceAmounts(enteredAmount, Number(rateValue), supply === "inter", includesGst)
      : null;

  return (
    <form action={action} className="stack" onSubmit={(event) => {
      event.preventDefault();
      if (pending || scanning) return;
      const data = new FormData(event.currentTarget);
      if (draft) {
        data.set("invoicePdf", draft.file);
        data.set("invoiceDraft", draft.token);
      }
      startTransition(() => action(data));
    }}>
      <input type="hidden" name="type" value={type} />
      {entry?.hasInvoicePdf && <a className="text-link" href={appPath(`/api/invoice-files/${entry.id}`)}>Download current PDF</a>}
      <div className="invoice-upload">
        <label className="invoice-upload-control">
          <input type="file" accept=".pdf,application/pdf" onChange={scanInvoice} disabled={scanning || pending}
            aria-label={draft || entry?.hasInvoicePdf ? "Replace invoice PDF" : "Upload invoice PDF"} />
          <span className="invoice-upload-icon">{scanning ? <Spinner /> : <CloudUpload aria-hidden />}</span>
          <span>
            <strong>{scanning ? "Reading invoice…" : draft || entry?.hasInvoicePdf ? "Replace invoice PDF" : "Upload invoice PDF"}</strong>
            <small>Up to 10 MB</small>
          </span>
        </label>
        <span className="visually-hidden" role="status">{scanning ? "Reading invoice…" : ""}</span>
        {scanError && <p className="error" role="alert">{scanError}</p>}
        {draft && <div>
          <div className="invoice-attachment">
            <strong className="invoice-filename">{draft.file.name}</strong>
            <button type="button" className="icon-button invoice-remove" aria-label="Remove PDF" title="Remove PDF"
              disabled={scanning || pending} onClick={() => {
              setDraft(undefined);
              showToast("PDF removed from this entry.", "info");
              setScanError("");
            }}><X aria-hidden /></button>
          </div>
          <p className="muted invoice-review-note">Check the extracted details manually before saving.</p>
          {draft.warnings.map((warning) => <p className="muted note" key={warning}>{warning}</p>)}
        </div>}
      </div>
      <div className="stack">
        <label>
          Invoice number
          <input name="invoice" value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} required maxLength={100} />
        </label>
        <label>{supplier ? "Saved supplier" : "Saved customer"}
          <select name={supplier ? "supplierId" : "customerId"} value={partyId} onChange={(event) => setPartyId(event.target.value)}>
              <option value="">Enter a reference name</option>
            {[...contacts.values()].sort((a, b) => a.name.localeCompare(b.name)).map((contact) => <option key={contact.id} value={contact.id}>
              {contact.name}{contact.gstin ? ` · ${contact.gstin}` : ""}
            </option>)}
          </select>
        </label>
        {!partyId && <label>
          <span>{type === "SALE" ? "Customer or reference name" : "Supplier or reference name"} <span className="muted optional">(optional)</span></span>
          <input name="referenceName" value={referenceName} onChange={(event) => setReferenceName(event.target.value)} maxLength={100} />
        </label>}
        <label>
          Invoice date
          <input name="date" type="date" value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} required />
        </label>
        <label>
          Supply type
          <select
            name="supply"
            value={supply}
            onChange={(event) => setSupply(event.target.value)}
            required
          >
            <option value="" disabled>Select supply type</option>
            <option value="intra">Within state or UT</option>
            <option value="inter">Interstate</option>
          </select>
        </label>
        <label>
          {includesGst ? "Amount including GST (₹)" : "Amount before GST (₹)"}
          <input
            name="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="999999999999.99"
            step="0.01"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </label>
        <label>
          GST rate (%)
          <select
            name={rate === "other" ? undefined : "rate"}
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            required
          >
            <option value="" disabled>Select GST rate</option>
            <option value="0">0%</option>
            <option value="5">5%</option>
            <option value="18">18%</option>
            <optgroup label="Special rates">
              <option value="0.25">0.25%</option>
              <option value="1.5">1.5%</option>
              <option value="3">3%</option>
              <option value="40">40%</option>
            </optgroup>
            <option value="other">Other applicable rate</option>
          </select>
        </label>
        {rate === "other" && <label>
          Applicable GST rate (%)
          <input name="rate" type="number" inputMode="decimal" min="0" max="100" step="0.01"
            value={customRate} onChange={(event) => setCustomRate(event.target.value)} required />
        </label>}
      </div>
      <label className="checkbox">
        <input name="includesGst" type="checkbox" checked={includesGst}
          onChange={(event) => {
            const checked = event.target.checked;
            if ((draft || entry) && enteredAmount !== null && enteredAmount > 0n) {
              if (!preview) {
                showToast("Complete the GST rate and supply type before switching the amount.", "info");
                return;
              }
              const converted = checked ? preview.totalPaise : preview.taxablePaise;
              setAmount(rupees(converted).replace(/[₹,]/g, ""));
            }
            setIncludesGst(checked);
          }} />
        Invoice amount includes GST
      </label>
      {type === "PURCHASE" && (
        <label className="checkbox">
          <input name="credit" type="checkbox" checked={claimCredit} onChange={(event) => setClaimCredit(event.target.checked)} />
          Include as eligible input tax credit
        </label>
      )}
      {!entry && <InitialPaymentFields value={initialPayment} onChange={setInitialPayment} purchase={type === "PURCHASE"} />}
      {preview && (
        <div className="calculation" aria-live="polite">
          <span>Taxable value <strong>{rupees(preview.taxablePaise)}</strong></span>
          {supply === "inter" ? (
            <span>
              IGST <strong>{rupees(preview.tax.igst)}</strong>
            </span>
          ) : (
            <>
              <span>
                CGST <strong>{rupees(preview.tax.cgst)}</strong>
              </span>
              <span>
                SGST / UTGST <strong>{rupees(preview.tax.state)}</strong>
              </span>
            </>
          )}
          <span>
            Invoice total <strong>{rupees(preview.totalPaise)}</strong>
          </span>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button disabled={pending || scanning}><LoadingLabel pending={pending} label={draft ? "Saving entry and PDF…" : "Saving entry…"}>{entry ? "Save changes" : "Save entry"}</LoadingLabel></button>
    </form>
  );
}
