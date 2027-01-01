"use client";

import { useActionState, useState } from "react";
import { AdminButton } from "../admin-button";
import { updateDraft } from "./actions";
import { audiences, reviewIssue } from "./model";

type Version = {
  revision: number;
  content: string;
  changeSummary: string;
  audience: string;
  effectiveDate: string;
  requiresAcceptance: boolean;
  createdAt: string;
};

export function Preview({ content }: { content: string }) {
  return (
    <article className="legal-preview">
      {content
        .split(/\n\s*\n/)
        .map((paragraph, index) =>
          paragraph.startsWith("## ") ? (
            <h2 key={index}>{paragraph.slice(3)}</h2>
          ) : (
            <p key={index}>{paragraph}</p>
          ),
        )}
    </article>
  );
}

export function DraftEditor({
  documentKey,
  status,
  versions,
  canEdit,
  canReview,
  published,
}: {
  documentKey: string;
  status: string;
  versions: Version[];
  canEdit: boolean;
  canReview: boolean;
  published: boolean;
}) {
  const current = versions[0];
  const editing = canEdit && status !== "IN_REVIEW";
  const reviewing = canReview && status === "IN_REVIEW";
  const [preview, setPreview] = useState(!editing || status === "APPROVED");
  const [draft, setDraft] = useState(current);
  const [previous, setPrevious] = useState(versions[1]);
  const [result, action, pending] = useActionState(
    updateDraft.bind(null, documentKey),
    { message: "", success: false },
  );
  const issue = reviewIssue(
    draft.content,
    draft.changeSummary,
    draft.effectiveDate,
  );
  return (
    <>
      <form className="admin-card admin-form" action={action}>
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="revision" value={current.revision} />
        {editing && (
          <div className="admin-role-actions">
            <button
              type="button"
              className="admin-button-link"
              aria-pressed={!preview}
              onClick={() => setPreview(false)}
            >
              Edit
            </button>
            <button
              type="button"
              className="admin-button-link"
              aria-pressed={preview}
              onClick={() => setPreview(true)}
            >
              Preview
            </button>
          </div>
        )}
        {issue && <p className="legal-warning">{issue}</p>}
        {preview && <Preview content={draft.content} />}
        <fieldset disabled={!editing || pending} className="admin-form">
          {editing && (
            <label hidden={preview}>
              Document text
              <textarea
                name="content"
                required
                maxLength={60000}
                rows={18}
                value={draft.content}
                onChange={(e) =>
                  setDraft({ ...draft, content: e.target.value })
                }
              />
            </label>
          )}
          <h2>
            {published ? "Published settings" : "Private notice settings"}
          </h2>
          <p className="admin-muted">
            {status === "APPROVED"
              ? "Saving changes starts a new private revision. The saved version stays intact."
              : "Saving these settings sends no notices and changes no login requirements."}
          </p>
          <label>
            Change summary
            <textarea
              name="changeSummary"
              rows={3}
              maxLength={1000}
              value={draft.changeSummary}
              onChange={(e) =>
                setDraft({ ...draft, changeSummary: e.target.value })
              }
            />
          </label>
          <div className="legal-grid">
            <label>
              Audience
              <select
                name="audience"
                value={draft.audience}
                onChange={(e) =>
                  setDraft({ ...draft, audience: e.target.value })
                }
              >
                {Object.entries(audiences).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Proposed effective date
              <input
                type="date"
                name="effectiveDate"
                value={draft.effectiveDate}
                onChange={(e) =>
                  setDraft({ ...draft, effectiveDate: e.target.value })
                }
              />
            </label>
          </div>
          <label className="legal-check">
            <input
              type="checkbox"
              name="requiresAcceptance"
              checked={draft.requiresAcceptance}
              onChange={(e) =>
                setDraft({ ...draft, requiresAcceptance: e.target.checked })
              }
            />
            Require acceptance when enforcement is enabled
          </label>
        </fieldset>
        <div className="admin-role-actions">
          {editing && (
            <>
              <AdminButton name="operation" value="save">
                Save draft
              </AdminButton>
              <AdminButton
                className="admin-button-link"
                name="operation"
                value="submit"
              >
                Submit for review
              </AdminButton>
            </>
          )}
          {reviewing && (
            <>
              <AdminButton name="operation" value="approve" disabled={!!issue}>
                Approve privately
              </AdminButton>
              <AdminButton
                className="admin-button-link"
                name="operation"
                value="return"
              >
                Return for changes
              </AdminButton>
            </>
          )}
        </div>
        {result.message && (
          <p
            role="status"
            className={result.success ? "admin-success" : "admin-error"}
          >
            {result.message}
          </p>
        )}
      </form>
      {previous && (
        <details className="admin-card">
          <summary>Compare saved versions</summary>
          <label>
            Earlier version
            <select
              value={previous.revision}
              onChange={(e) =>
                setPrevious(
                  versions.find((v) => v.revision === Number(e.target.value))!,
                )
              }
            >
              {versions.slice(1).map((v) => (
                <option key={v.revision} value={v.revision}>
                  Version {v.revision} · {v.createdAt}
                </option>
              ))}
            </select>
          </label>
          <div className="legal-grid">
            {[previous, current].map((v) => (
              <section key={v.revision}>
                <h2>Version {v.revision}</h2>
                <p className="admin-muted">{v.changeSummary}</p>
                <Preview content={v.content} />
              </section>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
