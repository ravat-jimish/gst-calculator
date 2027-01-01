"use client";

import { flashSessionToast, useFeedbackText, useToast } from "./toast";

import { homeTitle } from "../lib/seo";
import { ScreenTitle } from "./screen-title";
import { LoadingLabel, Spinner } from "./loading-indicator";
import { LogOut } from "lucide-react";
import { appPath } from "../lib/app-path";
import { authClient } from "../lib/auth-client";
import { PhoneForm } from "@/features/settings/phone-form";
import { LegalAgreement } from "./legal-agreement";
import { policyConsentHeaders, type PolicyConsentVersions } from "../lib/legal";
import { useLedger } from "./ledger-context";
import { useEffect, useState, type FormEvent } from "react";

export function LoginForm({
  phoneSandbox,
  startWithEmail,
  startWithReset,
  verification,
  signedInPath = "/",
  invitation = false,
  consentPolicies,
}: {
  phoneSandbox: boolean;
  startWithEmail: boolean;
  startWithReset: boolean;
  verification?: "success" | "error";
  signedInPath?: string;
  invitation?: boolean;
  consentPolicies: {
    versions: PolicyConsentVersions;
    termsHref: string;
    privacyHref: string;
  };
}) {
  const callbackURL = appPath(
    invitation ? signedInPath + "?verified=1" : "/sign-in/email/verified",
  );
  const showToast = useToast();
  const [signup, setSignup] = useState(false);
  const [emailMode, setEmailMode] = useState(startWithEmail);
  const [forgot, setForgot] = useState(startWithReset);
  const [emailAddress, setEmailAddress] = useState("");
  const [phonePending, setPhonePending] = useState(false);
  const [error, setError] = useFeedbackText("error");
  const [pending, setPending] = useState<
    "submit" | "verification" | "ledger"
  >();
  const [notice, setNotice] = useFeedbackText(
    "info",
    verification === "success"
      ? "Email verified. Sign in with your password."
      : "",
  );
  const [verificationRequired, setVerificationRequired] = useState(
    verification === "error",
  );

  useEffect(() => {
    if (verification === "success") showToast("Email verified.");
    if (verification === "error")
      showToast("This verification link is invalid or expired.", "error");
  }, [showToast, verification]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    if (
      !forgot &&
      (data.get("termsAccepted") !== "on" ||
        (signup && data.get("privacyAcknowledged") !== "on"))
    )
      return;
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    setError("");
    setNotice("");
    setVerificationRequired(false);
    setPending("submit");
    let openingLedger = false;
    try {
      if (forgot) {
        const result = await authClient.requestPasswordReset({
          email,
          redirectTo: appPath("/reset-password"),
        });
        if (result.error)
          setError(
            result.error.message ?? "Could not request a password reset.",
          );
        else
          setNotice(
            "If a verified account uses this email, you’ll receive a password reset link.",
          );
        return;
      }
      const result = signup
        ? await authClient.signUp.email({
            name: String(data.get("name")).trim(),
            email,
            password,
            callbackURL,
            fetchOptions: {
              headers: policyConsentHeaders(consentPolicies.versions, {
                intent: "signup",
                privacyAcknowledged: data.get("privacyAcknowledged") === "on",
                analyticsConsent: data.get("analyticsConsent") === "on",
              }),
            },
          })
        : await authClient.signIn.email({
            email,
            password,
            callbackURL,
            fetchOptions: {
              headers: policyConsentHeaders(consentPolicies.versions, {
                intent: "signin",
                privacyAcknowledged: data.get("privacyAcknowledged") === "on",
              }),
            },
          });
      if (result.error?.code === "EMAIL_NOT_VERIFIED") {
        setVerificationRequired(true);
        setNotice(
          "Verify your email before signing in. Check your inbox for the link.",
        );
      } else if (result.error)
        setError(result.error.message ?? "Unable to continue.");
      else if (signup) {
        setVerificationRequired(true);
        setNotice(
          invitation
            ? "Verify your email using the link in your inbox, then sign in to join the business."
            : "Check your inbox for a verification link if this is a new account.",
        );
      } else {
        flashSessionToast("signedIn");
        window.location.assign(appPath(signedInPath));
        openingLedger = true;
        setPending("ledger");
      }
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      if (!openingLedger) setPending(undefined);
    }
  }

  const method = emailMode ? "email" : "phone";
  const heading = forgot
    ? "Reset password"
    : signup
      ? "Create an account"
      : `Sign in with ${method}`;

  return (
    <>
      <ScreenTitle
        title={
          forgot
            ? "Request a password reset | LekhaVahi"
            : signup
              ? "Create an account | LekhaVahi"
              : emailMode || startWithReset
                ? "Sign in | LekhaVahi"
                : homeTitle
        }
      />
      <h1 id="auth-heading">{heading}</h1>
      {invitation && !forgot && (
        <p className="muted">
          Use the email address that received the invitation. You’ll join the
          business automatically after verification and sign-in.
        </p>
      )}
      {verification === "error" && !forgot && verificationRequired && (
        <p role="alert" className="auth-feedback error">
          This verification link is invalid or expired.
        </p>
      )}
      {emailMode ? (
        <form method="post" onSubmit={submit} className="auth-form">
          {signup && (
            <label>
              Name
              <input name="name" autoComplete="name" maxLength={100} required />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              value={emailAddress}
              onChange={(event) => setEmailAddress(event.target.value)}
            />
          </label>
          {!forgot && (
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={8}
                autoComplete={signup ? "new-password" : "current-password"}
                required
              />
            </label>
          )}
          {!forgot && (
            <LegalAgreement
              key={signup ? "signup" : "signin"}
              versions={consentPolicies.versions}
              termsHref={consentPolicies.termsHref}
              privacyHref={consentPolicies.privacyHref}
              signup={signup}
            />
          )}
          {notice && (
            <p role="status" className="auth-feedback auth-notice">
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="auth-feedback error">
              {error}
            </p>
          )}
          <button disabled={!!pending}>
            <LoadingLabel
              pending={pending === "submit" || pending === "ledger"}
              label={
                pending === "ledger"
                  ? "Opening ledger…"
                  : forgot
                    ? "Sending reset link…"
                    : signup
                      ? "Creating account…"
                      : "Signing in…"
              }
            >
              {forgot
                ? "Send password reset link"
                : signup
                  ? "Create account"
                  : "Sign in"}
            </LoadingLabel>
          </button>
          {verificationRequired && !forgot && (
            <button
              type="button"
              className="secondary"
              disabled={!!pending || !emailAddress.trim()}
              onClick={async () => {
                setPending("verification");
                setError("");
                setNotice("");
                try {
                  const { error } = await authClient.sendVerificationEmail({
                    email: emailAddress.trim(),
                    callbackURL,
                  });
                  if (error)
                    setError(
                      error.message ?? "Could not request verification.",
                    );
                  else
                    setNotice(
                      "If verification is still needed, check your inbox for a link.",
                    );
                } catch {
                  setError("Unable to connect. Try again.");
                } finally {
                  setPending(undefined);
                }
              }}
            >
              <LoadingLabel
                pending={pending === "verification"}
                label="Sending verification link…"
              >
                Send verification link
              </LoadingLabel>
            </button>
          )}
          {!signup && (
            <button
              type="button"
              className="text-button auth-forgot"
              disabled={!!pending}
              onClick={() => {
                setForgot(!forgot);
                setNotice("");
                setError("");
                setVerificationRequired(false);
              }}
            >
              {forgot ? "Back to email sign-in" : "Forgot password?"}
            </button>
          )}
        </form>
      ) : (
        <PhoneForm
          key={String(signup)}
          signup={signup}
          sandbox={phoneSandbox}
          signedInPath={signedInPath}
          consentPolicies={consentPolicies}
          onPendingChange={setPhonePending}
        />
      )}
      <div className="auth-options">
        {!invitation && (
          <button
            type="button"
            className="secondary"
            disabled={!!pending || phonePending}
            onClick={() => {
              setEmailMode(!emailMode);
              setForgot(false);
              setNotice("");
              setVerificationRequired(false);
              setError("");
            }}
          >
            {signup
              ? emailMode
                ? "Sign up with phone"
                : "Sign up with email"
              : emailMode
                ? "Sign in with phone"
                : "Sign in with email"}
          </button>
        )}
        <button
          type="button"
          className="text-button"
          disabled={!!pending || phonePending}
          onClick={() => {
            setSignup(!signup);
            setEmailMode(invitation);
            setForgot(false);
            setNotice("");
            setVerificationRequired(false);
            setError("");
          }}
        >
          {signup
            ? "Already registered? Sign in"
            : "New here? Create an account"}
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
            } else {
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
