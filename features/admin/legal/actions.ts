"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireCurrentPermission } from "../access";
import { audiences, reviewIssue } from "./model";

type Result = { message: string; success: boolean };
const fail = (message: string): Result => ({ message, success: false });

export async function saveProfile(
  _previous: Result,
  form: FormData,
): Promise<Result> {
  const actor = await requireAdmin("legal:edit");
  const data = {
    operator: String(form.get("operator") ?? "").trim(),
    address: String(form.get("address") ?? "").trim(),
    grievancePhone: String(form.get("grievancePhone") ?? "").trim(),
    officer: String(form.get("officer") ?? "").trim(),
    email: String(form.get("email") ?? "").trim(),
    market: String(form.get("market") ?? "").trim(),
    plans: String(form.get("plans") ?? "").trim(),
  };
  if (
    !data.operator ||
    !data.address ||
    !data.market ||
    !data.plans ||
    Object.values(data).some((value) => value.length > 500) ||
    !/^\+?[0-9 -]{8,20}$/.test(data.grievancePhone) ||
    (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
  )
    return fail("Check the operator details, grievance number and email.");
  try {
    await db.$transaction(async (tx) => {
      await requireCurrentPermission(tx, actor.id, "legal:edit");
      await tx.legalProfile.update({
        where: { id: "operator", revision: Number(form.get("revision")) },
        data: { ...data, revision: { increment: 1 } },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId: actor.id,
          action: "LEGAL_PROFILE_UPDATED",
          targetType: "legal_profile",
          targetId: "operator",
        },
      });
    });
  } catch {
    return fail(
      "Could not save the details. Refresh to check for other changes.",
    );
  }
  revalidatePath("/admin/legal");
  return { message: "Private operator details saved.", success: true };
}

export async function updateDraft(
  key: string,
  _previous: Result,
  form: FormData,
): Promise<Result> {
  const operation = form.get("operation");
  if (
    operation !== "save" &&
    operation !== "submit" &&
    operation !== "approve" &&
    operation !== "return"
  )
    return fail("Choose a valid draft action.");
  const reviewing = operation === "approve" || operation === "return";
  const permission = reviewing ? "legal:review" : "legal:edit";
  const actor = await requireAdmin(permission);
  const revision = Number(form.get("revision"));
  const status = form.get("status");
  // Browsers submit textarea line breaks as CRLF, while imported PDFs use LF.
  const content = String(form.get("content") ?? "")
    .replaceAll("\r\n", "\n")
    .trim();
  const changeSummary = String(form.get("changeSummary") ?? "")
    .replaceAll("\r\n", "\n")
    .trim();
  const audience = String(form.get("audience") ?? "");
  const date = String(form.get("effectiveDate") ?? "");
  const effectiveDate = date ? new Date(date + "T00:00:00Z") : null;
  if (
    !reviewing &&
    (!content ||
      content.length > 60000 ||
      changeSummary.length > 1000 ||
      !Object.hasOwn(audiences, audience) ||
      (effectiveDate &&
        (!Number.isFinite(effectiveDate.getTime()) ||
          effectiveDate.toISOString().slice(0, 10) !== date)))
  )
    return fail("Check the draft text, notice and proposed date.");
  try {
    const result = await db.$transaction(
      async (tx) => {
        await requireCurrentPermission(tx, actor.id, permission);
        const document = await tx.legalDocument.findUnique({
          where: { key },
          select: { status: true, revision: true, title: true },
        });
        if (
          !document ||
          document.revision !== revision ||
          document.status !== status
        )
          return fail("This draft changed. Refresh before continuing.");
        if (reviewing ? status !== "IN_REVIEW" : status === "IN_REVIEW")
          return fail(
            "This action is unavailable at the current review stage.",
          );
        const current = await tx.legalDraft.findUniqueOrThrow({
          where: { documentKey_revision: { documentKey: key, revision } },
        });
        if (operation === "approve") {
          const issue = reviewIssue(
            current.content,
            current.changeSummary,
            current.effectiveDate?.toISOString() ?? "",
          );
          if (issue) return fail(issue);
        }
        const nextStatus =
          operation === "approve"
            ? "APPROVED"
            : operation === "submit"
              ? "IN_REVIEW"
              : "DRAFT";
        const requiresAcceptance = form.get("requiresAcceptance") === "on";
        const changed =
          !reviewing &&
          (content !== current.content ||
            changeSummary !== current.changeSummary ||
            audience !== current.audience ||
            requiresAcceptance !== current.requiresAcceptance ||
            effectiveDate?.getTime() !== current.effectiveDate?.getTime());
        if (!changed && status === "APPROVED")
          return fail("Change the text or settings to start a new revision.");
        if (!changed && status === nextStatus)
          return { success: true, message: "No changes to save." };
        const nextRevision = changed ? revision + 1 : revision;
        if (changed) {
          await tx.legalDraft.create({
            data: {
              documentKey: key,
              revision: nextRevision,
              content,
              changeSummary,
              audience,
              effectiveDate,
              requiresAcceptance,
              contentHash: createHash("sha256").update(content).digest("hex"),
            },
          });
        }
        await tx.legalDocument.update({
          where: { key, revision, status },
          data: { revision: nextRevision, status: nextStatus },
        });
        await tx.adminAuditLog.create({
          data: {
            actorId: actor.id,
            targetType: "legal_document",
            targetId: key,
            action: "LEGAL_" + operation.toUpperCase(),
            detail: document.title + " · v" + nextRevision,
          },
        });
        return { success: true, message: "Private draft updated." };
      },
      { isolationLevel: "Serializable" },
    );
    if (result.success) {
      revalidatePath("/admin/legal");
      revalidatePath("/admin/legal/" + key);
    }
    return result;
  } catch {
    return fail(
      "Could not save the draft. Refresh to check for other changes.",
    );
  }
}
