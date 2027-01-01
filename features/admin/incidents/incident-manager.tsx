"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AdminButton } from "@/features/admin/admin-button";
import { createSecurityIncident, retrySecurityIncidentEmails } from "./actions";

type BusinessOption = { id: string; name: string; gstin: string };
type Incident = {
  id: string;
  title: string;
  details: string;
  createdAt: Date;
  notices: {
    recipientEmail: string;
    emailSentAt: Date | null;
    emailAttemptCount: number;
  }[];
};
type State = { success: boolean; message: string };
const initial: State = { success: false, message: "" };

function RetryEmails({ incident }: { incident: Incident }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    retrySecurityIncidentEmails.bind(null, incident.id),
    initial,
  );
  useEffect(() => {
    if (state.success) router.refresh();
  }, [router, state]);
  const queued = incident.notices.filter((notice) => !notice.emailSentAt);
  if (!queued.length) return <p className="admin-success">Emails delivered.</p>;
  return (
    <form action={action} className="admin-form">
      <p role="status">
        {queued.length} email(s) pending. Highest attempt count:{" "}
        {Math.max(...queued.map((notice) => notice.emailAttemptCount))}.
      </p>
      <AdminButton pending={pending} label="Retrying…">
        Retry pending emails
      </AdminButton>
      {state.message && (
        <p
          role="status"
          className={state.success ? "admin-success" : "admin-error"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

export function IncidentManager({
  businesses,
  incidents,
}: {
  businesses: BusinessOption[];
  incidents: Incident[];
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    createSecurityIncident,
    initial,
  );
  useEffect(() => {
    if (state.success) router.refresh();
  }, [router, state]);
  return (
    <div className="admin-config-section">
      <section className="admin-card">
        <h2>Notify affected businesses</h2>
        <p>
          Notices go to the verified owner and currently designated,
          email-verified representatives for each selected business. Emails are
          attempted immediately; failures remain queued for retry.
        </p>
        <form action={action} className="admin-form">
          <label>
            Incident title
            <input name="title" minLength={5} maxLength={120} required />
          </label>
          <label>
            Notice details and recommended actions
            <textarea
              name="details"
              minLength={20}
              maxLength={5000}
              rows={7}
              required
            />
          </label>
          <label>
            Affected businesses
            <select
              name="businessIds"
              multiple
              required
              size={Math.min(10, Math.max(4, businesses.length))}
            >
              {businesses.map((business) => (
                <option key={business.id} value={business.id}>
                  {business.name} · {business.gstin}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-plan-active">
            <span>
              Confirm the incident details and recipient scope; notices cannot
              be recalled after delivery.
            </span>
            <input name="confirm" type="checkbox" required />
          </label>
          <div className="admin-role-actions">
            <AdminButton pending={pending} label="Creating notices…">
              Create incident and notify
            </AdminButton>
            {state.message && (
              <p
                role="status"
                className={state.success ? "admin-success" : "admin-error"}
              >
                {state.message}
              </p>
            )}
          </div>
        </form>
      </section>
      <section className="admin-card admin-config-section">
        <h2>Recent incidents</h2>
        {incidents.length ? (
          <ul className="admin-record-list">
            {incidents.map((incident) => (
              <li key={incident.id}>
                <strong>{incident.title}</strong>
                <p>
                  Reported{" "}
                  {new Date(incident.createdAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "Asia/Kolkata",
                  })}
                  {" · "}
                  {incident.notices.length} recipient(s)
                </p>
                <details>
                  <summary>Incident notice details</summary>
                  <p>{incident.details}</p>
                  <ul>
                    {incident.notices.map((notice) => (
                      <li key={notice.recipientEmail}>
                        {notice.recipientEmail} ·{" "}
                        {notice.emailSentAt ? "email sent" : "email pending"}
                      </li>
                    ))}
                  </ul>
                </details>
                <RetryEmails incident={incident} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="admin-muted">
            No security incidents have been recorded.
          </p>
        )}
      </section>
    </div>
  );
}
