"use client";

import { useEffect, useState } from "react";
import { appPath } from "@/lib/app-path";

type IncidentNotice = {
  id: string;
  businessNames: string[];
  createdAt: string;
  incident: {
    title: string;
    details: string;
    reportedAt: string;
  };
};

export function SecurityIncidentNotices() {
  const [notices, setNotices] = useState<IncidentNotice[] | null>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(appPath("/api/security/incidents"), { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return [];
        if (!response.ok)
          throw new Error("Could not load security incident notices.");
        return (await response.json()) as IncidentNotice[];
      })
      .then((result) => {
        if (active) setNotices(result);
      })
      .catch(() => {
        if (active) setError("Could not load security incident notices.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function markRead(noticeId: string) {
    setPending(noticeId);
    setError("");
    try {
      const response = await fetch(appPath("/api/security/incidents"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noticeId }),
      });
      if (!response.ok) throw new Error("Could not mark the notice as read.");
      setNotices(
        (current) =>
          current?.filter((notice) => notice.id !== noticeId) ?? null,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not mark the notice as read.",
      );
    } finally {
      setPending("");
    }
  }

  if ((!notices || !notices.length) && !error) return null;
  return (
    <aside className="stack" aria-live="polite">
      {error && (
        <section className="panel legal-notice" role="alert">
          <p>{error}</p>
        </section>
      )}
      {notices?.map((notice) => (
        <section className="panel legal-notice" key={notice.id}>
          <h2>Security incident notice</h2>
          <h3>{notice.incident.title}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{notice.incident.details}</p>
          <p>
            Reported{" "}
            {new Date(notice.incident.reportedAt).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Asia/Kolkata",
            })}
            {" · "}
            Affected businesses: {notice.businessNames.join(", ")}
          </p>
          <button disabled={!!pending} onClick={() => void markRead(notice.id)}>
            {pending === notice.id ? "Saving…" : "Mark as read"}
          </button>
        </section>
      ))}
    </aside>
  );
}
