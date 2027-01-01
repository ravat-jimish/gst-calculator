"use client";

import { useEffect, useState } from "react";
import { appPath } from "@/lib/app-path";
import { LoadingLabel } from "@/app/loading-indicator";

export function AnalyticsConsentPanel() {
  const [enabled, setEnabled] = useState<boolean>();
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(appPath("/api/legal/consent"), { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load analytics consent.");
        return (await response.json()) as {
          enabled: boolean;
          expiresAt: string | null;
        };
      })
      .then((consent) => {
        if (!active) return;
        setEnabled(consent.enabled);
        setExpiresAt(consent.expiresAt);
      })
      .catch(() => {
        if (active) setError("Could not load analytics consent. Try again.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function save() {
    if (enabled === undefined || pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(appPath("/api/legal/consent"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !enabled }),
      });
      if (!response.ok) throw new Error("Could not update analytics consent.");
      const consent = (await response.json()) as {
        enabled: boolean;
        expiresAt: string;
      };
      setEnabled(consent.enabled);
      setExpiresAt(consent.enabled ? consent.expiresAt : null);
    } catch {
      setError("Could not update analytics consent. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel settings-panel analytics-consent">
      <h2>Privacy and analytics</h2>
      <p className="muted">
        No analytics providers are currently active. If enabled later, optional
        analytics will stay off unless you opt in. Your choice is remembered for
        six months and applies wherever you sign in.
        {enabled && expiresAt
          ? ` Your current opt-in expires ${new Date(expiresAt).toLocaleDateString("en-IN")}.`
          : ""}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        className="secondary"
        disabled={enabled === undefined || pending}
        onClick={() => void save()}
      >
        <LoadingLabel
          pending={pending}
          label={enabled ? "Withdrawing consent…" : "Saving choice…"}
        >
          {enabled ? "Withdraw analytics consent" : "Allow optional analytics"}
        </LoadingLabel>
      </button>
    </section>
  );
}
