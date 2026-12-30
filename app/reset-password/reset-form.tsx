"use client";

import { useFeedbackText, useToast } from "../toast";

import { LoadingLabel } from "../loading-indicator";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "../../lib/auth-client";

export function ResetPasswordForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useFeedbackText("error");
  const showToast = useToast();
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password"));
    setError("");
    if (newPassword !== form.get("confirmation")) {
      setError("The passwords do not match.");
      return;
    }
    setPending(true);
    try {
      const result = await authClient.resetPassword({ token, newPassword });
      if (result.error)
        setError(result.error.message ?? "Could not update your password.");
      else {
        setSaved(true);
        showToast("Password saved.");
      }
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (saved)
    return (
      <div className="auth-form">
        <p role="status" className="auth-feedback success">
          Password saved. Sign in with your email and new password.
        </p>
        <Link href="/sign-in/email" className="text-link">
          Sign in with email
        </Link>
      </div>
    );

  return (
    <form className="stack" method="post" onSubmit={submit}>
      <label>
        New password
        <input
          name="password"
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </label>
      <label>
        Confirm new password
        <input
          name="confirmation"
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </label>
      {error && (
        <p role="alert" className="auth-feedback error">
          {error}
        </p>
      )}
      <button disabled={!!pending}>
        <LoadingLabel pending={pending} label="Saving password…">
          Save password
        </LoadingLabel>
      </button>
      {error && (
        <Link className="text-link" href="/sign-in/email/forgot">
          Request a new link
        </Link>
      )}
    </form>
  );
}
