"use client";

import { flashSessionToast, useFeedbackText, useToast } from "@/app/toast";

import { LoadingLabel } from "@/app/loading-indicator";

import { useEffect, useId, useState, type FormEvent } from "react";
import { appPath } from "@/lib/app-path";
import { authClient } from "@/lib/auth-client";
import { normalizeIndianPhone } from "@/lib/phone";
import { policyConsentHeaders, type PolicyConsentVersions } from "@/lib/legal";
import { LegalAgreement } from "@/app/legal-agreement";

export function PhoneForm({
  signup = false,
  sandbox = false,
  link = false,
  signedInPath = "/",
  consentPolicies,
  onPendingChange,
  onLinked,
}: {
  signup?: boolean;
  sandbox?: boolean;
  link?: boolean;
  signedInPath?: string;
  consentPolicies?: {
    versions: PolicyConsentVersions;
    termsHref: string;
    privacyHref: string;
  };
  onLinked?: (number: string) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const showToast = useToast();
  const phoneId = useId();
  const [phoneInput, setPhoneInput] = useState("");
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useFeedbackText("error");
  const [pending, setPending] = useState<
    "send" | "resend" | "verify" | "ledger"
  >();
  const [retryAt, setRetryAt] = useState(0);
  const [linked, setLinked] = useState(false);

  useEffect(() => {
    if (!retryAt) return;
    const timeout = setTimeout(
      () => setRetryAt(0),
      Math.max(0, retryAt - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [retryAt]);

  async function send(phone: string) {
    setError("");
    setPending(number ? "resend" : "send");
    onPendingChange?.(true);
    try {
      const result = await authClient.phoneNumber.sendOtp({
        phoneNumber: phone,
      });
      if (result.error)
        setError(result.error.message ?? "Could not send a code.");
      else {
        setNumber(phone);
        setCode("");
        setRetryAt(Date.now() + 60_000);
        showToast(
          number ? "Verification code resent." : "Verification code sent.",
        );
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
    const data = new FormData(event.currentTarget);
    if (
      !link &&
      (data.get("termsAccepted") !== "on" ||
        (signup && data.get("privacyAcknowledged") !== "on"))
    )
      return;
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
      let headers: HeadersInit | undefined;
      if (!link) {
        if (!consentPolicies) {
          setError(
            "Current policy details are unavailable. Reload and try again.",
          );
          return;
        }
        headers = policyConsentHeaders(consentPolicies.versions, {
          intent: signup ? "signup" : "signin",
          privacyAcknowledged: data.get("privacyAcknowledged") === "on",
          ...(signup && {
            analyticsConsent: data.get("analyticsConsent") === "on",
          }),
        });
      }
      const result = await authClient.phoneNumber.verify({
        phoneNumber: number,
        code,
        fetchOptions: headers ? { headers } : undefined,
        ...(link && { updatePhoneNumber: true }),
      });
      if (result.error)
        setError(result.error.message ?? "Could not verify the code.");
      else if (link) {
        setLinked(true);
        showToast("Phone number verified and linked.");
        onLinked?.(number);
      } else {
        flashSessionToast("signedIn");
        window.location.assign(appPath(signedInPath));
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

  if (linked)
    return (
      <p className="success" role="status">
        {number} is verified and can now be used to sign in.
      </p>
    );

  return (
    <form className="stack phone-form" method="post" onSubmit={submit}>
      <div className="phone-field">
        <label htmlFor={phoneId}>Mobile number</label>
        <div className="phone-number">
          <span className="phone-prefix" id={phoneId + "-country"}>
            <svg viewBox="0 0 30 20" width="24" height="16" aria-hidden="true">
              <path fill="#FF9933" d="M0 0h30v7H0z" />
              <path fill="#fff" d="M0 7h30v6H0z" />
              <path fill="#138808" d="M0 13h30v7H0z" />
              <circle
                cx="15"
                cy="10"
                r="2.55"
                fill="none"
                stroke="#000080"
                strokeWidth=".45"
              />
              {Array.from({ length: 12 }, (_, index) => (
                <path
                  key={index}
                  d="M12.5 10h5"
                  stroke="#000080"
                  strokeWidth=".22"
                  transform={`rotate(${index * 15} 15 10)`}
                />
              ))}
            </svg>
            <span className="visually-hidden">India </span>+91
          </span>
          <input
            id={phoneId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            aria-describedby={phoneId + "-country"}
            value={number ? number.slice(3) : phoneInput}
            onChange={(event) => {
              const local = event.target.value.replace(/^\s*\+91\s*/, "");
              const normalized = normalizeIndianPhone(local);
              setPhoneInput(normalized ? normalized.slice(3) : local);
            }}
            disabled={!!pending || !!number}
            maxLength={24}
            required
          />
        </div>
      </div>
      {number && (
        <>
          <label>
            Verification code
            <input
              key={number}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, ""))
              }
              required
            />
          </label>
          <p className="muted">
            {sandbox
              ? "Sandbox mode. Use code 000000."
              : "Check WhatsApp or SMS for your six-digit code."}
          </p>
        </>
      )}
      {!link && consentPolicies && (
        <LegalAgreement
          versions={consentPolicies.versions}
          termsHref={consentPolicies.termsHref}
          privacyHref={consentPolicies.privacyHref}
          signup={signup}
        />
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button disabled={!!pending}>
        <LoadingLabel
          pending={!!pending && pending !== "resend"}
          label={
            pending === "ledger"
              ? "Opening ledger…"
              : pending === "verify"
                ? "Verifying code…"
                : "Sending code…"
          }
        >
          {!number
            ? "Send code"
            : link
              ? "Verify and link number"
              : signup
                ? "Verify and create account"
                : "Verify and sign in"}
        </LoadingLabel>
      </button>
      {number && (
        <div className="phone-actions">
          <button
            type="button"
            className="text-button"
            disabled={!!pending}
            onClick={() => {
              setNumber("");
              setCode("");
              setError("");
            }}
          >
            Change number
          </button>
          <button
            type="button"
            className="text-button"
            disabled={!!pending || !!retryAt}
            onClick={() => void send(number)}
          >
            <LoadingLabel
              pending={pending === "resend"}
              label="Resending code…"
            >
              {retryAt ? "Resend available in 60 seconds" : "Resend code"}
            </LoadingLabel>
          </button>
        </div>
      )}
    </form>
  );
}
