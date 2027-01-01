"use client";

import { AdminLink as Link } from "@/features/admin/admin-link";
import { useState, type FormEvent } from "react";
import { appPath } from "@/lib/app-path";
import { adminAuthClient } from "./auth-client";
import { AdminButton } from "./admin-button";

export function AdminPasswordForm({ token }: { token?: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      if (token && form.get("password") !== form.get("confirmation")) {
        setMessage("Passwords do not match.");
        return;
      }
      const result = token
        ? await adminAuthClient.resetPassword({
            token,
            newPassword: String(form.get("password")),
          })
        : await adminAuthClient.requestPasswordReset({
            email: String(form.get("email")),
            redirectTo: appPath("/admin/reset-password"),
          });
      if (result.error) {
        setMessage(result.error.message || "Unable to complete the request.");
        return;
      }
      setSuccess(true);
      setMessage(
        token
          ? "Password updated. Sign in again with your authenticator."
          : "If the administrator account exists, a reset link has been sent to its email address.",
      );
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-form">
      {!success && (
        <form method="post" className="admin-form" onSubmit={submit}>
          {token ? (
            <>
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
              <label>
                Confirm password
                <input
                  name="confirmation"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
            </>
          ) : (
            <label>
              Administrator email
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
          )}
          <AdminButton
            pending={busy}
            label={token ? "Saving password…" : "Sending reset link…"}
          >
            {token ? "Save password" : "Send reset link"}
          </AdminButton>
        </form>
      )}
      {message && (
        <p role="status" className={success ? "admin-muted" : "admin-error"}>
          {message}
        </p>
      )}
      <Link href="/admin/login">Back to sign in</Link>
    </div>
  );
}
