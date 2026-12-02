"use client";

import { LoadingLabel } from "./loading-indicator";

import { useEffect, useState, type FormEvent } from "react";
import { appPath } from "../lib/app-path";
import { authClient } from "../lib/auth-client";
import { normalizeIndianPhone } from "../lib/phone";
import { agreementHeaders } from "../lib/legal";
import { LegalAgreement } from "./legal-agreement";

export function PhoneForm({ signup = false, sandbox = false, link = false, onPendingChange, onLinked }: {
  signup?: boolean;
  sandbox?: boolean;
  link?: boolean;
  onLinked?: (number: string) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [phoneInput, setPhoneInput] = useState("");
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"send" | "resend" | "verify" | "ledger">();
  const [retryAt, setRetryAt] = useState(0);
  const [linked, setLinked] = useState(false);

  useEffect(() => {
    if (!retryAt) return;
    const timeout = setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [retryAt]);

  async function send(phone: string) {
    setError("");
    setPending(number ? "resend" : "send");
    onPendingChange?.(true);
    try {
      const result = await authClient.phoneNumber.sendOtp({ phoneNumber: phone });
      if (result.error) setError(result.error.message ?? "Could not send a code.");
      else {
        setNumber(phone);
        setCode("");
        setRetryAt(Date.now() + 60_000);
      }
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      setPending(undefined);
      onPendingChange?.(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!link && new FormData(event.currentTarget).get("legalAgreement") !== "on") return;
    if (!number) {
      const phone = normalizeIndianPhone(phoneInput);
      if (!phone) setError("Enter a valid Indian mobile number.");
      else await send(phone);
      return;
    }
    setPending("verify");
    let openingLedger = false;
    onPendingChange?.(true);
    setError("");
    try {
      const result = await authClient.phoneNumber.verify({
        phoneNumber: number,
        code,
        fetchOptions: link ? undefined : { headers: agreementHeaders },
        ...(link && { updatePhoneNumber: true }),
      });
      if (result.error) setError(result.error.message ?? "Could not verify the code.");
      else if (link) {
        setLinked(true);
        onLinked?.(number);
      } else {
        window.location.assign(appPath());
        openingLedger = true;
        setPending("ledger");
      }
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      if (!openingLedger) {
        setPending(undefined);
        onPendingChange?.(false);
      }
    }
  }

  if (linked) return <p className="success" role="status">{number} is verified and can now be used to sign in.</p>;

  return <form className="stack phone-form" method="post" onSubmit={submit}>
    <label>Mobile number
      <input type="tel" autoComplete="tel" placeholder="+91" value={number || phoneInput}
        onChange={(event) => setPhoneInput(event.target.value)} disabled={!!pending || !!number} maxLength={24} required />
    </label>
    {number && <>
      <label>Verification code
        <input key={number} type="text" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6}" maxLength={6} value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required />
      </label>
      <p className="muted">{sandbox ? "Sandbox mode. Use code 000000." : "Check WhatsApp or SMS for your six-digit code."}</p>
    </>}
    {!link && <LegalAgreement />}
    {error && <p role="alert" className="error">{error}</p>}
    <button disabled={!!pending}><LoadingLabel pending={!!pending && pending !== "resend"}
        label={pending === "ledger" ? "Opening ledger…" : pending === "verify" ? "Verifying code…" : "Sending code…"}>
        {!number ? "Send code" : link ? "Verify and link number" : signup ? "Verify and create account" : "Verify and sign in"}
      </LoadingLabel></button>
    {number && <div className="phone-actions">
      <button type="button" className="text-button" disabled={!!pending} onClick={() => {
        setNumber("");
        setCode("");
        setError("");
      }}>Change number</button>
      <button type="button" className="text-button" disabled={!!pending || !!retryAt} onClick={() => void send(number)}>
        <LoadingLabel pending={pending === "resend"} label="Resending code…">
          {retryAt ? "Resend available in 60 seconds" : "Resend code"}
        </LoadingLabel>
      </button>
    </div>}
  </form>;
}
