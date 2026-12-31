"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Building2,
  Check,
  ChartNoAxesCombined,
  LogOut,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { BrandMark } from "@/app/brand-mark";
import { flashSessionToast } from "@/app/toast";
import { appPath } from "@/lib/app-path";
import { authClient } from "@/lib/auth-client";
import { businessConstitutions, gstinPattern } from "@/lib/business";
import { invoiceTemplates } from "@/features/invoices/domain/invoice";
import { saveOnboarding } from "./actions";
import { steps, type Draft, type Step } from "./setup";
import "./onboarding.css";

const titles = {
  welcome: "Welcome to LekhaVahi",
  profile: "Your profile",
  business: "Register your business",
  settings: "Set your preferences",
  review: "Review your details",
};
const labels = ["Welcome", "Profile", "Business", "Preferences", "Review"];
const benefits = [
  {
    icon: ReceiptText,
    title: "Create invoices",
    detail: "Record sales and purchases with GST.",
  },
  {
    icon: Wallet,
    title: "Track payments",
    detail: "See who owes you and what you owe.",
  },
  {
    icon: Boxes,
    title: "Manage stock",
    detail: "Track items as you buy and sell.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Review your business",
    detail: "Check your GST ledger and reports.",
  },
];
type Invitation = {
  id: string;
  business: { name: string; gstin: string };
  role: { name: string };
};
type Action = Parameters<typeof saveOnboarding>[2];

export function Onboarding({
  initialStep,
  initialRevision,
  initialDraft,
  contact,
  invitations,
}: {
  initialStep: Step;
  initialRevision: number;
  initialDraft: Draft;
  contact: string | null;
  invitations: Invitation[];
}) {
  const [step, setStep] = useState(initialStep);
  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const revision = useRef(initialRevision);
  const latest = useRef(initialDraft);
  const saved = useRef(initialDraft);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const title = useRef<HTMLHeadingElement>(null);
  const index = steps.indexOf(step);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return () => clearTimeout(timer.current);
  }, [step]);

  // Serialize autosaves and navigation so a slow response cannot overwrite a later step.
  function submit(action: Action, invitationId?: string, logout = false) {
    clearTimeout(timer.current);
    if (action !== "save" || logout) setBusy(true);
    setError("");
    setStatus("Saving…");
    queue.current = queue.current
      .then(async () => {
        const data = latest.current;
        if (action !== "save" || data !== saved.current) {
          const result = await saveOnboarding(
            revision.current,
            data,
            action,
            invitationId,
          );
          if ("error" in result) {
            setError(result.error);
            setStatus("");
            setBusy(false);
            return;
          }
          revision.current = result.revision;
          saved.current = data;
          if (data.skipped !== result.skipped && latest.current === data) {
            saved.current = { ...data, skipped: result.skipped };
            latest.current = saved.current;
            setDraft(saved.current);
          }
          if (result.step === "complete") {
            window.location.replace(appPath());
            return;
          }
          setStep(result.step);
        }
        if (logout) {
          const result = await authClient.signOut();
          if (result.error) throw new Error();
          flashSessionToast("signedOut");
          window.location.replace(appPath());
          return;
        }
        setStatus(latest.current === data ? "Progress saved" : "Saving…");
        if (action !== "save") setBusy(false);
      })
      .catch(() => {
        setError(
          "Unable to save your progress. Check your connection and try again.",
        );
        setStatus("");
        setBusy(false);
      });
  }

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    const updated = { ...latest.current, [key]: value };
    latest.current = updated;
    setDraft(updated);
    setError("");
    setStatus("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => submit("save"), 450);
  }

  function advance(event: FormEvent) {
    event.preventDefault();
    if (!busy) submit(step === "review" ? "finish" : "next");
  }

  return (
    <main className="setup-page">
      <div className="setup-card">
        <aside className="setup-side">
          <div className="brand">
            <BrandMark />
            LekhaVahi
          </div>
          <ol aria-label="Setup progress">
            {labels.map((label, i) => (
              <li
                key={label}
                aria-current={index === i ? "step" : undefined}
                data-done={i < index}
              >
                <span>
                  {i < index ? <Check aria-label="Complete" /> : i + 1}
                </span>
                {label}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="setup-exit"
            disabled={busy}
            onClick={() => submit("save", undefined, true)}
          >
            <LogOut aria-hidden /> Sign out
          </button>
        </aside>
        <form onSubmit={advance} className="setup-form" aria-busy={busy}>
          <div className="setup-progress">
            <strong>
              Step {index + 1} of {steps.length}
            </strong>
            <span role="status">{status}</span>
          </div>
          <progress value={index + 1} max={steps.length} aria-label="Steps" />
          <h1 ref={title} tabIndex={-1}>
            {titles[step]}
          </h1>
          <fieldset disabled={busy} key={step}>
            {step === "welcome" && (
              <>
                <p>
                  Set up your workspace in a few steps. You can sign out and
                  pick up where you left off.
                </p>
                <ul className="setup-benefits">
                  {benefits.map(({ icon: Icon, title, detail }) => (
                    <li key={title}>
                      <Icon aria-hidden />
                      <div>
                        <strong>{title}</strong>
                        <p>{detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                {invitations.length > 0 && (
                  <p>
                    You have a team invitation. Confirm your profile to join.
                  </p>
                )}
              </>
            )}
            {step === "profile" && (
              <>
                <p>Tell us how to identify you in your workspace.</p>
                {contact && (
                  <div className="setup-contact">
                    <Check aria-hidden />
                    {contact}
                  </div>
                )}
                <label>
                  Full name
                  <input
                    required
                    autoComplete="name"
                    maxLength={100}
                    value={draft.name}
                    onChange={(e) => change("name", e.target.value)}
                  />
                </label>
                <label>
                  Job title (optional)
                  <input
                    autoComplete="organization-title"
                    maxLength={100}
                    placeholder="Owner, accountant, manager"
                    value={draft.jobTitle}
                    onChange={(e) => change("jobTitle", e.target.value)}
                  />
                </label>
              </>
            )}
            {step === "business" && (
              <>
                {invitations.map((row) => (
                  <div className="setup-invite" key={row.id}>
                    <Building2 aria-hidden />
                    <div>
                      <strong>{row.business.name}</strong>
                      <p>
                        {row.role.name} · {row.business.gstin}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => submit("join", row.id)}
                    >
                      Accept invitation
                    </button>
                  </div>
                ))}
                <p>
                  {invitations.length
                    ? "Or register your own business."
                    : "Use the details on your GST registration certificate. These appear on your invoices."}
                </p>
                <label>
                  Business name
                  <input
                    required
                    maxLength={100}
                    autoComplete="organization"
                    value={draft.businessName}
                    onChange={(e) => change("businessName", e.target.value)}
                  />
                </label>
                <label>
                  GSTIN
                  <input
                    required
                    maxLength={15}
                    pattern={gstinPattern}
                    title="Enter a 15-character GSTIN"
                    autoCapitalize="characters"
                    spellCheck={false}
                    placeholder="15-character GSTIN"
                    value={draft.gstin}
                    onChange={(e) =>
                      change("gstin", e.target.value.toUpperCase())
                    }
                  />
                </label>
                <label>
                  Registered business address
                  <textarea
                    required
                    rows={3}
                    maxLength={500}
                    autoComplete="street-address"
                    value={draft.address}
                    onChange={(e) => change("address", e.target.value)}
                  />
                </label>
                <label>
                  Business type (optional)
                  <select
                    value={draft.constitution}
                    onChange={(e) => change("constitution", e.target.value)}
                  >
                    <option value="">Select a business type</option>
                    {businessConstitutions.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {step === "settings" && (
              <>
                <p>
                  Choose an invoice layout and the period you usually review in
                  your GST ledger. You can change both in Settings.
                </p>
                <label>
                  Invoice template
                  <select
                    value={draft.template}
                    onChange={(e) =>
                      change("template", e.target.value as Draft["template"])
                    }
                  >
                    {(["modern", "classic", "minimal"] as const).map((key) => (
                      <option key={key} value={key}>
                        {invoiceTemplates[key].label}
                      </option>
                    ))}
                  </select>
                </label>
                <p>{invoiceTemplates[draft.template].description}</p>
                <label>
                  GST reporting period
                  <select
                    value={draft.period}
                    onChange={(e) =>
                      change("period", e.target.value as Draft["period"])
                    }
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                  </select>
                </label>
              </>
            )}
            {step === "review" && (
              <>
                <p>Check these details before creating your business.</p>
                <dl className="setup-review">
                  <dt>Full name</dt>
                  <dd>
                    {draft.name} {draft.jobTitle && "· " + draft.jobTitle}
                  </dd>
                  <dt>Business</dt>
                  <dd>{draft.businessName}</dd>
                  <dt>GSTIN</dt>
                  <dd>{draft.gstin}</dd>
                  <dt>Address</dt>
                  <dd>{draft.address}</dd>
                  {draft.constitution && (
                    <>
                      <dt>Business type</dt>
                      <dd>{draft.constitution}</dd>
                    </>
                  )}
                  <dt>Preferences</dt>
                  <dd>
                    {draft.skipped
                      ? "Default settings"
                      : invoiceTemplates[draft.template].label +
                        " · " +
                        draft.period +
                        " GST review"}
                  </dd>
                </dl>
              </>
            )}
          </fieldset>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="setup-actions">
            {index > 0 && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => submit("back")}
              >
                <ArrowLeft aria-hidden /> Back
              </button>
            )}
            {step === "settings" && (
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => submit("skip")}
              >
                Skip for now
              </button>
            )}
            <button disabled={busy} type="submit">
              {busy
                ? "Saving…"
                : step === "welcome"
                  ? "Get started"
                  : step === "review"
                    ? "Finish and open dashboard"
                    : "Continue"}
              <ArrowRight aria-hidden />
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
