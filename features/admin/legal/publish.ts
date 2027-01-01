"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { after } from "next/server";
import { sendPublishedPolicyNotices } from "@/features/legal/release-notices";
import {
  acceptanceNoticeIssue,
  isPolicyKey,
  policyPaths,
  releaseIssue,
} from "@/lib/legal-releases";
import { requireAdmin, requireCurrentPermission } from "../access";
import { reviewIssue } from "./model";

export async function publishPolicy(
  key: string,
  revision: number,
  form: FormData,
) {
  const actor = await requireAdmin("legal:publish");
  if (!isPolicyKey(key) || !Number.isSafeInteger(revision) || revision < 1)
    return "Invalid policy or version.";
  if (form.get("confirm") !== "yes")
    return "Confirm that this version will be publicly accessible.";

  let issue: string | null;
  try {
    issue = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, "legal:publish");
        // Serialize publication and edits of this document, including concurrent confirmations.
        await tx.$queryRaw`SELECT "key" FROM "LegalDocument" WHERE "key" = ${key} FOR UPDATE`;
        const document = await tx.legalDocument.findUnique({
          where: { key },
          select: { title: true, revision: true, status: true },
        });
        if (document?.revision !== revision || document.status !== "APPROVED")
          return "Only the current privately approved version can be published.";

        const draft = await tx.legalDraft.findUniqueOrThrow({
          where: { documentKey_revision: { documentKey: key, revision } },
        });
        const date = draft.effectiveDate?.toISOString().slice(0, 10) ?? "";
        const problem = reviewIssue(draft.content, draft.changeSummary, date);
        if (problem || !draft.effectiveDate)
          return problem ?? "Missing effective date.";
        const hash = createHash("sha256").update(draft.content).digest("hex");
        if (hash !== draft.contentHash || hash !== form.get("hash"))
          return "The approved text changed. Refresh and review the version again.";
        const latest = await tx.legalRelease.findFirst({
          where: { documentKey: key },
          orderBy: { effectiveDate: "desc" },
          select: { effectiveDate: true, revision: true },
        });
        if (latest && latest.revision >= revision)
          return "This version has already been published.";
        const timing = releaseIssue(
          date,
          latest?.effectiveDate.toISOString().slice(0, 10),
        );
        if (timing) return timing;
        if (draft.requiresAcceptance) {
          const notice = acceptanceNoticeIssue(date);
          if (notice) return notice;
        }

        const detail = document.title + " · v" + revision;
        const approval = await tx.adminAuditLog.findFirst({
          where: {
            targetType: "legal_document",
            targetId: key,
            action: "LEGAL_APPROVE",
            detail,
          },
          orderBy: { createdAt: "desc" },
          select: { actorId: true },
        });
        if (!approval)
          return "No approval record was found for this version. Submit a new revision for review.";
        await tx.legalRelease.create({
          data: {
            documentKey: key,
            revision,
            title: document.title,
            content: draft.content,
            contentHash: hash,
            effectiveDate: draft.effectiveDate,
            audience: draft.audience,
            changeSummary: draft.changeSummary,
            requiresAcceptance: draft.requiresAcceptance,
            approvedBy: approval.actorId,
            publishedBy: actor.id,
          },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            action: "LEGAL_PUBLISH",
            targetType: "legal_document",
            targetId: key,
            detail: detail + " · Effective " + date + " · SHA-256 " + hash,
          },
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Publication could not be completed. Refresh and check the release history.";
  }
  if (issue) return issue;
  after(() => sendPublishedPolicyNotices(key, revision));
  revalidatePath("/admin/legal");
  revalidatePath("/admin/legal/" + key);
  revalidatePath("/legal");
  revalidatePath(policyPaths[key]);
  return "Published successfully.";
}
