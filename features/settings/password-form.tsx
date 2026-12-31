"use client";

import { useState, type FormEvent } from "react";
import { useFeedbackMessage } from "@/app/toast";
import { LoadingLabel } from "@/app/loading-indicator";
import { authClient } from "@/lib/auth-client";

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
      setMessage({
        text: "Choose a password different from your current password.",
        error: true,
      });
      return;
    }
    setPending(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (result.error) {
        setMessage({
          text: result.error.message ?? "Could not change your password.",
          error: true,
        });
      } else {
        form.reset();
        setMessage({
          text: "Password updated. Your other sessions have been signed out.",
          error: false,
        });
      }
    } catch {
      setMessage({ text: "Unable to connect. Try again.", error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="stack" method="post" onSubmit={submit}>
      <label>
        Current password
        <input
          type="password"
          name="currentPassword"
          autoComplete="current-password"
          required
        />
      </label>
      <label>
        New password
        <input
          type="password"
          name="newPassword"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
        />
      </label>
      <label>
        Confirm new password
        <input
          type="password"
          name="confirmPassword"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
        />
      </label>
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={message.error ? "error" : "success"}
        >
          {message.text}
        </p>
      )}
      <button disabled={pending}>
        <LoadingLabel pending={pending} label="Updating password…">
          Change password
        </LoadingLabel>
      </button>
    </form>
  );
}
