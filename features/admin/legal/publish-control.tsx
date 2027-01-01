"use client";

import { useActionState, useRef } from "react";
import {
  acceptanceNoticeIssue,
  policyDate,
  policyVersionPath,
  releaseIssue,
  type PolicyKey,
} from "@/lib/legal-releases";
import { AdminButton } from "../admin-button";
import { Preview } from "./editor";
import { publishPolicy } from "./publish";

export function PublishControl({
  documentKey,
  title,
  version,
  hash,
  content,
  requiresAcceptance,
  effectiveDate,
  lastDate,
}: {
  documentKey: PolicyKey;
  title: string;
  version: number;
  hash: string;
  content: string;
  requiresAcceptance: boolean;
  effectiveDate: string;
  lastDate?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, action, pending] = useActionState(
    async (_previous: string, data: FormData) =>
      publishPolicy(documentKey, version, data),
    "",
  );
  const issue =
    releaseIssue(effectiveDate, lastDate) ??
    (requiresAcceptance ? acceptanceNoticeIssue(effectiveDate) : null);
  if (issue)
    return (
      <p className="legal-warning">
        {issue} Save a new revision and submit it for review.
      </p>
    );
  return (
    <>
      <div className="admin-role-actions">
        <button type="button" onClick={() => dialog.current?.showModal()}>
          Review for publication
        </button>
      </div>
      <dialog
        ref={dialog}
        className="legal-publish-dialog"
        aria-labelledby="publication-title"
      >
        <form className="admin-form" action={action}>
          <h2 id="publication-title">
            {title} · Version {version}
          </h2>
          <p>Effective {policyDate(new Date(effectiveDate))} in India</p>
          <p>
            Publishing makes this saved text public immediately at{" "}
            {policyVersionPath(documentKey, version)}. To replace it later,
            publish a new version.
          </p>
          <p className="admin-muted">
            {requiresAcceptance
              ? "This version requires acceptance. In-app and email notices will be sent at publication; business DPA acceptance will be tracked separately."
              : "This version does not require acceptance."}
          </p>
          <Preview content={content} />
          <input type="hidden" name="hash" value={hash} />
          <label className="legal-check">
            <input name="confirm" type="checkbox" value="yes" required />I
            confirm this version is ready for public access.
          </label>
          {message && (
            <p role="alert" className="admin-error">
              {message}
            </p>
          )}
          <div className="admin-role-actions">
            <button
              type="button"
              disabled={pending}
              className="admin-button-link"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <AdminButton label="Publishing…">
              Publish version {version}
            </AdminButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
