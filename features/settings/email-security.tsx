"use client";

import { useFeedbackMessage, useFeedbackText, useToast } from "@/app/toast";

import { LoadingLabel } from "@/app/loading-indicator";

import { useLedger } from "@/app/ledger-context";
import { useState, type FormEvent } from "react";
import { appPath } from "@/lib/app-path";
import { authClient } from "@/lib/auth-client";

export function EmailSecurity({
  email,
  verified,
  returnTo,
}: {
  email: string;
  verified: boolean;
  returnTo: string;
}) {
  const showToast = useToast();
  const { commit } = useLedger();
  const [candidate, setCandidate] = useState("");
  const [destination, setDestination] = useState("");
  const [otp, setOtp] = useState("");
  const [changing, setChanging] = useState(false);
  const [pending, setPending] = useState<"submit" | "verification">();
  const [notice, setNotice] = useFeedbackText("info");
  const [error, setError] = useFeedbackText("error");

  async function perform(
    action: "submit" | "verification",
    request: () => Promise<void>,
  ) {
    if (pending) return;
    setPending(action);
    setError("");
    setNotice("");
    try {
      await request();
    } catch {
      setError("Unable to continue. Try again.");
    } finally {
      setPending(undefined);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await perform("submit", async () => {
      const newEmail = candidate.trim().toLowerCase();
      if (email) {
        const { error } = await authClient.changeEmail({
          newEmail,
          callbackURL: appPath(returnTo),
        });
        if (error)
          setError(error.message ?? "Could not request an email change.");
        else {
          setChanging(false);
          setCandidate("");
          setNotice(
            "Check your current email to approve the change, then verify the new address.",
          );
        }
      } else if (destination) {
        const { error } = await authClient.emailOtp.changeEmail({
          newEmail: destination,
          otp,
        });
        if (error) setError(error.message ?? "Could not verify this code.");
        else {
          setCandidate("");
          setDestination("");
          setOtp("");
          setNotice(
            "Email verified. Open Password in Security to set your password.",
          );
          commit({
            kind: "profile",
            value: { email: destination, emailVerified: true },
          });
        }
      } else {
        const { error } = await authClient.emailOtp.requestEmailChange({
          newEmail,
        });
        if (error)
          setError(error.message ?? "Could not request a verification code.");
        else {
          setDestination(newEmail);
          showToast("Verification code sent.");
        }
      }
    });
  }

  return (
    <>
      {email && (
        <p className="muted form-intro">
          {email} {verified ? "· Verified" : "· Verification required"}
        </p>
      )}
      {(!email || changing) && (
        <form className="stack" method="post" onSubmit={submit}>
          {!email && !destination && (
            <p className="muted">
              Verify an email address to add email and password sign-in to this
              account.
            </p>
          )}
          {!destination ? (
            <label>
              {email ? "New email address" : "Email address"}
              <input
                type="email"
                autoComplete="email"
                required
                value={candidate}
                onChange={(event) => setCandidate(event.target.value)}
              />
            </label>
          ) : (
            <>
              <p className="muted">
                Enter the six-digit code sent to {destination}.
              </p>
              <label>
                Verification code
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(event) =>
                    setOtp(event.target.value.replace(/\D/g, ""))
                  }
                />
              </label>
            </>
          )}
          <div className="profile-actions">
            <button disabled={!!pending}>
              <LoadingLabel
                pending={pending === "submit"}
                label={
                  email
                    ? "Requesting email change…"
                    : destination
                      ? "Verifying email…"
                      : "Sending verification code…"
                }
              >
                {email
                  ? "Request email change"
                  : destination
                    ? "Verify email"
                    : "Send verification code"}
              </LoadingLabel>
            </button>
            {(changing || destination) && (
              <button
                type="button"
                className="secondary"
                disabled={!!pending}
                onClick={() => {
                  setChanging(false);
                  setDestination("");
                  setOtp("");
                  setError("");
                }}
              >
                {destination ? "Use a different email" : "Cancel"}
              </button>
            )}
          </div>
        </form>
      )}
      {email && !verified && (
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            void perform("verification", async () => {
              const { error } = await authClient.sendVerificationEmail({
                email,
                callbackURL: appPath(returnTo),
              });
              if (error)
                setError(
                  error.message ?? "Could not request email verification.",
                );
              else setNotice("Check your inbox for the verification link.");
            })
          }
        >
          <LoadingLabel
            pending={pending === "verification"}
            label="Sending verification link…"
          >
            Send verification link
          </LoadingLabel>
        </button>
      )}
      {email && verified && !changing && (
        <div className="profile-actions">
          <button
            type="button"
            className="secondary"
            disabled={!!pending}
            onClick={() => {
              setError("");
              setNotice("");
              setChanging(true);
            }}
          >
            Change email
          </button>
        </div>
      )}
      {notice && (
        <p className="note" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error note" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function PasswordLink({
  email,
  hasPassword,
}: {
  email: string;
  hasPassword: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useFeedbackMessage();

  async function sendLink() {
    if (pending) return;
    setPending(true);
    setMessage(undefined);
    try {
      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: appPath("/reset-password"),
      });
      setMessage(
        error
          ? {
              text: error.message ?? "Could not request a password link.",
              error: true,
            }
          : {
              text: "Check your verified email for the password link.",
              error: false,
            },
      );
    } catch {
      setMessage({ text: "Unable to continue. Try again.", error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="password-link">
      <button
        type="button"
        className={hasPassword ? "secondary" : undefined}
        disabled={pending}
        onClick={sendLink}
      >
        <LoadingLabel pending={pending} label="Sending password link…">
          {hasPassword
            ? "Send password reset link"
            : "Send password setup link"}
        </LoadingLabel>
      </button>
      {message && (
        <p
          className={message.error ? "note error" : "note"}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
