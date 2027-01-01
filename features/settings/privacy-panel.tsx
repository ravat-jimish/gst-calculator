"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { appPath } from "@/lib/app-path";
import { LoadingLabel } from "@/app/loading-indicator";

type PrivacyState = {
  closureRequestedAt: string | null;
  deletionScheduledAt: string | null;
  skipExportWindow: boolean;
  requests: {
    kind: string;
    status: string;
    createdAt: string;
    exportUntil: string | null;
    skippedExportWindow: boolean;
    cancelledAt: string | null;
  }[];
};

function dateLabel(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function PrivacyPanel({
  hasPassword,
  phoneVerified,
}: {
  hasPassword: boolean;
  phoneVerified: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<PrivacyState>();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [skipExportWindow, setSkipExportWindow] = useState(false);
  const [pending, setPending] = useState<
    "load" | "export" | "close" | "cancel" | "idle"
  >("load");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setPending("load");
    try {
      const response = await fetch(appPath("/api/privacy"), {
        cache: "no-store",
      });
      if (!response.ok)
        throw new Error("Could not load privacy request status.");
      setState((await response.json()) as PrivacyState);
      setError("");
    } catch {
      setError("Could not load privacy request status. Reload and try again.");
    } finally {
      setPending("idle");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const passwordFields = hasPassword
    ? {
        password,
        setPassword,
      }
    : null;

  async function runAction(action: "close" | "cancel") {
    setPending(action);
    setError("");
    setMessage("");
    try {
      const response = await fetch(appPath("/api/privacy"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          password: passwordFields?.password,
          confirm: confirmation,
          skipExportWindow: action === "close" && skipExportWindow,
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        deletionScheduledAt?: string;
        skipExportWindow?: boolean;
        cancelled?: boolean;
      };
      if (!response.ok) throw new Error(result.message ?? "Request failed.");
      setPassword("");
      setConfirmation("");
      setSkipExportWindow(false);
      setMessage(
        action === "cancel"
          ? "Account closure cancelled. Your access has been restored."
          : result.skipExportWindow
            ? "Account deletion has been queued immediately."
            : `Account closure is scheduled for ${dateLabel(result.deletionScheduledAt!)}. You can cancel before then.`,
      );
      await load();
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not complete the request.",
      );
    } finally {
      setPending("idle");
    }
  }

  async function exportData() {
    setPending("export");
    setError("");
    setMessage("");
    try {
      const response = await fetch(appPath("/api/privacy/export"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: passwordFields?.password }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { message?: string };
        throw new Error(
          result.message ?? "Could not create the account export.",
        );
      }
      const archive = await response.blob();
      const url = URL.createObjectURL(archive);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lekhavahi-account-export-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setPassword("");
      setMessage("Your account export was downloaded.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not create the account export.",
      );
    } finally {
      setPending("idle");
    }
  }

  const closurePending = !!state?.deletionScheduledAt;
  const exportOpen =
    !state?.deletionScheduledAt ||
    (!state.skipExportWindow &&
      new Date(state.deletionScheduledAt).getTime() > Date.now());
  return (
    <section className="panel settings-panel privacy-requests">
      <h2>Privacy requests and account closure</h2>
      <p className="muted">
        Download account data and records for businesses you own. Businesses
        where you are only a team member are excluded.
      </p>
      {!hasPassword && (
        <p className="muted">
          Phone-only accounts must sign in with a fresh code on their verified
          phone within five minutes before requesting an export or closure.
          {!phoneVerified && " Verify a phone number before continuing."}
        </p>
      )}
      {hasPassword && (
        <label>
          Current password for identity verification
          <input
            type="password"
            autoComplete="current-password"
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="success" role="status">
          {message}
        </p>
      )}
      {state && closurePending ? (
        <div className="stack">
          <p>
            Account deletion is scheduled for{" "}
            <strong>{dateLabel(state.deletionScheduledAt!)}</strong>.
            {!state.skipExportWindow &&
              " Your export window remains open until then; team access has been revoked."}
            {state.skipExportWindow &&
              " The export window was skipped and team access has been revoked."}
          </p>
          {exportOpen && (
            <button
              type="button"
              disabled={pending !== "idle"}
              onClick={() => void exportData()}
            >
              <LoadingLabel
                pending={pending === "export"}
                label="Preparing export…"
              >
                Download my data
              </LoadingLabel>
            </button>
          )}
          {!state.skipExportWindow && (
            <form
              className="stack"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                void runAction("cancel");
              }}
            >
              <label>
                Type CANCEL to restore account access
                <input
                  required
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="secondary"
                disabled={pending !== "idle"}
              >
                <LoadingLabel
                  pending={pending === "cancel"}
                  label="Cancelling closure…"
                >
                  Cancel account closure
                </LoadingLabel>
              </button>
            </form>
          )}
        </div>
      ) : state ? (
        <div className="stack">
          {exportOpen && (
            <button
              type="button"
              disabled={pending !== "idle"}
              onClick={() => void exportData()}
            >
              <LoadingLabel
                pending={pending === "export"}
                label="Preparing export…"
              >
                Download my data
              </LoadingLabel>
            </button>
          )}
          <form
            className="stack"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              void runAction("close");
            }}
          >
            <label className="checkbox">
              <input
                type="checkbox"
                checked={skipExportWindow}
                onChange={(event) => setSkipExportWindow(event.target.checked)}
              />
              Skip the 30-day export window and queue immediate deletion
            </label>
            <p className="muted">
              Team access is revoked when closure is requested. Without
              skipping, you have 30 days to export your data and cancel closure.
              Skipping closes that window and cannot be cancelled.
            </p>
            <label>
              Type{" "}
              {skipExportWindow ? "DELETE MY ACCOUNT NOW" : "CLOSE MY ACCOUNT"}{" "}
              to confirm
              <input
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <button
              type="submit"
              className="secondary"
              disabled={pending !== "idle"}
            >
              <LoadingLabel
                pending={pending === "close"}
                label="Scheduling closure…"
              >
                Request account closure
              </LoadingLabel>
            </button>
          </form>
        </div>
      ) : null}
      {state?.requests.length ? (
        <details>
          <summary>Recent privacy request activity</summary>
          <ul>
            {state.requests.map((request, index) => (
              <li key={`${request.kind}-${request.createdAt}-${index}`}>
                {request.kind === "DATA_EXPORT"
                  ? "Data export"
                  : "Account closure"}
                {" · "}
                {request.status.toLowerCase().replaceAll("_", " ")}
                {" · "}
                {dateLabel(request.createdAt)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
