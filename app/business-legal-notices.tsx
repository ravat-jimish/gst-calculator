"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { appPath } from "@/lib/app-path";

type Notices = {
  privacy: {
    version: string;
    title: string;
    effectiveDate: string | null;
    href: string;
  } | null;
  dpa: Array<{
    businessId: string;
    businessName: string;
    version: string;
    title: string;
    effectiveDate: string;
    href: string;
    canAccept: boolean;
    ownerEmailVerified: boolean;
    representative: boolean;
  }>;
};

export function BusinessLegalNotices() {
  const [notices, setNotices] = useState<Notices | null>();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    const response = await fetch(appPath("/api/legal/notices"), {
      cache: "no-store",
    });
    if (response.status === 401) {
      setNotices(null);
      return;
    }
    if (!response.ok) throw new Error("Could not load legal notices.");
    setNotices((await response.json()) as Notices);
  }

  useEffect(() => {
    let active = true;
    fetch(appPath("/api/legal/notices"), { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error("Could not load legal notices.");
        return (await response.json()) as Notices;
      })
      .then((result) => {
        if (active) setNotices(result);
      })
      .catch(() => {
        if (active) setError("Could not load legal notices.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function respond(
    policy: "privacy" | "dpa",
    version: string,
    businessId?: string,
  ) {
    const key = policy + ":" + version + ":" + (businessId ?? "");
    setPending(key);
    setError("");
    try {
      const response = await fetch(appPath("/api/legal/notices"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy, version, businessId }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(result.error ?? "Could not save your response.");
      await refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save your response.",
      );
    } finally {
      setPending("");
    }
  }

  if (!notices || (!notices.privacy && !notices.dpa.length && !error))
    return null;
  return (
    <aside className="stack" aria-live="polite">
      {error && (
        <section className="panel legal-notice" role="alert">
          <p>{error}</p>
        </section>
      )}
      {notices.privacy && (
        <section className="panel legal-notice">
          <h2>{notices.privacy.title} reminder</h2>
          <p>
            Please review and acknowledge the{" "}
            {notices.privacy.effectiveDate
              ? `Privacy Policy effective ${notices.privacy.effectiveDate}`
              : "current Privacy Policy"}
            . This is a reminder only; it does not restrict your business
            access.
          </p>
          <div className="team-buttons">
            <Link href={appPath(notices.privacy.href)} className="text-link">
              Review Privacy Policy
            </Link>
            <button
              disabled={!!pending}
              onClick={() => void respond("privacy", notices.privacy!.version)}
            >
              {pending.startsWith("privacy:") ? "Saving…" : "Acknowledge"}
            </button>
          </div>
        </section>
      )}
      {notices.dpa.map((notice) => (
        <section
          className="panel legal-notice"
          key={notice.businessId + ":" + notice.version}
        >
          <h2>Business DPA · {notice.businessName}</h2>
          <p>
            Review version {notice.version.slice("release:".length)}. Effective{" "}
            {notice.effectiveDate}. Required business actions are restricted
            after the effective date until this DPA is accepted. Viewing and
            exports remain available.
          </p>
          {!notice.canAccept && (
            <p className="muted">
              {!notice.ownerEmailVerified
                ? "The owner must verify their email before this DPA can be accepted."
                : notice.representative
                  ? "Your verified email is required to accept this DPA."
                  : "The owner must accept this DPA or designate a representative."}
            </p>
          )}
          <div className="team-buttons">
            <Link href={appPath(notice.href)} className="text-link">
              Review DPA
            </Link>
            {notice.canAccept && (
              <button
                disabled={!!pending}
                onClick={() =>
                  void respond("dpa", notice.version, notice.businessId)
                }
              >
                {pending.startsWith("dpa:")
                  ? "Recording acceptance…"
                  : "Accept for business"}
              </button>
            )}
          </div>
        </section>
      ))}
    </aside>
  );
}
