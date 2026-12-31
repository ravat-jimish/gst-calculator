"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { adminAuthClient } from "./auth-client";

export function AdminLogin({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      // Clear any previous incomplete administrator session before a new sign-in.
      await adminAuthClient.signOut();
      const result = await adminAuthClient.signIn.email({
        email: String(data.get("email")),
        password: String(data.get("password")),
        rememberMe: true,
      });
      if (result.error) {
        setError(result.error.message || "Unable to sign in.");
        return;
      }
      if (
        result.data &&
        "twoFactorRedirect" in result.data &&
        result.data.twoFactorRedirect
      )
        router.replace("/admin/verify");
      else router.replace("/admin");
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form method="post" className="admin-form" onSubmit={submit}>
      {!configured && (
        <p role="alert" className="admin-error">
          Administrator authentication requires server configuration.
        </p>
      )}
      <label>
        Email address
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}
      <button disabled={busy || !configured}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <Link className="admin-muted" href="/admin/forgot-password">
        Forgot password?
      </Link>
    </form>
  );
}

export function AdminAuthenticator({ setup = false }: { setup?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [totpUri, setTotpUri] = useState("");
  const key = totpUri ? new URL(totpUri).searchParams.get("secret") || "" : "";
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [recovery, setRecovery] = useState(false);
  async function enroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const password = String(new FormData(event.currentTarget).get("password"));
    try {
      const { data, error } = await adminAuthClient.twoFactor.enable({
        password,
        method: "totp",
      });
      if (error || data?.method !== "totp" || !data.totpURI) {
        setError(error?.message || "Unable to set up your authenticator.");
        return;
      }
      setTotpUri(data.totpURI);
      setBackupCodes(data.backupCodes || []);
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const code = String(new FormData(event.currentTarget).get("code")).trim();
    try {
      const result = recovery
        ? await adminAuthClient.twoFactor.verifyBackupCode({ code })
        : await adminAuthClient.twoFactor.verifyTotp({ code });
      if (result.error) {
        setError(result.error.message || "Invalid code. Please try again.");
        return;
      }
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-form">
      {setup && !totpUri ? (
        <form method="post" className="admin-form" onSubmit={enroll}>
          <p>Confirm your password to set up an authenticator app.</p>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button disabled={busy}>
            {busy ? "Preparing…" : "Set up authenticator"}
          </button>
        </form>
      ) : (
        <form method="post" className="admin-form" onSubmit={verify}>
          {setup && (
            <div className="admin-setup-details">
              <p>
                Scan this QR code with Google Authenticator, Microsoft
                Authenticator or another authenticator app.
              </p>
              <div className="admin-authenticator-qr">
                <QRCodeSVG
                  value={totpUri}
                  size={220}
                  level="M"
                  marginSize={4}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  title="Scan to register LekhaVahi Admin"
                />
              </div>
              <details className="admin-manual-setup">
                <summary>Enter setup key manually</summary>
                <p>
                  Create a time-based account named LekhaVahi Admin in your
                  authenticator app.
                </p>
                <code className="admin-key">{key}</code>
              </details>
              <p>
                Save these one-time recovery codes securely before continuing.
              </p>
              <div className="admin-backup-codes">
                {backupCodes.map((code) => (
                  <code key={code}>{code}</code>
                ))}
              </div>
            </div>
          )}
          <label>
            {recovery ? "Recovery code" : "6-digit authenticator code"}
            <input
              key={String(recovery)}
              name="code"
              autoComplete="one-time-code"
              inputMode={recovery ? "text" : "numeric"}
              pattern={recovery ? undefined : "[0-9]{6}"}
              required
            />
          </label>
          <button disabled={busy}>{busy ? "Verifying…" : "Verify"}</button>
          {!setup && (
            <button
              type="button"
              className="secondary"
              onClick={() => setRecovery(!recovery)}
            >
              {recovery ? "Use authenticator code" : "Use a recovery code"}
            </button>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="admin-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function AdminSignOut() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  return (
    <div>
      <button
        className="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const result = await adminAuthClient.signOut();
            if (result.error) throw new Error();
            router.replace("/admin/login");
            router.refresh();
          } catch {
            setError("Sign-out failed. Try again.");
            setBusy(false);
          }
        }}
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
